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

    # 1. Swiss-cheese / slit hole audit
    inv = ~road_b
    hlab, hn = ndi.label(inv)
    slit_holes = 0
    if hn:
        border = set(np.unique(np.concatenate([hlab[0], hlab[-1], hlab[:, 0], hlab[:, -1]])))
        dt_inv = ndi.distance_transform_edt(inv)
        idx = np.arange(1, hn + 1)
        sizes = np.bincount(hlab.ravel(), minlength=hn + 1)[1:]
        max_dt = ndi.maximum(dt_inv, hlab, index=idx)
        for i, (sz, mdt) in enumerate(zip(sizes, max_dt), start=1):
            if i in border:
                continue
            area_m2 = float(sz) * px * px
            thick_m = 2.0 * float(mdt) * px
            if area_m2 < 45.0 or thick_m <= 4.8:
                slit_holes += 1
    hole_score = max(0.0, 100.0 - slit_holes * 14.0)

    # 2. Skeleton-based stub, width wobble, and broken-gap audit
    dt = ndi.distance_transform_edt(road_b)
    sk = skeletonize(road_b).astype(np.uint8)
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
        # Walk inward along branch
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
        if hit_jn and branch_m < max(10.0, 1.8 * jn_w_m):
            stub_count += 1
        elif len(path) >= 4:
            # Check if endpoint faces another road edge across a short gap (broken connection)
            k_ref = min(len(path) - 1, max(3, int(round(6.0 / px))))
            vx = float(path[0][1] - path[k_ref][1])
            vy = float(path[0][0] - path[k_ref][0])
            vn = math.hypot(vx, vy)
            if vn > 1e-3:
                ux, uy = vx / vn, vy / vn
                # Walk out past our own asphalt cap, then look for road within 12 m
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
        for sid in range(1, sn + 1):
            ys, xs = np.nonzero(slab == sid)
            if len(ys) < min_seg_px:
                continue
            ws = 2.0 * dt[ys, xs] * px
            med = float(np.median(ws))
            if med < 2.0:
                continue
            q15, q85 = np.percentile(ws, [15, 85])
            wobbles.append(float(q85 - q15) / max(med, 1.0))
    width_wobble = float(np.median(wobbles)) if wobbles else 0.0
    # Ideal architectural road has wobble <= 0.04; caterpillar road has >= 0.25
    width_score = max(0.0, min(100.0, 100.0 - max(0.0, width_wobble - 0.03) * 320.0))

    # 4. Boundary edge smoothness / high-frequency jaggedness audit
    # Measures deviation of signed turn angle from the local smooth curve trend so a smooth
    # circular highway curve scores ~98-100 while jagged/wavy notches score low!
    padded = np.pad(road_b.astype(np.float32), 1, mode="constant", constant_values=0.0)
    contours = find_contours(padded, 0.5)
    step_px = max(2.0, 2.0 / px)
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
        # Exclude genuine sharp intersection corners (|angle| > 42 deg)
        non_corner = np.abs(signed_ang) <= 42.0
        if int(non_corner.sum()) >= 8:
            # Local low-frequency curve trend over ~16 m window
            trend = ndi.uniform_filter1d(signed_ang, size=min(9, max(5, len(ring) // 12)), mode="wrap")
            jitter = np.abs(signed_ang - trend)[non_corner]
            rough_vals.append(float(np.mean(jitter)))
    edge_roughness_deg = float(np.mean(rough_vals)) if rough_vals else 0.0
    # Crisp architectural straight OR curved road has jitter <= 1.2 deg; jagged/wavy has 5..20 deg
    edge_score = max(0.0, min(100.0, 100.0 - max(0.0, edge_roughness_deg - 1.2) * 14.0))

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

def _fill_slits_and_holes(road: np.ndarray, mpp: float, water_mask: Optional[np.ndarray] = None) -> tuple[np.ndarray, int]:
    """Fill narrow swiss-cheese slits and small map-label cutouts while keeping real city blocks/islands."""
    px = max(float(mpp), 1e-4)
    out = road.copy()
    inv = ~out
    lab, n = ndi.label(inv)
    filled = 0
    if n:
        border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])))
        dt_inv = ndi.distance_transform_edt(inv)
        idx = np.arange(1, n + 1)
        sizes = np.bincount(lab.ravel(), minlength=n + 1)[1:]
        max_dt = ndi.maximum(dt_inv, lab, index=idx)
        fill = np.zeros(n + 1, dtype=bool)
        for i, (sz, mdt) in enumerate(zip(sizes, max_dt), start=1):
            if i in border:
                continue
            area_m2 = float(sz) * px * px
            thick_m = 2.0 * float(mdt) * px
            # Fill narrow slits (<= 4.8 m thick) OR small label/arrow holes (< 45 m2)
            if area_m2 < 45.0 or thick_m <= 4.8:
                fill[i] = True
                filled += 1
        if fill.any():
            out |= fill[lab]

    # Gentle micro-gap closing (radius ~0.9 m) to weld 1-2px fractures
    r = max(1, min(3, int(round(0.9 / px))))
    yy, xx = np.ogrid[-r:r + 1, -r:r + 1]
    disk = (xx * xx + yy * yy) <= (r * r)
    out = ndi.binary_closing(out, structure=disk)
    if water_mask is not None and water_mask.shape == out.shape:
        out &= ~water_mask
    return out, filled


