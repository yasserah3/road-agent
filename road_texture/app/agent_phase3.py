"""
The Agent's dataset skills server side (phase 3): builds real PBR materials, carves rough 3D massing
models from six-view sheets, exports renders in the dataset folder layout (NN_<Channel>.png + .txt +
00_Prompt.txt), and compares renders or materials against what phase 2 learned.

All dataset access goes through app/agent_training.py's Trainer; materials are written cleanly to
<workspace>/object-materials/<mid>/ via app/object_materials.py so the Object editor and HTML export
keep them natively.
"""

from __future__ import annotations

import hashlib
import io
import json
import math
import re
import struct
import time
import uuid
from pathlib import Path

import numpy as np
from fastapi import HTTPException, Request
from fastapi.responses import FileResponse
from PIL import Image, ImageEnhance, ImageOps
from scipy import ndimage as ndi
from skimage.measure import marching_cubes

from app import agent_learn as AL
from app import object_materials as OM


_SAFE_NAME = re.compile(r"[^A-Za-z0-9_-]+")


def _slug(s: str, default: str = "set", limit: int = 60) -> str:
    v = _SAFE_NAME.sub("_", str(s or "").strip()).strip("_")
    return (v or default)[:limit]


def _clamp01(x):
    return np.clip(x, 0.0, 1.0)


# ==================================================================== set matching
def _find_sets(tr, query: str = "", kind: str | None = None, day: int | None = None, limit: int = 5):
    rows = tr.sets_list(limit=0).get("sets") or []
    words = [w for w in AL.words_of(query or "") if w and w not in {"dataset", "data", "set", "material", "materials", "model", "models", "sheet", "sheets", "like", "from", "use", "make", "like_the"}]
    scored = []
    for r in rows:
        if day is not None and r.get("day") != day:
            continue
        if kind and r.get("kind") != kind:
            # allow category fallback only at much lower priority when non-matching kind
            kind_bonus = 0.0
        else:
            kind_bonus = 2.0
        hay = " ".join([
            str(r.get("name") or ""),
            str(r.get("category") or ""),
            str(r.get("domain") or ""),
            str(r.get("desc") or ""),
            " ".join(r.get("words") or []),
        ]).lower().replace("_", " ")
        cat_text = str(r.get("category") or "").lower().replace("_", " ")
        name_text = str(r.get("name") or "").lower().replace("_", " ")
        hits = 0.0
        for w in words:
            if re.search(rf"\b{re.escape(w)}\b", cat_text):
                hits += 2.2
            elif re.search(rf"\b{re.escape(w)}\b", name_text):
                hits += 1.8
            elif w in hay:
                hits += 1.0
        if words and hits == 0.0:
            continue
        score = kind_bonus + hits + (0.25 if (day is not None and r.get("day") == day) else 0.0)
        scored.append((score, r))
    scored.sort(key=lambda x: (-x[0], -(x[1].get("day") or 0), -(x[1].get("set") or 0), x[1].get("name") or ""))
    return [r for _, r in scored[:limit]]


def _resolve_set(tr, payload: dict, preferred_kind: str | None = None):
    sid = str(payload.get("set_id") or "").strip()
    if sid:
        r = tr.set_result(sid)
        return r
    query = str(payload.get("query") or "").strip()
    day = payload.get("day")
    if day is not None:
        try:
            day = int(day)
        except (TypeError, ValueError):
            day = None
    cands = _find_sets(tr, query=query, kind=preferred_kind, day=day, limit=6)
    if not cands and day is not None:
        cands = _find_sets(tr, query=query, kind=preferred_kind, day=None, limit=6)
    if not cands and preferred_kind:
        cands = _find_sets(tr, query=query, kind=None, day=day, limit=6)
    if not cands:
        raise KeyError(f"No matching dataset set found for “{query or sid or preferred_kind or 'dataset'}”.")
    for c in cands:
        res = tr.set_result(c["id"])
        if not preferred_kind or res.get("kind") == preferred_kind:
            return res
    return tr.set_result(cands[0]["id"])


# ==================================================================== 1. materials from dataset
_CHAN_MAP = {
    "color": "base_color",
    "albedo": "base_color",
    "preview": "base_color",
    "roughness": "roughness",
    "metallic": "metallic",
    "normal": "normal",
    "height": "height",
    "ao": "ambient_occlusion",
    "specular": "specular",
    "opacity": "opacity",
}


