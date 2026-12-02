"""Plants (and objects) placed on an imported 3D scene from the Generate tab.

The 3D tab photographs the imported scene from straight above (ui/view3d.js). That picture is
the scene's plan: a map in metres, X to the right and Z down, one pixel `mpp` metres. The
Generate tab shows it in place of a street mask and its placement tools (rectangle, curve,
random transform) work on it unchanged; the plan is registered as a mask with no road, so the
placements are saved with it as with any mask (/api/scatter). This module turns those
placements into copies in the scene's own metres (app/placements.py, as the 3D model does),
which the 3D tab draws as instanced plants (ui/foliage-field.js), each set on the surface
below it.

A scene keeps one plan and its scale: when the scene grows the plan grows too, and the saved
placements are moved by the same number of pixels, so they stay where they were drawn.
"""
import json
import math
import re
import uuid

import numpy as np
from PIL import Image

from app import placements as PL


def _frame(raw):
    try:
        f = {k: float(raw[k]) for k in ("x0", "z0", "mpp")}
        f["width"], f["height"] = int(raw["width"]), int(raw["height"])
    except (KeyError, TypeError, ValueError) as error:
        raise ValueError("The plan needs x0, z0, mpp, width and height.") from error
    if not all(math.isfinite(v) for v in f.values()) or not 0.01 <= f["mpp"] <= 20:
        raise ValueError("The plan's scale must be 0.01 to 20 metres a pixel.")
    if not 16 <= f["width"] <= 8192 or not 16 <= f["height"] <= 8192:
        raise ValueError("The plan must be 16 to 8192 pixels a side.")
    return f


def shift(placements, dx, dy):
    """Placements moved by (dx, dy) pixels: every point they keep in pixels."""
    out = json.loads(json.dumps(placements))
    for p in out:
        if "cx" in p:
            p["cx"] = float(p["cx"]) + dx
            p["cy"] = float(p["cy"]) + dy
        for key in ("path",):
            if isinstance(p.get(key), list):
                p[key] = [[float(q[0]) + dx, float(q[1]) + dy] for q in p[key]]
        if isinstance(p.get("lines"), list):
            p["lines"] = [[[float(q[0]) + dx, float(q[1]) + dy] for q in line] for line in p["lines"]]
        for it in p.get("items") or []:
            if isinstance(it, dict) and "x" in it:
                it["x"] = float(it["x"]) + dx
                it["y"] = float(it["y"]) + dy
    return out


def copies(scatter, frame):
    """Every copy of the plan's placements, in the scene's metres: by object, x, z, turn, scale."""
    mpp, out, problems = frame["mpp"], {}, []
    for p in scatter["placements"]:
        try:
            spots, _ = PL.copies_of(p, scatter["objects"], scatter.get("packages", {}), mpp)
        except Exception as error:      # one broken placement never hides the others
            problems.append(str(error))
            continue
        for oid, cc, a, cid, sc in spots:
            meta = scatter["objects"][oid]["meta"]
            k, turn, _, _ = PL.sized(meta)
            s = k * (float(sc) if not isinstance(sc, (tuple, list)) else 1.0)
            # as app/model3d.py: image x right = +X, image y down = +Z; the front (+Y in the
            # file, the map's arrow) turned by the copy's angle and its object's quarter turns
            phi = -(a + turn * math.pi / 2)
            out.setdefault(oid, []).extend([frame["x0"] + float(cc[0]), frame["z0"] + float(cc[1]), phi, s])
    return out, problems


