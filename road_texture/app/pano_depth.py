"""Equirectangular 360° depth map estimation and element segmentation.

Uses pure numpy, scipy, and Pillow (no GPU or ML downloads required) so it works
reliably in every Road Texture Agent installation. All horizontal filters wrap
around 0°/360° to stay seamless across the equirectangular seam.
"""

from __future__ import annotations

import hashlib
import io
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image
from scipy import ndimage


def _wrap_gauss(arr: np.ndarray, sigma: float | tuple[float, float]) -> np.ndarray:
    """Gaussian blur with horizontal wrap-around for 360° panoramas."""
    return ndimage.gaussian_filter(arr, sigma=sigma, mode=("nearest", "wrap"))


def _rgb_to_hex(rgb_mean: np.ndarray) -> str:
    r, g, b = (int(np.clip(round(float(v)), 0, 255)) for v in rgb_mean[:3])
    return f"#{r:02x}{g:02x}{b:02x}"


def estimate_pano_depth(rgb: np.ndarray) -> np.ndarray:
    """Estimate a relative indoor 360° depth map in [0, 1] (1 = closest, 0 = farthest)."""
    img = rgb.astype(np.float32) / 255.0
    h, w = img.shape[:2]

    # Luminance & saturation
    lum = 0.2126 * img[..., 0] + 0.7152 * img[..., 1] + 0.0722 * img[..., 2]
    max_c = img.max(axis=2)
    min_c = img.min(axis=2)
    sat = np.where(max_c > 1e-4, (max_c - min_c) / np.maximum(max_c, 1e-4), 0.0)

    # 1) Spherical indoor geometry prior
    # Ceiling (top) and floor (bottom) get closer toward poles; horizon is farthest.
    v = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
    floor_prior = np.clip((v - 0.56) / 0.44, 0.0, 1.0) ** 1.15 * 0.72
    ceil_prior = np.clip((0.35 - v) / 0.35, 0.0, 1.0) ** 1.2 * 0.45
    base_prior = np.full((h, w), 0.24, dtype=np.float32) + floor_prior + ceil_prior

    # 2) Dominant wall band color (robust median across middle band)
    mid_lo, mid_hi = int(h * 0.34), int(h * 0.66)
    wall_ref = np.median(img[mid_lo:mid_hi].reshape(-1, 3), axis=0)
    color_dev = np.linalg.norm(img - wall_ref[None, None, :], axis=2)
    color_dev = np.clip(color_dev / 0.65, 0.0, 1.0)

    # 3) Edge density / object boundary cue (horizontal wrap)
    gx = ndimage.sobel(lum, axis=1, mode="wrap")
    gy = ndimage.sobel(lum, axis=0, mode="nearest")
    grad = np.hypot(gx, gy)
    edge_boost = np.clip(_wrap_gauss(grad, sigma=(3.0, 5.0)) * 0.85, 0.0, 1.0)

    # 4) Window/sky suppression (bright cool high-luminance regions in mid band are far)
    cool_score = np.clip((img[..., 2] - img[..., 0]) * 2.2, 0.0, 1.0)
    mid_band_mask = np.clip(1.0 - np.abs(v - 0.49) / 0.20, 0.0, 1.0)
    window_far = np.clip((lum - 0.52) * 2.1, 0.0, 1.0) * (0.45 + 0.55 * cool_score) * mid_band_mask

    # Foreground objects (mid-lower band with distinct color/saturation or strong contrast)
    fg_band = np.clip(1.0 - np.abs(v - 0.59) / 0.19, 0.0, 1.0)
    fg_cue = np.clip(color_dev * 0.72 + sat * 0.42 + edge_boost * 0.35, 0.0, 1.0) * fg_band

    raw = base_prior + 0.36 * fg_cue + 0.14 * edge_boost - 0.34 * window_far
    # Smooth while preserving major silhouettes
    smooth = _wrap_gauss(raw, sigma=(max(1.5, h * 0.008), max(2.0, w * 0.006)))
    # Blend small sharp detail back in near edges
    edge_w = np.clip(grad / (np.percentile(grad, 95) + 1e-4), 0.0, 1.0)
    depth = smooth * (1.0 - 0.25 * edge_w) + raw * (0.25 * edge_w)

    lo = float(np.percentile(depth, 1.0))
    hi = float(np.percentile(depth, 99.0))
    if hi - lo < 1e-4:
        return np.full((h, w), 0.5, dtype=np.float32)
    return np.clip((depth - lo) / (hi - lo), 0.0, 1.0).astype(np.float32)


