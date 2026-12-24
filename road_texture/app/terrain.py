"""Real terrain & elevation pipeline for Road Texture Agent.

Supports two elevation sources:
1. Automatic global AWS Terrarium elevation tiles (no API key, Web Mercator z/x/y,
   RGB -> meters: (R * 256 + G + B / 256) - 32768.0).
2. Custom local GeoTIFF (.tif/.tiff) or 16-bit/8-bit PNG DEM upload.

Produces:
- float32 heightmap in meters (relative & absolute)
- optional road-corridor flattening/carving
- slope & cliff classification (Flat, Hills, Mountain, Cliff)
- hypsometric + contour preview PNG & slope/cliff classification PNG
- compact heightgrid JSON for real-time 3D terrain mesh & object snapping
"""

from __future__ import annotations

import io
import json
import math
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Callable

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

TERRARIUM_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
TILE_PX = 256
EARTH_RADIUS_M = 6378137.0
MAX_TILES = 64


def _lonlat_to_tile_xy(lon: float, lat: float, zoom: int) -> tuple[float, float]:
    lat_c = max(-85.05112878, min(85.05112878, float(lat)))
    n = 2.0 ** zoom
    x = (float(lon) + 180.0) / 360.0 * n
    lat_rad = math.radians(lat_c)
    y = (1.0 - math.asinh(math.tan(lat_rad)) / math.pi) / 2.0 * n
    return x, y


def bounds_span_m(bounds: tuple[float, float, float, float]) -> tuple[float, float]:
    """Return approximate ground (width_m, depth_m) for (west, east, north, south)."""
    west, east, north, south = [float(v) for v in bounds]
    mid_lat = math.radians((north + south) * 0.5)
    m_per_deg_lat = 111132.92 - 559.82 * math.cos(2 * mid_lat) + 1.175 * math.cos(4 * mid_lat)
    m_per_deg_lon = 111412.84 * math.cos(mid_lat) - 93.5 * math.cos(3 * mid_lat)
    width_m = max(10.0, abs(east - west) * abs(m_per_deg_lon))
    depth_m = max(10.0, abs(north - south) * abs(m_per_deg_lat))
    return round(width_m, 2), round(depth_m, 2)


def decode_terrarium_rgb(rgb: np.ndarray) -> np.ndarray:
    """Decode Mapzen/AWS Terrarium RGB uint8 array into float32 elevation in meters."""
    r = rgb[..., 0].astype(np.float32)
    g = rgb[..., 1].astype(np.float32)
    b = rgb[..., 2].astype(np.float32)
    return (r * 256.0 + g + b / 256.0) - 32768.0


def _download_terrarium_tile(z: int, x: int, y: int, cache_dir: Path) -> tuple[int, int, np.ndarray]:
    cache_dir.mkdir(parents=True, exist_ok=True)
    cached = cache_dir / f"{z}_{x}_{y}.png"
    if cached.is_file() and cached.stat().st_size > 64:
        with Image.open(cached) as im:
            return x, y, np.asarray(im.convert("RGB"), dtype=np.uint8)
    url = TERRARIUM_URL.format(z=z, x=x, y=y)
    req = urllib.request.Request(url, headers={"User-Agent": "RoadTextureAgent-Terrain/1.0"})
    with urllib.request.urlopen(req, timeout=15) as resp:
        data = resp.read()
    cached.write_bytes(data)
    with Image.open(io.BytesIO(data)) as im:
        return x, y, np.asarray(im.convert("RGB"), dtype=np.uint8)


