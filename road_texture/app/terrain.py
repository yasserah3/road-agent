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


def hydraulic_erosion(
    h: np.ndarray,
    iterations: int = 24,
    strength: float = 0.5,
    rain: float = 0.02,
    evap: float = 0.25,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Fast vectorized multi-flow hydraulic erosion (Gaea / World Creator style).

    Returns (eroded_height_m, flow_mask_0_1, sediment_mask_0_1).
    """
    iters = max(0, min(120, int(iterations)))
    st = max(0.0, min(2.0, float(strength)))
    arr = h.astype(np.float32, copy=True)
    if iters == 0 or st <= 1e-4:
        z = np.zeros_like(arr, dtype=np.float32)
        return arr, z, z

    water = np.zeros_like(arr, dtype=np.float32)
    sediment = np.zeros_like(arr, dtype=np.float32)
    flow_accum = np.zeros_like(arr, dtype=np.float32)
    dep_accum = np.zeros_like(arr, dtype=np.float32)
    span = max(1.0, float(arr.max() - arr.min()))
    k_erode = 0.045 * st * (span / 120.0 + 0.35)
    k_deposit = 0.040 * st

    # 4 cardinal + 4 diagonal neighbor offsets
    nbrs = [(-1, 0, 1.0), (1, 0, 1.0), (0, -1, 1.0), (0, 1, 1.0),
            (-1, -1, 0.707), (-1, 1, 0.707), (1, -1, 0.707), (1, 1, 0.707)]
    rows, cols = arr.shape

    for _ in range(iters):
        water += rain
        surf = arr + water
        pad_s = np.pad(surf, 1, mode="edge")
        pad_w = np.pad(water, 1, mode="edge")
        pad_sed = np.pad(sediment, 1, mode="edge")

        # Outflow proportional to positive height drop to lower neighbors
        diffs = []
        total_pos = np.zeros_like(arr, dtype=np.float32)
        for dy, dx, dist_w in nbrs:
            nb_s = pad_s[1 + dy : 1 + dy + rows, 1 + dx : 1 + dx + cols]
            d = np.maximum(0.0, surf - nb_s) * dist_w
            diffs.append((dy, dx, d))
            total_pos += d

        has_out = total_pos > 1e-6
        out_water = np.where(has_out, np.minimum(water, total_pos * 0.45), 0.0)
        flow_accum += out_water

        # Transport water & sediment to neighbors (pull from higher neighbors)
        new_water = water - out_water
        new_sed = sediment * np.where(water > 1e-6, (water - out_water) / np.maximum(water, 1e-6), 1.0)
        # Re-pad out ratios to gather inflows
        out_ratio = np.where(has_out, out_water / np.maximum(total_pos, 1e-6), 0.0)
        sed_out_ratio = np.where(has_out, (sediment - new_sed) / np.maximum(total_pos, 1e-6), 0.0)
        pad_or = np.pad(out_ratio, 1, mode="constant")
        pad_sor = np.pad(sed_out_ratio, 1, mode="constant")
        for dy, dx, dist_w in nbrs:
            # Neighbor at (-dy, -dx) flows into us if its surface > our surface
            nb_s = pad_s[1 - dy : 1 - dy + rows, 1 - dx : 1 - dx + cols]
            in_d = np.maximum(0.0, nb_s - surf) * dist_w
            nb_or = pad_or[1 - dy : 1 - dy + rows, 1 - dx : 1 - dx + cols]
            nb_sor = pad_sor[1 - dy : 1 - dy + rows, 1 - dx : 1 - dx + cols]
            new_water += in_d * nb_or
            new_sed += in_d * nb_sor

        water = new_water
        sediment = new_sed

        # Local slope drives transport capacity
        gy, gx = np.gradient(arr)
        slope = np.hypot(gx, gy)
        cap = np.maximum(0.01, slope * water * 2.2)

        erode_mask = sediment < cap
        erode_amt = np.where(erode_mask, np.minimum((cap - sediment) * k_erode, 0.35 * st), 0.0)
        deposit_amt = np.where(~erode_mask, (sediment - cap) * k_deposit, 0.0)

        arr -= erode_amt
        arr += deposit_amt
        sediment = np.maximum(0.0, sediment + erode_amt - deposit_amt)
        dep_accum += deposit_amt
        water *= (1.0 - evap)

    # Normalize flow & sediment masks cleanly to 0..1 using 98th percentile for strong visual contrast
    f_p98 = float(np.percentile(flow_accum, 98.5)) if flow_accum.max() > 0 else 1.0
    s_p98 = float(np.percentile(dep_accum, 98.5)) if dep_accum.max() > 0 else 1.0
    flow_norm = np.clip(flow_accum / max(1e-6, f_p98), 0.0, 1.0).astype(np.float32)
    sed_norm = np.clip(dep_accum / max(1e-6, s_p98), 0.0, 1.0).astype(np.float32)
    return arr.astype(np.float32), flow_norm, sed_norm


def thermal_erosion(
    h: np.ndarray,
    dx_m: float,
    dz_m: float,
    iterations: int = 16,
    talus_deg: float = 40.0,
    strength: float = 0.5,
) -> tuple[np.ndarray, np.ndarray]:
    """Thermal talus erosion: relaxes unstable steep cliffs above talus_deg and deposits scree fans."""
    iters = max(0, min(100, int(iterations)))
    st = max(0.0, min(2.0, float(strength)))
    arr = h.astype(np.float32, copy=True)
    if iters == 0 or st <= 1e-4:
        return arr, np.zeros_like(arr, dtype=np.float32)

    cell_m = max(0.5, (dx_m + dz_m) * 0.5)
    talus_h = math.tan(math.radians(max(15.0, min(75.0, float(talus_deg))))) * cell_m
    talus_accum = np.zeros_like(arr, dtype=np.float32)
    rows, cols = arr.shape
    nbrs = [(-1, 0), (1, 0), (0, -1), (0, 1)]

    for _ in range(iters):
        pad = np.pad(arr, 1, mode="edge")
        delta = np.zeros_like(arr, dtype=np.float32)
        for dy, dx in nbrs:
            nb = pad[1 + dy : 1 + dy + rows, 1 + dx : 1 + dx + cols]
            diff = arr - nb
            excess_out = np.maximum(0.0, diff - talus_h) * (0.12 * st)
            excess_in = np.maximum(0.0, (-diff) - talus_h) * (0.12 * st)
            delta -= excess_out
            delta += excess_in
            talus_accum += excess_in
        arr += delta

    t_p98 = float(np.percentile(talus_accum, 98.5)) if talus_accum.max() > 0 else 1.0
    talus_norm = np.clip(talus_accum / max(1e-6, t_p98), 0.0, 1.0).astype(np.float32)
    return arr.astype(np.float32), talus_norm


def _render_erosion_preview(height_m: np.ndarray, flow_mask: np.ndarray, sed_mask: np.ndarray, out_dir: Path) -> Path:
    """Render Gaea/World-Creator style Erosion Flow (cyan) & Sediment/Talus (warm gold) map."""
    h_min, h_max = float(height_m.min()), float(height_m.max())
    span = max(1e-3, h_max - h_min)
    dy, dx = np.gradient(height_m)
    scale = max(0.2, span / max(1.0, min(height_m.shape)) * 6.0)
    nx, ny, nz = -dx / scale, -dy / scale, np.ones_like(dx)
    nlen = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
    shade = np.clip((nx * -0.55 + ny * -0.55 + nz * 0.63) / nlen, 0.25, 1.0)

    base = np.stack([shade * 58, shade * 64, shade * 74], axis=-1).astype(np.float32)
    # Warm gold/sand for sediment deposits
    sed_c = np.array([235, 178, 72], dtype=np.float32)
    base = base * (1.0 - sed_mask[..., None] * 0.78) + sed_c * (sed_mask[..., None] * 0.78)
    # Electric cyan/blue for hydraulic flow channels
    flow_c = np.array([52, 228, 245], dtype=np.float32)
    base = base * (1.0 - flow_mask[..., None] * 0.85) + flow_c * (flow_mask[..., None] * 0.85)

    out_p = out_dir / "erosion_flow.png"
    Image.fromarray(np.clip(base, 0, 255).astype(np.uint8), mode="RGB").resize((512, 512), Image.Resampling.BILINEAR).save(out_p)
    return out_p


def _value_noise_2d(rows: int, cols: int, freq_y: float, freq_x: float, seed: int = 17) -> np.ndarray:
    """Fast deterministic 2D smooth value noise in [0, 1] using pure NumPy."""
    gy = max(2, int(round(freq_y)))
    gx = max(2, int(round(freq_x)))
    rng = np.random.default_rng(seed)
    grid = rng.random((gy + 2, gx + 2), dtype=np.float32)
    ys = np.linspace(0.0, gy - 1e-4, rows, dtype=np.float32)
    xs = np.linspace(0.0, gx - 1e-4, cols, dtype=np.float32)
    y0 = np.floor(ys).astype(np.int32)
    x0 = np.floor(xs).astype(np.int32)
    fy = ys - y0
    fx = xs - x0
    # Quintic smoothstep for C2-continuous rock creases
    sy = fy * fy * fy * (fy * (fy * 6.0 - 15.0) + 10.0)
    sx = fx * fx * fx * (fx * (fx * 6.0 - 15.0) + 10.0)
    n00 = grid[y0[:, None], x0[None, :]]
    n10 = grid[y0[:, None], x0[None, :] + 1]
    n01 = grid[y0[:, None] + 1, x0[None, :]]
    n11 = grid[y0[:, None] + 1, x0[None, :] + 1]
    nx0 = n00 + (n10 - n00) * sx[None, :]
    nx1 = n01 + (n11 - n01) * sx[None, :]
    return (nx0 + (nx1 - nx0) * sy[:, None]).astype(np.float32)


def _gaussian_blur_2d(arr: np.ndarray, sigma: float = 3.0) -> np.ndarray:
    """Fast separable 2D Gaussian blur using pure NumPy."""
    sig = max(0.25, float(sigma))
    rad = max(1, int(math.ceil(sig * 2.5)))
    xs = np.arange(-rad, rad + 1, dtype=np.float32)
    k = np.exp(-0.5 * (xs / sig) ** 2)
    k /= float(k.sum())
    # Horizontal pass
    pad_x = np.pad(arr.astype(np.float32), ((0, 0), (rad, rad)), mode="edge")
    tmp = np.zeros_like(arr, dtype=np.float32)
    for i, w in enumerate(k):
        tmp += pad_x[:, i:i + arr.shape[1]] * float(w)
    # Vertical pass
    pad_y = np.pad(tmp, ((rad, rad), (0, 0)), mode="edge")
    out = np.zeros_like(arr, dtype=np.float32)
    for i, w in enumerate(k):
        out += pad_y[i:i + arr.shape[0], :] * float(w)
    return out


def sharpen_mountain_ridges(
    height_m: np.ndarray,
    dx_m: float,
    dz_m: float,
    ridge_sharpness: float = 0.0,
    cragginess: float = 0.0,
    terracing: float = 0.0,
) -> np.ndarray:
    """Turn smooth 30m DEM hills into crisp, angular rocky mountains (like Jabal Uhud / Tuwaiq).

    Strictly masked by mountain slope and elevation so flat valleys and city roads stay untouched.
    """
    rs = max(0.0, min(2.0, float(ridge_sharpness or 0.0)))
    cr = max(0.0, min(2.0, float(cragginess or 0.0)))
    tr = max(0.0, min(1.0, float(terracing or 0.0)))
    if rs <= 1e-4 and cr <= 1e-4 and tr <= 1e-4:
        return height_m

    h = height_m.astype(np.float32, copy=True)
    rows, cols = h.shape
    h_min = float(h.min())
    h_max = float(h.max())
    relief = max(1.0, h_max - h_min)
    if relief < 4.0:
        return h

    gy, gx = np.gradient(h, dz_m, dx_m)
    slope_deg = np.degrees(np.arctan(np.hypot(gx, gy))).astype(np.float32)
    elev_norm = np.clip((h - h_min) / relief, 0.0, 1.0)

    # Smooth mountain mask: 0 on flat valleys/city pads, 1 on hillsides & peaks
    slope_w = np.clip((slope_deg - 4.0) / 12.0, 0.0, 1.0)
    slope_w = slope_w * slope_w * (3.0 - 2.0 * slope_w)
    elev_w = np.clip((elev_norm - 0.04) / 0.20, 0.0, 1.0)
    elev_w = elev_w * elev_w * (3.0 - 2.0 * elev_w)
    mtn_mask = np.clip(np.maximum(slope_w, elev_w * 0.70) * np.clip(elev_norm / 0.06, 0.0, 1.0), 0.0, 1.0)

    # 1. Ridge Sharpness: knife-edge ridge spines + 4-octave ridged multifractal + radial flank spurs/gullies
    if rs > 1e-4:
        base_blur = _gaussian_blur_2d(h, sigma=3.5)
        detail = h - base_blur
        # Accentuate positive crests into sharp angular mountain spines & deepen incised valleys
        sharp_crest = np.where(detail > 0.0, np.power(np.maximum(detail, 0.0) + 1e-4, 0.82) * 1.85, detail * 1.35)
        h += sharp_crest * (1.15 * rs) * mtn_mask

        # 4-octave ridged multifractal noise (1 - |2n - 1|)^2.4 creates razor-sharp arêtes
        n1 = _value_noise_2d(rows, cols, rows / 16.0, cols / 16.0, seed=101)
        n2 = _value_noise_2d(rows, cols, rows / 8.0, cols / 8.0, seed=203)
        n3 = _value_noise_2d(rows, cols, rows / 4.0, cols / 4.0, seed=307)
        n4 = _value_noise_2d(rows, cols, rows / 2.2, cols / 2.2, seed=353)
        r1 = np.power(np.maximum(1.0 - np.abs(2.0 * n1 - 1.0), 0.0), 2.4)
        r2 = np.power(np.maximum(1.0 - np.abs(2.0 * n2 - 1.0), 0.0), 2.4)
        r3 = np.power(np.maximum(1.0 - np.abs(2.0 * n3 - 1.0), 0.0), 2.2)
        r4 = np.power(np.maximum(1.0 - np.abs(2.0 * n4 - 1.0), 0.0), 2.0)
        ridged = (r1 * 0.44 + r2 * 0.28 + r3 * 0.18 + r4 * 0.10) - 0.26
        h += ridged * (relief * 0.20 * rs) * mtn_mask

        # Radial flank spurs & V-gullies (signature triangular buttresses of Jabal Uhud)
        flank_w = slope_w * np.clip(elev_norm * 3.0, 0.0, 1.0) * (1.0 - 0.35 * np.clip((elev_norm - 0.78) / 0.22, 0.0, 1.0))
        aspect = np.arctan2(gy, gx)
        warp_ang = (_value_noise_2d(rows, cols, rows / 12.0, cols / 12.0, seed=419) - 0.5) * 2.4
        spurs = 1.0 - np.abs(np.sin(aspect * 7.0 + warp_ang))
        spurs = np.power(np.maximum(spurs, 0.0), 1.8) - 0.42
        h += spurs * (relief * 0.095 * rs) * flank_w

    # 2. Craggy Rock Detail: high-frequency angular rock facets, fractured ribs & steep cliff gullies
    if cr > 1e-4:
        steep_mask = np.clip((slope_deg - 6.0) / 14.0, 0.0, 1.0) * mtn_mask
        c1 = _value_noise_2d(rows, cols, rows / 6.0, cols / 6.0, seed=409)
        c2 = _value_noise_2d(rows, cols, rows / 3.0, cols / 3.0, seed=521)
        c3 = _value_noise_2d(rows, cols, rows / 1.8, cols / 1.8, seed=601)
        # Sharp V-crevice fracture pattern
        crag = (
            (1.0 - np.abs(2.0 * c1 - 1.0)) * 0.48
            + (1.0 - np.abs(2.0 * c2 - 1.0)) * 0.34
            + (1.0 - np.abs(2.0 * c3 - 1.0)) * 0.18
        )
        # Sharpen facets using sub-linear contrast around mid-level for jagged angular rock faces
        crag_signed = (crag - 0.5) * 2.0
        crag_angular = np.sign(crag_signed) * np.power(np.abs(crag_signed) + 1e-4, 0.55)
        h += crag_angular * (relief * 0.105 * cr) * steep_mask

    # 3. Rock Terracing / Stratified Ledges: noise-warped horizontal cliff benches
    if tr > 1e-4:
        steps = max(5.0, min(22.0, relief / 22.0))
        warp = (_value_noise_2d(rows, cols, rows / 16.0, cols / 16.0, seed=613) - 0.5) * 0.65
        phase = ((h - h_min) / relief) * steps + warp
        floor_p = np.floor(phase)
        frac = phase - floor_p
        # Steep cliff riser + flatter rocky bench
        bench = np.where(frac < 0.72, frac * 0.32, 0.2304 + (frac - 0.72) * (0.7696 / 0.28))
        h_terraced = h_min + ((floor_p + bench - warp) / steps) * relief
        h = h + (h_terraced - h) * (0.85 * tr) * mtn_mask

    return h.astype(np.float32)


def sharp_ridged_erosion(
    height_m: np.ndarray,
    dx_m: float,
    dz_m: float,
    gully_sharpness: float = 0.0,
    flank_fluting: float = 0.0,
    cliff_sharpness: float = 0.0,
    erosion_style: str = "classic",
) -> tuple[np.ndarray, np.ndarray]:
    """World Creator-style sharp ridged erosion: D8 dendritic V-gullies, knife-edge flank fluting ribs, and crisp cliff edges.

    Returns (sculpted_height_m, dendritic_flow_mask_0_1).
    Strictly masked by mountain slope & elevation so flat valleys and city roads stay untouched.
    """
    style = str(erosion_style or "classic").strip().lower()
    gs = max(0.0, min(2.0, float(gully_sharpness or 0.0)))
    ff = max(0.0, min(2.0, float(flank_fluting or 0.0)))
    cs = max(0.0, min(2.0, float(cliff_sharpness or 0.0)))

    # Style baselines: even if individual sliders are low, selecting Sharp / Badlands gives crisp results
    if style == "sharp":
        gs = max(gs, 0.55)
        ff = max(ff, 0.45)
        cs = max(cs, 0.35)
    elif style == "badlands":
        gs = max(gs, 0.85)
        ff = max(ff, 0.85)
        cs = max(cs, 0.65)

    h = height_m.astype(np.float32, copy=True)
    rows, cols = h.shape
    if gs <= 1e-4 and ff <= 1e-4 and cs <= 1e-4:
        return h, np.zeros((rows, cols), dtype=np.float32)

    h_min = float(h.min())
    h_max = float(h.max())
    relief = max(1.0, h_max - h_min)
    if relief < 4.0:
        return h, np.zeros((rows, cols), dtype=np.float32)

    gy, gx = np.gradient(h, dz_m, dx_m)
    slope_deg = np.degrees(np.arctan(np.hypot(gx, gy))).astype(np.float32)
    elev_norm = np.clip((h - h_min) / relief, 0.0, 1.0)

    # Smooth mountain mask: 0 on flat valleys/city pads, 1 on hillsides & peaks
    slope_w = np.clip((slope_deg - 4.0) / 11.0, 0.0, 1.0)
    slope_w = slope_w * slope_w * (3.0 - 2.0 * slope_w)
    elev_w = np.clip((elev_norm - 0.03) / 0.18, 0.0, 1.0)
    elev_w = elev_w * elev_w * (3.0 - 2.0 * elev_w)
    mtn_mask = np.clip(np.maximum(slope_w, elev_w * 0.72) * np.clip(elev_norm / 0.05, 0.0, 1.0), 0.0, 1.0)

    # 1. Slope-Aligned Dendritic Flank Fluting (closely spaced parallel-to-branching sharp ribs & V-rills)
    if ff > 1e-4:
        h_macro = _gaussian_blur_2d(h, sigma=max(2.0, min(rows, cols) / 70.0))
        mgy, mgx = np.gradient(h_macro, dz_m, dx_m)
        gmag = np.hypot(mgx, mgy) + 1e-5
        # Unit contour tangent perpendicular to slope direction
        tx = -mgy / gmag
        ty = mgx / gmag

        aspect_ratio = float(cols) / max(1.0, float(rows))
        yy, xx = np.mgrid[0:rows, 0:cols].astype(np.float32)
        xn = (xx / max(1.0, cols - 1)) * aspect_ratio
        yn = yy / max(1.0, rows - 1)

        # Contour coordinate u + downslope coordinate v
        u = xn * tx + yn * ty
        v = xn * (-ty) + yn * tx

        # Multi-scale organic domain warp so ribs branch dendritically instead of forming straight stripes
        w1 = (_value_noise_2d(rows, cols, rows / 14.0, cols / 14.0, seed=701) - 0.5) * 0.36
        w2 = (_value_noise_2d(rows, cols, rows / 7.0, cols / 7.0, seed=809) - 0.5) * 0.18
        w3 = (_value_noise_2d(rows, cols, rows / 3.8, cols / 3.8, seed=911) - 0.5) * 0.09

        # Sharp C0 triangular-crest / deep V-gully waveform across 3 scales
        # (1 - |sin(phase)|)^p gives knife-edge crests separated by crisp V-incisions
        p1 = (u * 19.0 + v * 1.8 + w1 * 7.5) * math.pi
        p2 = (u * 36.0 - v * 2.4 + w2 * 10.0) * math.pi
        p3 = (u * 64.0 + v * 3.1 + w3 * 12.0) * math.pi
        rib1 = np.power(np.maximum(1.0 - np.abs(np.sin(p1)), 0.0), 1.65) - 0.42
        rib2 = np.power(np.maximum(1.0 - np.abs(np.sin(p2)), 0.0), 1.50) - 0.42
        rib3 = np.power(np.maximum(1.0 - np.abs(np.sin(p3)), 0.0), 1.35) - 0.42

        # Combine with downslope branching modulation so ribs fork & merge naturally
        branch_mod = 0.65 + 0.55 * _value_noise_2d(rows, cols, rows / 10.0, cols / 10.0, seed=997)
        flute = (rib1 * 0.52 + rib2 * 0.32 + rib3 * 0.16) * branch_mod
        # Strongest on mountain flanks, tapering cleanly on flat valley floors
        flank_w = np.clip((slope_deg - 5.0) / 14.0, 0.0, 1.0) * mtn_mask
        style_boost = 1.25 if style == "badlands" else 1.0
        h += flute * (relief * 0.072 * ff * style_boost) * flank_w

    # 2. Steepest-Descent (D8) Dendritic V-Gully Erosion + Interfluve Knife-Edge Pinching
    flow_accum_total = np.zeros((rows, cols), dtype=np.float32)
    if gs > 1e-4:
        nbrs_d8 = [
            (-1, 0, 1.0), (1, 0, 1.0), (0, -1, 1.0), (0, 1, 1.0),
            (-1, -1, 1.4142), (-1, 1, 1.4142), (1, -1, 1.4142), (1, 1, 1.4142),
        ]
        passes = 3 if (style in ("sharp", "badlands") or gs >= 0.8) else 2
        for p_idx in range(passes):
            pad = np.pad(h, 1, mode="edge")
            drops = np.empty((8, rows, cols), dtype=np.float32)
            for k, (dy, dx, dist) in enumerate(nbrs_d8):
                nb = pad[1 + dy : 1 + dy + rows, 1 + dx : 1 + dx + cols]
                drops[k] = (h - nb) / dist
            best_k = np.argmax(drops, axis=0)
            best_drop = np.max(drops, axis=0)
            has_down = best_drop > 1e-5

            # Vectorized D8 runoff routing (100% to single steepest neighbor -> crisp branching channels)
            water = mtn_mask.astype(np.float32, copy=True)
            accum = water.copy()
            for _ in range(18):
                next_w = np.zeros((rows, cols), dtype=np.float32)
                for k, (dy, dx, _) in enumerate(nbrs_d8):
                    send = np.where((best_k == k) & has_down, water, 0.0)
                    # Shift send by (dy, dx) into receiver cells
                    y_src0 = max(0, -dy)
                    y_src1 = rows - max(0, dy)
                    x_src0 = max(0, -dx)
                    x_src1 = cols - max(0, dx)
                    y_dst0 = max(0, dy)
                    y_dst1 = rows - max(0, -dy)
                    x_dst0 = max(0, dx)
                    x_dst1 = cols - max(0, -dx)
                    next_w[y_dst0:y_dst1, x_dst0:x_dst1] += send[y_src0:y_src1, x_src0:x_src1]
                accum += next_w
                water = next_w * 0.90

            flow_accum_total += accum
            log_f = np.log1p(accum)
            f_scale = max(1e-4, float(np.percentile(log_f, 99.0)))
            f_norm = np.clip(log_f / f_scale, 0.0, 1.35)

            # Carve narrow V-shaped gullies along dendritic channels
            gy_c, gx_c = np.gradient(h, dz_m, dx_m)
            sl_c = np.clip(np.degrees(np.arctan(np.hypot(gx_c, gy_c))) / 32.0, 0.15, 1.25)
            pass_w = (0.45 if passes == 3 else 0.60) * (1.0 - 0.15 * p_idx)
            incise = np.power(f_norm, 0.78) * (relief * 0.045 * gs * pass_w) * mtn_mask * sl_c
            h -= incise

            # Knife-edge interfluve pinching: sharpen crests between gullies into crisp triangular arêtes
            pad4 = np.pad(h, 1, mode="edge")
            avg4 = 0.25 * (
                pad4[0:rows, 1:cols + 1] + pad4[2:rows + 2, 1:cols + 1] +
                pad4[1:rows + 1, 0:cols] + pad4[1:rows + 1, 2:cols + 2]
            )
            diff4 = h - avg4
            # Pinch positive crests upward & narrow V-bottoms downward
            pinch_up = np.where(diff4 > 0.0, np.power(np.maximum(diff4, 0.0) + 1e-4, 0.80) * 0.42, 0.0)
            pinch_dn = np.where(diff4 < 0.0, np.power(np.maximum(-diff4, 0.0) + 1e-4, 0.85) * 0.26, 0.0)
            h += (pinch_up - pinch_dn) * (gs * pass_w) * mtn_mask

    # 3. Cliff Edge & Scarp Sharpness (chiseled upper cliff rims & angular rock facets)
    if cs > 1e-4:
        gy2, gx2 = np.gradient(h, dz_m, dx_m)
        sl2 = np.degrees(np.arctan(np.hypot(gx2, gy2))).astype(np.float32)
        cliff_w = np.clip((sl2 - 12.0) / 18.0, 0.0, 1.0)
        cliff_w = cliff_w * cliff_w * (3.0 - 2.0 * cliff_w) * mtn_mask

        # Break-of-slope sharpening: turns rounded hilltops/shoulders into razor-sharp cliff rims
        h_blur_c = _gaussian_blur_2d(h, sigma=2.0)
        hp = h - h_blur_c
        # Signed power contrast enhances angular edges without creating flat plateaus
        hp_sharp = np.sign(hp) * np.power(np.abs(hp) + 1e-4, 0.65)
        h += (hp_sharp - hp * 0.35) * (0.68 * cs) * np.maximum(cliff_w, mtn_mask * 0.35)

        # Crisp fractured rock ribs on steep faces
        f_rock = _value_noise_2d(rows, cols, rows / 4.2, cols / 4.2, seed=1103)
        f_rock2 = _value_noise_2d(rows, cols, rows / 2.3, cols / 2.3, seed=1217)
        facets = (1.0 - np.abs(2.0 * f_rock - 1.0)) * 0.62 + (1.0 - np.abs(2.0 * f_rock2 - 1.0)) * 0.38
        facets_s = (facets - 0.5) * 2.0
        facets_ang = np.sign(facets_s) * np.power(np.abs(facets_s) + 1e-4, 0.50)
        h += facets_ang * (relief * 0.055 * cs) * cliff_w

    # Normalize dendritic flow mask for erosion preview & shader flow-channel coloring
    # Subtract per-pixel rainfall baseline so only true incised V-gully channels stand out
    if flow_accum_total.max() > 0:
        excess_flow = np.maximum(0.0, flow_accum_total - float(passes) * 1.35)
        lf = np.log1p(excess_flow)
        p98 = float(np.percentile(lf, 98.5))
        dendritic_flow = np.power(np.clip(lf / max(1e-5, p98), 0.0, 1.0), 1.45).astype(np.float32)
    else:
        dendritic_flow = np.zeros((rows, cols), dtype=np.float32)

    return h.astype(np.float32), dendritic_flow


def apply_min_mountain_height(height_m: np.ndarray, min_height_m: float = 0.0) -> np.ndarray:
    """Flatten ground undulations below min_height_m so only real mountains/cliffs above the threshold rise in 3D."""
    min_h = max(0.0, float(min_height_m or 0.0))
    if min_h <= 1e-4:
        return height_m
    h = height_m.astype(np.float32, copy=False)
    h_min = float(h.min())
    rel = np.maximum(0.0, h - h_min)
    excess = np.maximum(0.0, rel - min_h)
    band = max(3.0, min_h * 0.25)
    t = np.clip(excess / band, 0.0, 1.0)
    ramp = t * t * (3.0 - 2.0 * t)
    return (h_min + excess * ramp).astype(np.float32)


def process_and_save_terrain(
    raw_height_m: np.ndarray,
    meta: dict,
    out_dir: Path,
    grid_res: int = 160,
    smooth_sigma: float = 1.4,
    exaggerate: float = 1.0,
    road_mask_path: Path | None = None,
    carve_roads: bool = True,
    hydraulic_iters: int = 0,
    hydraulic_strength: float = 0.5,
    thermal_iters: int = 0,
    thermal_talus_deg: float = 40.0,
    thermal_strength: float = 0.5,
    ridge_sharpness: float = 0.0,
    cragginess: float = 0.0,
    terracing: float = 0.0,
    erosion_style: str = "classic",
    gully_sharpness: float = 0.0,
    flank_fluting: float = 0.0,
    cliff_sharpness: float = 0.0,
    min_height_m: float = 0.0,
    save_raw: bool = True,
) -> dict:
    """Bilateral-smooth, apply minimum mountain height cutoff, sharpen/crag ridges, erode, carve roads, classify cliffs, and save active terrain."""
    out_dir.mkdir(parents=True, exist_ok=True)
    width_m = max(10.0, float(meta.get("widthM") or 500.0))
    depth_m = max(10.0, float(meta.get("depthM") or 500.0))
    min_h_val = max(0.0, float(min_height_m or 0.0))

    if save_raw:
        meta_to_save = {**meta, "minHeightM": round(min_h_val, 2)}
        np.save(out_dir / "raw_height.npy", raw_height_m.astype(np.float32))
        (out_dir / "raw_meta.json").write_text(json.dumps(meta_to_save, indent=2), encoding="utf-8")

    # Resample to working grid (keep aspect ratio up to grid_res on longest side)
    grid_res = max(96, min(448, int(grid_res or 160)))
    if width_m >= depth_m:
        cols = int(grid_res)
        rows = max(32, int(round(grid_res * (depth_m / width_m))))
    else:
        rows = int(grid_res)
        cols = max(32, int(round(grid_res * (width_m / depth_m))))

    h = _resample_2d(raw_height_m, cols, rows)
    if smooth_sigma and float(smooth_sigma) > 0:
        h = bilateral_smooth(h, sigma_spatial=float(smooth_sigma))

    if min_h_val > 1e-4:
        h = apply_min_mountain_height(h, min_h_val)

    dx_m = width_m / max(1, cols - 1)
    dz_m = depth_m / max(1, rows - 1)

    if (ridge_sharpness and float(ridge_sharpness) > 0) or (cragginess and float(cragginess) > 0) or (terracing and float(terracing) > 0):
        h = sharpen_mountain_ridges(
            h, dx_m, dz_m,
            ridge_sharpness=float(ridge_sharpness or 0.0),
            cragginess=float(cragginess or 0.0),
            terracing=float(terracing or 0.0),
        )

    flow_mask = np.zeros_like(h, dtype=np.float32)
    sed_mask = np.zeros_like(h, dtype=np.float32)
    style = str(erosion_style or "classic").strip().lower()
    if hydraulic_iters and int(hydraulic_iters) > 0:
        # In sharp/badlands styles, keep hydraulic erosion crisp so it complements dendritic V-gullies instead of blurring them
        eff_hyd_str = float(hydraulic_strength) * (0.65 if style in ("sharp", "badlands") else 1.0)
        h, flow_mask, hyd_sed = hydraulic_erosion(h, iterations=int(hydraulic_iters), strength=eff_hyd_str)
        sed_mask = np.maximum(sed_mask, hyd_sed)
    if thermal_iters and int(thermal_iters) > 0:
        eff_thm_str = float(thermal_strength) * (0.65 if style in ("sharp", "badlands") else 1.0)
        h, talus_sed = thermal_erosion(h, dx_m, dz_m, iterations=int(thermal_iters), talus_deg=float(thermal_talus_deg), strength=eff_thm_str)
        sed_mask = np.maximum(sed_mask, talus_sed)

    # Run World Creator-style sharp ridged erosion AFTER hydraulic/thermal so creases & gullies stay razor-sharp
    if style in ("sharp", "badlands") or (gully_sharpness and float(gully_sharpness) > 0) or (flank_fluting and float(flank_fluting) > 0) or (cliff_sharpness and float(cliff_sharpness) > 0):
        h, dend_flow = sharp_ridged_erosion(
            h, dx_m, dz_m,
            gully_sharpness=float(gully_sharpness or 0.0),
            flank_fluting=float(flank_fluting or 0.0),
            cliff_sharpness=float(cliff_sharpness or 0.0),
            erosion_style=style,
        )
        flow_mask = np.maximum(flow_mask, dend_flow)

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
    gy, gx = np.gradient(h_rel, dz_m, dx_m)
    slope_deg = np.degrees(np.arctan(np.hypot(gx, gy))).astype(np.float32)

    # Persist float32 elevation, slope & erosion maps for auto-placement cliff exclusion and sculpting
    np.save(out_dir / "elevation.npy", h.astype(np.float32))
    np.save(out_dir / "slope_deg.npy", slope_deg)
    np.save(out_dir / "flow_mask.npy", flow_mask)
    np.save(out_dir / "sediment_mask.npy", sed_mask)

    total_px = float(slope_deg.size) or 1.0
    pct_flat = round(float(np.sum(slope_deg < 8.0)) / total_px * 100.0, 1)
    pct_hills = round(float(np.sum((slope_deg >= 8.0) & (slope_deg < 25.0))) / total_px * 100.0, 1)
    pct_mtn = round(float(np.sum((slope_deg >= 25.0) & (slope_deg < 45.0))) / total_px * 100.0, 1)
    pct_cliff = round(float(np.sum(slope_deg >= 45.0)) / total_px * 100.0, 1)
    pct_flow = round(float(np.sum(flow_mask >= 0.25)) / total_px * 100.0, 1)
    pct_sed = round(float(np.sum(sed_mask >= 0.25)) / total_px * 100.0, 1)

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
    _render_erosion_preview(h_rel, flow_mask, sed_mask, out_dir)

    # Save heightgrid JSON for fast Three.js terrain mesh + multi-layer mask shader + object snapping
    grid_doc = {
        "cols": cols,
        "rows": rows,
        "widthM": round(width_m, 2),
        "depthM": round(depth_m, 2),
        "minElevM": round(h_min, 2),
        "maxElevM": round(h_max, 2),
        "reliefM": relief_m,
        "flatPct": pct_flat,
        "hillsPct": pct_hills,
        "mountainPct": pct_mtn,
        "cliffPct": pct_cliff,
        "meanSlopeDeg": round(float(slope_deg.mean()), 1),
        "maxSlopeDeg": round(float(slope_deg.max()), 1),
        "exaggerate": exag,
        "minHeightM": round(min_h_val, 2),
        "heights": [round(float(v), 2) for v in h_rel.ravel()],
        "slopes": [round(float(v), 1) for v in slope_deg.ravel()],
        "flow": [round(float(v), 3) for v in flow_mask.ravel()],
        "sediment": [round(float(v), 3) for v in sed_mask.ravel()],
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
        "minHeightM": round(min_h_val, 2),
        "roadsCarved": carved,
        "erosion": {
            "hydraulicIters": int(hydraulic_iters or 0),
            "hydraulicStrength": float(hydraulic_strength),
            "thermalIters": int(thermal_iters or 0),
            "thermalTalusDeg": float(thermal_talus_deg),
            "thermalStrength": float(thermal_strength),
        },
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
            "flowPct": pct_flow,
            "sedimentPct": pct_sed,
        },
        "levels": levels,
        "previews": {
            "heightmap": f"/api/terrain/active/preview/heightmap?v={ts}",
            "slopeCliffs": f"/api/terrain/active/preview/slope_cliffs?v={ts}",
            "erosion": f"/api/terrain/active/preview/erosion?v={ts}",
        },
        "gridUrl": f"/api/terrain/active/grid?v={ts}",
    }
    (out_dir / "summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    return summary