# ------------------------------------------------------------------ Stage 2: Bridge Broken Road Connections

def _bridge_broken_gaps(
    road: np.ndarray,
    mpp: float,
    water_mask: Optional[np.ndarray] = None,
    osm_lines: Optional[np.ndarray] = None,
) -> tuple[np.ndarray, int]:
    """Reconnect roads broken by map labels, shadows, or low-zoom dropouts."""
    H, W = road.shape
    px = max(float(mpp), 1e-4)
    out = road.copy()
    dt = ndi.distance_transform_edt(out)
    sk = skeletonize(out).astype(np.uint8)
    kern = np.ones((3, 3), np.uint8)
    kern[1, 1] = 0
    deg = ndi.convolve(sk, kern, mode="constant") * sk

    im_draw = Image.fromarray((out.astype(np.uint8) * 255), mode="L")
    dr = ImageDraw.Draw(im_draw)
    bridged = 0
    margin_b = max(6, int(round(4.0 / px)))
    max_gap_px = int(round(14.0 / px))

    for (ey, ex) in list(zip(*np.nonzero(deg == 1))):
        if ey < margin_b or ex < margin_b or ey >= H - margin_b or ex >= W - margin_b:
            continue
        # Walk inward 4..10 m to find stable tangent pointing OUT of the broken end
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

        # Ray-cast forward from endpoint across the gap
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
        # Draw width-matched bridge capsule across the gap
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
    dt = ndi.distance_transform_edt(out)
    sk = skeletonize(out).astype(np.uint8)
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
        if hit_jn and branch_m < max(11.0, 1.85 * jn_w_m):
            for py, px_i in path:
                stub_mask[py, px_i] = True
            pruned += 1

    if pruned == 0:
        return out, 0

    kept_sk = (sk > 0) & ~stub_mask
    if not kept_sk.any():
        return out, 0

    # For every road pixel, compare distance to kept_sk vs stub_mask; drop pixels belonging
    # to the stub outside the main road's normal carriageway width.
    dist_kept, idx_kept = ndi.distance_transform_edt(~kept_sk, return_distances=True, return_indices=True)
    dist_stub = ndi.distance_transform_edt(~stub_mask)
    # Normal half-width of the nearest kept skeleton pixel (median-filtered along skeleton to ignore junction flare)
    kept_hw = dt[idx_kept[0], idx_kept[1]]
    kill = out & (dist_stub + 0.5 < dist_kept) & (dist_kept > kept_hw * 1.02 + 0.5)
    out = out & ~kill

    # Keep only components touching kept_sk (drops any orphaned tip left over)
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
) -> tuple[np.ndarray, int]:
    """
    Reconstruct every non-junction road stretch as a mathematically crisp, constant-width
    architectural ribbon (straight PCA lines on straight roads, Taubin-smoothed curves on
    curves, zero caterpillar waves, zero pinched label-bites) while preserving smooth
    rounded intersection patches.
    """
    from app import junctions as J

    H, W = road.shape
    px = max(float(mpp), 1e-4)
    gray = (road.astype(np.uint8) * 255)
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
        # Measure width along segment from distance transform, ignoring flares and pinched label-bites
        xi = np.clip(np.round(pts[:, 0]).astype(int), 0, W - 1)
        yi = np.clip(np.round(pts[:, 1]).astype(int), 0, H - 1)
        hw_raw = np.maximum(1.0, dt[yi, xi] - 0.25)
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
                        if 0 <= qx < W and 0 <= qy < H and road[qy, qx]:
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
            # Mark wide replacement corridor (with round caps) so wavy caterpillar fringe is completely replaced
            cor_w = max(9, int(round(hw_ref * 4.6)))
            cor_r = cor_w // 2
            rm_dr.line([(float(p[0]), float(p[1])) for p in pts_clean], fill=255, width=cor_w)
            for (ex_p, ey_p) in (pts_clean[0], pts_clean[-1]):
                rm_dr.ellipse((ex_p - cor_r, ey_p - cor_r, ex_p + cor_r, ey_p + cor_r), fill=255)
            rebuilt += 1

    # Preserve smoothed junction cores (where multiple ribbons meet) with filleted corners
    for j in junctions:
        cx, cy, r = float(j["cx"]), float(j["cy"]), float(j["r"])
        hw = float(j["hw"])
        # Extract the real road mask inside this junction disc, smooth its outline, and composite
        pad = int(math.ceil(r + hw + 4))
        x0, x1 = max(0, int(math.floor(cx - pad))), min(W, int(math.ceil(cx + pad)))
        y0, y1 = max(0, int(math.floor(cy - pad))), min(H, int(math.ceil(cy + pad)))
        if x1 <= x0 or y1 <= y0:
            continue
        yy, xx = np.ogrid[y0:y1, x0:x1]
        in_jn = ((xx - cx) ** 2 + (yy - cy) ** 2) <= ((r + 1.5) ** 2)
        sub = road[y0:y1, x0:x1] & in_jn
        if sub.any():
            # Gentle morphological open+close smooths jagged intersection fillet pixels
            sr = max(1, min(3, int(round(0.8 / px))))
            sy, sx = np.ogrid[-sr:sr + 1, -sr:sr + 1]
            sdisk = (sx * sx + sy * sy) <= (sr * sr)
            sub_sm = ndi.binary_closing(ndi.binary_opening(sub, structure=sdisk), structure=sdisk)
            sub_sm |= (sub & (((xx - cx) ** 2 + (yy - cy) ** 2) <= (hw * hw)))
            out_arr_sub = np.array(out_im.crop((x0, y0, x1, y1)))
            out_arr_sub[sub_sm] = 255
            out_im.paste(Image.fromarray(out_arr_sub, mode="L"), (x0, y0))

    ribbons = np.array(out_im) > 127
    replaced_zone = np.array(rebuilt_mask_im) > 127

    # Keep genuine un-rebuilt streets (e.g. roundabouts/alleys) outside replaced_zone,
    # dropping tiny fringe slivers left from wavy caterpillar bumps (< 24 m2).
    unrebuilt = road & ~replaced_zone
    if unrebuilt.any():
        ulab, un = ndi.label(unrebuilt)
        if un:
            min_un_px = max(12, int(round(24.0 / (px * px))))
            usz = np.bincount(ulab.ravel(), minlength=un + 1)
            ukeep = usz >= min_un_px
            ukeep[0] = False
            unrebuilt = ukeep[ulab]
    combined = ribbons | unrebuilt
    return combined, rebuilt