def fetch_terrarium_dem(
    bounds: tuple[float, float, float, float],
    zoom: int = 14,
    cache_dir: Path | None = None,
    tile_fetcher: Callable[[int, int, int, Path], tuple[int, int, np.ndarray]] | None = None,
) -> tuple[np.ndarray, dict]:
    """Fetch & crop AWS Terrarium elevation tiles for (west, east, north, south).

    Auto-lowers zoom if the requested bounding box exceeds MAX_TILES tiles so downloads
    stay fast and bounded.
    """
    west, east, north, south = [float(v) for v in bounds]
    if west > east:
        west, east = east, west
    if south > north:
        south, north = north, south
    if abs(east - west) < 1e-6 or abs(north - south) < 1e-6:
        raise ValueError("Bounds are too small — provide valid [west, east, north, south] coordinates.")

    z = max(8, min(15, int(zoom)))
    while z > 8:
        fx0, fy0 = _lonlat_to_tile_xy(west, north, z)
        fx1, fy1 = _lonlat_to_tile_xy(east, south, z)
        tx0, tx1 = math.floor(fx0), math.floor(fx1)
        ty0, ty1 = math.floor(fy0), math.floor(fy1)
        count = (tx1 - tx0 + 1) * (ty1 - ty0 + 1)
        if count <= MAX_TILES:
            break
        z -= 1

    fx0, fy0 = _lonlat_to_tile_xy(west, north, z)
    fx1, fy1 = _lonlat_to_tile_xy(east, south, z)
    tx0, tx1 = math.floor(fx0), math.floor(fx1)
    ty0, ty1 = math.floor(fy0), math.floor(fy1)
    nx = tx1 - tx0 + 1
    ny = ty1 - ty0 + 1

    fetcher = tile_fetcher or _download_terrarium_tile
    cdir = cache_dir or (Path.cwd() / "terrain_cache")

    mosaic = np.zeros((ny * TILE_PX, nx * TILE_PX, 3), dtype=np.uint8)
    coords_list = [(tx, ty) for ty in range(ty0, ty1 + 1) for tx in range(tx0, tx1 + 1)]
    with ThreadPoolExecutor(max_workers=min(8, max(1, len(coords_list)))) as ex:
        futs = [ex.submit(fetcher, z, tx, ty, cdir) for tx, ty in coords_list]
        for fut in as_completed(futs):
            tx, ty, tile_rgb = fut.result()
            oy = (ty - ty0) * TILE_PX
            ox = (tx - tx0) * TILE_PX
            mosaic[oy : oy + TILE_PX, ox : ox + TILE_PX] = tile_rgb

    px0 = max(0, int(round((fx0 - tx0) * TILE_PX)))
    py0 = max(0, int(round((fy0 - ty0) * TILE_PX)))
    px1 = min(mosaic.shape[1], max(px0 + 2, int(round((fx1 - tx0) * TILE_PX))))
    py1 = min(mosaic.shape[0], max(py0 + 2, int(round((fy1 - ty0) * TILE_PX))))
    cropped_rgb = mosaic[py0:py1, px0:px1]

    height_m = decode_terrarium_rgb(cropped_rgb)
    # Clean any extreme nodata outliers (< -500 m or > 9000 m)
    bad = ~np.isfinite(height_m) | (height_m < -500.0) | (height_m > 9000.0)
    if np.any(bad):
        good_med = float(np.median(height_m[~bad])) if np.any(~bad) else 0.0
        height_m[bad] = good_med

    width_m, depth_m = bounds_span_m((west, east, north, south))
    meta = {
        "source": "aws_terrarium",
        "sourceLabel": f"AWS Terrarium (z={z})",
        "bounds": [west, east, north, south],
        "zoom": z,
        "tilesFetched": len(coords_list),
        "rawSize": [int(height_m.shape[1]), int(height_m.shape[0])],
        "widthM": width_m,
        "depthM": depth_m,
    }
    return height_m, meta