def _classify_region(
    mean_rgb: np.ndarray,
    mean_v: float,
    mean_depth: float,
    area_pct: float,
    wall_ref: np.ndarray,
    counters: dict[str, int],
) -> tuple[str, str]:
    """Return (friendly_name, category) for a segmented 360° element."""
    r, g, b = mean_rgb / 255.0
    lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
    mx, mn = max(r, g, b), min(r, g, b)
    sat = (mx - mn) / max(mx, 1e-4)
    cool = b - r

    if mean_v < 0.33 and area_pct >= 5.0:
        counters["ceiling"] += 1
        n = counters["ceiling"]
        return ("Ceiling" if n == 1 else f"Ceiling {n}", "ceiling")

    if mean_v > 0.71 and area_pct >= 4.0:
        counters["floor"] += 1
        n = counters["floor"]
        return ("Floor" if n == 1 else f"Floor {n}", "floor")

    if 0.30 <= mean_v <= 0.68 and lum > 0.50 and cool > 0.06:
        counters["window"] += 1
        n = counters["window"]
        return (f"Window {n}" if n > 1 else "Window", "window")

    dev = float(np.linalg.norm((mean_rgb - wall_ref) / 255.0))
    if area_pct >= 10.0 and dev < 0.16 and 0.30 <= mean_v <= 0.70:
        counters["wall"] += 1
        n = counters["wall"]
        return ("Wall" if n == 1 else f"Wall {n}", "wall")

    # Tall narrow warm-brown region spanning mid-lower band looks like a door
    if 0.42 <= mean_v <= 0.66 and r > b + 0.08 and lum < 0.58 and area_pct < 9.0:
        counters["door"] += 1
        n = counters["door"]
        return ("Door" if n == 1 else f"Door {n}", "door")

    # Smaller high-contrast mid-band region is typically wall decor / artwork / fixture
    if 0.34 <= mean_v <= 0.56 and area_pct < 6.0 and (sat > 0.20 or dev > 0.25):
        counters["decor"] += 1
        n = counters["decor"]
        return (f"Decor {n}" if n > 1 else "Artwork / Decor", "decor")

    # Foreground lower/mid element => furniture (sofa, console, island, table, chair)
    if mean_v >= 0.52 and (mean_depth >= 0.32 or dev >= 0.14):
        counters["furniture"] += 1
        n = counters["furniture"]
        return (f"Furniture {n}", "furniture")

    counters["wall"] += 1
    n = counters["wall"]
    return ("Wall" if n == 1 else f"Wall {n}", "wall")


