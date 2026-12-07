"""
Hierarchical Exported Materials library & preset manager for Road Texture Agent.

Disk layout (mirrors the Export Web Scene / Mobile UI tree 1:1):
  road_texture/exported_materials/
    Main Preset/
      Wood/
        Warm Oak Plank/        (material.json, albedo.png, normal.png, roughness.png, thumb.png)
        Dark Walnut/
        Natural Teak/
      Concrete/
        Architectural Smooth/
        Board-Formed Raw/
        Exposed Aggregate/
      Metal/
        Brushed Steel/
        Forged Dark Iron/
        Warm Brushed Brass/
      Glass/
        Clear Architectural/
        Tinted Blue-Grey/
        Frosted Privacy/
      Fabric/
        Woven Linen Beige/
        Charcoal Tweed/
        Navy Canvas Weave/
      Silk/
        Ivory Satin Silk/
        Champagne Shimmer/
        Deep Emerald Silk/
      Aluminum/
        Brushed Silver/
        Anodized Bronze/
        Matte Black Aluminum/
      Plastic/
        Matte White Polymer/
        Glossy Charcoal ABS/
        Soft-Touch Slate/

Users can manually create/edit/delete folders in Explorer under
`road_texture/exported_materials/` and click "Update" in the UI to reload live,
or manipulate the tree / add new material slots in the UI and save as a new preset.
"""

from __future__ import annotations

import base64
import io
import json
import math
import os
import re
import shutil
from pathlib import Path
from typing import Any
from urllib.parse import quote

from PIL import Image, ImageDraw, ImageFilter

MAIN_PRESET_NAME = "Main Preset"