def load_custom_dem(
    file_path: Path,
    min_elev_m: float | None = None,
    max_elev_m: float | None = None,
    width_m: float | None = None,
    depth_m: float | None = None,
) -> tuple[np.ndarray, dict]:
    """Load a custom GeoTIFF (.tif/.tiff) or 16-bit/8-bit grayscale PNG DEM into float32 meters."""
    ext = file_path.suffix.lower()
    with Image.open(file_path) as im:
        mode = im.mode
        arr = np.asarray(im)
        tags = {}
        try:
            if hasattr(im, "tag_v2") and im.tag_v2:
                # GeoTIFF ModelPixelScaleTag (33550) & ModelTiepointTag (33922)
                if 33550 in im.tag_v2:
                    tags["pixel_scale"] = [float(v) for v in im.tag_v2[33550]]
                if 33922 in im.tag_v2:
                    tags["tiepoint"] = [float(v) for v in im.tag_v2[33922]]
        except Exception:
            pass

    if arr.ndim == 3:
        # Check if Terrarium RGB or convert grayscale
        arr = arr[..., 0].astype(np.float32)
    else:
        arr = arr.astype(np.float32)

    # Handle NaN / common DEM nodata sentinels (-9999, -32768, 65535 on float)
    bad = ~np.isfinite(arr) | (arr <= -9000.0) | (arr >= 1e6)
    if np.any(bad) and np.any(~bad):
        arr[bad] = float(np.median(arr[~bad]))
    elif np.any(bad):
        arr[bad] = 0.0

    is_geotiff_float = ext in (".tif", ".tiff") and mode in ("F", "I", "I;16", "I;16B", "I;16L")
    if min_elev_m is not None and max_elev_m is not None and float(max_elev_m) > float(min_elev_m):
        lo, hi = float(arr.min()), float(arr.max())
        if hi > lo:
            norm = (arr - lo) / (hi - lo)
            height_m = float(min_elev_m) + norm * (float(max_elev_m) - float(min_elev_m))
        else:
            height_m = np.full_like(arr, float(min_elev_m), dtype=np.float32)
    elif is_geotiff_float:
        # Treat GeoTIFF float/signed-int pixel values as direct meters
        height_m = arr.astype(np.float32)
    else:
        # Grayscale PNG/JPG without explicit min/max -> map 0..max to 0..100m default
        lo, hi = float(arr.min()), float(arr.max())
        if hi > lo:
            height_m = (arr - lo) / (hi - lo) * 100.0
        else:
            height_m = np.zeros_like(arr, dtype=np.float32)

    h_px, w_px = height_m.shape
    w_m = float(width_m) if width_m and width_m > 0 else float(w_px * 2.0)
    d_m = float(depth_m) if depth_m and depth_m > 0 else float(h_px * 2.0)

    # If GeoTIFF carries geographic pixel scale in degrees, compute real meters!
    if width_m is None and "pixel_scale" in tags and len(tags["pixel_scale"]) >= 2:
        sx, sy = tags["pixel_scale"][0], tags["pixel_scale"][1]
        if 0 < sx < 1.0 and 0 < sy < 1.0:
            # Degrees per pixel -> estimate span
            lat_ref = tags.get("tiepoint", [0, 0, 0, 0, 24.7, 0])[4] if len(tags.get("tiepoint", [])) >= 5 else 24.7
            w_m, d_m = bounds_span_m((0.0, sx * w_px, lat_ref, lat_ref - sy * h_px))
        elif sx >= 1.0 and sy >= 1.0:
            # Projected meters per pixel
            w_m = round(sx * w_px, 2)
            d_m = round(sy * h_px, 2)

    meta = {
        "source": "custom_dem",
        "sourceLabel": f"Custom DEM ({file_path.name})",
        "fileName": file_path.name,
        "rawSize": [int(w_px), int(h_px)],
        "widthM": round(w_m, 2),
        "depthM": round(d_m, 2),
        "geotiffTags": bool(tags),
    }
    return height_m.astype(np.float32), meta


def _resample_2d(arr: np.ndarray, out_w: int, out_h: int) -> np.ndarray:
    im = Image.fromarray(arr.astype(np.float32), mode="F")
    im = im.resize((out_w, out_h), Image.Resampling.BILINEAR)
    return np.asarray(im, dtype=np.float32)


