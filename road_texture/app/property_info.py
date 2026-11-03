"""Portable, user-authored information for source objects and placed copies."""
import re

LIMITS = {"name": 160, "description": 4000, "category": 100, "status": 100}


def clean(raw):
    raw = raw if isinstance(raw, dict) else {}
    out = {key: str(raw.get(key) or "").strip()[:limit] for key, limit in LIMITS.items()}
    image = raw.get("image")
    out["image"] = image if isinstance(image, str) and re.fullmatch(r"[0-9a-f]{64}", image) else ""
    out["custom"] = []
    fields = raw.get("custom")
    for field in (fields if isinstance(fields, list) else [])[:30]:
        if not isinstance(field, dict):
            continue
        label = str(field.get("label") or "").strip()[:100]
        if label:
            out["custom"].append({"label": label, "value": str(field.get("value") or "").strip()[:2000]})
    return out


def resolved(meta, placement, copy_id):
    overrides = placement.get("copy_properties") or {}
    return clean(overrides.get(str(copy_id), meta.get("properties")))
