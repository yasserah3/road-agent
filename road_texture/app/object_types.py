"""Workspace-persistent, user-extensible object classification definitions."""
from __future__ import annotations
import json
import re
from pathlib import Path

_ID = re.compile(r"^[a-z0-9][a-z0-9_-]{0,79}$")
_FIELD_KINDS = {"text", "number", "boolean", "select"}

def defaults():
    def f(label, kind="text", options=None):
        item = {"id": re.sub(r"[^a-z0-9]+", "_", label.lower()).strip("_")[:80], "label": label, "kind": kind}
        if options: item["options"] = list(options)
        return item
    def t(name, icon, color, fields=()):
        return {"id": re.sub(r"[^a-z0-9]+", "_", name.lower()).strip("_")[:80], "name": name, "icon": icon, "color": color, "fields": list(fields)}
    return {"categories": [
        {"id": "buildings", "name": "Buildings", "types": [
            t("Hospital", "🏥", "#D96B6B", [f("Beds", "number"), f("Emergency department", "boolean"), f("Opening hours")]),
            t("Clinic", "🩺", "#D96B6B", [f("Specialty"), f("Opening hours")]),
            t("Medical Center", "🏥", "#D96B6B", [f("Specialties"), f("Emergency department", "boolean")]),
            t("Coffee Shop", "☕", "#A87955", [f("Brand"), f("Seating capacity", "number"), f("Seating type", "select", ["Indoor", "Outdoor", "Both"]), f("Opening hours")]),
            t("Restaurant", "🍽️", "#A87955", [f("Cuisine"), f("Seating capacity", "number"), f("Opening hours")]),
            t("Supermarket", "🛒", "#A87955", [f("Brand"), f("Opening hours")]),
            t("Shopping Mall", "🏬", "#A87955", [f("Number of shops", "number"), f("Parking spaces", "number")]),
            t("Office", "🏢", "#6C91C2", [f("Company"), f("Employees", "number")]),
            t("Residential Building", "🏠", "#6C91C2", [f("Residential units", "number"), f("Floors", "number")]),
            t("School", "🏫", "#6C91C2", [f("Students", "number"), f("Grades")]),
            t("University", "🎓", "#6C91C2", [f("Students", "number"), f("Faculties")]),
            t("Landmark", "🏛️", "#B18A45", [f("Year built", "number"), f("Height (m)", "number"), f("Heritage status", "boolean"), f("Tourist attraction", "boolean")]),
            t("Mosque", "🕌", "#7A9B76", [f("Capacity", "number"), f("Open to visitors", "boolean")]),
            t("Villa", "🏡", "#6C91C2", [f("Bedrooms", "number"), f("Floors", "number")]),
        ]},
        {"id": "infrastructure", "name": "Infrastructure", "types": [
            t("Road", "🛣️", "#7C858D", [f("Road class"), f("Lanes", "number"), f("Speed limit (km/h)", "number")]),
            t("Bridge", "🌉", "#7C858D", [f("Length (m)", "number"), f("Clearance (m)", "number")]),
            t("Tunnel", "🚇", "#7C858D", [f("Length (m)", "number"), f("Lanes", "number")]),
            t("Parking", "🅿️", "#7C858D", [f("Capacity", "number"), f("Public parking", "boolean")]),
        ]},
        {"id": "street_furniture", "name": "Street Furniture", "types": [
            t("Street Lamp", "💡", "#D6B45A", [f("Height (m)", "number"), f("Lamp technology")]),
            t("Bench", "🪑", "#A87955", [f("Seats", "number"), f("Material")]),
            t("Traffic Sign", "🚸", "#D6B45A", [f("Sign type"), f("Reflective", "boolean")]),
            t("Fountain", "⛲", "#5B9DB5", [f("Water feature", "boolean")]),
            t("Statue", "🗿", "#9A8C7A", [f("Artist"), f("Year installed", "number")]),
        ]},
        {"id": "vegetation", "name": "Vegetation", "types": [
            t("Palm", "🌴", "#6B9A68", [f("Species"), f("Height (m)", "number")]),
            t("Tree", "🌳", "#6B9A68", [f("Species"), f("Height (m)", "number")]),
            t("Shrub", "🌿", "#6B9A68", [f("Species")]),
        ]},
    ]}

def clean(raw):
    raw = raw if isinstance(raw, dict) else {}
    categories, seen_categories = [], set()
    for category in (raw.get("categories") if isinstance(raw.get("categories"), list) else [])[:40]:
        if not isinstance(category, dict): continue
        cid = str(category.get("id") or "").strip().lower()
        name = str(category.get("name") or "").strip()[:100]
        if not _ID.fullmatch(cid) or not name or cid in seen_categories: continue
        seen_categories.add(cid)
        types, seen_types = [], set()
        for item in (category.get("types") if isinstance(category.get("types"), list) else [])[:80]:
            if not isinstance(item, dict): continue
            tid = str(item.get("id") or "").strip().lower()
            tname = str(item.get("name") or "").strip()[:100]
            if not _ID.fullmatch(tid) or not tname or tid in seen_types: continue
            seen_types.add(tid)
            fields, seen_fields = [], set()
            for field in (item.get("fields") if isinstance(item.get("fields"), list) else [])[:30]:
                if not isinstance(field, dict): continue
                fid = str(field.get("id") or "").strip().lower()
                label = str(field.get("label") or "").strip()[:100]
                kind = str(field.get("kind") or "text").lower()
                if not _ID.fullmatch(fid) or not label or fid in seen_fields or kind not in _FIELD_KINDS: continue
                seen_fields.add(fid)
                row = {"id": fid, "label": label, "kind": kind}
                if kind == "select":
                    options = [str(v).strip()[:100] for v in (field.get("options") or [])[:30] if str(v).strip()]
                    if not options: continue
                    row["options"] = list(dict.fromkeys(options))
                fields.append(row)
            icon = str(item.get("icon") or "◻️")[:12]
            color = str(item.get("color") or "#7C858D")
            if not re.fullmatch(r"#[0-9a-fA-F]{6}", color): color = "#7C858D"
            types.append({"id": tid, "name": tname, "icon": icon, "color": color.lower(), "fields": fields})
        categories.append({"id": cid, "name": name, "types": types})
    return {"categories": categories} if categories else defaults()

def load(path: Path):
    try: return clean(json.loads(path.read_text(encoding="utf-8")))
    except (OSError, ValueError, TypeError): return defaults()

def save(path: Path, raw):
    value = clean(raw)
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding="utf-8")
    temporary.replace(path)
    return value