def _carve_roads(height_m: np.ndarray, road_mask_path: Path, width_m: float, depth_m: float) -> np.ndarray:
    """Smoothly grade/flatten terrain along road corridors so roads drape cleanly without sideways tilt."""
    try:
        with Image.open(road_mask_path) as mim:
            m = np.asarray(mim.convert("L").resize((height_m.shape[1], height_m.shape[0]), Image.Resampling.BILINEAR), dtype=np.float32) / 255.0
    except Exception:
        return height_m
    road_bin = m > 0.35
    if not np.any(road_bin):
        return height_m
    # Smooth centerline elevation along road corridors and blend over ~5m embankment shoulder
    mpp = max(0.5, (width_m / max(1, height_m.shape[1]) + depth_m / max(1, height_m.shape[0])) * 0.5)
    sigma_corridor = max(1.0, min(8.0, 12.0 / mpp))
    smooth_h = ndi.gaussian_filter(height_m, sigma=sigma_corridor)
    dist_px = ndi.distance_transform_edt(~road_bin)
    shoulder_px = max(1.5, 6.0 / mpp)
    blend = np.clip(1.0 - dist_px / shoulder_px, 0.0, 1.0)
    # Smoothstep
    blend = blend * blend * (3.0 - 2.0 * blend)
    return (height_m * (1.0 - blend) + smooth_h * blend).astype(np.float32)


def _render_previews(height_m: np.ndarray, slope_deg: np.ndarray, out_dir: Path) -> tuple[Path, Path]:
    """Render hypsometric hillshade + contour heightmap.png and slope/cliff classification PNG."""
    h_min = float(height_m.min())
    h_max = float(height_m.max())
    span = max(1e-3, h_max - h_min)
    t = np.clip((height_m - h_min) / span, 0.0, 1.0)

    # Hillshade from NW light
    dy, dx = np.gradient(height_m)
    scale = max(0.2, span / max(1.0, min(height_m.shape)) * 6.0)
    nx = -dx / scale
    ny = -dy / scale
    nz = np.ones_like(nx)
    nlen = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
    lx, ly, lz = -0.55, -0.55, 0.63
    shade = np.clip((nx * lx + ny * ly + nz * lz) / nlen, 0.25, 1.0)

    # Hypsometric ramp (desert/valley -> olive/sand -> ochre mountain -> alpine rock -> bright peak)
    stops = np.array([0.0, 0.25, 0.55, 0.80, 1.0], dtype=np.float32)
    cols = np.array([
        [45, 90, 74],
        [154, 146, 98],
        [176, 125, 78],
        [128, 96, 82],
        [228, 224, 218],
    ], dtype=np.float32)
    rgb = np.zeros((*height_m.shape, 3), dtype=np.float32)
    for c in range(3):
        rgb[..., c] = np.interp(t, stops, cols[:, c])
    rgb *= shade[..., None]

    # Overlay subtle elevation contour lines every ~10% of relief
    if span >= 2.0:
        step = max(2.0, round(span / 12.0))
        mod = np.mod(height_m - h_min, step)
        contour = mod < (step * 0.08)
        rgb[contour] = rgb[contour] * 0.62 + np.array([20, 28, 36], dtype=np.float32) * 0.38

    hm_path = out_dir / "heightmap.png"
    Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), mode="RGB").resize((512, 512), Image.Resampling.BILINEAR).save(hm_path)

    # Slope & Cliff classification map (0-8 flat green, 8-25 hills amber, 25-45 mountain orange, >45 cliff crimson)
    cls_rgb = np.zeros((*slope_deg.shape, 3), dtype=np.uint8)
    m_flat = slope_deg < 8.0
    m_hill = (slope_deg >= 8.0) & (slope_deg < 25.0)
    m_mtn = (slope_deg >= 25.0) & (slope_deg < 45.0)
    m_cliff = slope_deg >= 45.0
    cls_rgb[m_flat] = [52, 168, 118]
    cls_rgb[m_hill] = [217, 164, 65]
    cls_rgb[m_mtn] = [224, 112, 58]
    cls_rgb[m_cliff] = [220, 48, 72]
    # Modulate slightly by hillshade for 3D readability
    cls_shaded = np.clip(cls_rgb.astype(np.float32) * (0.45 + 0.55 * shade[..., None]), 0, 255).astype(np.uint8)
    sc_path = out_dir / "slope_cliffs.png"
    Image.fromarray(cls_shaded, mode="RGB").resize((512, 512), Image.Resampling.BILINEAR).save(sc_path)
    return hm_path, sc_path