def _normal_convention(ch: dict) -> str:
    key = (ch.get("key") or "").lower()
    fname = (ch.get("file") or "").lower()
    meta_conv = ((ch.get("m") or {}).get("normal") or {}).get("convention")
    if "opengl" in key or "opengl" in fname or re.search(r"(?:^|[_-])gl(?:[_.-]|$)", fname):
        return "opengl"
    if "directx" in key or "directx" in fname or re.search(r"(?:^|[_-])dx(?:[_.-]|$)", fname):
        return "directx"
    if meta_conv in ("opengl", "directx"):
        return meta_conv
    # Texture Agent material sets document DirectX normal maps (G is -Y) by default
    return "directx"


def _apply_material_variation(im: Image.Image, target_ch: str, var: dict) -> Image.Image:
    lightness = float(var.get("lightness") or 0.0)
    saturation = float(var.get("saturation") or 0.0)
    warmth = float(var.get("warmth") or 0.0)
    hue_deg = float(var.get("hue_deg") or 0.0)
    rough_d = float(var.get("roughness_delta") or 0.0)
    metal_d = float(var.get("metallic_delta") or 0.0)

    if target_ch == "base_color":
        has_alpha = im.mode in ("RGBA", "LA")
        rgba = im.convert("RGBA")
        rgb = rgba.convert("RGB")
        a = rgba.getchannel("A") if has_alpha else None
        if abs(lightness) > 1e-4:
            factor = max(0.15, min(2.5, 1.0 + lightness))
            rgb = ImageEnhance.Brightness(rgb).enhance(factor)
        if abs(saturation) > 1e-4:
            rgb = ImageEnhance.Color(rgb).enhance(max(0.0, min(2.5, 1.0 + saturation)))
        if abs(warmth) > 1e-4 or abs(hue_deg) > 1e-4:
            arr = np.asarray(rgb, np.float32) / 255.0
            if abs(warmth) > 1e-4:
                arr[..., 0] *= max(0.5, 1.0 + warmth * 0.25)
                arr[..., 2] *= max(0.5, 1.0 - warmth * 0.25)
            if abs(hue_deg) > 1e-4:
                rad = math.radians(hue_deg)
                c, s = math.cos(rad), math.sin(rad)
                m = np.array([
                    [0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928],
                    [0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.140, 0.072 - c * 0.072 - s * 0.283],
                    [0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072],
                ], dtype=np.float32)
                arr = arr @ m.T
            rgb = Image.fromarray((_clamp01(arr) * 255.0).astype(np.uint8), "RGB")
        if a is not None:
            rgb = rgb.convert("RGBA")
            rgb.putalpha(a)
        return rgb

    if target_ch == "roughness" and abs(rough_d) > 1e-4:
        arr = np.asarray(im.convert("L"), np.float32) / 255.0
        arr = _clamp01(arr + rough_d)
        return Image.fromarray((arr * 255.0).astype(np.uint8), "L")

    if target_ch == "metallic" and abs(metal_d) > 1e-4:
        arr = np.asarray(im.convert("L"), np.float32) / 255.0
        arr = _clamp01(arr + metal_d)
        return Image.fromarray((arr * 255.0).astype(np.uint8), "L")

    return im


