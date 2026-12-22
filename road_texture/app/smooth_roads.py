"""Smooth centerline, straight-line snapping, thin-road recovery & locked markings (v2).

Fixes:
  1. Faint 1–3 px roads broken or vanished -> hysteresis alpha binarization +
     tubular ridge rescue + lower min_width_m (1.5 m) + collinear gap bridging.
  2. Diamond flares at thin-road crossings -> junction-masked EDT sampling +
     outlier flare clamping (1.35x street median) + crisp rounded junction caps.
  3. Straight highways & lane markings wobbling -> corner-preserving split +
     PCA Total Least Squares straight-line snapping + non-shrinking Taubin smoothing.
  4. Markings drifting off straight roads -> edge lines, lane dashes, raised median,
     and lamp posts all generated directly from the regularized centerline frames.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple

import numpy as np
from scipy import ndimage

try:
    from skimage.morphology import skeletonize as _sk_skeletonize
except Exception:
    _sk_skeletonize = None


_NEIGHBORS_8 = [
    (-1, -1), (-1, 0), (-1, 1),
    (0, -1),           (0, 1),
    (1, -1),  (1, 0),  (1, 1),
]


@dataclass
class SmoothOptions:
    alpha_thresh: float = 0.24            # strong road threshold
    alpha_weak_thresh: float = 0.07       # weak threshold for hysteresis thin-road rescue
    thin_road_rescue: bool = True         # keep faint connected thin roads + ridge boost
    curve_smooth: float = 85.0            # 0..100
    width_mode: str = "per_street_avg"    # 'per_street_avg' | 'tapered' | 'mask'
    curve_step_m: float = 1.5
    curve_min_len_m: float = 12.0
    line_snap_tol_m: float = 1.2          # PCA straight-line snap tolerance (metres)
    corner_angle_deg: float = 22.0        # turns above this stay corners
    gap_bridge_m: float = 28.0            # max distance to reconnect collinear broken stubs
    gap_bridge_angle_deg: float = 20.0    # max heading mismatch for bridging
    flare_clamp: bool = True              # remove diamond spikes at thin-road intersections
    flare_clamp_ratio: float = 1.35       # max ratio above trimmed median width
    marking_lock_centerline: bool = True  # generate markings/median strictly from smooth centerline
    roundabout_fit: bool = True
    straightness: float = 100.0           # 0..100
    min_width_m: float = 1.5              # lowered from 2.6 so narrow port/yard lanes survive
    max_width_m: float = 36.0
    min_blob_area_m2: float = 12.0
    close_radius_m: float = 1.0
    lamp_spacing_m: float = 28.0
    lamp_offset_m: float = 1.2
    tile_m: float = 6.0


@dataclass
class SmoothStreet:
    id: int
    centerline_m: np.ndarray              # (N, 2) float64 [x, z]
    widths_m: np.ndarray                  # (N,)   float64
    avg_width_m: float
    is_closed: bool = False
    is_roundabout: bool = False
    is_straight: bool = False
    tangents: np.ndarray = field(default_factory=lambda: np.zeros((0, 2)))
    normals: np.ndarray = field(default_factory=lambda: np.zeros((0, 2)))
    left_edge_m: np.ndarray = field(default_factory=lambda: np.zeros((0, 2)))
    right_edge_m: np.ndarray = field(default_factory=lambda: np.zeros((0, 2)))
    lamps_m: List[Tuple[float, float, float, float]] = field(default_factory=list)  # (x, z, nx, nz)


@dataclass
class RoadNetwork:
    streets: List[SmoothStreet]
    junctions: List[Tuple[float, float, float]]  # (x, z, radius_m)


# ------------------------------------------------------------------ 1. Hysteresis + Thin-Road Rescue

def _skeletonize_binary(mask: np.ndarray) -> np.ndarray:
    if _sk_skeletonize is not None:
        return _sk_skeletonize(mask).astype(bool)
    img = mask.astype(np.uint8).copy()
    padded = np.pad(img, 1, mode="constant")
    changed = True
    iters = 0
    while changed and iters < 64:
        changed = False
        iters += 1
        for step in (0, 1):
            p2 = padded[:-2, 1:-1]
            p3 = padded[:-2, 2:]
            p4 = padded[1:-1, 2:]
            p5 = padded[2:, 2:]
            p6 = padded[2:, 1:-1]
            p7 = padded[2:, :-2]
            p8 = padded[1:-1, :-2]
            p9 = padded[:-2, :-2]
            nb = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9
            tr = (
                ((p2 == 0) & (p3 == 1)).astype(np.uint8)
                + ((p3 == 0) & (p4 == 1)).astype(np.uint8)
                + ((p4 == 0) & (p5 == 1)).astype(np.uint8)
                + ((p5 == 0) & (p6 == 1)).astype(np.uint8)
                + ((p6 == 0) & (p7 == 1)).astype(np.uint8)
                + ((p7 == 0) & (p8 == 1)).astype(np.uint8)
                + ((p8 == 0) & (p9 == 1)).astype(np.uint8)
                + ((p9 == 0) & (p2 == 1)).astype(np.uint8)
            )
            center = padded[1:-1, 1:-1]
            if step == 0:
                cond = (p2 * p4 * p6 == 0) & (p4 * p6 * p8 == 0)
            else:
                cond = (p2 * p4 * p8 == 0) & (p2 * p6 * p8 == 0)
            rem = (center == 1) & (nb >= 2) & (nb <= 6) & (tr == 1) & cond
            if np.any(rem):
                padded[1:-1, 1:-1][rem] = 0
                changed = True
    return padded[1:-1, 1:-1].astype(bool)


def _hysteresis_mask(alpha_norm: np.ndarray, strong_t: float, weak_t: float) -> np.ndarray:
    """Keep weak faint road pixels whenever they connect to strong road pixels."""
    strong = alpha_norm >= strong_t
    weak = alpha_norm >= min(weak_t, strong_t)
    if not np.any(strong):
        return weak
    lbl, n = ndimage.label(weak, structure=np.ones((3, 3), dtype=int))
    if n == 0:
        return strong
    keep_labels = np.unique(lbl[strong])
    keep = np.zeros(n + 1, dtype=bool)
    keep[keep_labels] = True
    keep[0] = False
    return keep[lbl]


def _rescue_thin_ridges(alpha_norm: np.ndarray, base_mask: np.ndarray, weak_t: float) -> np.ndarray:
    """Rescue faint continuous horizontal/vertical/diagonal 1–3 px lines via directional max-min."""
    rescued = base_mask.copy()
    soft = alpha_norm >= weak_t
    if not np.any(soft):
        return rescued
    # Keep elongated 1D line segments >= 9 px long even when faint (e.g., yard/port cross-roads)
    kernels = [
        np.ones((1, 9), dtype=bool),
        np.ones((9, 1), dtype=bool),
        np.eye(9, dtype=bool),
        np.fliplr(np.eye(9, dtype=bool)),
    ]
    for k in kernels:
        opened = ndimage.binary_opening(soft, structure=k)
        rescued |= opened
    return rescued


def clean_alpha_mask(alpha: np.ndarray, m_per_px: float, opts: SmoothOptions) -> np.ndarray:
    a = alpha.astype(np.float32)
    if a.size == 0:
        return np.zeros_like(alpha, dtype=bool)
    if a.max() > 1.0:
        a /= 255.0

    if opts.thin_road_rescue:
        mask = _hysteresis_mask(a, opts.alpha_thresh, opts.alpha_weak_thresh)
        mask = _rescue_thin_ridges(a, mask, opts.alpha_weak_thresh)
    else:
        mask = a >= opts.alpha_thresh

    # Gentle closing (smaller max radius so parallel thin roads don't fuse together!)
    r_px = max(1, min(3, int(round(opts.close_radius_m / max(m_per_px, 1e-4)))))
    yy, xx = np.ogrid[-r_px:r_px + 1, -r_px:r_px + 1]
    struct = (xx * xx + yy * yy) <= r_px * r_px
    mask = ndimage.binary_closing(mask, structure=struct)

    # Remove only truly tiny isolated speckles
    lbl, n = ndimage.label(mask, structure=np.ones((3, 3), dtype=int))
    if n > 0:
        min_px = max(3, int(round(opts.min_blob_area_m2 / max(m_per_px * m_per_px, 1e-6))))
        counts = np.bincount(lbl.ravel())
        keep = counts >= min_px
        keep[0] = False
        mask = keep[lbl]
    return mask


# ------------------------------------------------------------------ 2. Geometry & Straight-Line Snapping

def _polyline_length(pts: np.ndarray) -> float:
    if len(pts) < 2:
        return 0.0
    return float(np.sum(np.linalg.norm(np.diff(pts, axis=0), axis=1)))


def _resample_arc(pts: np.ndarray, step_m: float, closed: bool = False) -> np.ndarray:
    if len(pts) < 2:
        return pts.copy()
    work = np.vstack([pts, pts[0]]) if closed and np.linalg.norm(pts[0] - pts[-1]) > 1e-5 else pts
    seg = np.linalg.norm(np.diff(work, axis=0), axis=1)
    s = np.concatenate([[0.0], np.cumsum(seg)])
    total = s[-1]
    if total < 1e-5:
        return pts[:1].copy()
    n = max(3 if closed else 2, int(round(total / max(step_m, 0.25))) + (0 if closed else 1))
    s_new = np.linspace(0.0, total, n, endpoint=not closed)
    return np.column_stack([np.interp(s_new, s, work[:, 0]), np.interp(s_new, s, work[:, 1])])


def _fit_pca_line(pts: np.ndarray) -> Tuple[np.ndarray, np.ndarray, float]:
    """Orthogonal Total Least Squares (PCA) line fit. Returns (origin, unit_dir, max_perp_dist)."""
    mean = np.mean(pts, axis=0)
    centered = pts - mean
    if len(pts) < 2:
        return mean, np.array([1.0, 0.0]), 0.0
    cov = np.cov(centered.T)
    if cov.ndim == 0:
        return mean, np.array([1.0, 0.0]), 0.0
    eigvals, eigvecs = np.linalg.eigh(cov)
    direction = eigvecs[:, int(np.argmax(eigvals))]
    span = pts[-1] - pts[0]
    if float(np.dot(direction, span)) < 0:
        direction = -direction
    direction = direction / max(float(np.linalg.norm(direction)), 1e-8)
    normal = np.array([-direction[1], direction[0]])
    dists = np.abs(centered @ normal)
    return mean, direction, float(np.max(dists))


def _project_onto_line(pts: np.ndarray, origin: np.ndarray, direction: np.ndarray) -> np.ndarray:
    t = (pts - origin) @ direction
    t0, t1 = float(t[0]), float(t[-1])
    if abs(t1 - t0) > 1e-6:
        ts = np.linspace(t0, t1, len(pts))
    else:
        ts = t
    return origin[None, :] + ts[:, None] * direction[None, :]


def _find_corner_indices(pts: np.ndarray, corner_angle_deg: float, window: int = 3) -> List[int]:
    """Find true turn indices using chord angle over a smoothed window so pixel noise never triggers."""
    n = len(pts)
    if n < window * 2 + 1:
        return []
    cos_thresh = math.cos(math.radians(corner_angle_deg))
    angles = np.zeros(n, dtype=np.float64)
    for i in range(window, n - window):
        v1 = pts[i] - pts[i - window]
        v2 = pts[i + window] - pts[i]
        l1 = float(np.linalg.norm(v1))
        l2 = float(np.linalg.norm(v2))
        if l1 < 1e-4 or l2 < 1e-4:
            continue
        c = max(-1.0, min(1.0, float(np.dot(v1, v2) / (l1 * l2))))
        if c < cos_thresh:
            angles[i] = math.acos(c)
    corners = []
    for i in range(window, n - window):
        if angles[i] <= 0:
            continue
        lo = max(0, i - window * 2)
        hi = min(n, i + window * 2 + 1)
        if angles[i] >= np.max(angles[lo:hi]):
            if not corners or i - corners[-1] >= window * 2:
                corners.append(i)
    return corners


def _taubin_smooth(pts: np.ndarray, iterations: int, closed: bool = False,
                   lam: float = 0.5, mu: float = -0.53) -> np.ndarray:
    """Low-pass smoothing without curve shrinkage (preserves corner/arc radii)."""
    p = pts.copy().astype(np.float64)
    n = len(p)
    if n < 3 or iterations <= 0:
        return p

    def _step(arr: np.ndarray, factor: float) -> np.ndarray:
        out = arr.copy()
        if closed:
            lap = 0.5 * (np.roll(arr, 1, axis=0) + np.roll(arr, -1, axis=0)) - arr
            out = arr + factor * lap
        else:
            lap = 0.5 * (arr[:-2] + arr[2:]) - arr[1:-1]
            out[1:-1] = arr[1:-1] + factor * lap
        return out

    for _ in range(iterations):
        p = _step(p, lam)
        p = _step(p, mu)
    return p


def _catmull_rom_chain(pts: np.ndarray, step_m: float, closed: bool = False) -> np.ndarray:
    n = len(pts)
    if n < 3:
        return _resample_arc(pts, step_m, closed=closed)

    def _interp_seg(p0, p1, p2, p3, samples=8):
        def tj(ti, pi, pj):
            return ti + max(float(np.linalg.norm(pj - pi)) ** 0.5, 1e-4)

        t0 = 0.0
        t1 = tj(t0, p0, p1)
        t2 = tj(t1, p1, p2)
        t3 = tj(t2, p2, p3)
        ts = np.linspace(t1, t2, samples, endpoint=False)[:, None]
        A1 = ((t1 - ts) / (t1 - t0)) * p0 + ((ts - t0) / (t1 - t0)) * p1
        A2 = ((t2 - ts) / (t2 - t1)) * p1 + ((ts - t1) / (t2 - t1)) * p2
        A3 = ((t3 - ts) / (t3 - t2)) * p2 + ((ts - t2) / (t3 - t2)) * p3
        B1 = ((t2 - ts) / (t2 - t0)) * A1 + ((ts - t0) / (t2 - t0)) * A2
        B2 = ((t3 - ts) / (t3 - t1)) * A2 + ((ts - t1) / (t3 - t1)) * A3
        return ((t2 - ts) / (t2 - t1)) * B1 + ((ts - t1) / (t2 - t1)) * B2

    out = []
    if closed:
        for i in range(n):
            seg_len = float(np.linalg.norm(pts[(i + 1) % n] - pts[i]))
            k = max(2, min(16, int(math.ceil(seg_len / max(step_m * 0.5, 0.25)))))
            out.append(_interp_seg(pts[(i - 1) % n], pts[i], pts[(i + 1) % n], pts[(i + 2) % n], k))
    else:
        for i in range(n - 1):
            p0 = pts[i - 1] if i > 0 else (2.0 * pts[0] - pts[1])
            p1 = pts[i]
            p2 = pts[i + 1]
            p3 = pts[i + 2] if i + 2 < n else (2.0 * pts[-1] - pts[-2])
            seg_len = float(np.linalg.norm(p2 - p1))
            k = max(2, min(16, int(math.ceil(seg_len / max(step_m * 0.5, 0.25)))))
            out.append(_interp_seg(p0, p1, p2, p3, k))
        out.append(pts[-1:])
    return _resample_arc(np.vstack(out), step_m, closed=closed)


def regularize_centerline(pts: np.ndarray, avg_w: float, is_closed: bool, opts: SmoothOptions) -> Tuple[np.ndarray, bool]:
    """Snap near-straight runs onto exact PCA lines; smooth true curves with Taubin + spline.

    Returns (regularized_pts, is_fully_straight).
    """
    smooth_iters = int(round((np.clip(opts.curve_smooth, 0.0, 100.0) / 100.0) * 16))
    snap_tol = max(opts.line_snap_tol_m, 0.10 * avg_w) if opts.line_snap_tol_m > 0 else 0.0

    # 1. Closed loops use Taubin + Catmull-Rom
    if is_closed:
        coarse = _resample_arc(pts, max(2.0, opts.curve_step_m * 1.8), closed=True)
        sm = _taubin_smooth(coarse, smooth_iters, closed=True)
        return _catmull_rom_chain(sm, opts.curve_step_m, closed=True), False

    # 2. Check if the ENTIRE open road is essentially a single straight highway/lane
    work = _resample_arc(pts, max(2.0, opts.curve_step_m * 1.8), closed=False)
    if snap_tol > 0 and len(work) >= 2:
        origin, direction, max_dev = _fit_pca_line(work)
        if max_dev <= snap_tol:
            p0 = origin + float(np.dot(work[0] - origin, direction)) * direction
            p1 = origin + float(np.dot(work[-1] - origin, direction)) * direction
            return _resample_arc(np.vstack([p0, p1]), opts.curve_step_m, closed=False), True

    # 3. Otherwise split at real corners and straighten every near-straight span independently
    corners = _find_corner_indices(work, opts.corner_angle_deg, window=max(2, int(round(8.0 / max(opts.curve_step_m * 1.8, 1.0)))))
    breaks = [0] + corners + [len(work) - 1]
    spans: List[np.ndarray] = []

    for a, b in zip(breaks[:-1], breaks[1:]):
        seg = work[a:b + 1]
        if len(seg) < 2:
            continue
        if snap_tol > 0:
            origin, direction, max_dev = _fit_pca_line(seg)
            if max_dev <= snap_tol:
                snapped = _project_onto_line(seg, origin, direction)
                p0 = snapped[0] if a == 0 else seg[0]
                p1 = snapped[-1] if b == len(work) - 1 else seg[-1]
                spans.append(_resample_arc(np.vstack([p0, p1]), opts.curve_step_m, closed=False))
                continue
        sm = _taubin_smooth(seg, smooth_iters, closed=False)
        spans.append(_catmull_rom_chain(sm, opts.curve_step_m, closed=False))

    if not spans:
        return work, False
    out = [spans[0]]
    for sp in spans[1:]:
        out.append(sp[1:] if len(sp) > 1 else sp)
    return np.vstack(out), False


def _fit_circle_kasa(pts: np.ndarray) -> Optional[Tuple[float, float, float, float]]:
    if len(pts) < 12:
        return None
    x, z = pts[:, 0], pts[:, 1]
    A = np.column_stack([2.0 * x, 2.0 * z, np.ones_like(x)])
    b = x * x + z * z
    try:
        sol, _, _, _ = np.linalg.lstsq(A, b, rcond=None)
    except np.linalg.LinAlgError:
        return None
    cx, cz, c = sol
    r2 = c + cx * cx + cz * cz
    if r2 <= 0:
        return None
    r = math.sqrt(r2)
    dists = np.sqrt((x - cx) ** 2 + (z - cz) ** 2)
    rmse = float(np.sqrt(np.mean((dists - r) ** 2)))
    return float(cx), float(cz), r, rmse / max(r, 1e-4)


# ------------------------------------------------------------------ 3. Junction-Masked Flare-Free Widths

def _robust_width_no_flares(raw_w: np.ndarray, near_junc: np.ndarray, opts: SmoothOptions) -> float:
    """Estimate street width ignoring crossing/diamond flares and end spikes."""
    if len(raw_w) == 0:
        return opts.min_width_m
    if opts.flare_clamp and len(near_junc) == len(raw_w):
        core = raw_w[~near_junc]
        if len(core) < 3:
            core = raw_w
    else:
        core = raw_w

    if len(core) >= 10:
        k = max(1, int(len(core) * 0.15))
        core = core[k:-k]

    med = float(np.median(core))
    if opts.flare_clamp:
        core = core[core <= med * opts.flare_clamp_ratio]
        if len(core) == 0:
            core = np.array([med])

    q25, q75 = np.percentile(core, [25, 75])
    trimmed = core[(core >= q25) & (core <= q75)]
    val = float(np.mean(trimmed)) if len(trimmed) else med
    return float(np.clip(val, opts.min_width_m, opts.max_width_m))


# ------------------------------------------------------------------ 4. Skeleton Graph + Collinear Gap Bridging

def _extract_chains(skel: np.ndarray, dist_px: np.ndarray, m_per_px: float,
                    origin_xz: Tuple[float, float]):
    H, W = skel.shape
    ys, xs = np.nonzero(skel)
    if len(ys) == 0:
        return [], []

    kernel = np.array([[1, 1, 1], [1, 0, 1], [1, 1, 1]], dtype=np.uint8)
    deg = ndimage.convolve(skel.astype(np.uint8), kernel, mode="constant") * skel.astype(np.uint8)
    junc_mask = deg >= 3
    j_lbl, n_junc = ndimage.label(junc_mask, structure=np.ones((3, 3), dtype=int))
    junc_zone = ndimage.binary_dilation(junc_mask, iterations=max(2, int(round(3.0 / max(m_per_px, 0.2)))))

    nodes: List[Tuple[float, float]] = []
    node_radius_m: List[float] = []
    ox, oz = origin_xz
    for nid in range(1, n_junc + 1):
        jy, jx = np.nonzero(j_lbl == nid)
        nodes.append((ox + float(np.mean(jx)) * m_per_px, oz + float(np.mean(jy)) * m_per_px))
        node_radius_m.append(float(np.median(dist_px[jy, jx]) * m_per_px))

    def _px_to_xz(y: int, x: int) -> Tuple[float, float]:
        return (ox + x * m_per_px, oz + y * m_per_px)

    visited = np.zeros_like(skel, dtype=bool)
    chains = []

    def _neighbors(y: int, x: int):
        for dy, dx in _NEIGHBORS_8:
            ny, nx = y + dy, x + dx
            if 0 <= ny < H and 0 <= nx < W and skel[ny, nx]:
                yield ny, nx

    def _trace_from(sy: int, sx: int, py: int, px: int, start_nid: int):
        pts = [_px_to_xz(sy, sx)]
        ws = [float(2.0 * dist_px[sy, sx] * m_per_px)]
        nj = [bool(junc_zone[sy, sx])]
        cy, cx = sy, sx
        end_nid = -1
        while True:
            if j_lbl[cy, cx] > 0 and (cy, cx) != (sy, sx):
                end_nid = int(j_lbl[cy, cx]) - 1
                break
            visited[cy, cx] = True
            cand = [(ny, nx) for ny, nx in _neighbors(cy, cx)
                    if (ny, nx) != (py, px) and (not visited[ny, nx] or j_lbl[ny, nx] > 0)]
            if not cand:
                break
            cand.sort(key=lambda p: (j_lbl[p[0], p[1]] > 0, (p[0] - cy) ** 2 + (p[1] - cx) ** 2))
            ny, nx = cand[0]
            py, px = cy, cx
            cy, cx = ny, nx
            pts.append(_px_to_xz(cy, cx))
            ws.append(float(2.0 * dist_px[cy, cx] * m_per_px))
            nj.append(bool(junc_zone[cy, cx]))
            if j_lbl[cy, cx] > 0:
                end_nid = int(j_lbl[cy, cx]) - 1
                break
        if len(pts) >= 2:
            if start_nid >= 0:
                pts[0] = nodes[start_nid]
            if end_nid >= 0:
                pts[-1] = nodes[end_nid]
            chains.append({
                "pts": np.array(pts, dtype=np.float64),
                "ws": np.array(ws, dtype=np.float64),
                "nj": np.array(nj, dtype=bool),
                "closed": False,
                "n0": start_nid,
                "n1": end_nid,
            })

    for nid in range(1, n_junc + 1):
        jy, jx = np.nonzero(j_lbl == nid)
        for sy, sx in zip(jy, jx):
            for ny, nx in _neighbors(int(sy), int(sx)):
                if j_lbl[ny, nx] == 0 and not visited[ny, nx]:
                    _trace_from(ny, nx, int(sy), int(sx), nid - 1)

    end_ys, end_xs = np.nonzero(deg == 1)
    for sy, sx in zip(end_ys, end_xs):
        if not visited[sy, sx] and j_lbl[sy, sx] == 0:
            _trace_from(int(sy), int(sx), -1, -1, -1)

    rem_ys, rem_xs = np.nonzero(skel & ~visited & (j_lbl == 0))
    for sy, sx in zip(rem_ys, rem_xs):
        if visited[sy, sx]:
            continue
        pts, ws, nj = [], [], []
        cy, cx = int(sy), int(sx)
        py, px = -1, -1
        while True:
            visited[cy, cx] = True
            pts.append(_px_to_xz(cy, cx))
            ws.append(float(2.0 * dist_px[cy, cx] * m_per_px))
            nj.append(bool(junc_zone[cy, cx]))
            cand = [(ny, nx) for ny, nx in _neighbors(cy, cx) if (ny, nx) != (py, px) and not visited[ny, nx]]
            if not cand:
                break
            py, px = cy, cx
            cy, cx = cand[0]
        if len(pts) >= 6:
            chains.append({
                "pts": np.array(pts, dtype=np.float64),
                "ws": np.array(ws, dtype=np.float64),
                "nj": np.array(nj, dtype=bool),
                "closed": True,
                "n0": -1,
                "n1": -1,
            })

    junctions = [(nodes[i][0], nodes[i][1], node_radius_m[i]) for i in range(len(nodes))]
    return chains, junctions


def _endpoint_tangent(pts: np.ndarray, at_end: bool, sample_m: float = 12.0) -> np.ndarray:
    """Outward-pointing unit tangent at start (at_end=False) or end (at_end=True)."""
    if len(pts) < 2:
        return np.array([1.0, 0.0])
    if at_end:
        acc = 0.0
        j = len(pts) - 1
        while j > 0 and acc < sample_m:
            acc += float(np.linalg.norm(pts[j] - pts[j - 1]))
            j -= 1
        v = pts[-1] - pts[j]
    else:
        acc = 0.0
        j = 0
        while j + 1 < len(pts) and acc < sample_m:
            acc += float(np.linalg.norm(pts[j + 1] - pts[j]))
            j += 1
        v = pts[0] - pts[j]
    L = float(np.linalg.norm(v))
    return v / L if L > 1e-6 else np.array([1.0, 0.0])


def bridge_collinear_gaps(chains: List[Dict], opts: SmoothOptions) -> List[Dict]:
    """Reconnect facing degree-1 thin-road stubs separated by vanished cross-streets or gaps."""
    if opts.gap_bridge_m <= 0 or len(chains) < 2:
        return chains
    cos_ang = math.cos(math.radians(opts.gap_bridge_angle_deg))
    merged = True
    while merged:
        merged = False
        best = None
        best_score = 1e18
        for i in range(len(chains)):
            ci = chains[i]
            if ci["closed"] or len(ci["pts"]) < 2:
                continue
            wi = float(np.median(ci["ws"])) if len(ci["ws"]) else opts.min_width_m
            for ei in (0, 1):
                if (ei == 0 and ci["n0"] >= 0) or (ei == 1 and ci["n1"] >= 0):
                    continue
                pi = ci["pts"][0 if ei == 0 else -1]
                ti = _endpoint_tangent(ci["pts"], at_end=(ei == 1))
                for j in range(i + 1, len(chains)):
                    cj = chains[j]
                    if cj["closed"] or len(cj["pts"]) < 2:
                        continue
                    wj = float(np.median(cj["ws"])) if len(cj["ws"]) else opts.min_width_m
                    if max(wi, wj) > max(2.2 * min(wi, wj), min(wi, wj) + 3.0):
                        continue
                    for ej in (0, 1):
                        if (ej == 0 and cj["n0"] >= 0) or (ej == 1 and cj["n1"] >= 0):
                            continue
                        pj = cj["pts"][0 if ej == 0 else -1]
                        vec = pj - pi
                        dist = float(np.linalg.norm(vec))
                        if dist < 0.2 or dist > opts.gap_bridge_m:
                            continue
                        u = vec / dist
                        tj = _endpoint_tangent(cj["pts"], at_end=(ej == 1))
                        if float(np.dot(ti, u)) < cos_ang or float(np.dot(tj, -u)) < cos_ang:
                            continue
                        lat = max(abs(float(ti[0] * vec[1] - ti[1] * vec[0])),
                                  abs(float(tj[0] * vec[1] - tj[1] * vec[0])))
                        max_lat = max(2.5, max(wi, wj) * 0.9)
                        if lat > max_lat:
                            continue
                        score = dist + lat * 2.0
                        if score < best_score:
                            best_score = score
                            best = (i, ei, j, ej)
        if best is not None:
            i, ei, j, ej = best
            ci, cj = chains[i], chains[j]
            pi_pts, pi_ws, pi_nj = ci["pts"], ci["ws"], ci["nj"]
            pj_pts, pj_ws, pj_nj = cj["pts"], cj["ws"], cj["nj"]
            n0_out, n1_out = ci["n0"], ci["n1"]
            if ei == 0:
                pi_pts, pi_ws, pi_nj = pi_pts[::-1], pi_ws[::-1], pi_nj[::-1]
                n0_out = ci["n1"]
            if ej == 1:
                pj_pts, pj_ws, pj_nj = pj_pts[::-1], pj_ws[::-1], pj_nj[::-1]
                n1_out = cj["n0"]
            else:
                n1_out = cj["n1"]
            chains[i] = {
                "pts": np.vstack([pi_pts, pj_pts]),
                "ws": np.concatenate([pi_ws, pj_ws]),
                "nj": np.concatenate([pi_nj, pj_nj]),
                "closed": False,
                "n0": n0_out,
                "n1": n1_out,
            }
            chains.pop(j)
            merged = True
    return chains


# ------------------------------------------------------------------ 5. Frames, Network & Locked Markings

def _compute_frames(pts: np.ndarray, closed: bool) -> Tuple[np.ndarray, np.ndarray]:
    n = len(pts)
    if closed:
        t = np.roll(pts, -1, axis=0) - np.roll(pts, 1, axis=0)
    else:
        t = np.zeros_like(pts)
        t[0] = pts[1] - pts[0]
        t[-1] = pts[-1] - pts[-2]
        if n > 2:
            t[1:-1] = pts[2:] - pts[:-2]
    lens = np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-6)
    tangents = t / lens
    normals = np.column_stack([-tangents[:, 1], tangents[:, 0]])
    return tangents, normals


def extract_smooth_network(
    alpha: np.ndarray,
    m_per_px: float,
    opts: Optional[SmoothOptions] = None,
    origin_xz: Tuple[float, float] = (0.0, 0.0),
) -> RoadNetwork:
    opts = opts or SmoothOptions()
    mask = clean_alpha_mask(alpha, m_per_px, opts)
    dist_px = ndimage.distance_transform_edt(mask)
    skel = _skeletonize_binary(mask)
    raw_chains, raw_junctions = _extract_chains(skel, dist_px, m_per_px, origin_xz)
    raw_chains = bridge_collinear_gaps(raw_chains, opts)

    straight_blend = float(np.clip(opts.straightness, 0.0, 100.0) / 100.0)
    streets: List[SmoothStreet] = []
    used_nodes = set()

    for idx, ch in enumerate(raw_chains):
        pts, raw_w, nj = ch["pts"], ch["ws"], ch["nj"]
        is_closed, n0, n1 = ch["closed"], ch["n0"], ch["n1"]
        length = _polyline_length(pts)
        avg_w = _robust_width_no_flares(raw_w, nj, opts)
        is_spur = (n0 >= 0) ^ (n1 >= 0)
        min_keep = max(opts.curve_min_len_m * 0.45, 2.0 * avg_w) if is_spur else opts.curve_min_len_m
        if length < min_keep:
            continue

        is_roundabout = False
        is_straight = False
        center = None
        if is_closed and opts.roundabout_fit:
            fit = _fit_circle_kasa(pts)
            if fit is not None:
                cx, cz, r, rel_err = fit
                if r >= 4.0 and rel_err < 0.14:
                    is_roundabout = True
                    n_seg = max(24, int(round((2.0 * math.pi * r) / max(opts.curve_step_m, 0.5))))
                    ang = np.linspace(0.0, 2.0 * math.pi, n_seg, endpoint=False)
                    center = np.column_stack([cx + r * np.cos(ang), cz + r * np.sin(ang)])

        if center is None:
            center, is_straight = regularize_centerline(pts, avg_w, is_closed, opts)

        if opts.width_mode == "per_street_avg" or is_roundabout or is_straight:
            widths = np.full(len(center), avg_w, dtype=np.float64)
        else:
            s_old = np.linspace(0.0, 1.0, len(raw_w))
            s_new = np.linspace(0.0, 1.0, len(center))
            local_w = np.interp(s_new, s_old, raw_w)
            if opts.flare_clamp:
                local_w = np.clip(local_w, avg_w * 0.78, avg_w * opts.flare_clamp_ratio)
            if opts.width_mode == "tapered":
                sigma = max(1.0, (opts.curve_smooth / 100.0) * 6.0)
                local_w = ndimage.gaussian_filter1d(local_w, sigma=sigma, mode="wrap" if is_closed else "nearest")
            widths = (1.0 - straight_blend) * local_w + straight_blend * avg_w
            widths = np.clip(widths, opts.min_width_m, opts.max_width_m)

        tangents, normals = _compute_frames(center, is_closed)
        half_w = (widths * 0.5)[:, None]
        left_edge = center + half_w * normals
        right_edge = center - half_w * normals

        lamps: List[Tuple[float, float, float, float]] = []
        if opts.lamp_spacing_m > 0 and length >= opts.lamp_spacing_m * 0.8:
            acc = 0.0
            nxt = opts.lamp_spacing_m * 0.5
            for i in range(1, len(center)):
                acc += float(np.linalg.norm(center[i] - center[i - 1]))
                if acc >= nxt:
                    off = widths[i] * 0.5 + opts.lamp_offset_m
                    nx, nz = float(normals[i, 0]), float(normals[i, 1])
                    lamps.append((float(center[i, 0] + nx * off), float(center[i, 1] + nz * off), -nx, -nz))
                    lamps.append((float(center[i, 0] - nx * off), float(center[i, 1] - nz * off), nx, nz))
                    nxt += opts.lamp_spacing_m

        if n0 >= 0:
            used_nodes.add(n0)
        if n1 >= 0:
            used_nodes.add(n1)

        streets.append(SmoothStreet(
            id=idx,
            centerline_m=center,
            widths_m=widths,
            avg_width_m=avg_w,
            is_closed=is_closed,
            is_roundabout=is_roundabout,
            is_straight=is_straight,
            tangents=tangents,
            normals=normals,
            left_edge_m=left_edge,
            right_edge_m=right_edge,
            lamps_m=lamps,
        ))

    active_juncs = []
    for nid in sorted(used_nodes):
        jx, jz, jr = raw_junctions[nid]
        widths_at_node = [
            s.avg_width_m for s in streets
            if np.linalg.norm(s.centerline_m[0] - [jx, jz]) < 1.5
            or np.linalg.norm(s.centerline_m[-1] - [jx, jz]) < 1.5
        ]
        if widths_at_node:
            cap_r = max(widths_at_node) * 0.51
        else:
            cap_r = min(jr, 3.0)
        active_juncs.append((jx, jz, float(cap_r)))

    return RoadNetwork(streets=streets, junctions=active_juncs)


def build_locked_markings(
    street: SmoothStreet,
    dash_len_m: float = 3.0,
    gap_len_m: float = 5.0,
    edge_inset_m: float = 0.45,
    stripe_w_m: float = 0.14,
    median_w_m: float = 1.0,
    lane_w_m: float = 3.2,
) -> Dict[str, List[Tuple[np.ndarray, np.ndarray]]]:
    """Generate edge lines, lane dashes, and raised median strips STRICTLY parallel
    to the regularized centerline frames so straight highways never show wavy markings.
    """
    c, n = street.centerline_m, street.normals
    w = street.avg_width_m
    hw = w * 0.5
    out: Dict[str, List[Tuple[np.ndarray, np.ndarray]]] = {
        "edge_lines": [],
        "lane_dashes": [],
        "median_strip": [],
    }
    if len(c) < 2 or w < 3.0:
        return out

    seg = np.linalg.norm(np.diff(c, axis=0), axis=1)
    s_arr = np.concatenate([[0.0], np.cumsum(seg)])
    total = float(s_arr[-1])

    for sign in (-1.0, 1.0):
        off = sign * (hw - edge_inset_m)
        pts_left = c + (off - stripe_w_m * 0.5) * n
        pts_right = c + (off + stripe_w_m * 0.5) * n
        out["edge_lines"].append((pts_left, pts_right))

    is_highway = w >= 18.0
    if is_highway:
        out["median_strip"].append((c - (median_w_m * 0.5) * n, c + (median_w_m * 0.5) * n))
        usable_side = hw - median_w_m * 0.5 - edge_inset_m
        lanes_per_side = max(1, int(round(usable_side / lane_w_m)))
        lane_offsets = []
        for sign in (-1.0, 1.0):
            base = sign * (median_w_m * 0.5)
            step = sign * (usable_side / lanes_per_side)
            for k in range(1, lanes_per_side):
                lane_offsets.append(base + k * step)
    else:
        n_lanes = max(2, int(round((w - 2.0 * edge_inset_m) / lane_w_m)))
        step = (w - 2.0 * edge_inset_m) / n_lanes
        lane_offsets = [-(hw - edge_inset_m) + k * step for k in range(1, n_lanes)]

    period = dash_len_m + gap_len_m
    pos = 0.5
    while pos + dash_len_m <= total:
        s0, s1 = pos, pos + dash_len_m
        p0 = np.array([np.interp(s0, s_arr, c[:, 0]), np.interp(s0, s_arr, c[:, 1])])
        p1 = np.array([np.interp(s1, s_arr, c[:, 0]), np.interp(s1, s_arr, c[:, 1])])
        t = p1 - p0
        L = float(np.linalg.norm(t))
        if L > 1e-4:
            t /= L
            nv = np.array([-t[1], t[0]])
            for off in lane_offsets:
                q0 = p0 + off * nv
                q1 = p1 + off * nv
                out["lane_dashes"].append((
                    np.vstack([q0 - (stripe_w_m * 0.5) * nv, q1 - (stripe_w_m * 0.5) * nv]),
                    np.vstack([q0 + (stripe_w_m * 0.5) * nv, q1 + (stripe_w_m * 0.5) * nv]),
                ))
        pos += period
    return out


def build_ribbon_mesh(network: RoadNetwork, tile_m: float = 6.0, y_offset: float = 0.02):
    """Return indexed triangle buffers (vertices, normals, uvs, indices) ready for glTF/GLB."""
    verts: List[Tuple[float, float, float]] = []
    norms: List[Tuple[float, float, float]] = []
    uvs: List[Tuple[float, float]] = []
    indices: List[int] = []

    for st in network.streets:
        n = len(st.centerline_m)
        if n < 2:
            continue
        base = len(verts)
        s_acc = 0.0
        count = n + (1 if st.is_closed else 0)
        for k in range(count):
            i = k % n
            if k > 0:
                prev = st.centerline_m[(k - 1) % n]
                s_acc += float(np.linalg.norm(st.centerline_m[i] - prev))
            hw = float(st.widths_m[i]) * 0.5
            v_coord = s_acc / max(tile_m, 0.5)
            lx, lz = st.left_edge_m[i]
            rx, rz = st.right_edge_m[i]
            verts.append((float(lx), y_offset, float(lz)))
            verts.append((float(rx), y_offset, float(rz)))
            norms.append((0.0, 1.0, 0.0))
            norms.append((0.0, 1.0, 0.0))
            uvs.append((-hw / max(tile_m, 0.5), v_coord))
            uvs.append((hw / max(tile_m, 0.5), v_coord))

        for k in range(count - 1):
            a = base + k * 2
            b = a + 1
            c = a + 2
            d = a + 3
            indices.extend([a, c, b, b, c, d])

    # Subtle rounded junction caps (no inflated diamonds)
    for jx, jz, r in network.junctions:
        segs = 20
        center_i = len(verts)
        verts.append((jx, y_offset - 0.002, jz))
        norms.append((0.0, 1.0, 0.0))
        uvs.append((0.0, 0.0))
        for k in range(segs):
            ang = 2.0 * math.pi * k / segs
            px = jx + r * math.cos(ang)
            pz = jz + r * math.sin(ang)
            verts.append((px, y_offset - 0.002, pz))
            norms.append((0.0, 1.0, 0.0))
            uvs.append((r * math.cos(ang) / tile_m, r * math.sin(ang) / tile_m))
        for k in range(segs):
            a = center_i + 1 + k
            b = center_i + 1 + ((k + 1) % segs)
            indices.extend([center_i, b, a])

    return (
        np.array(verts, dtype=np.float32),
        np.array(norms, dtype=np.float32),
        np.array(uvs, dtype=np.float32),
        np.array(indices, dtype=np.uint32),
    )


def export_smooth_glb(
    mask_path,
    m_per_px: float,
    out_path,
    opts: Optional[SmoothOptions] = None,
    tile_m: float = 6.0,
) -> Dict:
    """Extract smooth roads from a mask image and write a GLB via model3d.write_glb_scene."""
    from PIL import Image
    from app import model3d as M3

    opts = opts or SmoothOptions(tile_m=tile_m)
    with Image.open(mask_path) as im:
        gray = np.asarray(im.convert("L"), dtype=np.float32) / 255.0
    H, W = gray.shape
    origin_xz = (-W * 0.5 * m_per_px, -H * 0.5 * m_per_px)
    net = extract_smooth_network(gray, m_per_px=m_per_px, opts=opts, origin_xz=origin_xz)
    verts, norms, uvs, indices = build_ribbon_mesh(net, tile_m=tile_m)
    lamps = [lamp for st in net.streets for lamp in st.lamps_m]
    markings = [build_locked_markings(st) for st in net.streets] if opts.marking_lock_centerline else []
    meshes = []
    materials = [
        {"name": "SmoothRoad", "pbrMetallicRoughness": {"baseColorFactor": [0.16, 0.165, 0.175, 1.0], "metallicFactor": 0.0, "roughnessFactor": 0.85}},
    ]
    if len(verts) and len(indices):
        meshes.append({
            "name": "SmoothRoads",
            "primitives": [{"positions": verts, "normals": norms, "uv0": uvs, "indices": indices, "material": 0}],
        })
    if markings:
        m_verts, m_norms, m_idx = [], [], []
        for mk in markings:
            for key in ("edge_lines", "lane_dashes", "median_strip"):
                for left, right in mk.get(key, ()):
                    n = min(len(left), len(right))
                    if n < 2:
                        continue
                    base = len(m_verts)
                    y = 0.05 if key == "median_strip" else 0.032
                    for i in range(n):
                        m_verts.append((float(left[i, 0]), y, float(left[i, 1])))
                        m_verts.append((float(right[i, 0]), y, float(right[i, 1])))
                        m_norms.append((0.0, 1.0, 0.0))
                        m_norms.append((0.0, 1.0, 0.0))
                    for i in range(n - 1):
                        a = base + i * 2
                        m_idx.extend([a, a + 2, a + 1, a + 1, a + 2, a + 3])
        if m_verts and m_idx:
            materials.append({
                "name": "SmoothMarkings",
                "pbrMetallicRoughness": {"baseColorFactor": [0.92, 0.92, 0.88, 1.0], "metallicFactor": 0.0, "roughnessFactor": 0.72},
            })
            meshes.append({
                "name": "SmoothMarkings",
                "primitives": [{
                    "positions": np.array(m_verts, dtype=np.float32),
                    "normals": np.array(m_norms, dtype=np.float32),
                    "indices": np.array(m_idx, dtype=np.uint32),
                    "material": len(materials) - 1,
                }],
            })
    M3.write_glb_scene(out_path, meshes, materials, [])
    return {
        "mesh": "curve",
        "streets": len(net.streets),
        "junctions": len(net.junctions),
        "lamps": lamps,
        "triangles": int(len(indices) // 3),
        "size_m": [round(W * m_per_px, 2), round(H * m_per_px, 2)],
    }

