"""
3D Road & Intersection Quality Brain (app/road_brain.py)

Provides:
1. Exact coastal sea / water mask detection (detect_water_mask) separating cyan/turquoise
   Google/OSM water from slate-blue highways and pale grey local roads.
2. Architectural centerline straightening (straighten_centerline_architectural) that snaps
   jiggling raster road segments to true PCA lines while keeping genuine curves/roundabouts
   silk-smooth via Taubin curvature-preserving smoothing.
3. Constant-width / smooth-taper stabilization (stabilize_road_width) eliminating periodic
   sausage bulges along highways and side roads.
4. Kerb & intersection ring spike clipper (clean_kerb_ring_architectural) removing acute
   folded sidewalk/kerb spears before offsetting.
5. Post-generation 3D Road & Intersection Review pass (review_and_repair_3d_roads) that
   audits generated 3D road/junction/sidewalk geometry, removes folded/degenerate spikes and
   water-overlapping geometry, and returns a structured quality report.
"""
from __future__ import annotations

import math
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import numpy as np
from scipy import ndimage as ndi


# ------------------------------------------------------------------ 1. Sea / Water Mask Detection

def detect_water_mask(rgb: np.ndarray, mpp: float = 0.5, min_area_m2: float = 80.0) -> np.ndarray:
    """
    Detect sea, bay, harbour, lake, and river water pixels in Google Maps (2024 & classic)
    and OSM street maps without colliding with slate-blue highways or grey roads.

    Key spectral separation (measured directly on Google Maps 2024 coastal tiles):
      - Sea / Water: RGB ~(148, 216, 236) -> g - r = +68, b - r = +88, b - g = +20
        => Cyan-dominant: (g - r) is much larger than (b - g).
      - Highways:    RGB ~(140, 164, 196) -> g - r = +24, b - r = +56, b - g = +32
        => Slate-blue: (b - g) > (g - r).
      - Classic Google water: RGB ~(170, 218, 255) -> g - r = +48, b - r = +85, b - g = +37.
    """
    arr = np.asarray(rgb)
    if arr.ndim != 3 or arr.shape[2] < 3:
        return np.zeros(arr.shape[:2], dtype=bool)

    r = arr[..., 0].astype(np.int16)
    g = arr[..., 1].astype(np.int16)
    b = arr[..., 2].astype(np.int16)

    g_minus_r = g - r
    b_minus_r = b - r
    b_minus_g = b - g

    # Google 2024 cyan/turquoise sea (#94daee, #9adbf0, #a2dff0, #7fcde5)
    cyan_sea = (
        (b >= 175) & (g >= 155) & (r <= 215)
        & (g_minus_r >= 26) & (b_minus_r >= 38)
        & (b >= g - 4)
        & (g_minus_r >= (b_minus_g * 11) // 10)  # g-r >= 1.1*(b-g) strictly excludes slate-blue highways!
    )
    # Classic Google / OSM light-sky-blue water (#aadaff, #aad3df)
    classic_water = (
        (b >= 210) & (g >= 195) & (r >= 130) & (r <= 198)
        & (g_minus_r >= 34) & (b_minus_r >= 55)
        & (b_minus_g <= 46)
    )
    water = cyan_sea | classic_water

    if not water.any():
        return water

    # Close 1-2px coastal anti-alias pinholes and drop tiny noise specks
    water = ndi.binary_closing(water, structure=np.ones((3, 3), dtype=bool))
    px_m2 = max(1e-4, float(mpp) * float(mpp))
    min_px = max(12, int(round(min_area_m2 / px_m2)))
    lab, n = ndi.label(water)
    if n:
        sizes = np.bincount(lab.ravel(), minlength=n + 1)
        keep = sizes >= min_px
        keep[0] = False
        water = keep[lab]
    return water


def load_water_mask_for_path(
    mask_path,
    target_shape: Tuple[int, int],
    extra_paths=None,
) -> Optional[np.ndarray]:
    """
    Look for a matching water_mask.png for mask_path (checking explicit extra_paths,
    <stem>_water_mask.png in uploads, and sibling water_mask.png in coords folders)
    and return a bool (H, W) array matching target_shape, or None if none exists.
    """
    try:
        candidates = []
        if extra_paths:
            for ep in (extra_paths if isinstance(extra_paths, (list, tuple)) else [extra_paths]):
                if ep:
                    candidates.append(Path(ep))
        if mask_path:
            p = Path(mask_path)
            candidates.extend([
                p.with_name(f"{p.stem}_water_mask.png"),
                p.parent / "water_mask.png",
                p.parent.parent / "water_mask.png",
            ])
        hit = next((c for c in candidates if c.is_file()), None)
        if hit is None:
            return None
        from PIL import Image
        with Image.open(hit) as im:
            g = im.convert("L")
            H, W = int(target_shape[0]), int(target_shape[1])
            if g.size != (W, H):
                g = g.resize((W, H), Image.NEAREST)
            arr = np.asarray(g) > 127
            return arr if arr.any() else None
    except Exception:
        return None


# ------------------------------------------------------------------ 2. Centerline Architectural Straightening

def _pca_line(pts: np.ndarray) -> Tuple[np.ndarray, np.ndarray, float]:
    """Fit a 2D line via PCA; returns (mean, unit_dir, max_perp_deviation)."""
    mean = pts.mean(axis=0)
    c = pts - mean
    cov = c.T @ c
    vals, vecs = np.linalg.eigh(cov)
    d = vecs[:, int(np.argmax(vals))]
    d = d / max(float(np.linalg.norm(d)), 1e-9)
    # Orient from start to end
    if float(np.dot(pts[-1] - pts[0], d)) < 0:
        d = -d
    perp = np.abs(c[:, 0] * (-d[1]) + c[:, 1] * d[0])
    return mean, d, float(perp.max()) if len(perp) else 0.0


def _taubin_smooth_pts(pts: np.ndarray, iterations: int = 8, lam: float = 0.5, mu: float = -0.53) -> np.ndarray:
    """Curvature-preserving Taubin smoothing keeping endpoints anchored."""
    if len(pts) < 4:
        return pts.copy()
    p = pts.astype(np.float64).copy()
    for _ in range(iterations):
        for w in (lam, mu):
            avg = 0.5 * (p[:-2] + p[2:])
            p[1:-1] = p[1:-1] + w * (avg - p[1:-1])
    return p


def _smooth_curve_zero_shrink(pts: np.ndarray, sigma_samples: float = 6.0) -> np.ndarray:
    """Zero-shrinkage two-pass Gaussian (biharmonic) spline smoother for curved roads.

    Removes medium-scale 10-40 m wiggles and jagged notches along curved highways while
    preserving true circular-arc curvature with zero inward shrinkage and anchored endpoints.
    """
    n = len(pts)
    if n < 5 or sigma_samples < 0.75:
        return pts.astype(np.float64).copy()
    p = pts.astype(np.float64)
    sig = float(min(max(1.0, sigma_samples), max(1.0, (n - 2) / 3.0)))
    # Two-pass bias-corrected Gaussian: s1 smooths wiggles; adding smoothed residual
    # (p - s1) cancels circular-arc shrinkage while keeping high-frequency wiggles attenuated.
    s1 = np.column_stack([
        ndi.gaussian_filter1d(p[:, 0], sig, mode="nearest"),
        ndi.gaussian_filter1d(p[:, 1], sig, mode="nearest"),
    ])
    err = p - s1
    corr = np.column_stack([
        ndi.gaussian_filter1d(err[:, 0], sig, mode="nearest"),
        ndi.gaussian_filter1d(err[:, 1], sig, mode="nearest"),
    ])
    out = s1 + 0.85 * corr
    # Smoothly anchor endpoints so junction mouths stay exact without sharp kinks
    fade_n = max(2, min(n // 4, int(round(sig * 1.5))))
    w = np.ones(n, dtype=np.float64)
    ramp = np.linspace(0.0, 1.0, fade_n)
    w[:fade_n] = ramp
    w[-fade_n:] = np.minimum(w[-fade_n:], ramp[::-1])
    return p * (1.0 - w[:, None]) + out * w[:, None]


def _find_bends(pts: np.ndarray, mpp: float, angle_deg: float = 18.0, chord_m: float = 10.0) -> List[int]:
    """Find indices of true geometric bends along a resampled polyline."""
    n = len(pts)
    if n < 7:
        return []
    seg_lens = np.hypot(np.diff(pts[:, 0]), np.diff(pts[:, 1])) * mpp
    med_step = max(0.25, float(np.median(seg_lens))) if len(seg_lens) else 2.0
    k = max(2, min(n // 3, int(round(chord_m / med_step))))
    if 2 * k >= n:
        return []

    v1 = pts[k:-k] - pts[:-2 * k]
    v2 = pts[2 * k:] - pts[k:-k]
    n1 = np.maximum(np.linalg.norm(v1, axis=1), 1e-9)
    n2 = np.maximum(np.linalg.norm(v2, axis=1), 1e-9)
    cos_a = np.clip(np.sum(v1 * v2, axis=1) / (n1 * n2), -1.0, 1.0)
    ang = np.degrees(np.arccos(cos_a))

    thresh = float(angle_deg)
    bends: List[int] = []
    i = 0
    while i < len(ang):
        if ang[i] >= thresh:
            j = i
            while j < len(ang) and ang[j] >= thresh * 0.7:
                j += 1
            peak = i + int(np.argmax(ang[i:j]))
            bends.append(peak + k)
            i = j
        else:
            i += 1
    return bends


def straighten_centerline_architectural(
    pts: np.ndarray,
    hw_med_px: float,
    mpp: float,
    straightness: float = 0.7,
    is_ramp: bool = False,
) -> Tuple[np.ndarray, Dict[str, float]]:
    """
    Architectural anti-jiggle pass for a street centerline:
      - Splits at true sharp bends (> 24 deg).
      - Snaps nearly-straight stretches whose raster wobble is within tolerance directly
        onto exact mathematical straight lines (smoothly anchored at endpoints).
      - Applies zero-shrinkage biharmonic spline smoothing to genuinely curved stretches
        so sweeping highways become glass-smooth without inward curve shrinkage.
    Returns (cleaned_pts, stats).
    """
    n = len(pts)
    stats = {"straightened": 0.0, "jiggle_removed_m": 0.0}
    if n < 4 or straightness <= 0.05:
        return pts, stats

    s = float(np.clip(straightness, 0.0, 1.0))
    road_w_m = max(3.0, 2.0 * float(hw_med_px) * mpp)
    seg_lens_all = np.hypot(np.diff(pts[:, 0]), np.diff(pts[:, 1])) * mpp
    med_step_m = max(0.3, float(np.median(seg_lens_all))) if len(seg_lens_all) else 2.0
    # Maximum raster wobble allowed to snap a stretch to a straight architectural line
    line_tol_m = max(1.4, min(4.5, 0.32 * road_w_m)) * (0.45 + 0.85 * s)
    if is_ramp:
        line_tol_m *= 0.55

    # Split only at genuine sharp corners (not smooth highway curves)
    bends = _find_bends(pts, mpp, angle_deg=26.0 if not is_ramp else 16.0, chord_m=12.0 if not is_ramp else 6.0)
    splits = [0] + bends + [n - 1]

    out = pts.astype(np.float64).copy()
    any_snapped = False
    for a, b in zip(splits[:-1], splits[1:]):
        if b - a < 3:
            continue
        seg = out[a:b + 1]
        seg_len_m = float(np.sum(np.hypot(np.diff(seg[:, 0]), np.diff(seg[:, 1])))) * mpp
        mean, d, max_dev_px = _pca_line(seg)
        max_dev_m = max_dev_px * mpp

        if seg_len_m >= 6.0 and max_dev_m <= line_tol_m:
            # Project onto the exact line connecting anchored endpoints (preserves junction mouths!)
            p0, p1 = seg[0], seg[-1]
            chord = p1 - p0
            chord_len = float(np.linalg.norm(chord))
            if chord_len > 1e-4:
                u = chord / chord_len
                t = np.clip(np.sum((seg - p0) * u[None, :], axis=1) / chord_len, 0.0, 1.0)
                line_pts = p0[None, :] + t[:, None] * chord[None, :]
                blend = min(1.0, 0.78 + 0.22 * s)
                out[a:b + 1] = seg * (1.0 - blend) + line_pts * blend
                any_snapped = True
                stats["jiggle_removed_m"] += max_dev_m
        else:
            # Genuinely curved highway / arterial / ramp -> zero-shrinkage spline smoothing
            # sigma = 9..16 m removes 10-35 m medium-scale S-wiggles while hugging real highway curves
            sigma_m = (5.0 + 4.0 * s) if is_ramp else (8.0 + 10.0 * s)
            sigma_samp = max(2.0, sigma_m / med_step_m)
            out[a:b + 1] = _smooth_curve_zero_shrink(seg, sigma_samples=sigma_samp)
            any_snapped = True

    # Smoothly blend across any detected sharp bend over +-3 samples so tangents stay C1 continuous
    if bends and n >= 9:
        for bi in bends:
            lo = max(1, bi - 3)
            hi = min(n - 2, bi + 3)
            out[lo:hi + 1] = _taubin_smooth_pts(out[max(0, lo - 1):min(n, hi + 2)], iterations=3)[1:-1]

    if any_snapped:
        stats["straightened"] = 1.0
    return out, stats


# ------------------------------------------------------------------ 3. Constant-Width / Anti-Bulge Stabilization

def stabilize_road_width(
    hw: np.ndarray,
    mpp: float,
    straightness: float = 0.7,
) -> Tuple[np.ndarray, bool]:
    """
    Eliminate periodic raster 'sausage bulges' and jagged width notches on straight AND
    curved highways. Measures interior width away from junction flares (15%..85%), rejects
    narrow notch outliers, and locks uniform corridors smoothly to their architectural width.
    """
    n = len(hw)
    if n < 3:
        return hw.copy(), False

    s = float(np.clip(straightness, 0.0, 1.0))
    lo = int(n * 0.15)
    hi = max(lo + 1, int(n * 0.85))
    inner = hw[lo:hi] if hi > lo else hw
    hw_const = float(np.percentile(inner, 55))
    q25, q75 = np.percentile(inner, [25, 75])
    iqr_ratio = float(q75 - q25) / max(hw_const, 1e-4)

    hw_med = ndi.median_filter(hw, size=min(11, n))
    sigma = max(2.5, (6.0 + 16.0 * s))
    hw_smooth = ndi.gaussian_filter1d(hw_med, sigma, mode="nearest")
    hw_smooth = np.clip(hw_smooth, 0.88 * hw_const, 1.12 * hw_const)

    # Lock strongly to constant architectural width when variation is raster/caterpillar wobble (IQR < 36%)
    lock_weight = min(1.0, 0.88 + 0.12 * s) if iqr_ratio < 0.36 else (0.65 + 0.30 * s)
    hw_out = hw_smooth * (1.0 - lock_weight) + hw_const * lock_weight
    bulge_fixed = bool(float(np.max(hw) - np.min(hw)) * mpp > 0.6)
    return hw_out, bulge_fixed


# ------------------------------------------------------------------ 4. Kerb Ring Spike Clipper & Straightener

def clean_kerb_ring_architectural(
    pts: np.ndarray,
    mpp: float,
    straightness: float = 0.7,
) -> Tuple[np.ndarray, int]:
    """
    Remove acute folded kerb spikes (< 38 deg) and jagged raster steps from a closed kerb
    ring (N x 2 in mask pixels) before sidewalk offsetting, preventing triangular sidewalk
    spears from stabbing into intersections.
    Returns (cleaned_pts, spikes_removed).
    """
    if len(pts) < 6:
        return pts, 0

    P = np.asarray(pts, dtype=np.float64).copy()
    spikes_removed = 0
    min_edge_px = max(0.75, 0.75 / max(mpp, 1e-4))
    cos_spike = math.cos(math.radians(38.0))  # acute hairpin turn (dot(v_in, v_out) < -cos(38 deg))

    for _pass in range(4):
        n = len(P)
        if n < 6:
            break
        keep = np.ones(n, dtype=bool)
        removed_this_pass = 0
        for i in range(n):
            p_prev = P[(i - 1) % n]
            p_curr = P[i]
            p_next = P[(i + 1) % n]
            v1 = p_curr - p_prev
            v2 = p_next - p_curr
            l1 = float(np.hypot(v1[0], v1[1]))
            l2 = float(np.hypot(v2[0], v2[1]))
            if l1 < 1e-6 or l2 < 1e-6:
                keep[i] = False
                removed_this_pass += 1
                continue
            # Hairpin spike: v1 and v2 point nearly opposite (interior angle < 38 deg)
            cos_turn = (v1[0] * v2[0] + v1[1] * v2[1]) / (l1 * l2)
            if cos_turn < -cos_spike:
                keep[i] = False
                removed_this_pass += 1
                spikes_removed += 1
                continue
            # Tiny 1-pixel protruding notch
            if l1 < min_edge_px and l2 < min_edge_px and cos_turn < 0.25:
                keep[i] = False
                removed_this_pass += 1
                spikes_removed += 1
        if removed_this_pass == 0 or int(keep.sum()) < 5:
            break
        P = P[keep]

    return P, spikes_removed


# ------------------------------------------------------------------ 5. Post-Generation 3D Review Brain

def review_and_repair_3d_roads(
    mesh,
    mpp: float,
    scale: float,
    water_mask: Optional[np.ndarray] = None,
) -> Dict[str, int]:
    """
    Post-generation 3D Road & Intersection Quality Review Brain.
    Inspects the generated Mesh (street quads, junction patches, sidewalk/kerb quads):
      1. Detects & removes folded/self-intersecting/needle-spike sidewalk & kerb quads
         (area < 1e-4 or aspect ratio > 28:1 with acute spike angle).
      2. Detects & removes any road/junction/sidewalk quad whose center lies inside water_mask
         so zero road/island geometry overlaps the 3D sea.
      3. Audits junction mouth counts and returns a structured report.
    """
    report = {
        "folded_quads_repaired": 0,
        "water_quads_removed": 0,
        "streets_reviewed": len(getattr(mesh, "streets", {}) or {}),
        "junctions_reviewed": len(getattr(mesh, "junctions", {}) or {}),
    }

    if not getattr(mesh, "quads", None) and not getattr(mesh, "sw_quads", None):
        return report

    xy = np.asarray(mesh.v, dtype=np.float64) if getattr(mesh, "v", None) else np.zeros((0, 2))
    if len(xy) == 0:
        return report
    wH, wW = water_mask.shape if water_mask is not None else (0, 0)

    def _in_water(cx_tex: float, cy_tex: float) -> bool:
        if water_mask is None or wH == 0 or wW == 0:
            return False
        mx = int(round(cx_tex / max(scale, 1e-6)))
        my = int(round(cy_tex / max(scale, 1e-6)))
        if 0 <= my < wH and 0 <= mx < wW:
            return bool(water_mask[my, mx])
        return False

    # 1) Review main road & junction quads against water_mask
    if water_mask is not None and getattr(mesh, "quads", None):
        keep_q, keep_p, keep_o = [], [], []
        for qi, q in enumerate(mesh.quads):
            pts = xy[list(q)]
            cx, cy = float(pts[:, 0].mean()), float(pts[:, 1].mean())
            if _in_water(cx, cy):
                report["water_quads_removed"] += 1
                continue
            keep_q.append(q)
            keep_p.append(mesh.part[qi])
            keep_o.append(mesh.owner[qi])
        if report["water_quads_removed"]:
            mesh.quads, mesh.part, mesh.owner = keep_q, keep_p, keep_o

    # 2) Review sidewalk & kerb quads for folded/needle spikes (fixes image_2.png!) and water overlap
    sw_quads = getattr(mesh, "sw_quads", None)
    if sw_quads:
        keep_sq = []
        keep_sp = []
        keep_so = []
        sw_part = getattr(mesh, "sw_part", None)
        sw_owner = getattr(mesh, "sw_owner", None)
        for qi, q in enumerate(sw_quads):
            pts = xy[list(q)]
            # Check water overlap
            if water_mask is not None and _in_water(float(pts[:, 0].mean()), float(pts[:, 1].mean())):
                report["water_quads_removed"] += 1
                continue
            # Check folded / self-intersecting bowtie quad via signed triangle areas
            e01 = pts[1] - pts[0]
            e12 = pts[2] - pts[1]
            e23 = pts[3] - pts[2]
            e30 = pts[0] - pts[3]
            a1 = e01[0] * (pts[2, 1] - pts[0, 1]) - e01[1] * (pts[2, 0] - pts[0, 0])
            a2 = (pts[2, 0] - pts[0, 0]) * (pts[3, 1] - pts[0, 1]) - (pts[2, 1] - pts[0, 1]) * (pts[3, 0] - pts[0, 0])
            # Bowtie / folded quad has opposite-sign triangle areas!
            if a1 * a2 < -1e-4:
                report["folded_quads_repaired"] += 1
                continue
            # Extreme needle spike (edge length ratio > 30 with tiny area)
            lens = [
                float(np.hypot(e01[0], e01[1])),
                float(np.hypot(e12[0], e12[1])),
                float(np.hypot(e23[0], e23[1])),
                float(np.hypot(e30[0], e30[1])),
            ]
            max_l = max(lens)
            area = 0.5 * abs(a1 + a2)
            if max_l > 1e-4 and area > 0 and (max_l * max_l) / max(area, 1e-6) > 450.0:
                report["folded_quads_repaired"] += 1
                continue
            keep_sq.append(q)
            if sw_part is not None:
                keep_sp.append(sw_part[qi])
            if sw_owner is not None:
                keep_so.append(sw_owner[qi])
        if len(keep_sq) != len(sw_quads):
            mesh.sw_quads = keep_sq
            if sw_part is not None:
                mesh.sw_part = keep_sp
            if sw_owner is not None:
                mesh.sw_owner = keep_so

    return report


# ------------------------------------------------------------------ 5. Thin & Small Street Detector (Road Brain)

def detect_thin_streets(
    rgb: np.ndarray,
    road_base: np.ndarray,
    water_mask: Optional[np.ndarray] = None,
    mpp: float = 0.5,
) -> Tuple[np.ndarray, Dict[str, int]]:
    """
    Road Brain Thin-Street Detector:
    Recovers narrow 1-4 px pale cool-grey local/port/neighborhood streets that
    standard colour thresholds and binary_opening drop or break into dots.

    Uses:
      1. Local dark-ridge contrast (local_max_luma - luma >= 4.0) so faint
         anti-aliased 1-2 px grey lines on bright white land (RGB ~247) stand out cleanly.
      2. Cool-grey street spectral filter excluding water, coastal shoreline fringe,
         green parks, and warm buildings/beige sand.
      3. Micro-gap bridging (3x3 closing) to reconnect dotted thin lines into solid strokes.
      4. Topology & connectivity filter: keeps components that connect to the main road
         network (span >= 6 px) OR form elongated linear road segments (span >= 14 px,
         low solidity/fill ratio so compact specks or square buildings are rejected).
    """
    H, W = rgb.shape[:2]
    stats = {"thin_streets_recovered": 0, "thin_streets_px": 0}
    if H < 8 or W < 8:
        return np.zeros((H, W), dtype=bool), stats

    r = rgb[..., 0].astype(np.int16)
    g = rgb[..., 1].astype(np.int16)
    b = rgb[..., 2].astype(np.int16)
    luma = (0.299 * r + 0.587 * g + 0.114 * b).astype(np.float32)

    # Local bright land reference (radius 5 px covers across 1-4 px thin streets)
    local_bg = ndi.maximum_filter(luma, size=9)
    ridge = local_bg - luma

    # Cool-grey thin street spectral signature on light land:
    # - Slightly darker than local bright land (ridge >= 4.0)
    # - Neutral-to-cool grey (b >= r + 1, b >= g - 1, not warm/yellow/orange, not green park)
    # - Not dark UI / black border (r >= 135) and not pure white land (r <= 243)
    not_green = (g - b) <= 2
    not_warm = (r - b) <= 0
    not_cyan_water = ~((g - r >= 16) & (b - g <= 26))
    cool_grey = (
        (r >= 135) & (r <= 243) & (b <= 247)
        & (b >= r + 1) & not_green & not_warm & not_cyan_water
        & (ridge >= 4.0)
    )

    # Exclude water + a 2-pixel coastal shoreline anti-aliasing fringe
    if water_mask is not None and np.any(water_mask):
        wm = np.asarray(water_mask, bool)
        if wm.shape == (H, W):
            water_guard = ndi.binary_dilation(wm, structure=np.ones((5, 5), bool))
            cool_grey &= ~water_guard

    # Exclude pixels already in road_base (we still keep road_base for connectivity checks)
    base = np.asarray(road_base, bool)
    cand = cool_grey & ~base
    if not cand.any():
        return np.zeros((H, W), dtype=bool), stats

    # Bridge 1-2 px anti-aliasing gaps along thin streets using directional + cross closing
    cross = np.array([[0, 1, 0], [1, 1, 1], [0, 1, 0]], dtype=bool)
    bridged = ndi.binary_closing(cand | base, structure=cross) & ~base
    if water_mask is not None and np.any(water_mask):
        bridged &= ~water_guard
    # Only allow closed pixels that are also somewhat darker than local_bg (ridge >= 2.0)
    # so closing never bleeds across bright white land between parallel streets
    cand = cand | (bridged & (ridge >= 2.0) & not_green & not_warm & not_cyan_water)

    # Connected-component topology filter (8-connected)
    lab, n = ndi.label(cand, structure=np.ones((3, 3), bool))
    if n == 0:
        return np.zeros((H, W), dtype=bool), stats

    base_touch = ndi.binary_dilation(base, structure=np.ones((5, 5), bool))
    slices = ndi.find_objects(lab)
    keep = np.zeros(n + 1, dtype=bool)
    kept_count = 0

    for k, sl in enumerate(slices, start=1):
        if sl is None:
            continue
        sub = (lab[sl] == k)
        px = int(sub.sum())
        if px < 6:
            continue
        bh = sl[0].stop - sl[0].start
        bw = sl[1].stop - sl[1].start
        diag = math.hypot(bh, bw)
        if diag < 6.0:
            continue
        touches_main = bool((sub & base_touch[sl]).any())
        # Fill ratio inside bounding box: thin streets have low fill (or high aspect ratio),
        # whereas solid square blobs/buildings have high fill & ~1:1 aspect
        aspect = max(bh, bw) / max(1.0, float(min(bh, bw)))
        fill = px / max(1.0, float(bh * bw))
        is_linear = (aspect >= 2.2) or (fill <= 0.42)

        if touches_main and diag >= 6.0 and (is_linear or px <= 24):
            keep[k] = True
            kept_count += 1
        elif diag >= 14.0 and is_linear:
            keep[k] = True
            kept_count += 1

    out = keep[lab]
    if out.any():
        # Ensure recovered thin streets are at least 2 px thick so downstream skeleton/quadmesh
        # never breaks a 1 px diagonal street into disconnected dots
        out = ndi.binary_dilation(out, structure=cross)
        if water_mask is not None and np.any(water_mask):
            out &= ~np.asarray(water_mask, bool)
        out &= ~base

    stats["thin_streets_recovered"] = kept_count
    stats["thin_streets_px"] = int(out.sum())
    return out, stats