# 8 categories x 3 realistic PBR variants = 24 built-in preset materials
DEFAULT_LIBRARY: list[tuple[str, list[dict[str, Any]]]] = [
    ("Wood", [
        {"name": "Warm Oak Plank", "pattern": "wood", "color": "#b98958", "color2": "#8d5d34", "roughness": 0.58, "metalness": 0.0, "seed": 11},
        {"name": "Dark Walnut", "pattern": "wood", "color": "#5c3c27", "color2": "#3b2314", "roughness": 0.48, "metalness": 0.0, "seed": 23},
        {"name": "Natural Teak", "pattern": "wood", "color": "#a87243", "color2": "#7b4d27", "roughness": 0.54, "metalness": 0.0, "seed": 37},
    ]),
    ("Concrete", [
        {"name": "Architectural Smooth", "pattern": "concrete", "color": "#b9bab6", "color2": "#9d9e9a", "roughness": 0.78, "metalness": 0.0, "seed": 41},
        {"name": "Board-Formed Raw", "pattern": "concrete_board", "color": "#9b9d98", "color2": "#7c7e79", "roughness": 0.86, "metalness": 0.0, "seed": 53},
        {"name": "Exposed Aggregate", "pattern": "concrete_agg", "color": "#a7a49c", "color2": "#7a766d", "roughness": 0.90, "metalness": 0.0, "seed": 67},
    ]),
    ("Metal", [
        {"name": "Brushed Steel", "pattern": "brushed", "color": "#b8c0c8", "color2": "#8f98a2", "roughness": 0.28, "metalness": 0.92, "seed": 71},
        {"name": "Forged Dark Iron", "pattern": "metal_hammered", "color": "#45494e", "color2": "#2b2e33", "roughness": 0.44, "metalness": 0.88, "seed": 83},
        {"name": "Warm Brushed Brass", "pattern": "brushed", "color": "#cfa95c", "color2": "#9f7b35", "roughness": 0.26, "metalness": 0.94, "seed": 97},
    ]),
    ("Glass", [
        {"name": "Clear Architectural", "pattern": "glass", "color": "#cfe6f2", "color2": "#9dc6dc", "roughness": 0.05, "metalness": 0.05, "opacity": 0.34, "transmission": 0.86, "seed": 101},
        {"name": "Tinted Blue-Grey", "pattern": "glass", "color": "#5b7d94", "color2": "#355368", "roughness": 0.08, "metalness": 0.12, "opacity": 0.52, "transmission": 0.65, "seed": 113},
        {"name": "Frosted Privacy", "pattern": "glass_frosted", "color": "#dce7ee", "color2": "#b7cad6", "roughness": 0.42, "metalness": 0.02, "opacity": 0.68, "transmission": 0.45, "seed": 127},
    ]),
    ("Fabric", [
        {"name": "Woven Linen Beige", "pattern": "fabric", "color": "#cfc3b0", "color2": "#b4a48d", "roughness": 0.88, "metalness": 0.0, "sheen": 0.35, "seed": 131},
        {"name": "Charcoal Tweed", "pattern": "fabric_tweed", "color": "#4a4e54", "color2": "#2f3338", "roughness": 0.92, "metalness": 0.0, "sheen": 0.25, "seed": 149},
        {"name": "Navy Canvas Weave", "pattern": "fabric", "color": "#344966", "color2": "#24344c", "roughness": 0.86, "metalness": 0.0, "sheen": 0.30, "seed": 157},
    ]),
    ("Silk", [
        {"name": "Ivory Satin Silk", "pattern": "silk", "color": "#efe8dc", "color2": "#d6cbb8", "roughness": 0.28, "metalness": 0.05, "sheen": 0.85, "seed": 163},
        {"name": "Champagne Shimmer", "pattern": "silk", "color": "#dcc3a1", "color2": "#b99a72", "roughness": 0.24, "metalness": 0.10, "sheen": 0.92, "seed": 179},
        {"name": "Deep Emerald Silk", "pattern": "silk", "color": "#1e6353", "color2": "#104036", "roughness": 0.26, "metalness": 0.08, "sheen": 0.90, "seed": 191},
    ]),
    ("Aluminum", [
        {"name": "Brushed Silver", "pattern": "brushed", "color": "#cfd6dd", "color2": "#aeb7c0", "roughness": 0.24, "metalness": 0.95, "seed": 197},
        {"name": "Anodized Bronze", "pattern": "brushed", "color": "#7b6552", "color2": "#584637", "roughness": 0.32, "metalness": 0.88, "seed": 211},
        {"name": "Matte Black Aluminum", "pattern": "anodized", "color": "#2d3137", "color2": "#1d2025", "roughness": 0.42, "metalness": 0.82, "seed": 223},
    ]),
    ("Plastic", [
        {"name": "Matte White Polymer", "pattern": "plastic_matte", "color": "#e9edf2", "color2": "#d5dce4", "roughness": 0.56, "metalness": 0.0, "clearcoat": 0.10, "seed": 229},
        {"name": "Glossy Charcoal ABS", "pattern": "plastic_gloss", "color": "#343942", "color2": "#22262d", "roughness": 0.14, "metalness": 0.0, "clearcoat": 0.85, "seed": 239},
        {"name": "Soft-Touch Slate", "pattern": "plastic_matte", "color": "#64748b", "color2": "#4f5d72", "roughness": 0.68, "metalness": 0.0, "clearcoat": 0.05, "seed": 251},
    ]),
    ("Grass", [
        {"name": "Lush Lawn Grass", "pattern": "grass", "color": "#4f8a3e", "color2": "#2e5c24", "roughness": 0.86, "metalness": 0.0, "seed": 263},
        {"name": "Dry Meadow Grass", "pattern": "grass", "color": "#8b924c", "color2": "#5d6230", "roughness": 0.90, "metalness": 0.0, "seed": 277},
        {"name": "Golf Turf Grass", "pattern": "grass_turf", "color": "#3b7f36", "color2": "#2a6127", "roughness": 0.78, "metalness": 0.0, "seed": 293},
    ]),
]


def _hex_to_rgb(hex_col: str) -> tuple[int, int, int]:
    h = (hex_col or "#94a3b8").strip().lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    if len(h) != 6:
        return (148, 163, 184)
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


def _lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def _clamp8(v: float) -> int:
    return 0 if v < 0 else (255 if v > 255 else int(round(v)))


def _hash2(x: int, y: int, seed: int) -> float:
    n = (x * 374761393 + y * 668265263 + seed * 1442695041) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFF) / 65535.0