def bilateral_smooth(h: np.ndarray, sigma_spatial: float = 1.5, sigma_range: float | None = None) -> np.ndarray:
    """Fast vectorized edge-preserving bilateral filter.

    Smooths 30 m DEM staircase steps on gentle slopes while keeping sharp cliff
    escarpments and mountain ridges crisp.
    """
    sig_s = max(0.0, float(sigma_spatial))
    if sig_s <= 0.05:
        return h.astype(np.float32, copy=True)
    arr = h.astype(np.float32)
    span = float(arr.max() - arr.min())
    sig_r = float(sigma_range) if (sigma_range is not None and sigma_range > 0) else max(4.0, span * 0.075)
    rad = max(1, min(4, int(round(sig_s * 1.8))))
    padded = np.pad(arr, rad, mode="edge")
    rows, cols = arr.shape
    num = np.zeros_like(arr, dtype=np.float32)
    den = np.zeros_like(arr, dtype=np.float32)
    inv_2s2 = 1.0 / (2.0 * sig_s * sig_s)
    inv_2r2 = 1.0 / (2.0 * sig_r * sig_r)
    for dy in range(-rad, rad + 1):
        for dx in range(-rad, rad + 1):
            ws = math.exp(-(dx * dx + dy * dy) * inv_2s2)
            nbr = padded[rad + dy : rad + dy + rows, rad + dx : rad + dx + cols]
            diff = nbr - arr
            wr = np.exp(-(diff * diff) * inv_2r2)
            w = ws * wr
            num += w * nbr
            den += w
    return (num / np.maximum(den, 1e-6)).astype(np.float32)


def load_active_slope_map(work_dir: Path) -> np.ndarray | None:
    """Load the active terrain's float32 slope_deg.npy if present."""
    p = Path(work_dir) / "terrain" / "active" / "slope_deg.npy"
    if not p.is_file():
        return None
    try:
        arr = np.load(p)
        return arr if arr.ndim == 2 and arr.size > 0 else None
    except Exception:
        return None


def is_cliff(slope_map: np.ndarray | None, u: float, v: float, cliff_deg: float = 45.0) -> bool:
    """Return True if normalized map coordinates (u, v in [0, 1]) fall on a steep cliff."""
    if slope_map is None:
        return False
    rows, cols = slope_map.shape
    ix = max(0, min(cols - 1, int(round(float(u) * (cols - 1)))))
    iy = max(0, min(rows - 1, int(round(float(v) * (rows - 1)))))
    return float(slope_map[iy, ix]) >= float(cliff_deg)


