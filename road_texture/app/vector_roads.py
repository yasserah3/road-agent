"""Fast Blosm-style vector road & massing GLB builder.

Builds clean, watertight road networks and optional ground/building massing directly
from OSM vector segments (or downsampled mask contours when no OSM PBF exists) via
Shapely + mapbox-earcut -> model3d.write_glb_scene, bypassing slow full-resolution
pixel morphology, texture tile synthesis, and chunk clipping.
"""

import json
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from shapely.geometry import LineString, Polygon, MultiPolygon, box as sbox
from shapely.ops import unary_union

HIGHWAY_WIDTH_M = {
    "motorway": 14.0,
    "motorway_link": 9.0,
    "trunk": 12.0,
    "trunk_link": 8.0,
    "primary": 11.0,
    "primary_link": 7.5,
    "secondary": 9.5,
    "secondary_link": 6.5,
    "tertiary": 8.0,
    "tertiary_link": 6.0,
    "residential": 6.5,
    "living_street": 5.5,
    "unclassified": 6.0,
    "service": 4.5,
    "road": 6.5,
    "cycleway": 2.5,
    "footway": 2.0,
    "pedestrian": 4.0,
    "path": 2.0,
    "track": 3.5,
}


def road_width_m(highway, tags=None):
    """Estimate road width in metres from OSM tags (width / lanes) or highway class."""
    tags = tags or {}
    raw_w = tags.get("width")
    if raw_w:
        try:
            val = float(str(raw_w).lower().replace("m", "").strip().split()[0])
            if 1.0 <= val <= 60.0:
                return val
        except (ValueError, IndexError):
            pass
    lanes = tags.get("lanes")
    if lanes:
        try:
            n = float(str(lanes).split(";")[0].strip())
            if 1 <= n <= 16:
                return max(3.5, n * 3.5)
        except ValueError:
            pass
    return float(HIGHWAY_WIDTH_M.get(str(highway or "").lower(), 6.5))


def build_vector_mask(roads, bounds, size):
    """Rasterize OSM vector road ways straight onto an (H, W) bool mask in milliseconds."""
    from app.osm import core
    w, h = int(size[0]), int(size[1])
    ex0, ey0, ex1, ey1 = core.extent(bounds)
    cx_lat = (bounds[2] + bounds[3]) / 2.0
    mpp = max(1e-4, (ex1 - ex0) / max(1, w) * math.cos(math.radians(cx_lat)))
    sx, sy = w / max(1e-9, ex1 - ex0), h / max(1e-9, ey1 - ey0)
    im = Image.new("L", (w, h), 0)
    dr = ImageDraw.Draw(im)
    for rd in roads:
        width_px = max(2, int(round(road_width_m(rd.get("highway"), rd.get("tags")) / mpp)))
        for seg in rd.get("segments") or []:
            if len(seg) < 2:
                continue
            pts = [((p[0] - ex0) * sx, (ey1 - p[1]) * sy) for p in seg]
            dr.line(pts, fill=255, width=width_px)
            if width_px >= 4:
                r = width_px * 0.5
                for px, py in (pts[0], pts[-1]):
                    dr.ellipse((px - r, py - r, px + r, py + r), fill=255)
    return np.asarray(im) > 127


def _polygon_to_tris(poly, y_height=0.03, uv_scale=0.2):
    """Triangulate a single Shapely Polygon (including holes) via mapbox_earcut."""
    import mapbox_earcut

    ext = np.asarray(poly.exterior.coords, np.float64)[:-1, :2]
    if len(ext) < 3:
        return None, None
    rings = [ext]
    for interior in poly.interiors:
        hole = np.asarray(interior.coords, np.float64)[:-1, :2]
        if len(hole) >= 3:
            rings.append(hole)
    verts2d = np.vstack(rings).astype(np.float32)
    ring_ends = np.cumsum([len(r) for r in rings], dtype=np.uint32)
    idx = mapbox_earcut.triangulate_float32(verts2d, ring_ends)
    if len(idx) < 3:
        return None, None
    # Note: coords2d are (x, z) ground coordinates; mapbox_earcut preserves winding -> enforce upward +Y normal
    pos = np.empty((len(verts2d), 3), np.float32)
    pos[:, 0] = verts2d[:, 0]
    pos[:, 1] = float(y_height)
    pos[:, 2] = verts2d[:, 1]
    tris = idx.reshape(-1, 3).astype(np.uint32)
    p0, p1, p2 = pos[tris[:, 0]], pos[tris[:, 1]], pos[tris[:, 2]]
    cross_y = (p1[:, 2] - p0[:, 2]) * (p2[:, 0] - p0[:, 0]) - (p1[:, 0] - p0[:, 0]) * (p2[:, 2] - p0[:, 2])
    flip = cross_y < 0
    if np.any(flip):
        tris[flip, 1], tris[flip, 2] = tris[flip, 2].copy(), tris[flip, 1].copy()
    return pos, tris