def build_material_from_dataset(tr, work: Path, payload: dict) -> dict:
    r = _resolve_set(tr, payload, preferred_kind="material")
    set_dir = (tr.data / r["key"]).resolve()
    if tr.data.resolve() not in set_dir.parents or not set_dir.is_dir():
        raise KeyError("Dataset files for that set are not on disk yet. Fetch or train the dataset first.")

    # Pick the best source image per target PBR channel
    chosen = {}
    emission_src = None
    priority = {"color": 3, "albedo": 2, "preview": 1}
    for ch in r.get("channels") or []:
        if ch.get("error"):
            continue
        p = set_dir / ch["file"]
        if not p.is_file():
            continue
        ck = ch.get("kind")
        if ck == "emission" and emission_src is None:
            emission_src = p
            continue
        target = _CHAN_MAP.get(ck)
        if not target:
            continue
        if target == "base_color" and target in chosen:
            if priority.get(ck, 0) <= priority.get(chosen[target][0].get("kind"), 0):
                continue
        if target not in chosen or target == "base_color":
            chosen[target] = (ch, p)

    if not chosen:
        raise ValueError(f"Set “{r.get('name')}” has no usable material maps.")

    var = {
        "lightness": float(payload.get("lightness") or 0.0),
        "saturation": float(payload.get("saturation") or 0.0),
        "warmth": float(payload.get("warmth") or 0.0),
        "hue_deg": float(payload.get("hue_deg") or 0.0),
        "roughness_delta": float(payload.get("roughness_delta") or 0.0),
        "metallic_delta": float(payload.get("metallic_delta") or 0.0),
    }
    has_var = any(abs(v) > 1e-4 for v in var.values())

    # If the user asked for a roughness/metallic tweak but the set lacked that map, synthesize a base map
    if abs(var["roughness_delta"]) > 1e-4 and "roughness" not in chosen:
        ref = next(iter(chosen.values()))[1]
        with Image.open(ref) as im:
            sz = (min(im.width, 1024), min(im.height, 1024))
        base_r = Image.new("L", sz, 180)
        chosen["roughness"] = ({"kind": "roughness", "synthetic": True, "file": "roughness.png"}, base_r)
    if abs(var["metallic_delta"]) > 1e-4 and "metallic" not in chosen:
        ref = next(iter(chosen.values()))[1]
        if isinstance(ref, Path):
            with Image.open(ref) as im:
                sz = (min(im.width, 1024), min(im.height, 1024))
        else:
            sz = ref.size
        chosen["metallic"] = ({"kind": "metallic", "synthetic": True, "file": "metallic.png"}, Image.new("L", sz, 0))

    raw_files = []
    assignments = []
    normal_converted = None
    for target, (ch, src) in chosen.items():
        if isinstance(src, Image.Image):
            im = src.copy()
        else:
            with Image.open(src) as opened:
                opened.load()
                im = opened.copy()
        if has_var:
            im = _apply_material_variation(im, target, var)
        buf = io.BytesIO()
        im.save(buf, format="PNG")
        raw_files.append(buf.getvalue())
        item = {"channel": target, "tile": 1001}
        if target == "normal":
            conv = _normal_convention(ch)
            item["normal_convention"] = conv
            normal_converted = conv
        assignments.append(item)

    library = Path(work) / "object-materials"
    library.mkdir(parents=True, exist_ok=True)
    mid = uuid.uuid4().hex[:12]
    folder = library / mid
    folder.mkdir()
    try:
        metadata = OM.material_images(folder, raw_files, assignments, "standard")
        if emission_src is not None:
            with Image.open(emission_src) as eim:
                eim.convert("RGB").resize(tuple(metadata["atlas_size"]), Image.Resampling.LANCZOS).save(folder / "emission.png")
        base_name = str(payload.get("name") or f"{r.get('category', '').replace('_', ' ')} ({r.get('name', '')})").strip()
        if has_var:
            tags = []
            if var["lightness"] <= -0.1:
                tags.append("darker")
            elif var["lightness"] >= 0.1:
                tags.append("lighter")
            if var["roughness_delta"] >= 0.1:
                tags.append("rougher")
            elif var["roughness_delta"] <= -0.1:
                tags.append("glossier")
            if var["metallic_delta"] >= 0.15:
                tags.append("metallic")
            if var["warmth"] >= 0.1:
                tags.append("warmer")
            elif var["warmth"] <= -0.1:
                tags.append("cooler")
            if tags:
                base_name = f"{base_name} · {', '.join(tags)}"
        metadata.update(
            id=mid,
            name=base_name[:160],
            kind="standard",
            input_channels=sorted({a["channel"] for a in assignments}),
            thumb=f"/api/object-materials/{mid}/thumb",
            dataset_set_id=r.get("id") or hashlib.sha1(r["key"].encode("utf-8")).hexdigest()[:12],
            dataset_key=r["key"],
            normal_convention=normal_converted,
            has_emission=emission_src is not None,
        )
        OM.save_json(folder / "material.json", metadata)
    except Exception:
        import shutil
        shutil.rmtree(folder, ignore_errors=True)
        raise

    return {
        "material": metadata,
        "set": {
            "key": r.get("key"),
            "name": r.get("name"),
            "domain": r.get("domain"),
            "category": r.get("category"),
            "day": r.get("day"),
            "set": r.get("set"),
        },
        "channels": sorted({a["channel"] for a in assignments}),
        "normal_converted_from": normal_converted,
        "has_emission": emission_src is not None,
        "variation": {k: v for k, v in var.items() if abs(v) > 1e-4},
    }