# ------------------------------------------------------------------ Stage 5: Architectural Contour Polish (Full-Res)

def _polish_contours_fullres(
    road_work: np.ndarray,
    target_shape: tuple[int, int],
    mpp_work: float,
) -> np.ndarray:
    """
    Trace contours on the working mask, preserve real corners (> 40 deg), snap straight
    stretches to exact mathematical line segments, Taubin-smooth curves, and scan-fill
    at FULL native target_shape so edges are razor-sharp with zero upscaling pixelation!
    """
    wH, wW = road_work.shape
    tH, tW = target_shape
    sx = float(tW) / max(1, wW)
    sy = float(tH) / max(1, wH)
    px = max(float(mpp_work), 1e-4)

    padded = np.pad(road_work.astype(np.float32), 1, mode="constant", constant_values=0.0)
    contours = find_contours(padded, 0.5)
    if not contours:
        return np.zeros((tH, tW), dtype=bool)

    step_px = max(1.0, 1.5 / px)
    tol_px = max(0.6, 0.85 / px)

    # Separate outer boundaries vs interior holes (by sampling inside the polygon)
    # Using even-odd XOR scanfill (same as coords.scanfill) handles arbitrary nested islands/holes!
    from app import coords as CO

    rings = []
    for c in contours:
        if len(c) < 6:
            continue
        pts = c - 1.0  # (row, col)
        ring = _resample_ring(pts, step_px)
        n = len(ring)
        if n < 6:
            continue
        # Detect genuine intersection corners (>= 52 deg over ~6 m chord) so jagged 20-45 deg notches are smoothed out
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

        # Smooth each stretch between corners, snapping near-straight stretches to exact lines
        out_ring = ring.copy()
        sig_c = max(2.5, 6.0 / max(step_px * px, 0.5))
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
                    if float(perp.max()) <= tol_px:
                        t = np.clip(((seg[:, 0] - p0[0]) * u[0] + (seg[:, 1] - p0[1]) * u[1]) / cl, 0.0, 1.0)
                        out_ring[ids] = p0[None, :] + t[:, None] * ch[None, :]
                        continue
                # Curved stretch: zero-shrinkage biharmonic spline removes 6-25 m jagged notches cleanly
                out_ring[ids] = RB._smooth_curve_zero_shrink(seg, sigma_samples=sig_c)
        else:
            # Closed loop with no sharp corners (e.g. roundabout): zero-shrink periodic Gaussian
            s1_r = ndi.gaussian_filter1d(ring[:, 0], sig_c, mode="wrap")
            s1_c = ndi.gaussian_filter1d(ring[:, 1], sig_c, mode="wrap")
            out_ring[:, 0] = s1_r + 0.85 * ndi.gaussian_filter1d(ring[:, 0] - s1_r, sig_c, mode="wrap")
            out_ring[:, 1] = s1_c + 0.85 * ndi.gaussian_filter1d(ring[:, 1] - s1_c, sig_c, mode="wrap")

        # Map (row, col) -> full-resolution (x, y)
        gx = np.clip(out_ring[:, 1] * sx, 0.0, float(tW - 1))
        gy = np.clip(out_ring[:, 0] * sy, 0.0, float(tH - 1))
        rings.append(np.column_stack([gx, gy]))

    if not rings:
        return np.zeros((tH, tW), dtype=bool)
    return CO.scanfill(rings, (tH, tW))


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
) -> tuple[np.ndarray, dict[str, Any]]:
    """
    AI Iterative Road Alpha Enhancement Loop.

    Takes a raw road alpha mask (H, W) uint8/bool and iteratively:
      1. Audits road quality (holes, stubs, width wobble, edge roughness, connectivity).
      2. Fills elongated swiss-cheese slits & map-label holes.
      3. Bridges broken road connections.
      4. Slices off knobby side-street stub warts.
      5. Reconstructs crisp constant-width road ribbons & filleted junctions.
      6. Polishes full-resolution architectural contours (straight lines + zero-shrink curves).
      7. Re-audits and loops until target_score or convergence, keeping the best pass.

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

    # Adaptive working resolution (<= 2000 px) preserves crisp detail even on 4K street maps
    work_scale = min(1.0, 2000.0 / max(H, W))
    wW = max(64, int(round(W * work_scale)))
    wH = max(64, int(round(H * work_scale)))
    px_work = px_orig / max(work_scale, 1e-6)

    if work_scale < 0.999:
        cur = np.array(
            Image.fromarray((road_orig.astype(np.uint8) * 255), mode="L").resize((wW, wH), Image.Resampling.BILINEAR)
        ) > 127
        wm_work = (
            np.array(Image.fromarray((water_mask.astype(np.uint8) * 255), mode="L").resize((wW, wH), Image.Resampling.NEAREST)) > 127
            if water_mask is not None and water_mask.shape == (H, W)
            else None
        )
        osm_work = (
            np.array(Image.fromarray((osm_lines.astype(np.uint8) * 255), mode="L").resize((wW, wH), Image.Resampling.NEAREST)) > 127
            if osm_lines is not None and osm_lines.shape == (H, W)
            else None
        )
    else:
        cur = road_orig.copy()
        wm_work = water_mask.copy() if (water_mask is not None and water_mask.shape == (H, W)) else None
        osm_work = osm_lines.copy() if (osm_lines is not None and osm_lines.shape == (H, W)) else None

    if wm_work is None and street_rgb is not None and street_rgb.ndim == 3:
        try:
            rgb_w = street_rgb
            if rgb_w.shape[:2] != (wH, wW):
                rgb_w = np.array(Image.fromarray(rgb_w).resize((wW, wH), Image.Resampling.BILINEAR))
            wm_det = RB.detect_water_mask(rgb_w, mpp=px_work)
            if wm_det.any():
                wm_work = wm_det
        except Exception:
            pass

    before_audit = audit_alpha_quality(cur, px_work, osm_lines=osm_work)
    if capture_cb is not None:
        capture_cb(0, cur.copy(), dict(before_audit, stage="before"))

    best_mask = cur.copy()
    best_audit = before_audit
    history = [dict(before_audit, iteration=0, actions=["initial_audit"])]

    for it in range(1, max(1, int(max_iters)) + 1):
        actions = []
        cand = cur.copy()

        # Pass action 1: fill swiss-cheese slits & map-label holes
        if best_audit["slit_holes"] > 0 or it == 1:
            cand, n_fill = _fill_slits_and_holes(cand, px_work, water_mask=wm_work)
            if n_fill > 0:
                actions.append(f"filled_{n_fill}_slits")

        # Pass action 2: bridge broken road connections
        if best_audit["broken_gaps"] > 0 or it == 1:
            cand, n_br = _bridge_broken_gaps(cand, px_work, water_mask=wm_work, osm_lines=osm_work)
            if n_br > 0:
                actions.append(f"bridged_{n_br}_gaps")

        # Pass action 3: slice off knobby side-stubs / dead-end warts
        if best_audit["stub_count"] > 0 or it <= 2:
            cand, n_st = _prune_side_stubs(cand, px_work)
            if n_st > 0:
                actions.append(f"pruned_{n_st}_stubs")

        # Pass action 4: architectural ribbon width stabilization & edge straightening
        if best_audit["width_score"] < 92.0 or best_audit["edge_score"] < 90.0 or it == 1:
            cand, n_rib = _reconstruct_smooth_ribbons(cand, px_work, straightness=straightness)
            if n_rib > 0:
                actions.append(f"rebuilt_{n_rib}_ribbons")

        # Pass action 5: contour polish on working grid
        cand = _polish_contours_fullres(cand, (wH, wW), px_work)
        actions.append("contour_polish")

        if wm_work is not None:
            cand &= ~wm_work

        audit = audit_alpha_quality(cand, px_work, osm_lines=osm_work)
        history.append(dict(audit, iteration=it, actions=actions))
        if capture_cb is not None:
            capture_cb(it, cand.copy(), dict(audit, stage=f"iter_{it}", actions=actions))

        if audit["quality_score"] >= best_audit["quality_score"]:
            best_mask = cand.copy()
            best_audit = audit
            cur = cand
        else:
            # No further gain on this pass — stop at best converged state
            break

        if best_audit["quality_score"] >= float(target_score):
            break
        if it >= 2 and (history[-1]["quality_score"] - history[-2]["quality_score"]) < 0.6:
            break

    # Final full-resolution crisp vector contour scan-fill (zero upscaling jaggedness!)
    final_full = _polish_contours_fullres(best_mask, (H, W), px_work)
    if water_mask is not None and water_mask.shape == (H, W):
        final_full &= ~water_mask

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
    }
    return final_full, report
