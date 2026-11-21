"""
Site objects made from a drawing: a parking lot from a rectangle, and a park's or garden's
ground from its outline. Each becomes an ordinary object of the library (app/objects.py: metres,
Y up, footprint centred, base at 0, its front +Z), so it is placed, moved, turned, built in 3D
and exported like any other.

Parking lot: an asphalt surface inside a low kerb, its bays in rows along the lot's long side,
back to back across drive aisles (stall 2.5 x 5.0 m, aisle 6.0 m, as common practice), painted
lines, planted islands at the row ends and every few bays, and the aisles open at both ends as
the way in and out.

Park ground: a lawn over the whole outline, its paths (polylines, buffered to their width) in a
light paving, flower or shrub beds in soil, and a low stone edge round it.
"""
import json
import math
import uuid

import numpy as np

STALL_W, STALL_D, AISLE, KERB = 2.5, 5.0, 6.0, 0.3
ISLAND_EVERY = 10                         # bays between two planted islands in a row
ISLAND_W = 2.0

ASPHALT = (0.16, 0.17, 0.19, 1.0)
LINE = (0.93, 0.93, 0.89, 1.0)
KERB_C = (0.69, 0.68, 0.65, 1.0)
GRASS = (0.30, 0.46, 0.21, 1.0)
PLANTED = (0.26, 0.40, 0.18, 1.0)
PATH_C = (0.76, 0.71, 0.62, 1.0)
SOIL = (0.33, 0.24, 0.16, 1.0)
EDGE = (0.62, 0.60, 0.56, 1.0)


# ------------------------------------------------------------------ geometry
def box(x0, x1, z0, z1, y0, y1):
    """An axis-aligned box: positions (8, 3) and its 12 triangles, outward."""
    p = np.array([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1],
                  [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], float)
    f = np.array([[4, 6, 5], [4, 7, 6], [0, 1, 2], [0, 2, 3], [0, 4, 5], [0, 5, 1],
                  [1, 5, 6], [1, 6, 2], [2, 6, 7], [2, 7, 3], [3, 7, 4], [3, 4, 0]])
    return p, f


def merge(pieces):
    pos, faces, base = [], [], 0
    for p, f in pieces:
        pos.append(p); faces.append(np.asarray(f) + base); base += len(p)
    if not pos:
        return np.zeros((0, 3)), np.zeros((0, 3), np.int64)
    return np.vstack(pos), np.vstack(faces)


def slab(polygons, y0, y1):
    """Flat slabs over shapely polygons (x, z): a top facing up, sides round the outlines."""
    from app.model3d import triangulate
    polys = [g for g in _parts(polygons) if g.area > 1e-6]
    if not polys:
        return np.zeros((0, 3)), np.zeros((0, 3), np.int64)
    v2, t = triangulate(polys)
    top = np.column_stack([v2[:, 0], np.full(len(v2), y1), v2[:, 1]])
    tris = t.astype(np.int64)
    # facing up: (b - a) x (c - a) has a positive y
    a, b, c = top[tris[:, 0]], top[tris[:, 1]], top[tris[:, 2]]
    ny = (b[:, 2] - a[:, 2]) * (c[:, 0] - a[:, 0]) - (b[:, 0] - a[:, 0]) * (c[:, 2] - a[:, 2])
    tris[ny < 0] = tris[ny < 0][:, [0, 2, 1]]
    pieces = [(top, tris)]
    if y1 - y0 > 1e-4:
        for g in polys:
            for ring in [g.exterior, *g.interiors]:
                pts = np.asarray(ring.coords)[:-1]
                n = len(pts)
                if n < 3:
                    continue
                side = np.array([[x, y, z] for x, z in pts for y in (y0, y1)], float)
                f = []
                for i in range(n):
                    j = (i + 1) % n
                    f += [[2 * i, 2 * j, 2 * j + 1], [2 * i, 2 * j + 1, 2 * i + 1]]
                pieces.append((side, np.array(f)))
    return merge(pieces)


def _parts(g):
    from shapely.geometry import Polygon, MultiPolygon, GeometryCollection
    if g is None:
        return []
    if isinstance(g, (list, tuple)):
        return [q for x in g for q in _parts(x)]
    if isinstance(g, Polygon):
        return [] if g.is_empty else [g]
    if isinstance(g, (MultiPolygon, GeometryCollection)):
        return [q for x in g.geoms for q in _parts(x)]
    return []


def part(pos_faces, colour, name):
    from app import objects as OB
    pos, faces = pos_faces
    return OB._part(pos, faces, None, None, colour, name) if len(faces) else None


