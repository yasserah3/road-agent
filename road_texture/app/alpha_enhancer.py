"""AI Iterative Road Alpha Enhancement & Quality Audit Engine (app/alpha_enhancer.py).

Iteratively audits and refines raw road alpha masks (from street maps, low-zoom tiles,
or road selections) until road widths, intersections, connectivity, and edges reach
architectural fine-detail quality:

  1. Audits 5 measurable metrics on every pass (0..100 overall quality score):
     - hole_score:         eliminates elongated swiss-cheese slits & map-label cutouts
     - stub_score:         eliminates knobby side protrusions & short dead-end warts
     - width_score:        eliminates wavy caterpillar bulges & pinched bottlenecks
     - edge_score:         eliminates pixelated staircases & periodic wavy kerb edges
     - connectivity_score: bridges broken micro-gaps along collinear road segments
  2. Runs a self-auditing iterative loop (up to max_iters) with monotonic best-state
     tracking, re-building clean constant-width road ribbons, filleted junctions, and
     straightened/Taubin-smoothed architectural contours at full native resolution.
"""
from __future__ import annotations

import math
from pathlib import Path
from typing import Any, Callable, Optional

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
from skimage.measure import find_contours
from skimage.morphology import skeletonize

from app import road_brain as RB

N8 = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]
NON_CARRIAGEWAY_HW = {
    "footway", "path", "cycleway", "steps", "pedestrian",
    "track", "bridleway", "corridor", "proposed", "construction",
}


def _fast_skeletonize(mask: np.ndarray) -> np.ndarray:
    """Bit-exact tiled skeletonize — 5-10x faster on sparse 4K road masks by skipping empty tiles."""
    b = np.asarray(mask, dtype=bool)
    H, W = b.shape
    if H * W <= 1_500_000:
        return skeletonize(b)
    out = np.zeros((H, W), dtype=bool)
    tile, pad = 256, 24
    for y in range(0, H, tile):
        y0, y1 = max(0, y - pad), min(H, y + tile + pad)
        ye = min(H, y + tile)
        for x in range(0, W, tile):
            x0, x1 = max(0, x - pad), min(W, x + tile + pad)
            sub = b[y0:y1, x0:x1]
            if sub.any():
                s_sub = skeletonize(sub)
                xe = min(W, x + tile)
                out[y:ye, x:xe] = s_sub[y - y0:ye - y0, x - x0:xe - x0]
    return out


def _fast_edt_inside(mask: np.ndarray, max_r: int = 48) -> np.ndarray:
    """Exact distance transform inside sparse binary foreground (0 outside) — 10-20x faster on 4K masks."""
    b = np.asarray(mask, dtype=bool)
    H, W = b.shape
    if H * W <= 1_500_000:
        return ndi.distance_transform_edt(b)
    out = np.zeros((H, W), dtype=np.float32)
    tile, pad = 256, max(16, int(max_r))
    for y in range(0, H, tile):
        y0, y1 = max(0, y - pad), min(H, y + tile + pad)
        ye = min(H, y + tile)
        for x in range(0, W, tile):
            x0, x1 = max(0, x - pad), min(W, x + tile + pad)
            sub = b[y0:y1, x0:x1]
            if sub.any():
                d_sub = ndi.distance_transform_edt(sub).astype(np.float32)
                xe = min(W, x + tile)
                out[y:ye, x:xe] = d_sub[y - y0:ye - y0, x - x0:xe - x0]
    return out


def _is_slit_defect(area_m2: float, thick_m: float, span_m: float) -> bool:
    """Return True only for compact map-label cutouts or short narrow glitches — NEVER long highway medians."""
    # Real divided-highway medians are long elongated strips (span >= 28 m); never weld them shut!
    if span_m >= 28.0:
        return False
    if area_m2 < 45.0 and span_m < 24.0:
        return True
    if thick_m <= 3.2 and area_m2 < 120.0 and span_m < 28.0:
        return True
    return False


def _stitch_osm_polylines(
    osm_polylines_px: list[dict | np.ndarray],
    snap_px: float = 1.5,
) -> list[np.ndarray]:
    """
    Stitch consecutive 2-point (or multi-point) OSM road chords sharing endpoints into continuous
    carriageway polylines (stopping at degree >= 3 junctions or sharp turns > 55 deg).
    """
    # Collect valid (hw, pts) chunks
    chunks: list[tuple[str, list[tuple[float, float]]]] = []
    for item in osm_polylines_px:
        if isinstance(item, dict):
            hw = str(item.get("highway") or "").strip().lower()
            if hw in NON_CARRIAGEWAY_HW:
                continue
            raw = item.get("pts")
        else:
            hw = ""
            raw = item
        if raw is None or len(raw) < 2:
            continue
        pts = [(float(p[0]), float(p[1])) for p in raw]
        # Skip zero-length degenerate chords
        if math.hypot(pts[-1][0] - pts[0][0], pts[-1][1] - pts[0][1]) < 1e-3 and len(pts) == 2:
            continue
        chunks.append((hw, pts))
    if not chunks:
        return []

    inv_snap = 1.0 / max(0.5, float(snap_px))

    def _qkey(p: tuple[float, float]) -> tuple[int, int]:
        return (int(round(p[0] * inv_snap)), int(round(p[1] * inv_snap)))

    # Group by highway class so motorway ways stitch seamlessly without jumping onto local side streets
    by_hw: dict[str, list[list[tuple[float, float]]]] = {}
    for hw, pts in chunks:
        by_hw.setdefault(hw, []).append(pts)

    stitched: list[np.ndarray] = []
    for _hw, segs in by_hw.items():
        # Endpoint adjacency: qkey -> list of (seg_idx, is_end: 0 for start, 1 for end)
        adj: dict[tuple[int, int], list[tuple[int, int]]] = {}
        for idx, pts in enumerate(segs):
            adj.setdefault(_qkey(pts[0]), []).append((idx, 0))
            adj.setdefault(_qkey(pts[-1]), []).append((idx, 1))

        used = [False] * len(segs)

        def _dir_at(pts: list[tuple[float, float]], at_end: int) -> tuple[float, float]:
            if at_end == 0:
                dx, dy = pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]
            else:
                dx, dy = pts[-1][0] - pts[-2][0], pts[-1][1] - pts[-2][1]
            n = math.hypot(dx, dy)
            return (dx / n, dy / n) if n > 1e-6 else (0.0, 0.0)

        def _extend(chain: list[tuple[float, float]], at_tail: bool) -> None:
            while True:
                tip = chain[-1] if at_tail else chain[0]
                prev_pt = chain[-2] if at_tail else chain[1]
                vx, vy = tip[0] - prev_pt[0], tip[1] - prev_pt[1]
                vn = math.hypot(vx, vy)
                if vn < 1e-6:
                    break
                ux, uy = vx / vn, vy / vn
                cands = adj.get(_qkey(tip)) or []
                best_j = None
                best_dot = 0.55  # <= ~56 deg turn continues same carriageway
                for j_idx, j_end in cands:
                    if used[j_idx]:
                        continue
                    ox, oy = _dir_at(segs[j_idx], j_end)
                    d_in = -(ux * ox + uy * oy)
                    if d_in > best_dot:
                        best_dot = d_in
                        best_j = (j_idx, j_end)
                if best_j is None:
                    break
                j_idx, j_end = best_j
                used[j_idx] = True
                add_pts = segs[j_idx] if j_end == 0 else list(reversed(segs[j_idx]))
                if at_tail:
                    chain.extend(add_pts[1:])
                else:
                    chain[:0] = list(reversed(add_pts[1:]))

        for i in range(len(segs)):
            if used[i]:
                continue
            used[i] = True
            chain = list(segs[i])
            _extend(chain, at_tail=True)
            _extend(chain, at_tail=False)
            stitched.append(np.asarray(chain, dtype=np.float64))
    return stitched


