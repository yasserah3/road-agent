"""Alpha Map Selector: inspect streets (Main / Local with OSM names) and islands from an alpha mask,
and filter the alpha mask + island selection so only chosen features are textured and built in 3D.
"""
from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

from app import islands as ISL
from app.osm import core as OSM

MAIN_HIGHWAYS = {
    "motorway", "motorway_link",
    "trunk", "trunk_link",
    "primary", "primary_link",
    "secondary", "secondary_link",
    "tertiary", "tertiary_link",
}


def _lonlat_to_norm(lon: float, lat: float, x0: float, y0: float, x1: float, y1: float) -> tuple[float, float]:
    mx, my = OSM.project(lon, lat)
    u = (mx - x0) / max(1e-6, x1 - x0)
    v = (y1 - my) / max(1e-6, y1 - y0)
    return (round(float(u), 5), round(float(v), 5))


def _load_osm_streets(
    area_folder: Path | None,
    bounds: dict | list | tuple | None,
    pbf_path: str | None = None,
    coords_root: Path | None = None,
) -> list[dict]:
    """Load OSM streets for the coordinate area, grouped by exact map name into Main Roads & Local Roads."""
    if not bounds:
        return []
    if isinstance(bounds, dict):
        bt = (float(bounds["left"]), float(bounds["right"]), float(bounds["top"]), float(bounds["bottom"]))
    else:
        bt = tuple(float(v) for v in bounds[:4])
    x0, y0, x1, y1 = OSM.extent(bt)

    raw_feats = []
    gj_path = (area_folder / "roads.geojson") if area_folder else None
    if gj_path and gj_path.is_file():
        try:
            gj = json.loads(gj_path.read_text(encoding="utf-8"))
            raw_feats = gj.get("features") or []
        except Exception:
            raw_feats = []

    # Check if names are missing in an older cached roads.geojson; if PBF index exists, enrich from SQLite index
    has_any_name = any((f.get("properties") or {}).get("name") for f in raw_feats)
    if (not raw_feats or not has_any_name) and pbf_path and Path(pbf_path).is_file():
        try:
            from app import coords as CO
            idx = CO.road_index(pbf_path, coords_root or (area_folder.parent if area_folder else Path(".")))
            osm_roads = OSM.query_roads(idx, bt, include_minor=True)
            if osm_roads:
                raw_feats = []
                for rd in osm_roads:
                    tags = rd.get("tags") or {}
                    nm = (tags.get("name") or tags.get("name:en") or tags.get("name:ar") or tags.get("ref") or "").strip()
                    coords_ll = [[list(OSM.unproject(*p)) for p in s] for s in rd["segments"]]
                    raw_feats.append({
                        "type": "Feature",
                        "properties": {
                            "osm_id": rd["id"],
                            "highway": rd["highway"],
                            "name": nm,
                            "name_en": (tags.get("name:en") or "").strip(),
                            "name_ar": (tags.get("name:ar") or "").strip(),
                            "ref": (tags.get("ref") or "").strip(),
                        },
                        "geometry": {"type": "MultiLineString", "coordinates": coords_ll},
                    })
                if gj_path:
                    try:
                        gj_path.write_text(json.dumps({"type": "FeatureCollection", "features": raw_feats}), encoding="utf-8")
                    except Exception:
                        pass
        except Exception:
            pass

    if not raw_feats:
        return []

    # Group ways with the exact same name & category into single selectable street items
    grouped: dict[str, dict] = {}
    unnamed_main = 0
    unnamed_local = 0

    for feat in raw_feats:
        props = feat.get("properties") or {}
        hw = str(props.get("highway") or "road").strip().lower()
        cat = "main" if hw in MAIN_HIGHWAYS else "local"
        nm = str(props.get("name") or props.get("name_en") or props.get("name_ar") or props.get("ref") or "").strip()
        osm_id = props.get("osm_id")
        geom = feat.get("geometry") or {}
        gtype = geom.get("type")
        lines_ll = geom.get("coordinates") or []
        if gtype == "LineString":
            lines_ll = [lines_ll]

        segs = []
        for line in lines_ll:
            if not line or len(line) < 2:
                continue
            pts = [_lonlat_to_norm(float(p[0]), float(p[1]), x0, y0, x1, y1) for p in line]
            # Keep only segments that intersect [0, 1] box
            if any(-0.05 <= u <= 1.05 and -0.05 <= v <= 1.05 for u, v in pts):
                segs.append(pts)
        if not segs:
            continue

        if nm:
            key = f"{cat}:{nm.lower()}"
            display_name = nm
        else:
            if cat == "main":
                unnamed_main += 1
                display_name = f"Unnamed {hw.replace('_', ' ').title()} #{unnamed_main}"
            else:
                unnamed_local += 1
                display_name = f"Unnamed Local Street #{unnamed_local}"
            key = f"id:{osm_id}" if osm_id is not None else f"anon:{cat}:{unnamed_main}:{unnamed_local}"

        if key not in grouped:
            grouped[key] = {
                "id": f"st_{len(grouped) + 1}",
                "name": display_name,
                "category": cat,
                "highway": hw,
                "named": bool(nm),
                "segments": [],
                "lengthNorm": 0.0,
            }
        entry = grouped[key]
        for pts in segs:
            entry["segments"].append(pts)
            for a, b in zip(pts, pts[1:]):
                entry["lengthNorm"] += math.hypot(b[0] - a[0], b[1] - a[1])

    # Sort: Main roads first (named first, then longest), then Local roads (named first, then longest)
    streets = list(grouped.values())
    streets.sort(key=lambda s: (0 if s["category"] == "main" else 1, 0 if s["named"] else 1, -s["lengthNorm"], s["name"]))
    # Cap at 600 streets so UI stays snappy on huge metropolitan areas
    for idx, s in enumerate(streets[:600], 1):
        s["id"] = f"st_{idx}"
        s["lengthNorm"] = round(float(s["lengthNorm"]), 4)
    return streets[:600]