# ------------------------------------------------------------------ the parking lot
def parking_plan(width_m, depth_m):
    """
    The lot's layout in its own axes (x across its width, z across its depth, centred): the rows
    of bays and the aisles, along the long side. Returns a dict of rectangles (x0, x1, z0, z1)
    and counts, the plan the geometry and the tests read.
    """
    W, D = float(width_m), float(depth_m)
    along_x = W >= D                       # rows run along the longer side
    L, S = (W, D) if along_x else (D, W)
    inner_l, inner_s = L - 2 * KERB, S - 2 * KERB
    # across the short side: bays, aisle, bays (back to back with the next pair), ...
    bands, s = [], 0.0
    pattern = ["bay", "aisle", "bay"]
    while True:
        for kind in pattern:
            need = STALL_D if kind == "bay" else AISLE
            if s + need > inner_s + 1e-6:
                break
            bands.append((kind, s, s + need)); s += need
        else:
            continue
        break
    # a last row of bays needs its aisle: drop a trailing bay row that has none beside it
    while bands and bands[-1][0] == "bay" and (len(bands) < 2 or bands[-2][0] != "aisle"):
        bands.pop(); s = bands[-1][2] if bands else 0.0
    if not any(k == "aisle" for k, _, _ in bands):
        bands = [("aisle", 0.0, min(inner_s, AISLE))]                   # too narrow for bays: a drive area
    used = bands[-1][2] if bands else 0.0
    off = -inner_s / 2 + (inner_s - used) / 2                            # the rows centred across the lot
    rows, aisles, lines, islands = [], [], [], []
    for kind, a, b in bands:
        a, b = a + off, b + off
        if kind == "aisle":
            aisles.append((-inner_l / 2, inner_l / 2, a, b))
            continue
        # bays along the row, a planted island at each end and every ISLAND_EVERY bays
        usable = inner_l - 2 * ISLAND_W
        n = max(0, int(usable // STALL_W))
        groups = max(1, math.ceil(n / ISLAND_EVERY)) if n else 0
        while groups > 1 and n * STALL_W + (groups + 1) * ISLAND_W > inner_l + 1e-6:
            n -= 1; groups = max(1, math.ceil(n / ISLAND_EVERY))
        total = n * STALL_W + (groups + 1) * ISLAND_W if n else 0.0
        x = -total / 2
        count = 0
        for gi in range(groups):
            islands.append((x, x + ISLAND_W, a, b)); x += ISLAND_W
            k = min(ISLAND_EVERY, n - count)
            for j in range(k + 1):
                lines.append((x + j * STALL_W - 0.06, x + j * STALL_W + 0.06, a + 0.25, b - 0.25))
            x += k * STALL_W; count += k
        if n:
            islands.append((x, x + ISLAND_W, a, b))
        rows.append({"z0": a, "z1": b, "bays": n})
    plan = {"along_x": along_x, "L": L, "S": S, "rows": rows, "aisles": aisles, "lines": lines, "islands": islands,
            "bays": sum(r["bays"] for r in rows)}
    return plan


def parking_parts(width_m, depth_m):
    """The lot's parts: asphalt, lines, kerb and planted islands (app/objects.py parts)."""
    from shapely.geometry import box as sbox
    W, D = float(width_m), float(depth_m)
    plan = parking_plan(W, D)
    # in the plan's axes (l along the rows, s across); turned to the object's (x, z) at the end
    swap = (lambda r: r) if plan["along_x"] else (lambda r: (r[2], r[3], r[0], r[1]))
    rect = lambda r, y0, y1: box(*swap(r), y0, y1)
    L, S = plan["L"], plan["S"]
    asphalt = box(*swap((-L / 2 + KERB, L / 2 - KERB, -S / 2 + KERB, S / 2 - KERB)), 0.0, 0.05)
    lines = merge([rect(r, 0.05, 0.056) for r in plan["lines"]])
    islands = merge([rect((r[0] + 0.15, r[1] - 0.15, r[2] + 0.15, r[3] - 0.15), 0.0, 0.16) for r in plan["islands"]])
    # the kerb round the lot, open where the aisles meet the ends (the way in and out)
    outer = sbox(-W / 2, -D / 2, W / 2, D / 2)
    kerb = outer.difference(outer.buffer(-KERB, join_style=2))
    for a in plan["aisles"]:
        for gx0, gx1 in ((L / 2 - KERB - 0.01, L / 2 + 0.01), (-L / 2 - 0.01, -L / 2 + KERB + 0.01)):
            x0, x1, z0, z1 = swap((gx0, gx1, a[2], a[3]))
            kerb = kerb.difference(sbox(x0, z0, x1, z1))
    kerb_mesh = slab(kerb, 0.0, 0.15)
    parts = [part(asphalt, ASPHALT, "Parking_asphalt"), part(lines, LINE, "Parking_lines"),
             part(islands, PLANTED, "Parking_islands"), part(kerb_mesh, KERB_C, "Parking_kerb")]
    return [p for p in parts if p is not None], plan


# ------------------------------------------------------------------ a park's ground
def park_parts(outline, paths=(), beds=(), path_width=2.5):
    """
    A park's or garden's ground, in metres in its own axes (x, z; the outline centred by the
    caller): lawn over the outline, paths in paving, beds in soil, a low stone edge.
    """
    from shapely.geometry import Polygon, LineString
    from shapely.ops import unary_union
    area = Polygon(outline).buffer(0)
    if area.is_empty or area.area < 1.0:
        raise ValueError("the outline is too small")
    edge_w = 0.25
    inside = area.buffer(-edge_w)
    path_geo = unary_union([LineString(p).buffer(path_width / 2, cap_style=2, join_style=1)
                            for p in paths if len(p) >= 2]) if paths else None
    if path_geo is not None and not path_geo.is_empty:
        path_geo = path_geo.intersection(inside)
    bed_geo = unary_union([Polygon(b).buffer(0) for b in beds if len(b) >= 3]) if beds else None
    if bed_geo is not None and not bed_geo.is_empty:
        bed_geo = bed_geo.intersection(inside)
        if path_geo is not None and not path_geo.is_empty:
            bed_geo = bed_geo.difference(path_geo.buffer(0.3))
    lawn = inside
    for g in (path_geo, bed_geo):
        if g is not None and not g.is_empty:
            lawn = lawn.difference(g)
    parts = [part(slab(lawn, 0.0, 0.04), GRASS, "Park_lawn"),
             part(slab(path_geo, 0.0, 0.05), PATH_C, "Park_paths") if path_geo is not None else None,
             part(slab(bed_geo, 0.0, 0.07), SOIL, "Park_beds") if bed_geo is not None else None,
             part(slab(area.difference(inside), 0.0, 0.12), EDGE, "Park_edge")]
    return [p for p in parts if p is not None]


# ------------------------------------------------------------------ cleaning a placement's park
def park_settings(raw):
    raw = raw if isinstance(raw, dict) else {}
    pt = lambda q: [float(q[0]), float(q[1])]
    ok = lambda q: all(math.isfinite(v) for v in q)
    outline = [q for q in (pt(q) for q in (raw.get("outline") or [])[:500]) if ok(q)]
    paths = [[q for q in (pt(q) for q in ln[:500]) if ok(q)] for ln in (raw.get("paths") or [])[:50]]
    beds = [[q for q in (pt(q) for q in b[:200]) if ok(q)] for b in (raw.get("beds") or [])[:200]]
    style = str(raw.get("style", "park"))
    return {"outline": outline, "paths": [p for p in paths if len(p) >= 2], "beds": [b for b in beds if len(b) >= 3],
            "style": style if style in ("park", "garden", "woodland") else "park",
            "density": max(0.0, min(1.0, float(raw.get("density", 0.5)))),
            "path_m": max(0.5, min(12.0, float(raw.get("path_m", 2.5)))),
            "seed": int(raw.get("seed", 1)) & 0xFFFFFFFF, "ground": str(raw.get("ground", ""))[:12]}


# ------------------------------------------------------------------ routes
def register(app, objects_dir, mem):
    from fastapi import HTTPException
    from app import objects as OB

    def store(parts, meta):
        oid = uuid.uuid4().hex[:12]
        folder = objects_dir / oid
        allp = np.vstack([p["pos"] for p in parts])
        lo, hi = allp.min(axis=0), allp.max(axis=0)
        shift = np.array([(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2])
        for p in parts:
            p["pos"] = p["pos"] - shift
        OB.save(parts, folder)
        size = hi - lo
        meta = {**meta, "scale": 1.0, "turn": 0, "front": "+y", "frame": "its own axes",
                "width_m": round(float(size[0]), 3), "depth_m": round(float(size[2]), 3), "height_m": round(float(size[1]), 3),
                "triangles": int(sum(len(p["faces"]) for p in parts)), "parts": len(parts)}
        (folder / "meta.json").write_text(json.dumps(meta))
        return {"id": oid, **meta}

    @app.post("/api/site-assets/parking")
    def make_parking(payload: dict):
        """A parking lot to a drawn rectangle: width and depth in metres."""
        try:
            w, d = float(payload.get("width_m", 0)), float(payload.get("depth_m", 0))
        except (TypeError, ValueError):
            raise HTTPException(400, "width_m and depth_m are numbers")
        if not (8.0 <= w <= 1000.0 and 8.0 <= d <= 1000.0):
            raise HTTPException(400, "a parking lot is between 8 and 1000 m on each side")
        parts, plan = parking_parts(w, d)
        name = str(payload.get("name") or "Parking lot %d × %d m" % (round(w), round(d)))[:120]
        out = store(parts, {"name": name, "file": "", "format": "parking", "site_asset": "parking", "bays": plan["bays"]})
        mem.record("site_asset", "parking lot %.0f x %.0f m, %d bays" % (w, d, plan["bays"]), {"id": out["id"]})
        return out

    @app.post("/api/site-assets/park")
    def make_park(payload: dict):
        """A park's or garden's ground: its outline, paths and beds in metres (x, z), any origin."""
        s = park_settings(payload)
        if len(s["outline"]) < 3:
            raise HTTPException(400, "draw at least three points")
        try:
            parts = park_parts(s["outline"], s["paths"], s["beds"], s["path_m"])
        except ValueError as e:
            raise HTTPException(400, str(e))
        name = str(payload.get("name") or ("Garden" if s["style"] == "garden" else "Park") + " ground")[:120]
        return store(parts, {"name": name, "file": "", "format": "park", "site_asset": "park", "ground": True})