# ==================================================================== 2. rough 3D massing from 6-view sheet
def _crop_sheet_panels(path: Path) -> dict[str, np.ndarray]:
    with Image.open(path) as im:
        full = np.asarray(im.convert("RGB"), np.float32) / 255.0
    H, W = full.shape[:2]
    sx, sy = W / AL.SHEET_SIZE[0], H / AL.SHEET_SIZE[1]
    out = {}
    for name, (x1, y1, x2, y2) in AL.SHEET_PANELS.items():
        a, b, c, d = int(x1 * sx), int(y1 * sy), int(x2 * sx), int(y2 * sy)
        panel = full[b:d, a:c]
        if panel.size > 0:
            out[name] = panel
    return out


def _fit_mask(mask: np.ndarray, size: int = 56) -> np.ndarray | None:
    """Normalize a silhouette's tight foreground bounding box inside a square grid for visual-hull carving."""
    ys, xs = np.nonzero(mask)
    if len(xs) < 12:
        return None
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    crop = Image.fromarray((mask[y0:y1, x0:x1].astype(np.uint8) * 255), "L")
    pad = max(2, int(round(size * 0.08)))
    inner = size - 2 * pad
    resized = crop.resize((inner, inner), Image.Resampling.BILINEAR)
    canvas = Image.new("L", (size, size), 0)
    canvas.paste(resized, (pad, pad))
    return np.asarray(canvas, np.float32) / 255.0 > 0.35


def _write_glb(path: Path, positions: np.ndarray, normals: np.ndarray, uvs: np.ndarray, colors: np.ndarray, indices: np.ndarray, name: str):
    path.parent.mkdir(parents=True, exist_ok=True)
    pos_b = positions.astype("<f4").tobytes()
    nrm_b = normals.astype("<f4").tobytes()
    uv_b = uvs.astype("<f4").tobytes()
    col_b = colors.astype(np.uint8).tobytes()
    idx_b = indices.astype("<u4").tobytes()

    blob = bytearray()
    views = []

    def add_view(raw: bytes, target: int):
        while len(blob) % 4:
            blob.append(0)
        off = len(blob)
        blob.extend(raw)
        vi = len(views)
        views.append({"buffer": 0, "byteOffset": off, "byteLength": len(raw), "target": target})
        return vi

    v_pos = add_view(pos_b, 34962)
    v_nrm = add_view(nrm_b, 34962)
    v_uv = add_view(uv_b, 34962)
    v_col = add_view(col_b, 34962)
    v_idx = add_view(idx_b, 34963)

    pmin = positions.min(0).astype(float).tolist()
    pmax = positions.max(0).astype(float).tolist()

    doc = {
        "asset": {"version": "2.0", "generator": "Road Texture Agent Phase 3"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"name": name, "mesh": 0}],
        "meshes": [{
            "name": name,
            "primitives": [{
                "attributes": {"POSITION": 0, "NORMAL": 1, "TEXCOORD_0": 2, "COLOR_0": 3},
                "indices": 4,
                "material": 0,
                "mode": 4,
            }],
        }],
        "materials": [{
            "name": name + " clay/massing",
            "doubleSided": True,
            "pbrMetallicRoughness": {
                "baseColorFactor": [1.0, 1.0, 1.0, 1.0],
                "metallicFactor": 0.0,
                "roughnessFactor": 0.85,
            },
        }],
        "buffers": [{"byteLength": len(blob)}],
        "bufferViews": views,
        "accessors": [
            {"bufferView": v_pos, "componentType": 5126, "count": len(positions), "type": "VEC3", "min": pmin, "max": pmax},
            {"bufferView": v_nrm, "componentType": 5126, "count": len(normals), "type": "VEC3"},
            {"bufferView": v_uv, "componentType": 5126, "count": len(uvs), "type": "VEC2"},
            {"bufferView": v_col, "componentType": 5121, "normalized": True, "count": len(colors), "type": "VEC4"},
            {"bufferView": v_idx, "componentType": 5125, "count": len(indices), "type": "SCALAR"},
        ],
    }

    jbytes = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    while len(jbytes) % 4:
        jbytes += b" "
    while len(blob) % 4:
        blob.append(0)
    total_len = 12 + 8 + len(jbytes) + 8 + len(blob)
    tmp = path.with_suffix(".glb.tmp")
    with open(tmp, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total_len))
        f.write(struct.pack("<II", len(jbytes), 0x4E4F534A))
        f.write(jbytes)
        f.write(struct.pack("<II", len(blob), 0x004E4942))
        f.write(blob)
    tmp.replace(path)