def segment_pano_elements(
    rgb: np.ndarray,
    depth: np.ndarray,
    max_elements: int = 16,
) -> tuple[np.ndarray, list[dict[str, Any]]]:
    """Segment a 360° panorama into clean clickable elements using color + depth + band."""
    h, w = rgb.shape[:2]
    total = float(h * w)

    # Smooth slightly so textures (wood planks, fabric grain) stay coherent
    work = np.stack(
        [_wrap_gauss(rgb[..., c].astype(np.float32), sigma=(1.6, 2.2)) for c in range(3)],
        axis=2,
    )
    work_u8 = np.clip(work, 0, 255).astype(np.uint8)
    v = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]

    # Build a compact quantization key combining coarse vertical band + coarse RGB
    # Vertical bands: 0=ceiling, 1=upper/mid wall, 2=lower/furniture, 3=floor
    v2d = np.broadcast_to(v, (h, w))
    band = np.zeros((h, w), dtype=np.int32)
    band[(v2d >= 0.34) & (v2d < 0.58)] = 1
    band[(v2d >= 0.58) & (v2d < 0.69)] = 2
    band[v2d >= 0.69] = 3

    # Coarse 4-level quantization per RGB channel (keeps distinct colors/objects apart)
    q = (work_u8 // 52).astype(np.int32)
    d_q = np.clip((depth * 2.5).astype(np.int32), 0, 2)
    key = band * 10000 + q[..., 0] * 100 + q[..., 1] * 10 + q[..., 2] + d_q * 1000

    # Connected components per unique key
    seg_raw = np.zeros((h, w), dtype=np.int32)
    next_id = 1
    min_blob_px = max(32, int(total * 0.0055))
    struct = np.ones((3, 3), dtype=bool)
    for k in np.unique(key):
        mask = key == k
        if int(mask.sum()) < min_blob_px:
            continue
        lbl, count = ndimage.label(mask, structure=struct)
        sizes = np.bincount(lbl.ravel())
        for cid in range(1, count + 1):
            if sizes[cid] >= min_blob_px:
                seg_raw[lbl == cid] = next_id
                next_id += 1

    # Merge any tiny leftover holes into nearest labeled region
    if int((seg_raw > 0).sum()) == 0:
        seg_raw[:] = 1
        next_id = 2
    elif bool((seg_raw == 0).any()):
        _, inds = ndimage.distance_transform_edt(seg_raw == 0, return_indices=True)
        seg_raw = seg_raw[inds[0], inds[1]]

    # Keep the largest max_elements regions; merge any overflow into nearest kept region
    ids, counts = np.unique(seg_raw, return_counts=True)
    order = np.argsort(-counts)
    kept_ids = ids[order[:max_elements]]
    keep_mask = np.isin(seg_raw, kept_ids)
    if not bool(keep_mask.all()):
        _, inds = ndimage.distance_transform_edt(~keep_mask, return_indices=True)
        seg_raw = np.where(keep_mask, seg_raw, seg_raw[inds[0], inds[1]])
        ids, counts = np.unique(seg_raw, return_counts=True)
        order = np.argsort(-counts)
        kept_ids = ids[order]

    # Reference wall color from middle band for smarter naming
    mid_lo, mid_hi = int(h * 0.34), int(h * 0.66)
    wall_ref = np.median(rgb[mid_lo:mid_hi].reshape(-1, 3), axis=0)

    # Remap to contiguous uint8 IDs 1..N and build metadata
    seg_out = np.zeros((h, w), dtype=np.uint8)
    elements: list[dict[str, Any]] = []
    counters = {"ceiling": 0, "floor": 0, "wall": 0, "window": 0, "door": 0, "furniture": 0, "decor": 0}
    ys = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]

    for new_id, old_id in enumerate(kept_ids, start=1):
        mask = seg_raw == old_id
        px_count = int(mask.sum())
        if px_count == 0:
            continue
        seg_out[mask] = new_id
        area_pct = round(100.0 * px_count / total, 2)
        mean_rgb = rgb[mask].mean(axis=0)
        mean_v = float(np.broadcast_to(ys, (h, w))[mask].mean())
        mean_depth = float(depth[mask].mean())
        name, category = _classify_region(mean_rgb, mean_v, mean_depth, area_pct, wall_ref, counters)
        elements.append({
            "id": int(new_id),
            "name": name,
            "category": category,
            "color": _rgb_to_hex(mean_rgb),
            "area_pct": area_pct,
            "depth_avg": round(mean_depth, 3),
        })

    # Sort nicely: ceiling, walls, windows, doors, furniture, decor, floor
    cat_order = {"ceiling": 0, "wall": 1, "window": 2, "door": 3, "furniture": 4, "decor": 5, "floor": 6}
    elements.sort(key=lambda e: (cat_order.get(e["category"], 9), -e["area_pct"], e["id"]))
    return seg_out, elements


def _store_png(img: Image.Image, out_folder: Path) -> str:
    """Save a lossless PNG keyed by SHA-256 hex ID."""
    buf = io.BytesIO()
    img.save(buf, format="PNG", optimize=True)
    raw = buf.getvalue()
    image_id = hashlib.sha256(raw).hexdigest()
    out_folder.mkdir(parents=True, exist_ok=True)
    path = out_folder / f"{image_id}.png"
    if not path.exists():
        path.write_bytes(raw)
    return image_id


def generate_pano_depth_and_elements(
    image_path: Path,
    out_folder: Path,
    max_width: int = 1024,
    max_elements: int = 16,
) -> dict[str, Any]:
    """Generate and persist depth PNG + lossless element segmentation PNG for a 360° panorama."""
    with Image.open(image_path) as src:
        rgb_img = src.convert("RGB")
        if rgb_img.width > max_width:
            new_h = max(16, int(round(rgb_img.height * (max_width / rgb_img.width))))
            rgb_img = rgb_img.resize((max_width, new_h), Image.Resampling.LANCZOS)
        rgb = np.asarray(rgb_img, dtype=np.uint8)

    depth = estimate_pano_depth(rgb)
    seg_map, elements = segment_pano_elements(rgb, depth, max_elements=max_elements)

    depth_u8 = np.clip(np.round(depth * 255.0), 0, 255).astype(np.uint8)
    depth_id = _store_png(Image.fromarray(depth_u8, mode="L"), out_folder)
    seg_id = _store_png(Image.fromarray(seg_map, mode="L"), out_folder)

    return {
        "depth_image": depth_id,
        "seg_image": seg_id,
        "elements": elements,
        "width": int(rgb.shape[1]),
        "height": int(rgb.shape[0]),
    }
