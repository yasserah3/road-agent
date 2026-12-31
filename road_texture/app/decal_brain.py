"""Decal Placement Brain & Persistent Rule Memory.

Classifies road decals into semantic traffic-engineering roles (crosswalk, stop_line,
lane_arrow, speed_text, utility, surface_wear, generic), persists rule memory in
`workspace/decal_brain_memory.json`, and enforces real road-geometry constraints:
- Full 4-corner asphalt containment (never overhangs kerbs or off-road edges)
- Dead-end stub rejection (probes arm length before placing crosswalks/arrows)
- Minimum / maximum road width per role (no crosswalks on tiny stubs or wide freeways)
- Proper lane alignment & orientation (arrows/text aligned with travel direction, never spun)
- Per-role anti-clutter minimum spacing & semantic cross-layer protection
"""
from __future__ import annotations

import json
import math
import re
from pathlib import Path
from typing import Any

DEFAULT_BRAIN_MEMORY: dict[str, Any] = {
    "version": 1,
    "enabled": True,
    "require_full_fit": True,
    "kerb_margin_m": 0.35,
    "rules": {
        "crosswalk": {
            "min_arm_m": 18.0,
            "min_road_w_m": 5.0,
            "max_road_w_m": 24.0,
            "min_junction_arms": 3,
            "min_spacing_m": 14.0,
            "setback_m": 1.2,
            "allow_spin": False,
        },
        "stop_line": {
            "min_arm_m": 14.0,
            "min_road_w_m": 4.5,
            "max_road_w_m": 26.0,
            "min_junction_arms": 3,
            "min_spacing_m": 14.0,
            "setback_m": 2.4,
            "allow_spin": False,
        },
        "lane_arrow": {
            "min_arm_m": 16.0,
            "min_road_w_m": 4.5,
            "max_road_w_m": 32.0,
            "min_junction_arms": 2,
            "min_spacing_m": 16.0,
            "setback_m": 7.5,
            "allow_spin": False,
            "right_lane_align": True,
        },
        "speed_text": {
            "min_arm_m": 20.0,
            "min_road_w_m": 5.0,
            "max_road_w_m": 32.0,
            "min_junction_arms": 2,
            "min_spacing_m": 24.0,
            "setback_m": 10.0,
            "allow_spin": False,
            "right_lane_align": True,
        },
        "utility": {
            "min_arm_m": 10.0,
            "min_road_w_m": 3.5,
            "max_road_w_m": 40.0,
            "min_junction_arms": 1,
            "min_spacing_m": 18.0,
            "allow_spin": True,
        },
        "surface_wear": {
            "min_arm_m": 8.0,
            "min_road_w_m": 3.5,
            "max_road_w_m": 45.0,
            "min_junction_arms": 1,
            "min_spacing_m": 10.0,
            "allow_spin": True,
        },
        "generic": {
            "min_arm_m": 12.0,
            "min_road_w_m": 4.0,
            "max_road_w_m": 40.0,
            "min_junction_arms": 2,
            "min_spacing_m": 12.0,
            "allow_spin": False,
        },
    },
    # Remembered per-decal role overrides: { decal_id_or_name: "crosswalk" | "lane_arrow" | ... }
    "decal_roles": {},
}

_ROLE_PATTERNS = [
    ("crosswalk", re.compile(r"zebra|crosswalk|crossing|pedestrian|walkway|striped", re.I)),
    ("stop_line", re.compile(r"stop[_\-\s]?line|\bstop\b|\byield\b|give[_\-\s]?way|\bhalt\b", re.I)),
    ("lane_arrow", re.compile(r"arrow|turn|left|right|straight|uturn|u[_\-]turn|merge|lane[_\-\s]?dir", re.I)),
    ("speed_text", re.compile(r"speed|limit|slow|school|bus|taxi|bump|hump|kmh|mph|text|sign|only|parking", re.I)),
    ("utility", re.compile(r"manhole|drain|grate|hatch|cover|sewer|gully|utility", re.I)),
    ("surface_wear", re.compile(r"crack|oil|stain|patch|wear|puddle|skid|tire|tar|dirt|leaf|debris", re.I)),
]


def _deep_merge(base: dict, patch: dict) -> dict:
    out = json.loads(json.dumps(base))
    for k, v in (patch or {}).items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = _deep_merge(out[k], v)
        else:
            out[k] = v
    return out