def build_model_from_sheet(tr, work: Path, payload: dict) -> dict:
    r = _resolve_set(tr, payload, preferred_kind="model")
    set_dir = (tr.data / r["key"]).resolve()
    if tr.data.resolve() not in set_dir.parents or not set_dir.is_dir():
        raise KeyError("Dataset files for that 3D sheet are not on disk yet.")

    chans = r.get("channels") or []
    obj_ch = next((c for c in chans if c.get("kind") == "object_sheet" and not c.get("error")), None)
    clay_ch = next((c for c in chans if c.get("kind") == "clay_sheet" and not c.get("error")), None)
    if not obj_ch and not clay_ch:
        raise ValueError(f"Set “{r.get('name')}” does not contain a six-view sheet.")

    mask_src = set_dir / (clay_ch or obj_ch)["file"]
    color_src = set_dir / (obj_ch or clay_ch)["file"]
    mask_panels = _crop_sheet_panels(mask_src)
    color_panels = _crop_sheet_panels(color_src) if color_src != mask_src else mask_panels

    res = 48
    norm_masks = {}
    panel_crops_rgb = {}
    mean_cols = []
    for view_name, panel in mask_panels.items():
        if view_name == "three_quarter":
            continue
        m, _ = AL.silhouette(panel)
        if m.any():
            fm = _fit_mask(m, res)
            if fm is not None:
                norm_masks[view_name] = fm
            cp = color_panels.get(view_name, panel)
            ys, xs = np.nonzero(m)
            y0, y1 = int(ys.min()), int(ys.max()) + 1
            x0, x1 = int(xs.min()), int(xs.max()) + 1
            crop_im = Image.fromarray((_clamp01(cp[y0:y1, x0:x1]) * 255).astype(np.uint8)).resize((res, res), Image.Resampling.BILINEAR)
            panel_crops_rgb[view_name] = np.asarray(crop_im, np.float32) / 255.0
            mean_cols.append(cp[m].mean(0))

    if not norm_masks:
        raise ValueError(f"Could not extract clean silhouettes from “{r.get('name')}”.")

    # Visual-hull carving on (X, Y, Z) voxel grid of shape (res, res, res)
    vol = np.ones((res, res, res), dtype=bool)
    views_used = []
    if "front" in norm_masks:
        # Image row 0 is top (Y = res - 1), col is X
        m = norm_masks["front"][::-1, :].T  # (X, Y)
        vol &= m[:, :, None]
        views_used.append("front")
    if "back" in norm_masks:
        m = norm_masks["back"][::-1, ::-1].T  # back mirrors X
        vol &= m[:, :, None]
        views_used.append("back")
    if "left" in norm_masks:
        m = norm_masks["left"][::-1, :].T  # (Z, Y) -> (1, Y, Z)
        vol &= m.T[None, :, :]
        views_used.append("left")
    if "right" in norm_masks:
        m = norm_masks["right"][::-1, ::-1].T
        vol &= m.T[None, :, :]
        views_used.append("right")
    if "top" in norm_masks:
        m = norm_masks["top"].T  # (X, Z) -> (X, 1, Z)
        vol &= m[:, None, :]
        views_used.append("top")

    if not vol.any():
        # If multiple tight views slightly disagree on empty voxels, intersect front + one side
        vol = np.ones((res, res, res), dtype=bool)
        if "front" in norm_masks:
            vol &= norm_masks["front"][::-1, :].T[:, :, None]
        elif "left" in norm_masks:
            vol &= norm_masks["left"][::-1, :].T.T[None, :, :]

    padded = np.pad(vol.astype(np.float32), 2, mode="constant", constant_values=0.0)
    smooth = ndi.gaussian_filter(padded, sigma=0.75)
    verts, faces, normals, _ = marching_cubes(smooth, level=0.42)
    # Remove pad offset and normalize coords into [0, 1]^3
    verts = (verts - 2.0) / max(1, res - 1)
    # Apply dataset's learned width/depth ratios relative to height
    w_h = (r.get("summary") or {}).get("model.w_h") or 1.0
    d_h = (r.get("summary") or {}).get("model.d_h") or 1.0
    height_m = max(0.2, min(120.0, float(payload.get("height_m") or 3.0)))
    width_m = max(0.2, min(120.0, height_m * float(w_h)))
    depth_m = max(0.2, min(120.0, height_m * float(d_h)))

    # Center XZ, rest on floor Y=0
    vmin, vmax = verts.min(0), verts.max(0)
    vspan = np.maximum(vmax - vmin, 1e-4)
    norm_v = (verts - vmin) / vspan  # strictly 0..1 inside tight bounds
    pos = np.column_stack([
        (norm_v[:, 0] - 0.5) * width_m,
        norm_v[:, 1] * height_m,
        (norm_v[:, 2] - 0.5) * depth_m,
    ]).astype(np.float32)

    # Winding check / outward normals
    nrm_len = np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-6)
    normals = (normals / nrm_len).astype(np.float32)
    # Box-projected UVs (TEXCOORD_0)
    an = np.abs(normals)
    uvs = np.where(
        (an[:, 1:2] >= an[:, 0:1]) & (an[:, 1:2] >= an[:, 2:3]),
        pos[:, [0, 2]],
        np.where(an[:, 0:1] >= an[:, 2:3], pos[:, [2, 1]], pos[:, [0, 1]]),
    ).astype(np.float32)
    uvs = (uvs / max(width_m, height_m, depth_m)) + 0.5

    # Vertex colors projected from object_sheet panels by dominant face normal
    fallback_col = np.mean(mean_cols, axis=0) if mean_cols else np.array([0.75, 0.75, 0.75], np.float32)
    vcols = np.tile(fallback_col, (len(pos), 1)).astype(np.float32)
    idx_xy = lambda x, y: (int(np.clip((1.0 - y) * (res - 1), 0, res - 1)), int(np.clip(x * (res - 1), 0, res - 1)))
    for i in range(len(pos)):
        nx, ny, nz = normals[i]
        u, v, w = float(norm_v[i, 0]), float(norm_v[i, 1]), float(norm_v[i, 2])
        if abs(ny) >= abs(nx) and abs(ny) >= abs(nz) and "top" in panel_crops_rgb:
            rr = int(np.clip(w * (res - 1), 0, res - 1))
            cc = int(np.clip(u * (res - 1), 0, res - 1))
            vcols[i] = panel_crops_rgb["top"][rr, cc]
        elif abs(nz) >= abs(nx):
            view = "front" if nz >= 0 else "back"
            if view in panel_crops_rgb:
                rr, cc = idx_xy(u if view == "front" else 1.0 - u, v)
                vcols[i] = panel_crops_rgb[view][rr, cc]
        else:
            view = "right" if nx >= 0 else "left"
            if view in panel_crops_rgb:
                rr, cc = idx_xy(1.0 - w if view == "right" else w, v)
                vcols[i] = panel_crops_rgb[view][rr, cc]
    colors_u8 = np.column_stack([(_clamp01(vcols) * 255).astype(np.uint8), np.full(len(pos), 255, np.uint8)])

    out_dir = Path(work) / "agent" / "phase3_models"
    clean_name = str(payload.get("name") or f"{r.get('category', '').replace('_', ' ')} ({r.get('name', 'model')})").strip()
    fname = f"{_slug(clean_name, 'model', 40)}_{uuid.uuid4().hex[:8]}.glb"
    out_path = out_dir / fname
    _write_glb(out_path, pos, normals, uvs, colors_u8, faces.reshape(-1), clean_name)

    return {
        "model": {
            "filename": fname,
            "name": clean_name,
            "url": f"/api/agent/phase3/models/{fname}",
            "vertices": int(len(pos)),
            "triangles": int(len(faces)),
            "size_m": [round(float(width_m), 2), round(float(height_m), 2), round(float(depth_m), 2)],
            "views_used": views_used,
            "mean_colour": AL.hex_of(fallback_col),
        },
        "set": {
            "key": r.get("key"),
            "name": r.get("name"),
            "domain": r.get("domain"),
            "category": r.get("category"),
        },
    }