def build_dual_carriageway_guides(
    osm_polylines_px: Optional[list[dict | np.ndarray]],
    shape: tuple[int, int],
    mpp: float,
    road_mask: Optional[np.ndarray] = None,
    strict_junctions: bool = False,
) -> dict[str, np.ndarray]:
    """
    Detect parallel dual-carriageway street pairs from OSM polylines, snap each pair smoothly
    to the real road alpha's perpendicular center (absorbing 2-6 m Google-vs-OSM offsets),
    and rasterize:
      - median_mask:      crisp, smooth black median divider along the exact midline
      - carriageway_mask: solid, continuous parallel carriageway ribbons flanking the median
                          (ONLY where road_mask already has asphalt present)
      - replace_mask:     corridor envelope along clean dual-carriageway stretches (away from
                          intersections) so bloated zoom-16 Google strokes are trimmed to uniform width
    """
    H, W = int(shape[0]), int(shape[1])
    empty = np.zeros((H, W), dtype=bool)
    if not osm_polylines_px:
        return {"median_mask": empty, "carriageway_mask": empty.copy(), "replace_mask": empty.copy()}
    px = max(float(mpp), 1e-4)

    from scipy.spatial import cKDTree

    stitched_polys = _stitch_osm_polylines(osm_polylines_px, snap_px=1.5)
    if len(stitched_polys) < 2:
        return {"median_mask": empty, "carriageway_mask": empty.copy(), "replace_mask": empty.copy()}

    ds_m = max(4.0, min(8.0, 2.0 * px))
    ds_px = max(1.5, ds_m / px)

    pts_list: list[np.ndarray] = []
    tg_list: list[np.ndarray] = []
    seg_ids: list[np.ndarray] = []
    seg_ends: list[tuple[np.ndarray, np.ndarray]] = []
    seg_pts_all: list[np.ndarray] = []

    sid = 0
    for raw in stitched_polys:
        if raw.ndim != 2 or raw.shape[1] != 2 or len(raw) < 2:
            continue
        if raw[:, 0].max() < -10 or raw[:, 0].min() > W + 10 or raw[:, 1].max() < -10 or raw[:, 1].min() > H + 10:
            continue
        d = np.hypot(np.diff(raw[:, 0]), np.diff(raw[:, 1]))
        arc = np.concatenate([[0.0], np.cumsum(d)])
        total = float(arc[-1])
        if total < max(2.0, 8.0 / px):
            continue
        n_samp = max(3, int(round(total / ds_px)) + 1)
        t = np.linspace(0.0, total, n_samp)
        P = np.column_stack([np.interp(t, arc, raw[:, 0]), np.interp(t, arc, raw[:, 1])])
        tg = np.gradient(P, axis=0)
        tn = np.maximum(np.linalg.norm(tg, axis=1, keepdims=True), 1e-9)
        tg = tg / tn

        pts_list.append(P)
        tg_list.append(tg)
        seg_ids.append(np.full(len(P), sid, dtype=np.int32))
        seg_ends.append((P[0].copy(), P[-1].copy()))
        seg_pts_all.append(P)
        sid += 1

    if sid < 2:
        return {"median_mask": empty, "carriageway_mask": empty.copy(), "replace_mask": empty.copy()}

    all_P = np.vstack(pts_list)
    all_T = np.vstack(tg_list)
    all_S = np.concatenate(seg_ids)
    N = len(all_P)
    if N < 4:
        return {"median_mask": empty, "carriageway_mask": empty.copy(), "replace_mask": empty.copy()}

    road_b = np.asarray(road_mask, dtype=bool) if (road_mask is not None and road_mask.shape == (H, W)) else None
    on_road = np.ones(N, dtype=bool)
    if road_b is not None:
        r_chk = max(2, min(6, int(round(8.0 / px))))
        road_dil = ndi.binary_dilation(road_b, iterations=r_chk)
        xi = np.clip(np.round(all_P[:, 0]).astype(int), 0, W - 1)
        yi = np.clip(np.round(all_P[:, 1]).astype(int), 0, H - 1)
        in_b = (all_P[:, 0] >= 0) & (all_P[:, 0] < W) & (all_P[:, 1] >= 0) & (all_P[:, 1] < H)
        on_road = in_b & road_dil[yi, xi]

    tree = cKDTree(all_P)
    min_sep_m = max(8.0, 4.5 * px)
    max_sep_m = 38.0
    if min_sep_m >= max_sep_m:
        return {"median_mask": empty, "carriageway_mask": empty.copy(), "replace_mask": empty.copy()}
    max_sep_px = max_sep_m / px
    along_max_m = max(6.5, 1.6 * ds_m)
    gore_r_px = 14.0 / px

    seg_offsets = np.cumsum([0] + [len(p) for p in pts_list])

    end_pts = np.vstack([np.vstack([a, b]) for a, b in seg_ends])
    end_tree = cKDTree(end_pts)
    shared_pairs: dict[tuple[int, int], list[np.ndarray]] = {}
    for pair in end_tree.query_pairs(r=max(2.0, 6.0 / px)):
        s_a, s_b = pair[0] // 2, pair[1] // 2
        if s_a != s_b:
            key = (min(s_a, s_b), max(s_a, s_b))
            shared_pairs.setdefault(key, []).append(0.5 * (end_pts[pair[0]] + end_pts[pair[1]]))

    im_cut = Image.new("L", (W, H), 0)
    dr_cut = ImageDraw.Draw(im_cut)
    im_car = Image.new("L", (W, H), 0)
    dr_car = ImageDraw.Draw(im_car)
    im_core = Image.new("L", (W, H), 0)
    dr_core = ImageDraw.Draw(im_core)
    im_rep = Image.new("L", (W, H), 0)
    dr_rep = ImageDraw.Draw(im_rep)

    step_break_px = max(4.0, 2.6 * ds_px)

    def _draw_thick_polyline(dr_obj, pts_arr: np.ndarray, width_px: int) -> None:
        if len(pts_arr) < 2:
            return
        w_i = max(1, int(width_px))
        pts_t = [(float(p[0]), float(p[1])) for p in pts_arr]
        dr_obj.line(pts_t, fill=255, width=w_i, joint="curve")
        if w_i >= 3:
            r = 0.5 * w_i
            for ex_p, ey_p in (pts_t[0], pts_t[-1]):
                dr_obj.ellipse((ex_p - r, ey_p - r, ex_p + r, ey_p + r), fill=255)

    for s_idx in range(sid):
        off0, off1 = int(seg_offsets[s_idx]), int(seg_offsets[s_idx + 1])
        if not on_road[off0:off1].any():
            continue

        side_samples: dict[int, list[tuple[np.ndarray, np.ndarray, np.ndarray, float] | None]] = {1: [], -1: []}

        for idx in range(off0, off1):
            if not on_road[idx]:
                side_samples[1].append(None)
                side_samples[-1].append(None)
                continue
            p_i = all_P[idx]
            t_i = all_T[idx]
            n_i = np.array([-t_i[1], t_i[0]])
            nbrs = tree.query_ball_point(p_i, r=max_sep_px)

            best = {1: None, -1: None}
            for j in nbrs:
                if not on_road[j]:
                    continue
                s_j = int(all_S[j])
                if s_j == s_idx:
                    continue
                if abs(float(t_i[0] * all_T[j, 0] + t_i[1] * all_T[j, 1])) < 0.88:
                    continue
                dv = all_P[j] - p_i
                along_m = abs(float(dv[0] * t_i[0] + dv[1] * t_i[1])) * px
                if along_m > along_max_m:
                    continue
                signed_lat_m = float(dv[0] * n_i[0] + dv[1] * n_i[1]) * px
                lat_m = abs(signed_lat_m)
                if lat_m < min_sep_m or lat_m > max_sep_m:
                    continue
                key = (min(s_idx, s_j), max(s_idx, s_j))
                if key in shared_pairs:
                    if any(float(np.hypot(p_i[0] - gp[0], p_i[1] - gp[1])) < gore_r_px for gp in shared_pairs[key]):
                        continue
                side = 1 if signed_lat_m > 0.0 else -1
                if best[side] is None or lat_m < best[side][0]:
                    best[side] = (lat_m, j)

            for side in (1, -1):
                hit = best[side]
                if hit is None:
                    side_samples[side].append(None)
                    continue
                lat_m, j = hit
                p_j = all_P[j]
                mid = 0.5 * (p_i + p_j)
                cross_r_px = (
                    min(4.5, max(2.5, 0.18 * lat_m)) / px
                    if strict_junctions
                    else min(10.0, max(5.5, 0.36 * lat_m)) / px
                )
                c_nbrs = tree.query_ball_point(mid, r=cross_r_px)
                crossed = False
                for c in c_nbrs:
                    if not on_road[c]:
                        continue
                    if abs(float(t_i[0] * all_T[c, 0] + t_i[1] * all_T[c, 1])) < 0.72:
                        crossed = True
                        break
                if crossed:
                    side_samples[side].append(None)
                else:
                    side_samples[side].append((p_i, p_j, mid, lat_m))

        for side in (1, -1):
            chain: list[tuple[np.ndarray, np.ndarray, np.ndarray, float]] = []

            def _flush_chain():
                if len(chain) < 2:
                    return
                arr_a = np.vstack([e[0] for e in chain])
                arr_b = np.vstack([e[1] for e in chain])
                arr_m = np.vstack([e[2] for e in chain])
                seps_m = np.array([e[3] for e in chain], dtype=np.float64)
                arc_len = float(np.sum(np.hypot(np.diff(arr_m[:, 0]), np.diff(arr_m[:, 1])))) * px
                if arc_len < (8.0 if strict_junctions else 16.0):
                    return

                med_sep_m = float(np.median(seps_m))
                med_sep_px = med_sep_m / px

                ab = arr_b - arr_a
                ab_n = np.maximum(np.linalg.norm(ab, axis=1, keepdims=True), 1e-6)
                u_ab = ab / ab_n

                if road_b is not None:
                    max_shift = min(4.0, 0.35 * med_sep_px)
                    scan_r = max(4.0, 0.90 * med_sep_px)
                    n_prof = 19
                    offsets_s = np.linspace(-scan_r, scan_r, n_prof)
                    shifts = np.zeros(len(arr_m), dtype=np.float64)
                    valid_s = np.zeros(len(arr_m), dtype=bool)
                    for k_i in range(len(arr_m)):
                        qx = np.clip(np.round(arr_m[k_i, 0] + u_ab[k_i, 0] * offsets_s).astype(int), 0, W - 1)
                        qy = np.clip(np.round(arr_m[k_i, 1] + u_ab[k_i, 1] * offsets_s).astype(int), 0, H - 1)
                        hits = road_b[qy, qx]
                        if hits.any():
                            valid_s[k_i] = True
                            shifts[k_i] = float(np.clip(np.mean(offsets_s[hits]), -max_shift, max_shift))
                    if not valid_s.any() or float(valid_s.mean()) < 0.35:
                        return
                    if valid_s.sum() >= 2 and not valid_s.all():
                        idx_k = np.arange(len(shifts))
                        shifts = np.interp(idx_k, idx_k[valid_s], shifts[valid_s])
                    if len(shifts) >= 5:
                        shifts = ndi.gaussian_filter1d(shifts, sigma=min(4.0, len(shifts) / 3.0), mode="nearest")
                    shift_vec = u_ab * shifts[:, None]
                    arr_a = arr_a + shift_vec
                    arr_b = arr_b + shift_vec
                    arr_m = arr_m + shift_vec

                if len(arr_m) >= 5:
                    arr_m = RB._smooth_curve_zero_shrink(arr_m, sigma_samples=2.0)
                    arr_a = RB._smooth_curve_zero_shrink(arr_a, sigma_samples=2.0)
                    arr_b = RB._smooth_curve_zero_shrink(arr_b, sigma_samples=2.0)

                want_med_px = max(3.0 if px >= 1.2 else 2.0, float(np.clip(0.22 * med_sep_m, 2.6, 7.0)) / px)
                max_med_px = max(3.0 if px >= 1.2 else 2.0, med_sep_px - 6.0)
                cut_w = max(3 if px >= 1.2 else 2, int(round(min(want_med_px, max_med_px))))

                avail_per_car = max(4.0, 0.5 * (med_sep_px - cut_w))
                car_cap_px = (9.5 / px) if px < 1.2 else min(5.5, max(4.0, 9.5 / px))
                car_w = max(4, int(round(min(car_cap_px, max(4.0, avail_per_car * 1.25)))))

                # Include +0.55 px diagonal clearance so 45-deg PIL strokes never pinch the black median shut
                min_off = 0.5 * cut_w + 0.5 * car_w + 0.55
                half_sep = np.maximum(0.5 * np.linalg.norm(arr_b - arr_a, axis=1), min_off)
                u_now = arr_b - arr_a
                u_now /= np.maximum(np.linalg.norm(u_now, axis=1, keepdims=True), 1e-6)
                draw_a = arr_m - u_now * half_sep[:, None]
                draw_b = arr_m + u_now * half_sep[:, None]

                _draw_thick_polyline(dr_cut, arr_m, cut_w)
                _draw_thick_polyline(dr_car, draw_a, car_w)
                _draw_thick_polyline(dr_car, draw_b, car_w)
                core_w = max(2, car_w - 2)
                _draw_thick_polyline(dr_core, draw_a, core_w)
                _draw_thick_polyline(dr_core, draw_b, core_w)
                # Trim bloated zoom-16 outer fringe cleanly (wide enough to leave zero 1px outer specks!)
                if strict_junctions and len(arr_m) >= 2:
                    rep_w = int(round(2.0 * float(np.median(half_sep)) + car_w + 22.0))
                    _draw_thick_polyline(dr_rep, arr_m, rep_w)
                elif px >= 1.2 and len(arr_m) >= 10:
                    rep_w = int(round(2.0 * float(np.median(half_sep)) + car_w + 18.0))
                    dr_rep.line([(float(p[0]), float(p[1])) for p in arr_m[4:-4]], fill=255, width=rep_w, joint="curve")
                    jn_r = max(12, int(round(med_sep_px * 1.25 + 6)))
                    for ep in (arr_m[0], arr_m[-1]):
                        dr_rep.ellipse((ep[0] - jn_r, ep[1] - jn_r, ep[0] + jn_r, ep[1] + jn_r), fill=0)

            for entry in side_samples[side]:
                if entry is None:
                    _flush_chain()
                    chain = []
                    continue
                mid = entry[2]
                if chain and float(np.hypot(mid[0] - chain[-1][2][0], mid[1] - chain[-1][2][1])) > step_break_px:
                    _flush_chain()
                    chain = []
                chain.append(entry)
            _flush_chain()

    cut_mask = np.array(im_cut) > 127
    core_mask = np.array(im_core) > 127
    car_mask = np.array(im_car) > 127
    rep_mask = np.array(im_rep) > 127
    if strict_junctions and sid >= 1:
        # Protect active crossing carriageway cores at real intersections so '#' crossings stay 100% solid
        im_all_osm = Image.new("L", (W, H), 0)
        dr_all_osm = ImageDraw.Draw(im_all_osm)
        cross_w = max(4, int(round(min(6.0, max(4.0, 8.5 / px)))))
        for s_idx in range(sid):
            off0, off1 = int(seg_offsets[s_idx]), int(seg_offsets[s_idx + 1])
            if on_road[off0:off1].any():
                _draw_thick_polyline(dr_all_osm, seg_pts_all[s_idx], cross_w)
        all_osm_core = np.array(im_all_osm) > 127
        # Protect all OSM carriageways outside the median cut, plus full crossing width right at intersections
        im_xzone = Image.new("L", (W, H), 0)
        dr_xzone = ImageDraw.Draw(im_xzone)
        xr = max(3.5, min(6.0, 6.0 / px))
        for idx in range(N):
            if not on_road[idx]:
                continue
            p_i = all_P[idx]
            t_i = all_T[idx]
            s_i = int(all_S[idx])
            for j in tree.query_ball_point(p_i, r=xr):
                if not on_road[j] or int(all_S[j]) == s_i:
                    continue
                if abs(float(t_i[0] * all_T[j, 0] + t_i[1] * all_T[j, 1])) < 0.72:
                    dr_xzone.ellipse((p_i[0] - xr, p_i[1] - xr, p_i[0] + xr, p_i[1] + xr), fill=255)
                    break
        xzone_mask = np.array(im_xzone) > 127
        cross_protect = (all_osm_core & ~cut_mask) | (all_osm_core & xzone_mask)
        core_mask = core_mask | cross_protect
        car_mask = car_mask | (all_osm_core & xzone_mask)
    median_clean = cut_mask & ~core_mask
    car_clean = car_mask & ~median_clean
    # Never let rep_mask erase pixels belonging to a crossing road outside the dual-carriageway envelope
    rep_clean = rep_mask & ~core_mask
    return {"median_mask": median_clean, "carriageway_mask": car_clean, "replace_mask": rep_clean}


def build_dual_carriageway_median_mask(
    osm_polylines_px: Optional[list[dict | np.ndarray]],
    shape: tuple[int, int],
    mpp: float,
    road_mask: Optional[np.ndarray] = None,
) -> np.ndarray:
    """Backward-compatible wrapper returning only the dual-carriageway median divider mask."""
    return build_dual_carriageway_guides(osm_polylines_px, shape, mpp, road_mask=road_mask)["median_mask"]


def osm_geojson_to_polylines_px(
    geojson_path: Path,
    bounds: dict | list | tuple | None,
    shape: tuple[int, int],
) -> list[dict]:
    """Load roads.geojson and project all road ways into pixel coordinates (x, y) for shape (H, W)."""
    if not bounds or not geojson_path or not geojson_path.is_file():
        return []
    import json
    from app.osm import core as OSM

    try:
        gj = json.loads(geojson_path.read_text(encoding="utf-8"))
        feats = gj.get("features") or []
    except Exception:
        return []
    if not feats:
        return []
    if isinstance(bounds, dict):
        bt = (float(bounds["left"]), float(bounds["right"]), float(bounds["top"]), float(bounds["bottom"]))
    else:
        bt = tuple(float(v) for v in bounds[:4])
    x0, y0, x1, y1 = OSM.extent(bt)
    dx = max(1e-6, x1 - x0)
    dy = max(1e-6, y1 - y0)
    H, W = int(shape[0]), int(shape[1])

    out: list[dict] = []
    for feat in feats:
        props = feat.get("properties") or {}
        hw = str(props.get("highway") or "").strip().lower()
        if hw in NON_CARRIAGEWAY_HW:
            continue
        geom = feat.get("geometry") or {}
        gtype = geom.get("type")
        lines = geom.get("coordinates") or []
        if gtype == "LineString":
            lines = [lines]
        for line in lines:
            if not line or len(line) < 2:
                continue
            pts = []
            for p in line:
                mx, my = OSM.project(float(p[0]), float(p[1]))
                u = (mx - x0) / dx
                v = (y1 - my) / dy
                pts.append((u * (W - 1), v * (H - 1)))
            out.append({"highway": hw, "pts": pts})
    return out


# ------------------------------------------------------------------ Quality Auditor

def _resample_ring(pts: np.ndarray, step_px: float) -> np.ndarray:
    """Resample a closed 2D ring (N, 2) at roughly uniform arc spacing."""
    if len(pts) < 4:
        return pts
    closed = np.vstack([pts, pts[:1]])
    d = np.hypot(np.diff(closed[:, 0]), np.diff(closed[:, 1]))
    arc = np.concatenate([[0.0], np.cumsum(d)])
    total = float(arc[-1])
    if total < step_px * 3:
        return pts
    n = max(8, int(round(total / max(step_px, 0.5))))
    t = np.linspace(0.0, total, n, endpoint=False)
    return np.column_stack([np.interp(t, arc, closed[:, 0]), np.interp(t, arc, closed[:, 1])])