def _sanitize_name(name: str, fallback: str = "Untitled") -> str:
    clean = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", (name or "").strip())
    clean = re.sub(r"\s+", " ", clean).strip(" .")
    return clean[:64] or fallback


def _generate_pbr_maps(spec: dict[str, Any], size: int = 128) -> tuple[Image.Image, Image.Image, Image.Image, Image.Image]:
    """Generate seamless procedural albedo, normal, roughness, and 64x64 sphere-lit thumbnail PNGs."""
    pat = spec.get("pattern", "plastic_matte")
    c1 = _hex_to_rgb(spec.get("color", "#94a3b8"))
    c2 = _hex_to_rgb(spec.get("color2", spec.get("color", "#64748b")))
    base_rough = float(spec.get("roughness", 0.5))
    seed = int(spec.get("seed", 17))

    albedo = Image.new("RGB", (size, size))
    rough_im = Image.new("L", (size, size))
    height_grid = [[0.5] * size for _ in range(size)]
    apx = albedo.load()
    rpx = rough_im.load()

    two_pi = math.tau
    for y in range(size):
        ny = y / size
        for x in range(size):
            nx = x / size
            n0 = _hash2(x, y, seed)
            n1 = _hash2(x // 2, y // 2, seed + 5)
            n2 = _hash2(x // 4, y // 4, seed + 13)

            if pat == "wood":
                # Wood plank grain + subtle plank seam
                wobble = math.sin(nx * two_pi * 2.0 + seed) * 0.14 + (n2 - 0.5) * 0.18
                rings = 0.5 + 0.5 * math.sin((ny * 14.0 + wobble * 5.0) * math.pi)
                streak = 0.5 + 0.5 * math.sin((ny * 42.0 + nx * 2.0 + n1) * math.pi)
                t = 0.55 * rings + 0.30 * streak + 0.15 * n0
                seam = 1.0 if (y % (size // 4) == 0) else 0.0
                t = max(0.0, t - seam * 0.45)
                h = 0.55 - t * 0.18 - seam * 0.35
                rv = base_rough + (t - 0.5) * 0.14 + seam * 0.25
            elif pat in ("concrete", "concrete_board", "concrete_agg"):
                blotch = 0.5 * n2 + 0.3 * n1 + 0.2 * n0
                if pat == "concrete_board":
                    seam = 1.0 if (y % (size // 4) == 0) else 0.0
                    t = max(0.0, blotch - seam * 0.3)
                    h = blotch * 0.45 - seam * 0.35
                elif pat == "concrete_agg":
                    speck = 1.0 if n0 > 0.78 else (0.0 if n0 < 0.18 else 0.5)
                    t = 0.55 * blotch + 0.45 * speck
                    h = 0.4 * blotch + 0.6 * speck
                else:
                    t = blotch
                    h = 0.4 + 0.25 * blotch
                rv = base_rough + (blotch - 0.5) * 0.18
            elif pat in ("brushed", "anodized"):
                # Fine horizontal brushed metal streaks
                row_n = _hash2(x // 8, y, seed)
                fine = 0.65 * row_n + 0.25 * _hash2(x // 3, y, seed + 9) + 0.10 * n0
                t = fine if pat == "brushed" else (0.5 * fine + 0.5 * n1)
                h = 0.45 + 0.15 * t
                rv = base_rough + (t - 0.5) * 0.12
            elif pat == "metal_hammered":
                dimple = 0.5 + 0.5 * math.sin(nx * two_pi * 6.0 + n2 * 3.0) * math.cos(ny * two_pi * 6.0 + n2 * 3.0)
                t = 0.6 * dimple + 0.4 * n1
                h = 0.35 + 0.45 * dimple
                rv = base_rough + (0.5 - dimple) * 0.22
            elif pat in ("glass", "glass_frosted"):
                diag = 0.5 + 0.5 * math.sin((nx * 1.2 + ny * 0.8) * two_pi)
                t = 0.7 * diag + 0.3 * (n0 if pat == "glass_frosted" else 0.5)
                h = 0.5 + (0.12 * n0 if pat == "glass_frosted" else 0.02 * diag)
                rv = base_rough + (0.14 * (n0 - 0.5) if pat == "glass_frosted" else 0.0)
            elif pat in ("fabric", "fabric_tweed"):
                wx = 0.5 + 0.5 * math.sin(nx * two_pi * (size / 4.0))
                wy = 0.5 + 0.5 * math.sin(ny * two_pi * (size / 4.0))
                weave = wx if ((x // 2 + y // 2) % 2 == 0) else wy
                t = 0.62 * weave + 0.23 * n1 + 0.15 * n0
                if pat == "fabric_tweed":
                    t = 0.5 * t + 0.5 * _hash2(x // 2, y // 2, seed + 31)
                h = 0.3 + 0.5 * weave
                rv = base_rough + (0.5 - weave) * 0.12
            elif pat == "silk":
                # Flowing satin wave + diagonal sheen
                wave = 0.5 + 0.5 * math.sin((nx * 2.0 + ny * 3.0) * two_pi + math.sin(ny * two_pi * 2.0) * 0.8)
                t = 0.82 * wave + 0.18 * (0.5 + 0.5 * math.sin(nx * two_pi * 24.0))
                h = 0.45 + 0.2 * wave
                rv = base_rough + (0.5 - wave) * 0.10
            elif pat in ("grass", "grass_turf"):
                # Fine organic grass blades + subtle patchiness (or mown stripes for turf)
                blade = _hash2(x, y // 2, seed) * 0.55 + n0 * 0.45
                patch = 0.5 + 0.5 * math.sin(nx * two_pi * 3.0 + n2 * 2.5) * math.cos(ny * two_pi * 3.0)
                if pat == "grass_turf":
                    stripe = 0.5 + 0.5 * math.sin(nx * two_pi * 4.0)
                    t = 0.45 * blade + 0.35 * stripe + 0.20 * patch
                else:
                    t = 0.55 * blade + 0.30 * patch + 0.15 * n1
                h = 0.25 + 0.70 * blade
                rv = base_rough + (0.5 - blade) * 0.14
            else:
                # Plastic matte / gloss
                t = 0.75 * n2 + 0.25 * n0 if pat == "plastic_matte" else 0.5 + 0.15 * math.sin((nx + ny) * two_pi)
                h = 0.48 + (0.08 * n0 if pat == "plastic_matte" else 0.02)
                rv = base_rough + (0.06 * (n0 - 0.5) if pat == "plastic_matte" else 0.0)

            t = max(0.0, min(1.0, t))
            apx[x, y] = (
                _clamp8(_lerp(c2[0], c1[0], t)),
                _clamp8(_lerp(c2[1], c1[1], t)),
                _clamp8(_lerp(c2[2], c1[2], t)),
            )
            rpx[x, y] = _clamp8(max(0.02, min(0.99, rv)) * 255.0)
            height_grid[y][x] = h

    # Derive tangent-space normal map from height_grid
    normal = Image.new("RGB", (size, size))
    npx = normal.load()
    strength = 2.4
    for y in range(size):
        ym = (y - 1) % size
        yp = (y + 1) % size
        for x in range(size):
            xm = (x - 1) % size
            xp = (x + 1) % size
            dx = (height_grid[y][xp] - height_grid[y][xm]) * strength
            dy = (height_grid[yp][x] - height_grid[ym][x]) * strength
            dz = 1.0
            inv = 1.0 / math.sqrt(dx * dx + dy * dy + dz * dz)
            npx[x, y] = (
                _clamp8((-dx * inv * 0.5 + 0.5) * 255.0),
                _clamp8((-dy * inv * 0.5 + 0.5) * 255.0),
                _clamp8((dz * inv * 0.5 + 0.5) * 255.0),
            )

    # Render a clean 64x64 sphere-shaded material preview thumbnail
    thumb = _render_material_thumb(albedo, float(spec.get("roughness", 0.5)), float(spec.get("metalness", 0.0)), float(spec.get("opacity", 1.0)))
    return albedo, normal, rough_im, thumb


def _render_material_thumb(albedo: Image.Image, roughness: float, metalness: float, opacity: float = 1.0, size: int = 64) -> Image.Image:
    """Create a 64x64 shaded swatch thumbnail from an albedo image + PBR parameters."""
    tex = albedo.convert("RGB").resize((size, size), Image.BILINEAR)
    tpx = tex.load()
    out = Image.new("RGB", (size, size), (15, 23, 42))
    opx = out.load()

    # Light direction normalized
    lx, ly, lz = -0.45, -0.52, 0.72
    ll = math.sqrt(lx * lx + ly * ly + lz * lz)
    lx, ly, lz = lx / ll, ly / ll, lz / ll
    hx, hy, hz = lx, ly, lz + 1.0
    hl = math.sqrt(hx * hx + hy * hy + hz * hz)
    hx, hy, hz = hx / hl, hy / hl, hz / hl

    shininess = max(4.0, (1.0 - max(0.04, min(0.98, roughness))) ** 2 * 140.0)
    spec_gain = 0.25 + 0.65 * (1.0 - roughness) + 0.25 * metalness

    half = size * 0.5
    rad = size * 0.44
    for y in range(size):
        for x in range(size):
            dx = (x + 0.5 - half) / rad
            dy = (y + 0.5 - half) / rad
            r2 = dx * dx + dy * dy
            if r2 > 1.0:
                # Subtle dark studio checker behind transparent glass
                chk = 22 if ((x // 8 + y // 8) % 2 == 0) else 15
                opx[x, y] = (chk, chk + 6, chk + 18)
                continue
            nz = math.sqrt(max(0.0, 1.0 - r2))
            ndotl = max(0.0, dx * lx + dy * ly + nz * lz)
            ndoth = max(0.0, dx * hx + dy * hy + nz * hz)
            spec = (ndoth ** shininess) * spec_gain
            rim = ((1.0 - nz) ** 2.4) * (0.28 + 0.35 * (1.0 - opacity))

            # Spherical UV sample
            u = int(((math.atan2(dx, nz) / math.pi) * 0.5 + 0.5) * (size - 1)) % size
            v = int((dy * 0.5 + 0.5) * (size - 1)) % size
            br, bg, bb = tpx[u, v]
            diff = 0.26 + 0.78 * ndotl
            if opacity < 0.95:
                bg_c = 42 if ((x // 6 + y // 6) % 2 == 0) else 26
                br = _lerp(bg_c, br, opacity)
                bg = _lerp(bg_c + 8, bg, opacity)
                bb = _lerp(bg_c + 18, bb, opacity)

            sr = _lerp(255.0, br, metalness * 0.75) * spec
            sg = _lerp(255.0, bg, metalness * 0.75) * spec
            sb = _lerp(255.0, bb, metalness * 0.75) * spec

            opx[x, y] = (
                _clamp8(br * diff + sr + rim * 165),
                _clamp8(bg * diff + sg + rim * 195),
                _clamp8(bb * diff + sb + rim * 235),
            )
    return out


def ensure_default_library(base_dir: Path) -> Path:
    """Ensure `exported_materials/Main Preset/<Category>/<Variant>/` exists on disk."""
    base_dir.mkdir(parents=True, exist_ok=True)
    main_dir = base_dir / MAIN_PRESET_NAME
    main_dir.mkdir(parents=True, exist_ok=True)
    for category, variants in DEFAULT_LIBRARY:
        cat_dir = main_dir / category
        if cat_dir.exists() and any(cat_dir.iterdir()):
            continue
        cat_dir.mkdir(parents=True, exist_ok=True)
        for spec in variants:
            v_dir = cat_dir / spec["name"]
            v_dir.mkdir(parents=True, exist_ok=True)
            meta_path = v_dir / "material.json"
            if not meta_path.exists():
                albedo, normal, rough_im, thumb = _generate_pbr_maps(spec)
                albedo.save(v_dir / "albedo.png", format="PNG")
                normal.save(v_dir / "normal.png", format="PNG")
                rough_im.save(v_dir / "roughness.png", format="PNG")
                thumb.save(v_dir / "thumb.png", format="PNG")
                meta = {
                    "name": spec["name"],
                    "category": category,
                    "color": spec["color"],
                    "roughness": spec["roughness"],
                    "metalness": spec["metalness"],
                    "opacity": spec.get("opacity", 1.0),
                    "transmission": spec.get("transmission", 0.0),
                    "sheen": spec.get("sheen", 0.0),
                    "clearcoat": spec.get("clearcoat", 0.0),
                    "repeat": [2, 2],
                    "map": "albedo.png",
                    "normalMap": "normal.png",
                    "roughnessMap": "roughness.png",
                    "thumbnail": "thumb.png",
                }
                meta_path.write_text(json.dumps(meta, indent=2), encoding="utf-8")
    return base_dir


def _file_url(rel_path: Path) -> str:
    return "/api/exported_materials/file?p=" + quote(rel_path.as_posix(), safe="/")


def _find_first_image(folder: Path, preferred: tuple[str, ...]) -> Path | None:
    for name in preferred:
        p = folder / name
        if p.is_file():
            return p
    for ext in (".png", ".jpg", ".jpeg", ".webp"):
        for p in sorted(folder.glob(f"*{ext}")):
            if p.name.lower() not in ("normal.png", "roughness.png", "thumb.png"):
                return p
    return None


def scan_preset_tree(base_dir: Path, preset_name: str) -> list[dict[str, Any]]:
    """
    Scan `<base_dir>/<preset_name>/<Category>/<Variant>/` live from disk.
    Also tolerates folders added manually by the user in Explorer that only
    contain an image file (no material.json required).
    """
    preset_dir = base_dir / preset_name
    if not preset_dir.is_dir():
        return []

    categories: list[dict[str, Any]] = []
    # Keep default category order first, then any custom user categories alphabetically
    default_order = {cat: idx for idx, (cat, _) in enumerate(DEFAULT_LIBRARY)}
    cat_dirs = [d for d in preset_dir.iterdir() if d.is_dir() and not d.name.startswith(".")]
    cat_dirs.sort(key=lambda d: (default_order.get(d.name, 999), d.name.lower()))

    for cat_dir in cat_dirs:
        variants: list[dict[str, Any]] = []
        v_dirs = sorted([d for d in cat_dir.iterdir() if d.is_dir() and not d.name.startswith(".")], key=lambda d: d.name.lower())
        for v_dir in v_dirs:
            meta: dict[str, Any] = {}
            meta_file = v_dir / "material.json"
            if meta_file.is_file():
                try:
                    meta = json.loads(meta_file.read_text(encoding="utf-8"))
                except Exception:
                    meta = {}

            albedo_f = _find_first_image(v_dir, (meta.get("map") or "albedo.png", "albedo.jpg", "diffuse.png", "color.png"))
            normal_f = v_dir / (meta.get("normalMap") or "normal.png")
            rough_f = v_dir / (meta.get("roughnessMap") or "roughness.png")
            thumb_f = v_dir / (meta.get("thumbnail") or "thumb.png")

            # Auto-generate thumb.png if user dropped a texture manually in Explorer
            if not thumb_f.is_file() and albedo_f and albedo_f.is_file():
                try:
                    im = Image.open(albedo_f)
                    _render_material_thumb(im, float(meta.get("roughness", 0.55)), float(meta.get("metalness", 0.0))).save(thumb_f, format="PNG")
                except Exception:
                    thumb_f = albedo_f

            rel_id = v_dir.relative_to(base_dir).as_posix()
            variants.append({
                "id": rel_id,
                "name": meta.get("name") or v_dir.name,
                "category": cat_dir.name,
                "color": meta.get("color", "#94a3b8"),
                "roughness": float(meta.get("roughness", 0.55)),
                "metalness": float(meta.get("metalness", 0.0)),
                "opacity": float(meta.get("opacity", 1.0)),
                "transmission": float(meta.get("transmission", 0.0)),
                "sheen": float(meta.get("sheen", 0.0)),
                "clearcoat": float(meta.get("clearcoat", 0.0)),
                "repeat": meta.get("repeat", [2, 2]),
                "thumbnail": _file_url(thumb_f.relative_to(base_dir)) if thumb_f.is_file() else "",
                "map": _file_url(albedo_f.relative_to(base_dir)) if (albedo_f and albedo_f.is_file()) else "",
                "normalMap": _file_url(normal_f.relative_to(base_dir)) if normal_f.is_file() else "",
                "roughnessMap": _file_url(rough_f.relative_to(base_dir)) if rough_f.is_file() else "",
            })

        # Also support loose image files directly inside a Category folder (user dropped PNGs directly into Wood/)
        for loose in sorted(cat_dir.iterdir(), key=lambda p: p.name.lower()):
            if loose.is_file() and loose.suffix.lower() in (".png", ".jpg", ".jpeg", ".webp"):
                rel = loose.relative_to(base_dir)
                variants.append({
                    "id": rel.as_posix(),
                    "name": loose.stem,
                    "category": cat_dir.name,
                    "color": "#cbd5e1",
                    "roughness": 0.55,
                    "metalness": 0.0,
                    "opacity": 1.0,
                    "transmission": 0.0,
                    "sheen": 0.0,
                    "clearcoat": 0.0,
                    "repeat": [2, 2],
                    "thumbnail": _file_url(rel),
                    "map": _file_url(rel),
                    "normalMap": "",
                    "roughnessMap": "",
                })

        if variants:
            categories.append({
                "category": cat_dir.name,
                "thumbnail": variants[0].get("thumbnail", ""),
                "variants": variants,
            })

    return categories


def list_presets(base_dir: Path) -> list[str]:
    ensure_default_library(base_dir)
    names = [d.name for d in base_dir.iterdir() if d.is_dir() and not d.name.startswith(".")]
    names.sort(key=lambda n: (0 if n == MAIN_PRESET_NAME else 1, n.lower()))
    return names


def _decode_data_url(data_url: str) -> bytes | None:
    if not data_url or not isinstance(data_url, str) or not data_url.startswith("data:"):
        return None
    if "," not in data_url:
        return None
    try:
        return base64.b64decode(data_url.split(",", 1)[1])
    except Exception:
        return None


def save_preset_tree(base_dir: Path, preset_name: str, categories: list[dict[str, Any]]) -> str:
    """
    Persist a modified material tree as a real folder hierarchy on disk under
    `exported_materials/<preset_name>/<Category>/<Variant>/`.
    """
    ensure_default_library(base_dir)
    safe_preset = _sanitize_name(preset_name, "Custom Preset")
    dest_root = base_dir / safe_preset

    # Stage into a temporary sibling folder first so overwriting an existing preset
    # can still copy texture files from itself before swapping cleanly
    tmp_root = base_dir / f".tmp_{safe_preset}_{os.getpid()}"
    if tmp_root.exists():
        shutil.rmtree(tmp_root, ignore_errors=True)
    tmp_root.mkdir(parents=True, exist_ok=True)

    try:
        for cat in categories or []:
            cat_name = _sanitize_name(cat.get("category") or "Custom", "Custom")
            variants = cat.get("variants") or []
            if not variants:
                continue
            cat_dir = tmp_root / cat_name
            cat_dir.mkdir(parents=True, exist_ok=True)

            for v in variants:
                v_name = _sanitize_name(v.get("name") or "Material", "Material")
                v_dir = cat_dir / v_name
                v_dir.mkdir(parents=True, exist_ok=True)

                # Copy existing texture files if this variant came from an existing folder on disk
                src_id = str(v.get("id") or "")
                src_dir = (base_dir / src_id).resolve() if src_id else None
                copied_any = False
                if src_dir and src_dir.is_dir() and str(src_dir).startswith(str(base_dir.resolve())):
                    for fname in ("albedo.png", "normal.png", "roughness.png", "thumb.png"):
                        sf = src_dir / fname
                        if sf.is_file():
                            shutil.copy2(sf, v_dir / fname)
                            copied_any = True

                # If user uploaded a custom texture data URL for a newly added slot
                custom_tex = _decode_data_url(v.get("textureDataUrl") or "")
                if custom_tex:
                    im = Image.open(io.BytesIO(custom_tex)).convert("RGB")
                    im.save(v_dir / "albedo.png", format="PNG")
                    _render_material_thumb(im, float(v.get("roughness", 0.55)), float(v.get("metalness", 0.0)), float(v.get("opacity", 1.0))).save(v_dir / "thumb.png", format="PNG")
                    copied_any = True
                elif not copied_any:
                    # Generate clean procedural PBR maps from the slot's color/roughness/metalness
                    albedo, normal, rough_im, thumb = _generate_pbr_maps({
                        "pattern": "brushed" if float(v.get("metalness", 0.0)) > 0.5 else "plastic_matte",
                        "color": v.get("color", "#94a3b8"),
                        "color2": v.get("color", "#94a3b8"),
                        "roughness": float(v.get("roughness", 0.55)),
                        "metalness": float(v.get("metalness", 0.0)),
                        "opacity": float(v.get("opacity", 1.0)),
                        "seed": abs(hash(v_name)) % 997 + 1,
                    })
                    albedo.save(v_dir / "albedo.png", format="PNG")
                    normal.save(v_dir / "normal.png", format="PNG")
                    rough_im.save(v_dir / "roughness.png", format="PNG")
                    thumb.save(v_dir / "thumb.png", format="PNG")

                meta = {
                    "name": v_name,
                    "category": cat_name,
                    "color": v.get("color", "#94a3b8"),
                    "roughness": float(v.get("roughness", 0.55)),
                    "metalness": float(v.get("metalness", 0.0)),
                    "opacity": float(v.get("opacity", 1.0)),
                    "transmission": float(v.get("transmission", 0.0)),
                    "sheen": float(v.get("sheen", 0.0)),
                    "clearcoat": float(v.get("clearcoat", 0.0)),
                    "repeat": v.get("repeat", [2, 2]),
                    "map": "albedo.png" if (v_dir / "albedo.png").is_file() else "",
                    "normalMap": "normal.png" if (v_dir / "normal.png").is_file() else "",
                    "roughnessMap": "roughness.png" if (v_dir / "roughness.png").is_file() else "",
                    "thumbnail": "thumb.png" if (v_dir / "thumb.png").is_file() else "",
                }
                (v_dir / "material.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")

        if dest_root.exists():
            shutil.rmtree(dest_root, ignore_errors=True)
        tmp_root.rename(dest_root)
    except Exception:
        shutil.rmtree(tmp_root, ignore_errors=True)
        raise

    return safe_preset


def register(app, base_dir: Path):
    """Register Exported Materials preset & folder-sync endpoints on FastAPI app."""
    from fastapi import HTTPException, Query, Request
    from fastapi.responses import FileResponse, JSONResponse

    ensure_default_library(base_dir)

    @app.get("/api/exported_materials/presets")
    async def api_list_presets(preset: str = Query(default=MAIN_PRESET_NAME)):
        presets = list_presets(base_dir)
        active = preset if preset in presets else (presets[0] if presets else MAIN_PRESET_NAME)
        tree = scan_preset_tree(base_dir, active)
        return JSONResponse({
            "ok": True,
            "root_path": str(base_dir.resolve()),
            "presets": presets,
            "active_preset": active,
            "tree": tree,
        })

    @app.get("/api/exported_materials/file")
    async def api_get_file(p: str = Query(...)):
        target = (base_dir / p).resolve()
        root_res = base_dir.resolve()
        if not str(target).startswith(str(root_res)) or not target.is_file():
            raise HTTPException(404, "Material asset not found")
        return FileResponse(target)

    @app.post("/api/exported_materials/save_preset")
    async def api_save_preset(request: Request):
        body = await request.json()
        name = (body.get("name") or "").strip()
        categories = body.get("categories") or []
        if not name:
            raise HTTPException(400, "Preset name is required")
        saved_name = save_preset_tree(base_dir, name, categories)
        presets = list_presets(base_dir)
        tree = scan_preset_tree(base_dir, saved_name)
        return JSONResponse({
            "ok": True,
            "saved_preset": saved_name,
            "presets": presets,
            "active_preset": saved_name,
            "tree": tree,
        })