def _fallback_mask_streets(gray: np.ndarray) -> list[dict]:
    """Fallback when no OSM PBF / coordinates are available: extract connected road components from the alpha mask."""
    H, W = gray.shape
    scale = min(1.0, 512.0 / max(W, H))
    sw, sh = max(16, int(round(W * scale))), max(16, int(round(H * scale)))
    small = np.array(Image.fromarray(gray).resize((sw, sh), Image.Resampling.BILINEAR)) > 127
    lab, n = ndi.label(small)
    if n == 0:
        return []
    counts = np.bincount(lab.ravel())
    streets = []
    # Sort largest components first
    order = np.argsort(-counts[1:]) + 1
    for rank, cid in enumerate(order[:120], 1):
        if counts[cid] < 12:
            continue
        ys, xs = np.where(lab == cid)
        # Approximate polyline through binned centroid spine
        x0, x1 = int(xs.min()), int(xs.max())
        y0, y1 = int(ys.min()), int(ys.max())
        pts = []
        if (x1 - x0) >= (y1 - y0):
            bins = np.linspace(x0, x1, min(14, max(3, (x1 - x0) // 6 + 2)))
            for a, b in zip(bins[:-1], bins[1:]):
                m = (xs >= a) & (xs <= b)
                if m.any():
                    pts.append((round(float(xs[m].mean()) / sw, 5), round(float(ys[m].mean()) / sh, 5)))
        else:
            bins = np.linspace(y0, y1, min(14, max(3, (y1 - y0) // 6 + 2)))
            for a, b in zip(bins[:-1], bins[1:]):
                m = (ys >= a) & (ys <= b)
                if m.any():
                    pts.append((round(float(xs[m].mean()) / sw, 5), round(float(ys[m].mean()) / sh, 5)))
        if len(pts) < 2:
            pts = [(round(float(x0) / sw, 5), round(float(y0) / sh, 5)),
                   (round(float(x1) / sw, 5), round(float(y1) / sh, 5))]
        is_main = counts[cid] >= max(120, int(sw * sh * 0.008))
        streets.append({
            "id": f"st_{rank}",
            "name": f"{'Main Road' if is_main else 'Local Street'} #{rank}",
            "category": "main" if is_main else "local",
            "highway": "primary" if is_main else "residential",
            "named": False,
            "segments": [pts],
            "lengthNorm": round(float(counts[cid]) / (sw * sh), 5),
        })
    return streets


def _extract_islands_preview(gray: np.ndarray, mpp: float, water_mask: np.ndarray | None = None) -> list[dict]:
    """Detect islands from the alpha mask and return simplified normalized polygons for fast interactive picking."""
    H, W = gray.shape
    scale = min(1.0, 900.0 / max(W, H))
    if scale < 0.999:
        sw, sh = max(32, int(round(W * scale))), max(32, int(round(H * scale)))
        g_work = np.array(Image.fromarray(gray).resize((sw, sh), Image.Resampling.NEAREST))
        w_work = (np.array(Image.fromarray((water_mask.astype(np.uint8) * 255)).resize((sw, sh), Image.Resampling.NEAREST)) > 127) if water_mask is not None else None
        mpp_work = float(mpp) / scale
    else:
        g_work, w_work, mpp_work = gray, water_mask, float(mpp)
        sh, sw = H, W

    lab, raw_islands = ISL.find(g_work, mpp_work, water_mask=w_work)
    if not raw_islands:
        return []

    out = []
    # Trace simple convex/boundary polygon per island (sorted largest first, up to 400)
    raw_sorted = sorted(raw_islands, key=lambda it: -float(it.get("area_m2", 0.0)))[:400]
    for it in raw_sorted:
        iid = int(it["id"])
        mask = lab == iid
        ys, xs = np.where(mask)
        if xs.size < 4:
            continue
        # Extract boundary pixels & sort around centroid in 24 angular bins for a clean fast polygon
        eroded = ndi.binary_erosion(mask)
        edge = mask & ~eroded
        eys, exs = np.where(edge)
        if exs.size < 3:
            eys, exs = ys, xs
        cx = float(xs.mean())
        cy = float(ys.mean())
        ang = np.arctan2(eys - cy, exs - cx)
        dist = np.hypot(exs - cx, eys - cy)
        bins = 28
        poly = []
        edges_b = np.linspace(-math.pi, math.pi, bins + 1)
        for bi in range(bins):
            m = (ang >= edges_b[bi]) & (ang < edges_b[bi + 1])
            if m.any():
                k = int(np.argmax(dist[m]))
                px = float(exs[m][k]) / max(1, sw - 1)
                py = float(eys[m][k]) / max(1, sh - 1)
                poly.append([round(px, 4), round(py, 4)])
        if len(poly) < 3:
            x0, x1 = float(xs.min()) / max(1, sw - 1), float(xs.max()) / max(1, sw - 1)
            y0, y1 = float(ys.min()) / max(1, sh - 1), float(ys.max()) / max(1, sh - 1)
            poly = [[round(x0, 4), round(y0, 4)], [round(x1, 4), round(y0, 4)],
                    [round(x1, 4), round(y1, 4)], [round(x0, 4), round(y1, 4)]]
        out.append({
            "id": iid,
            "name": f"Island #{iid}",
            "areaM2": round(float(it.get("area_m2", 0.0)), 1),
            "cx": round(cx / max(1, sw - 1), 4),
            "cy": round(cy / max(1, sh - 1), 4),
            "bbox": [
                round(float(xs.min()) / max(1, sw - 1), 4),
                round(float(ys.min()) / max(1, sh - 1), 4),
                round(float(xs.max()) / max(1, sw - 1), 4),
                round(float(ys.max()) / max(1, sh - 1), 4),
            ],
            "polygon": poly,
        })
    return out


def inspect_alpha_features(
    mask_path: Path,
    area_folder: Path | None = None,
    bounds: dict | list | tuple | None = None,
    mpp: float = 0.25,
    mode: str = "whole_map",
    pbf_path: str | None = None,
    coords_root: Path | None = None,
    water_mask_path: Path | None = None,
) -> dict:
    """Inspect an alpha mask and return mode-appropriate Streets (Main / Local) and/or Islands."""
    with Image.open(mask_path) as im:
        gray = np.array(im.convert("L"))
    H, W = gray.shape
    water_mask = None
    if water_mask_path and water_mask_path.is_file():
        try:
            with Image.open(water_mask_path) as wim:
                water_mask = np.array(wim.convert("L").resize((W, H), Image.Resampling.NEAREST)) > 127
        except Exception:
            water_mask = None

    m = str(mode or "whole_map").strip().lower()
    want_streets = m in ("roads_only", "roads_islands", "whole_map")
    want_islands = m in ("islands_only", "roads_islands", "whole_map")

    streets: list[dict] = []
    if want_streets:
        streets = _load_osm_streets(area_folder, bounds, pbf_path=pbf_path, coords_root=coords_root)
        if not streets:
            streets = _fallback_mask_streets(gray)

    islands: list[dict] = []
    if want_islands:
        islands = _extract_islands_preview(gray, float(mpp or 0.25), water_mask=water_mask)

    has_sat = bool(area_folder and ((area_folder / "satellite_preview.png").is_file() or (area_folder / "satellite.png").is_file()))
    return {
        "width": W,
        "height": H,
        "mode": m,
        "hasSatellite": has_sat,
        "streets": streets,
        "islands": islands,
    }


def _highway_half_width_m(highway: str, category: str = "local") -> float:
    hw = str(highway or "").strip().lower()
    if hw in ("motorway", "trunk"):
        return 14.0
    if hw in ("motorway_link", "trunk_link"):
        return 8.5
    if hw in ("primary", "secondary"):
        return 10.5
    if hw in ("primary_link", "secondary_link", "tertiary", "tertiary_link"):
        return 7.5
    return 9.0 if category == "main" else 5.5


def apply_alpha_selection(
    mask_path: Path,
    out_mask_path: Path,
    mode: str = "whole_map",
    all_streets: list[dict] | None = None,
    selected_street_ids: list[str] | None = None,
    selected_island_ids: list[int] | None = None,
    mpp: float = 0.25,
) -> dict:
    """Filter the alpha mask so only selected roads remain — tightly clipped to each road's carriageway width with zero side-street stubs or detached blobs."""
    with Image.open(mask_path) as im:
        gray = np.array(im.convert("L"))
    H, W = gray.shape
    m = str(mode or "whole_map").strip().lower()
    road_orig = gray > 127

    # In islands_only mode, keep the original alpha mask intact so exact island boundaries are preserved
    # (3D & 2D generation will filter to selected_island_ids).
    if m == "islands_only" or all_streets is None or selected_street_ids is None:
        Image.fromarray(gray, mode="L").save(out_mask_path)
        return {
            "width": W,
            "height": H,
            "road_px": int(road_orig.sum()),
            "selected_street_count": len(selected_street_ids or []),
            "selected_island_ids": [int(i) for i in (selected_island_ids or [])],
        }

    sel_set = set(str(sid) for sid in selected_street_ids)
    if not sel_set:
        out_arr = np.zeros((H, W), dtype=np.uint8)
        Image.fromarray(out_arr, mode="L").save(out_mask_path)
        return {
            "width": W,
            "height": H,
            "road_px": 0,
            "selected_street_count": 0,
            "selected_island_ids": [int(i) for i in (selected_island_ids or [])],
        }

    # If ALL streets are selected, keep original mask unchanged (lossless fast path)
    if all_streets and len(sel_set) >= len(all_streets):
        Image.fromarray(gray, mode="L").save(out_mask_path)
        return {
            "width": W,
            "height": H,
            "road_px": int(road_orig.sum()),
            "selected_street_count": len(all_streets),
            "selected_island_ids": [int(i) for i in (selected_island_ids or [])],
        }

    # Rasterize selected centerlines, per-class protected cores, tight corridors, and unselected side-streets
    mpp_val = float(mpp or 0.25)
    work_scale = min(1.0, 2000.0 / max(W, H))
    ww = max(64, int(round(W * work_scale)))
    wh = max(64, int(round(H * work_scale)))
    mpp_work = max(0.05, mpp_val / max(1e-6, work_scale))

    sel_center_im = Image.new("L", (ww, wh), 0)
    sel_core_im = Image.new("L", (ww, wh), 0)
    sel_corridor_im = Image.new("L", (ww, wh), 0)
    unsel_im = Image.new("L", (ww, wh), 0)
    sel_c_draw = ImageDraw.Draw(sel_center_im)
    sel_core_draw = ImageDraw.Draw(sel_core_im)
    sel_cor_draw = ImageDraw.Draw(sel_corridor_im)
    unsel_draw = ImageDraw.Draw(unsel_im)
    sel_polylines_px: list[dict] = []

    def _core_half_width_m(hw_s: str, cat_s: str) -> float:
        h = str(hw_s or "").strip().lower()
        if h in ("motorway", "trunk"):
            return 10.0
        if h in ("primary", "secondary"):
            return 8.0
        if h in ("motorway_link", "trunk_link", "primary_link", "secondary_link", "tertiary", "tertiary_link"):
            return 6.5
        return 6.5 if cat_s == "main" else 4.5

    for st in all_streets:
        is_sel = str(st.get("id")) in sel_set
        hw_str = str(st.get("highway") or "")
        cat_str = str(st.get("category") or "local")
        hw_m = _highway_half_width_m(hw_str, cat_str)
        # Allow a generous corridor (+3 m) to absorb Google-vs-OSM projection offsets on motorways/primaries
        cor_w = max(5, int(round((2.0 * (hw_m + 3.0)) / mpp_work)))
        cor_r = max(1, cor_w // 2)
        core_w = max(3, int(round((2.0 * _core_half_width_m(hw_str, cat_str)) / mpp_work)))
        core_r = max(1, core_w // 2)
        for seg in st.get("segments") or []:
            if len(seg) < 2:
                continue
            pts = [(float(p[0]) * (ww - 1), float(p[1]) * (wh - 1)) for p in seg]
            if is_sel:
                sel_c_draw.line(pts, fill=255, width=2)
                sel_core_draw.line(pts, fill=255, width=core_w, joint="curve")
                sel_cor_draw.line(pts, fill=255, width=cor_w, joint="curve")
                for px, py in (pts[0], pts[-1]):
                    sel_core_draw.ellipse((px - core_r, py - core_r, px + core_r, py + core_r), fill=255)
                    sel_cor_draw.ellipse((px - cor_r, py - cor_r, px + cor_r, py + cor_r), fill=255)
                sel_polylines_px.append({
                    "highway": hw_str,
                    "pts": [(float(p[0]) * (W - 1), float(p[1]) * (H - 1)) for p in seg],
                })
            else:
                unsel_draw.line(pts, fill=255, width=2)

    sel_center = np.array(sel_center_im) > 0
    sel_core = np.array(sel_core_im) > 0
    sel_corridor = np.array(sel_corridor_im) > 0
    unsel_mask = np.array(unsel_im) > 0

    if not sel_center.any():
        out_arr = np.zeros((H, W), dtype=np.uint8)
        Image.fromarray(out_arr, mode="L").save(out_mask_path)
        return {
            "width": W,
            "height": H,
            "road_px": 0,
            "selected_street_count": 0,
            "selected_island_ids": [int(i) for i in (selected_island_ids or [])],
        }

    # Subtract unselected side-streets cleanly outside each selected road's per-class core
    # (so unselected parallel frontage/service roads NEVER chop away a selected motorway!)
    dist_sel = ndi.distance_transform_edt(~sel_center)
    if unsel_mask.any():
        dist_unsel = ndi.distance_transform_edt(~unsel_mask)
        keep_work = sel_corridor & (sel_core | (dist_sel < dist_unsel))
    else:
        keep_work = sel_corridor

    # Upsample the smooth corridor/Voronoi mask (NOT the thin road mask!) to full native resolution
    # so 3-5 px zoom-16 streets suffer ZERO downsampling thinning or breaks!
    if work_scale < 0.999:
        keep_full = np.array(
            Image.fromarray((keep_work.astype(np.uint8) * 255), mode="L").resize((W, H), Image.Resampling.BILINEAR)
        ) > 127
    else:
        keep_full = keep_work

    filtered = road_orig & keep_full

    # Keep ONLY connected components that intersect a selected centerline band (tolerant to ~6 m OSM shift)
    if filtered.any():
        touch_im = Image.new("L", (W, H), 0)
        t_dr = ImageDraw.Draw(touch_im)
        touch_w = max(5, int(round(12.0 / max(0.05, mpp_val))))
        for item in sel_polylines_px:
            pts_f = item["pts"]
            if len(pts_f) >= 2:
                t_dr.line(pts_f, fill=255, width=touch_w)
        touch_band = np.array(touch_im) > 0
        lab, n_comp = ndi.label(filtered)
        if n_comp > 0:
            touching = np.unique(lab[touch_band & filtered])
            touching = touching[touching > 0]
            if touching.size > 0:
                filtered = np.isin(lab, touching)
            else:
                filtered = np.zeros_like(filtered)

    # On high-res maps (<= 1.2 m/px), gently prune thin outer stub spurs outside core
    stub_r = min(3, int(round(1.8 / max(0.05, mpp_val))))
    if stub_r >= 1 and mpp_val <= 1.2 and filtered.any():
        yy, xx = np.ogrid[-stub_r:stub_r + 1, -stub_r:stub_r + 1]
        disk = (xx * xx + yy * yy) <= (stub_r * stub_r)
        core_full = (
            np.array(Image.fromarray((sel_core.astype(np.uint8) * 255), mode="L").resize((W, H), Image.Resampling.BILINEAR)) > 127
            if work_scale < 0.999
            else sel_core
        )
        opened = ndi.binary_opening(filtered, structure=disk)
        filtered = opened | (filtered & core_full)

    ai_rep = None
    if filtered.any():
        try:
            from app import alpha_enhancer as AE
            guides = AE.build_dual_carriageway_guides(
                sel_polylines_px, (H, W), mpp_val, road_mask=filtered
            )
            med_mask = guides["median_mask"]
            car_mask = guides["carriageway_mask"]
            rep_mask = guides.get("replace_mask")
            if rep_mask is not None and rep_mask.any() and car_mask.any():
                filtered = (filtered & ~rep_mask) | car_mask
            elif car_mask.any():
                filtered = filtered | car_mask
            if med_mask.any():
                filtered = filtered & ~med_mask
            filtered, ai_rep = AE.enhance_road_alpha(
                filtered,
                mpp_val,
                max_iters=2,
                target_score=93.0,
                straightness=0.85,
                osm_polylines_px=sel_polylines_px,
                median_mask=med_mask if med_mask.any() else None,
                carriageway_mask=car_mask if car_mask.any() else None,
            )
        except Exception:
            pass
    out_arr = (filtered.astype(np.uint8) * 255)
    Image.fromarray(out_arr, mode="L").save(out_mask_path)
    out_meta = {
        "width": W,
        "height": H,
        "road_px": int(filtered.sum()),
        "selected_street_count": len(sel_set),
        "selected_island_ids": [int(i) for i in (selected_island_ids or [])],
    }
    if ai_rep:
        out_meta["ai_enhance"] = {
            "passes": ai_rep.get("passes_run", 0),
            "before": ai_rep.get("before", {}).get("quality_score"),
            "after": ai_rep.get("after", {}).get("quality_score"),
            "dual_carriageway_median_px": ai_rep.get("dual_carriageway_median_px", 0),
            "dual_carriageway_reinforced_px": ai_rep.get("dual_carriageway_reinforced_px", 0),
            "thin_native_mode": ai_rep.get("thin_native_mode", False),
        }
    return out_meta