# ==================================================================== 3. export render as dataset set
_EXPORT_CHANNEL_NAMES = [
    ("beauty", "Beauty", "Final rendered view."),
    ("albedo", "Albedo", "Surface base colour pass (unlit)."),
    ("normal", "Normal", "Camera-space surface normal pass (R=+X, G=+Y, B=+Z)."),
    ("depth", "Depth", "View depth pass (near = white)."),
    ("ao", "AO", "Screen-space ambient occlusion pass (white = open)."),
    ("lighting", "Lighting", "Lighting ratio pass derived from beauty / albedo."),
    ("clay", "Clay", "Grey clay lighting study pass."),
    ("wireframe", "Wireframe", "Mesh wireframe overlay pass."),
    ("ids", "IDs", "Per-object flat ID mask pass."),
    ("enhanced", "Enhanced", "Post-processed graded render."),
]


def export_render_as_set(store, tr, payload: dict) -> dict:
    rid = str(payload.get("rid") or "").strip()
    if not rid:
        raise ValueError("Missing render id.")
    meta = store.render_meta(rid)

    # Walk meta.source chain so graded renders also bring their source geometry/light passes
    pass_paths = {}
    chain_meta = [meta]
    cur = meta
    while cur.get("source"):
        try:
            cur = store.render_meta(cur["source"])
            chain_meta.append(cur)
        except KeyError:
            break
    for m in chain_meta:
        for p_name in m.get("passes") or []:
            if p_name not in pass_paths:
                try:
                    pass_paths[p_name] = store.render_file(m["id"], p_name)
                except KeyError:
                    pass
    if not pass_paths:
        raise ValueError("No PNG passes found for that render.")

    domain = _slug(payload.get("domain") or "Architecture", "Architecture", 40)
    category = _slug(payload.get("category") or "Agent_Renders", "Agent_Renders", 50)
    raw_name = str(payload.get("name") or meta.get("scene") or meta.get("label") or rid).strip()
    day_num = int(time.strftime("%d"))
    existing = list((tr.data / domain / category).glob("*")) if (tr.data / domain / category).exists() else []
    set_num = len(existing) + 1
    folder_name = f"{_slug(raw_name, 'Render', 36)}_Day{day_num:02d}_Set{set_num:02d}"
    rel_key = f"{domain}/{category}/{folder_name}"
    dest = tr.data / rel_key
    dest.mkdir(parents=True, exist_ok=True)

    prompt_text = str(payload.get("prompt") or meta.get("prompt") or f"Architectural view of {meta.get('scene') or raw_name}").strip()
    prompt_lines = [
        f"Set: {folder_name}",
        f"Description: {prompt_text}",
        f"Scene: {meta.get('scene') or '3D View'}",
        f"Time of day: {meta.get('time') or 'day'}",
        f"Resolution: {meta.get('w', '')} x {meta.get('h', '')}",
    ]
    if meta.get("look"):
        prompt_lines.append(f"Look: {meta['look']}")
    prompt_lines.append("Source: Road Texture Agent render passes")
    (dest / "00_Prompt.txt").write_text("\n".join(prompt_lines) + "\n", encoding="utf-8")

    written = ["00_Prompt.txt"]
    idx = 1
    for key_name, chan_label, default_note in _EXPORT_CHANNEL_NAMES:
        src_png = pass_paths.get(key_name)
        if not src_png:
            continue
        stem = f"{idx:02d}_{chan_label}"
        (dest / f"{stem}.png").write_bytes(src_png.read_bytes())
        (dest / f"{stem}.txt").write_text(f"{chan_label}: {default_note}\nPrompt: {prompt_text}\n", encoding="utf-8")
        written.extend([f"{stem}.png", f"{stem}.txt"])
        idx += 1

    learned = None
    if payload.get("learn", True):
        patches_dir = tr.root / "patches"
        res = AL.analyse_set(dest, {"key": rel_key, "domain": domain, "category": category, "name": folder_name}, patches_dir)
        sid = re.sub(r"[^A-Za-z0-9_-]+", "_", rel_key)[-150:] + "_" + hashlib.sha1(rel_key.encode("utf-8")).hexdigest()[:8]
        (tr.root / "sets").mkdir(parents=True, exist_ok=True)
        (tr.root / "sets" / f"{sid}.json").write_text(json.dumps(res, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        # Register set key in dataset index and re-aggregate knowledge
        ix = tr.index()
        ix.setdefault("sets", {})[rel_key] = {"name": folder_name, "domain": domain, "category": category}
        from app.agent_training import _write_json
        _write_json(tr.data / "index.json", ix)
        tr.rebuild()
        learned = {"set_id": sid, "kind": res.get("kind"), "channels": len(res.get("channels") or [])}

    return {
        "key": rel_key,
        "path": str(dest),
        "folder": folder_name,
        "domain": domain,
        "category": category,
        "files": written,
        "learned": learned,
    }


# ==================================================================== 4. compare against dataset
def compare_with_dataset(tr, payload: dict) -> dict:
    k = tr.knowledge()
    domains = k.get("domains") or {}
    if not domains:
        return {"sets": 0, "matches": [], "message": "Nothing learned from the dataset yet."}

    obs = payload.get("measures") or {}
    target_query = str(payload.get("category") or payload.get("query") or "").lower().strip()
    kind_filter = str(payload.get("kind") or "").strip() or None

    rows = []
    for dom_name, dom in domains.items():
        for cat_name, cat in (dom.get("categories") or {}).items():
            if kind_filter and cat.get("kind") != kind_filter:
                continue
            ms = cat.get("measures") or {}
            dists = []
            deltas = []
            for key, val in obs.items():
                if val is None or not math.isfinite(float(val)):
                    continue
                stat = ms.get(key)
                if not stat or stat.get("mean") is None:
                    continue
                mean = float(stat["mean"])
                std = float(stat.get("std") or 0.0)
                scale = max(std, abs(mean) * 0.25, 0.05 if "cct" not in key else 400.0)
                z = (float(val) - mean) / scale
                dists.append(z * z)
                deltas.append({
                    "measure": key,
                    "yours": round(float(val), 3),
                    "dataset": round(mean, 3),
                    "diff": round(float(val) - mean, 3),
                })
            if not dists:
                continue
            rms = math.sqrt(sum(dists) / len(dists))
            sim = max(0, min(100, round(100.0 * math.exp(-0.35 * rms))))
            rows.append({
                "domain": dom_name,
                "category": cat_name,
                "label": f"{dom_name} › {cat_name.replace('_', ' ')}",
                "kind": cat.get("kind"),
                "sets": cat.get("sets") or 0,
                "distance": round(rms, 3),
                "similarity_pct": sim,
                "deltas": sorted(deltas, key=lambda d: -abs(d["diff"]) / max(abs(d["dataset"]), 0.05))[:5],
                "palette": (cat.get("palette") or [])[:5],
            })

    rows.sort(key=lambda r: (r["distance"], -r["sets"]))
    target_match = None
    if target_query:
        words = [w for w in AL.words_of(target_query) if w]
        target_match = next(
            (r for r in rows if all(w in (r["domain"] + " " + r["category"]).lower().replace("_", " ") for w in words)),
            None,
        )
    return {
        "sets": k.get("sets") or 0,
        "matches": rows[:8],
        "target_match": target_match,
    }


# ==================================================================== HTTP routes
def register(app, work: Path):
    work = Path(work)

    def _tr():
        tr = getattr(app.state, "agent_trainer", None)
        if not tr:
            raise HTTPException(500, "Training module is not ready yet.")
        return tr

    def _store():
        st = getattr(app.state, "agent_store", None)
        if not st:
            raise HTTPException(500, "Agent store is not ready yet.")
        return st

    def _fail(e):
        if isinstance(e, KeyError):
            raise HTTPException(404, str(e.args[0] if e.args else "Not found."))
        raise HTTPException(400, str(e))

    @app.post("/api/agent/phase3/material")
    async def phase3_material(req: Request):
        body = await req.json()
        try:
            return build_material_from_dataset(_tr(), work, body if isinstance(body, dict) else {})
        except (KeyError, ValueError, OSError) as e:
            _fail(e)

    @app.post("/api/agent/phase3/model-from-sheet")
    async def phase3_model_from_sheet(req: Request):
        body = await req.json()
        try:
            return build_model_from_sheet(_tr(), work, body if isinstance(body, dict) else {})
        except (KeyError, ValueError, OSError) as e:
            _fail(e)

    @app.get("/api/agent/phase3/models/{filename}")
    def phase3_model_file(filename: str):
        if not re.fullmatch(r"[A-Za-z0-9_.-]{4,120}\.glb", filename or ""):
            raise HTTPException(404, "No such model.")
        p = work / "agent" / "phase3_models" / filename
        if not p.is_file():
            raise HTTPException(404, "Model file not found.")
        return FileResponse(p, media_type="model/gltf-binary", headers={"Cache-Control": "no-store"})

    @app.post("/api/agent/phase3/export-render-set")
    async def phase3_export_render_set(req: Request):
        body = await req.json()
        try:
            return export_render_as_set(_store(), _tr(), body if isinstance(body, dict) else {})
        except (KeyError, ValueError, OSError) as e:
            _fail(e)

    @app.post("/api/agent/phase3/compare")
    async def phase3_compare(req: Request):
        body = await req.json()
        try:
            return compare_with_dataset(_tr(), body if isinstance(body, dict) else {})
        except (KeyError, ValueError, OSError) as e:
            _fail(e)