def process_and_save_terrain(
    raw_height_m: np.ndarray,
    meta: dict,
    out_dir: Path,
    grid_res: int = 160,
    smooth_sigma: float = 1.4,
    exaggerate: float = 1.0,
    road_mask_path: Path | None = None,
    carve_roads: bool = True,
) -> dict:
    """Bilateral-smooth, optionally carve roads, classify mountains/cliffs, render previews, and save active terrain."""
    out_dir.mkdir(parents=True, exist_ok=True)
    width_m = max(10.0, float(meta.get("widthM") or 500.0))
    depth_m = max(10.0, float(meta.get("depthM") or 500.0))

    # Resample to working grid (keep aspect ratio up to grid_res on longest side)
    if width_m >= depth_m:
        cols = int(grid_res)
        rows = max(32, int(round(grid_res * (depth_m / width_m))))
    else:
        rows = int(grid_res)
        cols = max(32, int(round(grid_res * (width_m / depth_m))))

    h = _resample_2d(raw_height_m, cols, rows)
    if smooth_sigma and float(smooth_sigma) > 0:
        h = bilateral_smooth(h, sigma_spatial=float(smooth_sigma))

    carved = False
    if carve_roads and road_mask_path and road_mask_path.is_file():
        h = _carve_roads(h, road_mask_path, width_m, depth_m)
        carved = True

    exag = max(0.1, min(5.0, float(exaggerate or 1.0)))
    h_min = float(h.min())
    h_max = float(h.max())
    relief_m = round(h_max - h_min, 2)

    # Relative height starting at 0m (so scene sits cleanly near Y=0)
    h_rel = (h - h_min) * exag

    # Slope in degrees using real meter spacing
    dx_m = width_m / max(1, cols - 1)
    dz_m = depth_m / max(1, rows - 1)
    gy, gx = np.gradient(h_rel, dz_m, dx_m)
    slope_deg = np.degrees(np.arctan(np.hypot(gx, gy))).astype(np.float32)

    # Persist float32 elevation & slope maps for auto-placement cliff exclusion and reuse
    np.save(out_dir / "elevation.npy", h.astype(np.float32))
    np.save(out_dir / "slope_deg.npy", slope_deg)

    total_px = float(slope_deg.size) or 1.0
    pct_flat = round(float(np.sum(slope_deg < 8.0)) / total_px * 100.0, 1)
    pct_hills = round(float(np.sum((slope_deg >= 8.0) & (slope_deg < 25.0))) / total_px * 100.0, 1)
    pct_mtn = round(float(np.sum((slope_deg >= 25.0) & (slope_deg < 45.0))) / total_px * 100.0, 1)
    pct_cliff = round(float(np.sum(slope_deg >= 45.0)) / total_px * 100.0, 1)

    # Auto-detected elevation bands (levels)
    levels = []
    if relief_m > 0.5:
        band_names = ["Valley / Lowland", "Mid Terrace", "Upper Slope", "Mountain Ridge / Peak"]
        for i, bname in enumerate(band_names):
            lo = round(h_min + (relief_m * i / 4.0), 1)
            hi = round(h_min + (relief_m * (i + 1) / 4.0), 1)
            mask = (h >= lo) & (h <= hi + (0.01 if i == 3 else 0.0))
            levels.append({
                "name": bname,
                "minM": lo,
                "maxM": hi,
                "coveragePct": round(float(np.sum(mask)) / total_px * 100.0, 1),
            })

    _render_previews(h_rel, slope_deg, out_dir)

    # Save heightgrid JSON for fast Three.js terrain mesh + object snapping
    grid_doc = {
        "cols": cols,
        "rows": rows,
        "widthM": round(width_m, 2),
        "depthM": round(depth_m, 2),
        "minElevM": round(h_min, 2),
        "maxElevM": round(h_max, 2),
        "reliefM": relief_m,
        "exaggerate": exag,
        "heights": [round(float(v), 2) for v in h_rel.ravel()],
        "slopes": [round(float(v), 1) for v in slope_deg.ravel()],
    }
    (out_dir / "grid.json").write_text(json.dumps(grid_doc), encoding="utf-8")

    # Save summary metadata
    ts = int(time.time())
    summary = {
        **meta,
        "updatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "gridSize": [cols, rows],
        "smoothSigma": float(smooth_sigma),
        "exaggerate": exag,
        "roadsCarved": carved,
        "stats": {
            "minElevM": round(h_min, 2),
            "maxElevM": round(h_max, 2),
            "reliefM": relief_m,
            "meanSlopeDeg": round(float(slope_deg.mean()), 1),
            "maxSlopeDeg": round(float(slope_deg.max()), 1),
            "flatPct": pct_flat,
            "hillsPct": pct_hills,
            "mountainPct": pct_mtn,
            "cliffPct": pct_cliff,
        },
        "levels": levels,
        "previews": {
            "heightmap": f"/api/terrain/active/preview/heightmap?v={ts}",
            "slopeCliffs": f"/api/terrain/active/preview/slope_cliffs?v={ts}",
        },
        "gridUrl": f"/api/terrain/active/grid?v={ts}",
    }
    (out_dir / "summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    return summary