def _geom_to_primitive(geom, material_idx, y_height=0.03, uv_scale=0.2):
    """Convert any Shapely Polygon/MultiPolygon into a single glTF primitive."""
    if geom is None or geom.is_empty:
        return None
    polys = [geom] if geom.geom_type == "Polygon" else (list(geom.geoms) if geom.geom_type in ("MultiPolygon", "GeometryCollection") else [])
    all_pos, all_idx, v_off = [], [], 0
    for poly in polys:
        if poly.geom_type != "Polygon" or poly.area < 1e-3:
            continue
        pos, tris = _polygon_to_tris(poly, y_height=y_height, uv_scale=uv_scale)
        if pos is None:
            continue
        all_pos.append(pos)
        all_idx.append(tris + v_off)
        v_off += len(pos)
    if not all_pos:
        return None
    pos = np.vstack(all_pos)
    indices = np.vstack(all_idx)
    normals = np.tile(np.array([0.0, 1.0, 0.0], np.float32), (len(pos), 1))
    uv0 = np.column_stack([pos[:, 0] * uv_scale, pos[:, 2] * uv_scale]).astype(np.float32)
    return {"positions": pos, "normals": normals, "uv0": uv0, "indices": indices, "material": material_idx}


def _roads_from_geojson(path, extent, size_m, offset_xz=(0.0, 0.0)):
    """Load roads.geojson (WGS84 lon/lat) into local metre LineStrings with estimated width."""
    from app.osm import core
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    ex0, ey0, ex1, ey1 = extent
    w_m, h_m = size_m
    sx = w_m / max(1e-9, ex1 - ex0)
    sy = h_m / max(1e-9, ey1 - ey0)
    ox, oz = offset_xz
    lines = []
    for feat in data.get("features") or []:
        props = feat.get("properties") or {}
        hw = props.get("highway")
        w = road_width_m(hw, props)
        geom = feat.get("geometry") or {}
        coords_list = geom.get("coordinates") or []
        if geom.get("type") == "LineString":
            coords_list = [coords_list]
        for part in coords_list:
            if len(part) < 2:
                continue
            pts = []
            for lon, lat in part:
                mx, my = core.project(float(lon), float(lat))
                pts.append(((mx - ex0) * sx - ox, (ey1 - my) * sy - oz))
            lines.append((pts, w))
    return lines


def _mask_to_road_geom(mask_path, size_m, max_side=2400, supersample=3):
    """Smooth sub-pixel contour extraction from an alpha mask using internal 3x supersampling.

    Maintains the exact real-world dimensions `size_m = (width_m, height_m)` while
    recovering thin 1–2 px roads and eliminating stair-stepped edges.
    """
    from scipy import ndimage as ndi
    from skimage import measure
    with Image.open(mask_path) as im:
        g = im.convert("L")
        target_side = min(max_side, max(g.width, g.height) * max(1, int(supersample)))
        k = target_side / max(1, g.width, g.height)
        if abs(k - 1.0) > 1e-3:
            g = g.resize(
                (max(8, round(g.width * k)), max(8, round(g.height * k))),
                Image.Resampling.BICUBIC,
            )
        alpha = np.asarray(g, dtype=np.float32) * (1.0 / 255.0)
    if not (alpha >= 0.32).any():
        return None
    alpha = ndi.gaussian_filter(alpha, sigma=0.8)
    h, w = alpha.shape
    w_m, h_m = size_m
    sx, sy = w_m / w, h_m / h
    cx, cz = w_m * 0.5, h_m * 0.5
    pad = np.pad(alpha, 1, mode="constant", constant_values=0.0)
    rings = measure.find_contours(pad, 0.38)
    polys = []
    for ring in rings:
        if len(ring) < 4:
            continue
        approx = measure.approximate_polygon(ring, tolerance=0.45)
        if len(approx) < 4:
            continue
        pts = [((c - 1.0) * sx - cx, (r - 1.0) * sy - cz) for r, c in approx]
        poly = Polygon(pts)
        if not poly.is_valid:
            poly = poly.buffer(0)
        if not poly.is_empty and poly.area > 0.5:
            polys.append((poly.area, poly))
    if not polys:
        return None
    polys.sort(key=lambda item: -item[0])
    merged = None
    for _, poly in polys:
        merged = poly if merged is None else merged.symmetric_difference(poly)
    if merged is None or merged.is_empty:
        return None
    return merged.simplify(max(0.15, sx * 0.45), preserve_topology=True)