def register(app, work, mem, meta_for, scatter_for):
    from fastapi import File, Form, HTTPException, UploadFile
    from fastapi.responses import FileResponse
    root = work / "scene-plans"
    root.mkdir(exist_ok=True)

    def safe(value):
        if not re.fullmatch(r"[0-9a-f]{12}", str(value)):
            raise HTTPException(400, "Invalid scene identity.")
        return str(value)

    def record_of(sid):
        path = root / (safe(sid) + ".json")
        return json.loads(path.read_text()) if path.exists() else None

    def response(rec, record):
        image = mem.image(rec)
        return {"id": rec, "role": "scene_plan", "name": record.get("name") or "Scene plan", "width": image["width"], "height": image["height"],
                "url": "/api/image/" + rec, "picture_url": "/api/scene-plans/%s/picture?v=%s" % (rec, record.get("picture", "")),
                "plan": {**record["frame"], "scene": record["scene"]}, "road_px": 0}

    @app.get("/api/scene-plans/{sid}")
    def plan_of(sid: str):
        record = record_of(sid)
        if not record or not mem.image(record["mask"]):
            return {}
        return response(record["mask"], record)

    @app.post("/api/scene-plans")
    async def make_plan(scene: str = Form(...), frame: str = Form(...), name: str = Form(""), picture: UploadFile = File(...)):
        sid = safe(scene)
        try:
            f = _frame(json.loads(frame))
        except (ValueError, json.JSONDecodeError) as error:
            raise HTTPException(400, str(error)) from error
        data = await picture.read(64 * 1048576 + 1)
        try:
            from io import BytesIO
            with Image.open(BytesIO(data)) as im:
                shown = im.convert("RGB")
        except Exception as error:
            raise HTTPException(400, "The plan picture could not be read.") from error
        record = record_of(sid)
        old = record["frame"] if record and mem.image(record["mask"]) else None
        same = old and all(abs(old[k] - f[k]) < 1e-6 for k in ("x0", "z0", "mpp")) and (old["width"], old["height"]) == (f["width"], f["height"])
        if same:
            mask = record["mask"]
        else:
            # a new plan: a mask with no road (the placements never meet a street there)
            mask = uuid.uuid4().hex[:12]
            path = root / (mask + "-mask.png")
            Image.new("L", (f["width"], f["height"]), 0).save(path)
            from app.images import sha256_file
            mem.add_image(mask, "scene_plan", (name or "Scene plan")[:120] + ".png", path, f["width"], f["height"], sha256_file(path),
                          {"plan": {**f, "scene": sid}, "road_px": 0})
            if old:
                # the scene grew: the saved placements move with the plan's corner (same scale)
                saved = mem.artifact("scatter_" + record["mask"])
                if saved and abs(old["mpp"] - f["mpp"]) < 1e-9:
                    from pathlib import Path
                    moved = shift(json.loads(Path(saved["path"]).read_text()), (old["x0"] - f["x0"]) / f["mpp"], (old["z0"] - f["z0"]) / f["mpp"])
                    target = work / "artifacts" / ("scatter_%s.json" % mask)
                    target.parent.mkdir(exist_ok=True)
                    target.write_text(json.dumps(moved))
                    mem.add_artifact("scatter_" + mask, "scatter", target, {"mask": mask, "count": len(moved)})
        shown.thumbnail((8192, 8192), Image.Resampling.LANCZOS)
        stamp = uuid.uuid4().hex[:8]
        shown.save(root / (mask + "-picture.jpg"), quality=94, subsampling=0)
        record = {"scene": sid, "mask": mask, "frame": f, "name": name[:120], "picture": stamp}
        (root / (sid + ".json")).write_text(json.dumps(record))
        return response(mask, record)

    @app.get("/api/scene-plans/{mask}/picture")
    def picture(mask: str):
        path = root / (safe(mask) + "-picture.jpg")
        if not path.exists():
            raise HTTPException(404, "This plan has no picture.")
        return FileResponse(path, media_type="image/jpeg")

    def imported_plants(sid):
        # plants imported from a file into the scene (3D tab, Import, Foliage: app/scene_foliage.py):
        # where they stand in the file, exactly ([x, y, z, turn, scale] each, stride 5)
        path = work / "imported-scenes" / safe(sid) / "scene.json"
        try:
            doc = json.loads(path.read_text())
        except (OSError, ValueError):
            return []
        out = []
        for g in doc.get("foliage") or []:
            meta = meta_for(g["object_id"]) or {}
            if not g.get("visible", True) or not meta or not g.get("instances"):
                continue
            out.append({"id": g["object_id"], "group": g["id"], "name": g.get("name") or meta.get("name", "plant"), "foliage": True,
                        "lod": meta.get("lod"), "height_m": meta.get("height_m"), "content_revision": meta.get("content_revision"),
                        "stride": 5, "instances": [v for row in g["instances"] for v in row]})
        return out

    @app.get("/api/imported-scenes/{sid}/plants")
    def plants(sid: str):
        imported = imported_plants(sid)
        counted = sum(len(o["instances"]) // 5 for o in imported)
        record = record_of(sid)
        if not record or not mem.image(record["mask"]):
            return {"objects": imported, "copies": counted}
        saved = mem.artifact("scatter_" + record["mask"])
        if not saved:
            return {"objects": imported, "copies": counted, "plan": record["mask"]}
        from pathlib import Path
        scatter = scatter_for(json.loads(Path(saved["path"]).read_text()))
        if not scatter:
            return {"objects": imported, "copies": counted, "plan": record["mask"]}
        found, problems = copies(scatter, record["frame"])
        objects = list(imported)
        for oid, values in found.items():
            meta = meta_for(oid) or {}
            objects.append({"id": oid, "name": meta.get("name", "object"), "foliage": bool(meta.get("foliage")), "lod": meta.get("lod"),
                            "height_m": meta.get("height_m"), "content_revision": meta.get("content_revision"),
                            "instances": [round(v, 4) for v in values]})
        return {"plan": record["mask"], "objects": objects, "copies": sum(len(o["instances"]) // o.get("stride", 4) for o in objects), "problems": problems}


# ----------------------------------------------------------------- scattering on surface islands
# A "surface" placement: copies scattered inside chosen islands of one material slot of the
# imported scene, seen from above (ui/scene-islands.js finds the islands and scatters; the
# copies are kept as laid, like an automatic placement's).
def surface_settings(raw):
    raw = raw if isinstance(raw, dict) else {}
    def rng(key, lo, hi, default):
        v = raw.get(key, default)
        a, b = (float(v[0]), float(v[1])) if isinstance(v, (list, tuple)) and len(v) == 2 else default
        a, b = max(lo, min(hi, a)), max(lo, min(hi, b))
        return [min(a, b), max(a, b)]
    return {"slot": str(raw.get("slot", ""))[:80], "slot_name": str(raw.get("slot_name", ""))[:160],
            "islands": [int(i) for i in (raw.get("islands") or [])][:5000],
            "spacing_m": max(0.05, min(500.0, float(raw.get("spacing_m", 4.0)))),
            "seed": int(raw.get("seed", 1)) & 0xFFFFFFFF,
            "scale": rng("scale", 0.05, 20.0, (0.85, 1.15)), "rotate": rng("rotate", -360.0, 360.0, (0.0, 360.0))}


def surface_items(raw, limit=60000):
    out = []
    for it in (raw or [])[:limit]:
        try:
            out.append({"id": str(it["id"])[:24], "object": str(it["object"])[:12], "x": float(it["x"]), "y": float(it["y"]),
                        "a": float(it.get("a", 0.0)), "s": max(0.01, min(50.0, float(it.get("s", 1.0))))})
        except (KeyError, TypeError, ValueError):
            continue
    return out