def audit_alpha_quality(
    road: np.ndarray,
    mpp: float,
    osm_lines: Optional[np.ndarray] = None,
    median_mask: Optional[np.ndarray] = None,
) -> dict[str, Any]:
    """Compute quantitative quality metrics (0..100) for a binary road alpha mask."""
    road_b = np.asarray(road, dtype=bool)
    H, W = road_b.shape
    px = max(float(mpp), 1e-4)
    road_px = int(road_b.sum())
    if road_px < 16:
        return {
            "quality_score": 0.0,
            "hole_score": 100.0,
            "stub_score": 100.0,
            "width_score": 0.0,
            "edge_score": 0.0,
            "connectivity_score": 0.0,
            "slit_holes": 0,
            "stub_count": 0,
            "width_wobble": 1.0,
            "edge_roughness_deg": 45.0,
            "broken_gaps": 0,
            "road_px": road_px,
        }

    # 1. Swiss-cheese / slit hole audit (real elongated highway medians are NEVER counted as defects)
    inv = ~road_b
    hlab, hn = ndi.label(inv)
    slit_holes = 0
    if hn:
        border = set(np.unique(np.concatenate([hlab[0], hlab[-1], hlab[:, 0], hlab[:, -1]])))
        med_holes = set(np.unique(hlab[median_mask])) if (median_mask is not None and median_mask.shape == (H, W)) else set()
        sizes = np.bincount(hlab.ravel(), minlength=hn + 1)[1:]
        objs = ndi.find_objects(hlab)
        for i, (sz, sl) in enumerate(zip(sizes, objs), start=1):
            if i in border or i in med_holes or sl is None:
                continue
            area_m2 = float(sz) * px * px
            span_m = math.hypot(float(sl[0].stop - sl[0].start), float(sl[1].stop - sl[1].start)) * px
            if span_m >= 28.0:
                continue
            # Compute hole thickness on tiny padded hole bbox (1000x faster than full-4K EDT!)
            sy0, sy1 = max(0, sl[0].start - 1), min(H, sl[0].stop + 1)
            sx0, sx1 = max(0, sl[1].start - 1), min(W, sl[1].stop + 1)
            mdt = float(ndi.distance_transform_edt(hlab[sy0:sy1, sx0:sx1] == i).max())
            thick_m = 2.0 * mdt * px
            if _is_slit_defect(area_m2, thick_m, span_m):
                slit_holes += 1
    hole_score = max(0.0, 100.0 - slit_holes * 14.0)

    # 2. Skeleton-based stub, width wobble, and broken-gap audit
    dt = _fast_edt_inside(road_b)
    sk = _fast_skeletonize(road_b).astype(np.uint8)
    kern = np.ones((3, 3), np.uint8)
    kern[1, 1] = 0
    deg = ndi.convolve(sk, kern, mode="constant") * sk

    stub_count = 0
    broken_gaps = 0
    end_pts = list(zip(*np.nonzero(deg == 1)))
    margin_b = max(6, int(round(4.0 / px)))
    for (ey, ex) in end_pts:
        if ey < margin_b or ex < margin_b or ey >= H - margin_b or ex >= W - margin_b:
            continue
        path = [(ey, ex)]
        prev, cur = None, (ey, ex)
        hit_jn = False
        max_walk = int(round(30.0 / px))
        while len(path) < max_walk:
            y, x = cur
            nxt = []
            for dy, dx in N8:
                yy, xx = y + dy, x + dx
                if 0 <= yy < H and 0 <= xx < W and sk[yy, xx] and (yy, xx) != prev and (yy, xx) not in path:
                    nxt.append((yy, xx))
            if not nxt:
                break
            if len(nxt) > 1 or deg[cur] >= 3:
                hit_jn = True
                break
            prev, cur = cur, nxt[0]
            if deg[cur] >= 3:
                hit_jn = True
                break
            path.append(cur)
        branch_m = len(path) * px
        jn_w_m = 2.0 * float(dt[cur]) * px
        # Require >= 3 px protrusion beyond junction half-width so 1-2 px interior skeleton teeth aren't flagged
        if hit_jn and len(path) >= 3 and branch_m > max(2.0, float(dt[cur]) * px * 0.95) and branch_m < max(10.0, 1.8 * jn_w_m):
            stub_count += 1
        elif len(path) >= 4:
            k_ref = min(len(path) - 1, max(3, int(round(6.0 / px))))
            vx = float(path[0][1] - path[k_ref][1])
            vy = float(path[0][0] - path[k_ref][0])
            vn = math.hypot(vx, vy)
            if vn > 1e-3:
                ux, uy = vx / vn, vy / vn
                left_road = False
                for step_i in range(1, int(round(14.0 / px)) + 1):
                    qx = int(round(ex + ux * step_i))
                    qy = int(round(ey + uy * step_i))
                    if not (0 <= qx < W and 0 <= qy < H):
                        break
                    on = bool(road_b[qy, qx])
                    if not on:
                        left_road = True
                    elif left_road:
                        broken_gaps += 1
                        break

    stub_score = max(0.0, 100.0 - stub_count * 12.0)

    # 3. Width wobble audit along interior road segments
    non_jn = (sk > 0) & ~ndi.binary_dilation(deg >= 3, iterations=max(2, int(round(4.0 / px))))
    slab, sn = ndi.label(non_jn, structure=np.ones((3, 3)))
    wobbles = []
    min_seg_px = max(8, int(round(15.0 / px)))
    if sn:
        for sid, sl in enumerate(ndi.find_objects(slab), start=1):
            if sl is None:
                continue
            sub_m = slab[sl] == sid
            if int(sub_m.sum()) < min_seg_px:
                continue
            ws = 2.0 * dt[sl][sub_m] * px
            med = float(np.median(ws))
            if med < 2.0:
                continue
            q15, q85 = np.percentile(ws, [15, 85])
            # Discount 1-px discrete EDT quantization floor (sqrt(2) vs 2.0) on thin zoom-16 roads
            quant_floor = (0.85 * px) / max(med, 1.0)
            wobbles.append(max(0.0, float(q85 - q15) / max(med, 1.0) - quant_floor))
    width_wobble = float(np.median(wobbles)) if wobbles else 0.0
    width_score = max(0.0, min(100.0, 100.0 - max(0.0, width_wobble - 0.03) * 320.0))

    # 4. Boundary edge smoothness / high-frequency jaggedness audit
    padded = np.pad(road_b.astype(np.float32), 1, mode="constant", constant_values=0.0)
    contours = find_contours(padded, 0.5)
    step_px = max(2.5 if px >= 1.2 else 2.0, 2.0 / px)
    rough_vals = []
    for c in contours:
        if len(c) < 16:
            continue
        ring = _resample_ring(c - 1.0, step_px)
        if len(ring) < 14:
            continue
        k = min(3, max(2, len(ring) // 16))
        v1 = ring - np.roll(ring, k, axis=0)
        v2 = np.roll(ring, -k, axis=0) - ring
        n1 = np.maximum(np.linalg.norm(v1, axis=1), 1e-6)
        n2 = np.maximum(np.linalg.norm(v2, axis=1), 1e-6)
        cross = v1[:, 0] * v2[:, 1] - v1[:, 1] * v2[:, 0]
        dot = v1[:, 0] * v2[:, 0] + v1[:, 1] * v2[:, 1]
        signed_ang = np.degrees(np.arctan2(cross, dot))
        non_corner = np.abs(signed_ang) <= 42.0
        if int(non_corner.sum()) >= 8:
            trend = ndi.uniform_filter1d(signed_ang, size=min(9, max(5, len(ring) // 12)), mode="wrap")
            jitter = np.abs(signed_ang - trend)[non_corner]
            rough_vals.append(float(np.mean(jitter)))
    edge_roughness_deg = float(np.mean(rough_vals)) if rough_vals else 0.0
    edge_tol = 2.6 if px >= 1.2 else 1.2
    edge_score = max(0.0, min(100.0, 100.0 - max(0.0, edge_roughness_deg - edge_tol) * 14.0))

    # 5. Connectivity & OSM coverage score
    conn_score = max(0.0, 100.0 - broken_gaps * 18.0)
    osm_cov = None
    if osm_lines is not None and np.any(osm_lines):
        ol = np.asarray(osm_lines, bool)
        if ol.shape == road_b.shape:
            osm_cov = float((ol & road_b).sum()) / max(1, int(ol.sum()))
            conn_score = 0.5 * conn_score + 0.5 * (100.0 * osm_cov)

    quality = (
        0.20 * hole_score
        + 0.20 * stub_score
        + 0.25 * width_score
        + 0.25 * edge_score
        + 0.10 * conn_score
    )
    out = {
        "quality_score": round(quality, 1),
        "hole_score": round(hole_score, 1),
        "stub_score": round(stub_score, 1),
        "width_score": round(width_score, 1),
        "edge_score": round(edge_score, 1),
        "connectivity_score": round(conn_score, 1),
        "slit_holes": int(slit_holes),
        "stub_count": int(stub_count),
        "width_wobble": round(width_wobble, 4),
        "edge_roughness_deg": round(edge_roughness_deg, 2),
        "broken_gaps": int(broken_gaps),
        "road_px": road_px,
    }
    if osm_cov is not None:
        out["osm_coverage"] = round(osm_cov, 3)
    return out


# ------------------------------------------------------------------ Stage 1: Slit & Hole Filling

def _fill_slits_and_holes(
    road: np.ndarray,
    mpp: float,
    water_mask: Optional[np.ndarray] = None,
    median_mask: Optional[np.ndarray] = None,
) -> tuple[np.ndarray, int]:
    """Fill compact map-label cutouts and short swiss-cheese glitches while preserving real highway medians & islands."""
    H, W = road.shape
    px = max(float(mpp), 1e-4)
    out = road.copy()
    inv = ~out
    lab, n = ndi.label(inv)
    filled = 0
    if n:
        border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])))
        med_holes = set(np.unique(lab[median_mask])) if (median_mask is not None and median_mask.shape == out.shape) else set()
        sizes = np.bincount(lab.ravel(), minlength=n + 1)[1:]
        objs = ndi.find_objects(lab)
        fill = np.zeros(n + 1, dtype=bool)
        for i, (sz, sl) in enumerate(zip(sizes, objs), start=1):
            if i in border or i in med_holes or sl is None:
                continue
            area_m2 = float(sz) * px * px
            span_m = math.hypot(float(sl[0].stop - sl[0].start), float(sl[1].stop - sl[1].start)) * px
            if span_m >= 28.0:
                continue
            sy0, sy1 = max(0, sl[0].start - 1), min(H, sl[0].stop + 1)
            sx0, sx1 = max(0, sl[1].start - 1), min(W, sl[1].stop + 1)
            mdt = float(ndi.distance_transform_edt(lab[sy0:sy1, sx0:sx1] == i).max())
            thick_m = 2.0 * mdt * px
            if _is_slit_defect(area_m2, thick_m, span_m):
                fill[i] = True
                filled += 1
        if fill.any():
            out |= fill[lab]

    # Micro-gap closing ONLY on high-resolution maps (<= 1.2 m/px) where 1 px <= 1.2 m
    r = int(round(0.9 / px))
    if r >= 1:
        r = min(3, r)
        yy, xx = np.ogrid[-r:r + 1, -r:r + 1]
        disk = (xx * xx + yy * yy) <= (r * r)
        out = ndi.binary_closing(out, structure=disk)
    if median_mask is not None and median_mask.shape == out.shape:
        out &= ~median_mask
    if water_mask is not None and water_mask.shape == out.shape:
        out &= ~water_mask
    return out, filled


# ------------------------------------------------------------------ Stage 2: Bridge Broken Road Connections

def _bridge_broken_gaps(
    road: np.ndarray,
    mpp: float,
    water_mask: Optional[np.ndarray] = None,
    osm_lines: Optional[np.ndarray] = None,
    max_gap_m: float = 14.0,
) -> tuple[np.ndarray, int]:
    """Reconnect roads broken by map labels, shadows, or low-zoom dropouts."""
    H, W = road.shape
    px = max(float(mpp), 1e-4)
    out = road.copy()
    dt = _fast_edt_inside(out)
    sk = _fast_skeletonize(out).astype(np.uint8)
    kern = np.ones((3, 3), np.uint8)
    kern[1, 1] = 0
    deg = ndi.convolve(sk, kern, mode="constant") * sk

    im_draw = Image.fromarray((out.astype(np.uint8) * 255), mode="L")
    dr = ImageDraw.Draw(im_draw)
    bridged = 0
    margin_b = max(6, int(round(4.0 / px)))
    max_gap_px = int(round(float(max_gap_m) / px))

    for (ey, ex) in list(zip(*np.nonzero(deg == 1))):
        if ey < margin_b or ex < margin_b or ey >= H - margin_b or ex >= W - margin_b:
            continue
        path = [(ey, ex)]
        prev, cur = None, (ey, ex)
        target_steps = max(4, int(round(8.0 / px)))
        while len(path) < target_steps:
            y, x = cur
            nxt = [
                (y + dy, x + dx) for dy, dx in N8
                if 0 <= y + dy < H and 0 <= x + dx < W and sk[y + dy, x + dx]
                and (y + dy, x + dx) != prev and (y + dy, x + dx) not in path
            ]
            if len(nxt) != 1 or deg[cur] >= 3:
                break
            prev, cur = cur, nxt[0]
            path.append(cur)
        if len(path) < 4:
            continue
        vx = float(path[0][1] - path[-1][1])
        vy = float(path[0][0] - path[-1][0])
        vn = math.hypot(vx, vy)
        if vn < 1e-3:
            continue
        ux, uy = vx / vn, vy / vn
        hw_px = float(np.median([dt[p] for p in path]))
        if hw_px < 1.5:
            continue

        left_road = False
        gap_px = 0
        hit_pt = None
        hit_water = False
        for s in range(1, max_gap_px + int(round(hw_px * 2)) + 1):
            qx = int(round(ex + ux * s))
            qy = int(round(ey + uy * s))
            if not (0 <= qx < W and 0 <= qy < H):
                break
            if water_mask is not None and water_mask.shape == (H, W) and water_mask[qy, qx]:
                hit_water = True
                break
            on = bool(out[qy, qx])
            if not on:
                left_road = True
                gap_px += 1
                if gap_px > max_gap_px:
                    break
            elif left_road:
                hit_pt = (qx, qy)
                break
        if hit_water or hit_pt is None or gap_px < 1:
            continue
        w_line = max(3, int(round(2.0 * hw_px)))
        r_cap = max(1, w_line // 2)
        p0 = (float(ex), float(ey))
        p1 = (float(hit_pt[0] + ux * hw_px * 0.5), float(hit_pt[1] + uy * hw_px * 0.5))
        dr.line([p0, p1], fill=255, width=w_line)
        dr.ellipse((p0[0] - r_cap, p0[1] - r_cap, p0[0] + r_cap, p0[1] + r_cap), fill=255)
        dr.ellipse((p1[0] - r_cap, p1[1] - r_cap, p1[0] + r_cap, p1[1] + r_cap), fill=255)
        bridged += 1

    out = np.array(im_draw) > 127
    if water_mask is not None and water_mask.shape == out.shape:
        out &= ~water_mask
    return out, bridged


# ------------------------------------------------------------------ Stage 3: Prune Knobby Side-Stubs

def _prune_side_stubs(road: np.ndarray, mpp: float) -> tuple[np.ndarray, int]:
    """Slice off short dead-end side-street warts and knobby protrusions flush with the main road kerb."""
    H, W = road.shape
    px = max(float(mpp), 1e-4)
    out = road.copy()
    dt = _fast_edt_inside(out)
    sk = _fast_skeletonize(out).astype(np.uint8)
    kern = np.ones((3, 3), np.uint8)
    kern[1, 1] = 0
    deg = ndi.convolve(sk, kern, mode="constant") * sk

    margin_b = max(6, int(round(4.0 / px)))
    stub_mask = np.zeros((H, W), dtype=bool)
    pruned = 0

    for (ey, ex) in list(zip(*np.nonzero(deg == 1))):
        if ey < margin_b or ex < margin_b or ey >= H - margin_b or ex >= W - margin_b:
            continue
        path = [(ey, ex)]
        prev, cur = None, (ey, ex)
        hit_jn = False
        max_walk = int(round(36.0 / px))
        while len(path) < max_walk:
            y, x = cur
            nxt = [
                (y + dy, x + dx) for dy, dx in N8
                if 0 <= y + dy < H and 0 <= x + dx < W and sk[y + dy, x + dx]
                and (y + dy, x + dx) != prev and (y + dy, x + dx) not in path
            ]
            if not nxt:
                break
            if len(nxt) > 1 or deg[cur] >= 3:
                hit_jn = True
                break
            prev, cur = cur, nxt[0]
            if deg[cur] >= 3:
                hit_jn = True
                break
            path.append(cur)
        branch_m = len(path) * px
        jn_w_m = 2.0 * float(dt[cur]) * px
        if hit_jn and len(path) >= 3 and branch_m > max(2.0, float(dt[cur]) * px * 0.95) and branch_m < max(11.0, 1.85 * jn_w_m):
            for py, px_i in path:
                stub_mask[py, px_i] = True
            pruned += 1

    if pruned == 0:
        return out, 0

    kept_sk = (sk > 0) & ~stub_mask
    if not kept_sk.any():
        return out, 0

    # Run stub-pruning EDT locally around each stub cluster (100x faster than full-4K EDT!)
    slab, snc = ndi.label(ndi.binary_dilation(stub_mask, iterations=4))
    sobjs = ndi.find_objects(slab)
    pad_s = max(16, int(round(30.0 / px)))
    for sl in sobjs:
        if sl is None:
            continue
        sy0, sy1 = max(0, sl[0].start - pad_s), min(H, sl[0].stop + pad_s)
        sx0, sx1 = max(0, sl[1].start - pad_s), min(W, sl[1].stop + pad_s)
        sub_k = kept_sk[sy0:sy1, sx0:sx1]
        sub_s = stub_mask[sy0:sy1, sx0:sx1]
        if not sub_k.any() or not sub_s.any():
            continue
        dk, ik = ndi.distance_transform_edt(~sub_k, return_distances=True, return_indices=True)
        ds = ndi.distance_transform_edt(~sub_s)
        sub_dt = dt[sy0:sy1, sx0:sx1]
        khw = sub_dt[ik[0], ik[1]]
        sub_out = out[sy0:sy1, sx0:sx1]
        kill = sub_out & (ds + 0.5 < dk) & (dk > khw * 1.02 + 0.5)
        out[sy0:sy1, sx0:sx1] = sub_out & ~kill

    lab, nc = ndi.label(out)
    if nc:
        touch = np.unique(lab[kept_sk & out])
        touch = touch[touch > 0]
        if touch.size:
            out = np.isin(lab, touch)
    return out, pruned


# ------------------------------------------------------------------ Stage 4: Architectural Ribbon Reconstruction

def _trace_ordered_path(ys: np.ndarray, xs: np.ndarray) -> np.ndarray:
    """Order connected skeleton segment pixels from one endpoint to the other as (N, 2) (x, y)."""
    n = len(ys)
    if n <= 2:
        return np.column_stack([xs, ys]).astype(np.float64)
    pts_set = set(zip(ys.tolist(), xs.tolist()))
    nbr = {}
    for y, x in pts_set:
        nb = []
        for dy, dx in N8:
            p = (y + dy, x + dx)
            if p in pts_set:
                nb.append(p)
        nbr[(y, x)] = nb
    ends = [p for p, nb in nbr.items() if len(nb) == 1]
    start = ends[0] if ends else (int(ys[0]), int(xs[0]))
    ordered = [start]
    seen = {start}
    cur = start
    while True:
        cands = [p for p in nbr[cur] if p not in seen]
        if not cands:
            break
        # Prefer 4-connected over diagonal for cleaner ordering
        nxt = min(cands, key=lambda p: abs(p[0] - cur[0]) + abs(p[1] - cur[1]))
        ordered.append(nxt)
        seen.add(nxt)
        cur = nxt
    arr = np.array(ordered, dtype=np.float64)
    return arr[:, ::-1]  # (x, y)


def _resample_open(P: np.ndarray, step_px: float) -> np.ndarray:
    if len(P) < 2:
        return P.copy()
    d = np.hypot(np.diff(P[:, 0]), np.diff(P[:, 1]))
    arc = np.concatenate([[0.0], np.cumsum(d)])
    total = float(arc[-1])
    if total < step_px:
        return P.copy()
    n = max(3, int(round(total / max(step_px, 0.5))) + 1)
    t = np.linspace(0.0, total, n)
    return np.column_stack([np.interp(t, arc, P[:, 0]), np.interp(t, arc, P[:, 1])])


def _reconstruct_smooth_ribbons(
    road: np.ndarray,
    mpp: float,
    straightness: float = 0.85,
    median_mask: Optional[np.ndarray] = None,
    carriageway_mask: Optional[np.ndarray] = None,
) -> tuple[np.ndarray, int]:
    """
    Reconstruct every non-junction road stretch as a mathematically crisp, constant-width
    architectural ribbon (straight PCA lines on straight roads, zero-shrink splines on
    curves, zero caterpillar waves, zero pinched label-bites) while preserving smooth
    rounded intersection patches and dual-carriageway median dividers.
    """
    from app import junctions as J

    H, W = road.shape
    px = max(float(mpp), 1e-4)
    has_med = median_mask is not None and median_mask.shape == (H, W) and bool(np.any(median_mask))
    has_car = carriageway_mask is not None and carriageway_mask.shape == (H, W) and bool(np.any(carriageway_mask))
    road_in = (road & ~median_mask) if has_med else road
    dt_med = None
    if has_med:
        if H * W <= 1_500_000:
            dt_med = ndi.distance_transform_edt(~median_mask)
        else:
            dt_med = np.full((H, W), 32.0, dtype=np.float32)
            tile, pad = 256, 24
            for ty in range(0, H, tile):
                ty0, ty1 = max(0, ty - pad), min(H, ty + tile + pad)
                tye = min(H, ty + tile)
                for tx in range(0, W, tile):
                    tx0, tx1 = max(0, tx - pad), min(W, tx + tile + pad)
                    sub_m = median_mask[ty0:ty1, tx0:tx1]
                    if sub_m.any():
                        d_sub = ndi.distance_transform_edt(~sub_m).astype(np.float32)
                        txe = min(W, tx + tile)
                        dt_med[ty:tye, tx:txe] = d_sub[ty - ty0:tye - ty0, tx - tx0:txe - tx0]

    gray = (road_in.astype(np.uint8) * 255)
    det = J.detect(gray)
    dt = det["dt"]
    seg_lab = det["segments"]
    seg_px = det["segment_pixels"]
    junctions = det["junctions"]

    out_im = Image.new("L", (W, H), 0)
    dr = ImageDraw.Draw(out_im)
    rebuilt = 0

    step_px = max(1.5, 2.0 / px)
    seg_count = int(seg_lab.max()) if seg_lab.size else 0

    # Keep track of which road pixels belong to rebuilt segments
    rebuilt_mask_im = Image.new("L", (W, H), 0)
    rm_dr = ImageDraw.Draw(rebuilt_mask_im)

    for sid in range(1, seg_count + 1):
        coords = seg_px[sid]
        if len(coords) < 5:
            continue
        raw_xy = _trace_ordered_path(coords[:, 0], coords[:, 1])
        if len(raw_xy) < 4:
            continue
        pts = _resample_open(raw_xy, step_px)
        if len(pts) < 4:
            continue
        # Measure width along segment from distance transform; never thin narrow zoom-16 strokes (< 3 px half-width)
        xi = np.clip(np.round(pts[:, 0]).astype(int), 0, W - 1)
        yi = np.clip(np.round(pts[:, 1]).astype(int), 0, H - 1)
        dt_s = dt[yi, xi]
        hw_raw = np.where(dt_s < 3.0, np.maximum(1.5, dt_s), np.maximum(1.5, dt_s - 0.25))
        n = len(pts)
        inner = hw_raw[int(n * 0.12):max(int(n * 0.12) + 1, int(n * 0.88))]
        # Use 60th percentile so pinched label-bites recover full true carriageway width
        hw_ref = float(np.percentile(inner, 60)) if len(inner) else float(np.median(hw_raw))
        # Reject severe local pinches (< 0.72 * hw_ref) before width stabilization
        hw_clean = np.where(hw_raw < 0.72 * hw_ref, hw_ref, hw_raw)
        hw_stab, _ = RB.stabilize_road_width(hw_clean, px, straightness=straightness)
        # Re-lock tightly toward hw_ref when road is mostly constant width (caterpillar removal!)
        q25, q75 = np.percentile(inner, [25, 75]) if len(inner) >= 4 else (hw_ref, hw_ref)
        if (q75 - q25) / max(hw_ref, 1.0) < 0.30:
            hw_stab = 0.85 * hw_ref + 0.15 * hw_stab

        # Never let a ribbon expand across a dual-carriageway median divider into the opposite carriageway
        if dt_med is not None:
            med_lim = np.maximum(1.5, dt_med[yi, xi] - 0.35)
            hw_stab = np.minimum(hw_stab, med_lim)

        # Architectural centerline straightening (snaps noisy straight roads to exact lines!)
        pts_clean, _ = RB.straighten_centerline_architectural(
            pts, hw_ref, px, straightness=straightness, is_ramp=False,
        )
        # Extend endpoints cleanly: into junctions for seamless merging, or out to the exact original
        # road tip for loose ends (prevents skeleton-induced endcap shrinkage across iterations).
        if len(pts_clean) >= 3:
            for end_idx, dir_vec in ((0, pts_clean[0] - pts_clean[1]), (-1, pts_clean[-1] - pts_clean[-2])):
                dn = float(np.hypot(dir_vec[0], dir_vec[1]))
                if dn < 1e-4:
                    continue
                ux, uy = dir_vec[0] / dn, dir_vec[1] / dn
                ex_p, ey_p = pts_clean[end_idx]
                hr_end = float(hw_stab[end_idx])
                near_jn = any(math.hypot(ex_p - j["cx"], ey_p - j["cy"]) <= j["r"] + hw_ref + 4.0 for j in junctions)
                near_edge = (ex_p < hw_ref + 3 or ey_p < hw_ref + 3 or ex_p > W - 1 - hw_ref - 3 or ey_p > H - 1 - hw_ref - 3)
                ext = 0.0
                if near_jn or near_edge:
                    ext = min(hw_ref * 1.15, 8.0 / px)
                else:
                    # Ray-cast to original road tip so round cap touches the exact original endpoint
                    reach = 0.0
                    max_r = int(round(hr_end * 2.5 + 8.0))
                    for step_s in range(1, max_r):
                        qx = int(round(ex_p + ux * step_s))
                        qy = int(round(ey_p + uy * step_s))
                        if 0 <= qx < W and 0 <= qy < H and road_in[qy, qx]:
                            reach = float(step_s)
                        else:
                            break
                    if reach > hr_end + 0.5:
                        ext = reach - hr_end
                if ext > 0.5:
                    new_pt = np.array([ex_p + ux * ext, ey_p + uy * ext])
                    if end_idx == 0:
                        pts_clean = np.vstack([new_pt[None, :], pts_clean])
                        hw_stab = np.concatenate([[hw_stab[0]], hw_stab])
                    else:
                        pts_clean = np.vstack([pts_clean, new_pt[None, :]])
                        hw_stab = np.concatenate([hw_stab, [hw_stab[-1]]])

        # Compute smooth normals and emit clean ribbon polygon
        tg = np.gradient(pts_clean, axis=0)
        tg /= np.maximum(np.linalg.norm(tg, axis=1, keepdims=True), 1e-9)
        nrm = np.column_stack([-tg[:, 1], tg[:, 0]])
        left = pts_clean + nrm * hw_stab[:, None]
        right = pts_clean - nrm * hw_stab[:, None]
        poly = [(float(p[0]), float(p[1])) for p in np.vstack([left, right[::-1]])]
        if len(poly) >= 4:
            dr.polygon(poly, fill=255)
            # Round endcaps cleanly so bends and junction entries stay smooth
            for (ex_p, ey_p), hr in ((pts_clean[0], hw_stab[0]), (pts_clean[-1], hw_stab[-1])):
                dr.ellipse((ex_p - hr, ey_p - hr, ex_p + hr, ey_p + hr), fill=255)
            # Mark replacement corridor (narrower when adjacent to a median so opposite carriageway isn't erased)
            cor_mult = 2.4 if has_med else 4.6
            cor_w = max(5, int(round(hw_ref * cor_mult)))
            cor_r = cor_w // 2
            rm_dr.line([(float(p[0]), float(p[1])) for p in pts_clean], fill=255, width=cor_w)
            for (ex_p, ey_p) in (pts_clean[0], pts_clean[-1]):
                rm_dr.ellipse((ex_p - cor_r, ey_p - cor_r, ex_p + cor_r, ey_p + cor_r), fill=255)
            rebuilt += 1

    # Preserve smoothed junction cores (where multiple ribbons meet) with filleted corners
    for j in junctions:
        cx, cy, r = float(j["cx"]), float(j["cy"]), float(j["r"])
        hw = float(j["hw"])
        pad = int(math.ceil(r + hw + 4))
        x0, x1 = max(0, int(math.floor(cx - pad))), min(W, int(math.ceil(cx + pad)))
        y0, y1 = max(0, int(math.floor(cy - pad))), min(H, int(math.ceil(cy + pad)))
        if x1 <= x0 or y1 <= y0:
            continue
        yy, xx = np.ogrid[y0:y1, x0:x1]
        in_jn = ((xx - cx) ** 2 + (yy - cy) ** 2) <= ((r + 1.5) ** 2)
        sub = road_in[y0:y1, x0:x1] & in_jn
        if sub.any():
            sr = int(round(0.8 / px))
            if sr >= 1:
                sr = min(3, sr)
                sy, sx = np.ogrid[-sr:sr + 1, -sr:sr + 1]
                sdisk = (sx * sx + sy * sy) <= (sr * sr)
                sub_sm = ndi.binary_closing(ndi.binary_opening(sub, structure=sdisk), structure=sdisk)
                sub_sm |= (sub & (((xx - cx) ** 2 + (yy - cy) ** 2) <= (hw * hw)))
            else:
                sub_sm = sub
            if has_med:
                sub_sm = sub_sm & ~median_mask[y0:y1, x0:x1]
            out_arr_sub = np.array(out_im.crop((x0, y0, x1, y1)))
            out_arr_sub[sub_sm] = 255
            out_im.paste(Image.fromarray(out_arr_sub, mode="L"), (x0, y0))

    ribbons = np.array(out_im) > 127
    replaced_zone = np.array(rebuilt_mask_im) > 127

    # Keep genuine un-rebuilt streets (e.g. roundabouts/alleys/thin zoom-16 segments) outside replaced_zone
    unrebuilt = road_in & ~replaced_zone
    if unrebuilt.any():
        ulab, un = ndi.label(unrebuilt)
        if un:
            min_un_px = max(4, int(round(10.0 / (px * px)))) if px >= 1.2 else max(12, int(round(24.0 / (px * px))))
            usz = np.bincount(ulab.ravel(), minlength=un + 1)
            ukeep = usz >= min_un_px
            ukeep[0] = False
            unrebuilt = ukeep[ulab]
    combined = ribbons | unrebuilt
    if has_car:
        combined |= carriageway_mask
    if has_med:
        combined &= ~median_mask
    return combined, rebuilt


# ------------------------------------------------------------------ Stage 5: Architectural Contour Polish (Full-Res)

def _polish_contours_fullres(
    road_work: np.ndarray,
    target_shape: tuple[int, int],
    mpp_work: float,
    median_mask: Optional[np.ndarray] = None,
) -> np.ndarray:
    """
    Trace contours on the working mask, preserve real corners (> 52 deg), snap straight
    stretches to exact mathematical line segments, width-adaptively smooth curves (so thin
    zoom-16 strokes NEVER self-intersect and XOR-cancel into dotted fragments!), and scan-fill
    at FULL native target_shape.
    """
    wH, wW = road_work.shape
    tH, tW = target_shape
    sx = float(tW) / max(1, wW)
    sy = float(tH) / max(1, wH)
    px = max(float(mpp_work), 1e-4)

    dt_w = _fast_edt_inside(road_work)
    dt_max3 = ndi.maximum_filter(dt_w, size=3)

    padded = np.pad(road_work.astype(np.float32), 1, mode="constant", constant_values=0.0)
    contours = find_contours(padded, 0.5)
    if not contours:
        return np.zeros((tH, tW), dtype=bool)

    step_px = max(1.0, 1.5 / px)
    tol_px = max(0.6, 0.85 / px)

    from app import coords as CO

    rings = []
    for c in contours:
        if len(c) < 6:
            continue
        pts = c - 1.0  # (row, col)
        # Measure local road half-width bounded by this contour so thin 2-5 px strokes never self-cancel!
        ri = np.clip(np.round(pts[:, 0]).astype(int), 0, wH - 1)
        ci = np.clip(np.round(pts[:, 1]).astype(int), 0, wW - 1)
        local_hw = float(np.median(dt_max3[ri, ci]))

        if local_hw < 2.2:
            # Thin zoom-16 carriageway (3-4 px wide): keep exact subpixel contour without Gaussian
            # shift that would cause opposite sides to cross and XOR-cancel in scanfill!
            gx = np.clip(pts[:, 1] * sx, 0.0, float(tW - 1))
            gy = np.clip(pts[:, 0] * sy, 0.0, float(tH - 1))
            rings.append(np.column_stack([gx, gy]))
            continue

        ring = _resample_ring(pts, step_px)
        n = len(ring)
        if n < 6:
            gx = np.clip(pts[:, 1] * sx, 0.0, float(tW - 1))
            gy = np.clip(pts[:, 0] * sy, 0.0, float(tH - 1))
            rings.append(np.column_stack([gx, gy]))
            continue

        # Detect genuine intersection corners (>= 52 deg over ~6 m chord)
        k = max(2, min(4, n // 8))
        v1 = ring - np.roll(ring, k, axis=0)
        v2 = np.roll(ring, -k, axis=0) - ring
        n1 = np.maximum(np.linalg.norm(v1, axis=1), 1e-6)
        n2 = np.maximum(np.linalg.norm(v2, axis=1), 1e-6)
        ang = np.degrees(np.arccos(np.clip(np.sum(v1 * v2, axis=1) / (n1 * n2), -1.0, 1.0)))
        sharp = ang >= 52.0
        corners = []
        if sharp.any() and not sharp.all():
            start = int(np.flatnonzero(~sharp)[0])
            run = []
            for i in (np.arange(n) + start) % n:
                if sharp[i]:
                    run.append(int(i))
                elif run:
                    corners.append(max(run, key=lambda idx_: ang[idx_]))
                    run = []
            if run:
                corners.append(max(run, key=lambda idx_: ang[idx_]))
        corners = sorted(set(corners))

        # Width-adaptive smoothing: full spline polish on wide roads (>= 8 px), gentle on medium (4.5-8 px)
        out_ring = ring.copy()
        if local_hw >= 4.0:
            sig_c = max(2.5, 6.0 / max(step_px * px, 0.5))
            tol_c = tol_px
        else:
            sig_c = max(0.75, min(1.5, (local_hw - 1.5) * 0.6))
            tol_c = min(tol_px, max(0.35, local_hw * 0.25))

        if len(corners) >= 2:
            for a, b in zip(corners, corners[1:] + [corners[0] + n]):
                ids = np.arange(a, b + 1) % n
                if len(ids) < 3:
                    continue
                seg = ring[ids]
                p0, p1 = seg[0], seg[-1]
                ch = p1 - p0
                cl = float(np.hypot(ch[0], ch[1]))
                if cl > 1e-3:
                    u = ch / cl
                    perp = np.abs((seg[:, 0] - p0[0]) * (-u[1]) + (seg[:, 1] - p0[1]) * u[0])
                    if float(perp.max()) <= tol_c:
                        t = np.clip(((seg[:, 0] - p0[0]) * u[0] + (seg[:, 1] - p0[1]) * u[1]) / cl, 0.0, 1.0)
                        out_ring[ids] = p0[None, :] + t[:, None] * ch[None, :]
                        continue
                out_ring[ids] = RB._smooth_curve_zero_shrink(seg, sigma_samples=sig_c)
        else:
            s1_r = ndi.gaussian_filter1d(ring[:, 0], sig_c, mode="wrap")
            s1_c = ndi.gaussian_filter1d(ring[:, 1], sig_c, mode="wrap")
            out_ring[:, 0] = s1_r + 0.85 * ndi.gaussian_filter1d(ring[:, 0] - s1_r, sig_c, mode="wrap")
            out_ring[:, 1] = s1_c + 0.85 * ndi.gaussian_filter1d(ring[:, 1] - s1_c, sig_c, mode="wrap")

        gx = np.clip(out_ring[:, 1] * sx, 0.0, float(tW - 1))
        gy = np.clip(out_ring[:, 0] * sy, 0.0, float(tH - 1))
        rings.append(np.column_stack([gx, gy]))

    if not rings:
        return np.zeros((tH, tW), dtype=bool)
    filled = CO.scanfill(rings, (tH, tW))

    # Continuity safeguard on native-scale polish: if XOR scanfill ever pinched a thin stroke, restore it
    if (tH, tW) == (wH, wW):
        thin_core = road_work & (dt_w <= 2.2)
        if thin_core.any():
            lost = thin_core & ~filled
            if int(lost.sum()) > max(8, int(0.03 * thin_core.sum())):
                filled |= lost
    if median_mask is not None and median_mask.shape == (tH, tW):
        filled &= ~median_mask
    return filled


def _continuity_metrics(mask: np.ndarray, ref_skel: np.ndarray, ref_px: int, ref_comps: int) -> dict[str, Any]:
    """Check pixel retention, centerline skeleton retention, and fragmentation against baseline."""
    px_cnt = int(mask.sum())
    px_ratio = float(px_cnt) / max(1, ref_px)
    sk_total = max(1, int(ref_skel.sum()))
    sk_keep = float((ref_skel & mask).sum()) / sk_total
    lab, nc = ndi.label(mask)
    if nc:
        sz = np.bincount(lab.ravel(), minlength=nc + 1)[1:]
        big_comps = int((sz >= 15).sum())
    else:
        big_comps = 0
    ok = (
        px_ratio >= 0.78
        and sk_keep >= 0.90
        and big_comps <= max(ref_comps + 4, int(math.ceil(ref_comps * 1.45)))
    )
    return {
        "ok": bool(ok),
        "px_ratio": round(px_ratio, 3),
        "sk_keep": round(sk_keep, 3),
        "comps": int(big_comps),
        "ref_comps": int(ref_comps),
    }


# ------------------------------------------------------------------ Main Iterative AI Enhancement Loop

def enhance_road_alpha(
    gray: np.ndarray,
    mpp: float,
    street_rgb: Optional[np.ndarray] = None,
    osm_lines: Optional[np.ndarray] = None,
    water_mask: Optional[np.ndarray] = None,
    max_iters: int = 3,
    target_score: float = 93.0,
    straightness: float = 0.85,
    capture_cb: Optional[Callable[[int, np.ndarray, dict], None]] = None,
    osm_polylines_px: Optional[list[dict | np.ndarray]] = None,
    median_mask: Optional[np.ndarray] = None,
    carriageway_mask: Optional[np.ndarray] = None,
) -> tuple[np.ndarray, dict[str, Any]]:
    """
    AI Iterative Road Alpha Enhancement Loop.

    Takes a raw road alpha mask (H, W) uint8/bool and iteratively:
      1. Detects & aligns dual-carriageway parallel streets from OSM ways so 2 streets
         on the map stay 2 solid, continuous, parallel streets in the alpha.
      2. Preserves native resolution on thin zoom-16 roads (never downsampling 3-5 px
         streets into 1 px threads!) inside a tight active bounding box.
      3. Fills compact map-label holes & short glitches (never long highway medians).
      4. Bridges broken road connections (never bridging across water or medians).
      5. Slices off knobby side-street stub warts without breaking selected carriageways.
      6. Reconstructs crisp constant-width road ribbons & filleted junctions.
      7. Polishes full-resolution width-adaptive architectural contours with a hard
         continuity & coverage gate so roads can NEVER break into dotted fragments.

    Returns (enhanced_bool_mask_fullres, report_dict).
    """
    arr = np.asarray(gray)
    road_orig = arr > 127 if arr.dtype != bool else arr.copy()
    H, W = road_orig.shape
    px_orig = max(float(mpp), 1e-4)

    if int(road_orig.sum()) < 32:
        return road_orig, {
            "enhanced": False,
            "reason": "empty_mask",
            "iterations": [],
            "before": audit_alpha_quality(road_orig, px_orig),
            "after": audit_alpha_quality(road_orig, px_orig),
        }

    # Build or adopt full-resolution aligned dual-carriageway guides (median + solid carriageway reinforcement)
    med_full: Optional[np.ndarray] = None
    car_full: Optional[np.ndarray] = None
    rep_full: Optional[np.ndarray] = None
    if median_mask is not None and median_mask.shape == (H, W):
        med_full = np.asarray(median_mask, dtype=bool)
        if carriageway_mask is not None and carriageway_mask.shape == (H, W):
            car_full = np.asarray(carriageway_mask, dtype=bool)
    elif osm_polylines_px:
        try:
            guides = build_dual_carriageway_guides(osm_polylines_px, (H, W), px_orig, road_mask=road_orig)
            if guides["median_mask"].any():
                med_full = guides["median_mask"]
            if guides["carriageway_mask"].any():
                car_full = guides["carriageway_mask"]
            if guides.get("replace_mask") is not None and guides["replace_mask"].any():
                rep_full = guides["replace_mask"]
        except Exception:
            med_full = None
            car_full = None
            rep_full = None

    road_sep = road_orig.copy()
    if rep_full is not None and car_full is not None:
        road_sep = (road_sep & ~rep_full) | car_full
    elif car_full is not None:
        road_sep |= car_full
    if med_full is not None:
        road_sep &= ~med_full
    if water_mask is not None and water_mask.shape == (H, W):
        road_sep &= ~water_mask

    # Crop tightly around active road pixels (padded by 32 px) so 4K sparse maps stay fast at native resolution
    ys_nz, xs_nz = np.nonzero(road_sep)
    if ys_nz.size < 32:
        return road_orig, {
            "enhanced": False,
            "reason": "empty_mask",
            "iterations": [],
            "before": audit_alpha_quality(road_orig, px_orig),
            "after": audit_alpha_quality(road_orig, px_orig),
        }
    pad = 32
    cy0, cy1 = max(0, int(ys_nz.min()) - pad), min(H, int(ys_nz.max()) + pad + 1)
    cx0, cx1 = max(0, int(xs_nz.min()) - pad), min(W, int(xs_nz.max()) + pad + 1)
    cH, cW = cy1 - cy0, cx1 - cx0

    road_crop = road_sep[cy0:cy1, cx0:cx1]
    med_crop = med_full[cy0:cy1, cx0:cx1] if med_full is not None else None
    car_crop = car_full[cy0:cy1, cx0:cx1] if car_full is not None else None
    wm_crop = water_mask[cy0:cy1, cx0:cx1] if (water_mask is not None and water_mask.shape == (H, W)) else None
    osm_crop = osm_lines[cy0:cy1, cx0:cx1] if (osm_lines is not None and osm_lines.shape == (H, W)) else None

    # Measure native road pixel width: NEVER downsample thin zoom-16 roads (< 8.5 px wide) into 1-2 px threads!
    dt_crop_init = _fast_edt_inside(road_crop)
    p50_w_px = 2.0 * float(np.median(dt_crop_init[road_crop]))
    thin_native = (px_orig >= 1.2) or (p50_w_px < 8.5)

    if thin_native:
        work_scale = 1.0
        wW, wH = cW, cH
        px_work = px_orig
    else:
        work_scale = min(1.0, 2000.0 / max(cH, cW))
        wW = max(64, int(round(cW * work_scale)))
        wH = max(64, int(round(cH * work_scale)))
        px_work = px_orig / max(work_scale, 1e-6)

    if work_scale < 0.999:
        cur = np.array(
            Image.fromarray((road_crop.astype(np.uint8) * 255), mode="L").resize((wW, wH), Image.Resampling.BILINEAR)
        ) > 127
        wm_work = (
            np.array(Image.fromarray((wm_crop.astype(np.uint8) * 255), mode="L").resize((wW, wH), Image.Resampling.NEAREST)) > 127
            if wm_crop is not None
            else None
        )
        osm_work = (
            np.array(Image.fromarray((osm_crop.astype(np.uint8) * 255), mode="L").resize((wW, wH), Image.Resampling.NEAREST)) > 127
            if osm_crop is not None
            else None
        )
        med_work = (
            np.array(Image.fromarray((med_crop.astype(np.uint8) * 255), mode="L").resize((wW, wH), Image.Resampling.NEAREST)) > 127
            if med_crop is not None
            else None
        )
        car_work = (
            np.array(Image.fromarray((car_crop.astype(np.uint8) * 255), mode="L").resize((wW, wH), Image.Resampling.BILINEAR)) > 127
            if car_crop is not None
            else None
        )
        if car_work is not None:
            cur |= car_work
        if med_work is not None:
            cur &= ~med_work
    else:
        cur = road_crop.copy()
        wm_work = wm_crop.copy() if wm_crop is not None else None
        osm_work = osm_crop.copy() if osm_crop is not None else None
        med_work = med_crop.copy() if med_crop is not None else None
        car_work = car_crop.copy() if car_crop is not None else None

    if wm_work is None and street_rgb is not None and street_rgb.ndim == 3:
        try:
            rgb_c = street_rgb[cy0:cy1, cx0:cx1]
            if rgb_c.shape[:2] != (wH, wW):
                rgb_c = np.array(Image.fromarray(rgb_c).resize((wW, wH), Image.Resampling.BILINEAR))
            wm_det = RB.detect_water_mask(rgb_c, mpp=px_work)
            if wm_det.any():
                wm_work = wm_det
        except Exception:
            pass

    block_work = wm_work
    if med_work is not None:
        block_work = med_work if block_work is None else (block_work | med_work)

    # Compute baseline continuity invariants so NO pass can ever break roads into dotted fragments
    ref_skel = _fast_skeletonize(cur)
    ref_px = int(cur.sum())
    ref_lab, ref_nc = ndi.label(cur)
    ref_comps = int((np.bincount(ref_lab.ravel(), minlength=ref_nc + 1)[1:] >= 15).sum()) if ref_nc else 0

    before_audit = audit_alpha_quality(cur, px_work, osm_lines=osm_work, median_mask=med_work)
    if capture_cb is not None:
        capture_cb(0, cur.copy(), dict(before_audit, stage="before"))

    best_mask = cur.copy()
    best_audit = before_audit
    history = [dict(before_audit, iteration=0, actions=["initial_audit"])]

    # On large thin full-res zoom-16 maps (>3M px), 1 clean pass is crisp and avoids 40-80s redundant 4K passes
    eff_iters = 1 if (thin_native and (wH * wW > 3_000_000 or before_audit["quality_score"] >= 80.0)) else (
        min(2, max(1, int(max_iters))) if thin_native else max(1, int(max_iters))
    )

    for it in range(1, eff_iters + 1):
        actions = []
        cand = cur.copy()

        # Pass action 1: fill compact map-label holes & short glitches (preserving elongated medians)
        if best_audit["slit_holes"] > 0 or it == 1:
            cand, n_fill = _fill_slits_and_holes(cand, px_work, water_mask=wm_work, median_mask=med_work)
            if n_fill > 0:
                actions.append(f"filled_{n_fill}_slits")

        # Pass action 2: bridge broken road connections (never across water or dual-carriageway medians)
        if best_audit["broken_gaps"] > 0 or it == 1:
            cand, n_br = _bridge_broken_gaps(cand, px_work, water_mask=block_work, osm_lines=osm_work)
            if n_br > 0:
                actions.append(f"bridged_{n_br}_gaps")

        # Pass action 3: slice off knobby side-stubs / dead-end warts (never eating aligned dual carriageways)
        if best_audit["stub_count"] > 0 or it <= 2:
            cand_p, n_st = _prune_side_stubs(cand, px_work)
            if car_work is not None:
                cand_p |= car_work
            if med_work is not None:
                cand_p &= ~med_work
            if n_st > 0 and _continuity_metrics(cand_p, ref_skel, ref_px, ref_comps)["ok"]:
                cand = cand_p
                actions.append(f"pruned_{n_st}_stubs")

        # Pass action 4: architectural ribbon width stabilization & edge straightening
        # (skip slow 4K J.detect ribbon rebuild on thin zoom-16 masks already cleanly built by dual-carriageway guides)
        skip_4k_rib = thin_native and (wH * wW > 3_000_000) and (car_work is not None)
        if (not skip_4k_rib) and (best_audit["width_score"] < 92.0 or best_audit["edge_score"] < 90.0 or it == 1):
            cand_r, n_rib = _reconstruct_smooth_ribbons(
                cand, px_work, straightness=straightness,
                median_mask=med_work, carriageway_mask=car_work,
            )
            if n_rib > 0 and _continuity_metrics(cand_r, ref_skel, ref_px, ref_comps)["ok"]:
                cand = cand_r
                actions.append(f"rebuilt_{n_rib}_ribbons")

        # Pass action 5: width-adaptive contour polish on working grid
        cand_c = _polish_contours_fullres(cand, (wH, wW), px_work, median_mask=med_work)
        if car_work is not None:
            cand_c |= car_work
        if med_work is not None:
            cand_c &= ~med_work
        if wm_work is not None:
            cand_c &= ~wm_work
        if _continuity_metrics(cand_c, ref_skel, ref_px, ref_comps)["ok"]:
            cand = cand_c
            actions.append("contour_polish")

        if car_work is not None:
            cand |= car_work
        if med_work is not None:
            cand &= ~med_work
        if wm_work is not None:
            cand &= ~wm_work

        cont = _continuity_metrics(cand, ref_skel, ref_px, ref_comps)
        audit = audit_alpha_quality(cand, px_work, osm_lines=osm_work, median_mask=med_work)
        history.append(dict(audit, iteration=it, actions=actions, continuity=cont))
        if capture_cb is not None:
            capture_cb(it, cand.copy(), dict(audit, stage=f"iter_{it}", actions=actions))

        if cont["ok"] and audit["quality_score"] >= best_audit["quality_score"]:
            best_mask = cand.copy()
            best_audit = audit
            cur = cand
        else:
            break

        if best_audit["quality_score"] >= float(target_score):
            break
        if it >= 2 and (history[-1]["quality_score"] - history[-2]["quality_score"]) < 0.6:
            break

    # Map cropped result back to full native (H, W) resolution
    if work_scale < 0.999:
        final_crop = _polish_contours_fullres(best_mask, (cH, cW), px_work, median_mask=med_crop)
    else:
        final_crop = best_mask.copy()

    if car_crop is not None:
        final_crop |= car_crop
    if med_crop is not None:
        final_crop &= ~med_crop
    if wm_crop is not None:
        final_crop &= ~wm_crop

    final_full = np.zeros((H, W), dtype=bool)
    final_full[cy0:cy1, cx0:cx1] = final_crop

    report = {
        "enhanced": True,
        "passes_run": len(history) - 1,
        "before": before_audit,
        "after": best_audit,
        "score_delta": round(best_audit["quality_score"] - before_audit["quality_score"], 1),
        "iterations": history,
        "width": W,
        "height": H,
        "road_px": int(final_full.sum()),
        "dual_carriageway_median_px": int(med_full.sum()) if med_full is not None else 0,
        "dual_carriageway_reinforced_px": int(car_full.sum()) if car_full is not None else 0,
        "thin_native_mode": bool(thin_native),
    }
    return final_full, report


# ------------------------------------------------------------------ Regional Diagnostic & Multi-Technique Regeneration

REGION_TECHNIQUES = (
    "auto",
    "dual_separate",
    "osm_vector",
    "street_reextract",
    "satellite_asphalt",
    "ribbon_smooth",
)

_HW_WIDTH_M = {
    "motorway": 9.8,
    "motorway_link": 7.2,
    "trunk": 9.5,
    "trunk_link": 7.2,
    "primary": 8.8,
    "primary_link": 6.8,
    "secondary": 8.2,
    "secondary_link": 6.5,
    "tertiary": 7.4,
    "tertiary_link": 6.2,
    "unclassified": 6.5,
    "residential": 6.2,
    "living_street": 5.5,
    "service": 5.2,
}


def _crop_shift_osm_polylines(
    osm_polylines_px: Optional[list[dict | np.ndarray]],
    px0: int,
    py0: int,
    rW: int,
    rH: int,
    margin: float = 24.0,
) -> list[dict]:
    """Filter OSM polylines to those intersecting the padded ROI and shift coordinates to ROI space."""
    if not osm_polylines_px:
        return []
    out: list[dict] = []
    x_min, x_max = px0 - margin, px0 + rW + margin
    y_min, y_max = py0 - margin, py0 + rH + margin
    for item in osm_polylines_px:
        hw = ""
        if isinstance(item, dict):
            hw = str(item.get("highway") or "").strip().lower()
            if hw in NON_CARRIAGEWAY_HW:
                continue
            pts = item.get("pts")
        else:
            pts = item
        if pts is None or len(pts) < 2:
            continue
        arr = np.asarray(pts, dtype=np.float64)
        if arr.ndim != 2 or arr.shape[1] != 2:
            continue
        if arr[:, 0].max() < x_min or arr[:, 0].min() > x_max or arr[:, 1].max() < y_min or arr[:, 1].min() > y_max:
            continue
        shifted = arr.copy()
        shifted[:, 0] -= float(px0)
        shifted[:, 1] -= float(py0)
        out.append({"highway": hw, "pts": shifted})
    return out


def _seam_continuity_score(cand_roi: np.ndarray, orig_roi: np.ndarray, inner_mask: np.ndarray) -> float:
    """Measure what fraction of road pixels immediately outside inner_mask remain connected across the border."""
    outer_ring = ndi.binary_dilation(inner_mask, iterations=1) & ~inner_mask & orig_roi
    n_out = int(outer_ring.sum())
    if n_out == 0:
        return 1.0
    in_near = ndi.binary_dilation(cand_roi & inner_mask, iterations=2)
    connected = int((outer_ring & in_near).sum())
    return float(connected) / float(n_out)


def _bridge_border_seams(cand_inner: np.ndarray, orig_roi: np.ndarray, inner_mask: np.ndarray, mpp: float) -> np.ndarray:
    """
    Composite cand_inner strictly inside inner_mask onto orig_roi, and if a road stub in outer_ring
    is within 1-3 px of a road pixel inside inner_mask (micro-shift from an alternative technique),
    bridge that 1-3 px micro-gap cleanly at the border so zero seam breaks ever appear.
    """
    out = orig_roi.copy()
    out[inner_mask] = cand_inner[inner_mask]

    outer_ring = ndi.binary_dilation(inner_mask, iterations=1) & ~inner_mask & orig_roi
    if not outer_ring.any():
        return out
    inner_band = ndi.binary_dilation(~inner_mask, iterations=1) & inner_mask
    cand_in = out & inner_mask
    if not cand_in.any():
        return out

    # Find outer_ring connected components that are currently disconnected from cand_in at 1 px
    touch1 = ndi.binary_dilation(cand_in, iterations=1)
    broken_ring = outer_ring & ~touch1
    if not broken_ring.any():
        return out

    # Only bridge tiny micro-shifts (<= 4 px) directly from outer_ring to nearest cand_in pixel
    dist_in, idx_in = ndi.distance_transform_edt(~cand_in, return_distances=True, return_indices=True)
    im_b = Image.fromarray((out.astype(np.uint8) * 255), mode="L")
    dr_b = ImageDraw.Draw(im_b)
    blab, bn = ndi.label(broken_ring)
    max_bridge_px = max(3.0, min(6.0, 5.0 / max(float(mpp), 1e-4)))
    for cid in range(1, bn + 1):
        ys_c, xs_c = np.nonzero(blab == cid)
        if ys_c.size == 0:
            continue
        cy, cx = float(np.mean(ys_c)), float(np.mean(xs_c))
        d_min = float(dist_in[int(round(cy)), int(round(cx))])
        if d_min <= max_bridge_px:
            ty = float(idx_in[0, int(round(cy)), int(round(cx))])
            tx = float(idx_in[1, int(round(cy)), int(round(cx))])
            w_b = max(3, int(round(min(6.0, max(3.0, float(len(ys_c)) * 0.7)))))
            dr_b.line([(cx, cy), (tx, ty)], fill=255, width=w_b)
    bridged = np.array(im_b) > 127
    # Strictly only modify pixels inside inner_mask!
    out[inner_mask] = bridged[inner_mask]
    return out


def diagnose_alpha_region(
    roi_mask: np.ndarray,
    inner_mask: np.ndarray,
    mpp: float,
    osm_roi_polys: Optional[list[dict]] = None,
    strict_guides: Optional[dict[str, np.ndarray]] = None,
) -> dict[str, Any]:
    """
    Diagnose concrete alpha defects inside a user-drawn rectangle:
      - Merged dual-carriageway blobs (parallel streets fused into one wide band)
      - Local road width bloat / merged intersection fringe
      - Broken gaps or missing OSM carriageway segments
      - Compact holes / slits, knobby side-stubs, width wobble, and jagged edges
    """
    px = max(float(mpp), 1e-4)
    med_g = strict_guides["median_mask"] if (strict_guides and strict_guides["median_mask"].any()) else None
    car_g = strict_guides["carriageway_mask"] if (strict_guides and strict_guides["carriageway_mask"].any()) else None

    audit = audit_alpha_quality(roi_mask, px, median_mask=med_g)
    issues: list[str] = []

    merged_median_ratio = 0.0
    dual_car_coverage = 1.0
    if med_g is not None:
        med_in = med_g & inner_mask
        n_med_in = int(med_in.sum())
        if n_med_in >= 12:
            merged_median_ratio = float((roi_mask & med_in).sum()) / float(n_med_in)
            if merged_median_ratio > 0.20:
                issues.append(
                    f"Merged dual-carriageway blob ({int(round(merged_median_ratio * 100))}% of median divider filled)"
                )
    if car_g is not None:
        car_in = car_g & inner_mask
        n_car_in = int(car_in.sum())
        if n_car_in >= 16:
            dual_car_coverage = float((roi_mask & car_in).sum()) / float(n_car_in)
            if dual_car_coverage < 0.78:
                issues.append(
                    f"Broken/missing dual-carriageway lane ({int(round((1.0 - dual_car_coverage) * 100))}% missing)"
                )

    # Check local width spike / bloat inside inner_mask vs surrounding roads
    dt = _fast_edt_inside(roi_mask)
    in_road = roi_mask & inner_mask
    out_road = roi_mask & ~inner_mask
    bloat_ratio = 1.0
    if int(in_road.sum()) >= 20 and int(out_road.sum()) >= 20:
        w_in_p90 = 2.0 * float(np.percentile(dt[in_road], 90))
        w_out_p50 = 2.0 * float(np.median(dt[out_road]))
        bloat_ratio = w_in_p90 / max(2.0, w_out_p50)
        if bloat_ratio > 1.50 and w_in_p90 > max(7.0, 12.0 / px):
            issues.append(f"Local width bloat ({w_in_p90 * px:.1f} m peak vs {w_out_p50 * px:.1f} m typical)")

    if audit["broken_gaps"] > 0:
        issues.append(f"{audit['broken_gaps']} broken road gap(s)")
    if audit["slit_holes"] > 0:
        issues.append(f"{audit['slit_holes']} compact hole/slit defect(s)")
    if audit["stub_count"] > 0:
        issues.append(f"{audit['stub_count']} knobby side-stub(s)")
    if audit["edge_score"] < 85.0:
        issues.append(f"Jagged/wavy road edges (edge score {audit['edge_score']:.0f}/100)")
    if audit["width_score"] < 85.0:
        issues.append(f"Uneven road width (width score {audit['width_score']:.0f}/100)")
    if not issues:
        issues.append("Minor edge/width refinement opportunity")

    return {
        "issues": issues,
        "merged_median_ratio": round(merged_median_ratio, 3),
        "dual_car_coverage": round(dual_car_coverage, 3),
        "bloat_ratio": round(bloat_ratio, 2),
        "audit": audit,
    }


def _score_region_candidate(
    cand_roi: np.ndarray,
    orig_roi: np.ndarray,
    inner_mask: np.ndarray,
    mpp: float,
    strict_guides: Optional[dict[str, np.ndarray]] = None,
    osm_roi_polys: Optional[list[dict]] = None,
) -> dict[str, Any]:
    """Score a candidate regenerated ROI on quality, dual-carriageway fidelity, bloat, and border continuity."""
    px = max(float(mpp), 1e-4)
    med_g = strict_guides["median_mask"] if (strict_guides and strict_guides["median_mask"].any()) else None
    car_g = strict_guides["carriageway_mask"] if (strict_guides and strict_guides["carriageway_mask"].any()) else None

    audit = audit_alpha_quality(cand_roi, px, median_mask=med_g)
    seam = _seam_continuity_score(cand_roi, orig_roi, inner_mask)

    orig_in_px = int((orig_roi & inner_mask).sum())
    cand_in_px = int((cand_roi & inner_mask).sum())
    px_ratio = float(cand_in_px) / max(1.0, float(orig_in_px)) if orig_in_px > 0 else (1.0 if cand_in_px > 0 else 0.0)

    # Dual-carriageway fidelity inside inner_mask
    med_clean = 1.0
    car_cov = 1.0
    has_dual_in = False
    if med_g is not None:
        med_in = med_g & inner_mask
        n_med = int(med_in.sum())
        if n_med >= 12:
            has_dual_in = True
            med_clean = 1.0 - float((cand_roi & med_in).sum()) / float(n_med)
    if car_g is not None:
        car_in = car_g & inner_mask
        n_car = int(car_in.sum())
        if n_car >= 16:
            car_cov = float((cand_roi & car_in).sum()) / float(n_car)

    # Bloat penalty inside inner_mask vs surrounding road width
    dt_c = _fast_edt_inside(cand_roi)
    in_r = cand_roi & inner_mask
    out_r = orig_roi & ~inner_mask
    bloat_pen = 0.0
    if int(in_r.sum()) >= 20 and int(out_r.sum()) >= 20:
        dt_o = _fast_edt_inside(orig_roi)
        w_in_p90 = 2.0 * float(np.percentile(dt_c[in_r], 90))
        w_out_p50 = 2.0 * float(np.median(dt_o[out_r]))
        br = w_in_p90 / max(2.0, w_out_p50)
        if br > 1.40:
            bloat_pen = min(22.0, (br - 1.40) * 18.0)

    # Component fragmentation guard inside inner_mask
    lab_o, nc_o = ndi.label(orig_roi & inner_mask)
    lab_c, nc_c = ndi.label(cand_roi & inner_mask)
    big_o = int((np.bincount(lab_o.ravel(), minlength=nc_o + 1)[1:] >= 12).sum()) if nc_o else 0
    big_c = int((np.bincount(lab_c.ravel(), minlength=nc_c + 1)[1:] >= 12).sum()) if nc_c else 0
    frag_pen = max(0.0, float(big_c - max(big_o + 2, int(big_o * 1.5) + 1)) * 5.0)

    # Composite regional score
    score = float(audit["quality_score"])
    if has_dual_in:
        # Strong reward/penalty for clean 2-street separation without losing either carriageway
        score = 0.55 * score + 28.0 * med_clean + 17.0 * car_cov
    score -= bloat_pen
    score -= frag_pen

    # Border continuity is non-negotiable: penalize broken seams sharply
    if seam < 0.92:
        score -= (0.92 - seam) * 90.0

    # Guard against wiping out roads completely or exploding the mask
    if orig_in_px >= 40 and cand_in_px < max(12, int(0.18 * orig_in_px)):
        score -= 55.0
    elif orig_in_px >= 40 and px_ratio > 2.2:
        score -= min(35.0, (px_ratio - 2.2) * 20.0)

    score = round(float(np.clip(score, 0.0, 100.0)), 1)
    return {
        "score": score,
        "quality_score": audit["quality_score"],
        "seam_continuity": round(seam, 3),
        "median_clean": round(med_clean, 3),
        "carriageway_cov": round(car_cov, 3),
        "bloat_penalty": round(bloat_pen, 1),
        "road_px_in": cand_in_px,
        "audit": audit,
    }


def _regen_tech_dual_separate(
    orig_roi: np.ndarray,
    mpp: float,
    osm_roi_polys: list[dict],
    wm_roi: Optional[np.ndarray],
    strict_guides: Optional[dict[str, np.ndarray]],
) -> Optional[np.ndarray]:
    """Technique 1: Strict dual-carriageway & junction split — eliminates merged blobs right up to crossings."""
    if not osm_roi_polys:
        return None
    guides = strict_guides or build_dual_carriageway_guides(
        osm_roi_polys, orig_roi.shape, mpp, road_mask=orig_roi, strict_junctions=True
    )
    med = guides["median_mask"]
    car = guides["carriageway_mask"]
    rep = guides["replace_mask"]
    if not (med.any() or car.any()):
        return None

    cand = orig_roi.copy()
    if rep.any() and car.any():
        cand = (cand & ~rep) | car
    elif car.any():
        cand |= car
    if med.any():
        cand &= ~med
    if wm_roi is not None:
        cand &= ~wm_roi

    cand, _ = _fill_slits_and_holes(cand, mpp, water_mask=wm_roi, median_mask=med if med.any() else None)
    cand = _polish_contours_fullres(cand, orig_roi.shape, mpp, median_mask=med if med.any() else None)
    if car.any():
        cand |= car
    if med.any():
        cand &= ~med
    if wm_roi is not None:
        cand &= ~wm_roi
    return cand


def _regen_tech_osm_vector(
    orig_roi: np.ndarray,
    inner_mask: np.ndarray,
    mpp: float,
    osm_roi_polys: list[dict],
    wm_roi: Optional[np.ndarray],
    strict_guides: Optional[dict[str, np.ndarray]],
) -> Optional[np.ndarray]:
    """
    Technique 2: Pure OSM Vector Carriageway Rebuild — reconstructs crisp constant-width vector ribbons
    directly from stitched OSM polylines, calibrated to the surrounding mask width & aligned to border stubs.
    """
    if not osm_roi_polys:
        return None
    H, W = orig_roi.shape
    px = max(float(mpp), 1e-4)

    # Measure surrounding road width outside inner_mask so rebuilt ribbons match seamlessly
    out_r = orig_roi & ~inner_mask
    dt_o = _fast_edt_inside(orig_roi)
    ref_w_px = 2.0 * float(np.median(dt_o[out_r])) if int(out_r.sum()) >= 20 else (
        2.0 * float(np.median(dt_o[orig_roi])) if int(orig_roi.sum()) >= 20 else max(4.0, 8.0 / px)
    )

    # Active zone: ways that pass near existing road pixels or near outer_ring border stubs
    r_act = max(5, min(14, int(round(14.0 / px))))
    active_zone = ndi.binary_dilation(orig_roi, iterations=r_act)

    # Group OSM ways by highway class, stitch each group cleanly, and draw vector ribbons
    by_hw: dict[str, list[dict]] = {}
    for item in osm_roi_polys:
        hw = str(item.get("highway") or "road").lower()
        by_hw.setdefault(hw, []).append(item)

    im_vec = Image.new("L", (W, H), 0)
    dr_vec = ImageDraw.Draw(im_vec)
    drawn_any = False

    med_g = strict_guides["median_mask"] if (strict_guides and strict_guides["median_mask"].any()) else None
    car_g = strict_guides["carriageway_mask"] if (strict_guides and strict_guides["carriageway_mask"].any()) else None

    for hw, items in by_hw.items():
        stitched = _stitch_osm_polylines(items, snap_px=1.5)
        w_m = _HW_WIDTH_M.get(hw, 7.2)
        base_w_px = w_m / px
        # Blend class width with measured surrounding width so border join has no abrupt step
        w_px = max(3.5 if px >= 1.2 else 4.0, 0.55 * base_w_px + 0.45 * min(base_w_px * 1.4, max(base_w_px * 0.7, ref_w_px)))
        if px >= 1.2:
            w_px = min(w_px, 6.0)
        w_i = max(4 if px >= 1.2 else 3, int(round(w_px)))
        r_cap = 0.5 * w_i

        for raw in stitched:
            if len(raw) < 2:
                continue
            P = _resample_open(raw, max(1.5, 3.0 / px))
            if len(P) < 2:
                continue
            xi = np.clip(np.round(P[:, 0]).astype(int), 0, W - 1)
            yi = np.clip(np.round(P[:, 1]).astype(int), 0, H - 1)
            in_b = (P[:, 0] >= 0) & (P[:, 0] < W) & (P[:, 1] >= 0) & (P[:, 1] < H)
            if not (in_b & active_zone[yi, xi]).any():
                continue

            # Gentle lateral snap to existing mask centroid (<= 3 px) so vector lines align with map tiles
            if len(P) >= 3 and orig_roi.any():
                tg = np.gradient(P, axis=0)
                tg /= np.maximum(np.linalg.norm(tg, axis=1, keepdims=True), 1e-6)
                nrm = np.column_stack([-tg[:, 1], tg[:, 0]])
                offsets = np.linspace(-min(6.0, w_px * 1.2), min(6.0, w_px * 1.2), 13)
                shifts = np.zeros(len(P), dtype=np.float64)
                valid = np.zeros(len(P), dtype=bool)
                for k_i in range(len(P)):
                    qx = np.clip(np.round(P[k_i, 0] + nrm[k_i, 0] * offsets).astype(int), 0, W - 1)
                    qy = np.clip(np.round(P[k_i, 1] + nrm[k_i, 1] * offsets).astype(int), 0, H - 1)
                    hits = orig_roi[qy, qx]
                    if hits.any():
                        valid[k_i] = True
                        shifts[k_i] = float(np.clip(np.mean(offsets[hits]), -3.0, 3.0))
                if valid.sum() >= 2:
                    idx_k = np.arange(len(shifts))
                    if not valid.all():
                        shifts = np.interp(idx_k, idx_k[valid], shifts[valid])
                    if len(shifts) >= 5:
                        shifts = ndi.gaussian_filter1d(shifts, sigma=min(3.5, len(shifts) / 3.0), mode="nearest")
                    P = P + nrm * shifts[:, None]

            if len(P) >= 5:
                P = RB._smooth_curve_zero_shrink(P, sigma_samples=1.8)
            pts_t = [(float(p[0]), float(p[1])) for p in P]
            dr_vec.line(pts_t, fill=255, width=w_i, joint="curve")
            for ex_p, ey_p in (pts_t[0], pts_t[-1]):
                dr_vec.ellipse((ex_p - r_cap, ey_p - r_cap, ex_p + r_cap, ey_p + r_cap), fill=255)
            drawn_any = True

    if not drawn_any:
        return None

    cand = np.array(im_vec) > 127
    if car_g is not None:
        cand |= car_g
    if med_g is not None:
        cand &= ~med_g
    if wm_roi is not None:
        cand &= ~wm_roi
    return cand


def _regen_tech_street_reextract(
    orig_roi: np.ndarray,
    inner_mask: np.ndarray,
    mpp: float,
    street_roi: Optional[np.ndarray],
    osm_roi_polys: Optional[list[dict]],
    wm_roi: Optional[np.ndarray],
    strict_guides: Optional[dict[str, np.ndarray]],
) -> Optional[np.ndarray]:
    """
    Technique 3: Street-Map High-Detail Tight Re-Extraction — re-segments road pixels from street.png
    using local road-vs-land color distance + Sobel casing edge barrier (prevents zoom-16 bleed across medians!).
    """
    if street_roi is None or street_roi.ndim != 3 or street_roi.shape[:2] != orig_roi.shape:
        return None
    H, W = orig_roi.shape
    px = max(float(mpp), 1e-4)
    rgb = street_roi.astype(np.float32)

    # Sample confident road core & non-road background colors locally around the ROI
    dt_o = _fast_edt_inside(orig_roi)
    road_core = orig_roi & (dt_o >= max(1.2, 0.45 * float(np.median(dt_o[orig_roi])) if orig_roi.any() else 1.2))
    bg_ring = ~ndi.binary_dilation(orig_roi, iterations=max(4, int(round(6.0 / px))))
    if int(road_core.sum()) < 24 or int(bg_ring.sum()) < 24:
        return None

    # Compute pixelwise color distance to road core palette (k-cluster via quantiles of L, R-G, G-B) vs background
    road_px = rgb[road_core]
    bg_px = rgb[bg_ring]
    bg_med = np.median(bg_px, axis=0)
    # Cluster road colors into up to 2 modes (e.g., white local streets + amber/yellow highways on Google Maps)
    sat_r = (road_px.max(axis=1) - road_px.min(axis=1)) / np.maximum(road_px.max(axis=1), 1.0)
    modes = []
    white_m = road_px[sat_r < 0.14]
    color_m = road_px[sat_r >= 0.14]
    if len(white_m) >= 12:
        modes.append(np.median(white_m, axis=0))
    if len(color_m) >= 12:
        modes.append(np.median(color_m, axis=0))
    if not modes:
        modes.append(np.median(road_px, axis=0))

    d_road = np.full((H, W), 1e9, dtype=np.float32)
    for m_col in modes:
        d_m = np.linalg.norm(rgb - m_col[None, None, :], axis=2)
        d_road = np.minimum(d_road, d_m)
    d_bg = np.linalg.norm(rgb - bg_med[None, None, :], axis=2)

    # Edge barrier from Sobel gradient magnitude on luminance (Google road casings have sharp dark/colored borders!)
    lum = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]
    gx = ndi.sobel(lum, axis=1)
    gy = ndi.sobel(lum, axis=0)
    grad = np.hypot(gx, gy)
    grad_thr = max(18.0, float(np.percentile(grad[orig_roi], 82)))

    # Tight road classification: closer to road mode than background, below tight RGB tol, and not a casing wall
    cand = (d_road < 36.0) & (d_road < d_bg * 0.92) & (grad < grad_thr * 1.15)

    # Restrict to plausible active corridor (within 8 px of orig_roi or OSM ways) so buildings/labels stay excluded
    corridor = ndi.binary_dilation(orig_roi, iterations=max(4, int(round(8.0 / px))))
    if osm_roi_polys:
        im_cor = Image.new("L", (W, H), 0)
        dr_cor = ImageDraw.Draw(im_cor)
        cor_w = max(8, int(round(18.0 / px)))
        for item in osm_roi_polys:
            pts = item.get("pts")
            if pts is not None and len(pts) >= 2:
                dr_cor.line([(float(p[0]), float(p[1])) for p in pts], fill=255, width=cor_w)
        corridor = corridor | (np.array(im_cor) > 127)
    cand &= corridor

    # Remove tiny noise specks
    lab, nc = ndi.label(cand)
    if nc:
        sz = np.bincount(lab.ravel(), minlength=nc + 1)
        keep = sz >= max(10, int(round(18.0 / (px * px))))
        keep[0] = False
        cand = keep[lab]

    med_g = strict_guides["median_mask"] if (strict_guides and strict_guides["median_mask"].any()) else None
    car_g = strict_guides["carriageway_mask"] if (strict_guides and strict_guides["carriageway_mask"].any()) else None
    if car_g is not None:
        cand |= car_g
    if med_g is not None:
        cand &= ~med_g
    if wm_roi is not None:
        cand &= ~wm_roi

    cand, _ = _fill_slits_and_holes(cand, px, water_mask=wm_roi, median_mask=med_g)
    cand = _polish_contours_fullres(cand, (H, W), px, median_mask=med_g)
    if car_g is not None:
        cand |= car_g
    if med_g is not None:
        cand &= ~med_g
    if wm_roi is not None:
        cand &= ~wm_roi
    return cand


def _regen_tech_satellite_asphalt(
    orig_roi: np.ndarray,
    inner_mask: np.ndarray,
    mpp: float,
    sat_roi: Optional[np.ndarray],
    osm_roi_polys: Optional[list[dict]],
    wm_roi: Optional[np.ndarray],
    strict_guides: Optional[dict[str, np.ndarray]],
) -> Optional[np.ndarray]:
    """
    Technique 4: Satellite Asphalt Guided — inspects real satellite RGB inside the ROI to remove
    bright rooftops, sand/dirt medians, and vegetation erroneously fused into the road alpha, while
    recovering real dark low-saturation asphalt along active road corridors.
    """
    if sat_roi is None or sat_roi.ndim != 3 or sat_roi.shape[:2] != orig_roi.shape:
        return None
    H, W = orig_roi.shape
    px = max(float(mpp), 1e-4)
    rgb = sat_roi.astype(np.float32) / 255.0
    mx = rgb.max(axis=2)
    mn = rgb.min(axis=2)
    sat_c = (mx - mn) / np.maximum(mx, 1e-4)
    lum = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]

    # Sample true dark asphalt reference from orig_roi pixels with low saturation
    if int(orig_roi.sum()) < 24:
        return None
    asph_seeds = orig_roi & (sat_c < 0.24) & (lum > 0.08) & (lum < 0.65)
    if int(asph_seeds.sum()) < 16:
        asph_seeds = orig_roi
    asph_lum = float(np.median(lum[asph_seeds]))
    asph_col = np.median(rgb[asph_seeds], axis=0)

    # Non-asphalt detectors: vegetation (green), bright warm sand/medians, bright rooftops
    is_veg = (rgb[:, :, 1] > rgb[:, :, 0] + 0.035) & (rgb[:, :, 1] > rgb[:, :, 2] + 0.025) & (sat_c > 0.18)
    is_bright_nonroad = (lum > min(0.84, asph_lum + 0.30)) & (sat_c > 0.14)
    is_warm_sand = (rgb[:, :, 0] > rgb[:, :, 2] + 0.09) & (sat_c > 0.24) & (lum > asph_lum + 0.10)
    non_asphalt = is_veg | is_bright_nonroad | is_warm_sand

    col_dist = np.linalg.norm(rgb - asph_col[None, None, :], axis=2)
    is_asphalt = (~non_asphalt) & (sat_c < 0.26) & (col_dist < 0.20) & (np.abs(lum - asph_lum) < 0.22)

    # Start from orig_roi, carve out confident non-asphalt (medians/rooftops/sand), and fill asphalt gaps
    cand = orig_roi & ~non_asphalt
    near_road = ndi.binary_dilation(orig_roi, iterations=max(2, int(round(4.0 / px))))
    cand |= (near_road & is_asphalt)

    # Clean speckles & preserve strict dual-carriageway guides
    med_g = strict_guides["median_mask"] if (strict_guides and strict_guides["median_mask"].any()) else None
    car_g = strict_guides["carriageway_mask"] if (strict_guides and strict_guides["carriageway_mask"].any()) else None
    rep_g = strict_guides["replace_mask"] if (strict_guides and strict_guides["replace_mask"].any()) else None
    if rep_g is not None and car_g is not None:
        # Where satellite confirms non-asphalt in a bloated dual-carriageway fringe, trim cleanly
        cand = (cand & ~(rep_g & ~is_asphalt)) | car_g
    elif car_g is not None:
        cand |= car_g
    if med_g is not None:
        cand &= ~med_g
    if wm_roi is not None:
        cand &= ~wm_roi

    cand, _ = _fill_slits_and_holes(cand, px, water_mask=wm_roi, median_mask=med_g)
    cand, _ = _bridge_broken_gaps(cand, px, water_mask=wm_roi if med_g is None else ((wm_roi | med_g) if wm_roi is not None else med_g))
    cand = _polish_contours_fullres(cand, (H, W), px, median_mask=med_g)
    if car_g is not None:
        cand |= car_g
    if med_g is not None:
        cand &= ~med_g
    if wm_roi is not None:
        cand &= ~wm_roi
    return cand


def _regen_tech_ribbon_smooth(
    orig_roi: np.ndarray,
    inner_mask: np.ndarray,
    mpp: float,
    wm_roi: Optional[np.ndarray],
    strict_guides: Optional[dict[str, np.ndarray]],
) -> np.ndarray:
    """
    Technique 5: 2x Super-Resolved Architectural Ribbon & Spline Rebuild — works on ANY alpha mask
    (even without OSM/street/satellite) by upsampling thin ROIs 2x, trimming local width spikes,
    rebuilding constant-width ribbons, and polishing contours back to native resolution.
    """
    H, W = orig_roi.shape
    px = max(float(mpp), 1e-4)
    med_g = strict_guides["median_mask"] if (strict_guides and strict_guides["median_mask"].any()) else None
    car_g = strict_guides["carriageway_mask"] if (strict_guides and strict_guides["carriageway_mask"].any()) else None
    rep_g = strict_guides["replace_mask"] if (strict_guides and strict_guides["replace_mask"].any()) else None

    base = orig_roi.copy()
    if rep_g is not None and car_g is not None:
        base = (base & ~rep_g) | car_g
    elif car_g is not None:
        base |= car_g
    if med_g is not None:
        base &= ~med_g
    if wm_roi is not None:
        base &= ~wm_roi

    # Upsample 2x if ROI is small/thin so ribbon skeletonization has subpixel precision
    up = 2 if (max(H, W) <= 900 and px >= 0.7) else 1
    wH, wW = H * up, W * up
    px_w = px / float(up)

    if up > 1:
        work = np.array(
            Image.fromarray((base.astype(np.uint8) * 255), mode="L").resize((wW, wH), Image.Resampling.BICUBIC)
        ) > 127
        med_w = (
            np.array(Image.fromarray((med_g.astype(np.uint8) * 255), mode="L").resize((wW, wH), Image.Resampling.NEAREST)) > 127
            if med_g is not None
            else None
        )
        car_w = (
            np.array(Image.fromarray((car_g.astype(np.uint8) * 255), mode="L").resize((wW, wH), Image.Resampling.BILINEAR)) > 127
            if car_g is not None
            else None
        )
        wm_w = (
            np.array(Image.fromarray((wm_roi.astype(np.uint8) * 255), mode="L").resize((wW, wH), Image.Resampling.NEAREST)) > 127
            if wm_roi is not None
            else None
        )
    else:
        work = base.copy()
        med_w = med_g
        car_w = car_g
        wm_w = wm_roi

    if car_w is not None:
        work |= car_w
    if med_w is not None:
        work &= ~med_w
    if wm_w is not None:
        work &= ~wm_w

    work, _ = _fill_slits_and_holes(work, px_w, water_mask=wm_w, median_mask=med_w)
    block_w = wm_w if med_w is None else ((wm_w | med_w) if wm_w is not None else med_w)
    work, _ = _bridge_broken_gaps(work, px_w, water_mask=block_w, max_gap_m=28.0)
    work, _ = _prune_side_stubs(work, px_w)
    work_r, n_rib = _reconstruct_smooth_ribbons(
        work, px_w, straightness=0.90, median_mask=med_w, carriageway_mask=car_w
    )
    if n_rib > 0 and int(work_r.sum()) >= int(0.45 * max(1, int(work.sum()))):
        work = work_r

    cand = _polish_contours_fullres(work, (H, W), px_w, median_mask=med_g)
    if car_g is not None:
        cand |= car_g
    if med_g is not None:
        cand &= ~med_g
    if wm_roi is not None:
        cand &= ~wm_roi
    return cand


def regenerate_alpha_region(
    full_mask: np.ndarray,
    rect: tuple[int, int, int, int],
    mpp: float,
    technique: str = "auto",
    street_rgb: Optional[np.ndarray] = None,
    sat_rgb: Optional[np.ndarray] = None,
    osm_polylines_px: Optional[list[dict | np.ndarray]] = None,
    water_mask: Optional[np.ndarray] = None,
) -> tuple[np.ndarray, dict[str, Any]]:
    """
    Diagnose and regenerate road alpha strictly inside a user-drawn rectangle rect=(x0, y0, x1, y1)
    using alternative generation techniques, then stitch seamlessly back into full_mask without
    altering any pixels outside rect.

    Techniques:
      - 'auto':              Diagnoses defects, runs all applicable techniques, scores each on quality,
                             dual-carriageway fidelity, bloat removal, and border continuity, and picks best.
      - 'dual_separate':     Strict dual-carriageway & junction split (cleans merged blobs near crossings).
      - 'osm_vector':        Pure OSM vector carriageway rebuild calibrated to surrounding road width.
      - 'street_reextract':  Tight local color + Sobel edge-barrier re-extraction from street.png.
      - 'satellite_asphalt': Satellite RGB asphalt chroma/luminance verification & non-asphalt removal.
      - 'ribbon_smooth':     2x super-resolved architectural ribbon & spline reconstruction.
    """
    arr = np.asarray(full_mask)
    road_full = arr > 127 if arr.dtype != bool else arr.copy()
    H, W = road_full.shape
    px = max(float(mpp), 1e-4)

    tech = str(technique or "auto").strip().lower()
    if tech not in REGION_TECHNIQUES:
        tech = "auto"

    rx0, ry0, rx1, ry1 = [int(round(v)) for v in rect]
    x0, x1 = max(0, min(rx0, rx1)), min(W, max(rx0, rx1))
    y0, y1 = max(0, min(ry0, ry1)), min(H, max(ry0, ry1))
    if (x1 - x0) < 8:
        cx = (x0 + x1) // 2
        x0, x1 = max(0, cx - 4), min(W, cx + 4)
    if (y1 - y0) < 8:
        cy = (y0 + y1) // 2
        y0, y1 = max(0, cy - 4), min(H, cy + 4)

    # Pad ROI so every technique has full surrounding context & border anchor roads
    pad = max(36, min(96, int(round(60.0 / px))))
    px0, py0 = max(0, x0 - pad), max(0, y0 - pad)
    px1, py1 = min(W, x1 + pad), min(H, y1 + pad)
    rW, rH = px1 - px0, py1 - py0

    orig_roi = road_full[py0:py1, px0:px1].copy()
    inner_mask = np.zeros((rH, rW), dtype=bool)
    inner_mask[(y0 - py0):(y1 - py0), (x0 - px0):(x1 - px0)] = True

    wm_roi = (
        np.asarray(water_mask[py0:py1, px0:px1], dtype=bool)
        if (water_mask is not None and water_mask.shape == (H, W))
        else None
    )
    street_roi = (
        street_rgb[py0:py1, px0:px1]
        if (street_rgb is not None and street_rgb.ndim == 3 and street_rgb.shape[:2] == (H, W))
        else None
    )
    sat_roi = (
        sat_rgb[py0:py1, px0:px1]
        if (sat_rgb is not None and sat_rgb.ndim == 3 and sat_rgb.shape[:2] == (H, W))
        else None
    )
    osm_roi_polys = _crop_shift_osm_polylines(osm_polylines_px, px0, py0, rW, rH)

    strict_guides = None
    if osm_roi_polys:
        try:
            strict_guides = build_dual_carriageway_guides(
                osm_roi_polys, (rH, rW), px, road_mask=orig_roi, strict_junctions=True
            )
        except Exception:
            strict_guides = None

    diag = diagnose_alpha_region(orig_roi, inner_mask, px, osm_roi_polys=osm_roi_polys, strict_guides=strict_guides)
    orig_eval = _score_region_candidate(orig_roi, orig_roi, inner_mask, px, strict_guides=strict_guides, osm_roi_polys=osm_roi_polys)

    to_run = (
        ["dual_separate", "osm_vector", "street_reextract", "satellite_asphalt", "ribbon_smooth"]
        if tech == "auto"
        else [tech]
    )

    candidates: dict[str, tuple[np.ndarray, dict[str, Any]]] = {}
    skipped: dict[str, str] = {}

    for name in to_run:
        raw_cand: Optional[np.ndarray] = None
        try:
            if name == "dual_separate":
                if not osm_roi_polys:
                    skipped[name] = "no_osm_roads_in_box"
                    continue
                raw_cand = _regen_tech_dual_separate(orig_roi, px, osm_roi_polys, wm_roi, strict_guides)
            elif name == "osm_vector":
                if not osm_roi_polys:
                    skipped[name] = "no_osm_roads_in_box"
                    continue
                raw_cand = _regen_tech_osm_vector(orig_roi, inner_mask, px, osm_roi_polys, wm_roi, strict_guides)
            elif name == "street_reextract":
                if street_roi is None:
                    skipped[name] = "no_street_map"
                    continue
                raw_cand = _regen_tech_street_reextract(orig_roi, inner_mask, px, street_roi, osm_roi_polys, wm_roi, strict_guides)
            elif name == "satellite_asphalt":
                if sat_roi is None:
                    skipped[name] = "no_satellite_map"
                    continue
                raw_cand = _regen_tech_satellite_asphalt(orig_roi, inner_mask, px, sat_roi, osm_roi_polys, wm_roi, strict_guides)
            elif name == "ribbon_smooth":
                raw_cand = _regen_tech_ribbon_smooth(orig_roi, inner_mask, px, wm_roi, strict_guides)
        except Exception as exc:
            skipped[name] = f"error:{exc}"
            continue

        if raw_cand is None:
            skipped[name] = "not_applicable"
            continue

        stitched = _bridge_border_seams(raw_cand, orig_roi, inner_mask, px)
        ev = _score_region_candidate(stitched, orig_roi, inner_mask, px, strict_guides=strict_guides, osm_roi_polys=osm_roi_polys)
        candidates[name] = (stitched, ev)

    if tech == "auto":
        # Pick highest-scoring candidate; prefer improved alternative over unchanged original
        best_name = "original"
        best_roi = orig_roi
        best_eval = orig_eval
        for name, (stitched, ev) in candidates.items():
            # Tie-breaker favors cleaner dual-carriageway separation & higher seam continuity
            if (ev["score"], ev["median_clean"], ev["seam_continuity"]) > (
                best_eval["score"], best_eval["median_clean"], best_eval["seam_continuity"]
            ):
                best_name = name
                best_roi = stitched
                best_eval = ev
    else:
        if tech in candidates:
            best_name = tech
            best_roi, best_eval = candidates[tech]
        else:
            # Requested technique wasn't available (e.g. no satellite image): fall back cleanly to ribbon_smooth
            fb = _regen_tech_ribbon_smooth(orig_roi, inner_mask, px, wm_roi, strict_guides)
            best_roi = _bridge_border_seams(fb, orig_roi, inner_mask, px)
            best_eval = _score_region_candidate(best_roi, orig_roi, inner_mask, px, strict_guides=strict_guides, osm_roi_polys=osm_roi_polys)
            best_name = f"ribbon_smooth (fallback: {skipped.get(tech, 'unavailable')})"

    out_full = road_full.copy()
    # Strictly modify pixels ONLY inside the user's drawn rectangle [y0:y1, x0:x1]
    out_full[y0:y1, x0:x1] = best_roi[(y0 - py0):(y1 - py0), (x0 - px0):(x1 - px0)]
    changed_px = int((out_full[y0:y1, x0:x1] != road_full[y0:y1, x0:x1]).sum())

    cand_summary = {
        name: {
            "score": ev["score"],
            "quality_score": ev["quality_score"],
            "seam_continuity": ev["seam_continuity"],
            "median_clean": ev["median_clean"],
            "carriageway_cov": ev["carriageway_cov"],
            "bloat_penalty": ev["bloat_penalty"],
            "road_px_in": ev["road_px_in"],
        }
        for name, (_, ev) in candidates.items()
    }

    report = {
        "rect": {"x0": x0, "y0": y0, "x1": x1, "y1": y1, "w": x1 - x0, "h": y1 - y0},
        "technique_requested": tech,
        "technique_used": best_name,
        "diagnosis": diag["issues"],
        "before": {
            "score": orig_eval["score"],
            "quality_score": orig_eval["quality_score"],
            "median_clean": orig_eval["median_clean"],
            "bloat_ratio": diag["bloat_ratio"],
            "road_px_in": orig_eval["road_px_in"],
            "audit": orig_eval["audit"],
        },
        "after": {
            "score": best_eval["score"],
            "quality_score": best_eval["quality_score"],
            "median_clean": best_eval["median_clean"],
            "seam_continuity": best_eval["seam_continuity"],
            "road_px_in": best_eval["road_px_in"],
            "audit": best_eval["audit"],
        },
        "score_delta": round(best_eval["score"] - orig_eval["score"], 1),
        "changed_px": changed_px,
        "candidates": cand_summary,
        "skipped": skipped,
        "road_px": int(out_full.sum()),
    }
    return out_full, report