def build_vector_glb(
    out_path,
    width_m,
    height_m,
    *,
    extent=None,
    roads_geojson=None,
    mask_path=None,
    ground_image=None,
    patch_rect_m=None,
):
    """Build a lightweight Blosm-style vector road GLB in world/patch coordinates.

    patch_rect_m: optional [x0, y0, x1, y1] in project metres (matching large_areas);
                  when omitted, outputs centered at [-width_m/2..width_m/2, -height_m/2..height_m/2].
    """
    from app import model3d as M3

    w_m, h_m = float(width_m), float(height_m)
    if patch_rect_m is not None:
        gx0, gz0, gx1, gz1 = [p - o for p, o in zip(patch_rect_m, (w_m / 2, h_m / 2, w_m / 2, h_m / 2))]
    else:
        gx0, gz0, gx1, gz1 = -w_m / 2, -h_m / 2, w_m / 2, h_m / 2

    road_geom = None
    lane_geoms = []
    if roads_geojson and Path(roads_geojson).is_file() and extent is not None:
        raw_lines = _roads_from_geojson(roads_geojson, extent, (gx1 - gx0, gz1 - gz0), offset_xz=(-gx0, -gz0))
        clip_box = sbox(gx0, gz0, gx1, gz1)
        road_polys = []
        for pts, rw in raw_lines:
            ls = LineString(pts).simplify(0.25)
            if ls.is_empty or ls.length < 0.2:
                continue
            buf = ls.buffer(rw * 0.5, cap_style=2, join_style=2, quad_segs=4)
            if not buf.is_empty:
                clipped = buf.intersection(clip_box)
                if not clipped.is_empty:
                    road_polys.append(clipped)
            if rw >= 6.0:
                cl = ls.intersection(clip_box)
                if not cl.is_empty:
                    strip = cl.buffer(0.09, cap_style=2, join_style=2)
                    if not strip.is_empty:
                        lane_geoms.append(strip)
        if road_polys:
            road_geom = unary_union(road_polys)
    elif mask_path and Path(mask_path).is_file():
        pw, ph = (gx1 - gx0, gz1 - gz0)
        g_local = _mask_to_road_geom(mask_path, (pw, ph))
        if g_local is not None:
            from shapely import affinity
            road_geom = affinity.translate(g_local, xoff=(gx0 + gx1) * 0.5, yoff=(gz0 + gz1) * 0.5)

    materials = []
    images = []
    meshes = []

    # 1. Flat ground plane (satellite/street context texture or neutral ground)
    ground_mat_idx = len(materials)
    if ground_image is not None:
        im = ground_image.copy()
        im.thumbnail((1024, 1024))
        import io
        buf = io.BytesIO()
        im.convert("RGB").save(buf, format="JPEG", quality=84)
        img_idx = len(images)
        images.append((buf.getvalue(), "image/jpeg"))
        materials.append({
            "name": "VectorGround",
            "pbrMetallicRoughness": {"baseColorTexture": {"index": img_idx}, "metallicFactor": 0.0, "roughnessFactor": 0.95},
            "doubleSided": True,
        })
    else:
        materials.append({
            "name": "VectorGround",
            "pbrMetallicRoughness": {"baseColorFactor": [0.46, 0.45, 0.39, 1.0], "metallicFactor": 0.0, "roughnessFactor": 0.95},
            "doubleSided": True,
        })

    g_pos = np.array([[gx0, 0.0, gz0], [gx1, 0.0, gz0], [gx1, 0.0, gz1], [gx0, 0.0, gz1]], np.float32)
    g_nrm = np.tile(np.array([0.0, 1.0, 0.0], np.float32), (4, 1))
    g_uv = np.array([[0.0, 1.0], [1.0, 1.0], [1.0, 0.0], [0.0, 0.0]], np.float32)
    g_idx = np.array([[0, 2, 1], [0, 3, 2]], np.uint32)
    meshes.append({"name": "Ground", "primitives": [{"positions": g_pos, "normals": g_nrm, "uv0": g_uv, "indices": g_idx, "material": ground_mat_idx}]})

    # 2. Vector road network mesh
    if road_geom is not None and not road_geom.is_empty:
        road_mat_idx = len(materials)
        materials.append({
            "name": "VectorRoadAsphalt",
            "pbrMetallicRoughness": {"baseColorFactor": [0.16, 0.17, 0.19, 1.0], "metallicFactor": 0.0, "roughnessFactor": 0.88},
            "doubleSided": True,
        })
        prim = _geom_to_primitive(road_geom, road_mat_idx, y_height=0.03, uv_scale=0.1)
        if prim is not None:
            meshes.append({"name": "VectorRoads", "primitives": [prim]})

    # 3. Clean centerline markings (for PBF vector runs)
    if lane_geoms:
        lane_union = unary_union(lane_geoms)
        if road_geom is not None and not road_geom.is_empty:
            lane_union = lane_union.intersection(road_geom)
        if not lane_union.is_empty:
            lane_mat_idx = len(materials)
            materials.append({
                "name": "VectorLanePaint",
                "pbrMetallicRoughness": {"baseColorFactor": [0.88, 0.87, 0.82, 1.0], "metallicFactor": 0.0, "roughnessFactor": 0.72},
                "doubleSided": True,
            })
            lprim = _geom_to_primitive(lane_union, lane_mat_idx, y_height=0.045, uv_scale=0.2)
            if lprim is not None:
                meshes.append({"name": "VectorMarkings", "primitives": [lprim]})

    out_path = Path(out_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    M3.write_glb_scene(out_path, meshes, materials, images)
    return {
        "mesh": "vector",
        "bytes": out_path.stat().st_size,
        "meshes": [m["name"] for m in meshes],
    }