def memory_path(work_dir: Path | None) -> Path | None:
    if work_dir is None:
        return None
    return Path(work_dir) / "decal_brain_memory.json"


def load_memory(work_dir: Path | None = None) -> dict[str, Any]:
    """Load persisted Decal Brain rules & role memory (auto-creating defaults if missing)."""
    p = memory_path(work_dir)
    if p is not None and p.is_file():
        try:
            raw = json.loads(p.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                return _deep_merge(DEFAULT_BRAIN_MEMORY, raw)
        except Exception:
            pass
    return json.loads(json.dumps(DEFAULT_BRAIN_MEMORY))


def save_memory(work_dir: Path, patch: dict[str, Any]) -> dict[str, Any]:
    """Merge and persist updated Decal Brain rules & per-decal role overrides."""
    cur = load_memory(work_dir)
    merged = _deep_merge(cur, patch or {})
    p = memory_path(work_dir)
    if p is not None:
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(json.dumps(merged, indent=2), encoding="utf-8")
    return merged


def classify_decal(decal_id: str, decal_name: str = "", layer: dict | None = None, mem: dict | None = None) -> str:
    """Determine semantic traffic role for a decal using saved Brain memory, name keywords, and layer placement flags."""
    mem = mem or DEFAULT_BRAIN_MEMORY
    overrides = mem.get("decal_roles") or {}
    for key in (str(decal_id or ""), str(decal_name or "").strip().lower()):
        if key and key in overrides:
            return str(overrides[key])

    hay = f"{decal_name or ''} {decal_id or ''}".strip()
    for role, pat in _ROLE_PATTERNS:
        if pat.search(hay):
            return role

    # Infer from layer flags if filename is generic (e.g. "decal_01")
    if isinstance(layer, dict):
        if layer.get("inter") and (layer.get("fit") or layer.get("all_edges") or layer.get("even_edges")):
            return "crosswalk"
        if layer.get("edge"):
            return "lane_arrow"
        if layer.get("spin"):
            return "surface_wear"
    return "generic"


def role_rule(role: str, mem: dict | None = None) -> dict[str, Any]:
    rules = (mem or DEFAULT_BRAIN_MEMORY).get("rules") or DEFAULT_BRAIN_MEMORY["rules"]
    return dict(rules.get(role) or rules.get("generic") or DEFAULT_BRAIN_MEMORY["rules"]["generic"])


def probe_arm_length_m(road, ex: float, ey: float, ox: float, oy: float, mpp: float, max_check_m: float = 35.0) -> float:
    """Walk outward from junction edge (ex, ey) along arm unit vector (ox, oy) and return contiguous asphalt length in metres."""
    H, W = road.shape
    step_m = max(0.5, float(mpp))
    steps = max(1, int(math.ceil(max_check_m / step_m)))
    dist_m = 0.0
    for k in range(1, steps + 1):
        d_px = (k * step_m) / max(1e-5, mpp)
        x = int(round(ex + ox * d_px))
        y = int(round(ey + oy * d_px))
        if not (0 <= x < W and 0 <= y < H) or not road[y, x]:
            break
        dist_m = k * step_m
    return dist_m


def arm_allowed_for_role(
    road,
    junction: dict,
    ex: float,
    ey: float,
    ox: float,
    oy: float,
    half_px: float,
    mpp: float,
    role: str,
    mem: dict | None = None,
) -> bool:
    """Check whether a junction arm satisfies the Decal Brain's traffic-engineering rules for this decal role."""
    if not (mem or DEFAULT_BRAIN_MEMORY).get("enabled", True):
        return True
    rule = role_rule(role, mem)
    n_arms = len(junction.get("arms") or [])
    if n_arms < int(rule.get("min_junction_arms", 2)):
        return False
    road_w_m = 2.0 * float(half_px) * float(mpp)
    if road_w_m < float(rule.get("min_road_w_m", 4.0)):
        return False
    if road_w_m > float(rule.get("max_road_w_m", 40.0)):
        return False
    min_arm = float(rule.get("min_arm_m", 12.0))
    if min_arm > 0.5:
        arm_len = probe_arm_length_m(road, ex, ey, ox, oy, mpp, max_check_m=min_arm + 4.0)
        if arm_len < min_arm:
            return False
    return True
