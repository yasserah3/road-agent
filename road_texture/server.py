"""
Road Texture Agent - local server.

Run:  python server.py        then open http://127.0.0.1:8765

Everything stays on your machine. Nothing is sent anywhere.

What is real today:
  - uploads, stored and recorded in memory
  - noise isolation by subtraction
  - junction detection, classification and overlay
  - the memory database: step log, keyed situations, attempts, trees

What is not built yet (these endpoints say so honestly instead of pretending):
  - Stage A analysis, the three methods
  - Stage B training
  - generation
"""

import functools
import hashlib
import math
import json
import os
import threading
import time
import mimetypes
import re
import uuid
from collections import OrderedDict
from pathlib import Path

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from PIL import Image, ImageDraw

import numpy as np

# scripts as JavaScript whatever the system says (some Windows set-ups say text/plain,
# and browsers will not run a module script, like the 3D tab's, with that type)
mimetypes.add_type("text/javascript", ".js")

MIXED_VERSIONS = ("An update zip only fits the version just before it. Unzip the full download (part 1: app, "
                  "part 2: the rest) into a new, empty folder, then copy your workspace folder into it.")


def _missing_program_files():
    """
    The program's own files that its code imports but this folder lacks: an
    update zip unzipped over a copy older than the version it was made for.
    Read from the imports themselves (server.py and app/*.py), so the list
    never needs keeping.
    """
    here = Path(__file__).parent
    pat = re.compile(r"^\s*(?:from app\.(\w+) import|from app import ([\w ,]+)|import app\.(\w+))", re.M)
    wanted = set()
    for f in [here / "server.py"] + sorted((here / "app").glob("*.py")):
        try:
            text = f.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        for m in pat.finditer(text):
            if m.group(2):
                wanted.update(part.split(" as ")[0].strip() for part in m.group(2).split(","))
            else:
                wanted.add(m.group(1) or m.group(3))
    return sorted("app/%s.py" % n for n in wanted
                  if n and not (here / "app" / (n + ".py")).exists() and not (here / "app" / n).is_dir())


_missing = _missing_program_files()
if _missing:
    raise SystemExit("\n  This program folder mixes two versions: %s %s missing.\n  %s\n"
                     % (", ".join(_missing), "is" if len(_missing) == 1 else "are", MIXED_VERSIONS))

from app import analysis as A
from app import progress as prog
from app import images as I
from app import generation as G
from app import junctions as J
from app import model3d as M3
from app import library as LIB
from app import looks as LK
from app import autoplace as AP
from app import buildings as BLD
from app import placements as PL
from app import property_info as PI
from app import object_types as OT
from app import tiles as TL
from app import objects as OB
from app import quadmesh as QMB
from app import bridges as BRG
from app import streets as ST
from app import islands as ISL
from app import formats as FMT
from app import decals as DC
from app import roadmarks as RM
from app import lanes as LN
from app import patches as PT
from app.generation import prepare_mask as _prep
from app import routing as R
from app import training as T
from app.memory import Memory

ROOT = Path(__file__).parent
VERSION = "2026.10.18-coords20"   # must match UI_VERSION in ui/app.js


def _workspace_path():
    """
    Where everything learned is kept. By default the 'workspace' folder next
    to this file. To keep it somewhere else, for example so that updates can
    never touch it, write its full path into a file called workspace.txt next
    to this file, or set the RTA_WORKSPACE environment variable.
    """
    import os
    env = os.environ.get("RTA_WORKSPACE", "").strip()
    if env:
        return Path(env).expanduser()
    cfg = ROOT / "workspace.txt"
    if cfg.exists():
        text = cfg.read_text(encoding="utf-8").strip().strip('"')
        if text:
            return Path(text).expanduser()
    return ROOT / "workspace"


WORK = _workspace_path().resolve()
_FRESH = not (WORK / "memory.db").exists()
UPLOADS = WORK / "uploads"
ARTIFACTS = WORK / "artifacts"
OBJECTS = WORK / "objects"
PACKAGES = WORK / "packages"
BUILDINGS = WORK / "buildings"
for d in (UPLOADS, ARTIFACTS, OBJECTS, PACKAGES, BUILDINGS):
    d.mkdir(parents=True, exist_ok=True)

mem = Memory(WORK / "memory.db")
app = FastAPI(title="Road Texture Agent")
from app import model_uploads
model_uploads.register(app, WORK)
ERRORS = WORK / "errors"


@app.exception_handler(Exception)
async def _unexpected(request, exc):
    """
    An unexpected error: say what broke and where, instead of a bare 500, and
    keep the full details in workspace/errors so they can be sent on.
    """
    import traceback, time as _t
    from fastapi.responses import JSONResponse
    from app.storage import is_full,message,StorageFullError
    if is_full(exc):
        # Logging to the same full drive can fail too; preserve the useful response.
        return JSONResponse(status_code=507,content={'detail':exc.strerror if isinstance(exc,StorageFullError) else message(WORK)})
    tb = traceback.extract_tb(exc.__traceback__)
    ours = [f for f in tb if "road-texture-agent" in f.filename.replace("\\", "/") or "/app/" in f.filename.replace("\\", "/")]
    where = ours[-1] if ours else (tb[-1] if tb else None)
    at = ("%s line %d, in %s" % (Path(where.filename).name, where.lineno, where.name)) if where else "unknown place"
    ERRORS.mkdir(parents=True, exist_ok=True)
    report = ERRORS / ("error-%s.txt" % _t.strftime("%Y%m%d-%H%M%S"))
    report.write_text("Road Texture Agent %s\n%s %s\n\n%s" % (
        VERSION, request.method, request.url.path,
        "".join(traceback.format_exception(type(exc), exc, exc.__traceback__))), encoding="utf-8")
    # one of the program's own files missing or older than the others: say what to do
    name = getattr(exc, "name", None) or ""
    hint = (". This program folder mixes two versions. " + MIXED_VERSIONS
            if isinstance(exc, ImportError) and (name == "app" or name.startswith("app.")) else "")
    return JSONResponse(status_code=500, content={
        "detail": "%s: %s (at %s). Full report saved to %s%s" % (type(exc).__name__, exc, at, report, hint)})
_sm = mem.summary()
print("\n  Road Texture Agent version %s" % VERSION)
print("  Program folder: %s" % ROOT)
print("  Workspace: %s" % WORK)
print("  %s: %d trained pairs, %d steps recorded\n" % (
    "NEW, EMPTY workspace created here" if _FRESH else "Existing workspace", _sm.get("trained_pairs", 0), _sm.get("steps", 0)))
if _FRESH:
    print("  If you expected your earlier training: stop the server and copy your old 'workspace'")
    print("  folder here, or put its path into workspace.txt next to server.py.\n")
if mem.moved:
    print("  %d file references were full paths (from an earlier version, another folder or another" % mem.moved)
    print("  computer): each now points into this workspace, by its place in it, so the workspace")
    print("  can be moved or copied to another computer.\n")

ROLES = {"material", "line", "noisy", "pair_mask", "pair_photo", "gen_mask", "sidewalk"}


@app.get("/api/health")
def health():
    return {"ok": True, "engine": "partial", "memory": mem.summary(),
            "workspace": str(WORK), "fresh": _FRESH, "version": VERSION}


# ------------------------------------------------------------------ uploads
@app.post("/api/upload")
async def upload(file: UploadFile = File(...), role: str = Form(...), pair: str = Form("")):
    if role not in ROLES:
        raise HTTPException(400, f"unknown role: {role}")
    ext = Path(file.filename or "image.png").suffix.lower() or ".png"
    if ext not in {".png", ".jpg", ".jpeg", ".webp"}:
        raise HTTPException(400, "use PNG, JPEG or WebP")
    image_id = uuid.uuid4().hex[:12]
    path = UPLOADS / f"{image_id}{ext}"
    path.write_bytes(await file.read())

    try:
        w, h = I.size_of(path)
    except Exception:
        path.unlink(missing_ok=True)
        raise HTTPException(400, "could not read that image")

    meta = {"pair": pair}
    if role in {"pair_mask", "gen_mask"}:
        meta["road_px"] = I.road_pixels(path)

    mem.add_image(image_id, role, file.filename or path.name, path, w, h,
                  I.sha256_file(path), meta)
    step = mem.record("upload", f"loaded {role}: {file.filename} ({w} x {h})",
                      {"image_id": image_id, "role": role, "pair": pair,
                       "width": w, "height": h, **meta})
    return {"id": image_id, "role": role, "name": file.filename, "width": w, "height": h,
            "url": f"/api/image/{image_id}", "step": step, **meta}


@app.get("/api/image/{image_id}")
def get_image(image_id: str):
    rec = mem.image(image_id)
    if not rec:
        raise HTTPException(404, "unknown image")
    return FileResponse(rec["path"])


@app.get("/api/artifact/{artifact_id}")
def get_artifact(artifact_id: str):
    rec = mem.artifact(artifact_id)
    if not rec:
        raise HTTPException(404, "unknown artifact")
    return FileResponse(rec["path"])


# ------------------------------------------------------------ noise isolate
@app.post("/api/noise")
def noise(payload: dict):
    clean, noisy = mem.image(payload.get("clean")), mem.image(payload.get("noisy"))
    if not clean or not noisy:
        raise HTTPException(400, "need both material images")
    art_id = uuid.uuid4().hex[:12]
    out = ARTIFACTS / f"noise_{art_id}.png"
    res = I.isolate_noise(clean["path"], noisy["path"], out)
    if not res.get("ok"):
        mem.record("noise_failed", f"could not isolate noise: {res['error']}", res)
        raise HTTPException(400, res["error"])
    mem.add_artifact(art_id, "noise", out, res)
    mem.record("noise", f"isolated noise, average difference {res['mean']}",
               {"artifact": art_id, "clean": clean["id"], "noisy": noisy["id"], **res})
    return {"artifact": art_id, "url": f"/api/artifact/{art_id}", **res}


# --------------------------------------------------------------- junctions
# ---- progress of the long jobs, for the console: the page sends an id with the job
# ("progress") and asks /api/progress/{id} about once a second while it waits. Each
# plan is the job's stages with their share of its time, measured on a city-sized map
# (seconds on the 3.7 x 2.5 km test map, 3328 x 2304 px, 1.1 m per px)
GEN_PLAN = [("preparing", 0.5), ("mask", 5.0), ("junctions", 5.0), ("areas", 1.0), ("material_open", 3.0),
            ("material_edge", 3.0), ("material_junction", 4.0), ("wear", 2.5), ("markings", 1.0),
            ("finishing", 8.0), ("saving", 0.5), ("islands", 5.0)]
ISLANDS_PLAN = [("materials", 3.0), ("mask", 5.0), ("islands", 2.0), ("texture", 20.0), ("saving", 3.0)]
EXPORT_PLAN = [("preparing", 0.5), ("materials", 6.0), ("junctions", 5.0), ("groups", 3.0), ("streets", 2.0),
               ("patches", 4.0), ("sidewalks", 24.0), ("apron", 24.0), ("road", 19.0), ("sidewalk_meshes", 15.0),
               ("objects", 0.5), ("blocks", 58.0), ("lamps", 1.0), ("writing", 1.5), ("check", 3.0)]
TRAIN_PLAN = [("pairs", 8.0), ("libraries", 2.0)]
PRIME_PLAN = [("material", 3.0), ("line", 2.0), ("noise", 2.0), ("trees", 1.0)]
TILES_PLAN = [("tiles", 1.0)]
JUNCTIONS_PLAN = [("junctions", 1.0)]
AUTOPLACE_PLAN = [("islands", 1.0)]


def _write_json(path, obj):
    """
    A settings file the page saves while it may be reading it (lane choices, island slots,
    placements...): written beside it and put in place whole, so a read never finds it half
    written (an empty file, read at that moment, failed to load).
    """
    path = Path(path)
    tmp = path.with_name(f".{path.name}.{uuid.uuid4().hex[:8]}.tmp")
    tmp.write_text(json.dumps(obj))
    os.replace(tmp, path)


def tracked(name, plan):
    """Run an endpoint as a job the console can follow (when the page sent an id)."""
    def wrap(fn):
        @functools.wraps(fn)
        def inner(payload: dict):
            jid = payload.get("progress") if isinstance(payload, dict) else None
            with prog.job(str(jid)[:64] if jid else None, name, plan):
                return fn(payload)
        return inner
    return wrap


@app.get("/api/progress/{jid}")
def progress_of(jid: str):
    snap = prog.of(jid)
    return snap if snap else {"id": jid, "unknown": True}


@app.post("/api/junctions")
@tracked("Finding junctions", JUNCTIONS_PLAN)
def junctions(payload: dict):
    rec = mem.image(payload.get("image"))
    if not rec:
        raise HTTPException(400, "unknown image")
    limit = float(payload.get("divider_limit_px", J.DIVIDER_LIMIT_PX))
    prog.stage("junctions", "finding the junctions")
    result = J.detect(I.load_gray(rec["path"]), limit)

    art_id = uuid.uuid4().hex[:12]
    out = ARTIFACTS / f"junctions_{art_id}.png"
    J.overlay(result, out)

    clean = [{k: v for k, v in j.items() if k != "segment"} for j in result["junctions"]]
    for j in clean:
        j["arms"] = [{k: v for k, v in a.items() if k != "segment"} for a in j["arms"]]

    mem.add_artifact(art_id, "junction_overlay", out,
                     {"image": rec["id"], "summary": result["summary"]})
    (ARTIFACTS / f"junctions_{art_id}.json").write_text(
        json.dumps({"summary": result["summary"], "junctions": clean}, indent=2))
    mem.record("junctions",
               f"found {result['summary']['junctions']} junctions in {rec['name']}",
               {"image": rec["id"], "artifact": art_id, "summary": result["summary"],
                "junctions": clean})
    return {"artifact": art_id, "overlay_url": f"/api/artifact/{art_id}",
            "summary": result["summary"], "junctions": clean}


# ------------------------------------------------------------------ memory
@app.get("/api/memory")
def memory_summary():
    return {**mem.summary(), "workspace": str(WORK), "fresh": _FRESH}


@app.get("/api/memory/steps")
def memory_steps(limit: int = 100, kind: str = ""):
    return {"steps": mem.steps(limit, kind or None)}


@app.get("/api/memory/recall")
def memory_recall(key: str):
    return mem.recall(key)


@app.get("/api/memory/trees")
def memory_trees():
    return {name: mem.tree(name) for name in mem.tree_names()}


@app.post("/api/memory/attempt")
def memory_attempt(payload: dict):
    """Records a review decision: accepted, rejected or flagged, with its reason."""
    key = payload.get("key")
    route = payload.get("route")
    outcome = payload.get("outcome")
    if not key or not route or outcome not in {"accepted", "rejected", "flagged"}:
        raise HTTPException(400, "need key, route and outcome")
    mem.touch_situation(key, payload.get("tree", "material"), payload.get("features", {}))
    step = mem.record("review", f"{route} {outcome} at {key}", payload)
    mem.add_attempt(key, route, outcome, payload.get("reason"), step)
    return mem.recall(key)


# ------------------------------------------------------- not built yet
@app.post("/api/prime")
@tracked("Priming", PRIME_PLAN)
def prime(payload: dict):
    """Stage A: analyse the three reference images and create the three trees."""
    need = ["material", "line", "noisy"]
    have = {r: mem.image(payload.get(r)) for r in need}
    missing = [r for r in need if not have[r]]
    if missing:
        raise HTTPException(400, f"missing: {', '.join(missing)}")

    # the noise tree learns from the difference, not the raw noisy image
    noise_art = uuid.uuid4().hex[:12]
    noise_path = ARTIFACTS / f"noise_{noise_art}.png"
    diff = I.isolate_noise(have["material"]["path"], have["noisy"]["path"], noise_path)
    if not diff.get("ok"):
        raise HTTPException(400, diff["error"])

    prog.stage("material", "analysing the material photo")
    material = A.analyse_material(have["material"]["path"])
    prog.stage("line", "analysing the line image")
    line = A.analyse_line(have["line"]["path"])
    prog.stage("noise", "analysing the wear image")
    noise = A.analyse_noise(noise_path)
    prog.stage("trees", "building the trees")

    # keep the patch libraries: generation draws real fragments from these
    libs, previews = {}, {}
    for name, res in (("material", material), ("line", line), ("noise", noise)):
        patches = res["patches"].pop("_patches", None)
        res["patches"].pop("_masks", None)
        lib_id = uuid.uuid4().hex[:12]
        libs[name] = lib_id
        if patches is not None and len(patches):
            np.savez_compressed(ARTIFACTS / f"patches_{lib_id}.npz", patches=patches)
            sheet = ARTIFACTS / f"patches_{lib_id}.png"
            A.contact_sheet(patches, sheet)
            mem.add_artifact(lib_id, "patch_library", sheet,
                             {"kind": name, "count": int(len(patches)),
                              "size_px": int(patches.shape[1]),
                              "npz": str(ARTIFACTS / f"patches_{lib_id}.npz")})
            previews[name] = f"/api/artifact/{lib_id}"

    trees = A.build_trees(material, line, noise, libs)
    for name, tree in trees.items():
        mem.save_tree(name, tree, source="stage A priming")

    fingerprints = {"material": material, "line": line, "noise": noise}
    fp_id = uuid.uuid4().hex[:12]
    (ARTIFACTS / f"fingerprints_{fp_id}.json").write_text(json.dumps(fingerprints, indent=2))
    mem.add_artifact(fp_id, "fingerprints", ARTIFACTS / f"fingerprints_{fp_id}.json", {})
    mem.add_artifact(noise_art, "noise", noise_path, diff)

    dash = line["dash"]
    mem.record("prime",
               "priming finished: " + (dash["reading"] if dash.get("found")
                                       else "no dash pattern measured"),
               {"images": {r: payload.get(r) for r in need},
                "fingerprints": fp_id, "libraries": libs,
                "material": material["neighbours"], "noise_coverage": noise["coverage"],
                "dash": dash, "trees": list(trees)})

    return {"ok": True, "fingerprints": fingerprints, "libraries": libs,
            "library_previews": previews, "noise_url": f"/api/artifact/{noise_art}",
            "trees": list(trees)}


def _priming_tone():
    """The tone measured on the material-alone image during priming."""
    tree = mem.tree("material")
    if not tree:
        return None
    route = tree["children"]["no"]["children"]["1.5 m or more"]
    primed = route.get("primed_fallback") or route
    return (primed.get("params") or {}).get("tone")


def _pair_labels():
    return {p["id"]: f"{p['mask_name']} + {p['photo_name']}" for p in mem.trained_pairs()}


TILE_DEFAULTS = {"photo_width_m": 2.0, "tile_m": 4.0, "px": 1024, "variants": 3,
                 "sidewalk_width_m": 2.0}


def _priming_closeup():
    """The 'material with noise' photo from the latest priming run."""
    step = next(iter(mem.steps(1, "prime")), None)
    if not step:
        return None
    img_id = (step["payload"].get("images") or {}).get("noisy")
    rec = mem.image(img_id) if img_id else None
    return rec["path"] if rec else None


# Training tiles are written once and read back by generation: PNG level 3 is lossless like the
# default 6, 3x quicker to write, and about 2 % larger.
TILE_PNG_LEVEL = 3


def _build_tiles(settings=None):
    """
    Seamless tiles for each part of the road, several variants each.

    Close-up detail from the priming photo; each part's tone and contrast from
    the pair at the top of its order. Rebuilt whenever the libraries change.
    """
    prev = mem.latest_artifact("tileset")
    # later wins: defaults, then the last saved settings, then what was asked for now
    cfg = {**TILE_DEFAULTS, **((prev or {}).get("meta", {}).get("settings", {})), **(settings or {})}
    src_path = _priming_closeup()
    if not src_path:
        return {"ok": False, "reason": "run priming first: tiles take their detail from the close-up photo"}
    src = np.array(Image.open(src_path).convert("RGB"))

    # each part's tone and contrast from the pair at the top of its order
    pairs = {p["id"]: p for p in mem.trained_pairs()}
    stats = {}
    for part in TL.PARTS:
        top = next(iter(mem.index(part)), None)
        g = (pairs.get(top["pair_id"], {}).get("groups", {}).get(part) or {}) if top else {}
        stats[part] = {"tone": g.get("mean"), "contrast": g.get("local_contrast")}
    base_c = stats["open"]["contrast"] or next((v["contrast"] for v in stats.values() if v["contrast"]), None)
    prime_tone = _priming_tone()

    set_id = uuid.uuid4().hex[:12]
    tiles = {}
    # every tile is built at the open road's tone; each part's own tone is kept
    # separately and applied through vertex colours at 3D export, where it can
    # fade smoothly from one part to the next instead of changing at a hard line
    part_tones = {p: (stats[p]["tone"] if stats[p]["tone"] is not None else prime_tone) for p in TL.PARTS}
    common = part_tones["open"] if part_tones["open"] is not None else prime_tone
    prog.stage("tiles", "building the material tiles")
    n_tiles, made = (len(TL.PARTS) + 2) * int(cfg["variants"]), 0
    for part in TL.PARTS:
        tone = common
        ratio = (stats[part]["contrast"] / base_c) if (stats[part]["contrast"] and base_c) else 1.0
        tiles[part] = []
        for v in range(int(cfg["variants"])):
            made += 1; prog.part(made / n_tiles); prog.note(f"building the material tiles: {part} {v + 1}")
            tile, info = TL.build_tile(src, float(cfg["photo_width_m"]), float(cfg["tile_m"]),
                                       int(cfg["px"]), tone=tone, contrast_ratio=ratio, seed=v + 1)
            aid = f"tile_{set_id}_{part}_{v + 1}"
            path = ARTIFACTS / f"{aid}.png"
            Image.fromarray(tile).save(path, compress_level=TILE_PNG_LEVEL)
            meta = {"part": part, "variant": v + 1, "seam": TL.seam_score(tile),
                    "noticeability": TL.noticeability(tile), "tone": tone,
                    "contrast_ratio": round(ratio, 3), **info}
            mem.add_artifact(aid, "tile", path, meta)
            tiles[part].append({"id": aid, "url": f"/api/artifact/{aid}", **meta})

    # sidewalk: from the paving close-up if there is one, else light concrete.
    # kerb stone and kerb face: light concrete
    paving = next(iter(mem.images("sidewalk")), None)
    tiles["sidewalk"] = []
    for v in range(int(cfg["variants"])):
        if paving:
            psrc = np.array(Image.open(paving["path"]).convert("RGB"))
            tile, info = TL.build_paving_tile(psrc, float(cfg["sidewalk_width_m"]), float(cfg["tile_m"]),
                                              int(cfg["px"]), seed=v + 1)
        else:
            tile, info = TL.concrete_placeholder(src, float(cfg["photo_width_m"]), float(cfg["tile_m"]),
                                                 int(cfg["px"]), seed=v + 11)
        aid = f"tile_{set_id}_sidewalk_{v + 1}"
        path = ARTIFACTS / f"{aid}.png"
        Image.fromarray(tile).save(path, compress_level=TILE_PNG_LEVEL)
        meta = {"part": "sidewalk", "variant": v + 1,
                "seam": None if info.get("method") == "pattern" else TL.seam_score(tile),
                "noticeability": None if info.get("method") == "pattern" else TL.noticeability(tile),
                **{k: v2 for k, v2 in info.items() if k in ("method", "repeats", "period_px", "covers_m")}}
        mem.add_artifact(aid, "tile", path, meta)
        tiles["sidewalk"].append({"id": aid, "url": f"/api/artifact/{aid}", **meta})
    ktile, kinfo = TL.concrete_placeholder(src, float(cfg["photo_width_m"]), float(cfg["tile_m"]),
                                           max(256, int(cfg["px"]) // 2), tone=185.0, seed=21)
    aid = f"tile_{set_id}_kerbstone_1"
    Image.fromarray(ktile).save(ARTIFACTS / f"{aid}.png", compress_level=TILE_PNG_LEVEL)
    kmeta = {"part": "kerbstone", "variant": 1, "seam": TL.seam_score(ktile),
             "noticeability": TL.noticeability(ktile), "method": "light concrete"}
    mem.add_artifact(aid, "tile", ARTIFACTS / f"{aid}.png", kmeta)
    tiles["kerbstone"] = [{"id": aid, "url": f"/api/artifact/{aid}", **kmeta}]

    manifest = {"settings": cfg, "tiles": tiles, "part_tones": part_tones, "tile_tone": common,
                "sidewalk_source": "paving photo" if paving else "placeholder concrete",
                "mm_per_px": round(float(cfg["tile_m"]) / int(cfg["px"]) * 1000, 2)}
    mpath = ARTIFACTS / f"tileset_{set_id}.json"
    mpath.write_text(json.dumps(manifest, indent=2))
    # older tile sets are no longer used: drop their files
    for row in mem.db.execute("SELECT id, path FROM artifacts WHERE kind IN ('tile','tileset')").fetchall():
        if set_id not in row["id"] and not row["path"].endswith(f"tileset_{set_id}.json"):
            Path(mem.resolve(row["path"])).unlink(missing_ok=True)
            mem.db.execute("DELETE FROM artifacts WHERE id=?", (row["id"],))
    mem.db.commit()
    mem.add_artifact(f"tileset_{set_id}", "tileset", mpath, manifest)
    mem.record("tiles", f"built {sum(len(v) for v in tiles.values())} tiles, "
               f"{manifest['mm_per_px']} mm per pixel", {"settings": cfg})
    return {"ok": True, "id": set_id, **manifest}


def _rebuild_libraries(note: str):
    """
    Rebuild the ordered index for each part of the road.

    Nothing is merged. Each pair keeps its own library, and the index lists the
    pairs in order of weight: how much road a pair supplied times how much its
    look has been trusted so far. The agent reads the list top to bottom.
    """
    pairs = mem.trained_pairs()
    trees = {name: mem.tree(name) for name in ("material", "noise", "lines")}
    if not all(trees.values()):
        raise HTTPException(400, "run priming first: the trees do not exist yet")
    labels = _pair_labels()

    report = {}
    for part in ("junction", "edge", "open"):
        rows = []
        for p in pairs:
            g = p["groups"].get(part) or {}
            f = p["patch_files"].get(part)
            if not f or not Path(f).exists() or not g.get("usable"):
                continue
            rows.append({"pair_id": p["id"], "pixels": int(g.get("pixels") or 0),
                         "patches": int(g.get("patches") or 0),
                         "size_px": int(g.get("patch_size_px") or 0), "npz": f})
        mem.set_index(part, rows)
        report[part] = [{"rank": r["rank"], "pair_id": r["pair_id"],
                         "label": labels.get(r["pair_id"], r["pair_id"]),
                         "pixels": r["pixels"], "patches": r["patches"],
                         "size_px": r["size_px"], "confidence": r["confidence"],
                         "weight": round(r["weight"])}
                        for r in mem.index(part)]

    # merged libraries from the previous design are no longer used
    for row in mem.db.execute(
            "SELECT id, path, meta FROM artifacts WHERE kind='patch_library'").fetchall():
        meta = json.loads(row["meta"])
        if str(meta.get("kind", "")).startswith("merged."):
            for f in (Path(mem.resolve(row["path"])), Path(mem.resolve(meta.get("npz", "")) or "/nonexistent")):
                if f.exists():
                    f.unlink()
            mem.db.execute("DELETE FROM artifacts WHERE id=?", (row["id"],))
    mem.db.commit()

    # routes now point at the index for their part; the primed route stays as last resort
    def point(route, part):
        primed = route.get("primed_fallback")
        if primed is None and str(route.get("source", "")).startswith("stage A"):
            primed = dict(route, id=route["id"] + ".primed",
                          lesson="Kept from priming, the last resort if every trained pair is rejected.")
        new = dict(route)
        n = len(report[part])
        new["params"] = dict(route.get("params", {}), library_index=part)
        new["source"] = f"stage B, ordered index of {n} pair{'s' if n != 1 else ''}"
        new["lesson"] = (f"Reads the {part} index top to bottom: {n} pair{'s' if n != 1 else ''}, "
                         f"each used whole so its photo's look is never mixed with another's.")
        if primed is not None:
            new["primed_fallback"] = primed
        return new

    # line width as a share of road width, learned from every pair that showed paint.
    # A weighted median, so one odd photo cannot drag it far.
    samples = sorted((p["groups"]["_paint"]["line_ratio"], p["groups"]["_paint"]["paint_px"])
                     for p in pairs
                     if (p["groups"].get("_paint") or {}).get("line_ratio"))
    line_ratio = None
    if samples:
        total = sum(w for _, w in samples)
        run = 0
        for r_, w in samples:
            run += w
            if run >= total / 2:
                line_ratio = r_
                break
    dash_route = trees["lines"]["children"]["yes"]["children"]["no"]
    dash_route["params"] = dict(dash_route.get("params", {}),
                                width_ratio=line_ratio, width_ratio_pairs=len(samples))
    report["lines"] = {"width_ratio": line_ratio, "pairs": len(samples)}

    m = trees["material"]
    m["children"]["yes"] = point(m["children"]["yes"], "junction")
    br = m["children"]["no"]["children"]
    br["under 1.5 m"] = point(br["under 1.5 m"], "edge")
    br["1.5 m or more"] = point(br["1.5 m or more"], "open")
    for name, tree in trees.items():
        mem.save_tree(name, tree, source=note)

    changes = [f"{part}: {len(rows)} pair{'s' if len(rows) != 1 else ''} in order"
               + (f", first is {rows[0]['label']}" if rows else ", none usable, priming is used")
               for part, rows in report.items() if part != "lines"]
    lr = report["lines"]
    changes.append(f"lines: {lr['width_ratio']*100:.1f}% of road width, learned from "
                   f"{lr['pairs']} pair{'s' if lr['pairs'] != 1 else ''}" if lr["width_ratio"]
                   else "lines: no painted lines found in the pairs, the fixed width is used")
    mem.record("rebuild", f"{note}: index rebuilt from {len(pairs)} pair(s)",
               {"index": report})
    tiles = _build_tiles()
    if tiles.get("ok"):
        changes.append(f"tiles: {sum(len(v) for v in tiles['tiles'].values())} rebuilt, "
                       f"{tiles['mm_per_px']} mm per pixel")
    return {"pairs": len(pairs), "index": report, "changes": changes}


@app.post("/api/train")
@tracked("Training", TRAIN_PLAN)
def train(payload: dict):
    """
    Stage B: measure any pair not measured before, then rebuild the libraries.

    Pairs already trained on are not measured again, so adding three pairs to
    ten costs three pairs of work, not thirteen.
    """
    mpp = float(payload.get("metres_per_pixel", 0.25))
    pairs = payload.get("pairs") or []
    if not pairs:
        raise HTTPException(400, "no pairs given")
    if not all(mem.tree(n) for n in ("material", "noise", "lines")):
        raise HTTPException(400, "run priming first: the trees do not exist yet")

    reports, added, skipped = [], 0, 0
    prog.stage("pairs", "measuring the pairs")
    for n, pair in enumerate(pairs, start=1):
        prog.part((n - 1) / len(pairs)); prog.note(f"measuring pair {n} of {len(pairs)}")
        mask, photo = mem.image(pair.get("mask")), mem.image(pair.get("photo"))
        if not mask or not photo:
            raise HTTPException(400, f"pair {n}: missing mask or photo")
        existing = mem.find_trained_pair(mask["id"], photo["id"], mpp)
        if existing:
            skipped += 1
            continue

        label = f"pair {n} ({mask['name']})"
        res = T.analyse_pair(mask["path"], photo["path"], mpp)
        if not res.get("ok"):
            mem.record("train_failed", f"{label}: {res['error']}", {"pair": pair})
            raise HTTPException(400, f"{label}: {res['error']}")

        pair_id = uuid.uuid4().hex[:12]
        files, groups = {}, {}
        for group, g in res["groups"].items():
            patches = g["patches"].pop("_patches", None)
            pmasks = g["patches"].pop("_masks", None)
            groups[group] = {**g["stats"], "usable": g["usable"],
                             "patch_size_px": g.get("patch_size_px"),
                             "share_of_road": g["share_of_road"],
                             "patches": g["patches"].get("count", 0)}
            if patches is not None and len(patches):
                f = ARTIFACTS / f"pair_{pair_id}_{group}.npz"
                if pmasks is not None:
                    np.savez_compressed(f, patches=patches, masks=pmasks)
                else:
                    np.savez_compressed(f, patches=patches)
                files[group] = str(f)
        groups["_paint"] = {k: res["paint"].get(k) for k in
                            ("line_width_px", "line_ratio", "paint_px", "share_of_road")}
        mem.add_trained_pair(pair_id, mask, photo, mpp, res["road_px"],
                             res["junctions"]["junctions"], groups, files)
        mem.record("train_pair", f"{label}: measured {res['road_px']:,} road pixels",
                   {"pair_id": pair_id, "mask": mask["id"], "photo": photo["id"],
                    "metres_per_pixel": mpp, "groups": groups})
        reports.append({"pair": label, "pair_id": pair_id,
                        "junctions": res["junctions"]["junctions"],
                        "road_px": res["road_px"], "paint": res["paint"],
                        "road_width_px": res.get("road_width_px"),
                        "road_width_m": res.get("road_width_m"),
                        "resolution": res.get("resolution"),
                        "kerb_band": res.get("kerb_band"),
                        "groups": {k: {"share_of_road": v["share_of_road"],
                                       "stats": v["stats"], "usable": v["usable"],
                                       "patches": v["patches"].get("count", 0),
                                       "patch_size_px": v.get("patch_size_px")}
                                   for k, v in res["groups"].items()}})
        added += 1

    prog.stage("libraries", "rebuilding the libraries and tiles")
    rebuilt = _rebuild_libraries(f"training: {added} new pair(s)")
    return {"ok": True, "added": added, "already_trained": skipped,
            "pairs": reports, "rebuilt": rebuilt, "memory": mem.summary()}


@app.get("/api/pairs")
def list_pairs():
    """Every pair the agent has been trained on."""
    out = []
    for p in mem.trained_pairs():
        out.append({
            "id": p["id"], "mask": p["mask_name"], "photo": p["photo_name"],
            "mask_id": p["mask_id"], "photo_id": p["photo_id"],
            "scale": p["scale"], "road_px": p["road_px"], "junctions": p["junctions"],
            "groups": {g: {"pixels": v.get("pixels"), "patches": v.get("patches"),
                           "usable": v.get("usable"), "tone": v.get("mean")}
                       for g, v in p["groups"].items()},
            "created": p["created"],
        })
    return {"pairs": out}


@app.delete("/api/pairs/{pair_id}")
def delete_pair(pair_id: str):
    """Delete one pair and rebuild the libraries without it."""
    rec = mem.delete_trained_pair(pair_id)
    if not rec:
        raise HTTPException(404, "unknown pair")
    for f in rec["patch_files"].values():
        p = Path(f)
        if p.exists():
            p.unlink()
    mem.drop_from_index(pair_id)
    mem.record("pair_deleted", f"deleted pair {rec['mask_name']} + {rec['photo_name']}",
               {"pair_id": pair_id})
    rebuilt = _rebuild_libraries("pair deleted")
    return {"ok": True, "deleted": pair_id, "rebuilt": rebuilt}


# the parts a library material can stand in for, and the tiles each replaces
# square: the blocks and islands between the roads (by default paved as the sidewalks)
MATERIAL_PARTS = {"street": ("open", "edge", "junction"), "sidewalk": ("sidewalk",), "kerb": ("kerbstone",),
                  "square": ("block",)}


def _apply_materials(tileset, choice, match_tone):
    """
    Put the chosen library materials (app/scans) in place of the trained tiles:
    for each part (street, sidewalk, kerb) its id, or "tiles" to keep yours.
    With match_tone, a material's colour takes on the mean colour of the tile it
    replaces. Returns {part: material name} for what was replaced.
    """
    used = {}
    tile_m = float(tileset["settings"]["tile_m"])
    px = int(tileset["settings"].get("px", 1024))
    for part, tile_parts in MATERIAL_PARTS.items():
        mid = choice.get(part)
        if not mid or mid in ("tiles", "same"):
            continue
        e = LIB.entry(mid)
        if not e or e["kind"] not in LIB.KINDS_FOR_PART[part]:
            raise ValueError(f"{mid} is not a {part} material in the library")
        def tone_of(t):
            own = (tileset["tiles"].get(t) or [None])[0]
            if own is None and part in ("kerb", "square"):
                own = (tileset["tiles"].get("sidewalk") or [None])[0]
            if not match_tone or own is None:
                return None
            return np.asarray(Image.open(own["path"]).convert("RGB")).reshape(-1, 3).mean(axis=0).tolist()
        if part == "street":
            # streets: fresh tiles made from the scan's patches, as many variants as your
            # own tiles and different ones for open road, the kerb band and junctions, so
            # no street shows the scan repeating; with match tone, each takes its part's tone
            n = max(1, int(tileset["settings"].get("variants", 3)))
            for i, t in enumerate(tile_parts):
                tone = tone_of(t)
                tileset["tiles"][t] = [LIB.tile_for(mid, tile_m, px, ARTIFACTS / "library", tone, variant=i * n + v + 1)
                                       for v in range(n)]
            used[part] = e["name"] + f" ({n * len(tile_parts)} random tiles" + (", toned to yours)" if tone is not None else ")")
        elif e["kind"] == "ground":
            # desert and ground: fresh tiles made from the scan's patches (no joints to
            # keep on a grid), several, in its own colour (it replaces nothing of yours)
            n = max(1, int(tileset["settings"].get("variants", 3)))
            for t in tile_parts:
                tileset["tiles"][t] = [LIB.tile_for(mid, tile_m, px, ARTIFACTS / "library", None, variant=v + 1)
                                       for v in range(n)]
            used[part] = e["name"]
        else:
            # paving and kerbs: the scan itself, so its joints stay on their grid
            tone = tone_of(tile_parts[0])
            rec = LIB.tile_for(mid, tile_m, px, ARTIFACTS / "library", tone)
            for t in tile_parts:
                tileset["tiles"][t] = [rec]
            used[part] = e["name"] + (" (toned to your tiles)" if tone is not None else "")
    return used


def _island_tiles(tileset, slots, match_tone):
    """
    The tiles of each island material slot: {slot: {"tiles", "name", "kind"}}.
    A slot on "same" is left out: its islands are laid as all the others (the
    Squares choice, or the sidewalks'). Desert and ground: fresh tiles made from
    the scan's patches, several, in its own colour; paving and concrete: the
    scan itself, toned as the squares are with match tone.
    """
    out = {}
    tile_m = float(tileset["settings"]["tile_m"])
    px = int(tileset["settings"].get("px", 1024))
    n = max(1, int(tileset["settings"].get("variants", 3)))
    for s, slot in enumerate(slots):
        mid = slot.get("material")
        if not mid or mid in ("same", "tiles") or str(mid).startswith("sea:"):
            continue
        e = LIB.entry(mid)
        if not e or e["kind"] not in LIB.KINDS_FOR_PART["island"]:
            raise ValueError(f"{mid} is not an island material in the library")
        if e["kind"] == "ground":
            recs = [LIB.tile_for(mid, tile_m, px, ARTIFACTS / "library", None, variant=v + 1) for v in range(n)]
        else:
            own = (tileset["tiles"].get("sidewalk") or [None])[0]
            tone = (np.asarray(Image.open(own["path"]).convert("RGB")).reshape(-1, 3).mean(axis=0).tolist()
                    if match_tone and own is not None else None)
            recs = [LIB.tile_for(mid, tile_m, px, ARTIFACTS / "library", tone)]
        out[s] = {"tiles": recs, "name": e["name"], "kind": e["kind"]}
        # ground: a second ground material in patches through it (the slot's mix, or the
        # library's partner), its tone halfway to this one's so patches differ in grain more than hue
        mix = slot.get("mix") or {}
        bid = e.get("mix_with") if mix.get("material", "auto") == "auto" else mix.get("material")
        be = LIB.entry(bid) if bid and bid != "none" and bid != mid else None
        if e["kind"] == "ground" and be and be["kind"] == "ground" and mix.get("amount", ISL.MIX_AMOUNT) > 0:
            a_mean = np.asarray(Image.open(recs[0]["path"]).convert("RGB")).reshape(-1, 3).mean(axis=0)
            b_mean = np.asarray(Image.open(LIB.DIR / be["colour"]).convert("RGB")).reshape(-1, 3).mean(axis=0)
            tone = np.sqrt(np.maximum(a_mean, 1.0) * np.maximum(b_mean, 1.0)).tolist()
            # one tile of it: its patches never repeat in step anyway, and every variant then shares
            # the same three pictures (the GLB and the photo render hold them once)
            out[s]["mix"] = {"tiles": [LIB.tile_for(bid, tile_m, px, ARTIFACTS / "library", tone, variant=1)],
                             "name": be["name"], "amount": float(mix.get("amount", ISL.MIX_AMOUNT)),
                             "size_m": float(mix.get("size_m", ISL.MIX_SIZE_M)), "seed": s}
    return out


def _tileset_with_paths():
    """Your latest tileset with each tile's file, or None when there are no tiles yet."""
    row = mem.latest_artifact("tileset")
    if not row or not row["meta"].get("tiles"):
        return None
    tileset = json.loads(json.dumps(row["meta"]))
    for part, lst in tileset["tiles"].items():
        for tile in lst:
            tile["path"] = mem.artifact(tile["id"])["path"]
    return tileset


def _islands_for(gid, tileset, payload):
    """
    The island materials of a generation for the 3D model and the islands
    texture: its numbered islands, which slot each picked island is in, and
    each slot's tiles. None when the generation has no numbered islands (made
    before they were numbered).
    """
    lab_art = mem.artifact(f"{gid}_islandmap")
    if not lab_art or not Path(lab_art["path"]).exists():
        return None
    lab = ISL.load_labels(lab_art["path"])
    slots = ISL.slot_list(payload.get("island_slots"))
    looks = _island_tiles(tileset, slots, bool(payload.get("match_tone", True)))
    slot_of = {k: s for k, s in ISL.resolve(slots, lab).items() if s in looks}
    return {"labels": lab, "slot_of": slot_of, "looks": looks, "seed": int(payload.get("seed", 7))}


def _your_tile(part):
    """Your trained tile that a part (street, sidewalk, kerb) uses, with its file and the tileset's id, or None."""
    row = mem.latest_artifact("tileset")
    if not row or not row["meta"].get("tiles"):
        return None
    tiles = row["meta"]["tiles"]
    names = list(MATERIAL_PARTS[part]) + (["sidewalk"] if part in ("kerb", "square") else [])
    tile = next((tiles[t][0] for t in names if tiles.get(t)), None)
    art = mem.artifact(tile["id"]) if tile else None
    if not art or not Path(art["path"]).exists():
        return None
    return {**tile, "path": art["path"], "tileset": row["id"], "tile_m": float(row["meta"]["settings"]["tile_m"])}


@app.get("/api/materials")
def list_materials():
    """
    The scanned material library: what each part (street, sidewalk, kerb) can
    use; and for each part whether you have trained tiles for it (their ball's
    version, so a new tileset shows a new picture).
    """
    yours = {}
    for part in MATERIAL_PARTS:
        t = _your_tile(part)
        yours[part] = t["tileset"] if t else None
    return {"parts": {p: list(k) for p, k in LIB.KINDS_FOR_PART.items()},
            "yours": yours,
            "materials": [{k: e.get(k) for k in ("id", "name", "kind", "size_m", "source", "title", "authors", "licence", "pattern", "mix_with")}
                          for e in LIB.materials()]}


@app.get("/api/materials/tiles/{part}/ball")
def your_tiles_ball(part: str):
    """Your trained tile for a part on a ball, with the bump and roughness the 3D model gives it."""
    if part not in MATERIAL_PARTS:
        raise HTTPException(404, "no such part")
    t = _your_tile(part)
    if t is None:
        raise HTTPException(404, "no material tiles yet")
    cache = ARTIFACTS / "library" / f"ball_tiles_{t['id']}_{part}.png"
    if not cache.exists():
        from app import surface as SF
        import io as _io
        img = Image.open(t["path"]).convert("RGB")
        kind = "asphalt" if part == "street" else ("concrete" if part == "kerb" else M3._sidewalk_kind(t))
        nrm, rgh = SF.maps(img, (t["tile_m"], t["tile_m"]), kind, source="scan")[:2]
        normal = np.asarray(Image.open(_io.BytesIO(nrm)).convert("RGB")).astype(np.float32) / 127.5 - 1.0
        rough = np.asarray(Image.open(_io.BytesIO(rgh)).convert("L")).astype(np.float32) / 255.0
        cache.parent.mkdir(parents=True, exist_ok=True)
        cache.write_bytes(LIB.ball(np.asarray(img), normal, rough, (t["tile_m"], t["tile_m"])))
    return Response(content=cache.read_bytes(), media_type="image/png", headers={"Cache-Control": "max-age=86400"})


@app.get("/api/materials/{mid}/ball")
def material_ball(mid: str):
    """A library material on a ball (PNG), at its real size, lit to show its bump and roughness."""
    data = LIB.material_ball(mid, ARTIFACTS / "library")
    if data is None:
        raise HTTPException(404, "no such material")
    return Response(content=data, media_type="image/png", headers={"Cache-Control": "max-age=86400"})


# ------------------------------------------------------------------ looks
# The 3D tab's Look panel: your saved looks and imported colour tables (LUTs),
# kept in workspace/looks; the ones that ship with the program in app/looks.
LOOKS = LK.Store(WORK / "looks")


@app.get("/api/looks")
def list_looks():
    return {"looks": LOOKS.look_list(), "luts": LOOKS.lut_list()}


@app.post("/api/looks")
def save_look(payload: dict):
    """Save a look: {"name", "settings", "id" (optional: overwrite your look with this id), "sky_context" (optional),
    "scene" (optional: the sky, time of day, sky rotation and strength, clouds)}."""
    lk = LOOKS.save_look(payload.get("name") or "My look", payload.get("settings") or {}, payload.get("id"), payload.get("sky_context"),
                         payload.get("scene"))
    mem.record("look_save", "saved look %s" % lk["name"], {"id": lk["id"], "sky_context": lk.get("sky_context")})
    return lk


@app.delete("/api/looks/{lid}")
def delete_look(lid: str):
    if not LOOKS.delete_look(lid):
        raise HTTPException(404, "no such look of yours")
    return {"ok": True}


@app.post("/api/looks/import")
async def import_look(file: UploadFile = File(...)):
    """A LUT (.cube, or a Hald CLUT .png) or a look file downloaded from the Look panel (.json)."""
    raw = await file.read()
    if len(raw) > 40 * 1024 * 1024:
        raise HTTPException(400, "%s is too large for a LUT or a look (over 40 MB)" % file.filename)
    try:
        out = LOOKS.import_file(file.filename or "lut.cube", raw)
    except ValueError as e:
        raise HTTPException(400, str(e))
    mem.record("look_import", "imported %s" % file.filename, {k: v["id"] for k, v in out.items() if v})
    return out


@app.get("/api/looks/lut/{lid}")
def lut_file(lid: str):
    text = LOOKS.lut_text(lid)
    if text is None:
        raise HTTPException(404, "no such LUT")
    return Response(content=text, media_type="text/plain", headers={"Cache-Control": "no-cache"})


@app.delete("/api/looks/lut/{lid}")
def delete_lut(lid: str):
    if not LOOKS.delete_lut(lid):
        raise HTTPException(404, "no such LUT of yours")
    return {"ok": True}


# ------------------------------------------------------------------ skies
# The 3D tab's HDRI skies: the ones that come with the program (ui/skies, CC0 from Poly
# Haven: a sharp picture of the sky and a small HDR of its light each) and your own
# (.hdr, .exr, or a .jpg or .png panorama), kept in workspace/skies with a note of what
# kind of light they are (day, sunset, overcast or night: it decides the street lamps
# and the exposure, since HDR pictures do not say how bright they really are).
SKIES_BUILTIN = ROOT / "ui" / "skies"
SKIES = WORK / "skies"
SKY_KINDS = ("day", "sunset", "overcast", "night")
SKY_EXT = {".hdr", ".exr", ".jpg", ".jpeg", ".png"}


def _sky_meta(sid):
    f = SKIES / f"{sid}.json"
    return json.loads(f.read_text()) if re.fullmatch(r"[0-9a-f]{12}", sid or "") and f.exists() else None


@app.get("/api/skies")
def list_skies():
    built = json.loads((SKIES_BUILTIN / "skies.json").read_text()).get("skies", []) if (SKIES_BUILTIN / "skies.json").exists() else []
    out = [{**e, "builtin": True, "background_url": f"skies/{e['background']}", "light_url": f"skies/{e['light']}",
            "thumb_url": f"skies/{e['thumb']}"} for e in built]
    if SKIES.exists():
        for f in sorted(SKIES.glob("*.json"), key=lambda p: p.stat().st_mtime):
            m = json.loads(f.read_text())
            out.append({**m, "builtin": False, "file_url": f"/api/skies/{m['id']}/file"})
    return {"skies": out, "kinds": list(SKY_KINDS)}


@app.post("/api/skies/import")
async def import_sky(file: UploadFile = File(...), kind: str = Form("day")):
    """Your own sky: an equirectangular (2:1) panorama, HDR (.hdr, .exr) or not (.jpg, .png)."""
    name = Path(file.filename or "sky.hdr").name
    ext = Path(name).suffix.lower()
    if ext not in SKY_EXT:
        raise HTTPException(400, "use an .hdr or .exr file (or a .jpg or .png panorama)")
    raw = await file.read()
    if len(raw) > 400 * 1024 * 1024:
        raise HTTPException(400, f"{name} is too large (over 400 MB)")
    SKIES.mkdir(parents=True, exist_ok=True)
    sid = uuid.uuid4().hex[:12]
    (SKIES / f"{sid}{ext}").write_bytes(raw)
    meta = {"id": sid, "name": Path(name).stem.replace("_", " ")[:60], "file": f"{sid}{ext}", "format": ext[1:],
            "kind": kind if kind in SKY_KINDS else "day", "original": name}
    (SKIES / f"{sid}.json").write_text(json.dumps(meta, indent=2))
    mem.record("sky_import", f"imported sky {name}", {"id": sid})
    return {**meta, "builtin": False, "file_url": f"/api/skies/{sid}/file"}


@app.post("/api/skies/{sid}")
def update_sky(sid: str, payload: dict):
    """Your sky's name or kind of light."""
    m = _sky_meta(sid)
    if not m:
        raise HTTPException(404, "no such sky of yours")
    if payload.get("kind") in SKY_KINDS:
        m["kind"] = payload["kind"]
    if payload.get("name"):
        m["name"] = str(payload["name"])[:60]
    (SKIES / f"{sid}.json").write_text(json.dumps(m, indent=2))
    return {**m, "builtin": False, "file_url": f"/api/skies/{sid}/file"}


@app.get("/api/skies/{sid}/file")
def sky_file(sid: str):
    m = _sky_meta(sid)
    if not m or not (SKIES / m["file"]).exists():
        raise HTTPException(404, "no such sky")
    return FileResponse(SKIES / m["file"], headers={"Cache-Control": "max-age=86400"})


@app.delete("/api/skies/{sid}")
def delete_sky(sid: str):
    m = _sky_meta(sid)
    if not m:
        raise HTTPException(404, "no such sky of yours")
    (SKIES / m["file"]).unlink(missing_ok=True)
    (SKIES / f"{sid}.json").unlink(missing_ok=True)
    return {"ok": True}


@app.get("/api/materials/{mid}/thumb")
def material_thumb(mid: str):
    data = LIB.thumbnail(mid)
    if data is None:
        raise HTTPException(404, "no such material")
    return Response(content=data, media_type="image/jpeg", headers={"Cache-Control": "max-age=86400"})


def _surface_choice(v):
    """Surface detail: "scan" (scanned maps where bundled, else the tile's grain), "grain", or off."""
    if v is True or v == "scan":
        return "scan"
    return "grain" if v == "grain" else False


def _bridge_list(raw):
    out = []
    for b in raw or []:
        try:
            out.append({"cx": float(b["cx"]), "cy": float(b["cy"]), "length": max(4.0, float(b["length"])),
                        "width": max(4.0, float(b["width"])), "angle": float(b.get("angle", 0.0))})
        except (KeyError, TypeError, ValueError):
            continue
    return out


# ------------------------------------------------------------------ objects
@app.post("/api/objects/import")
async def import_object(file: UploadFile = File(...), package: str = Form(""), foliage: str = Form(""),
                        front: str = Form("+y")):
    """
    Import a GLB, OBJ or FBX object: normalised to metres, footprint centred,
    base at 0. With a package, the object becomes a new slot of that package
    instead of a layer of its own. Plants (foliage) are imported the same way,
    marked foliage, or into a foliage package. front: which way its front faces in
    the file ("+y", "+x", "-y", "-x", as Blender shows the axes): it is turned so
    its front is this app's, +Y.
    """
    front = str(front).strip().lower()
    if front not in OB.FRONT_TURN:
        raise HTTPException(400, "front must be +y, +x, -y or -x")
    name = Path(file.filename or "object").name
    ext = name.lower().rsplit(".", 1)[-1]
    if ext not in ("glb", "obj", "fbx"):
        raise HTTPException(400, "use a GLB, OBJ or FBX file")
    pk = None
    if package:
        package = _safe_id(package)
        pk = _package(package)
        if pk is None:
            raise HTTPException(404, "unknown package")
    oid = uuid.uuid4().hex[:12]
    folder = OBJECTS / oid
    folder.mkdir(parents=True, exist_ok=True)
    src = folder / ("source." + ext)
    src.write_bytes(await file.read())
    plant = bool(pk.get("foliage") if pk is not None else foliage.strip().lower() in ("1", "true", "yes"))
    try:
        parts, info = OB.load(src, keep_alpha=plant)          # a plant's leaves keep their cut-out
    except Exception as e:
        import shutil
        shutil.rmtree(folder, ignore_errors=True)
        raise HTTPException(400, "could not read %s: %s" % (name, e))
    if front != "+y":
        info.update(OB.face_front(parts, front))                # its front made +Y, as every object here
    OB.save(parts, folder)
    meta = {"name": Path(name).stem, "file": name, "format": ext, "scale": 1.0, "turn": 0, "front": front, **info}
    if plant:
        meta["foliage"] = True
    if pk is not None:
        meta["package"] = package
        pk["slots"].append({"object": oid, "weight": 1.0})
        _save_package(package, pk)
    (folder / "meta.json").write_text(json.dumps(meta))
    mem.record("object_import", "imported %s: %.2f x %.2f x %.2f m%s" % (
        name, info["width_m"], info["depth_m"], info["height_m"],
        " into package %s" % pk["name"] if pk is not None else ""), {"id": oid, **meta})
    return {"id": oid, **meta}


def _object_meta(oid):
    f = OBJECTS / oid / "meta.json"
    return json.loads(f.read_text()) if f.exists() else None


@app.get("/api/objects")
def list_objects():
    out = []
    for d in sorted(OBJECTS.glob("*"), key=lambda p: p.stat().st_mtime):
        m = _object_meta(d.name)
        if m and not m.get('scene_only'):
            if m.get('building'):
                source=BUILDINGS/(m['building']+'.json')
                try:
                    current=BLD.check(json.loads(source.read_text()),building_id=m['building']) if source.exists() else None
                    m['source_current_revision']=current['revision'] if current else None
                    m['source_missing']=current is None
                    m['source_stale']=current is not None and current['revision']!=m.get('source_revision')
                except ValueError:
                    m['source_missing']=True
            out.append({"id": d.name, **m})
    return {"objects": out}


@app.get("/api/objects/{oid}")
def get_object(oid: str):
    # one object with its meta (properties such as its collider): the Object editor opened from a
    # plant / array card reads it, so it shows what was saved
    oid = _safe_id(oid)
    m = _object_meta(oid)
    if not m:
        raise HTTPException(404, "unknown object")
    return {"id": oid, **m}


@app.post("/api/objects/{oid}")
def update_object(oid: str, payload: dict):
    """Change an object's scale, for files whose units were written inconsistently."""
    oid = _safe_id(oid)
    m = _object_meta(oid)
    if not m:
        raise HTTPException(404, "unknown object")
    if "scale" in payload:
        m["scale"] = max(1e-4, float(payload["scale"]))
    if "turn" in payload:
        m["turn"] = int(payload["turn"]) % 4      # quarter turns, for objects modelled facing elsewhere
    if "properties" in payload:
        try:props=PI.clean(payload["properties"])
        except ValueError as error:raise HTTPException(400,str(error))
        if not m.get('building') and (props.get('units') or props.get('floors')):
            from app.imported_building import validate_units,validate_floor_volumes
            try:
                validate_floor_volumes(props.get('floors'),m)
                validate_units(props.get('units',[]),props.get('floors'))
            except ValueError as error:raise HTTPException(400,str(error))
        m["properties"] = props
        m['content_revision']=uuid.uuid4().hex[:12]
    _write_json(OBJECTS / oid / "meta.json", m)
    return {"id": oid, **m}


@app.get('/api/objects/{oid}/unit-context')
def object_unit_context(oid:str):
    oid=_safe_id(oid);meta=_object_meta(oid)
    if not meta:raise HTTPException(404,'unknown object')
    out={k:meta.get(k) for k in ('width_m','depth_m','height_m')}
    out['storeys']=[]
    if meta.get('building'):
        source=OBJECTS/oid/'building_source.json'
        if not source.exists():raise HTTPException(409,'Update this building object to edit its published unit assignments.')
        model=BLD.check(json.loads(source.read_text(encoding='utf-8')),building_id=meta['building'])
        out['storeys']=[{'id':s['id'],'kind':s['kind'],'height_m':s['height_m'],'rooms':[{'id':r['id'],'name':r['name']} for r in s['rooms']]} for s in model['storeys'] if s['kind']=='floor']
    return out


@app.get('/api/objects/{oid}/imported-setup')
def imported_building_setup(oid:str):
    from app import imported_building as IB
    oid=_safe_id(oid);meta=_object_meta(oid)
    if not meta:raise HTTPException(404,'unknown object')
    if meta.get('building'):raise HTTPException(400,'Use the structured building room assignments for this object.')
    folder=OBJECTS/oid
    with _building_lock:
        cache=folder/'imported-setup-v3.json'
        if cache.exists():doc=json.loads(cache.read_text(encoding='utf-8'))
        else:
            parts=OB.load_saved(folder);doc=IB.analyze(parts,meta)
            temporary=cache.with_suffix('.tmp');temporary.write_text(json.dumps(doc),encoding='utf-8');temporary.replace(cache)
        return {**doc,'model_url':f'/api/objects/{oid}/imported-setup/model','width_m':meta['width_m'],'depth_m':meta['depth_m'],'height_m':meta['height_m']}


@app.get('/api/objects/{oid}/imported-setup/model')
def imported_building_setup_model(oid:str):
    from app import imported_building as IB
    oid=_safe_id(oid);meta=_object_meta(oid)
    if not meta:raise HTTPException(404,'unknown object')
    if meta.get('building'):raise HTTPException(400,'This is a structured building.')
    folder=OBJECTS/oid;path=folder/'imported-setup-v1.glb'
    if (folder/'native-ref.json').exists():
        from app import native_glb as NG
        ref=json.loads((folder/'native-ref.json').read_text());path=folder/'native-local.glb'
        if not NG.complete(path):
            from app.object_materials import derived_source
            document,binary=NG.extract(derived_source(folder,(folder/ref['source']).resolve()),ref['nodes'],__import__('numpy').asarray(ref['transform']));NG.write(path,document,binary)
        return FileResponse(path,media_type='model/gltf-binary')

    with _building_lock:
        if not path.exists():
            temporary=path.with_suffix('.tmp');IB.write_preview(temporary,OB.load_saved(folder));temporary.replace(path)
    return FileResponse(path,media_type='model/gltf-binary')


@app.get("/api/object-types")
def get_object_types():
    """Workspace-persistent categories, types and their typed field definitions."""
    return OT.load(WORK / "object-types.json")


@app.post("/api/object-types")
def save_object_types(payload: dict):
    """Save a validated object-type library without touching existing object assignments."""
    try:
        return OT.save(WORK / "object-types.json", payload)
    except (TypeError, ValueError) as error:
        raise HTTPException(400, str(error))


@app.post("/api/property-images")
async def upload_property_image(file: UploadFile = File(...)):
    """Store a resized raster with no original metadata; HTML embeds it once by ID."""
    import io
    from PIL import ImageOps
    data = await file.read(5 * 1048576 + 1)
    if len(data) > 5 * 1048576:
        raise HTTPException(400, "Choose an image smaller than 5 MB")
    try:
        with Image.open(io.BytesIO(data)) as source:
            if source.format not in ("JPEG", "PNG", "WEBP") or source.width * source.height > 25000000:
                raise ValueError("Choose a PNG, JPEG or WebP image up to 25 megapixels")
            image = ImageOps.exif_transpose(source).convert("RGBA")
            image.thumbnail((1024, 1024))
            background = Image.new("RGB", image.size, "white")
            background.paste(image, mask=image.getchannel("A"))
            output = io.BytesIO()
            background.save(output, format="JPEG", quality=85)
            encoded = output.getvalue()
    except (OSError, ValueError, Image.DecompressionBombError) as error:
        raise HTTPException(400, str(error) or "Cannot read this image")
    image_id = hashlib.sha256(encoded).hexdigest()
    folder = WORK / "property-images"
    folder.mkdir(exist_ok=True)
    path = folder / (image_id + ".jpg")
    if not path.exists():
        path.write_bytes(encoded)
    return {"id": image_id, "url": "/api/property-images/" + image_id}


@app.get("/api/property-images/{image_id}")
def property_image(image_id: str):
    if not re.fullmatch(r"[0-9a-f]{64}", image_id):
        raise HTTPException(404, "unknown property image")
    folder = WORK / "property-images"
    png_path = folder / (image_id + ".png")
    if png_path.is_file():
        return FileResponse(png_path, media_type="image/png")
    path = folder / (image_id + ".jpg")
    if not path.is_file():
        raise HTTPException(404, "property image is missing; choose the image again")
    return FileResponse(path, media_type="image/jpeg")


@app.post("/api/property-images/{image_id}/depth360")
def generate_property_image_depth360(image_id: str):
    """Generate a 360° depth map and selectable element segmentation map for a panorama image."""
    if not re.fullmatch(r"[0-9a-f]{64}", image_id):
        raise HTTPException(404, "unknown property image")
    folder = WORK / "property-images"
    src_path = folder / (image_id + ".jpg")
    if not src_path.is_file():
        src_path = folder / (image_id + ".png")
    if not src_path.is_file():
        raise HTTPException(404, "panorama image is missing; upload it again")
    try:
        from app.pano_depth import generate_pano_depth_and_elements
        return generate_pano_depth_and_elements(src_path, folder)
    except Exception as exc:
        raise HTTPException(500, f"Could not generate 360° depth map: {exc}")


@app.get("/api/webui/projects")
def list_webui_projects():
    folder = WORK / "webui-projects"
    if not folder.is_dir():
        return {"projects": []}
    out = []
    for p in sorted(folder.glob("*.json")):
        try:
            out.append(json.loads(p.read_text(encoding="utf-8")))
        except Exception:
            continue
    return {"projects": out}


@app.post("/api/webui/projects")
async def save_webui_project(req: Request):
    body = await req.json()
    if not isinstance(body, dict) or not isinstance(body.get("nodes"), list):
        raise HTTPException(400, "Invalid Web UI project payload")
    pid = re.sub(r"[^a-zA-Z0-9_-]", "_", str(body.get("id") or "default"))[:64] or "default"
    body["id"] = pid
    folder = WORK / "webui-projects"
    folder.mkdir(parents=True, exist_ok=True)
    (folder / f"{pid}.json").write_text(json.dumps(body, indent=2), encoding="utf-8")
    return {"ok": True, "id": pid}


@app.delete("/api/webui/projects/{pid}")
def delete_webui_project(pid: str):
    safe = re.sub(r"[^a-zA-Z0-9_-]", "_", str(pid))[:64]
    path = WORK / "webui-projects" / f"{safe}.json"
    if path.is_file():
        path.unlink()
    return {"ok": True, "id": safe}


@app.post("/api/webui/export-zip")
async def export_webui_zip(req: Request):
    import io, zipfile
    from fastapi.responses import Response
    body = await req.json()
    html = str(body.get("html") or "")
    css = str(body.get("css") or "")
    js = str(body.get("js") or "")
    name = re.sub(r"[^a-zA-Z0-9_-]+", "-", str(body.get("name") or "webui-project")).strip("-").lower() or "webui-project"
    readme = (
        f"Road Texture Agent — Web UI Export ({name})\n"
        "===========================================\n\n"
        "Separate editable files:\n"
        "  - index.html   Website structure, pages, header, footer & Client HTML 3D frame\n"
        "  - styles.css   Theme variables, glassmorphism, layout & animations\n"
        "  - app.js       Page routing, scroll transitions, login gate & interactive events\n\n"
        "To connect your exported 3D scene:\n"
        "  Place your exported 3D HTML file next to index.html and name it client-3d.html\n"
        "  (or update the iframe src inside index.html / the Client HTML node).\n"
    )
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("index.html", html)
        zf.writestr("styles.css", css)
        zf.writestr("app.js", js)
        zf.writestr("README.txt", readme)
    return Response(
        content=buf.getvalue(),
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{name}-webui.zip"'},
    )


# ------------------------------------------------------------------ Unified Projects, Preferences & Live System Metrics
_CPU_PREV = {"idle": 0, "total": 0}
_WORK_SIZE_CACHE = {"ts": 0.0, "bytes": 0}
_GPU_INFO_CACHE = {"ts": 0.0, "gpus": []}


def _folder_size_bytes(path: Path) -> int:
    now = time.time()
    if now - _WORK_SIZE_CACHE["ts"] < 30.0 and _WORK_SIZE_CACHE["ts"] > 0:
        return _WORK_SIZE_CACHE["bytes"]
    total = 0
    if path.exists():
        for root, _dirs, files in os.walk(path):
            for fn in files:
                try:
                    total += (Path(root) / fn).stat().st_size
                except OSError:
                    pass
    _WORK_SIZE_CACHE["ts"] = now
    _WORK_SIZE_CACHE["bytes"] = total
    return total


def _read_gpu_info():
    now = time.time()
    if now - _GPU_INFO_CACHE["ts"] < 2.0 and _GPU_INFO_CACHE["ts"] > 0:
        return _GPU_INFO_CACHE["gpus"]
    import subprocess
    gpus = []
    try:
        out = subprocess.check_output(
            ["nvidia-smi", "--query-gpu=name,utilization.gpu,memory.used,memory.total", "--format=csv,noheader,nounits"],
            stderr=subprocess.DEVNULL,
            timeout=1.0,
            text=True,
        )
        for idx, line in enumerate(out.strip().splitlines()):
            parts = [p.strip() for p in line.split(",")]
            if len(parts) >= 4:
                gpus.append({
                    "index": idx,
                    "name": parts[0],
                    "util_pct": float(parts[1] or 0),
                    "mem_used_mb": float(parts[2] or 0),
                    "mem_total_mb": float(parts[3] or 0),
                })
    except Exception:
        pass
    _GPU_INFO_CACHE["ts"] = now
    _GPU_INFO_CACHE["gpus"] = gpus
    return gpus


def _read_system_metrics():
    import shutil
    cpu_count = os.cpu_count() or 4
    cpu_pct = 0.0
    ram_total_mb = 0.0
    ram_used_mb = 0.0
    proc_rss_mb = 0.0
    try:
        import psutil  # type: ignore
        cpu_pct = float(psutil.cpu_percent(interval=None))
        vm = psutil.virtual_memory()
        ram_total_mb = round(vm.total / 1048576.0, 1)
        ram_used_mb = round(vm.used / 1048576.0, 1)
        proc_rss_mb = round(psutil.Process(os.getpid()).memory_info().rss / 1048576.0, 1)
    except Exception:
        # Lightweight /proc fallback on Linux
        try:
            with open("/proc/stat", "r", encoding="utf-8") as f:
                parts = f.readline().split()[1:]
                vals = [int(x) for x in parts[:8]]
                idle = vals[3] + (vals[4] if len(vals) > 4 else 0)
                total = sum(vals)
                if _CPU_PREV["total"] > 0 and total > _CPU_PREV["total"]:
                    d_total = total - _CPU_PREV["total"]
                    d_idle = idle - _CPU_PREV["idle"]
                    cpu_pct = round(max(0.0, min(100.0, 100.0 * (1.0 - d_idle / max(1, d_total)))), 1)
                _CPU_PREV["idle"] = idle
                _CPU_PREV["total"] = total
        except Exception:
            try:
                load1 = os.getloadavg()[0]
                cpu_pct = round(min(100.0, (load1 / max(1, cpu_count)) * 100.0), 1)
            except Exception:
                cpu_pct = 0.0
        try:
            mem = {}
            with open("/proc/meminfo", "r", encoding="utf-8") as f:
                for line in f:
                    k, v = line.split(":", 1)
                    mem[k.strip()] = int(v.strip().split()[0])
            ram_total_mb = round(mem.get("MemTotal", 0) / 1024.0, 1)
            avail = mem.get("MemAvailable", mem.get("MemFree", 0))
            ram_used_mb = round(max(0, mem.get("MemTotal", 0) - avail) / 1024.0, 1)
        except Exception:
            pass
        try:
            with open("/proc/self/status", "r", encoding="utf-8") as f:
                for line in f:
                    if line.startswith("VmRSS:"):
                        proc_rss_mb = round(int(line.split()[1]) / 1024.0, 1)
                        break
        except Exception:
            pass

    disk = shutil.disk_usage(str(WORK if WORK.exists() else Path.cwd()))
    work_mb = round(_folder_size_bytes(WORK) / 1048576.0, 2)
    gpus = _read_gpu_info()
    return {
        "ts": time.time(),
        "cpu_count": cpu_count,
        "cpu_pct": round(cpu_pct, 1),
        "ram_used_mb": ram_used_mb,
        "ram_total_mb": ram_total_mb,
        "proc_rss_mb": proc_rss_mb,
        "disk_path": str(WORK.resolve()),
        "disk_total_gb": round(disk.total / 1073741824.0, 1),
        "disk_used_gb": round(disk.used / 1073741824.0, 1),
        "disk_free_gb": round(disk.free / 1073741824.0, 1),
        "work_mb": work_mb,
        "gpus": gpus,
    }


def _default_preferences():
    return {
        "theme": "midnight-cyan",
        "uiScale": 100,
        "graphicsQuality": "high",
        "gpuDevice": "auto",
        "cpuThreads": os.cpu_count() or 4,
        "memoryLimitMb": 4096,
        "vramLimitMb": 2048,
        "diskQuotaGb": 20,
        "diskPath": str(WORK.resolve()),
    }


@app.get("/api/system/metrics")
def get_system_metrics():
    return _read_system_metrics()


@app.get("/api/preferences")
def get_preferences():
    prefs = _default_preferences()
    path = WORK / "preferences.json"
    if path.is_file():
        try:
            saved = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(saved, dict):
                prefs.update(saved)
        except Exception:
            pass
    return {"preferences": prefs, "hardware": _read_system_metrics()}


@app.post("/api/preferences")
async def save_preferences(req: Request):
    body = await req.json()
    if not isinstance(body, dict):
        raise HTTPException(400, "Invalid preferences payload")
    prefs = _default_preferences()
    path = WORK / "preferences.json"
    if path.is_file():
        try:
            prev = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(prev, dict):
                prefs.update(prev)
        except Exception:
            pass
    prefs.update(body)
    WORK.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(prefs, indent=2), encoding="utf-8")
    return {"ok": True, "preferences": prefs}


@app.get("/api/projects")
def list_full_projects():
    folder = WORK / "projects"
    if not folder.is_dir():
        return {"projects": []}
    out = []
    for p in sorted(folder.glob("*.json"), key=lambda x: x.stat().st_mtime, reverse=True):
        try:
            doc = json.loads(p.read_text(encoding="utf-8"))
            out.append({
                "id": doc.get("id") or p.stem,
                "name": doc.get("name") or p.stem,
                "updated_at": doc.get("updated_at") or "",
                "active_tab": doc.get("active_tab") or "view3d",
                "imported_scene_id": doc.get("imported_scene_id") or "",
                "size_bytes": p.stat().st_size,
                "tabs": list((doc.get("tabs") or {}).keys()),
            })
        except Exception:
            continue
    return {"projects": out}


@app.get("/api/projects/{pid}")
def get_full_project(pid: str):
    safe = re.sub(r"[^a-zA-Z0-9_-]", "_", str(pid))[:64]
    path = WORK / "projects" / f"{safe}.json"
    if not path.is_file():
        raise HTTPException(404, "Project not found")
    return json.loads(path.read_text(encoding="utf-8"))


_TERRAIN_SNAPSHOT_FILES = (
    "summary.json", "grid.json", "heightmap.png", "slope_cliffs.png",
    "erosion_flow.png", "elevation.npy", "slope_deg.npy",
    "flow_mask.npy", "sediment_mask.npy", "raw_height.npy", "raw_meta.json",
)


@app.post("/api/projects")
async def save_full_project(req: Request):
    import shutil
    body = await req.json()
    if not isinstance(body, dict):
        raise HTTPException(400, "Invalid project payload")
    raw_id = body.get("id") or f"proj_{uuid.uuid4().hex[:8]}"
    pid = re.sub(r"[^a-zA-Z0-9_-]", "_", str(raw_id))[:64] or f"proj_{uuid.uuid4().hex[:8]}"
    body["id"] = pid
    body["name"] = str(body.get("name") or "Untitled Project").strip()[:120] or "Untitled Project"
    body["updated_at"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    folder = WORK / "projects"
    folder.mkdir(parents=True, exist_ok=True)
    # Snapshot active terrain files alongside the project so reloading restores the exact terrain
    t_snap_dir = folder / f"{pid}_terrain"
    active_tr = _terrain_active_dir()
    wants_terrain = bool((body.get("terrain") or {}).get("active"))
    if wants_terrain and (active_tr / "summary.json").is_file():
        t_snap_dir.mkdir(parents=True, exist_ok=True)
        for fn in _TERRAIN_SNAPSHOT_FILES:
            src = active_tr / fn
            dst = t_snap_dir / fn
            if src.is_file():
                shutil.copy2(src, dst)
            else:
                dst.unlink(missing_ok=True)
        body["has_terrain_snapshot"] = True
    else:
        body["has_terrain_snapshot"] = (t_snap_dir / "summary.json").is_file()
    (folder / f"{pid}.json").write_text(json.dumps(body, indent=2), encoding="utf-8")
    return {"ok": True, "id": pid, "name": body["name"], "updated_at": body["updated_at"], "has_terrain_snapshot": body["has_terrain_snapshot"]}


@app.post("/api/projects/{pid}/restore-terrain")
def restore_project_terrain(pid: str):
    import shutil
    safe = re.sub(r"[^a-zA-Z0-9_-]", "_", str(pid))[:64]
    t_snap_dir = WORK / "projects" / f"{safe}_terrain"
    if not (t_snap_dir / "summary.json").is_file():
        return {"ok": True, "restored": False}
    active_tr = _terrain_active_dir()
    for fn in _TERRAIN_SNAPSHOT_FILES:
        src = t_snap_dir / fn
        dst = active_tr / fn
        if src.is_file():
            shutil.copy2(src, dst)
        else:
            dst.unlink(missing_ok=True)
    try:
        summary = json.loads((active_tr / "summary.json").read_text(encoding="utf-8"))
    except Exception:
        summary = None
    return {"ok": True, "restored": True, "terrain": summary}


@app.delete("/api/projects/{pid}")
def delete_full_project(pid: str):
    import shutil
    safe = re.sub(r"[^a-zA-Z0-9_-]", "_", str(pid))[:64]
    path = WORK / "projects" / f"{safe}.json"
    if path.is_file():
        path.unlink()
    t_snap_dir = WORK / "projects" / f"{safe}_terrain"
    if t_snap_dir.is_dir():
        shutil.rmtree(t_snap_dir, ignore_errors=True)
    return {"ok": True, "id": safe}


# --------------------------------------------------------- Global System Object Library API
def _sys_obj_root() -> Path:
    folder = WORK / "system_objects"
    folder.mkdir(parents=True, exist_ok=True)
    return folder


def _sys_obj_dir(sid: str) -> Path:
    safe = re.sub(r"[^a-zA-Z0-9_-]", "_", str(sid or ""))[:64]
    if not safe:
        raise HTTPException(400, "Invalid system object id")
    return _sys_obj_root() / safe


@app.get("/api/system-objects")
def list_system_objects():
    root = _sys_obj_root()
    out = []
    for d in sorted(root.iterdir(), key=lambda x: x.stat().st_mtime, reverse=True):
        if not d.is_dir():
            continue
        meta_path = d / "meta.json"
        if not meta_path.is_file():
            continue
        try:
            doc = json.loads(meta_path.read_text(encoding="utf-8"))
            mesh_file = doc.get("meshFile") or ""
            mesh_path = (d / mesh_file) if mesh_file else None
            total_bytes = meta_path.stat().st_size + (mesh_path.stat().st_size if mesh_path and mesh_path.is_file() else 0)
            out.append({
                "id": doc.get("id") or d.name,
                "name": doc.get("name") or d.name,
                "category": doc.get("category") or "General",
                "source": doc.get("source") or "object_editor",
                "hasSimulation": bool(doc.get("hasSimulation")),
                "simType": doc.get("simType") or "",
                "simSummary": doc.get("simSummary") or "",
                "meshFormat": doc.get("meshFormat") or "",
                "hasMesh": bool(mesh_path and mesh_path.is_file()),
                "meshUrl": f"/api/system-objects/{doc.get('id') or d.name}/mesh" if (mesh_path and mesh_path.is_file()) else "",
                "primitive": doc.get("primitive") or "",
                "coords": doc.get("coords") or {"position": [0, 0, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1]},
                "materialsCount": int(doc.get("materialsCount") or len(doc.get("materials") or [])),
                "hasCollider": bool((doc.get("collider") or {}).get("enabled")),
                "thumb": doc.get("thumb") or "",
                "size_bytes": total_bytes,
                "updated_at": doc.get("updated_at") or "",
            })
        except Exception:
            continue
    return {"objects": out}


@app.get("/api/system-objects/{sid}")
def get_system_object(sid: str):
    d = _sys_obj_dir(sid)
    meta_path = d / "meta.json"
    if not meta_path.is_file():
        raise HTTPException(404, "System object not found")
    doc = json.loads(meta_path.read_text(encoding="utf-8"))
    mesh_file = doc.get("meshFile") or ""
    if mesh_file and (d / mesh_file).is_file():
        doc["meshUrl"] = f"/api/system-objects/{doc.get('id') or d.name}/mesh"
        doc["hasMesh"] = True
    else:
        doc["meshUrl"] = ""
        doc["hasMesh"] = False
    return doc


@app.get("/api/system-objects/{sid}/mesh")
def get_system_object_mesh(sid: str):
    d = _sys_obj_dir(sid)
    meta_path = d / "meta.json"
    if not meta_path.is_file():
        raise HTTPException(404, "System object not found")
    doc = json.loads(meta_path.read_text(encoding="utf-8"))
    mesh_file = doc.get("meshFile") or ""
    mesh_path = d / mesh_file if mesh_file else None
    if not mesh_path or not mesh_path.is_file():
        raise HTTPException(404, "Mesh file not found")
    ext = mesh_path.suffix.lower()
    media = "model/gltf-binary" if ext == ".glb" else "application/octet-stream"
    return FileResponse(mesh_path, media_type=media, filename=mesh_path.name)


@app.post("/api/system-objects")
async def save_system_object(req: Request):
    import base64
    ctype = (req.headers.get("content-type") or "").lower()
    mesh_bytes = None
    mesh_ext = ".glb"
    if "multipart/form-data" in ctype:
        form = await req.form()
        raw_meta = form.get("meta")
        body = json.loads(raw_meta) if isinstance(raw_meta, str) and raw_meta.strip() else {}
        up = form.get("mesh")
        if up is not None and hasattr(up, "read"):
            mesh_bytes = await up.read()
            fn = getattr(up, "filename", "") or "mesh.glb"
            ext = Path(fn).suffix.lower()
            if ext in (".glb", ".gltf", ".obj", ".fbx"):
                mesh_ext = ext
    else:
        body = await req.json()
        if not isinstance(body, dict):
            raise HTTPException(400, "Invalid system object payload")
        b64_mesh = body.pop("meshBase64", None)
        if isinstance(b64_mesh, str) and b64_mesh:
            if "," in b64_mesh:
                b64_mesh = b64_mesh.split(",", 1)[1]
            mesh_bytes = base64.b64decode(b64_mesh)
            fmt = str(body.get("meshFormat") or "glb").lower().lstrip(".")
            if fmt in ("glb", "gltf", "obj", "fbx"):
                mesh_ext = f".{fmt}"

    raw_id = body.get("id") or f"sysobj_{uuid.uuid4().hex[:8]}"
    sid = re.sub(r"[^a-zA-Z0-9_-]", "_", str(raw_id))[:64] or f"sysobj_{uuid.uuid4().hex[:8]}"
    d = _sys_obj_dir(sid)
    d.mkdir(parents=True, exist_ok=True)

    # Optionally copy an existing scene object mesh by sourcePath/sourceObjectId if no raw mesh bytes sent
    if mesh_bytes is None and body.get("sourceSceneId") and body.get("sourceObjectId"):
        s_scene = re.sub(r"[^a-zA-Z0-9_-]", "_", str(body["sourceSceneId"]))[:64]
        s_obj = re.sub(r"[^a-zA-Z0-9_-]", "_", str(body["sourceObjectId"]))[:64]
        cand_dir = WORK / "imported_scenes" / s_scene / "objects" / s_obj
        for cand_name in ("edited.glb", "model.glb", "mesh.glb", "source.glb", "source.obj", "source.fbx"):
            cp = cand_dir / cand_name
            if cp.is_file():
                mesh_bytes = cp.read_bytes()
                mesh_ext = cp.suffix.lower()
                break

    mesh_file = body.get("meshFile") or ""
    if mesh_bytes is not None and len(mesh_bytes) > 0:
        mesh_file = f"mesh{mesh_ext}"
        (d / mesh_file).write_bytes(mesh_bytes)
        body["meshFormat"] = mesh_ext.lstrip(".")

    now_iso = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    body["id"] = sid
    body["name"] = str(body.get("name") or "Saved Object").strip()[:120] or "Saved Object"
    body["category"] = str(body.get("category") or ("Simulations & VFX" if body.get("hasSimulation") else "3D Objects")).strip()[:64]
    body["meshFile"] = mesh_file
    body["updated_at"] = now_iso
    body.setdefault("created_at", now_iso)
    body.setdefault("coords", {"position": [0, 0, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1]})
    body.setdefault("materials", [])
    body["materialsCount"] = int(body.get("materialsCount") or len(body["materials"]))
    (d / "meta.json").write_text(json.dumps(body, indent=2), encoding="utf-8")
    return {
        "ok": True,
        "id": sid,
        "name": body["name"],
        "hasMesh": bool(mesh_file and (d / mesh_file).is_file()),
        "meshUrl": f"/api/system-objects/{sid}/mesh" if mesh_file else "",
        "updated_at": now_iso,
    }


@app.delete("/api/system-objects/{sid}")
def delete_system_object(sid: str):
    import shutil
    d = _sys_obj_dir(sid)
    if d.is_dir():
        shutil.rmtree(d, ignore_errors=True)
    return {"ok": True, "id": sid}


# ------------------------------------------------------------------ Data Center API
def _dc_project_file(project_id: str) -> Path:
    safe = re.sub(r"[^a-zA-Z0-9_-]", "_", str(project_id or "default"))[:64] or "default"
    folder = WORK / "datacenter"
    folder.mkdir(parents=True, exist_ok=True)
    return folder / f"{safe}.json"


def _dc_default_record(project_id: str) -> dict:
    return {
        "projectId": project_id or "default",
        "clientTypes": [
            {"id": "residential", "name": "Residential", "group": "building", "color": "#34f5c5", "desc": "Apartments, villas, and residential towers", "objects": []},
            {"id": "commercial", "name": "Commercial", "group": "building", "color": "#38bdf8", "desc": "Retail, offices, and mixed-use hubs", "objects": []},
            {"id": "landmark", "name": "Landmark / Amenity", "group": "asset", "color": "#f59e0b", "desc": "Clubhouses, plazas, parks, and hero landmarks", "objects": []},
        ],
        "objectAssignments": {},
        "events": [],
        "link": {
            "targetKind": "folder",
            "locationMode": "local",
            "localPath": "",
            "serverUrl": "",
            "lastTestedAt": "",
            "lastStatus": None,
        },
        "updated_at": "",
    }


def _dc_load_record(project_id: str) -> dict:
    path = _dc_project_file(project_id)
    rec = _dc_default_record(project_id)
    if path.is_file():
        try:
            saved = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(saved, dict):
                rec.update(saved)
        except Exception:
            pass
    return rec


_GLB_TEX_SIZE_CACHE: dict[tuple[str, int, int], int] = {}


def _glb_embedded_texture_bytes(fp: Path, st_mtime_ns: int, st_size: int) -> int:
    """Read only the GLB JSON chunk header to sum exact embedded image bufferView byteLengths."""
    key = (str(fp), st_mtime_ns, st_size)
    cached = _GLB_TEX_SIZE_CACHE.get(key)
    if cached is not None:
        return cached
    tex_bytes = 0
    try:
        import struct
        with fp.open("rb") as f:
            hdr = f.read(12)
            if len(hdr) == 12:
                magic, _ver, _length = struct.unpack("<III", hdr)
                if magic == 0x46546C67:  # b'glTF'
                    ch_hdr = f.read(8)
                    if len(ch_hdr) == 8:
                        ch_len, ch_type = struct.unpack("<II", ch_hdr)
                        # JSON chunk type = 0x4E4F534A, cap read at 32 MB for safety
                        if ch_type == 0x4E4F534A and 0 < ch_len <= 33554432:
                            gltf = json.loads(f.read(ch_len).decode("utf-8", errors="ignore"))
                            bvs = gltf.get("bufferViews") or []
                            seen_bv = set()
                            for img in gltf.get("images") or []:
                                if not isinstance(img, dict):
                                    continue
                                bv_idx = img.get("bufferView")
                                if isinstance(bv_idx, int) and 0 <= bv_idx < len(bvs) and bv_idx not in seen_bv:
                                    seen_bv.add(bv_idx)
                                    bv = bvs[bv_idx]
                                    if isinstance(bv, dict):
                                        tex_bytes += max(0, int(bv.get("byteLength") or 0))
                                elif isinstance(img.get("uri"), str) and img["uri"].startswith("data:"):
                                    # base64 data URI inside JSON chunk
                                    tex_bytes += int(len(img["uri"]) * 0.75)
    except Exception:
        tex_bytes = 0
    tex_bytes = min(st_size, tex_bytes)
    if len(_GLB_TEX_SIZE_CACHE) > 4096:
        _GLB_TEX_SIZE_CACHE.clear()
    _GLB_TEX_SIZE_CACHE[key] = tex_bytes
    return tex_bytes


def _dc_estimate_sizes(project_id: str, scene_id: str = "", sky_ids: str = "", webui_bytes: int = 0) -> dict:
    models_b = 0
    textures_b = 0
    skies_b = 0
    webui_b = max(0, int(webui_bytes or 0))
    data_b = 0

    model_exts = {".glb", ".gltf", ".fbx", ".obj", ".bin", ".udatasmith"}
    tex_exts = {".png", ".jpg", ".jpeg", ".webp", ".ktx2", ".tif", ".tiff", ".bmp", ".tga", ".dds"}
    sky_exts = {".hdr", ".exr"}
    seen_files: set[str] = set()

    def _add_file(fp: Path, bucket: str | None = None):
        nonlocal models_b, textures_b, skies_b, webui_b, data_b
        if not fp.is_file():
            return
        rp = str(fp)
        if rp in seen_files:
            return
        seen_files.add(rp)
        try:
            st = fp.stat()
            sz = st.st_size
        except OSError:
            return
        if bucket == "webui":
            webui_b += sz
            return
        if bucket == "data":
            data_b += sz
            return
        if bucket == "sky":
            skies_b += sz
            return
        ext = fp.suffix.lower()
        if ext == ".glb":
            emb_tex = _glb_embedded_texture_bytes(fp, st.st_mtime_ns, sz)
            textures_b += emb_tex
            models_b += max(0, sz - emb_tex)
        elif ext in model_exts:
            models_b += sz
        elif ext in sky_exts:
            skies_b += sz
        elif ext in tex_exts:
            textures_b += sz
        else:
            data_b += sz

    def _scan_dir(d: Path, bucket: str | None = None):
        if not d.exists():
            return
        for root, _dirs, files in os.walk(d):
            for fn in files:
                _add_file(Path(root) / fn, bucket=bucket)

    safe_pid = re.sub(r"[^a-zA-Z0-9_-]", "_", str(project_id or "default"))[:64] or "default"

    # 1. Project & Data Center metadata files ONLY for this project
    proj_file = WORK / "projects" / f"{safe_pid}.json"
    if proj_file.is_file():
        _add_file(proj_file, bucket="data")
        if not scene_id:
            try:
                pdoc = json.loads(proj_file.read_text(encoding="utf-8"))
                scene_id = str(pdoc.get("imported_scene_id") or "")
            except Exception:
                pass
    _add_file(_dc_project_file(safe_pid), bucket="data")

    # 2. Active 3D scene ONLY (never scan other scenes or global uploads/artifacts/coords)
    if scene_id:
        safe_s = re.sub(r"[^a-zA-Z0-9_-]", "_", str(scene_id))[:64]
        sc_dir = WORK / "imported-scenes" / safe_s
        if sc_dir.is_dir():
            # Scan this scene's directory (models, cached textures, layout surfaces, scene.json)
            _scan_dir(sc_dir)
            # If the scene references OBJECTS/<oid> without baked GLBs inside sc_dir, count only those unique referenced objects
            has_baked_glb = any(sc_dir.rglob("*.glb"))
            sc_json = sc_dir / "scene.json"
            if sc_json.is_file():
                try:
                    sdoc = json.loads(sc_json.read_text(encoding="utf-8"))
                    ref_oids: set[str] = set()
                    for it in sdoc.get("items") or []:
                        if isinstance(it, dict) and it.get("object_id"):
                            ref_oids.add(str(it["object_id"]))
                    for fg in sdoc.get("foliage") or []:
                        if isinstance(fg, dict) and fg.get("object_id"):
                            ref_oids.add(str(fg["object_id"]))
                    if not has_baked_glb:
                        for oid in ref_oids:
                            safe_o = re.sub(r"[^a-zA-Z0-9_-]", "_", oid)[:64]
                            _scan_dir(OBJECTS / safe_o)
                    # Count only property images belonging to objects in this scene
                    prop_dir = WORK / "property-images"
                    if prop_dir.is_dir() and ref_oids:
                        for oid in ref_oids:
                            safe_o = re.sub(r"[^a-zA-Z0-9_-]", "_", oid)[:64]
                            obj_meta = OBJECTS / safe_o / "meta.json"
                            if obj_meta.is_file():
                                try:
                                    mtxt = obj_meta.read_text(encoding="utf-8", errors="ignore")
                                    for img_id in re.findall(r'"([a-f0-9]{12,32})"', mtxt):
                                        for ext in (".jpg", ".jpeg", ".png", ".webp"):
                                            cand = prop_dir / f"{img_id}{ext}"
                                            if cand.is_file():
                                                _add_file(cand)
                                except Exception:
                                    pass
                except Exception:
                    pass

    # 3. Skies ONLY for HDRIs selected in this project's export settings
    if sky_ids:
        selected_skies = [s.strip() for s in str(sky_ids).split(",") if s.strip() and s.strip() != "physical"]
        skies_root = WORK / "skies"
        if skies_root.is_dir():
            for sid in selected_skies:
                safe_sky = re.sub(r"[^a-zA-Z0-9_-]", "_", sid)[:64]
                sky_sub = skies_root / safe_sky
                if sky_sub.is_dir():
                    _scan_dir(sky_sub, bucket="sky")
                else:
                    for fp in skies_root.glob(f"{safe_sky}.*"):
                        if fp.suffix.lower() in sky_exts:
                            _add_file(fp, bucket="sky")

    # 4. Web UI file ONLY if linked to this project
    webui_proj_file = WORK / "webui-projects" / f"{safe_pid}.json"
    if webui_proj_file.is_file() and webui_b == 0:
        _add_file(webui_proj_file, bucket="webui")

    total_proj_b = models_b + textures_b + skies_b + webui_b + data_b
    # Viewer runtime overhead (~1.4 MB for desktop Three.js + UI, ~0.85 MB for mobile)
    viewer_desktop_b = int(1.4 * 1048576)
    viewer_mobile_b = int(0.85 * 1048576)
    # Single HTML base64-encodes embedded binary assets (~1.33x overhead on binary models/textures)
    est_single_html_b = int(viewer_desktop_b + (models_b + textures_b * 0.72 + skies_b * 0.5) * 1.33 + webui_b + data_b)
    # Folder ZIP keeps raw binaries compressed (~0.78x)
    est_folder_zip_b = int(viewer_desktop_b * 0.45 + (models_b * 0.76 + textures_b * 0.68 + skies_b * 0.55) + webui_b * 0.4 + data_b * 0.4)
    # Mobile HTML downscales textures & skips heavy sky HDRIs
    est_mobile_html_b = int(viewer_mobile_b + (models_b * 0.85 + textures_b * 0.35) * 1.33 + data_b)

    mb = lambda b: round(b / 1048576.0, 2)
    return {
        "project": {
            "totalMb": mb(total_proj_b),
            "modelsMb": mb(models_b),
            "texturesMb": mb(textures_b),
            "skiesMb": mb(skies_b),
            "webuiMb": mb(webui_b),
            "dataMb": mb(data_b),
        },
        "htmlEstimates": {
            "desktopSingleHtmlMb": mb(est_single_html_b),
            "folderZipMb": mb(est_folder_zip_b),
            "mobileHtmlMb": mb(est_mobile_html_b),
        },
    }


@app.get("/api/datacenter/summary")
def datacenter_summary(project_id: str = "default", scene_id: str = "", sky_ids: str = "", webui_bytes: int = 0):
    rec = _dc_load_record(project_id)
    sizes = _dc_estimate_sizes(project_id, scene_id, sky_ids=sky_ids, webui_bytes=webui_bytes)
    return {"ok": True, "record": rec, "sizes": sizes}


@app.post("/api/datacenter/save")
async def datacenter_save(req: Request):
    body = await req.json()
    if not isinstance(body, dict):
        raise HTTPException(400, "Invalid Data Center payload")
    pid = str(body.get("projectId") or "default")
    rec = _dc_load_record(pid)
    for k in ("clientTypes", "objectAssignments", "events", "link"):
        if k in body and body[k] is not None:
            rec[k] = body[k]
    rec["projectId"] = pid
    rec["updated_at"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    _dc_project_file(pid).write_text(json.dumps(rec, indent=2), encoding="utf-8")
    return {"ok": True, "record": rec}


@app.post("/api/datacenter/browse")
async def datacenter_browse(req: Request):
    body = await req.json()
    kind = str((body or {}).get("targetKind") or "folder")
    try:
        import tkinter as tk
        from tkinter import filedialog
        root = tk.Tk()
        root.withdraw()
        try:
            root.attributes("-topmost", True)
        except Exception:
            pass
        if kind == "single":
            chosen = filedialog.askopenfilename(
                title="Select Exported HTML File",
                filetypes=[("HTML files", "*.html *.htm"), ("All files", "*.*")],
            )
        else:
            chosen = filedialog.askdirectory(title="Select Project Export Folder")
        root.destroy()
        return {"ok": True, "cancelled": not bool(chosen), "path": chosen or ""}
    except Exception as e:
        return {"ok": False, "cancelled": False, "path": "", "error": f"Native file browser unavailable in headless mode ({e}). Paste the path directly."}


@app.post("/api/datacenter/link/test")
async def datacenter_link_test(req: Request):
    import asyncio
    import urllib.request
    import urllib.error
    body = await req.json()
    target_kind = str(body.get("targetKind") or "folder")
    location_mode = str(body.get("locationMode") or "local")
    local_path = str(body.get("localPath") or "").strip()
    server_url = str(body.get("serverUrl") or "").strip()

    if location_mode == "local":
        if not local_path:
            return {"ok": False, "connected": False, "htmlFound": False, "dataFound": False, "message": "Enter a local path or click Browse."}
        p = Path(local_path).expanduser()
        if target_kind == "single":
            if not p.is_file():
                return {"ok": False, "connected": False, "htmlFound": False, "dataFound": False, "message": f"File not found: {p}"}
            is_html = p.suffix.lower() in (".html", ".htm")
            text_head = ""
            try:
                text_head = p.read_text(encoding="utf-8", errors="ignore")
            except Exception:
                pass
            has_embedded = "rta-datacenter-data" in text_head
            has_sibling_data = (p.parent / "datacenter-data.json").is_file()
            return {
                "ok": is_html,
                "connected": True,
                "htmlFound": is_html,
                "dataFound": has_embedded or has_sibling_data,
                "htmlFiles": [p.name] if is_html else [],
                "sizeMb": round(p.stat().st_size / 1048576.0, 2),
                "message": f"Connected to local HTML file ({p.name})" if is_html else f"File exists but is not an .html file ({p.name})",
            }
        else:
            if not p.is_dir():
                return {"ok": False, "connected": False, "htmlFound": False, "dataFound": False, "message": f"Folder not found: {p}"}
            html_files = sorted([f.name for f in p.iterdir() if f.is_file() and f.suffix.lower() in (".html", ".htm")])
            data_file = p / "datacenter-data.json"
            data_found = data_file.is_file() or any(
                "rta-datacenter-data" in (p / hf).read_text(encoding="utf-8", errors="ignore")
                for hf in html_files[:3]
            )
            return {
                "ok": len(html_files) > 0,
                "connected": True,
                "htmlFound": len(html_files) > 0,
                "dataFound": data_found,
                "htmlFiles": html_files[:10],
                "message": f"Connected to folder · Found {len(html_files)} HTML file(s)" + (" & data file." if data_found else " (no synced data file yet — click Sync Data)."),
            }

    # Server mode
    if not server_url:
        return {"ok": False, "connected": False, "htmlFound": False, "dataFound": False, "message": "Paste a server URL (e.g. https://example.com/project/)."}
    if not re.match(r"^https?://", server_url, re.I):
        server_url = "https://" + server_url
    html_url = server_url
    if target_kind == "folder" and not html_url.endswith("/") and not re.search(r"\.html?(\?.*)?$", html_url, re.I):
        html_url = html_url + "/"
    base_url = html_url.rsplit("/", 1)[0] + "/" if re.search(r"\.html?(\?.*)?$", html_url, re.I) else (html_url if html_url.endswith("/") else html_url + "/")

    connected = False
    html_found = False
    data_found = False
    status_code = None
    msg = ""

    def _probe_server():
        _connected = False
        _html_found = False
        _data_found = False
        _status_code = None
        _msg = ""
        try:
            req_obj = urllib.request.Request(html_url, headers={"User-Agent": "RoadTextureAgent-DataCenter/1.0"})
            with urllib.request.urlopen(req_obj, timeout=5) as resp:
                _status_code = resp.status
                _connected = 200 <= _status_code < 400
                ctype = (resp.headers.get("Content-Type") or "").lower()
                sample = resp.read(262144).decode("utf-8", errors="ignore")
                _html_found = ("text/html" in ctype) or ("<html" in sample.lower()) or ("<!doctype html" in sample.lower())
                if "rta-datacenter-data" in sample:
                    _data_found = True
        except urllib.error.HTTPError as he:
            _status_code = he.code
            _connected = True
            _msg = f"Server responded HTTP {he.code} at {html_url}"
        except Exception as e:
            return {"ok": False, "connected": False, "htmlFound": False, "dataFound": False, "message": f"Could not connect to server: {e}"}

        if _connected and not _data_found:
            try:
                dreq = urllib.request.Request(base_url + "datacenter-data.json", headers={"User-Agent": "RoadTextureAgent-DataCenter/1.0"})
                with urllib.request.urlopen(dreq, timeout=3) as dresp:
                    if 200 <= dresp.status < 300:
                        _data_found = True
            except Exception:
                pass

        if not _msg:
            _msg = (
                f"Connected (HTTP {_status_code}) · "
                f"{'HTML found' if _html_found else 'HTML not found'} · "
                f"{'Data found' if _data_found else 'Data not found yet'}"
            )
        return {
            "ok": _connected and _html_found,
            "connected": _connected,
            "htmlFound": _html_found,
            "dataFound": _data_found,
            "statusCode": _status_code,
            "checkedUrl": html_url,
            "message": _msg,
        }

    return await asyncio.to_thread(_probe_server)


@app.post("/api/datacenter/link/sync")
async def datacenter_link_sync(req: Request):
    import asyncio
    import urllib.request
    body = await req.json()
    pid = str(body.get("projectId") or "default")
    rec = _dc_load_record(pid)
    if isinstance(body.get("record"), dict):
        for k in ("clientTypes", "objectAssignments", "events", "link"):
            if k in body["record"]:
                rec[k] = body["record"][k]
        rec["updated_at"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        _dc_project_file(pid).write_text(json.dumps(rec, indent=2), encoding="utf-8")

    link = rec.get("link") or {}
    target_kind = str(link.get("targetKind") or "folder")
    location_mode = str(link.get("locationMode") or "local")
    export_payload = {
        "projectId": rec.get("projectId"),
        "updated_at": rec.get("updated_at") or time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "clientTypes": rec.get("clientTypes") or [],
        "objectAssignments": rec.get("objectAssignments") or {},
        "events": rec.get("events") or [],
    }
    json_str = json.dumps(export_payload, indent=2)

    def _inject_html(html_path: Path):
        if not html_path.is_file():
            return False
        src = html_path.read_text(encoding="utf-8", errors="ignore")
        tag = f'<script id="rta-datacenter-data" type="application/json">\n{json_str}\n</script>'
        pat = re.compile(r'<script\s+id="rta-datacenter-data"[^>]*>.*?</script>', re.S | re.I)
        if pat.search(src):
            src = pat.sub(lambda _m: tag, src, count=1)
        elif "</body>" in src:
            src = src.replace("</body>", f"{tag}\n</body>", 1)
        else:
            src = src + "\n" + tag
        html_path.write_text(src, encoding="utf-8")
        return True

    if location_mode == "local":
        lp = str(link.get("localPath") or "").strip()
        if not lp:
            raise HTTPException(400, "No local path configured.")
        p = Path(lp).expanduser()
        if target_kind == "single":
            if not p.is_file():
                raise HTTPException(404, f"Local HTML file not found: {p}")
            _inject_html(p)
            (p.parent / "datacenter-data.json").write_text(json_str, encoding="utf-8")
            return {"ok": True, "message": f"Synced Data Center into {p.name} and datacenter-data.json."}
        else:
            if not p.is_dir():
                raise HTTPException(404, f"Local folder not found: {p}")
            (p / "datacenter-data.json").write_text(json_str, encoding="utf-8")
            updated_htmls = []
            for hf in sorted(p.glob("*.html")):
                if _inject_html(hf):
                    updated_htmls.append(hf.name)
            return {"ok": True, "message": f"Synced datacenter-data.json into folder" + (f" + updated {', '.join(updated_htmls[:3])}." if updated_htmls else ".")}

    # Server push
    url = str(link.get("serverUrl") or "").strip()
    if not url:
        raise HTTPException(400, "No server URL configured.")
    if not re.match(r"^https?://", url, re.I):
        url = "https://" + url
    push_url = url.rstrip("/") + "/api/datacenter/sync" if not url.endswith("/sync") else url

    def _push_server():
        try:
            req_obj = urllib.request.Request(
                push_url,
                data=json_str.encode("utf-8"),
                headers={"Content-Type": "application/json", "User-Agent": "RoadTextureAgent-DataCenter/1.0"},
                method="POST",
            )
            with urllib.request.urlopen(req_obj, timeout=6) as resp:
                return {"ok": 200 <= resp.status < 300, "statusCode": resp.status, "message": f"Pushed Data Center payload to {push_url} (HTTP {resp.status})."}
        except Exception as e:
            return {"ok": False, "message": f"Server sync endpoint not reachable at {push_url}: {e}. You can download datacenter-data.json and upload it beside your HTML."}

    return await asyncio.to_thread(_push_server)


# --- Real Terrain & Elevation Pipeline (AWS Terrarium + Custom GeoTIFF/DEM) ---
def _terrain_active_dir() -> Path:
    d = WORK / "terrain" / "active"
    d.mkdir(parents=True, exist_ok=True)
    return d


def _latest_road_mask_path() -> Path | None:
    try:
        # Prefer the most recent uploaded/generated road mask if available
        if COORDS.is_dir():
            cands = sorted(COORDS.glob("*/alpha.png"), key=lambda p: p.stat().st_mtime, reverse=True)
            if cands:
                return cands[0]
        if UPLOADS.is_dir():
            cands = sorted([p for p in UPLOADS.iterdir() if p.is_file() and p.suffix.lower() == ".png"], key=lambda p: p.stat().st_mtime, reverse=True)
            if cands:
                return cands[0]
    except Exception:
        pass
    return None


@app.get("/api/terrain/active")
def terrain_get_active():
    sf = _terrain_active_dir() / "summary.json"
    if not sf.is_file():
        return {"ok": True, "active": False, "terrain": None}
    try:
        return {"ok": True, "active": True, "terrain": json.loads(sf.read_text(encoding="utf-8"))}
    except Exception:
        return {"ok": True, "active": False, "terrain": None}


@app.get("/api/terrain/active/preview/{kind}")
def terrain_get_preview(kind: str):
    fname = (
        "heightmap.png" if kind == "heightmap"
        else ("slope_cliffs.png" if kind == "slope_cliffs"
              else ("erosion_flow.png" if kind == "erosion" else ""))
    )
    if not fname:
        raise HTTPException(404, "Unknown terrain preview kind")
    p = _terrain_active_dir() / fname
    if not p.is_file():
        raise HTTPException(404, "Terrain preview not generated yet")
    return FileResponse(p, media_type="image/png")


@app.get("/api/terrain/active/grid")
def terrain_get_grid():
    p = _terrain_active_dir() / "grid.json"
    if not p.is_file():
        raise HTTPException(404, "No active terrain heightgrid")
    return FileResponse(p, media_type="application/json")


@app.delete("/api/terrain/active")
def terrain_clear_active():
    d = _terrain_active_dir()
    for fn in (
        "summary.json", "grid.json", "heightmap.png", "slope_cliffs.png",
        "erosion_flow.png", "elevation.npy", "slope_deg.npy",
        "flow_mask.npy", "sediment_mask.npy", "raw_height.npy", "raw_meta.json",
    ):
        (d / fn).unlink(missing_ok=True)
    return {"ok": True}


@app.post("/api/terrain/sculpt")
async def terrain_sculpt(req: Request):
    """Non-destructively re-smooth and apply Hydraulic + Thermal Erosion to the active terrain."""
    import asyncio
    from app import terrain as TR
    body = await req.json()
    d = _terrain_active_dir()
    raw_p = d / "raw_height.npy"
    meta_p = d / "raw_meta.json"
    if not raw_p.is_file():
        # Fall back to elevation.npy if raw_height.npy wasn't saved yet
        raw_p = d / "elevation.npy"
    if not raw_p.is_file():
        raise HTTPException(404, "No active terrain loaded to sculpt or erode.")

    smooth = float(body.get("smooth") if body.get("smooth") is not None else 1.4)
    hydraulic_iters = max(0, min(120, int(body.get("hydraulicIters") or 0)))
    hydraulic_strength = float(body.get("hydraulicStrength") if body.get("hydraulicStrength") is not None else 0.6)
    thermal_iters = max(0, min(100, int(body.get("thermalIters") or 0)))
    thermal_talus_deg = float(body.get("thermalTalusDeg") if body.get("thermalTalusDeg") is not None else 40.0)
    thermal_strength = float(body.get("thermalStrength") if body.get("thermalStrength") is not None else 0.5)
    ridge_sharpness = max(0.0, min(2.0, float(body.get("ridgeSharpness") or 0.0)))
    cragginess = max(0.0, min(2.0, float(body.get("cragginess") or 0.0)))
    terracing = max(0.0, min(1.0, float(body.get("terracing") or 0.0)))
    erosion_style = str(body.get("erosionStyle") or "classic").strip().lower()
    if erosion_style not in ("classic", "sharp", "badlands"):
        erosion_style = "classic"
    gully_sharpness = max(0.0, min(2.0, float(body.get("gullySharpness") or 0.0)))
    flank_fluting = max(0.0, min(2.0, float(body.get("flankFluting") or 0.0)))
    cliff_sharpness = max(0.0, min(2.0, float(body.get("cliffSharpness") or 0.0)))
    min_height_override = body.get("minHeightM")
    grid_res = max(48, min(512, int(body.get("gridRes") or 160)))
    carve_roads = bool(body.get("carveRoads", True))
    road_mask = _latest_road_mask_path() if carve_roads else None

    def _run():
        raw_h = np.load(raw_p)
        meta = json.loads(meta_p.read_text(encoding="utf-8")) if meta_p.is_file() else {"source": "active", "sourceLabel": "Active Terrain"}
        min_h_val = max(0.0, float(min_height_override if min_height_override is not None else meta.get("minHeightM", 0.0)))
        return TR.process_and_save_terrain(
            raw_h, meta, d,
            grid_res=grid_res,
            smooth_sigma=smooth,
            exaggerate=1.0,
            road_mask_path=road_mask,
            carve_roads=carve_roads,
            hydraulic_iters=hydraulic_iters,
            hydraulic_strength=hydraulic_strength,
            thermal_iters=thermal_iters,
            thermal_talus_deg=thermal_talus_deg,
            thermal_strength=thermal_strength,
            ridge_sharpness=ridge_sharpness,
            cragginess=cragginess,
            terracing=terracing,
            erosion_style=erosion_style,
            gully_sharpness=gully_sharpness,
            flank_fluting=flank_fluting,
            cliff_sharpness=cliff_sharpness,
            min_height_m=min_h_val,
            save_raw=False,
        )

    try:
        summary = await asyncio.to_thread(_run)
        return {"ok": True, "terrain": summary}
    except Exception as e:
        raise HTTPException(400, f"Terrain sculpt/erosion failed: {e}")


@app.post("/api/terrain/fetch-aws")
async def terrain_fetch_aws(req: Request):
    import asyncio
    from app import terrain as TR
    body = await req.json()
    bounds = body.get("bounds")
    if not isinstance(bounds, list) or len(bounds) != 4:
        raise HTTPException(400, "Provide bounds as [west, east, north, south]")
    try:
        b_tuple = tuple(float(v) for v in bounds)
    except Exception:
        raise HTTPException(400, "Bounds must be 4 numeric values [west, east, north, south]")
    zoom = int(body.get("zoom") or 14)
    smooth = float(body.get("smooth") if body.get("smooth") is not None else 1.4)
    exaggerate = float(body.get("exaggerate") if body.get("exaggerate") is not None else 1.0)
    min_height_m = max(0.0, float(body.get("minHeightM") or 0.0))
    carve_roads = bool(body.get("carveRoads", True))
    grid_res = max(48, min(512, int(body.get("gridRes") or 160)))
    width_override = body.get("widthM")
    depth_override = body.get("depthM")
    road_mask = _latest_road_mask_path() if carve_roads else None

    def _run():
        h_m, meta = TR.fetch_terrarium_dem(b_tuple, zoom=zoom, cache_dir=WORK / "terrain" / "tile_cache")
        if width_override and float(width_override) > 0:
            meta["widthM"] = round(float(width_override), 2)
        if depth_override and float(depth_override) > 0:
            meta["depthM"] = round(float(depth_override), 2)
        return TR.process_and_save_terrain(
            h_m, meta, _terrain_active_dir(),
            grid_res=grid_res, smooth_sigma=smooth, exaggerate=exaggerate,
            road_mask_path=road_mask, carve_roads=carve_roads,
            min_height_m=min_height_m,
        )

    try:
        summary = await asyncio.to_thread(_run)
        return {"ok": True, "terrain": summary}
    except Exception as e:
        raise HTTPException(400, f"AWS Terrarium fetch failed: {e}")


@app.post("/api/terrain/upload-dem")
async def terrain_upload_dem(
    file: UploadFile = File(...),
    min_elev_m: str = Form(""),
    max_elev_m: str = Form(""),
    width_m: str = Form(""),
    depth_m: str = Form(""),
    smooth: str = Form("1.2"),
    exaggerate: str = Form("1.0"),
    carve_roads: str = Form("true"),
):
    import asyncio
    from app import terrain as TR
    orig_name = Path(file.filename or "dem.tif").name
    ext = Path(orig_name).suffix.lower()
    if ext not in (".tif", ".tiff", ".png", ".jpg", ".jpeg", ".webp"):
        raise HTTPException(400, "Upload a GeoTIFF (.tif/.tiff) or 16-bit/8-bit PNG heightmap.")

    up_dir = WORK / "terrain" / "uploads"
    up_dir.mkdir(parents=True, exist_ok=True)
    saved = up_dir / f"{uuid.uuid4().hex[:8]}_{re.sub(r'[^a-zA-Z0-9._-]', '_', orig_name)}"
    saved.write_bytes(await file.read())

    def _opt_float(s: str):
        s = (s or "").strip()
        return float(s) if s else None

    min_v = _opt_float(min_elev_m)
    max_v = _opt_float(max_elev_m)
    w_v = _opt_float(width_m)
    d_v = _opt_float(depth_m)
    sm_v = _opt_float(smooth)
    ex_v = _opt_float(exaggerate) or 1.0
    carve = str(carve_roads).lower() not in ("0", "false", "no", "off")
    road_mask = _latest_road_mask_path() if carve else None

    def _run():
        h_m, meta = TR.load_custom_dem(saved, min_elev_m=min_v, max_elev_m=max_v, width_m=w_v, depth_m=d_v)
        return TR.process_and_save_terrain(
            h_m, meta, _terrain_active_dir(),
            grid_res=160, smooth_sigma=sm_v if sm_v is not None else 1.2,
            exaggerate=ex_v, road_mask_path=road_mask, carve_roads=carve,
        )

    try:
        summary = await asyncio.to_thread(_run)
        return {"ok": True, "terrain": summary}
    except Exception as e:
        raise HTTPException(400, f"Custom DEM processing failed: {e}")


@app.delete("/api/objects/{oid}")
def delete_object(oid: str):
    import uuid
    from app import session_trash as ST
    oid = _safe_id(oid)
    if not (OBJECTS / oid).exists():
        raise HTTPException(404, "unknown object")
    m = _object_meta(oid) or {}
    entry_id = uuid.uuid4().hex[:12]
    removed_slot = None
    # an object in a package is one of its slots: the slot goes with it
    if m.get("package") and _package(m["package"]) is not None:
        pk = _package(m["package"])
        removed_slot = next((sl for sl in pk["slots"] if sl["object"] == oid), None)
        pk["slots"] = [sl for sl in pk["slots"] if sl["object"] != oid]
        _save_package(m["package"], pk)
    payload_rel = ST.stash_path(WORK, entry_id, OBJECTS / oid)
    rec = ST.push_entry(WORK, {
        "id": entry_id,
        "kind": "object",
        "object_id": oid,
        "name": m.get("name") or oid,
        "package": m.get("package"),
        "package_slot": removed_slot,
        "payload_path": payload_rel,
    })
    return {"ok": True, "trash_entry_id": rec["id"]}


# ------------------------------------------------------------------ buildings
# Buildings made in the Dynamic creation tab (app/buildings.py), one buildings/<id>.json
# each. Use as object makes one an object layer, as an imported object, so it can be
# placed, put in a package or laid automatically on islands like any other.
_building_lock = threading.RLock()


def _store_building(bid, model):
    """Preserve legacy bytes once, then atomically replace the source design."""
    target = BUILDINGS / (bid + ".json")
    if target.exists() and json.loads(target.read_text()).get("schema_version", 1) == 1:
        backup_dir = BUILDINGS / "_legacy"
        backup_dir.mkdir(exist_ok=True)
        backup = backup_dir / (bid + ".v1.json")
        if not backup.exists():
            with backup.open("xb") as stream:
                stream.write(target.read_bytes())
    _write_json(target, model)


def _building(bid):
    bid = _safe_id(bid)
    f = BUILDINGS / ("%s.json" % bid)
    if not f.exists():
        raise HTTPException(404, "unknown building")
    try:
        return bid, BLD.check(json.loads(f.read_text()), building_id=bid)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc


@app.post('/api/workshop/preview')
def workshop_preview(payload: dict):
    from app import workshop as WK
    try:
        b=BLD.check(payload);parts=WK.pieces(b);hidden=[it['id'] for s in b['storeys'] for it in WK.native_kit_items(b,s)]
        for name,kind,colour,*bounds in BLD.boxes(b):
            if kind!='wall':continue
            for storey in b['storeys']:
                cutters=WK.cutters_for(b,storey['id'],name)
                if not cutters:continue
                wall_ids=[it['host_id'] for it in storey.get('workshop') or [] if it['operation']=='subtract' and name.startswith(it.get('host_id') or '!')]
                hidden.extend(wall_ids)
                for part in WK.box_parts(bounds,cutters,tuple(colour)+(1,) if len(colour)==3 else tuple(colour)):
                    part.update(storey_id=storey['id'],name=name,workshop_id=next(it['id'] for it in storey['workshop'] if it['operation']=='subtract' and name.startswith(it['host_id'])));parts.append(part)
        if sum(len(p['faces']) for p in parts)>2000000:raise ValueError('This design exceeds the two-million-triangle preview limit.')
        return {'parts':[{'pos':p['pos'].tolist(),'faces':p['faces'].tolist(),'uv':None if p['uv'] is None else p['uv'].tolist(),'colour':p['colour'],'texture':p.get('texture'),'roughness':p.get('roughness',.8),'normals':p.get('normals').tolist() if p.get('normals') is not None else None,'water_surface':p.get('water_surface',False),'id':p.get('workshop_id'),'storey_id':p.get('storey_id')} for p in parts],'hidden_wall_ids':list(set(hidden))}
    except (ValueError,KeyError) as exc:raise HTTPException(400,str(exc)) from exc


@app.get("/api/buildings")
def list_buildings():
    out = []
    for f in sorted(BUILDINGS.glob("*.json"), key=lambda p: -p.stat().st_mtime):
        try:
            b = json.loads(f.read_text())
        except ValueError:
            continue
        storeys = b.get("storeys", []) if b.get("schema_version") == 2 else b.get("levels", [])
        categories={'assets' if b.get('preset')=='assets' else 'foliage' if b.get('preset')=='foliage' else 'building'}
        for storey in storeys if isinstance(storeys,list) else []:
            for item in storey.get('workshop') or []:
                categories.add('assets' if item.get('kind')=='sports' else 'foliage' if item.get('kind')=='assembly' else 'foliage' if (item.get('asset_id') or '').startswith(('P0','T0','G0')) else 'building')
        out.append({"id": f.stem, "name": b.get("name", "Building"), 'categories':sorted(categories), 'preset':b.get('preset','block'), "levels": len(storeys) if isinstance(storeys, list) else 0,
                    "schema_version": b.get("schema_version", 1),
                    "object": b.get("object") if b.get("object") and _object_meta(b["object"]) else None,
                    "updated": round(f.stat().st_mtime)})
    return {"buildings": out}


@app.get("/api/buildings/{bid}")
def get_building(bid: str):
    with _building_lock:
        bid, b = _building(bid)
        if b.get("object") and not _object_meta(b["object"]):
            b["object"] = None
        response = dict(b)
        metadata = _object_meta(b["object"]) if b.get("object") else None
        if metadata and "source_revision" in metadata:
            response["export_revision"] = metadata["source_revision"]
        if json.loads((BUILDINGS / (bid + ".json")).read_text()).get("schema_version", 1) == 1:
            response["migration_required"] = True
        return response


@app.post("/api/buildings")
def save_building(payload: dict):
    """Save canonical source data with stable client identity and a revision lease."""
    with _building_lock:
        bid = _safe_id(payload["id"]) if payload.get("id") else uuid.uuid4().hex[:12]
        target = BUILDINGS / (bid + ".json")
        old = _building(bid)[1] if target.exists() else None
        try:
            b = BLD.check(payload, building_id=bid)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc
        if old:
            legacy = json.loads(target.read_text()).get("schema_version", 1) == 1
            if payload.get("schema_version", 1) == 1 and not legacy:
                raise HTTPException(409, "This building uses model v2. Reload it before saving.")
            if b.get("object") and b["object"] != old.get("object"):
                raise HTTPException(409, "The linked object is managed by Use as object.")
            b["object"] = old.get("object")
            comparable = lambda value: {key: item for key, item in value.items() if key != "revision"}
            if not legacy and comparable(b) == comparable(old):
                return old  # Idempotent create retries and unchanged saves.
            if b["revision"] != old["revision"]:
                raise HTTPException(409, "The building changed in another session. Reload before saving.")
            b["revision"] = old["revision"] + 1
        else:
            if b["revision"] != 0:
                raise HTTPException(404, "The building no longer exists.")
            if payload.get("id") and payload.get("schema_version", 1) == 1:
                raise HTTPException(404, "unknown building")
            if b.get("object"):
                raise HTTPException(400, "Create the linked object with Use as object.")
            b["revision"] = 1
        _store_building(bid, b)
        return b


@app.delete("/api/buildings/{bid}")
def delete_building(bid: str):
    """Delete a building; an object made from it stays (delete it in the Objects panel)."""
    import uuid
    from app import session_trash as ST
    with _building_lock:
        bid, b = _building(bid)
        entry_id = uuid.uuid4().hex[:12]
        src = BUILDINGS / ("%s.json" % bid)
        payload_rel = ST.stash_path(WORK, entry_id, src)
        rec = ST.push_entry(WORK, {
            "id": entry_id,
            "kind": "building",
            "building_id": bid,
            "name": b.get("name") or bid,
            "payload_path": payload_rel,
        })
    return {"ok": True, "trash_entry_id": rec["id"]}


@app.post("/api/buildings/{bid}/object")
def building_object(bid: str):
    """
    The building as an object layer: blocks or room walls/slabs, footprint centred,
    base at 0, its front (-Z) the object's front. Sent again, the same layer is
    updated (its scale and quarter turn kept), so its placements follow.
    """
    with _building_lock:
        bid, b = _building(bid)
        try:
            parts = BLD.parts(b)
        except ValueError as exc:
            raise HTTPException(409, str(exc)) from exc
        if not parts:
            raise HTTPException(400, "draw at least one level first")
        allp = np.vstack([p["pos"] for p in parts])
        lo, hi = allp.min(axis=0), allp.max(axis=0)
        # Keep the floor footprint's pivot when doors, decoration or a roof project outside it.
        roof_ids={s['id'] for s in b['storeys'] if s.get('roof')}
        envelope = [box[3:] for box in BLD.boxes(b) if box[0] not in roof_ids and box[1] not in ("frame", "glass", "door-leaf", "corner-trim","foundation","deck","deck-support","fence-post","fence-rail","column","cladding","balcony","balcony-rail","balcony-post","stair-step","stair-landing","stair-core","stair-handrail","stair-post","stair-infill","stair-opening-handrail","stair-opening-post","stair-opening-infill")]
        if not envelope:envelope=[box[3:] for box in BLD.boxes(b)]
        if not envelope:envelope=[[lo[0],hi[0],lo[1],hi[1],lo[2],hi[2]]]
        cx = (min(box[0] for box in envelope) + max(box[1] for box in envelope)) / 2
        cz = (min(box[4] for box in envelope) + max(box[5] for box in envelope)) / 2
        shift = np.array([cx, lo[1], cz])
        for p in parts:
            p["pos"] = p["pos"] - shift
        size = hi - lo
        size[0] = 2 * max(abs(lo[0] - cx), abs(hi[0] - cx))
        size[2] = 2 * max(abs(lo[2] - cz), abs(hi[2] - cz))
        oid = b.get("object") if b.get("object") and _object_meta(b["object"]) else None
        old = _object_meta(oid) if oid else None
        if oid is None:
            oid = uuid.uuid4().hex[:12]
        if b.get("object") != oid:
            b["revision"] += 1
        folder = OBJECTS / oid
        OB.save(parts, folder)
        meta = {"name": b["name"], "file": "building", "format": "building", "building": bid,
                "content_revision": uuid.uuid4().hex[:12], "floor_origin":shift.tolist(),
                "scale": (old or {}).get("scale", 1.0), "turn": (old or {}).get("turn", 0),
                "frame": "the building's own axes, its front towards the top of the map",
                "width_m": round(float(size[0]), 3), "depth_m": round(float(size[2]), 3), "height_m": round(float(size[1]), 3),
                "source_revision": b["revision"], "schema_version": b["schema_version"],
                "storeys": sum(s.get("kind") != "roof" and bool(s.get("footprint")) for s in b["storeys"]),
                "rooms": sum(len(s.get("rooms") or []) for s in b["storeys"]),
                "triangles": int(sum(len(p["faces"]) for p in parts)), "parts": len(parts)}
        if any(s.get('workshop') for s in b['storeys']):
            meta['asset_kind']='sports' if b['preset']=='assets' else 'foliage' if b['preset']=='foliage' else 'modular'
            if b['preset']=='foliage':meta['foliage']=True
        if old and old.get("package"):
            meta["package"] = old["package"]                  # a slot of a package stays one
        if old and "properties" in old:
            meta["properties"] = PI.clean(old["properties"])
        if 'properties' in b:meta['properties']=PI.clean(b['properties'])
        _write_json(folder / "building_source.json", b)
        _write_json(folder / "meta.json", meta)
        if b.get("object") != oid:
            b["object"] = oid
            _store_building(bid, b)
        mem.record("building_object", "%s %s as an object: %.1f x %.1f x %.1f m, %d levels" % (
            b["name"], "updated" if old else "made", meta["width_m"], meta["depth_m"], meta["height_m"], len(parts)), {"id": oid, "building": bid})
        return {"id": oid, "updated": bool(old), "building_revision": b["revision"], **meta}


def _object_floor_views(oid,revision="",source_revision=-1):
    from app import floor_views as FV
    oid=_safe_id(oid);meta=_object_meta(oid)
    if not meta:raise HTTPException(404,"unknown object")
    if not meta.get('building'):
        if revision and revision!=meta.get('content_revision'):raise HTTPException(409,'The building changed. Update the 3D view before exporting floors.')
        return FV.build_imported(OBJECTS/oid,meta)
    if (revision and revision!=meta.get('content_revision')) or (source_revision>=0 and source_revision!=meta.get('source_revision')):
        raise HTTPException(409,'The building changed. Update the 3D view before exporting floors.')
    folder=OBJECTS/oid;source=folder/'building_source.json'
    if not source.exists():source=BUILDINGS/(meta['building']+'.json')
    if not source.exists():return None,{'available':False,'reason':'Publish this building again to include floor data.','floors':[]}
    model=BLD.check(json.loads(source.read_text()),building_id=meta['building'])
    if model['revision']!=meta.get('source_revision'):
        return None,{'available':False,'reason':'Update the building object and 3D view to include its published floors.','floors':[]}
    try:return FV.build(folder,meta,model)
    except ValueError as error:raise HTTPException(409,str(error))


@app.get('/api/objects/{oid}/floors')
def object_floor_views(oid:str,revision:str="",source_revision:int=-1):
    with _building_lock:
        _,doc=_object_floor_views(oid,revision,source_revision)
        return {**doc,'floors':[{**floor,'url':f"/api/objects/{oid}/floors/{floor['id']}?revision={doc['revision']}"} for floor in doc['floors']]}


@app.get('/api/objects/{oid}/floors/{floor_id}')
def object_floor_model(oid:str,floor_id:str,revision:str=""):
    if not re.fullmatch(r'[a-zA-Z][a-zA-Z0-9_-]{2,63}',floor_id):raise HTTPException(404,'unknown floor')
    with _building_lock:
        folder,doc=_object_floor_views(oid,revision)
        if not folder or not any(f['id']==floor_id for f in doc['floors']):raise HTTPException(404,'unknown floor')
        return FileResponse(folder/(floor_id+'.glb'),media_type='model/gltf-binary')


# Standalone authoring preview; does not alter trained masks, generation settings or scatters.
def _building_scene_doc(sid):
    sid=_safe_id(sid)
    path=ARTIFACTS/f"building_scene_{sid}.json"
    if not path.exists():raise HTTPException(404,'unknown building road scene')
    return json.loads(path.read_text())


def _write_building_scene(sid,doc,exported=None):
    from app import building_road_scene as BRS
    # Explicit preview/update publishes the latest saved source, using the same object path.
    exported=exported or building_object(doc['building'])
    doc['object']=exported['id']
    final=ARTIFACTS/f"building_scene_{sid}.glb"
    temporary=ARTIFACTS/f"building_scene_{sid}.{uuid.uuid4().hex[:8]}.part.glb"
    try:
        info=BRS.write(temporary,doc,_scatter_for_export(doc['placements']))
        os.replace(temporary,final)
    finally:temporary.unlink(missing_ok=True)
    doc['content_revision']=uuid.uuid4().hex[:12]
    doc['building_revision']=exported['building_revision']
    _write_json(ARTIFACTS/f"building_scene_{sid}.json",doc)
    aid=f"building_scene_{sid}"
    mem.add_artifact(aid,'building_scene',final,{'building':doc['building'],'object':doc['object']})
    return {**info,'scene_id':sid,'building':doc['building'],'object':doc['object'],'building_revision':exported['building_revision'],'source_revision':exported['source_revision'],
            'content_revision':doc['content_revision'],'placements':doc['placements'],'url':f"/api/download/{aid}?v={doc['content_revision']}",'lamps':[]}


@app.post('/api/buildings/{bid}/road-preview')
def building_road_preview(bid:str,payload:dict):
    from app import building_road_scene as BRS
    with _building_lock:
        bid,b=_building(bid)
        try:count,gap=BRS.settings(payload.get('count',3),float(payload.get('gap_m',4)))
        except (ValueError,TypeError) as exc:raise HTTPException(400,str(exc)) from exc
        exported=building_object(bid)
        doc=BRS.layout(exported['id'],exported,count,gap)
        doc['building']=bid
        return _write_building_scene(uuid.uuid4().hex[:12],doc,exported)


@app.post('/api/building-scenes/{sid}/refresh')
def refresh_building_road_scene(sid:str):
    with _building_lock:return _write_building_scene(_safe_id(sid),_building_scene_doc(sid))


@app.get('/api/building-scenes/{sid}')
def get_building_road_scene(sid:str):
    with _building_lock:return _building_scene_doc(sid)


# ------------------------------------------------------------------ packages
# A package mixes several objects in one placement. Each is stored as
# packages/<id>.json: a name and its slots, each slot an imported object (its
# meta says which package it belongs to) with a weight for how often it is picked.
def _safe_id(x):
    """Ids are 12 hex characters: anything else never reaches the file system."""
    x = str(x)
    if not re.fullmatch(r"[0-9a-f]{12}", x):
        raise HTTPException(404, "unknown id")
    return x


def _package(pid):
    if not re.fullmatch(r"[0-9a-f]{12}", str(pid)):
        return None
    f = PACKAGES / ("%s.json" % pid)
    if not f.exists():
        return None
    pk = json.loads(f.read_text())
    pk["slots"] = [sl for sl in pk.get("slots", []) if _object_meta(sl["object"])]   # slots whose object is gone drop out
    return pk


def _save_package(pid, pk):
    keep = {"name": pk["name"], "slots": pk["slots"]}
    if pk.get("foliage"):
        keep["foliage"] = True                    # a package of plants
    (PACKAGES / ("%s.json" % pid)).write_text(json.dumps(keep))


@app.get("/api/packages")
def list_packages():
    out = []
    for f in sorted(PACKAGES.glob("*.json"), key=lambda p: p.stat().st_mtime):
        pk = _package(f.stem)
        if pk is not None:
            out.append({"id": f.stem, **pk})
    return {"packages": out}


@app.post("/api/packages")
def create_package(payload: dict):
    pid = uuid.uuid4().hex[:12]
    pk = {"name": str(payload.get("name") or "Package %d" % (len(list(PACKAGES.glob("*.json"))) + 1))[:80], "slots": []}
    if payload.get("foliage"):
        pk["foliage"] = True                      # a mix of plants, in the Foliage panel
    _save_package(pid, pk)
    mem.record("package_create", "created package %s" % pk["name"], {"id": pid})
    return {"id": pid, **pk}


@app.post("/api/packages/{pid}")
def update_package(pid: str, payload: dict):
    """Rename a package, or set its slots' weights: {"weights": {object id: weight}}."""
    pid = _safe_id(pid)
    pk = _package(pid)
    if pk is None:
        raise HTTPException(404, "unknown package")
    if str(payload.get("name") or "").strip():
        pk["name"] = str(payload["name"]).strip()[:80]
    for sl in pk["slots"]:
        if sl["object"] in (payload.get("weights") or {}):
            sl["weight"] = max(0.0, float(payload["weights"][sl["object"]]))
    _save_package(pid, pk)
    return {"id": pid, **pk}


@app.delete("/api/packages/{pid}")
def delete_package(pid: str):
    """A package and the objects in its slots."""
    import shutil
    pid = _safe_id(pid)
    pk = _package(pid)
    if pk is None:
        raise HTTPException(404, "unknown package")
    for sl in pk["slots"]:
        if (_object_meta(sl["object"]) or {}).get("package") == pid:
            shutil.rmtree(OBJECTS / _safe_id(sl["object"]), ignore_errors=True)
    (PACKAGES / ("%s.json" % pid)).unlink(missing_ok=True)
    mem.record("package_delete", "deleted package %s" % pk["name"], {"id": pid})
    return {"ok": True}


def _scatter_for_export(raw, parts=True):
    pl = _placement_list(raw)
    if not pl:
        return None
    objs, pkgs, keep = {}, {}, []

    def have(oid):
        if oid not in objs:
            m = _object_meta(oid)
            if m:
                objs[oid] = {"meta": m}
                if parts:
                    objs[oid]["parts"] = OB.load_saved(OBJECTS / oid)
        return oid in objs
    for p in pl:
        if isinstance(p.get("layout"), dict) or isinstance(p.get("park"), dict):
            # a layout: every object its buildings took; a park: its ground and every plant it laid
            if [have(o) for o in {it["object"] for it in p.get("items") or []}].count(True):
                keep.append(p)
        elif "package" in p:
            pk = pkgs.get(p["package"]) or _package(p["package"])
            if pk is not None and [have(sl["object"]) for sl in pk["slots"]].count(True):
                pkgs[p["package"]] = pk
                keep.append(p)
        elif have(p["object"]):
            keep.append(p)
    return {"placements": keep, "objects": objs, "packages": pkgs}


def _object_dependencies(raw):
    from app.scene_buildings import dependency_signature
    scatter=_scatter_for_export(raw,parts=False)
    return dependency_signature(scatter['objects'],OBJECTS) if scatter else {}


# a copy's id: "row-column" (an automatic placement's "island-number"), or a layout's "b" and its building
COPY_ID = r"\d{1,6}-\d{1,4}|b\d{1,7}|f\d{1,6}"            # f: a copy of a placement with a set number (free)


def _placement_list(raw):
    out = []
    for p in raw or []:
        try:
            # one object, or a package: a mix of objects, filling a length (mask
            # pixels) in rows, its random mix fixed by the seed
            q = ({"package": str(p["package"]), "seed": int(p.get("seed", 1)) & 0xFFFFFFFF,
                  "length": max(0.0, float(p.get("length", 0.0)))}
                 if p.get("package") else {"object": str(p["object"])})
            q.update({"cx": float(p["cx"]), "cy": float(p["cy"]),
                      "angle": float(p.get("angle", 0.0)), "nx": max(1, int(p.get("nx", 1))),
                      "ny": max(1, int(p.get("ny", 1))), "gap_x": max(0.0, float(p.get("gap_x", 0.0))),
                      "gap_y": max(0.0, float(p.get("gap_y", 0.0)))})
            from app.scene_buildings import spacing_list
            spacing=spacing_list(p.get('spacing'))
            if spacing:q['spacing']=spacing
            # random spaces: each gap a random distance in metres between min and max,
            # along the rows (x) and between them (y); kept when off, so the values stay
            sp = p.get("spaces")
            if isinstance(sp, dict):
                (x0, x1), (y0, y1) = sp.get("x", (0, 0)), sp.get("y", (0, 0))
                q["spaces"] = {"on": bool(sp.get("on", False)),
                               "x": [max(0.0, float(x0)), max(0.0, float(x1))],
                               "y": [max(0.0, float(y0)), max(0.0, float(y1))],
                               "seed": int(sp.get("seed", 1)) & 0xFFFFFFFF}
            # single objects turned on their own, by id ("row-column"): degrees, clockwise
            turns = {str(k): float(v) % 360.0 for k, v in (p.get("turns") or {}).items()
                     if re.fullmatch(COPY_ID, str(k))}
            if turns:
                q["turns"] = {k: v for k, v in turns.items() if v}
            overrides = p.get("copy_properties")
            if isinstance(overrides, dict):
                q["copy_properties"] = {str(k): PI.clean(v) for k, v in overrides.items()
                                        if re.fullmatch(COPY_ID, str(k)) and isinstance(v, dict)}
            # Draw spaced: single objects made empty spots, by id ("row-column"); the
            # rest of the grid stays where it is
            empty = sorted({str(k) for k in (p.get("empty") or []) if re.fullmatch(COPY_ID, str(k))})
            if empty:
                q["empty"] = empty[:100000]
            # a set number of copies at their own spots in the placement's box (ui/free-placement.js),
            # each in the placement's frame, metres from its centre, with its own turn and scale
            fr = p.get("free")
            if isinstance(fr, dict) and not p.get("path"):
                items = []
                for it in (fr.get("items") or [])[:5000]:
                    iid = str(it.get("id", ""))
                    x, y, a, s = (float(it.get(k, dv)) for k, dv in (("x", 0), ("y", 0), ("a", 0), ("s", 1)))
                    if not re.fullmatch(r"f\d{1,6}", iid) or not all(math.isfinite(v) for v in (x, y, a, s)):
                        continue
                    one = {"id": iid, "x": x, "y": y, "a": a % 360.0, "s": min(100.0, max(0.01, s))}
                    if it.get("object"):
                        one["object"] = str(it["object"])
                    items.append(one)
                b = [float(v) for v in (fr.get("bounds") or [0, 0, 0, 0])][:4]
                q["free"] = {"count": max(0, min(5000, int(fr.get("count", len(items))))), "seed": int(fr.get("seed", 1)) & 0xFFFFFFFF,
                             "next": max(1, int(fr.get("next", len(items) + 1))), "items": items,
                             "bounds": b if len(b) == 4 and all(math.isfinite(v) for v in b) else [0, 0, 0, 0]}
            # foliage: a placement of plants, each with its own random scale, turn (degrees)
            # and offset (metres) between a min and a max, and whether plants may overlap
            if p.get("foliage"):
                q["foliage"] = True
            jt = p.get("jitter")
            if isinstance(jt, dict):
                def pair(key, lo, hi, default):
                    v = [min(hi, max(lo, float(x))) for x in (jt.get(key) or default)][:2]
                    return (v * 2)[:2] if v else list(default)
                q["jitter"] = {"seed": int(jt.get("seed", 1)) & 0xFFFFFFFF, "scale": pair("scale", 0.01, 100.0, (1.0, 1.0)),
                               "rotate": pair("rotate", -3600.0, 3600.0, (0.0, 0.0)),
                               "offset": pair("offset", 0.0, 1000.0, (0.0, 0.0)), "overlap": bool(jt.get("overlap", True))}
            # objects alignment (app/curves.py): every second row turned round, the last
            # row turned round, the ends of rows facing out, the first and last rows left out
            al = p.get("align")
            if isinstance(al, dict):
                al = {k: bool(al.get(k, False)) for k in ("rows", "last", "columns", "exclude")}
                if any(al.values()):
                    q["align"] = al
            # inner streets: the space cells drawn as streets (app/curves.py cells),
            # with the road and sidewalk widths, corner radius, how far a street
            # reaching the edge goes on to meet a street, and whether they get markings
            st = p.get("streets")
            if isinstance(st, dict):
                q["streets"] = {"cells": [c for c in map(str, st.get("cells") or [])
                                          if re.fullmatch(r"[xyj]\d{1,4}-\d{1,4}", c)][:5000],
                                "sidewalk_m": min(10.0, max(0.5, float(st.get("sidewalk_m", 2.0)))),
                                "road_m": min(30.0, max(1.0, float(st.get("road_m", 6.0)))),
                                "corner_m": min(30.0, max(0.0, float(st.get("corner_m", 4.0)))),
                                "reach_m": min(2000.0, max(0.0, float(st.get("reach_m", 200.0)))),
                                "markings": bool(st.get("markings", True))}
            # a curved placement: copies along the smooth line through these points;
            # more curve lines for the rows behind, each with as many points
            path = [[float(x), float(y)] for x, y in (p.get("path") or [])]
            if len(path) >= 2:
                q["path"] = path
                q["flip"] = bool(p.get("flip", False))
                lines = [[[float(x), float(y)] for x, y in ln] for ln in (p.get("lines") or [])]
                lines = [ln for ln in lines if len(ln) == len(path)][:500]
                if lines:
                    q["lines"] = lines
            elif p.get("mirror"):
                q["mirror"] = True              # a rectangle laid out from its other end: its mirror image
            # an automatic placement (app/autoplace.py): objects laid by rule on the islands,
            # its settings and the objects it laid, kept as laid
            if isinstance(p.get("auto"), dict):
                q["auto"] = AP.settings(p["auto"])
                q["items"] = AP.item_list(p.get("items"))
            # a park or garden drawn as an outline (app/site_assets.py, ui/site-layouts.js): its ground
            # object and its plants, as laid
            if isinstance(p.get("park"), dict):
                from app import scene_plants as SPL
                q["park"] = SITE.park_settings(p["park"])
                q["items"] = SPL.surface_items(p.get("items"), limit=20000)
            # copies scattered on islands of a material slot of an imported scene (app/scene_plants.py)
            if isinstance(p.get("surface"), dict):
                from app import scene_plants as SPL
                q["surface"] = SPL.surface_settings(p["surface"])
                q["items"] = SPL.surface_items(p.get("items"))
            # a layout (app/layout.py): an object on every building of a coordinates area, as laid
            if isinstance(p.get("layout"), dict):
                from app import layout as LY
                q["layout"] = LY.settings(p["layout"])
                q["items"] = LY.item_list(p.get("items"))
            out.append(q)
        except (KeyError, TypeError, ValueError):
            continue
    return out


@app.post("/api/scatter")
def save_scatter(payload: dict):
    """Object placements are kept with their mask, like bridges."""
    rec = mem.image(payload.get("mask"))
    if not rec:
        raise HTTPException(400, "unknown mask")
    pl = _placement_list(payload.get("placements"))
    from app.scene_buildings import capture_spacing
    objects={d.name:_object_meta(d.name) for d in OBJECTS.iterdir() if d.is_dir()}
    packages={p['package']:_package(p['package']) for p in pl if p.get('package')}
    for placement in pl:capture_spacing(placement,objects,packages)
    path = ARTIFACTS / f"scatter_{rec['id']}.json"
    _write_json(path, pl)
    mem.add_artifact(f"scatter_{rec['id']}", "scatter", path, {"mask": rec["id"], "count": len(pl)})
    return {"ok": True, "count": len(pl)}


def _own_size(meta):
    # an object's width and depth (scaled) as it faces its front, its +Y (the arrow on the
    # map), whatever its quarter turn: laid on an island its width runs along the side
    k = float(meta.get("scale", 1.0))
    return meta["width_m"] * k, meta["depth_m"] * k


# automatic placement: each island's spots for the last few sizes and settings, so islands
# picked or taken out, a slot's islands changed, or a new mix are laid at once (a city's
# 1,300 islands take a few seconds the first time); and the latest request of each
# placement, so one asked again before it is done stops
_auto_cache, _auto_latest, _auto_lock = OrderedDict(), {}, threading.Lock()
AUTO_CACHE_KEEP = 8


@app.post("/api/autoplace")
@tracked("Laying objects on the islands", AUTOPLACE_PLAN)
def autoplace(payload: dict):
    """
    An automatic placement's objects (app/autoplace.py): the selected object, or a
    package's mix, laid by rule on the islands of a generation: every island, or the
    ones given (the page knows which islands were picked, or are in a material slot).
    Returns the objects laid ("items", mask pixels) and how many islands got some.
    payload "key": the placement's own key; a newer request with it stops this one (409).
    """
    t0 = time.time()
    gid = str(payload.get("generation") or "")
    art = mem.artifact(f"{gid}_islands")
    if not art or not Path(art["path"]).exists():
        raise HTTPException(400, "no islands for this texture: run Generate texture first")
    doc = json.loads(Path(art["path"]).read_text())
    kinds = []
    if payload.get("package"):
        pk = _package(payload["package"])
        if pk is None:
            raise HTTPException(400, "unknown package")
        for sl in pk["slots"]:
            meta = _object_meta(sl["object"])
            if meta:
                kinds.append((sl["object"],) + _own_size(meta) + (float(sl.get("weight", 1.0)),))
    else:
        meta = _object_meta(str(payload.get("object") or ""))
        if meta:
            kinds.append((str(payload["object"]),) + _own_size(meta) + (1.0,))
    if not kinds:
        raise HTTPException(400, "no object to lay: import one, or put one in the package")
    au = AP.settings(payload.get("auto"))
    ids = None if au["islands"] == "all" else [int(i) for i in (payload.get("island_ids") or [])]
    w, d = max(k[1] for k in kinds), max(k[2] for k in kinds)
    ckey = (gid, round(w, 4), round(d, 4), au["weight"], au["setback"], au["gap"])
    pkey = str(payload.get("key") or "")[:64]
    with _auto_lock:
        cache = _auto_cache.pop(ckey, None)
        cache = {} if cache is None else cache
        _auto_cache[ckey] = cache                            # the latest used last
        while len(_auto_cache) > AUTO_CACHE_KEEP:
            _auto_cache.popitem(last=False)
        mine = _auto_latest[pkey] = _auto_latest.get(pkey, 0) + 1
    prog.stage("islands", "laying objects on the islands")
    from app import terrain as TR
    slope_map = TR.load_active_slope_map(WORK)
    try:
        items, note = AP.lay(doc, ids, kinds, au["weight"], au["setback"], au["gap"], int(payload.get("seed", 1)),
                             cache=cache, progress=prog.part,
                             cancel=(lambda: _auto_latest.get(pkey) != mine) if pkey else None,
                             slope_map=slope_map, max_slope_deg=45.0)
    except AP.Superseded:
        raise HTTPException(409, "asked again with other settings")
    return {"items": items, "note": note, "generation": gid, "seconds": round(time.time() - t0, 2)}


def _mask_area(mask_id):
    """The coordinates area (its folder and area.json) a mask, or the mask it was made from, came from; or (None, None)."""
    rec = mem.image(mask_id) if mask_id else None
    for r in (rec, mem.image(((rec or {}).get("meta") or {}).get("base")) if rec else None):
        c = ((r or {}).get("meta") or {}).get("coords") or {}
        key = c.get("key")
        if key and re.fullmatch(r"[0-9a-f]{12}", str(key)) and (COORDS / key / "area.json").exists():
            return COORDS / key, json.loads((COORDS / key / "area.json").read_text())
    return None, None


def _area_buildings(folder, area):
    """An area's buildings (app/footprints.py), read now from its street map when they were not yet (an older area, or an older version's reading)."""
    from app import footprints as FP
    doc = FP.load(folder)
    if doc is None:
        if not (folder / "street.png").exists() or not (folder / "alpha.png").exists():
            raise HTTPException(409, "this area has no street map: press Download and make the alpha again")
        doc = FP.read_area(folder, area)
    return doc


@app.get("/api/layout/buildings")
def layout_buildings(mask: str):
    """The buildings of the area a mask came from (app/footprints.py), for the Layout section and the map."""
    folder, area = _mask_area(mask)
    if folder is None:
        return {"coords": False, "buildings": [], "count": 0}
    doc = _area_buildings(folder, area)
    b = doc["buildings"]
    return {"coords": True, "key": area["key"], "count": len(b), "edge": sum(1 for x in b if x.get("edge")),
            "cream": sum(1 for x in b if x.get("fill") == "cream"),
            "notes": doc.get("notes"), "source": doc.get("source"), "buildings": [
                {k: x[k] for k in ("id", "cx", "cy", "w_m", "d_m", "a", "rect", "edge", "fill", "area_m2")} for x in b],
            "preview": f"/api/coords/area/{area['key']}/buildings"}


@app.post("/api/layout/create")
def layout_create(payload: dict):
    """
    Layout from the dataset (app/layout.py): an object on every building of the area the mask
    came from, the ticked one whose shape fits best, its width and depth its building's, its
    height its own. payload: "mask", "objects" (imported object ids), "buildings" (Dynamic
    creation building ids: made objects first, as Use as object does), "skip_edge", "cream"
    (false: the cream buildings left out). Returns the items for the page's layout placement
    and what was laid.
    """
    from app import layout as LY
    folder, area = _mask_area(str(payload.get("mask") or ""))
    if folder is None:
        raise HTTPException(400, "Layout reads the buildings of an area made from coordinates: load one with Coordinates")
    doc = _area_buildings(folder, area)
    oids = [str(o) for o in payload.get("objects") or [] if re.fullmatch(r"[0-9a-f]{12}", str(o))]
    made = []
    for bid in payload.get("buildings") or []:
        r = building_object(str(bid))                       # Dynamic creation's building as an object
        made.append({"building": str(bid), "object": r["id"], "name": r["name"]})
        if r["id"] not in oids:
            oids.append(r["id"])
    kinds, names = [], {}
    for oid in oids:
        meta = _object_meta(oid)
        if not meta:
            continue
        w, d = _own_size(meta)
        kinds.append((oid, w, d))
        names[oid] = meta.get("name") or oid
    if not kinds:
        raise HTTPException(400, "tick at least one object or building")
    items, note = LY.lay(doc["buildings"], kinds, skip_edge=bool(payload.get("skip_edge", True)),
                         skip_fills=() if payload.get("cream", True) else ("cream",))
    note["names"] = names
    mem.record("layout", f"layout on {note['laid']} buildings of area {area['key']} with {len(kinds)} object(s)",
               {"key": area["key"], "note": note, "made": made})
    return {"items": items, "note": note, "made": made, "key": area["key"]}


@app.get("/api/scatter")
def load_scatter(mask: str):
    rec = mem.artifact(f"scatter_{mask}")
    return {"placements": json.loads(Path(rec["path"]).read_text()) if rec else []}


@app.post("/api/bridges/preview")
def bridges_preview(payload: dict):
    """
    Which road each bridge rectangle lifts, and where its ramps run, before any
    export: the deck and ramps as lines along the road, in mask pixels.
    """
    rec = mem.image(payload.get("mask"))
    if not rec:
        raise HTTPException(400, "unknown mask")
    bridges = _bridge_list(payload.get("bridges"))
    if not bridges:
        return {"bridges": []}
    mpp = float(payload.get("scale", 1.1))
    gray = np.array(Image.open(rec["path"]).convert("L"))
    mask1, cov1 = _prep(gray, 1)
    mesh, det, rep = QMB.build(mask1, 1, mpp, float(payload.get("straightness", 70)) / 100.0,
                               float(payload.get("spacing_m", 2.0)), coverage=cov1,
                               kerb_band=True, bridges=bridges)
    plans = BRG.plan(mesh, bridges, 1, mpp, height_m=float(payload.get("height_m", 5.0)),
                     ramp_m=float(payload.get("ramp_m", 120.0)))
    out = []
    for p in plans:
        if not p.get("ok"):
            out.append({"index": p["index"], "ok": False, "warnings": p["warnings"]})
            continue
        L, arc = p["line"], p["arc"]
        pick = lambda a, b: L[(arc >= a) & (arc <= b)].round(1).tolist()
        out.append({"index": p["index"], "ok": True,
                    "deck": pick(p["s_in"], p["s_out"]),
                    "ramps": [pick(p["s_in"] - p["r_before"], p["s_in"]),
                              pick(p["s_out"], p["s_out"] + p["r_after"])],
                    "deck_m": round(p["s_out"] - p["s_in"], 1),
                    "ramp_m": [round(p["r_before"], 1), round(p["r_after"], 1)],
                    "steepest_pct": p["steepest_pct"], "warnings": p["warnings"],
                    "crossings": rep.get("crossings", 0)})
    return {"bridges": out}


@app.post("/api/bridges")
def save_bridges(payload: dict):
    """Bridges are kept with their mask, so they are there next time it is loaded."""
    rec = mem.image(payload.get("mask"))
    if not rec:
        raise HTTPException(400, "unknown mask")
    bridges = _bridge_list(payload.get("bridges"))
    path = ARTIFACTS / f"bridges_{rec['id']}.json"
    _write_json(path, bridges)
    mem.add_artifact(f"bridges_{rec['id']}", "bridges", path, {"mask": rec["id"], "count": len(bridges)})
    return {"ok": True, "count": len(bridges)}


@app.get("/api/bridges")
def load_bridges(mask: str):
    rec = mem.artifact(f"bridges_{mask}")
    return {"bridges": json.loads(Path(rec["path"]).read_text()) if rec else []}


@app.get("/api/tiles")
def get_tiles():
    row = mem.latest_artifact("tileset")
    return row["meta"] if row else {"tiles": {}, "settings": TILE_DEFAULTS}


@app.post("/api/tiles")
@tracked("Building the material tiles", TILES_PLAN)
def rebuild_tiles(payload: dict):
    settings = {k: payload[k] for k in TILE_DEFAULTS if k in payload}
    res = _build_tiles(settings)
    if not res.get("ok"):
        raise HTTPException(400, res.get("reason", "could not build tiles"))
    return res


@app.get("/api/lines")
def get_lines():
    """The learned line width, as a share of road width."""
    tree = mem.tree("lines")
    params = (tree["children"]["yes"]["children"]["no"].get("params") or {}) if tree else {}
    return {"width_ratio": params.get("width_ratio"), "pairs": params.get("width_ratio_pairs", 0)}


@app.get("/api/index")
def get_index():
    """The ordered list for each part of the road, as the agent will read it."""
    labels = _pair_labels()
    return {part: [{"rank": r["rank"], "pair_id": r["pair_id"],
                    "label": labels.get(r["pair_id"], r["pair_id"]),
                    "pixels": r["pixels"], "patches": r["patches"], "size_px": r["size_px"],
                    "confidence": r["confidence"], "weight": round(r["weight"]),
                    "rejections": r.get("rejections", 0), "acceptances": r.get("acceptances", 0),
                    "sitting_out": r.get("cooldown", 0) > 0,
                    "usable": r["patches"] >= R.MIN_USABLE}
                   for r in mem.index(part)]
            for part in ("junction", "edge", "open")}


@app.post("/api/recalculate")
def recalculate():
    """Rebuild the libraries from the pairs that are stored now."""
    return {"ok": True, "rebuilt": _rebuild_libraries("recalculated")}


@app.post("/api/generate")
@tracked("Generating the texture", GEN_PLAN)
def generate(payload: dict):
    """Fill a new mask with material, wear and markings, using the learned libraries."""
    prog.stage("preparing", "choosing the libraries")
    rec = mem.image(payload.get("mask"))
    if not rec:
        raise HTTPException(400, "unknown mask")
    trees = {name: mem.tree(name) for name in ("material", "noise", "lines")}
    if not all(trees.values()):
        raise HTTPException(400, "run priming first: the trees do not exist yet")

    # read each index top to bottom. Open road picks first; the kerb and the
    # junctions then try the same pair, so one road's parts share one photo.
    labels = _pair_labels()
    open_pick = R.choose_pair(mem, trees, "open", labels=labels)
    prefer = open_pick["chosen"]["pair_id"] if open_pick["chosen"] else None
    picks = {
        "open": open_pick,
        "edge": R.choose_pair(mem, trees, "edge", prefer_pair=prefer, labels=labels),
        "junction": R.choose_pair(mem, trees, "junction", prefer_pair=prefer, labels=labels),
    }
    libraries = {"material": {}, "wear": {}}
    decisions = {}
    for part, pick in picks.items():
        c = pick["chosen"]
        libraries["material"][part] = c["npz"] if c else None
        decisions[part] = {"key": pick["key"], "route": c["id"] if c else None,
                           "label": c["label"] if c else None,
                           "rank": c["rank"] if c else None,
                           "exhausted": pick["exhausted"],
                           "candidates": [{k: v for k, v in x.items() if k != "npz"}
                                          for x in pick["candidates"]]}
    # each library was measured at its own scale; generation resizes it to the output scale
    pair_scale = {pp["id"]: pp["scale"] for pp in mem.trained_pairs()}
    libraries["scales"] = {part: (pair_scale.get(pick["chosen"]["pair_id"])
                                  if pick["chosen"] and pick["chosen"].get("pair_id") else None)
                           for part, pick in picks.items()}
    # wear comes from the same photo as the road it lies on
    libraries["wear"]["open"] = libraries["material"]["open"]
    libraries["wear"]["junction"] = libraries["material"]["junction"]
    if not any(libraries["material"].values()):
        raise HTTPException(400, "no usable library: run priming, then training")
    routes = {"material": {part: {"id": d["route"], "confidence": None, "lesson": d["label"]}
                           for part, d in decisions.items()}, "wear": {}}

    dash = trees["lines"]["children"]["yes"]["children"]["no"].get("params", {})
    dash_px, gap_px = dash.get("dash_px"), dash.get("gap_px")
    dash_share = (dash_px / (dash_px + gap_px)) if dash_px and gap_px else 0.6
    # a dash length set in metres wins over the measured share of the cycle
    cycle_m = float(payload.get("cycle_m", 9.0))
    if payload.get("dash_m") and cycle_m > 0:
        dash_share = float(np.clip(float(payload["dash_m"]) / cycle_m, 0.05, 0.95))
    # the Road markings settings (app/roadmarks.py): each kind of line's dash, gap, width and
    # colour; a page from before them sends the dash cycle and width (every line dashed alike)
    marks = (RM.lines_config(payload["marks"], (dash_px / (dash_px + gap_px)) if dash_px and gap_px else None,
                             dash.get("width_ratio")) if isinstance(payload.get("marks"), dict) else None)
    if marks is not None:
        cycle_m, dash_share = marks["kinds"]["dash"]["cycle"], marks["kinds"]["dash"]["share"]

    gid = uuid.uuid4().hex[:12]
    # inner streets drawn between objects become streets in a copy of the mask,
    # which everything from here on uses: texture, junctions, the 3D model
    base = rec
    streets = _inner_streets(rec, float(payload.get("scale", 0.25)))
    if streets["mask"]:
        rec = streets["mask"]
    outs = {k: ARTIFACTS / f"gen_{gid}_{k}.png"
            for k in ("result", "material", "wear", "markings")}
    map_path = ARTIFACTS / f"gen_{gid}_map.npz"
    streets_path = ARTIFACTS / f"gen_{gid}_streets.json"
    lanes_path = ARTIFACTS / f"gen_{gid}_lanes.npz"
    # the Lanes tool's choices: sent with the request, else the ones kept for this mask
    lane_picks = LN.picks_list(payload["lane_picks"] if "lane_picks" in payload else _load_lanes(base))
    # the markings area: lines (and decals) only inside it; sent with the request, else the one kept
    mark_area = LN.area_check(payload["mark_area"] if "mark_area" in payload else _load_area(base))
    # the junction markings (the Decals panel's presets) the lines stop at, and the junctions
    # highways' lines run on through
    line_ends, jplan = None, None
    presets = _preset_layers(_layers_checked(_decal_layers()))
    if presets or (marks or {}).get("highway"):
        prog.stage("junction_marks", "where the junction markings go")
        _, line_ends, jplan = _junction_marks(streets["lines_path"] or rec["path"], float(payload.get("scale", 0.25)),
                                              lane_picks, streets["nomark"], marks, presets, _bridges_of(base, rec))
    # made from coordinates: the texture made in the satellite analysis's tiles (app/tiled.py)
    tiles_cfg = _texture_tiles(base, payload)
    if tiles_cfg:
        tiles_cfg["specialized_workers"] = bool(payload.get("specialized_workers", False))
    gen_params = {
        "marks": marks,
        "line_ends": line_ends,
        "lane_picks": lane_picks,
        "mark_area": mark_area,
        "nomark": streets["nomark"],
        **({"lines_mask": streets["lines_path"]} if streets["lines_path"] else {}),
        **({"tiles": tiles_cfg} if tiles_cfg else {}),
        "metres_per_pixel": float(payload.get("scale", 0.25)),
        "wear": float(payload.get("wear", 50)) / 100.0,
        "seed": int(payload.get("seed", 7)),
        "cycle_m": float(payload.get("cycle_m", 9.0)),
        "dash_share": dash_share,
        "width_m": float(payload.get("marking_width_m", 0.15)),
        "width_ratio": (dash.get("width_ratio")
                        if payload.get("line_width_mode", "learned") == "learned" else None),
        "setback_m": float(payload.get("setback_m", 2.0)),
        "quality": int(payload.get("quality", 1)),
        "align_lines": bool(payload.get("align_lines", False)),
        "output_scale": int(payload.get("output_scale", 1)),
        "grain": float(payload.get("grain", 50)) / 50.0,
        "match_tone": _priming_tone() if payload.get("match_material") else None,
        "soft_edges": bool(payload.get("soft_edges", True)),
        "street_material": _street_material(payload),
        "specialized_workers": bool(payload.get("specialized_workers", False)),
    }
    gen_params["_geometry_cache"] = str(ARTIFACTS / f"gen_{gid}_geometry.cache")
    gen_params["_surface_cache"] = str(ARTIFACTS / f"gen_{gid}_surface.npz")
    gen_params["skip_surface_cache"] = bool(payload.get("_skip_surface_cache"))
    gen_params["fast_png"] = bool(payload.get("_fast_png"))
    res = G.generate(rec["path"], libraries, gen_params, dict(outs, streets=streets_path, lanes=lanes_path), map_path)
    _write_json(ARTIFACTS / f"gen_{gid}_inputs.json", {"libraries": libraries,
                "params": {k: v for k, v in gen_params.items() if k not in ("street_material", "nomark")}})
    tiles = res.get("tiles")
    if tiles:
        # the tiles it was made in, each with its road and where its asphalt's tone came from
        _write_json(ARTIFACTS / f"gen_{gid}_tiles.json", tiles)
        mem.add_artifact(f"{gid}_tiles", "generation_tiles", ARTIFACTS / f"gen_{gid}_tiles.json",
                         {"mask": rec["id"], "count": tiles["count"]})
        res["tiles"] = dict({k: v for k, v in tiles.items() if k != "reports"}, url=f"/api/artifact/{gid}_tiles",
                            by_tone=_tile_tones(tiles["reports"]))
    from app import updates as UP
    UP.initialise(ARTIFACTS, gid, payload.get("snapshot") or {"texture": payload, "model": {}})
    mem.add_artifact(f"{gid}_streets", "generated_streets", streets_path, {"mask": rec["id"]})
    # what a street's lanes need to be laid again on their own (the Lanes tool's Done), and the
    # choices the texture has now
    mem.add_artifact(f"{gid}_lanes", "generation_lanes", lanes_path, {"mask": rec["id"], "picks": lane_picks,
                                                                      "area": gen_params["mark_area"], "ends": line_ends})

    prog.stage("saving", "saving")
    urls = {}
    for kind, path in outs.items():
        aid = f"{gid}_{kind}"
        mem.add_artifact(aid, f"generated_{kind}", path, {"mask": rec["id"]})
        urls[kind] = f"/api/artifact/{aid}"

    # the islands (the areas between the roads) with their numbers, for the island materials
    prog.stage("islands", "numbering the islands")
    from app import road_brain as RB
    _isl_gray = np.array(Image.open(rec["path"]).convert("L"))
    _isl_water = RB.load_water_mask_for_path(rec["path"], _isl_gray.shape, extra_paths=_water_mask_path_for_rec(rec))
    lab, islands = ISL.find(_isl_gray, float(payload.get("scale", 0.25)), water_mask=_isl_water)
    ISL.save(lab, islands, float(payload.get("scale", 0.25)), ARTIFACTS / f"gen_{gid}_islands.json",
             ARTIFACTS / f"gen_{gid}_islands.npz")
    mem.add_artifact(f"{gid}_islands", "generated_islands", ARTIFACTS / f"gen_{gid}_islands.json",
                     {"mask": rec["id"], "count": len(islands)})
    mem.add_artifact(f"{gid}_islandmap", "island_labels", ARTIFACTS / f"gen_{gid}_islands.npz", {"mask": rec["id"]})

    for part in ("open", "edge", "junction"):
        mem.tick_cooldowns(part)
    mem.add_artifact(f"{gid}_map", "generation_map", map_path,
                     {"mask": rec["id"], "base_mask": base["id"], "specialized_workers": bool(payload.get("specialized_workers")),
                      "worker_mode": "specialized" if payload.get("specialized_workers") else "standard",
                      "streets_sig": streets["sig"],
                      **({"project_islands": streets["project_areas"], "lines_path": streets["lines_path"]}
                         if streets["project_areas"] else {}),
                      "soft_edges": bool(payload.get("soft_edges", True)),
                      "nomark": streets["nomark_path"], "scale": float(payload.get("scale", 0.25)),
                      "output_scale": int(res.get("output_scale", 1)),
                      "dashes": {"cycle_m": cycle_m if marks is not None else float(payload.get("cycle_m", 9.0)),
                                 "dash_share": dash_share,
                                 "width_ratio": res["markings"].get("width_ratio"),
                                 "width_m": float(payload.get("marking_width_m", 0.15)),
                                 "setback_m": float(payload.get("setback_m", 2.0)),
                                 "marks": marks, "ends": line_ends}})
    mem.record("generate",
               f"generated {res['size'][0]} x {res['size'][1]} from {rec['name']}: "
               f"{res['junctions']} junctions, {res['markings']['dashes']} dashes",
               {"mask": rec["id"], "result": res, "libraries": libraries,
                "decisions": decisions})

    # the speed-up files of every other texture go (app/caches.py): only this one's are kept
    from app import caches as CA
    _, freed = CA.release(ARTIFACTS, keep={gid})
    return {"ok": True, "id": gid, "urls": urls, "summary": res, "decisions": decisions, "caches_freed": freed,
            "worker_mode": "specialized" if payload.get("specialized_workers") else "standard",
            "routes": routes, "inner_streets": streets["report"], "project_areas": streets["project_areas"],
            "dash_share": round(dash_share, 3),
            "islands": {"count": len(islands), "url": f"/api/artifact/{gid}_islands"},
            "streets": {"url": f"/api/artifact/{gid}_streets"}, "lane_picks": lane_picks, "mark_area": mark_area,
            "marks": _marks_out(marks), "junction_marks": jplan}


def _texture_tiles(base, payload):
    """
    An alpha made from coordinates (app/coords.py) is textured in its satellite analysis's
    tiles (app/tiled.py): their settings (the area's folder, the tile, the asphalt's tone from
    the satellite and the confidence it needs), or None for any other mask.
    """
    c = ((base or {}).get("meta") or {}).get("coords") or {}
    key = c.get("key")
    if not key or not re.fullmatch(r"[0-9a-f]{12}", str(key)) or not (COORDS / key / "area.json").exists():
        return None
    from app import observed as OBS
    from app import sat_analysis as SA

    def num(v, default):
        try:
            return float(v)
        except (TypeError, ValueError):
            return default
    return {"area": str(COORDS / key), "key": key, "tile": SA.TILE, "tmp": str(ARTIFACTS / "tiles_tmp"),
            "tone": min(1.0, max(0.0, num(payload.get("sat_tone", 50), 50.0) / 100.0)),
            "threshold": min(100.0, max(0.0, num(payload.get("sat_threshold", OBS.THRESHOLD), OBS.THRESHOLD)))}


def _tile_tones(reports):
    """How many tiles took their asphalt's tone from the satellite, from the rules, or had no road."""
    out = {}
    for r in reports:
        k = r.get("tone") or ("no road" if not r.get("road_px") else "area")
        out[k] = out.get(k, 0) + 1
    return out


def _marks_out(marks):
    """The lines' settings a texture was made with, as the page compares them with its own."""
    if not marks:
        return None
    return {"opts": marks["opts"], "values": marks["values"]}


def _street_material(payload):
    """The scanned material chosen for the streets, for the texture (its colour and size), or None for yours."""
    mid = (payload.get("materials") or {}).get("street")
    if not mid or mid == "tiles":
        return None
    e = LIB.entry(mid)
    if not e or e["kind"] not in LIB.KINDS_FOR_PART["street"]:
        raise HTTPException(400, f"{mid} is not a street material in the library")
    tone = bool(payload.get("match_tone", True))
    return {"colour": np.asarray(Image.open(LIB.DIR / e["colour"]).convert("RGB")), "size_m": e["size_m"],
            "match": tone, "name": e["name"] + (" (toned to your material)" if tone else "")}


def _inner_part(rec, mpp):
    """The inner streets of a mask's saved placements (app/streets.py): (grey mask, added, nomark, report, shapes), or Nones."""
    f = ARTIFACTS / f"scatter_{rec['id']}.json"
    sc = _scatter_for_export(json.loads(f.read_text()), parts=False) if f.exists() else None
    if sc and any((p.get("streets") or {}).get("cells") for p in sc["placements"]):
        gray = np.array(Image.open(rec["path"]).convert("L"))
        add, nomark, report, shapes = ST.inner_streets(gray > 127, mpp, sc["placements"], sc["objects"], sc["packages"])
        return gray, add, nomark, report, shapes
    return None, None, None, [], []


def _inner_streets(rec, mpp):
    """
    The mask with the inner streets of its saved placements added (app/streets.py), and
    the islands of its project area (road: flat, the street material, no sidewalks or
    kerbs): {"mask": the new mask's image record or None, "nomark": where the inner
    streets carry no markings, its file, a signature of what was added, a report, the
    inner streets' shapes, which the 3D model lays exactly, "base_path": the mask it
    lays the other roads from, and with a project area "lines_path": the mask without
    it, which the lane lines, the junction markings and the decals are traced from (the
    streets round its islands keep theirs as they were), "kerb_path": the mask with
    only its islands added, which the 3D model's kerb line goes round, and
    "project_areas": how many islands it has}.
    """
    out = {"mask": None, "nomark": None, "nomark_path": None, "sig": None, "report": [], "shapes": [],
           "base_path": rec["path"], "project_areas": 0, "lines_path": None, "kerb_path": None}
    import hashlib
    gray, add, nomark, out["report"], out["shapes"] = _inner_part(rec, mpp)
    inner_on = bool(out["shapes"] or out["report"])
    picks = _project_picks(rec)
    if picks:
        gray = np.array(Image.open(rec["path"]).convert("L")) if gray is None else gray
        lab, isl = _ref_islands(rec, mpp, gray, add)
        sel, ids = _project_island_mask(lab, picks)
        if sel is not None:
            out["project_areas"] = len(ids)
            out["lines_path"] = rec["path"]
            if add is not None and add.any():
                lpath = UPLOADS / f"st{hashlib.sha1(np.packbits(add).tobytes()).hexdigest()[:10]}.png"
                if not lpath.exists():
                    g2 = gray.copy()
                    g2[add] = 255
                    Image.fromarray(g2).save(lpath)
                out["lines_path"] = str(lpath)
            # the 3D model: the mask without them (base_path) and the inner streets as before, the
            # kerb line round the road with them made road
            kpath = UPLOADS / f"pk{hashlib.sha1(np.packbits(sel).tobytes()).hexdigest()[:10]}.png"
            if not kpath.exists():
                g2 = gray.copy()
                g2[sel] = 255
                Image.fromarray(g2).save(kpath)
            out["kerb_path"] = str(kpath)
            add = sel if add is None else (add | sel)
    if add is None or not add.any():
        return out
    out["sig"] = hashlib.sha1(np.packbits(add).tobytes()).hexdigest()
    sid = "st" + out["sig"][:10]
    path = UPLOADS / f"{sid}.png"
    if not path.exists():
        g2 = gray.copy()
        g2[add] = 255
        Image.fromarray(g2).save(path)
    if not mem.image(sid):
        what = " + ".join(w for w, on in (("inner streets", inner_on), ("project area", out["project_areas"])) if on)
        mem.add_image(sid, "gen_mask_streets", f"{rec['name']} + {what or 'inner streets'}", path, gray.shape[1],
                      gray.shape[0], I.sha256_file(path), {"base": rec["id"]})
    out["mask"] = mem.image(sid)
    if nomark is not None and nomark.any():
        out["nomark"] = nomark
        out["nomark_path"] = str(ARTIFACTS / f"nomark_{sid}.png")
        Image.fromarray((nomark * 255).astype(np.uint8)).save(out["nomark_path"])
    return out


# What each answer to "what is wrong?" does. These change settings rather than
# routes: the same libraries are used, so nothing else about the result moves.
CORRECTIONS = {
    "material_too_noisy": {"label": "Material is too noisy", "adjust": {"grain": -15},
                           "explain": "less grain inside the material"},
    "material_too_flat": {"label": "Material looks too flat", "adjust": {"grain": +15},
                          "explain": "more grain inside the material"},
    "lines_not_aligned": {"label": "Lines are not aligned with the road",
                          "adjust": {"align_lines": True},
                          "explain": "the centreline is averaged before the dashes are placed, "
                                     "so they follow the road axis"},
    "bad_quality": {"label": "Image has bad quality", "adjust": {"quality": +1},
                    "explain": "patches overlap more and are placed with less jitter, "
                               "which softens the joins"},
    "wrong_library": {"label": "Material looks wrong, try the next library", "adjust": {},
                      "explain": "this library sits out and the next one in the order is used",
                      "rejects_library": True},
}


@app.get("/api/corrections")
def corrections():
    return {"corrections": [{"id": k, **v} for k, v in CORRECTIONS.items()]}


@app.post("/api/inspect")
def inspect(payload: dict):
    """What painted this spot, and what memory already knows about places like it."""
    art = mem.artifact(f"{payload.get('generation')}_map")
    if not art or not Path(art["path"]).exists():
        raise HTTPException(400, "unknown generation: run Generate first")
    x, y = int(payload.get("x", 0)), int(payload.get("y", 0))

    with np.load(art["path"]) as z:
        groups = z["groups"]
        if not (0 <= y < groups.shape[0] and 0 <= x < groups.shape[1]):
            raise HTTPException(400, "point is outside the image")
        code = int(groups[y, x])
        if code == 0:
            return {"on_road": False,
                    "reading": "that spot is off the road, so nothing was painted there"}
        group = {1: "junction", 2: "edge", 3: "open"}[code]
        edge_m = float(z["edge_m"][y, x])
        jid = int(z["junction_ids"][y, x])
        types = {int(t.split(":")[0]): t.split(":", 1)[1] for t in z["junction_types"].tolist()}
    jtype = types.get(jid) if group == "junction" else None

    trees = {name: mem.tree(name) for name in ("material", "noise")}
    labels = _pair_labels()
    open_pick = R.choose_pair(mem, trees, "open", labels=labels)
    prefer = open_pick["chosen"]["pair_id"] if open_pick["chosen"] else None
    pick = open_pick if group == "open" else R.choose_pair(mem, trees, group, prefer_pair=prefer,
                                                           labels=labels)
    c = pick["chosen"]
    return {"on_road": True, "point": [x, y], "part": group, "edge_m": round(edge_m, 2),
            "junction": {"id": jid, "type": jtype} if jtype else None,
            "layers": {"material": {
                "key": pick["key"], "features": pick["features"], "part": group,
                "route": ({"id": c["id"], "label": c["label"], "rank": c["rank"],
                           "confidence": c["confidence"], "patches": c["patches"],
                           "size_px": c["size_px"]} if c else None),
                "candidates": [{k: v for k, v in x.items() if k != "npz"}
                               for x in pick["candidates"]],
                "exhausted": pick["exhausted"],
                "rejected": pick["recall"]["rejected"],
            }}}


@app.post("/api/review")
def review(payload: dict):
    """Record a correction; a rejected pair drops down the order for this part of the road."""
    correction = CORRECTIONS.get(payload.get("correction"))
    outcome = payload.get("outcome")
    # a settings correction changes wear, quality or line alignment, and must
    # not also swap the library: that would change two things at once
    if correction and not correction.get("rejects_library"):
        outcome = "adjusted"
    if outcome not in {"accepted", "rejected", "flagged", "adjusted"}:
        raise HTTPException(400, "outcome must be accepted, rejected, flagged or adjusted")
    part = payload.get("part") or payload.get("features", {}).get("part", "open")
    reason = payload.get("reason") or (correction["label"] if correction else None)
    res = R.record_pair_outcome(mem, part, payload["key"], payload.get("features", {}),
                                payload["route"], outcome, reason)
    if correction:
        mem.record("correction", f"{correction['label']}: {correction['explain']}",
                   {"key": payload["key"], "route": payload["route"],
                    "correction": payload.get("correction"), "adjust": correction["adjust"]})

    trees = {name: mem.tree(name) for name in ("material", "noise")}
    pick = R.choose_pair(mem, trees, part, labels=_pair_labels())
    nxt = pick["chosen"]
    return {"ok": True, "recall": res["recall"], "moved": res["moved"],
            "next_route": nxt["id"] if nxt else None,
            "next_label": nxt["label"] if nxt else None,
            "exhausted": pick["exhausted"],
            "candidates": [{k: v for k, v in x.items() if k != "npz"} for x in pick["candidates"]],
            "correction": ({"id": payload.get("correction"), **correction} if correction else None)}


# One build per model: the top view, Generate 3D scene and Export 3D model ask for the
# same model (same texture and settings). A request for one already being built waits
# for it, its console line following that build, instead of building it a second time
# alongside (twice the time, and both writing the same file); one built already, and
# still the file on disk, is answered at once.
_builds = {}                       # key -> {"done": Event, "result", "error", "job", "mtime", "at"}
_builds_lock = threading.Lock()
BUILD_KEEP_S = 1800                # a finished build is reused for half an hour


def _build_key(payload):
    gid = payload.get("generation")
    art = mem.artifact(f"{gid}_map")
    if not art:
        return None
    import hashlib
    base = art["meta"].get("base_mask") or art["meta"].get("mask")
    sc = ARTIFACTS / f"scatter_{base}.json"                  # objects and inner streets
    dc = ARTIFACTS / f"gen_{gid}_decals.json"                 # the decals' places
    tiles = mem.latest_artifact("tileset") if payload.get("mesh", "tiled") == "tiled" else None
    return json.dumps([gid, {k: v for k, v in payload.items() if k != "progress"},
                       hashlib.sha1(sc.read_bytes()).hexdigest() if sc.exists() else None,
                       hashlib.sha1(dc.read_bytes()).hexdigest() if dc.exists() else None,
                       tiles["id"] if tiles else None], sort_keys=True, default=str)


# ------------------------------------------------------------------ islands
# The areas between the roads, numbered when the texture is generated
# (app/islands.py). Island material slots are kept with their mask's picture
# (by its contents, so loading the same mask again brings them back); each
# remembers its islands by a point inside each.
def _slots_key(rec):
    return f"islandslots_{(rec.get('sha256') or rec['id'])[:20]}"


# ------------------------------------------------------------------ lanes
# The Lanes tool's choices (app/lanes.py): streets given their own lanes on each
# side, by a point on each, kept with the mask as the island slots are.
def _lanes_key(rec):
    return f"lanepicks_{(rec.get('sha256') or rec['id'])[:20]}"


def _load_lanes(rec):
    art = mem.artifact(_lanes_key(rec)) if rec else None
    return json.loads(Path(art["path"]).read_text()) if art and Path(art["path"]).exists() else []


@app.get("/api/lanes")
def load_lanes(mask: str):
    return {"picks": _load_lanes(mem.image(mask))}


@app.post("/api/lanes")
def save_lanes(payload: dict):
    rec = mem.image(payload.get("mask"))
    if not rec:
        raise HTTPException(400, "unknown mask")
    picks = LN.picks_list(payload.get("picks"))
    key = _lanes_key(rec)
    path = ARTIFACTS / f"{key}.json"
    _write_json(path, picks)
    mem.add_artifact(key, "lane_picks", path, {"mask": rec["id"], "picks": len(picks)})
    return {"ok": True, "picks": len(picks)}


# ------------------------------------------------------------------ markings area
# One rectangle on the map outside which no lane lines and no decals are laid
# (app/lanes.py), kept with the mask as the lane choices are.
def _area_key(rec):
    return f"markarea_{(rec.get('sha256') or rec['id'])[:20]}"


def _load_area(rec):
    art = mem.artifact(_area_key(rec)) if rec else None
    if not art or not Path(art["path"]).exists():
        return None
    return LN.area_check(json.loads(Path(art["path"]).read_text()).get("area"))


@app.get("/api/markarea")
def get_markarea(mask: str):
    return {"area": _load_area(mem.image(mask))}


@app.post("/api/markarea")
def save_markarea(payload: dict):
    rec = mem.image(payload.get("mask"))
    if not rec:
        raise HTTPException(400, "unknown mask")
    area = LN.area_check(payload.get("area"))
    path = ARTIFACTS / f"{_area_key(rec)}.json"
    _write_json(path, {"area": area})
    mem.add_artifact(_area_key(rec), "markings_area", path, {"mask": rec["id"], "area": area})
    return {"ok": True, "area": area}


# ------------------------------------------------------------------ project area
# The islands (blocks, squares, traffic islands: the areas between the roads) picked for
# the project: each becomes road, flat as the streets, in the street material, with no
# sidewalks or kerbs, and none are added round it (the streets round it keep theirs, and
# their lines and markings). Picked on the map by clicking them; kept with the mask by a
# point well inside each, as the island material slots. Generate texture builds them in
# (_inner_streets: the mask copy the texture and the 3D model are made from).
_REF_ISLANDS = {}            # the islands picked from, for the last few masks


def _projarea_key(rec):
    return f"projareas_{(rec.get('sha256') or rec['id'])[:20]}"


def _project_picks(rec):
    """A mask's project area: a point in each of its islands ([x, y], mask pixels), [] for none."""
    art = mem.artifact(_projarea_key(rec)) if rec else None
    if not art or not Path(art["path"]).exists():
        return []
    try:
        raw = json.loads(Path(art["path"]).read_text()).get("picks") or []
        return [[float(p[0]), float(p[1])] for p in raw if isinstance(p, (list, tuple)) and len(p) == 2]
    except (OSError, ValueError, TypeError):
        return []


def _ref_islands(rec, mpp, gray, inner_add):
    """
    The islands a project area is picked from: those of the mask with its inner streets,
    numbered as a texture without a project area numbers them (app/islands.py): (label
    picture, list). Kept on disk, and for the last few masks in memory.
    """
    import hashlib
    sig = hashlib.sha1(np.packbits(inner_add).tobytes()).hexdigest()[:10] if inner_add is not None and inner_add.any() else "none"
    key = f"projisl_{rec['id']}_{sig}_{round(float(mpp), 4)}"
    if key in _REF_ISLANDS:
        return _REF_ISLANDS[key]
    jp, npz = ARTIFACTS / f"{key}.json", ARTIFACTS / f"{key}.npz"
    got = None
    if jp.exists() and npz.exists():
        try:
            got = (ISL.load_labels(npz), json.loads(jp.read_text())["islands"])
        except (OSError, ValueError, KeyError):
            got = None
    if got is None:
        g = gray.copy()
        if inner_add is not None and inner_add.any():
            g[inner_add] = 255
        from app import road_brain as RB
        _ref_water = RB.load_water_mask_for_path(rec["path"], g.shape, extra_paths=_water_mask_path_for_rec(rec))
        lab, isl = ISL.find(g, mpp, water_mask=_ref_water)
        ISL.save(lab, isl, mpp, jp, npz)
        got = (lab, isl)
    _REF_ISLANDS[key] = got
    for k in list(_REF_ISLANDS)[:-3]:
        _REF_ISLANDS.pop(k)
    return got


def _project_ids(lab, picks):
    """The islands (numbers) the picks lie in, each once, in order."""
    return sorted({ISL.label_at(lab, x, y) for x, y in picks} - {0})


def _project_island_mask(lab, picks):
    """
    The picked islands as road: (the mask pixels they make road, their numbers), or
    (None, []) when no pick lies in an island. Each reaches two pixels into the road round
    it (never into another island), so it joins the streets with no seam: no kerb or
    sidewalk is left along its edge, and none is added.
    """
    from scipy import ndimage as ndi
    ids = _project_ids(lab, picks)
    if not ids:
        return None, []
    sel = np.isin(lab, ids)
    return ndi.binary_dilation(sel, iterations=2) & ~((lab > 0) & ~sel), ids


def _project_area_out(rec, mpp, with_islands=True):
    """A mask's project area for the page: its picks, the islands they lie in, and (with_islands) every island to pick from."""
    gray, add, _, _, _ = _inner_part(rec, mpp)
    gray = np.array(Image.open(rec["path"]).convert("L")) if gray is None else gray
    lab, isl = _ref_islands(rec, mpp, gray, add)
    picks = _project_picks(rec)
    out = {"picks": picks, "selected": _project_ids(lab, picks), "count": len(isl), "mpp": mpp}
    if with_islands:
        out["islands"] = isl
    return out


@app.get("/api/projectareas")
def get_project_areas(mask: str, scale: float = 0.25):
    rec = mem.image(mask)
    if not rec:
        raise HTTPException(404, "unknown mask")
    return _project_area_out(rec, float(scale))


@app.post("/api/projectareas")
def save_project_areas(payload: dict):
    """
    A mask's project area, set: payload "picks", points on the map (mask pixels); each
    is kept as the point well inside the island it lies in (one for each island; points
    on a road are left out).
    """
    rec = mem.image(payload.get("mask"))
    if not rec:
        raise HTTPException(400, "unknown mask")
    mpp = float(payload.get("scale", 0.25))
    gray, add, _, _, _ = _inner_part(rec, mpp)
    gray = np.array(Image.open(rec["path"]).convert("L")) if gray is None else gray
    lab, isl = _ref_islands(rec, mpp, gray, add)
    pt = {i["id"]: i["pt"] for i in isl}
    raw = [p for p in (payload.get("picks") or []) if isinstance(p, (list, tuple)) and len(p) == 2][:5000]
    picks = [pt[k] for k in _project_ids(lab, [(float(p[0]), float(p[1])) for p in raw]) if k in pt]
    path = ARTIFACTS / f"{_projarea_key(rec)}.json"
    _write_json(path, {"picks": picks})
    mem.add_artifact(_projarea_key(rec), "project_area", path, {"mask": rec["id"], "islands": len(picks)})
    return dict(_project_area_out(rec, mpp, with_islands=False), ok=True)


@app.post("/api/markarea/apply")
def apply_markarea(payload: dict):
    """
    A markings area set (or changed, or taken away) after the texture was
    generated: kept with the mask, then laid on the texture by taking away what
    now lies outside it and laying what now lies inside it, nothing else: the
    lane lines of the streets the change reaches (lanes_repaint) and the decals
    (_lay_decals, as last laid: only those that go or come are painted).
    """
    gid = payload.get("generation")
    art = mem.artifact(f"{gid}_map")
    if not art:
        raise HTTPException(400, "unknown generation: run Generate texture first")
    area = LN.area_check(payload.get("area"))
    base_rec = mem.image(art["meta"].get("base_mask") or art["meta"]["mask"])
    if base_rec:
        save_markarea({"mask": base_rec["id"], "area": area})
    t0 = time.time()
    lanes = mem.artifact(f"{gid}_lanes")
    lane_res = lanes_repaint({"generation": gid, "lane_picks": (lanes["meta"] or {}).get("picks") or [] if lanes else [],
                              "mark_area": area})
    dec_res = None
    dart = mem.artifact(f"{gid}_decals")
    if dart and Path(dart["path"]).exists():
        m = dart["meta"] or {}
        dec_res = _lay_decals(gid, m.get("layers") if m.get("layers") is not None else _decal_layers(),
                              m.get("mode", "separate"), int(m.get("seed", 7)), area)
    v = uuid.uuid4().hex[:6]
    return {"ok": True, "area": area, "lanes": lane_res, "decals": dec_res, "seconds": round(time.time() - t0, 2),
            "urls": {"result": f"/api/artifact/{gid}_result?v={v}", "markings": f"/api/artifact/{gid}_markings?v={v}",
                     "decals": f"/api/artifact/{gid}_decalimg?v={v}", "full": f"/api/artifact/{gid}_full?v={v}"}}


_repaint_lock = threading.Lock()


@app.post("/api/lanes/repaint")
def lanes_repaint(payload: dict):
    """
    The Lanes tool's Done: lay again only the lane lines of the streets whose
    lanes changed, on the generated texture as it is (app/generation.py's
    repaint_lanes), instead of generating the whole texture again. The road
    texture, its markings layer, the texture under painted decals and the
    roads + islands picture all take the change; nothing else is touched.
    """
    return _lanes_repaint(payload)


_SAME = object()


def _ends_json(ends):
    return json.dumps(ends or None, sort_keys=True)


def _relay_line_ends(gid, ends):
    """
    The junction markings stop the lane lines somewhere else now (the presets
    changed): lay those streets' lines again (repaint_lanes), and keep where
    they stop for the 3D model. Returns how many streets, or None.
    """
    lanes = mem.artifact(f"{gid}_lanes")
    if not lanes or not Path(lanes["path"]).exists():
        return None
    if _ends_json((lanes["meta"] or {}).get("ends")) == _ends_json(ends):
        return None
    out = _lanes_repaint({"generation": gid, "lane_picks": (lanes["meta"] or {}).get("picks") or []}, ends or None)
    return {"streets": len(out["changed"]), "seconds": out["seconds"]}


def _lanes_repaint(payload, new_ends=_SAME):
    gid = payload.get("generation")
    art, result, markings = mem.artifact(f"{gid}_lanes"), mem.artifact(f"{gid}_result"), mem.artifact(f"{gid}_markings")
    if not result or not markings:
        raise HTTPException(400, "unknown generation: run Generate texture first")
    if not art or not Path(art["path"]).exists():
        raise HTTPException(409, "this texture was generated before lanes could be laid on their own: "
                                 "press Generate texture once, then lane changes are quick")
    picks = LN.picks_list(payload.get("lane_picks"))
    t0 = time.time()
    with _repaint_lock:
        art = mem.artifact(f"{gid}_lanes")
        old_area = (art["meta"] or {}).get("area")
        area = LN.area_check(payload["mark_area"]) if "mark_area" in payload else LN.area_check(old_area)
        base = ARTIFACTS / f"gen_{gid}_result_base.png"
        full = mem.artifact(f"{gid}_full")
        files = {"result": result["path"], "markings": markings["path"],
                 "base": str(base) if base.exists() else None,
                 "full": full["path"] if full and Path(full["path"]).exists() else None}
        decals = None
        dec = mem.artifact(f"{gid}_decalimg")
        if files["base"] and dec and Path(dec["path"]).exists():
            places = mem.artifact(f"{gid}_decals")
            decals = (np.asarray(Image.open(dec["path"]).convert("RGBA")),
                      bool(places and (places["meta"] or {}).get("mode") == "painted"))
        old_ends = (art["meta"] or {}).get("ends")
        ends = old_ends if new_ends is _SAME else new_ends
        out = G.repaint_lanes(art["path"], (art["meta"] or {}).get("picks") or [], picks, files, decals,
                              old_area=old_area, new_area=area, old_ends=old_ends, new_ends=ends, new_cfg=payload.get("_marks_cfg"), new_align=payload.get("_align"))
        if payload.get("_marks_cfg"):
            with np.load(art["path"]) as z:
                state = {k: z[k] for k in z.files}
            state_meta = json.loads(str(state["meta"]))
            state_meta["marks"] = payload["_marks_cfg"]
            if "_align" in payload:
                state_meta["align"] = payload["_align"]
            state["meta"] = np.array(json.dumps(state_meta))
            np.savez_compressed(art["path"], **state)
            gm = mem.artifact(f"{gid}_map")
            gmeta = dict(gm["meta"])
            gmeta["dashes"] = dict(gmeta.get("dashes") or {}, marks=payload["_marks_cfg"], ends=ends)
            mem.add_artifact(f"{gid}_map", gm["kind"], Path(gm["path"]), gmeta)
        meta = dict(art["meta"] or {}, picks=picks, area=area, ends=ends)
        mem.add_artifact(f"{gid}_lanes", "generation_lanes", Path(art["path"]), meta)
        if _ends_json(ends) != _ends_json(old_ends):
            # the 3D model lays its lines from the generation's settings: where they stop now
            gm = mem.artifact(f"{gid}_map")
            if gm:
                gmeta = dict(gm["meta"] or {})
                gmeta["dashes"] = dict(gmeta.get("dashes") or {}, ends=ends)
                mem.add_artifact(f"{gid}_map", gm["kind"], Path(gm["path"]), gmeta)
        st = mem.artifact(f"{gid}_streets")
        if out["changed"] and st and Path(st["path"]).exists():
            # the Lanes tool's streets: each with the lanes it has now
            data = json.loads(Path(st["path"]).read_text())
            if out.get("streets") is not None:
                data["streets"] = out["streets"]
            now = {c["id"]: c for c in out["changed"]}
            for s_ in data.get("streets", []):
                c = now.get(s_["id"])
                if c:
                    s_.update(sides=c["sides"], even=c["even"], cut=c["cut"])
            Path(st["path"]).write_text(json.dumps(data, separators=(",", ":")))
    v = uuid.uuid4().hex[:6]
    secs = round(time.time() - t0, 2)
    if out["changed"]:
        mem.record("lanes_repaint", f"lanes laid again on {len(out['changed'])} street(s) in {secs} s",
                   {"generation": gid, "changed": out["changed"]})
    return {"ok": True, "changed": out["changed"], "area_streets": out.get("area_streets", 0),
            "ends_streets": out.get("ends_streets", 0), "seconds": secs,
            "urls": {"result": f"/api/artifact/{gid}_result?v={v}", "markings": f"/api/artifact/{gid}_markings?v={v}",
                     **({"full": f"/api/artifact/{gid}_full?v={v}"} if files["full"] else {})}}


@app.get("/api/islands")
def load_island_slots(mask: str):
    rec = mem.image(mask)
    art = mem.artifact(_slots_key(rec)) if rec else None
    return {"slots": json.loads(Path(art["path"]).read_text()) if art and Path(art["path"]).exists() else []}


@app.post("/api/islands")
def save_island_slots(payload: dict):
    rec = mem.image(payload.get("mask"))
    if not rec:
        raise HTTPException(400, "unknown mask")
    slots = ISL.slot_list(payload.get("slots"))
    key = _slots_key(rec)
    path = ARTIFACTS / f"{key}.json"
    _write_json(path, slots)
    mem.add_artifact(key, "island_slots", path, {"mask": rec["id"], "slots": len(slots)})
    return {"ok": True, "slots": len(slots)}


@app.post("/api/islands/texture")
@tracked("Generating the islands texture", ISLANDS_PLAN)
def islands_texture(payload: dict):
    """
    The islands texture of a generated texture: only the islands, each laid
    with its slot's material (or the Squares choice, or the sidewalks'), at real
    size, the roads transparent. Also the road texture with the islands under it.
    """
    gid = payload.get("generation")
    art, result = mem.artifact(f"{gid}_map"), mem.artifact(f"{gid}_result")
    isl_art = mem.artifact(f"{gid}_islands")
    if not art or not result:
        raise HTTPException(400, "unknown generation: run Generate texture first")
    if not isl_art or not mem.artifact(f"{gid}_islandmap"):
        raise HTTPException(400, "this texture was generated before the islands were numbered: press Generate texture again")
    rec = mem.image(art["meta"]["mask"])
    if not rec:
        raise HTTPException(400, "the mask for this generation is missing")
    prog.stage("materials", "the island materials")
    tileset = _tileset_with_paths() or {"settings": {"tile_m": 4.0, "px": 1024, "variants": 3}, "tiles": {}}
    try:
        used = _apply_materials(tileset, {"square": (payload.get("materials") or {}).get("square"),
                                          "sidewalk": (payload.get("materials") or {}).get("sidewalk")},
                                bool(payload.get("match_tone", True)))
        islands = _islands_for(gid, tileset, payload)
    except ValueError as e:
        raise HTTPException(400, str(e))
    tile_m = float(tileset["settings"]["tile_m"])

    def look(recs, kind, mix=None):
        # ground: the 3D model's variety too (its drift, and the slot's Mix with both height maps,
        # placed by the same ground pattern), so the islands texture matches the model
        out = {"tiles": [t["path"] for t in recs], "tile_m": tile_m, "ground": kind == "ground"}
        if kind == "ground":
            out["drift"] = M3.GROUND_DRIFT
            if mix and mix.get("tiles"):
                hs = [M3.tile_relief(t, tile_m, kind) for t in recs[:2]]
                bh, bd = M3.tile_relief(mix["tiles"][0], tile_m, "ground")
                out.update(heights=[h for h, _ in hs], depth_m=hs[0][1],
                           mix={"tile": mix["tiles"][0]["path"], "height": bh, "depth_m": bd,
                                **ISL.mix_params(mix["amount"], mix["size_m"], mix.get("seed", 0))})
        return out
    looks = {s: look(v["tiles"], v["kind"], v.get("mix")) for s, v in islands["looks"].items()}
    base = tileset["tiles"].get("block") or tileset["tiles"].get("sidewalk")
    if not base:
        if len(islands["slot_of"]) < len(json.loads(Path(isl_art["path"]).read_text())["islands"]):
            raise HTTPException(400, "no sidewalk tiles yet for the islands without a material: build them in the "
                                     "Memory tab, choose a Squares material, or give every island a material")
        base = next(iter(islands["looks"].values()))["tiles"]
    default = look(base, M3._sidewalk_kind(base[0]))
    data = json.loads(Path(isl_art["path"]).read_text())
    out, full = ARTIFACTS / f"gen_{gid}_islandtex.png", ARTIFACTS / f"gen_{gid}_full.png"
    # what each island is laid from, as a key: made before with these, only the islands
    # whose key changed are laid again (the rest of the picture stays as it was)
    keys_path = ARTIFACTS / f"gen_{gid}_islandtex.keys.json"
    import hashlib
    sig = lambda v: hashlib.sha1(json.dumps(v, sort_keys=True, default=str).encode()).hexdigest()[:16]
    look_key = {s_: sig([v["tiles"], v.get("kind"), v.get("mix")]) for s_, v in islands["looks"].items()}
    look_key[-1] = sig([base, M3._sidewalk_kind(base[0])])
    now = {"whole": sig([rec["path"], Path(rec["path"]).stat().st_mtime, art["meta"].get("scale"),
                         art["meta"].get("output_scale", 1), art["meta"].get("soft_edges", True), int(payload.get("seed", 7)),
                         tile_m, M3.GROUND_DRIFT, ISL.TEXTURE_VERSION]),
           "islands": {str(i["id"]): look_key[islands["slot_of"].get(i["id"], -1)] for i in data["islands"]}}
    only = None
    if keys_path.exists() and out.exists() and full.exists() and not payload.get("whole"):
        was = json.loads(keys_path.read_text())
        if was.get("whole") == now["whole"]:
            only = {int(k) for k, v in now["islands"].items() if was["islands"].get(k) != v}
    t0 = time.time()
    info = ISL.texture(np.array(Image.open(rec["path"]).convert("L")), islands["labels"], data["islands"],
                       float(art["meta"]["scale"]), int(art["meta"].get("output_scale", 1)),
                       bool(art["meta"].get("soft_edges", True)), islands["slot_of"], looks, default,
                       int(payload.get("seed", 7)), out, result_path=result["path"], full_path=full, only=only)
    keys_path.write_text(json.dumps(now))
    mem.add_artifact(f"{gid}_islandtex", "generated_islands_texture", out, {"generation": gid, **info})
    mem.add_artifact(f"{gid}_full", "generated_full_texture", full, {"generation": gid})
    stem = Path((mem.image(art["meta"].get("base_mask")) or rec)["name"]).stem
    names = {s: v["name"] for s, v in islands["looks"].items()}
    by = [{"slot": s, "name": names.get(s) if s >= 0 else (used.get("square") or "Same as sidewalks"),
           "islands": c} for s, c in sorted(info["by_slot"].items())]
    mem.record("islands_texture", f"islands texture {info['size'][0]} x {info['size'][1]}: {info['islands']} islands",
               {"generation": gid, "by_slot": by})
    v = uuid.uuid4().hex[:6]
    return {"ok": True, "size": info["size"], "islands": info["islands"], "by_slot": by,
            "partial": None if only is None else {"islands": sorted(only), "pixels": info["pixels"]},
            "seconds": round(time.time() - t0, 2),
            "urls": {"islands": f"/api/artifact/{gid}_islandtex?v={v}", "full": f"/api/artifact/{gid}_full?v={v}"},
            "downloads": {"islands": f"/api/download/{gid}_islandtex?name={stem}_islands.png",
                          "full": f"/api/download/{gid}_full?name={stem}_roads_and_islands.png"}}


# ------------------------------------------------------------------ decals
# Pictures laid on the streets (app/decals.py), kept in workspace/decals: each
# a PNG with its name and size in index.json, and the decal layers (which
# picture, where it goes) in layers.json, for every map.
DECALS = WORK / "decals"
DECAL_EXT = {".png", ".webp", ".jpg", ".jpeg"}


def _decal_index():
    f = DECALS / "index.json"
    return json.loads(f.read_text()) if f.exists() else []


def _decal_layers():
    f = DECALS / "layers.json"
    return json.loads(f.read_text()) if f.exists() else []


def _layers_checked(raw):
    """
    The decal layers as the page sends them, checked, in their order: pictures
    (app/decals.py) and road marking presets (app/roadmarks.py) alike.
    """
    known = {d["id"] for d in _decal_index()}
    out = []
    for item in (raw or [])[:64]:
        if isinstance(item, dict) and item.get("preset"):
            L = RM.layer_check(item)
            if L:
                out.append(L)
        else:
            out += DC.layer_list([item], known)
    return out


def _preset_layers(layers):
    """[(index, layer)] of the road marking presets that are on."""
    return [(i, L) for i, L in enumerate(layers) if L.get("preset") and not L.get("off")]


def _bridges_of(base, rec):
    art = mem.artifact(f"bridges_{(base or rec)['id']}")
    if art and Path(art["path"]).exists():
        return _bridge_list(json.loads(Path(art["path"]).read_text()))
    return None


def _junction_marks(mask_path, mpp, picks, nomark, marks, presets, bridges=None, overrides=None):
    """
    Where the road marking presets go on a mask (app/roadmarks.py): their
    placements, where they stop the lines (mask pixels) and how many junctions
    of each kind there are. marks: the lines' settings (None: as before).
    overrides: the drive side and colours as set now (they need no new texture).
    """
    gray = np.array(Image.open(mask_path).convert("L"))
    det = DC._detect(gray)
    nm = nomark
    if isinstance(nm, (str, Path)):
        nm = np.array(Image.open(nm).convert("L")) > 127 if Path(nm).exists() else None
    found = G.street_paths(det, mpp, nm)
    chosen = G.lane_choices(found, LN.picks_list(picks), mpp)
    cfg = dict(marks or RM.legacy_config(9.0, 0.6, 0.15, None, 2.0))
    for k in ("drive", "colours"):
        if (overrides or {}).get(k):
            cfg[k] = overrides[k]
    pl, ends, P = RM.place(det, mpp, presets, found, chosen, cfg, bridges)
    return pl, ends, RM.summary(P)




@app.get("/api/highway-groups")
def highway_groups(mask: str):
    if not mem.image(mask):
        raise HTTPException(404, "unknown mask")
    art = mem.artifact(f"highway_groups_{mask}")
    return json.loads(Path(art["path"]).read_text()) if art else {"picks": [], "enabled": True}


@app.post("/api/highway-groups")
def save_highway_groups(payload: dict):
    mask = payload.get("mask")
    if not mem.image(mask):
        raise HTTPException(404, "unknown mask")
    checked = RM.lines_config({"centre_groups": payload.get("picks")})["centre_groups"]
    data = {"picks": checked, "enabled": bool(payload.get("enabled", True))}
    path = ARTIFACTS / f"highway_groups_{mask}.json"
    _write_json(path, data)
    mem.add_artifact(f"highway_groups_{mask}", "highway_groups", path, {})
    return {"ok": True, **data}


@app.get("/api/texture/log/{generation}/{kind}")
def texture_log_file(generation: str, kind: str):
    from app import updates as UP
    if not mem.artifact(f"{generation}_map") or kind not in ("settings", "updates"):
        raise HTTPException(404, "unknown texture log")
    path = UP.paths(ARTIFACTS, generation)[kind == "updates"]
    if not path.exists():
        raise HTTPException(404, "Generate texture once to create its logs")
    return FileResponse(path, filename=path.name)


_texture_update_lock = threading.RLock()


@app.get("/api/texture/updates")
def texture_updates(generation: str, since: int = -1):
    from app import updates as UP
    if not mem.artifact(f"{generation}_map"):
        raise HTTPException(404, "unknown generation")
    return {"snapshot": UP.load(ARTIFACTS, generation), "updates": UP.since(ARTIFACTS, generation, since)}


@app.post("/api/texture/update")
def texture_update(payload: dict):
    """Compare committed settings and update the affected texture layers only."""
    from app import updates as UP
    with _texture_update_lock:
        gid = str(payload.get("generation", ""))
        old = UP.load(ARTIFACTS, gid)
        if old is None:
            raise HTTPException(409, "Generate texture once to create its saved settings and update state")
        now = payload.get("snapshot")
        if not isinstance(now, dict) or not isinstance(now.get("texture"), dict) or not isinstance(now.get("model"), dict):
            raise HTTPException(400, "missing texture and model settings")
        changes = UP.differences(old["settings"], now)
        if old.get("marking_engine") != UP.MARKING_ENGINE:
            changes.append({"field": "marking_engine", "before": old.get("marking_engine"), "after": UP.MARKING_ENGINE})
        if not changes:
            return {"ok": True, "changed": [], "parts": [], "revision": old["revision"], "urls": {}}
        fields = {c["field"] for c in changes}
        texture, model = now["texture"], now["model"]
        for part, material in model.get("materials", {}).items():
            if material and material not in ("tiles", "same"):
                entry = LIB.entry(material)
                if part not in LIB.KINDS_FOR_PART or not entry or entry["kind"] not in LIB.KINDS_FOR_PART[part]:
                    raise HTTPException(400, f"{material} is not a {part} material in the library")
        gm = mem.artifact(f"{gid}_map")
        if not gm:
            raise HTTPException(404, "unknown generation")
        rec = mem.image(gm["meta"]["mask"])
        # A changed mask scale/resolution affects geometry itself, rather than appearance.
        if fields & {"texture.scale", "texture.output_scale", "texture.mask"}:
            replacement = generate(dict(texture, snapshot=now))
            new_gid = replacement["id"]
            from app import observed as OBS
            if OBS.settings_path(ARTIFACTS, gid).exists():
                import shutil
                shutil.copyfile(OBS.settings_path(ARTIFACTS, gid), OBS.settings_path(ARTIFACTS, new_gid))
            layers = _layers_checked(now.get("layers") or [])
            decals = (_lay_decals(new_gid, layers, model.get("decals", "separate"), int(texture.get("seed",7)),
                                  LN.area_check(texture.get("mark_area")), whole=True,
                                  overrides=_marks_overrides(texture.get("marks"))) if layers else None)
            islands = islands_texture(dict(model,generation=new_gid)) if mem.artifact(f"{gid}_full") else None
            event = UP.commit(ARTIFACTS, new_gid, now, changes, ["geometry"])
            return {"ok": True, "changed": changes, "parts": ["geometry"], "revision": event["revision"],
                    "generation_result": replacement, "urls": replacement["urls"], "decals": decals, "islands": islands}
        surface_fields = {"texture.wear", "texture.grain", "texture.quality", "texture.seed", "texture.match_material",
                          "texture.materials.street", "texture.match_tone", "texture.soft_edges",
                          "texture.sat_tone", "texture.sat_threshold"}
        surface_changed = bool(fields & surface_fields)
        lines_changed = bool(fields & {"texture.align_lines", "marking_engine"}) or any(f.startswith(("texture.marks.", "texture.lane_picks", "texture.mark_area")) for f in fields)
        decal_changed = "marking_engine" in fields or any(f.startswith(("layers", "texture.mark_area", "texture.marks.")) for f in fields) or "model.decals" in fields
        islands_changed = any(f.startswith(("model.island_slots", "model.materials.square", "model.materials.sidewalk")) for f in fields)
        parts, urls = [], {}
        tree = mem.tree("lines") or {}
        dash = ((tree.get("children") or {}).get("yes", {}).get("children") or {}).get("no", {}).get("params", {})
        dp, gp = dash.get("dash_px"), dash.get("gap_px")
        cfg = RM.lines_config(texture.get("marks") or {}, dp/(dp+gp) if dp and gp else None, dash.get("width_ratio"))
        lanes_art = mem.artifact(f"{gid}_lanes")
        area = LN.area_check(texture.get("mark_area"))
        picks = LN.picks_list(texture.get("lane_picks"))
        layers = _layers_checked(now.get("layers") or [])
        _, ends, _ = _junction_marks(gm["meta"].get("lines_path") or rec["path"], float(gm["meta"]["scale"]), picks,
                                    gm["meta"].get("nomark"), cfg, _preset_layers(layers), _bridges_of(None, rec))
        if surface_changed:
            inputs = ARTIFACTS / f"gen_{gid}_inputs.json"
            if not inputs.exists():
                raise HTTPException(409, "Generate texture once to save the source layers for surface updates")
            saved = json.loads(inputs.read_text())
            params = saved["params"]
            params.update(marks=cfg, line_ends=ends, lane_picks=picks, mark_area=area,
                          wear=float(texture.get("wear", 50))/100, grain=float(texture.get("grain", 50))/50,
                          quality=int(texture.get("quality", 1)), seed=int(texture.get("seed", 7)),
                          match_tone=_priming_tone() if texture.get("match_material") else None,
                          soft_edges=bool(texture.get("soft_edges", True)),
                          street_material=_street_material(texture), align_lines=bool(texture.get("align_lines")))
            # Patch placement is unchanged for grain, wear strength and material selection changes.
            if params.get("tiles"):
                # made in tiles (an area from coordinates): the asphalt's tone as now set
                fresh = _texture_tiles(mem.image(gm["meta"].get("base_mask") or gm["meta"]["mask"]), texture)
                if fresh:
                    params["tiles"] = dict(params["tiles"], tone=fresh["tone"], threshold=fresh["threshold"])
            params["_reuse_surface"] = not bool(fields & {"texture.quality", "texture.seed"})
            params["_keep_markings"] = not lines_changed
            nm = gm["meta"].get("nomark")
            params["nomark"] = np.array(Image.open(nm).convert("L")) > 127 if nm and Path(nm).exists() else None
            outs = {k: ARTIFACTS / f"gen_{gid}_{k}.png" for k in ("result", "material", "wear", "markings")}
            gres = G.generate(rec["path"], saved["libraries"], params,
                              dict(outs, streets=ARTIFACTS/f"gen_{gid}_streets.json", lanes=Path(lanes_art["path"])))
            if gres.get("tiles"):
                _write_json(ARTIFACTS / f"gen_{gid}_tiles.json", gres["tiles"])
            base = ARTIFACTS / f"gen_{gid}_result_base.png"
            if base.exists():
                import shutil
                shutil.copyfile(outs["result"], base)
            gmeta = dict(gm["meta"], soft_edges=params["soft_edges"])
            gmeta["dashes"] = dict(gmeta.get("dashes") or {}, marks=cfg, ends=ends)
            mem.add_artifact(f"{gid}_map", gm["kind"], Path(gm["path"]), gmeta)
            mem.add_artifact(f"{gid}_lanes", lanes_art["kind"], Path(lanes_art["path"]),
                             dict(lanes_art["meta"], picks=picks, area=area, ends=ends))
            saved["params"] = {k:v for k,v in params.items() if k not in ("street_material", "nomark", "_reuse_surface", "_keep_markings")}
            _write_json(inputs, saved)
            parts.append("surfaces")
            urls.update({k: f"/api/artifact/{gid}_{k}?v={uuid.uuid4().hex[:6]}" for k in outs})
            decal_changed = bool(layers or mem.artifact(f"{gid}_decals"))
        elif lines_changed:
            result = _lanes_repaint({"generation": gid, "lane_picks": picks, "mark_area": area, "_marks_cfg": cfg, "_align": bool(texture.get("align_lines"))}, ends)
            urls.update(result["urls"])
        if lines_changed:
            parts.append("lanes")
        if decal_changed:
            result = _lay_decals(gid, layers, model.get("decals", "separate"), int(texture.get("seed", 7)), area,
                                 whole=surface_changed, overrides=_marks_overrides(texture.get("marks")))
            urls.update(result.get("urls") or {})
            parts.append("decals")
        else:
            result = None
        if islands_changed or (surface_changed and mem.artifact(f"{gid}_full")):
            islands = islands_texture(dict(model, generation=gid))
            urls.update(islands.get("urls") or {})
        else:
            islands = None
        if islands_changed or any(f.startswith(("model.materials.kerb", "model.materials.sidewalk", "model.materials.square")) for f in fields):
            parts.append("paving")
        if "model.materials.street" in fields or "model.match_tone" in fields or "model.variation" in fields:
            parts.append("surfaces")
        # Other model settings are tracked as well; the existing geometry/placement cache decides their dependency.
        if not parts:
            parts.append("model_settings")
        event = UP.commit(ARTIFACTS, gid, now, changes, parts)
        return {"ok": True, "changed": changes, "parts": event["parts"], "revision": event["revision"],
                "urls": urls, "decals": result, "islands": islands}


@app.post("/api/caches/release")
def caches_release(payload: dict):
    """
    Another mask was loaded (an alpha map, coordinates, another street): the speed-up files
    of the textures of other masks go (app/caches.py); those of this mask's stay.
    """
    from app import caches as CA
    mask = str(payload.get("mask") or "")

    def keep(gid):
        art = mem.artifact(f"{gid}_map")
        meta = (art or {}).get("meta") or {}
        return bool(mask) and mask in (meta.get("mask"), meta.get("base_mask"))
    n, freed = CA.release(ARTIFACTS, keep=keep)
    return {"ok": True, "files": n, "freed": freed, "freed_text": CA.size_text(freed)}


@app.get("/api/texture/tiles/{gid}")
def texture_tiles_picture(gid: str):
    """
    A texture made in tiles (an area from coordinates, app/tiled.py), with its tiles drawn
    on it: framed green where the asphalt's tone came from the satellite, amber where the
    area's usual tone was kept (rated under the threshold), white where the tone is off
    (one tone everywhere), grey where there is no road.
    """
    if not re.fullmatch(r"[0-9a-f]{12}", gid or ""):
        raise HTTPException(404, "unknown generation")
    art, res = mem.artifact(f"{gid}_tiles"), mem.artifact(f"{gid}_result")
    if not art or not res or not Path(art["path"]).exists():
        raise HTTPException(404, "this texture was not made in tiles")
    out = ARTIFACTS / f"gen_{gid}_tiles_picture.png"
    src = [Path(art["path"]), Path(res["path"])]
    if not out.exists() or out.stat().st_mtime < max(f.stat().st_mtime for f in src):
        from PIL import ImageDraw
        tiles = json.loads(src[0].read_text())
        img = Image.open(src[1]).convert("RGB")
        mw = max(r["core"][2] for r in tiles["reports"])
        f = min(1.0, 1600 / max(img.width, img.height))
        img = img.resize((max(1, round(img.width * f)), max(1, round(img.height * f))), Image.Resampling.BOX)
        k = img.width / mw
        veil = Image.new("RGBA", img.size, (0, 0, 0, 0))
        dv = ImageDraw.Draw(veil)
        colours = {"satellite": (60, 200, 90), "rules": (240, 170, 30)}
        for r in tiles["reports"]:
            x0, y0, x1, y1 = [round(v * k) for v in r["core"]]
            # with the tone off (0) a tile with road keeps one tone: white
            c = colours.get(r.get("tone"), (235, 235, 235)) if r.get("road_px") else None
            if c is None:
                dv.rectangle([x0, y0, x1 - 1, y1 - 1], fill=(0, 0, 0, 90), outline=(140, 140, 140, 200))
            else:
                dv.rectangle([x0, y0, x1 - 1, y1 - 1], fill=c + (12,), outline=c + (255,), width=2)
            label = r["id"] + (f"  x{r['gain']:.2f}" if r.get("gain") is not None else "")
            tw = dv.textlength(label)
            dv.rectangle([x0 + 3, y0 + 3, x0 + 9 + tw, y0 + 17], fill=(0, 0, 0, 160))
            dv.text((x0 + 6, y0 + 4), label, fill=(255, 255, 255, 240))
        img = Image.alpha_composite(img.convert("RGBA"), veil).convert("RGB")
        img.save(out)
    return FileResponse(out, media_type="image/png")


@app.get("/api/marks/spec")
def marks_spec():
    """The road marking guide's values: the lines' and every preset's, with their ranges and links."""
    return RM.spec()


@app.post("/api/marks/preview")
def marks_preview(payload: dict):
    """A preset layer's picture as it is set (its usual variant), for its card in the Decals panel."""
    L = RM.layer_check(payload.get("layer") or {})
    if not L:
        raise HTTPException(400, "not a road marking preset")
    colours = payload.get("colours") if payload.get("colours") in ("guide", "white") else "guide"
    o = L["opts"]
    var = {"zebra": "n7", "stop": "double" if o.get("double") else "single", "giveway": "n4",
           "arrows": "SR" if o.get("type", "auto") == "auto" else o["type"], "stopword": "STOP", "cycle": "c",
           "box": "b8x6"}[L["preset"]]
    im = RM.picture(L, var, colours)
    import io
    buf = io.BytesIO()
    im.save(buf, "PNG")
    return Response(buf.getvalue(), media_type="image/png")


@app.get("/api/decals")
def list_decals():
    idx = _decal_index()
    # layers saved before the four kinds of place come back in them (Place randomly: intersections or streets)
    return {"decals": [{**d, "url": f"/api/decals/{d['id']}/image"} for d in idx],
            "layers": _layers_checked(_decal_layers())}


@app.post("/api/decals/import")
async def import_decal(file: UploadFile = File(...)):
    """A decal picture (PNG with a transparent background, or WebP or JPEG): kept as a PNG."""
    name = Path(file.filename or "decal.png").name
    if Path(name).suffix.lower() not in DECAL_EXT:
        raise HTTPException(400, "use a PNG (with a transparent background), WebP or JPEG picture")
    raw = await file.read()
    try:
        im = Image.open(__import__("io").BytesIO(raw)).convert("RGBA")
    except Exception:
        raise HTTPException(400, f"could not read {name}")
    if max(im.size) > 4096:
        im.thumbnail((4096, 4096), Image.LANCZOS)
    DECALS.mkdir(parents=True, exist_ok=True)
    did = uuid.uuid4().hex[:12]
    im.save(DECALS / f"{did}.png", optimize=True)
    entry = {"id": did, "name": Path(name).stem.replace("_", " ")[:60], "width": im.width, "height": im.height,
             "see_through": bool(np.asarray(im)[..., 3].min() < 250)}
    (DECALS / "index.json").write_text(json.dumps(_decal_index() + [entry], indent=1))
    mem.record("decal_import", f"imported decal {name}", {"id": did})
    return {**entry, "url": f"/api/decals/{did}/image"}


@app.get("/api/decals/{did}/image")
def decal_image(did: str):
    if not re.fullmatch(r"[0-9a-f]{12}", did) or not (DECALS / f"{did}.png").exists():
        raise HTTPException(404, "no such decal")
    return FileResponse(DECALS / f"{did}.png", media_type="image/png")


DECAL_MAP_KINDS = ("normal", "height", "roughness", "opacity")


@app.post("/api/decals/{did}/maps")
async def upload_decal_maps(
    did: str,
    normal: UploadFile | None = File(None),
    height: UploadFile | None = File(None),
    roughness: UploadFile | None = File(None),
    opacity: UploadFile | None = File(None),
):
    if not re.fullmatch(r"[0-9a-f]{12}", did) or not (DECALS / f"{did}.png").exists():
        raise HTTPException(404, "no such decal")
    idx = _decal_index()
    entry = next((d for d in idx if d["id"] == did), None)
    if not entry:
        raise HTTPException(404, "no such decal")
    maps = dict(entry.get("maps") or {})
    for kind, up in (("normal", normal), ("height", height), ("roughness", roughness), ("opacity", opacity)):
        if up is None:
            continue
        raw = await up.read()
        try:
            im = Image.open(__import__("io").BytesIO(raw)).convert("RGBA")
        except Exception:
            raise HTTPException(400, f"could not read {kind} map")
        if max(im.size) > 4096:
            im.thumbnail((4096, 4096), Image.LANCZOS)
        im.save(DECALS / f"{did}_{kind}.png", optimize=True)
        maps[kind] = f"/api/decals/{did}/map/{kind}"
    entry["maps"] = maps
    (DECALS / "index.json").write_text(json.dumps(idx, indent=1))
    return {"ok": True, "maps": maps}


@app.get("/api/decals/{did}/map/{kind}")
def decal_map_image(did: str, kind: str):
    if kind not in DECAL_MAP_KINDS or not re.fullmatch(r"[0-9a-f]{12}", did):
        raise HTTPException(404, "no such decal map")
    p = DECALS / f"{did}_{kind}.png"
    if not p.exists():
        raise HTTPException(404, "no such decal map")
    return FileResponse(p, media_type="image/png")


@app.delete("/api/decals/{did}")
def delete_decal(did: str):
    idx = _decal_index()
    if not any(d["id"] == did for d in idx):
        raise HTTPException(404, "no such decal")
    (DECALS / "index.json").write_text(json.dumps([d for d in idx if d["id"] != did], indent=1))
    (DECALS / f"{did}.png").unlink(missing_ok=True)
    for kind in DECAL_MAP_KINDS:
        (DECALS / f"{did}_{kind}.png").unlink(missing_ok=True)
    (DECALS / "layers.json").write_text(json.dumps([l for l in _decal_layers() if l.get("decal") != did]))
    return {"ok": True}


@app.post("/api/decals/layers")
def save_decal_layers(payload: dict):
    DECALS.mkdir(parents=True, exist_ok=True)
    layers = _layers_checked(payload.get("layers"))
    _write_json(DECALS / "layers.json", layers)
    return {"ok": True, "layers": len(layers)}


_prep_cache = {}                   # the last mask's road edge at its texture's size (slow on a big map)


def _prep_cached(path, gray, s):
    key = (str(path), Path(path).stat().st_mtime, int(s))
    if key not in _prep_cache:
        _prep_cache.clear()
        _prep_cache[key] = _prep(gray, s)
    return _prep_cache[key]


@app.post("/api/decals/apply")
def apply_decals(payload: dict):
    """
    Lay a generated texture's decals: where each layer's decals go (from the
    generation's mask), the decals as a picture of their own (the Decals layer),
    and, painted into the road texture or not (mode "painted" or "separate").
    The texture as generated is kept, so laying them again starts from it.

    Laid before on this texture, only what changed is painted again: the decals
    are placed (that is quick), compared with the ones laid last time, and only
    the footprints of those gone, moved or new (all of them when the mode
    changes) are worked out again in the Decals layer and the road texture
    (app/decals.py's repaint). payload "whole": lay everything again. Only
    decals whose middle lies inside the markings area (payload "mark_area",
    else the one kept for the mask) are laid.
    """
    gid = payload.get("generation")
    art = mem.artifact(f"{gid}_map")
    if not art:
        raise HTTPException(400, "unknown generation: run Generate texture first")
    area = LN.area_check(payload["mark_area"] if "mark_area" in payload
                         else _load_area(mem.image(art["meta"].get("base_mask") or art["meta"]["mask"])))
    lay = lambda: _lay_decals(gid, payload.get("layers"), "painted" if payload.get("mode") == "painted" else "separate",
                              int(payload.get("seed", 7)), area, bool(payload.get("whole")),
                              _marks_overrides(payload.get("marks")))
    # Decal repaint mutates the base result, composite texture and placement
    # artifacts together. It is intentionally serialized by the master worker
    # scheduler in specialized mode instead of being split into unsafe writers.
    if (art.get("meta") or {}).get("specialized_workers"):
        return _patches_pool().run_exclusive("decals", lay)
    return lay()


@app.get("/api/decals/brain")
def get_decal_brain():
    """Return the persistent Decal Brain rules and learned per-decal role overrides."""
    from app import decal_brain as DB
    return {"ok": True, "memory": DB.load_memory(WORK)}


@app.post("/api/decals/brain")
def update_decal_brain(payload: dict):
    """Persist updates to the Decal Brain rules or per-decal role overrides."""
    from app import decal_brain as DB
    mem_data = DB.load_memory(WORK)
    if not isinstance(payload, dict):
        raise HTTPException(400, "invalid payload")
    if "enabled" in payload:
        mem_data["enabled"] = bool(payload["enabled"])
    if "kerb_margin_m" in payload:
        try:
            mem_data["kerb_margin_m"] = max(0.05, min(3.0, float(payload["kerb_margin_m"])))
        except (TypeError, ValueError):
            pass
    if isinstance(payload.get("rules"), dict):
        rules = mem_data.setdefault("rules", {})
        for role, patch in payload["rules"].items():
            if isinstance(patch, dict):
                cur = dict(rules.get(role) or {})
                cur.update(patch)
                rules[role] = cur
    roles_patch = payload.get("decal_roles") if isinstance(payload.get("decal_roles"), dict) else payload.get("decal_overrides")
    if isinstance(roles_patch, dict):
        ov = mem_data.setdefault("decal_roles", {})
        for k, v in roles_patch.items():
            if v is None or v == "":
                ov.pop(str(k), None)
            else:
                ov[str(k)] = str(v)
    saved = DB.save_memory(WORK, mem_data)
    return {"ok": True, "memory": saved}


def _marks_overrides(raw):
    """The drive side and colours as the page has them now (the rest of the lines' settings need a new texture)."""
    if not isinstance(raw, dict):
        return None
    c = RM.lines_config(raw)
    return {"drive": c["drive"], "colours": c["colours"]}


def _lay_decals(gid, raw_layers, mode, seed, area, whole=False, overrides=None):
    """
    Lay a generation's decals (apply_decals): only what changed since last time,
    unless whole. Road marking presets among the layers are laid where their
    junctions call for them (app/roadmarks.py); when they stop the lane lines
    somewhere else than the texture has them, those streets' lines are laid
    again first (repaint_lanes).
    """
    t0 = time.time()
    art, result = mem.artifact(f"{gid}_map"), mem.artifact(f"{gid}_result")
    if not art or not result:
        raise HTTPException(400, "unknown generation: run Generate texture first")
    rec = mem.image(art["meta"]["mask"])
    idx = _decal_index()
    layers = _layers_checked(raw_layers)
    base = ARTIFACTS / f"gen_{gid}_result_base.png"
    if not base.exists():
        import shutil
        shutil.copyfile(result["path"], base)                 # the texture as generated, without decals
    mpp, s = float(art["meta"]["scale"]), int(art["meta"].get("output_scale", 1))
    gray = np.array(Image.open(rec["path"]).convert("L"))
    sizes = {d["id"]: (d["width"], d["height"]) for d in idx}
    bridges = None
    base_mask = mem.artifact(f"bridges_{art['meta'].get('base_mask') or rec['id']}")
    if base_mask and Path(base_mask["path"]).exists():
        bridges = _bridge_list(json.loads(Path(base_mask["path"]).read_text()))
    # the pictures' layers on their own (app/decals.py numbers them among themselves), then the presets
    pic = [i for i, L in enumerate(layers) if not L.get("preset")]
    # the streets as traced without the project areas (they go on under them): app/decals.py places along them
    lines_mask = art["meta"].get("lines_path")
    lgray = np.array(Image.open(lines_mask).convert("L")) if lines_mask and Path(lines_mask).exists() else gray
    from app import decal_brain as DB
    decal_names = {d["id"]: d.get("name", "") for d in idx}
    brain_memory = DB.load_memory(WORK)
    placements = DC.place(lgray, mpp, [layers[i] for i in pic], sizes, seed, bridges,
                          decal_names=decal_names, brain_memory=brain_memory)
    for p in placements:
        p["layer"] = pic[p["layer"]]
    presets = _preset_layers(layers)
    observed = _observed_for(gid, art)
    if observed and observed[0]["satellite_only"]:
        # the presets Place decals added for what the satellite saw: the rules lay none of them
        presets = [(i, L) for i, L in presets if L["preset"] not in observed[0]["satellite_only"]]
    dashes = art["meta"].get("dashes") or {}
    lanes_art = mem.artifact(f"{gid}_lanes")
    colours = (overrides or {}).get("colours") or (dashes.get("marks") or {}).get("colours", "white")
    ends, jplan = None, None
    if presets or (dashes.get("marks") or {}).get("highway"):
        # (with highways on, where their lines run on through junctions too, presets or not)
        pl2, ends, jplan = _junction_marks(lines_mask if lgray is not gray else rec["path"], mpp,
                                           (lanes_art["meta"] or {}).get("picks") if lanes_art else [],
                                           art["meta"].get("nomark"), dashes.get("marks"), presets, bridges, overrides)
        placements += pl2
    obs_report = None
    if observed and observed[1] is not None:
        # made from coordinates, and Place decals asked for what the satellite saw (app/observed.py)
        from app import observed as OBS
        cfg = dict(dashes.get("marks") or RM.legacy_config(9.0, 0.6, 0.15, None, 2.0))
        for k in ("drive", "colours"):
            if (overrides or {}).get(k):
                cfg[k] = overrides[k]
        st, an = observed
        placements, ends, obs_report = OBS.merge(placements, ends, layers, an, mpp, gray.shape, cfg, colours,
                                                 st["threshold"], st["fill"], st["satellite_only"])
    lanes_moved = _relay_line_ends(gid, ends)
    if area:
        # the markings area: a decal is laid when its middle lies inside
        keep = LN.in_area(LN.area_scaled(area, 1), [p["x"] for p in placements], [p["y"] for p in placements])
        placements = [p for p, k in zip(placements, np.atleast_1d(keep)) if k]
    pics = DC.load_pictures(idx, DECALS)
    pics.update({k: v for k, v in RM.pictures(placements, layers, colours).items()})
    base_rgb = np.asarray(Image.open(base).convert("RGB"))
    _, coverage = _prep_cached(rec["path"], gray, s) if s else (None, None)
    if coverage.shape != base_rgb.shape[:2]:
        coverage = None
    layer_png = ARTIFACTS / f"gen_{gid}_decals.png"
    before = mem.artifact(f"{gid}_decals")
    old = None
    if before and Path(before["path"]).exists() and layer_png.exists() and not whole:
        old = json.loads(Path(before["path"]).read_text()).get("placements")
    if old is not None:
        # laid before: only where something changed
        old_mode = (before["meta"] or {}).get("mode", "separate")
        changes = DC.changed(old, placements) if old_mode == mode else old + placements
        Hh, Ww = base_rgb.shape[:2]
        area = sum(max(0, min(Ww, x1) - max(0, x0)) * max(0, min(Hh, y1) - max(0, y0))
                   for x0, y0, x1, y1 in (DC.footprint(p, mpp / s, s) for p in changes))
        layer = np.array(Image.open(layer_png).convert("RGBA"))
        out = np.array(Image.open(result["path"]).convert("RGB"))
        if layer.shape[:2] != base_rgb.shape[:2] or out.shape != base_rgb.shape or area > Hh * Ww / 3:
            old = None              # sizes do not agree, or most of the texture changes: lay everything (the same result)
    if old is not None:
        pixels = DC.repaint(changes, placements, pics, mpp / s, s, coverage, base_rgb, layer, out, mode == "painted")
        if changes:
            Image.fromarray(layer, "RGBA").save(layer_png, compress_level=1)
        now = {DC._key(p) for p in placements}
        partial = {"changed": len(changes), "gone": sum(1 for p in changes if DC._key(p) not in now),
                   "pixels": int(pixels), "share": round(pixels / max(1, out.shape[0] * out.shape[1]), 5)}
    else:
        rgba = DC.paint(base_rgb.shape[:2], placements, pics, mpp / s, s, coverage)
        Image.fromarray(DC.layer_picture(rgba), "RGBA").save(layer_png, compress_level=4)
        out = DC.composite(base_rgb, rgba) if mode == "painted" and placements else base_rgb
        partial = None
    if partial is None or partial["changed"]:
        # the roads + islands picture (Generate islands texture) takes the same change as the road texture
        full = mem.artifact(f"{gid}_full")
        if full and Path(full["path"]).exists():
            was = np.asarray(Image.open(result["path"]).convert("RGB")).astype(np.int16)
            fp = np.asarray(Image.open(full["path"]).convert("RGB")).astype(np.int16)
            if fp.shape == was.shape == out.shape:
                d = out.astype(np.int16) - was
                if d.any():
                    Image.fromarray(np.clip(fp + d, 0, 255).astype(np.uint8)).save(full["path"], compress_level=1)
        tmp = Path(result["path"]).with_name(f"gen_{gid}_result.{uuid.uuid4().hex[:6]}.part.png")
        Image.fromarray(out).save(tmp, compress_level=1 if partial else 6)
        os.replace(tmp, result["path"])
    DC.save(placements, ARTIFACTS / f"gen_{gid}_decals.json")
    mem.add_artifact(f"{gid}_decalimg", "generated_decals", layer_png, {"generation": gid})
    dmeta = {"generation": gid, "count": len(placements), "mode": mode, "seed": seed, "area": area,
             "layers": layers, "colours": colours}
    if obs_report is not None:
        dmeta["observed"] = observed[0]
    mem.add_artifact(f"{gid}_decals", "decal_places", ARTIFACTS / f"gen_{gid}_decals.json", dmeta)
    names = {d["id"]: d["name"] for d in idx}
    names.update(RM.names())
    v = uuid.uuid4().hex[:6]
    out = {"ok": True, "count": len(placements), "mode": mode, "layers": DC.summary(placements, layers, names),
           "partial": partial, "seconds": round(time.time() - t0, 2), "junction_marks": jplan,
           "lanes_moved": lanes_moved,
           "urls": {"decals": f"/api/artifact/{gid}_decalimg?v={v}", "result": f"/api/artifact/{gid}_result?v={v}",
                    "full": f"/api/artifact/{gid}_full?v={v}"}}
    if obs_report is not None:
        out["observed"] = obs_report
    return out


def _mask_coords(art):
    """The area a generation's mask was made from by its coordinates (its alpha's record), or None."""
    for mid in (art["meta"].get("base_mask"), art["meta"].get("mask")):
        rec = mem.image(mid) if mid else None
        c = ((rec or {}).get("meta") or {}).get("coords")
        if c and c.get("key"):
            return c
    return None


def _observed_for(gid, art):
    """
    A generation made from coordinates, once Place decals (the satellite card) was
    pressed: (its settings, what the satellite saw, or None when "Rules only" was
    pressed or the analysis is gone), else None: the rules alone, as always.
    """
    from app import observed as OBS
    st = OBS.load_settings(ARTIFACTS, gid)
    if not st:
        return None
    key = st.get("key") or (_mask_coords(art) or {}).get("key")
    an = OBS.load_analysis(COORDS / key) if st["on"] and key and re.fullmatch(r"[0-9a-f]{12}", key) else None
    return st, an


def _decals_for(gid, payload):
    """A generation's decals for the 3D model: their places and pictures, and how they lie ("separate" or "painted")."""
    art = mem.artifact(f"{gid}_decals")
    if not art or not Path(art["path"]).exists():
        return None
    placements = json.loads(Path(art["path"]).read_text()).get("placements") or []
    if not placements:
        return None
    meta = art["meta"] or {}
    layers = meta.get("layers") or []
    images = DC.load_pictures(_decal_index(), DECALS)
    names = {d["id"]: d["name"] for d in _decal_index()}
    if any(p.get("rm") for p in placements) and layers:
        images.update(RM.pictures(placements, layers, meta.get("colours", "white")))
        names.update(RM.variant_names(placements, layers))
    return {"placements": placements, "images": images, "names": names,
            "mode": "painted" if payload.get("decals") == "painted" else "separate"}


@app.post("/api/export3d")
@tracked("Building the 3D model", EXPORT_PLAN)
def export3d(payload: dict):
    """Build a GLB road model from a generated result, in real metres (once per model)."""
    key = _build_key(payload)
    if key is None:
        return _export3d(payload)
    final = ARTIFACTS / f"gen_{payload.get('generation')}.glb"
    with _builds_lock:
        now = time.time()
        for k in [k for k, b in _builds.items() if b["done"].is_set() and now - b["at"] > BUILD_KEEP_S]:
            _builds.pop(k)
        b = _builds.get(key)
        if b is not None and b["done"].is_set() and not (
                b["result"] and final.exists() and final.stat().st_mtime == b["mtime"]):
            b = None                                         # the file has been rebuilt since, other settings
        mine = b is None
        if mine:
            b = _builds[key] = {"done": threading.Event(), "result": None, "error": None,
                                "job": payload.get("progress"), "mtime": None, "at": now}
    if not mine:
        if not b["done"].is_set():
            prog.follow(b["job"], "already being built: shared")
            b["done"].wait()
        if b["error"] is not None:
            raise b["error"]
        return dict(b["result"])
    try:
        res = _export3d(payload)
        b["result"], b["mtime"] = res, final.stat().st_mtime
        return dict(res)
    except BaseException as e:
        b["error"] = e
        with _builds_lock:
            if _builds.get(key) is b:
                _builds.pop(key)
        raise
    finally:
        b["at"] = time.time()
        b["done"].set()


# The last 3D models, by everything they were built from but the parts a change can
# build again on its own (app/model3d.py: the paving with the island material slots,
# the objects, the decals, the streets' lanes): a model whose only changes are in
# those parts builds just them again and the view swaps just them, not the whole model
PART_FIELDS = {"surfaces": ("materials", "match_tone", "variation", "texture_revision"), "paving": ("island_slots",), "objects": ("scatter", "object_versions"), "decals": ("decals", "decal_version"),
               "lanes": ("lane_picks", "mark_area")}
_models = {}                       # base key -> {"rebuild", "parts", "info", "tileset", "lock", "at"}
_models_lock = threading.Lock()
MODELS_KEEP = 2


def _model_keys(gid, payload, streets_sig, picks, area=None, ends=None):
    """A model's base key (all it is built from but its parts) and each part's key."""
    import hashlib
    skip = {"progress", "view"} | {f for fs in PART_FIELDS.values() for f in fs}
    tiles = mem.latest_artifact("tileset")
    base = json.dumps([gid, {k: v for k, v in payload.items() if k not in skip}, streets_sig,
                       tiles["id"] if tiles else None], sort_keys=True, default=str)
    from app import updates as UP
    history = UP.since(ARTIFACTS, gid)
    revision_of = lambda part: max((e["revision"] for e in history if part in e["parts"]), default=0)
    gm = mem.artifact(f"{gid}_map")
    marks_now = (gm["meta"].get("dashes") or {}).get("marks") if gm else None
    dc = ARTIFACTS / f"gen_{gid}_decals.json"
    parts = {"surfaces": json.dumps([payload.get("materials", {}).get("street"), payload.get("match_tone"),
                         payload.get("variation"), revision_of("surfaces")], sort_keys=True),
             "paving": json.dumps([payload.get("island_slots"), {k:v for k,v in payload.get("materials", {}).items() if k != "street"},
                                   payload.get("match_tone"), revision_of("paving")], sort_keys=True, default=str),
             "objects": json.dumps([M3.OBJECT_INFO_VERSION,payload.get("scatter"),_object_dependencies(payload.get('scatter'))], sort_keys=True, default=str),
             "decals": json.dumps([payload.get("decals"), hashlib.sha1(dc.read_bytes()).hexdigest() if dc.exists() else None]),
             "lanes": json.dumps([picks, area, ends, marks_now, revision_of("lanes"),
                                 revision_of("surfaces") if payload.get("markings") == "painted" else 0], sort_keys=True)}
    return base, parts


def _sig(text):
    import hashlib
    return hashlib.sha1(text.encode()).hexdigest()[:12]


def _rebuild_parts(gid, key, part_keys, payload, picks, out, part_out, area=None, ends=None):
    """
    The model with only its changed parts built again, from a model built before
    with everything else the same, or None if there is none (or it cannot).
    payload "view": what the asking view holds ({"base", "parts": {part: its
    signature}}): the parts it needs are those that differ from it, which may be
    more than changed now (another view, the Top view, took some changes first).
    """
    with _models_lock:
        e = _models.get(key)
    if e is None:
        return None
    changed = [n for n, k in part_keys.items() if e["parts"].get(n) != k]
    inputs = {}
    gm = mem.artifact(f"{gid}_map")
    marks_now = (gm["meta"].get("dashes") or {}).get("marks")
    current_tiles = _tileset_with_paths()
    used_materials = _apply_materials(current_tiles, payload.get("materials") or {}, bool(payload.get("match_tone", True)))
    for n in changed:
        inputs[n] = ({"tileset": current_tiles, "variation": float(payload.get("variation", 100))/100} if n == "surfaces" else
                     {"picks": picks, "area": area, "ends": ends, "marks": marks_now} if n == "lanes" else {"tileset": current_tiles, "islands": _islands_for(gid, current_tiles, payload)} if n == "paving"
                     else _scatter_for_export(payload.get("scatter")) if n == "objects" else _decals_for(gid, payload))
    view = payload.get("view") if isinstance(payload.get("view"), dict) else {}
    send = None
    if view.get("base") == _sig(key) and isinstance(view.get("parts"), dict):
        send = [n for n in part_keys if view["parts"].get(n) != _sig(part_keys[n])]
    prog.stage("parts", "building again only what changed: " + (", ".join(changed) or "nothing"))
    with e["lock"]:
        try:
            r = e["rebuild"](inputs, out, part_out, send)
        except Exception as err:                         # its state is no longer sure: build it all
            print("the changed parts could not be built on their own, building the whole model:", repr(err))
            r = None
        if r is None:                                    # (or a street gained or lost all its lines: build it all)
            with _models_lock:
                _models.pop(key, None)
            return None
        e["parts"].update({n: part_keys[n] for n in changed})
        e["at"] = time.time()
    now, names = r
    now["materials_used"] = used_materials
    return dict(e["info"], **{k: v for k, v in now.items() if not k.startswith("_") and k != "layouts"}, partial=names)


def _keep_model(key, part_keys, rebuild, info, tileset):
    gid = json.loads(key)[0]
    with _models_lock:
        # a model holds its whole build in memory: only the newest few, of this texture only
        for k in [k for k in _models if json.loads(k)[0] != gid]:
            _models.pop(k)
        _models[key] = {"rebuild": rebuild, "parts": dict(part_keys), "info": dict(info), "tileset": tileset,
                        "lock": threading.Lock(), "at": time.time()}
        for k in sorted(_models, key=lambda k: _models[k]["at"])[:-MODELS_KEEP]:
            _models.pop(k)


def _export_inputs(payload):
    """
    What a generation's 3D model is built from: (gid, its map artifact, its
    result, its mask, the lines' settings with the Lanes tool's choices and
    the markings area, the inner streets laid exactly or None, a note when
    they changed since, and the inner streets now).
    """
    gid = payload.get("generation")
    art = mem.artifact(f"{gid}_map")
    result = mem.artifact(f"{gid}_result")
    if not art or not result:
        raise HTTPException(400, "unknown generation: run Generate first")
    rec = mem.image(art["meta"]["mask"])
    if not rec:
        raise HTTPException(400, "the mask for this generation is missing")
    dash_cfg = dict(art["meta"].get("dashes") or {})
    base_rec = mem.image(art["meta"].get("base_mask") or art["meta"]["mask"])
    dash_cfg["lane_picks"] = LN.picks_list(payload["lane_picks"] if "lane_picks" in payload else _load_lanes(base_rec))
    dash_cfg["mark_area"] = LN.area_check(payload["mark_area"] if "mark_area" in payload else _load_area(base_rec))
    if art["meta"].get("nomark") and Path(art["meta"]["nomark"]).exists():
        dash_cfg["nomark"] = np.array(Image.open(art["meta"]["nomark"]).convert("L")) > 127
    stale, inner, streets_now = None, None, {"sig": None}
    base = mem.image(art["meta"].get("base_mask") or art["meta"]["mask"])
    if base:
        streets_now = _inner_streets(base, float(art["meta"]["scale"]))
        if streets_now["sig"] != art["meta"].get("streets_sig"):
            stale = ("the inner streets or project areas have changed since this was generated: press Generate "
                     "texture again to build them in")
        elif (streets_now["shapes"] or streets_now["kerb_path"]) and base["id"] != rec["id"]:
            # the inner streets as they were drawn, laid exactly; the other roads from the mask without
            # them; a project area's islands made road (the kerb line goes round them)
            inner = {"base_mask_path": streets_now["base_path"], "shapes": streets_now["shapes"],
                     **({"kerb_mask_path": streets_now["kerb_path"]} if streets_now["kerb_path"] else {})}
    return gid, art, result, rec, dash_cfg, inner, stale, streets_now


def _tiled_kwargs(payload, gid, art, result, rec, dash_cfg, inner, tileset):
    """
    export_road_tiled_glb's arguments for a generation and the 3D model
    settings (payload), the tileset's materials already chosen; and the
    island slots (None when the texture has no numbered islands).
    """
    islands = _islands_for(gid, tileset, payload)
    decals = _decals_for(gid, payload)
    base_tex = ARTIFACTS / f"gen_{gid}_result_base.png"     # without painted decals (the variation layer)
    markings = mem.artifact(f"{gid}_markings")
    return dict(
        mask_path=rec["path"], result_path=str(base_tex) if base_tex.exists() else result["path"],
        markings_path=markings["path"] if markings else None, tileset=tileset,
        metres_per_pixel=float(art["meta"]["scale"]), output_scale=int(art["meta"].get("output_scale", 1)),
        straightness=float(payload.get("straightness", 70)) / 100.0,
        spacing_m=float(payload.get("spacing_m", 2.0)),
        variation=float(payload.get("variation", 100)) / 100.0,
        seed=int(payload.get("seed", 7)),
        dash_cfg=dash_cfg,
        sidewalk=({"share": float(payload.get("sw_share", 30)) / 100.0,
                   "min_m": float(payload.get("sw_min_m", 1.5)),
                   "max_m": float(payload.get("sw_max_m", 2.5)),
                   "height_m": float(payload.get("sw_height_cm", 10)) / 100.0,
                   "max_road_m": float(payload.get("sw_max_road_m", 20)),
                   "skip_interchanges": bool(payload.get("sw_skip_interchanges", False))}
                  if payload.get("sidewalks", True) else None),
        bridges=_bridge_list(payload.get("bridges")),
        markings="painted" if payload.get("markings") == "painted" else "strips",
        optimise=payload.get("mesh_detail") == "optimised",
        blocks=({"height_m": float(payload.get("sw_height_cm", 10)) / 100.0,
                 **({"selected_island_ids": [int(i) for i in payload["selected_island_ids"]]}
                    if payload.get("selected_island_ids") is not None else {})}
                if payload.get("blocks", True) else None),
        scatter=_scatter_for_export(payload.get("scatter")),
        bridge_cfg={"height_m": float(payload.get("bridge_height_m", 5.0)),
                    "ramp_m": float(payload.get("bridge_ramp_m", 120.0)),
                    "deck_m": float(payload.get("bridge_deck_m", 1.0))},
        inner=inner, surface=_surface_choice(payload.get("surface_detail", "scan")), islands=islands,
        decals=decals, water_mask_path=_water_mask_path_for_rec(rec),
        include_roads=bool(payload.get("roads", True))), islands


def _export3d(payload):
    prog.stage("preparing", "preparing")
    gid, art, result, rec, dash_cfg, inner, stale, streets_now = _export_inputs(payload)
    # written under its own name, then put in place whole: a page loading the model
    # never reads a file half written
    final = ARTIFACTS / f"gen_{gid}.glb"
    out = final.with_name(f"gen_{gid}.{uuid.uuid4().hex[:8]}.part.glb")
    # the changed parts alone, when only parts changed (for a view that has the rest)
    lanes_final = ARTIFACTS / f"gen_{gid}.parts.glb"
    lanes_out = lanes_final.with_name(f"gen_{gid}.parts.{uuid.uuid4().hex[:8]}.part.glb")
    mode = payload.get("mesh", "tiled")
    rkey, part_keys = (_model_keys(gid, payload, [streets_now["sig"], stale is None], dash_cfg["lane_picks"],
                                   dash_cfg["mark_area"], dash_cfg.get("ends")) if mode == "tiled" else (None, None))
    try:
        info = (_rebuild_parts(gid, rkey, part_keys, payload, dash_cfg["lane_picks"], out, lanes_out, dash_cfg["mark_area"],
                               dash_cfg.get("ends"))
                if rkey else None)
        if info is not None:
            pass                                          # only some parts changed: built again on their own
        elif mode == "tiled":
            tileset = _tileset_with_paths()
            if tileset is None:
                raise ValueError("no material tiles yet: build them in the Memory tab, or train, which builds them")
            prog.stage("materials", "street materials")
            used_materials = _apply_materials(tileset, payload.get("materials") or {},
                                              bool(payload.get("match_tone", True)))
            kw, islands = _tiled_kwargs(payload, gid, art, result, rec, dash_cfg, inner, tileset)
            info = M3.export_road_tiled_glb(**kw, out_path=out)
            prog.stage("check", "checking the tile repeat")
            check = M3.repeat_check(out, info["_mesh"], info["_world"], info["tile_m"])
            rebuild = info["_rebuild"]
            info = {k: v for k, v in info.items() if not k.startswith("_") and k != "layouts"}
            info["materials_used"] = used_materials
            if islands is None and any(s.get("picks") for s in ISL.slot_list(payload.get("island_slots"))):
                info["islands_warning"] = ("this texture was generated before the islands were numbered: "
                                           "press Generate texture again to use the island materials")
            info["repeat_check"] = {k: float(v) for k, v in check.items()} if check else None
            if rkey:
                _keep_model(rkey, part_keys, rebuild, info, tileset)
        elif mode == "vector":
            from app import vector_roads as VR
            scale = float(art["meta"]["scale"])
            with Image.open(rec["path"]) as mim:
                mw, mh = mim.size
            cinfo = (rec.get("coords") or {}) if isinstance(rec, dict) else {}
            ckey = cinfo.get("key")
            geojson = (COORDS / ckey / "roads.geojson") if ckey else None
            ground_img = None
            if ckey and (COORDS / ckey / "street_preview.png").is_file():
                with Image.open(COORDS / ckey / "street_preview.png") as gi:
                    ground_img = gi.convert("RGB")
            info = VR.build_vector_glb(
                out,
                mw * scale,
                mh * scale,
                extent=cinfo.get("extent"),
                roads_geojson=geojson,
                mask_path=rec["path"],
                ground_image=ground_img,
            )
            info["lamps"] = []
        elif mode == "curve":
            from app import smooth_roads as SR
            scale = float(art["meta"]["scale"])
            tile_m = float(payload.get("tile_m", 6.0))
            opts = SR.SmoothOptions(
                alpha_weak_thresh=float(payload.get("alpha_weak_thresh", 0.07)),
                thin_road_rescue=bool(payload.get("thin_road_rescue", True)),
                curve_smooth=float(payload.get("curve_smooth", 85)),
                width_mode=str(payload.get("width_mode", "per_street_avg")),
                curve_step_m=float(payload.get("curve_step_m", 1.5)),
                curve_min_len_m=float(payload.get("curve_min_len_m", 12.0)),
                line_snap_tol_m=float(payload.get("line_snap_tol_m", 1.2)),
                corner_angle_deg=float(payload.get("corner_angle_deg", 22.0)),
                gap_bridge_m=float(payload.get("gap_bridge_m", 28.0)),
                min_width_m=float(payload.get("min_width_m", 1.5)),
                flare_clamp=bool(payload.get("flare_clamp", True)),
                marking_lock_centerline=bool(payload.get("marking_lock_centerline", True)),
                roundabout_fit=bool(payload.get("roundabout_fit", True)),
                straightness=float(payload.get("straightness", 100)),
                tile_m=tile_m,
            )
            info = SR.export_smooth_glb(rec["path"], m_per_px=scale, out_path=out, opts=opts, tile_m=tile_m)
        elif mode == "traced":
            info = M3.export_road_glb(rec["path"], result["path"], float(art["meta"]["scale"]),
                                      int(art["meta"].get("output_scale", 1)), out)
            info["mesh"] = "traced"
        else:
            info = M3.export_road_quads_glb(
                rec["path"], result["path"], float(art["meta"]["scale"]),
                int(art["meta"].get("output_scale", 1)), out,
                straightness=float(payload.get("straightness", 70)) / 100.0,
                spacing_m=float(payload.get("spacing_m", 2.0)),
                optimise=payload.get("mesh_detail") == "optimised", inner=inner,
                water_mask_path=_water_mask_path_for_rec(rec))
    except ValueError as e:
        out.unlink(missing_ok=True)
        lanes_out.unlink(missing_ok=True)
        raise HTTPException(400, str(e))
    except BaseException:
        out.unlink(missing_ok=True)
        lanes_out.unlink(missing_ok=True)
        raise
    os.replace(out, final)
    out = final
    aid = f"{gid}_glb"
    partial = None
    if info.get("partial") is not None:
        url = None
        if lanes_out.exists():
            os.replace(lanes_out, lanes_final)
            mem.add_artifact(f"{gid}_glbparts", "model_glb_parts", lanes_final, {"generation": gid})
            url = f"/api/artifact/{gid}_glbparts?v={uuid.uuid4().hex[:6]}"
        # replace: the parts whose objects the view takes out (url: the new ones, None when they come to nothing)
        partial = {"url": url, "replace": info.pop("partial"), "bytes": info.get("part_bytes")}
    mem.add_artifact(aid, "model_glb", out, {"generation": gid, **info})
    count = (f"{info['quads']:,} quads" if info.get("mesh") == "quads"
             else f"{info.get('triangles', 0):,} triangles")
    mem.record("export3d", f"exported road model: {count}, {info['size_m'][0]} x {info['size_m'][1]} m",
               {"generation": gid, **info})
    stem = Path(rec["name"]).stem
    # what the model was built from but its parts: a view holding a model of the same base can
    # take the changed parts alone (partial)
    base_sig = _sig(rkey) if rkey else None
    return {"ok": True, "url": f"/api/download/{aid}?name={stem}_roads.glb", **info, "streets_warning": stale,
            "partial": partial, "model_base": base_sig,
            "model_parts": {n: _sig(k) for n, k in part_keys.items()} if part_keys else None}


# --------------------------------------------------------------- big maps in patches
# A big map's 3D model is built in patches of 1 km (app/patches.py) by worker
# processes, nearest the camera first. Each patch is kept under a key made of
# what it was built from (the settings every patch shares and the parts that
# reach into its own window), so pressing Update view after a change builds
# again only the patches the change reaches; the view swaps just those.
PATCH_DIR = ARTIFACTS / "patches"
_patch_lock = threading.RLock()
_patch_pool = None
_patch_plans = OrderedDict()          # plan id -> plan
_patch_inflight = {}                  # output file -> [plan ids waiting on it]
_patch_streets = {}                   # store -> PT.Streets
PATCH_PLANS_KEEP = 3
PATCH_STORES_KEEP = 3                 # the patches of the last few textures; older ones are deleted


def _patches_pool():
    global _patch_pool
    with _patch_lock:
        if _patch_pool is None:
            _patch_pool = PT.shared_pool()
        return _patch_pool


def _patch_url(store_key, name):
    return f"/api/patches/file/{store_key}/{name}"


def _patch_done(plan_id, pid, out, res):
    """A worker finished a patch: kept with its report (lamps, time), or noted as failed."""
    info_path = Path(out).with_suffix(".json")
    with _patch_lock:
        waiting = _patch_inflight.pop(str(out), [])
        if res.get("ok"):
            info = dict(res.get("info") or {}, seconds=res.get("seconds"), peak_gb=res.get("peak_gb"))
            _write_json(info_path, info)
        for pl_id in set(waiting + [plan_id]):
            pl = _patch_plans.get(pl_id)
            if pl is None:
                continue
            for p in pl["patches"]:
                if p["file"] == str(out):
                    if res.get("ok"):
                        p["state"], p["seconds"] = "ready", res.get("seconds")
                    else:
                        p["state"], p["error"] = "failed", res.get("error")
            if all(p["state"] in ("ready", "failed") for p in pl["patches"]):
                pl["finished"] = pl.get("finished") or time.time()


def _patch_order(pl):
    """The order patches are built in: nearest the camera first."""
    cx, cz = pl.get("camera") or (0.0, 0.0)

    def key(job):
        p = job.get("patch_m")
        if not p or job.get("plan") != pl["id"]:
            return (0 if job.get("kind") == "prepare" else 2, 0.0)
        mx, mz = (p[0] + p[2]) / 2, (p[1] + p[3]) / 2
        return (1, math.hypot(mx - cx, mz - cz))
    return key


def _patch_submit(pl):
    """
    Queue the plan's patches that are not built yet (or wait for another plan's
    build of the same file). An older plan's waiting patches of this texture
    that this one no longer needs (settings changed since) are taken off the
    queue: that plan is behind this one.
    """
    pool = _patches_pool()
    need = {p["file"] for p in pl["patches"]}
    older = {k for k, v in _patch_plans.items() if v["gid"] == pl["gid"] and k != pl["id"]}
    gone = pool.drop(lambda j: j.get("plan") in older and j.get("kind") != "prepare" and j["task"].get("out") not in need)
    with _patch_lock:
        for j in gone:
            _patch_inflight.pop(j["task"].get("out"), None)
            old = _patch_plans.get(j["plan"])
            for p in (old["patches"] if old else []):
                if p["file"] == j["task"].get("out"):
                    p["state"], p["error"] = "dropped", "settings changed since: a newer build replaces it"
            if old and all(p["state"] in ("ready", "failed", "dropped") for p in old["patches"]):
                old["finished"] = old.get("finished") or time.time()
        for p in pl["patches"]:
            if p["state"] != "queued":
                continue
            if p["file"] in _patch_inflight:
                _patch_inflight[p["file"]].append(pl["id"])       # another plan builds the same one
                p["state"] = "building"
                continue
            _patch_inflight[p["file"]] = []
            p["state"] = "building"
            task = {"store": str(pl["store"]), "args": str(pl["args"]), "patch": {"keep": p["keep"]},
                    "out": p["file"], "stage": "geometry"}
            pool.submit({"plan": pl["id"], "pid": p["id"], "patch_m": p["m"],
                         "specialized_workers": bool(pl.get("specialized_workers")), "task": task,
                         "fn": functools.partial(_patch_done, pl["id"], p["id"], p["file"])})
    pool.reorder(_patch_order(pl))


def _patch_prepare_done(pl_id, res):
    with _patch_lock:
        pl = _patch_plans.get(pl_id)
        if pl is None:
            return
        if not res.get("ok"):
            pl["error"] = "the map could not be prepared: " + str(res.get("error"))
            return
        pl["prepared"] = True
    _patch_keys(pl)
    _patch_submit(pl)


def _patch_keys(pl):
    """Each patch's key and file, from the parts that reach into it (the streets known once the map is prepared)."""
    key = str(pl["store"])
    if key not in _patch_streets:
        _patch_streets.clear()
        _patch_streets[key] = PT.Streets(pl["store"])
    kw = pl["kw"]
    sigs = PT.part_sigs(pl["grid"], pl["W"], pl["H"], kw["metres_per_pixel"], pl["base_sig"],
                        lane_picks=kw["dash_cfg"].get("lane_picks"), ends=kw["dash_cfg"].get("ends"),
                        mark_area=kw["dash_cfg"].get("mark_area"), decals=kw.get("decals"), scatter=kw.get("scatter"),
                        islands=kw.get("islands"), streets=_patch_streets[key],
                        centre_groups=(kw["dash_cfg"].get("marks") or {}).get("centre_groups"))
    folder = pl["folder"]
    with _patch_lock:
        for p in pl["patches"]:
            p["sig"] = sigs[p["id"]]
            p["file"] = str(folder / f"p_{p['id']}_{p['sig']}.glb")
            p["url"] = _patch_url(pl["store_key"], Path(p["file"]).name)
            if p["state"] in ("waiting", "queued"):
                p["state"] = "ready" if (Path(p["file"]).exists() and Path(p["file"]).with_suffix(".json").exists()) \
                    else "queued"
    try:
        _patch_cleanup(pl)
    except OSError as e:
        print("old patches could not be cleared:", repr(e))


def _patch_cleanup(pl):
    """
    Delete what no plan needs any more: in this texture's folder the patches
    built from older settings (not in a plan kept, not being built, over 10
    minutes old), and the folders of all but the newest few textures.
    """
    import shutil
    with _patch_lock:
        keep = {p["file"] for v in _patch_plans.values() for p in v["patches"] if p.get("file")} | set(_patch_inflight)
        stores = {str(v["folder"]) for v in _patch_plans.values()}
    now = time.time()
    for f in pl["folder"].glob("p_*"):
        base = str(f.with_suffix(".glb"))
        if base not in keep and now - f.stat().st_mtime > 600:
            f.unlink(missing_ok=True)
    folders = sorted((d for d in PATCH_DIR.iterdir() if d.is_dir() and not d.name.endswith(".tmp")),
                     key=lambda d: d.stat().st_mtime, reverse=True)
    for d in folders[PATCH_STORES_KEEP:]:
        if str(d) not in stores:
            shutil.rmtree(d, ignore_errors=True)


@app.post("/api/patches/start")
def patches_start(payload: dict):
    """
    A big map's 3D model in patches: the patches (their squares in the
    model's metres), which are built already, and the plan to follow. The
    rest are built in the background, nearest payload["camera"] ([x, z],
    metres) first; GET /api/patches/state/{plan} says how far it is.
    """
    import hashlib
    import pickle
    gid, art, result, rec, dash_cfg, inner, stale, streets_now = _export_inputs(payload)
    tileset = _tileset_with_paths()
    if tileset is None:
        raise HTTPException(400, "no material tiles yet: build them in the Memory tab, or train, which builds them")
    used = _apply_materials(tileset, payload.get("materials") or {}, bool(payload.get("match_tone", True)))
    kw, islands = _tiled_kwargs(payload, gid, art, result, rec, dash_cfg, inner, tileset)
    mpp, scale = kw["metres_per_pixel"], kw["output_scale"]
    W, H = Image.open(rec["path"]).size

    def stamp(path):
        return [str(path), Path(path).stat().st_mtime if path and Path(path).exists() else None]
    from app import updates as UP
    surface_revision = max((e["revision"] for e in UP.since(ARTIFACTS,gid) if "surfaces" in e["parts"]), default=0)
    kerb = inner.get("kerb_mask_path") if inner else None
    store_key = hashlib.sha1(json.dumps([gid, stamp(rec["path"]), stamp(inner["base_mask_path"]) if inner else None,
                                         scale, mpp, surface_revision,
                                         kw["variation"]] + ([stamp(kerb)] if kerb else []),
                                        default=str).encode()).hexdigest()[:16]
    folder = PATCH_DIR / store_key
    folder.mkdir(parents=True, exist_ok=True)
    store = folder / "store"
    args_path, args_hash = PT.save_args(folder, kw)
    # what every patch shares: the settings but the parts that reach only some patches
    shared_kw = dict(kw, decals=None, scatter=None, islands=None,
                     dash_cfg={k: v for k, v in kw["dash_cfg"].items() if k not in ("lane_picks", "ends", "mark_area")})
    if shared_kw["dash_cfg"].get("marks"):
        shared_kw["dash_cfg"]["marks"] = {k:v for k,v in shared_kw["dash_cfg"]["marks"].items() if k != "centre_groups"}
    base_sig = hashlib.sha1(pickle.dumps(shared_kw, protocol=pickle.HIGHEST_PROTOCOL)).hexdigest()[:16]
    with Image.open(rec["path"]) as road_image:
        road = np.asarray(road_image.convert("L")) > 127
    grid = [g for g in PT.grid(W, H, mpp, road=road) if g["road"] > 0]
    del road
    cam = payload.get("camera")
    plan_id = uuid.uuid4().hex[:12]
    pl = {"id": plan_id, "gid": gid, "store": store, "store_key": store_key, "folder": folder, "args": args_path,
          "kw": kw, "base_sig": base_sig, "grid": grid, "W": W, "H": H, "started": time.time(),
          "specialized_workers": bool(payload.get("specialized_workers", (art.get("meta") or {}).get("specialized_workers", False))),
          "camera": (float(cam[0]), float(cam[1])) if isinstance(cam, (list, tuple)) and len(cam) == 2 else (0.0, 0.0),
          "prepared": (store / "done").exists(), "error": None, "finished": None,
          "patches": [{"id": g["id"], "keep": list(g["keep"]), "m": list(g["m"]), "road": g["road"],
                       "state": "waiting", "file": None, "url": None} for g in grid]}
    with _patch_lock:
        _patch_plans[plan_id] = pl
        while len(_patch_plans) > PATCH_PLANS_KEEP:
            _patch_plans.popitem(last=False)
    if pl["prepared"]:
        _patch_keys(pl)
        _patch_submit(pl)
    else:
        pool = _patches_pool()
        with _patch_lock:
            busy = any(j.get("kind") == "prepare" and j["task"]["store"] == str(store)
                       for j in pool.waiting() + list(pool.busy.values()))
        if busy:
            # the map is being prepared for another plan: this one follows it
            pl["follow_prepare"] = True
        else:
            task = {"kind": "prepare", "store": str(store), "mask": rec["path"],
                    "base": inner["base_mask_path"] if inner else None, "kerb": kerb, "output_scale": scale, "mpp": mpp,
                    "result": kw["result_path"], "markings": kw["markings_path"], "variation": kw["variation"]}
            pool.submit({"plan": plan_id, "kind": "prepare", "specialized_workers": pl["specialized_workers"],
                         "task": task, "fn": functools.partial(_patch_prepare_done, plan_id)})
            pool.reorder(_patch_order(pl))
    return dict(_patch_state(pl), materials_used=used, streets_warning=stale, base_sig=base_sig,
                size_m=[round(W * mpp, 1), round(H * mpp, 1)], patch_m=PT.PATCH_M,
                ground=f"/api/patches/ground/{plan_id}",
                road_mask=f"/api/patches/road-mask/{plan_id}")


def _patch_state(pl):
    with _patch_lock:
        if pl.get("follow_prepare") and not pl["prepared"] and (pl["store"] / "done").exists():
            pl["prepared"], pl["follow_prepare"] = True, False
            follow = True
        else:
            follow = False
    if follow:
        _patch_keys(pl)
        _patch_submit(pl)
    with _patch_lock:
        ps = pl["patches"]
        ready = [p for p in ps if p["state"] == "ready"]
        times = [p.get("seconds") for p in ready if p.get("seconds")]
        left_n = sum(1 for p in ps if p["state"] in ("queued", "building", "waiting"))
        pool_stats = _patch_pool.status() if _patch_pool else {"workers": 0, "active": 0, "queued": 0}
        n_work = pool_stats.get("active_limit") or pool_stats["workers"] or 1
        avg = (sum(times) / len(times)) if times else None
        return {"plan": pl["id"], "prepared": pl["prepared"], "error": pl["error"],
                "patches": [{"id": p["id"], "m": p["m"], "road": p["road"], "state": p["state"],
                             "url": p["url"] if p["state"] == "ready" else None, "error": p.get("error")} for p in ps],
                "ready": len(ready), "total": len(ps), "elapsed": round(time.time() - pl["started"], 1),
                "left": round(avg * left_n / n_work, 0) if avg else None, "workers": n_work,
                "workers_active": pool_stats["active"], "workers_waiting": pool_stats["queued"],
                "workers_active_limit": PT.workers(),
                "worker_jobs_completed": pool_stats.get("completed", 0),
                "worker_jobs_failed": pool_stats.get("failed", 0),
                "worker_peak_gb": pool_stats.get("peak_worker_gb", 0),
                "worker_average_seconds": pool_stats.get("average_seconds"),
                "worker_queue_by_kind": pool_stats.get("queued_by_kind", {}),
                "worker_active_by_kind": pool_stats.get("active_by_kind", {}),
                "worker_stages": pool_stats.get("stages", {}),
                "worker_exclusive_active": pool_stats.get("exclusive_active", False),
                "worker_exclusive_stage": pool_stats.get("exclusive_stage"),
                "worker_jobs_before_recycle": PT.WORKER_MAX_JOBS,
                "finished": pl["finished"] is not None}


@app.get("/api/patches/state/{plan_id}")
def patches_state(plan_id: str):
    pl = _patch_plans.get(plan_id)
    if pl is None:
        raise HTTPException(404, "no such plan: press Generate 3D scene again")
    return _patch_state(pl)


@app.post("/api/patches/focus/{plan_id}")
def patches_focus(plan_id: str, payload: dict):
    """The camera moved ([x, z], metres): the patches not built yet are built nearest it first."""
    pl = _patch_plans.get(plan_id)
    if pl is None:
        raise HTTPException(404, "no such plan")
    try:
        pl["camera"] = (float(payload["camera"][0]), float(payload["camera"][1]))
    except (KeyError, TypeError, ValueError, IndexError):
        raise HTTPException(400, "camera: [x, z]")
    _patches_pool().reorder(_patch_order(pl))
    return {"ok": True}


@app.get("/api/patches/file/{store_key}/{name}")
def patches_file(store_key: str, name: str, request: Request):
    """A built patch (GLB) or its report (JSON: its street lamps)."""
    if not re.fullmatch(r"[0-9a-f]{16}", store_key) or not re.fullmatch(r"p_\d+_\d+_[0-9a-f]{16}\.(glb|json)", name):
        raise HTTPException(404, "no such patch")
    path = PATCH_DIR / store_key / name
    if not path.exists():
        raise HTTPException(404, "not built yet")
    from app.http_cache import cached_file
    return cached_file(request, path, "model/gltf-binary" if name.endswith(".glb") else "application/json")


@app.get("/api/patches/road-mask/{plan_id}")
def patches_road_mask(plan_id: str):
    """Grayscale road alpha mask (white = road, black = terrain/islands) matching /api/patches/ground/{plan_id}."""
    pl = _patch_plans.get(plan_id)
    if pl is None:
        raise HTTPException(404, "no such plan")
    out = pl["folder"] / f"road_mask_{pl['base_sig']}.png"
    if not out.exists():
        with Image.open(pl["kw"]["mask_path"]) as mask_image:
            m = mask_image.convert("L")
            k = min(1.0, 4096 / max(m.size))
            if k < 1.0:
                size = (max(1, round(m.width * k)), max(1, round(m.height * k)))
                m = m.resize(size, Image.BILINEAR)
            m.save(out, "PNG")
    return FileResponse(out, media_type="image/png")


@app.get("/api/patches/ground/{plan_id}")
def patches_ground(plan_id: str):
    """The texture of the whole map, at most 4096 px, for the ground far from the camera (JPEG)."""
    pl = _patch_plans.get(plan_id)
    if pl is None:
        raise HTTPException(404, "no such plan")
    out = pl["folder"] / f"ground_{pl['base_sig']}.jpg"
    if not out.exists():
        with Image.open(pl["kw"]["result_path"]) as source:
            im = source.convert("RGB")
        # The far-ground image is deliberately bounded on both axes.
        k = min(1.0, 4096 / max(im.size))
        size = (max(1, round(im.width * k)), max(1, round(im.height * k)))
        if k < 1.0:
            resized = im.resize(size, Image.LANCZOS)
            im.close()
            im = resized
        # Match the blocks and islands to the paving colour so a patch coming
        # in does not appear as a light square on the far-ground image.
        tiles = pl["kw"]["tileset"]["tiles"]
        pave = (tiles.get("block") or tiles.get("sidewalk") or [None])[0]
        if pave and Path(pave["path"]).exists():
            with Image.open(pave["path"]) as tile:
                colour = np.asarray(tile.convert("RGB"), np.float32).reshape(-1, 3).mean(axis=0)
            with Image.open(pl["kw"]["mask_path"]) as mask_image:
                road_image = mask_image.convert("L").resize(size, Image.BILINEAR)
            road = np.asarray(road_image, np.float32)[..., None] / 255.0
            mixed = Image.fromarray(np.clip(np.asarray(im, np.float32) * road + colour * (1 - road), 0, 255).astype(np.uint8))
            im.close()
            im = mixed
            road_image.close()
            del road, mixed
        tmp = out.with_suffix(".tmp.jpg")
        try:
            im.save(tmp, "JPEG", quality=88)
            os.replace(tmp, out)
        finally:
            im.close()
    return FileResponse(out, media_type="image/jpeg")


POINTS_DIR = ARTIFACTS / "points"
POINTS_KEEP = 8                      # the last clouds kept on disk (each a few tens of MB)


@app.post("/api/points")
def points(payload: dict):
    """
    The map as dots, for the 3D tab while its 3D model is built (app/pointcloud.py):
    the generation and the 3D model settings as for export3d. Binary (pointcloud.build),
    kept on disk under a key of what it is made from.
    """
    import hashlib
    from app import pointcloud as PC
    gid, art, result, rec, _, _, _, _ = _export_inputs(payload)
    mpp = float(art["meta"]["scale"])
    with Image.open(rec["path"]) as source_image:
        source_w, source_h = source_image.size
    if source_w * source_h * mpp * mpp > PC.MAX_AREA_M2:
        raise HTTPException(413, "Point clouds are disabled above 36 km²; the streamed patch model and far-ground texture remain available.")
    sw = bool(payload.get("sidewalks", True))
    h = float(payload.get("sw_height_cm", 10)) / 100.0
    sw_m, sw_h = (float(payload.get("sw_max_m", 2.5)), h) if sw else (None, None)
    block_h = h if payload.get("blocks", True) else None
    tileset = _tileset_with_paths()
    tiles = (tileset or {}).get("tiles") or {}
    mats = payload.get("materials") or {}

    def mean_rgb(path):
        try:
            im = Image.open(path).convert("RGB")
            im.thumbnail((64, 64))
            return tuple(int(v) for v in np.asarray(im, np.float32).reshape(-1, 3).mean(axis=0))
        except Exception:
            return None

    def paving(part, own):
        # the chosen library material's colour, else your own tile's
        mid = mats.get(part)
        if mid and mid not in ("tiles", "same"):
            e = LIB.entry(mid)
            c = e and mean_rgb(LIB.DIR / e["colour"])
            if c:
                return c
        for t in own:
            lst = tiles.get(t) or []
            c = lst and mean_rgb(lst[0]["path"])
            if c:
                return c
        return (150, 150, 150)
    sidewalk_rgb = paving("sidewalk", ["sidewalk"])
    block_rgb = paving("square", ["block", "sidewalk"])
    # the placed objects: each copy's foot, turn and box (app/placements.py)
    objects = []
    sc = _scatter_for_export(payload.get("scatter"), parts=False)
    for p in (sc or {}).get("placements", []):
        try:
            spots, _ = PL.copies_of(p, sc["objects"], sc.get("packages", {}), mpp)
        except Exception:
            continue
        for oid, cc, a, _, k in spots:
            if len(objects) >= PC.OBJECT_INSTANCES_MAX:
                break
            meta = sc["objects"][oid]["meta"]
            s, _, w, d = PL.sized(meta)
            hh = float(meta.get("height_m") or max(w, d)) * s
            if isinstance(k, (tuple, list)):
                # a layout's object: its width and depth its building's, its height its own
                _, (w, d) = PL.copy_size(meta, k)
                k, hk = 1.0, 1.0
            else:
                hk = k
            objects.append((round(float(cc[0]), 2), round(float(cc[1]), 2), round(float(a), 4),
                            round(w * k, 2), round(d * k, 2), round(hh * hk, 2), block_h or 0.0))
        if len(objects) >= PC.OBJECT_INSTANCES_MAX:
            break

    def stamp(path):
        return [str(path), Path(path).stat().st_mtime if path and Path(path).exists() else None]
    key = hashlib.sha1(json.dumps([1, gid, stamp(rec["path"]), stamp(result["path"]), mpp, sw_m, sw_h, block_h,
                                   sidewalk_rgb, block_rgb, objects, PC.MAX_POINTS, PC.OBJECT_POINTS,
                                   PC.OBJECT_INSTANCES_MAX, PC.MAX_AREA_M2, PT.PATCH_M]).encode()).hexdigest()[:16]
    POINTS_DIR.mkdir(parents=True, exist_ok=True)
    out = POINTS_DIR / f"points_{key}.bin"
    if not out.exists():
        with Image.open(rec["path"]) as road_image:
            road = np.asarray(road_image.convert("L")) > 127
        with Image.open(result["path"]) as colour_image:
            colours = np.asarray(colour_image.convert("RGB"))
        try:
            data = PC.build(road, colours, mpp, PT.PATCH_M, sw_m, sw_h, block_h, sidewalk_rgb, block_rgb, objects)
            tmp = out.with_suffix(".tmp")
            tmp.write_bytes(data)
            os.replace(tmp, out)
        finally:
            # These arrays can be large; do not retain them in the API process
            # after the binary preview has been written.
            del road, colours
            if "data" in locals():
                del data
            import gc
            gc.collect()
        for old in sorted(POINTS_DIR.glob("points_*.bin"), key=lambda f: f.stat().st_mtime, reverse=True)[POINTS_KEEP:]:
            try:
                old.unlink()
            except OSError:
                pass
    return FileResponse(out, media_type="application/octet-stream")


@app.get("/api/patches/zip/{plan_id}")
def patches_zip(plan_id: str):
    """The built patches as one zip: each a GLB in the whole map's coordinates (they fit together as they are)."""
    import zipfile
    pl = _patch_plans.get(plan_id)
    if pl is None:
        raise HTTPException(404, "no such plan")
    ready = [p for p in pl["patches"] if p["state"] == "ready"]
    if not ready:
        raise HTTPException(400, "no patch is built yet")
    out = pl["folder"] / f"patches_{plan_id}.zip"
    for old in pl["folder"].glob("patches_*.zip"):          # one zip at a time: they are as big as the patches
        if old != out:
            old.unlink(missing_ok=True)
    tmp = out.with_suffix(".tmp")
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_STORED) as z:
        index = []
        for p in ready:
            z.write(p["file"], f"patch_{p['id']}.glb")
            index.append({"file": f"patch_{p['id']}.glb", "square_m": p["m"]})
        z.writestr("patches.json", json.dumps({"patch_m": PT.PATCH_M, "patches": index,
                                               "note": "every patch is in the whole map's coordinates (metres, "
                                                       "Y up, the map's middle at 0): import them all as they are"},
                                              indent=1))
    os.replace(tmp, out)
    return FileResponse(out, media_type="application/zip", filename=f"{pl['gid']}_patches.zip")


MERGE_PLAN = [("merging", 3.0), ("converting", 2.0)]


@app.post("/api/patches/model/{plan_id}")
def patches_model(plan_id: str, payload: dict):
    """
    A big map's 3D model as one file, by kind and not by patch (app/formats.py
    merge_glbs): its built 1 km patches joined, every part one object (Road,
    Sidewalk, Kerb, Blocks, Markings, Decals, Median islands, ...), each placed
    object's copies objects of their own. Then in the format asked, combined as
    asked (as /api/export3d/convert). Every patch must be built first.
    """
    jid = payload.get("progress")
    with prog.job(str(jid)[:64] if jid else None, "Joining the patches into one 3D model", MERGE_PLAN):
        pl = _patch_plans.get(plan_id)
        if pl is None:
            raise HTTPException(404, "no such plan: press Download 3D model again")
        ready = [q for q in pl["patches"] if q["state"] == "ready" and q.get("file") and Path(q["file"]).exists()]
        if len(ready) < len(pl["patches"]):
            raise HTTPException(409, f"{len(ready)} of {len(pl['patches'])} patches are built: press Download 3D model again "
                                     "when they all are")
        fmt = str(payload.get("format", "glb")).lower()
        if fmt not in ("glb", "fbx", "obj"):
            raise HTTPException(400, "format must be GLB, FBX or OBJ")
        cg, co = bool(payload.get("combine_ground")), bool(payload.get("combine_objects"))
        front = str(payload.get("front") or "+y").lower()
        if front not in FMT.FRONT_TURN:
            raise HTTPException(400, "front must be +y, +x, -y or -x")
        files = [str(q["file"]) for q in sorted(ready, key=lambda q: q["id"])]
        key = hashlib.sha1("|".join(Path(f).name for f in files).encode()).hexdigest()[:12]
        whole = pl["folder"] / f"model_{key}.glb"
        prog.stage("merging", f"joining {len(files)} patches into one model, by kind")
        info = None
        if not whole.exists():
            for old in pl["folder"].glob("model_*"):           # one at a time: they are as big as the patches
                old.unlink(missing_ok=True)
            part = whole.with_name(whole.stem + f".{uuid.uuid4().hex[:8]}.part.glb")
            try:
                info = FMT.merge_glbs(files, part, lambda d, t: prog.part(d / t))
                os.replace(part, whole)
                _write_json(whole.with_suffix(".json"), info)
            except ValueError as e:
                part.unlink(missing_ok=True)
                raise HTTPException(413, str(e))
            except BaseException:
                part.unlink(missing_ok=True)
                raise
        gid = pl["gid"]
        art = mem.artifact(f"{gid}_map")
        rec = mem.image(art["meta"].get("base_mask") or art["meta"]["mask"]) if art else None
        stem = Path(rec["name"]).stem + "_roads" if rec else "roads"
        out, name = whole, f"{stem}.glb"
        if fmt != "glb" or cg or co or front != "+y":
            prog.stage("converting", f"writing {fmt.upper()}")
            tag = f"{fmt}_{int(cg)}{int(co)}" + ("" if front == "+y" else "_" + {"+x": "px", "-y": "ny", "-x": "nx"}[front])
            out = pl["folder"] / f"model_{key}_{tag}.{'glb' if fmt == 'glb' else 'zip'}"
            if not out.exists():
                part = out.with_name(out.stem + f".{uuid.uuid4().hex[:8]}.part{out.suffix}")
                try:
                    FMT.convert(str(whole), part, fmt, stem, cg, co, front)
                    os.replace(part, out)
                except BaseException:
                    part.unlink(missing_ok=True)
                    raise
            name = f"{stem}.glb" if fmt == "glb" else f"{stem}_{fmt}.zip"
        mem.add_artifact(f"{gid}_bigmodel", "model_" + fmt, out, {"generation": gid, "patches": len(files)})
        if info is None:
            try:
                info = json.loads(whole.with_suffix(".json").read_text())
            except (OSError, ValueError):
                info = {"parts": None, "copies": None}
        return {"ok": True, "url": f"/api/download/{gid}_bigmodel?name={name}", "format": fmt,
                "file_bytes": out.stat().st_size, "patches": len(files), "parts": info["parts"], "copies": info["copies"]}


@app.post("/api/export3d/convert")
def export3d_convert(payload: dict):
    """
    The 3D model built by /api/export3d in the format asked (GLB, FBX or OBJ;
    FBX and OBJ as a zip with their textures), with the streets, sidewalks and
    kerbs as one object (combine_ground) and the placed objects as one object
    (combine_objects) if asked (app/formats.py).
    """
    gid = payload.get("generation")
    fmt = str(payload.get("format", "glb")).lower()
    if fmt not in ("glb", "fbx", "obj"):
        raise HTTPException(400, "format must be GLB, FBX or OBJ")
    glb = mem.artifact(f"{gid}_glb")
    if not glb or not Path(glb["path"]).exists():
        raise HTTPException(400, "build the 3D model first")
    art = mem.artifact(f"{gid}_map")
    rec = mem.image(art["meta"].get("base_mask") or art["meta"]["mask"]) if art else None
    stem = Path(rec["name"]).stem + "_roads" if rec else "roads"
    cg, co = bool(payload.get("combine_ground")), bool(payload.get("combine_objects"))
    front = str(payload.get("front") or "+y").lower()
    if front not in FMT.FRONT_TURN:
        raise HTTPException(400, "front must be +y, +x, -y or -x")
    if fmt == "glb" and not cg and not co and front == "+y":
        return {"ok": True, "url": f"/api/download/{gid}_glb?name={stem}.glb", "format": "glb", "objects": None, "front": front}
    tag = f"{fmt}_{int(cg)}{int(co)}" + ("" if front == "+y" else "_" + {"+x": "px", "-y": "ny", "-x": "nx"}[front])
    out = ARTIFACTS / f"gen_{gid}_{tag}.{'glb' if fmt == 'glb' else 'zip'}"
    part = out.with_name(out.stem + f".{uuid.uuid4().hex[:8]}.part{out.suffix}")
    try:
        info = FMT.convert(glb["path"], part, fmt, stem, cg, co, front)
        os.replace(part, out)
    except BaseException:
        part.unlink(missing_ok=True)
        raise
    mem.add_artifact(f"{gid}_{tag}", f"model_{fmt}", out, {"generation": gid, **info})
    name = f"{stem}.glb" if fmt == "glb" else f"{stem}_{fmt}.zip"
    return {"ok": True, "url": f"/api/download/{gid}_{tag}?name={name}", "format": fmt, "file_bytes": out.stat().st_size,
            "objects": info["count"], "names": info["objects"], "copies": info["copies"], "front": front}


@app.get("/api/download/{artifact_id}")
def download(artifact_id: str, name: str = ""):
    rec = mem.artifact(artifact_id)
    if not rec:
        raise HTTPException(404, "unknown file")
    return FileResponse(rec["path"], filename=name or Path(rec["path"]).name,
                        media_type="model/gltf-binary" if str(rec["path"]).endswith(".glb")
                        else None)


@app.get("/api/memory/tree-history")
def tree_history(name: str = ""):
    """Every saved version of every tree. Stage A stays here after Stage B runs."""
    return {"versions": mem.tree_history(name or None)}


@app.post("/api/memory/restore-tree")
def restore_tree(payload: dict):
    name, version = payload.get("name"), int(payload.get("version", 0))
    data = mem.restore_tree(name, version)
    if data is None:
        raise HTTPException(404, "unknown version")
    mem.record("tree_restored", f"restored {name} to version {version}", payload)
    return {"ok": True, "name": name, "version": version}


# --------------------------------------------------------------------- UI
@app.middleware("http")
async def no_cache_for_interface(request, call_next):
    """
    The interface files change with every update. Without this, browsers keep
    showing the previous version of the page until a hard refresh.
    """
    response = await call_next(request)
    if not request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store, must-revalidate"
    return response


# --------------------------------------------------------------- coordinates
# The Generate tab's other input: an area by its coordinates, downloaded through
# Universal Maps Downloader as a satellite map and a street map, the alpha made from the
# street map's roads (app/coords.py). Its files: workspace/coords/<area key>/.
COORDS = WORK / "coords"


@app.get("/api/coords/settings")
def coords_settings():
    from app import coords as CO
    return CO.load_settings(COORDS)


@app.post("/api/coords/settings")
def coords_settings_save(payload: dict):
    from app import coords as CO
    s = CO.load_settings(COORDS)
    for k in ("downloader", "pbf"):
        if k in payload:
            s[k] = str(payload[k] or "").strip().strip('"')
    if "zoom" in payload:
        try:
            s["zoom"] = max(15, min(22, int(payload["zoom"])))
        except (TypeError, ValueError):
            raise HTTPException(400, "zoom: a whole number, 15 to 22")
    if "streets_zoom" in payload:
        # the streets from the street map downloaded again at this zoom (no buildings drawn), 0: the area's own
        try:
            z = int(payload["streets_zoom"] or 0)
        except (TypeError, ValueError):
            raise HTTPException(400, "streets zoom: 0 (the area's own street map) or 14 to 19")
        if z and not 14 <= z <= 19:
            raise HTTPException(400, "streets zoom: 0 (the area's own street map) or 14 to 19")
        s["streets_zoom"] = z
    if "buildings_map" in payload:
        # the buildings read from the street map (0), or from this Universal Maps Downloader map type
        try:
            s["buildings_map"] = max(0, min(10000, int(payload["buildings_map"] or 0)))
        except (TypeError, ValueError):
            raise HTTPException(400, "buildings map: a map type number (0: the street map)")
    if "method" in payload:
        s["method"] = "fast" if payload.get("method") == "fast" else "original"
    return CO.save_settings(COORDS, s)


@app.post("/api/coords/estimate")
def coords_estimate(payload: dict):
    from app import coords as CO
    try:
        return CO.estimate(payload.get("bounds") or {}, payload.get("zoom", 20))
    except ValueError as e:
        raise HTTPException(400, str(e))


def _water_mask_path_for_rec(rec):
    """Resolve the water_mask.png path associated with a street mask record (works for uploads & coords areas)."""
    if not rec:
        return None
    meta = rec.get("meta") or {}
    cands = []
    if meta.get("water_mask_path"):
        cands.append(Path(meta["water_mask_path"]))
    if rec.get("path"):
        p = Path(rec["path"])
        cands.append(p.with_name(f"{p.stem}_water_mask.png"))
        cands.append(p.parent / "water_mask.png")
    ckey = (meta.get("coords") or {}).get("key")
    if ckey and re.fullmatch(r"[0-9a-f]{12}", str(ckey)):
        folder = COORDS / str(ckey)
        wm = folder / "water_mask.png"
        if not wm.is_file() and (folder / "street.png").is_file():
            try:
                from app import road_brain as _RB
                s_arr = np.asarray(Image.open(folder / "street.png").convert("RGB"))
                arr = _RB.detect_water_mask(s_arr, mpp=float((meta.get("coords") or {}).get("mpp") or 0.5))
                if arr.any():
                    Image.fromarray((arr * 255).astype(np.uint8), "L").save(wm, compress_level=1)
            except Exception:
                pass
        cands.append(wm)
    for c in cands:
        if c.is_file():
            return str(c)
    return None


def _coords_register(alpha_path, info):
    """An area's alpha as a street mask (a copy, so asking for the area again leaves this one as it was)."""
    image_id = uuid.uuid4().hex[:12]
    path = UPLOADS / f"{image_id}.png"
    import shutil
    shutil.copyfile(alpha_path, path)
    wm_src = Path(alpha_path).parent / "water_mask.png"
    wm_dst = None
    if wm_src.is_file():
        wm_dst = UPLOADS / f"{image_id}_water_mask.png"
        shutil.copyfile(wm_src, wm_dst)
    w, h = I.size_of(path)
    meta = {"pair": "", "road_px": I.road_pixels(path), "coords": info}
    if wm_dst is not None:
        meta["water_mask_path"] = str(wm_dst)
    l, r, t, b = info["bounds"]
    name = f"area {t:.5f}N {l:.5f}E, zoom {info['zoom']}.png"
    mem.add_image(image_id, "gen_mask", name, path, w, h, I.sha256_file(path), meta)
    step = mem.record("upload", f"alpha from coordinates: {name} ({w} x {h})",
                      {"image_id": image_id, "role": "gen_mask", "width": w, "height": h, "coords": info})
    return {"id": image_id, "role": "gen_mask", "name": name, "width": w, "height": h,
            "url": f"/api/image/{image_id}", "step": step, **meta}


@app.post("/api/coords/start")
def coords_start(payload: dict):
    from app import coords as CO
    s = CO.load_settings(COORDS)
    if payload.get("method") in ("original", "fast"):
        s["method"] = payload["method"]
    mode = str(payload.get("mode") or "whole_map").strip().lower()
    if mode in ("roads_only", "islands_only", "roads_islands"):
        s["skip_active_terrain"] = True
        terrain_clear_active()
    else:
        s["skip_active_terrain"] = False
        s["min_height_m"] = max(0.0, float(payload.get("min_height_m") or 0.0))
    try:
        jid = CO.start(payload.get("bounds") or {}, payload.get("zoom", s.get("zoom", 20)), s, COORDS,
                       _coords_register, jid=str(payload["progress"])[:64] if payload.get("progress") else None,
                       specialized_workers=bool(payload.get("specialized_workers", False)))
    except ValueError as e:
        raise HTTPException(400, str(e))
    return {"job": jid, "mode": mode}


@app.get("/api/coords/job/{jid}")
def coords_job(jid: str):
    from app import coords as CO
    st = CO.job_state(jid)
    if not st:
        raise HTTPException(404, "unknown job")
    return st


_ALPHA_SEL_CACHE: dict[str, dict] = {}


@app.post("/api/alpha-selector/inspect")
def alpha_selector_inspect(payload: dict):
    """Inspect active alpha mask and return mode-specific Streets (Main / Local with OSM names) and/or Islands."""
    from app import alpha_selector as ASEL
    from app import coords as CO
    mask_id = str(payload.get("mask_id") or "").strip()
    if not mask_id:
        raise HTTPException(400, "mask_id is required")
    rec = mem.image(mask_id)
    if not rec:
        raise HTTPException(404, "Mask not found")
    mask_path = Path(rec["path"])
    if not mask_path.is_file():
        raise HTTPException(404, "Mask image file missing on disk")
    meta = rec.get("meta") or {}
    # Always inspect the original unfiltered source mask if this mask was already filtered once
    orig_id = str(meta.get("source_mask_id") or mask_id)
    orig_rec = mem.image(orig_id) or rec
    orig_path = Path(orig_rec["path"]) if Path(orig_rec["path"]).is_file() else mask_path
    orig_meta = orig_rec.get("meta") or meta

    coords_info = payload.get("coords") or orig_meta.get("coords") or meta.get("coords") or {}
    area_key = coords_info.get("key") if isinstance(coords_info, dict) else None
    area_folder = (COORDS / str(area_key)) if area_key and (COORDS / str(area_key)).is_dir() else None
    bounds = coords_info.get("bounds") if isinstance(coords_info, dict) else None
    mpp = float(payload.get("mpp") or (coords_info.get("mpp") if isinstance(coords_info, dict) else 0) or 0.25)
    mode = str(payload.get("mode") or "whole_map").strip().lower()
    settings = CO.load_settings(COORDS)
    wm_path = Path(orig_meta["water_mask_path"]) if orig_meta.get("water_mask_path") else None

    data = ASEL.inspect_alpha_features(
        orig_path,
        area_folder=area_folder,
        bounds=bounds,
        mpp=mpp,
        mode=mode,
        pbf_path=settings.get("pbf") or None,
        coords_root=COORDS,
        water_mask_path=wm_path,
    )
    _ALPHA_SEL_CACHE[orig_id] = {
        "streets": data["streets"],
        "islands": data["islands"],
        "mpp": mpp,
        "coords": coords_info,
    }
    sat_url = None
    if area_folder and data.get("hasSatellite") and area_key:
        sat_url = f"/api/coords/area/{area_key}/satellite"
    return {
        "ok": True,
        "mask_id": mask_id,
        "source_mask_id": orig_id,
        "alpha_url": f"/api/image/{orig_id}",
        "satellite_url": sat_url,
        "selected_street_ids": meta.get("selected_street_ids"),
        "selected_island_ids": meta.get("selected_island_ids"),
        **data,
    }


@app.post("/api/alpha-selector/apply")
def alpha_selector_apply(payload: dict):
    """Build and register a filtered alpha mask containing only the selected roads and/or selected island IDs."""
    import shutil
    from app import alpha_selector as ASEL
    source_mask_id = str(payload.get("source_mask_id") or payload.get("mask_id") or "").strip()
    if not source_mask_id:
        raise HTTPException(400, "source_mask_id is required")
    orig_rec = mem.image(source_mask_id)
    if not orig_rec:
        raise HTTPException(404, "Source mask not found")
    orig_path = Path(orig_rec["path"])
    if not orig_path.is_file():
        raise HTTPException(404, "Source mask file missing on disk")
    orig_meta = orig_rec.get("meta") or {}

    mode = str(payload.get("mode") or "whole_map").strip().lower()
    sel_streets = payload.get("selected_street_ids")
    sel_islands = payload.get("selected_island_ids")
    cached = _ALPHA_SEL_CACHE.get(source_mask_id) or {}
    all_streets = cached.get("streets")
    mpp = float(payload.get("mpp") or cached.get("mpp") or (orig_meta.get("coords") or {}).get("mpp") or 0.25)

    image_id = uuid.uuid4().hex[:12]
    out_path = UPLOADS / f"{image_id}.png"
    res = ASEL.apply_alpha_selection(
        orig_path,
        out_path,
        mode=mode,
        all_streets=all_streets,
        selected_street_ids=sel_streets,
        selected_island_ids=sel_islands,
        mpp=mpp,
    )
    wm_dst = None
    if orig_meta.get("water_mask_path") and Path(orig_meta["water_mask_path"]).is_file():
        wm_dst = UPLOADS / f"{image_id}_water_mask.png"
        shutil.copyfile(orig_meta["water_mask_path"], wm_dst)

    new_meta = {
        **orig_meta,
        "source_mask_id": source_mask_id,
        "road_px": res["road_px"],
        "selection_mode": mode,
        "selected_street_ids": sel_streets,
        "selected_island_ids": sel_islands,
    }
    if wm_dst is not None:
        new_meta["water_mask_path"] = str(wm_dst)
    base_name = Path(orig_rec.get("name") or "alpha.png").stem
    name = f"{base_name}_selected.png"
    mem.add_image(image_id, "gen_mask", name, out_path, res["width"], res["height"], I.sha256_file(out_path), new_meta)
    mask_obj = {
        "id": image_id,
        "role": "gen_mask",
        "name": name,
        "width": res["width"],
        "height": res["height"],
        "url": f"/api/image/{image_id}",
        "road_px": res["road_px"],
        "coords": new_meta.get("coords"),
        "source_mask_id": source_mask_id,
        "selected_street_ids": sel_streets,
        "selected_island_ids": sel_islands,
    }
    return {"ok": True, "mask": mask_obj, **res}


@app.post("/api/alpha/enhance")
def enhance_alpha_endpoint(payload: dict):
    """Run iterative AI Road Alpha Enhancement on an existing mask and register the refined high-detail mask."""
    import shutil
    from app import alpha_enhancer as AE
    from app import road_brain as RB

    mask_id = str(payload.get("mask_id") or payload.get("source_mask_id") or "").strip()
    if not mask_id:
        raise HTTPException(400, "mask_id is required")
    orig_rec = mem.image(mask_id)
    if not orig_rec:
        raise HTTPException(404, "Alpha mask not found")
    orig_path = Path(orig_rec["path"])
    if not orig_path.is_file():
        raise HTTPException(404, "Alpha mask file missing on disk")
    orig_meta = orig_rec.get("meta") or {}
    mpp = float(payload.get("mpp") or (orig_meta.get("coords") or {}).get("mpp") or 0.25)
    max_iters = max(1, min(5, int(payload.get("max_iters") or 4)))
    straightness = max(0.0, min(1.0, float(payload.get("straightness", 0.85))))

    with Image.open(orig_path) as im:
        gray = np.array(im.convert("L"))
    H, W = gray.shape

    # Optional street map RGB, OSM road polylines (for dual-carriageway median preservation), & water mask
    street_rgb = None
    osm_polys_px = None
    coords_meta = orig_meta.get("coords") or {}
    ckey = coords_meta.get("key")
    if ckey and re.fullmatch(r"[0-9a-f]{12}", str(ckey)):
        area_dir = COORDS / str(ckey)
        st_p = area_dir / "street.png"
        if st_p.is_file():
            try:
                with Image.open(st_p) as sim:
                    street_rgb = np.array(sim.convert("RGB"))
            except Exception:
                street_rgb = None
        sel_ids = orig_meta.get("selected_street_ids")
        src_mid = str(orig_meta.get("source_mask_id") or mask_id)
        if sel_ids is not None:
            sel_set = set(str(s) for s in sel_ids)
            cached_st = (_ALPHA_SEL_CACHE.get(src_mid) or {}).get("streets")
            if not cached_st and (area_dir / "roads.geojson").is_file():
                bounds_val = coords_meta.get("bounds")
                if not bounds_val and (area_dir / "area.json").is_file():
                    try:
                        bounds_val = json.loads((area_dir / "area.json").read_text(encoding="utf-8")).get("bounds")
                    except Exception:
                        bounds_val = None
                if bounds_val:
                    try:
                        from app import alpha_selector as ASEL
                        cached_st = ASEL._load_osm_streets(area_dir, bounds_val)
                    except Exception:
                        cached_st = None
            if cached_st:
                osm_polys_px = [
                    {
                        "highway": str(st.get("highway") or ""),
                        "pts": [(float(p[0]) * (W - 1), float(p[1]) * (H - 1)) for p in seg],
                    }
                    for st in cached_st
                    if str(st.get("id")) in sel_set
                    for seg in (st.get("segments") or [])
                    if len(seg) >= 2
                ]
        if osm_polys_px is None:
            gj_p = area_dir / "roads.geojson"
            if gj_p.is_file():
                bounds_val = coords_meta.get("bounds")
                if not bounds_val and (area_dir / "area.json").is_file():
                    try:
                        bounds_val = json.loads((area_dir / "area.json").read_text(encoding="utf-8")).get("bounds")
                    except Exception:
                        bounds_val = None
                if bounds_val:
                    try:
                        osm_polys_px = AE.osm_geojson_to_polylines_px(gj_p, bounds_val, (H, W))
                    except Exception:
                        osm_polys_px = None
    wm_path = orig_meta.get("water_mask_path")
    water_mask = RB.load_water_mask_for_path(orig_path, (H, W), extra_paths=[wm_path] if wm_path else None)

    enhanced_bool, report = AE.enhance_road_alpha(
        gray, mpp, street_rgb=street_rgb, water_mask=water_mask,
        max_iters=max_iters, target_score=94.0, straightness=straightness,
        osm_polylines_px=osm_polys_px,
    )

    image_id = uuid.uuid4().hex[:12]
    out_path = UPLOADS / f"{image_id}.png"
    Image.fromarray((enhanced_bool.astype(np.uint8) * 255), mode="L").save(out_path)

    wm_dst = None
    if wm_path and Path(wm_path).is_file():
        wm_dst = UPLOADS / f"{image_id}_water_mask.png"
        shutil.copyfile(wm_path, wm_dst)

    new_meta = {
        **orig_meta,
        "source_mask_id": orig_meta.get("source_mask_id") or mask_id,
        "road_px": int(enhanced_bool.sum()),
        "ai_enhance": report,
    }
    if wm_dst is not None:
        new_meta["water_mask_path"] = str(wm_dst)
    base_name = Path(orig_rec.get("name") or "alpha.png").stem
    name = f"{base_name}_enhanced.png"
    mem.add_image(image_id, "gen_mask", name, out_path, W, H, I.sha256_file(out_path), new_meta)
    mask_obj = {
        "id": image_id,
        "role": "gen_mask",
        "name": name,
        "width": W,
        "height": H,
        "url": f"/api/image/{image_id}",
        "road_px": int(enhanced_bool.sum()),
        "coords": new_meta.get("coords"),
        "source_mask_id": new_meta.get("source_mask_id"),
        "selected_street_ids": new_meta.get("selected_street_ids"),
        "selected_island_ids": new_meta.get("selected_island_ids"),
    }
    return {"ok": True, "mask": mask_obj, "report": report}


@app.post("/api/alpha/regenerate-region")
def alpha_regenerate_region(payload: dict):
    """
    Diagnose and regenerate road alpha inside a user-drawn rectangle using alternative
    techniques (auto, dual_separate, osm_vector, street_reextract, satellite_asphalt,
    ribbon_smooth), seamlessly stitched back into the full alpha mask.
    """
    import shutil
    from app import alpha_enhancer as AE
    from app import road_brain as RB

    mask_id = str(payload.get("mask_id") or "").strip()
    if not mask_id:
        raise HTTPException(400, "mask_id is required")
    orig_rec = mem.image(mask_id)
    if not orig_rec:
        raise HTTPException(404, "Alpha mask not found")
    orig_path = Path(orig_rec["path"])
    if not orig_path.is_file():
        raise HTTPException(404, "Alpha mask file missing on disk")

    rect_in = payload.get("rect")
    if isinstance(rect_in, dict):
        rect = (
            int(round(float(rect_in.get("x0", 0)))),
            int(round(float(rect_in.get("y0", 0)))),
            int(round(float(rect_in.get("x1", 0)))),
            int(round(float(rect_in.get("y1", 0)))),
        )
    elif isinstance(rect_in, (list, tuple)) and len(rect_in) >= 4:
        rect = tuple(int(round(float(v))) for v in rect_in[:4])
    else:
        raise HTTPException(400, "rect (x0, y0, x1, y1) is required")

    orig_meta = orig_rec.get("meta") or {}
    mpp = float(payload.get("mpp") or (orig_meta.get("coords") or {}).get("mpp") or 0.25)
    technique = str(payload.get("technique") or "auto").strip().lower()

    with Image.open(orig_path) as im:
        gray = np.array(im.convert("L"))
    H, W = gray.shape

    street_rgb = None
    sat_rgb = None
    osm_polys_px = None
    coords_meta = orig_meta.get("coords") or {}
    ckey = coords_meta.get("key")
    if ckey and re.fullmatch(r"[0-9a-f]{12}", str(ckey)):
        area_dir = COORDS / str(ckey)
        for fname, target_name in (("street.png", "street"), ("satellite.png", "sat")):
            p = area_dir / fname
            if p.is_file():
                try:
                    with Image.open(p) as sim:
                        arr_rgb = np.array(sim.convert("RGB"))
                    if arr_rgb.shape[:2] != (H, W):
                        arr_rgb = np.array(Image.fromarray(arr_rgb).resize((W, H), Image.Resampling.BILINEAR))
                    if target_name == "street":
                        street_rgb = arr_rgb
                    else:
                        sat_rgb = arr_rgb
                except Exception:
                    pass
        sel_ids = orig_meta.get("selected_street_ids")
        src_mid = str(orig_meta.get("source_mask_id") or mask_id)
        if sel_ids is not None:
            sel_set = set(str(s) for s in sel_ids)
            cached_st = (_ALPHA_SEL_CACHE.get(src_mid) or {}).get("streets")
            if not cached_st and (area_dir / "roads.geojson").is_file():
                bounds_val = coords_meta.get("bounds")
                if not bounds_val and (area_dir / "area.json").is_file():
                    try:
                        bounds_val = json.loads((area_dir / "area.json").read_text(encoding="utf-8")).get("bounds")
                    except Exception:
                        bounds_val = None
                if bounds_val:
                    try:
                        from app import alpha_selector as ASEL
                        cached_st = ASEL._load_osm_streets(area_dir, bounds_val)
                    except Exception:
                        cached_st = None
            if cached_st:
                osm_polys_px = [
                    {
                        "highway": str(st.get("highway") or ""),
                        "pts": [(float(p[0]) * (W - 1), float(p[1]) * (H - 1)) for p in seg],
                    }
                    for st in cached_st
                    if str(st.get("id")) in sel_set
                    for seg in (st.get("segments") or [])
                    if len(seg) >= 2
                ]
        if osm_polys_px is None:
            gj_p = area_dir / "roads.geojson"
            if gj_p.is_file():
                bounds_val = coords_meta.get("bounds")
                if not bounds_val and (area_dir / "area.json").is_file():
                    try:
                        bounds_val = json.loads((area_dir / "area.json").read_text(encoding="utf-8")).get("bounds")
                    except Exception:
                        bounds_val = None
                if bounds_val:
                    try:
                        osm_polys_px = AE.osm_geojson_to_polylines_px(gj_p, bounds_val, (H, W))
                    except Exception:
                        osm_polys_px = None

    wm_path = orig_meta.get("water_mask_path")
    water_mask = RB.load_water_mask_for_path(orig_path, (H, W), extra_paths=[wm_path] if wm_path else None)

    updated_bool, report = AE.regenerate_alpha_region(
        gray,
        rect,
        mpp,
        technique=technique,
        street_rgb=street_rgb,
        sat_rgb=sat_rgb,
        osm_polylines_px=osm_polys_px,
        water_mask=water_mask,
    )

    image_id = uuid.uuid4().hex[:12]
    out_path = UPLOADS / f"{image_id}.png"
    Image.fromarray((updated_bool.astype(np.uint8) * 255), mode="L").save(out_path)

    wm_dst = None
    if wm_path and Path(wm_path).is_file():
        wm_dst = UPLOADS / f"{image_id}_water_mask.png"
        shutil.copyfile(wm_path, wm_dst)

    new_meta = {
        **orig_meta,
        "source_mask_id": orig_meta.get("source_mask_id") or mask_id,
        "road_px": int(updated_bool.sum()),
        "last_region_regen": report,
    }
    if wm_dst is not None:
        new_meta["water_mask_path"] = str(wm_dst)
    raw_stem = Path(orig_rec.get("name") or "alpha.png").stem
    base_name = raw_stem[:-6] if raw_stem.endswith("_fixed") else raw_stem
    name = f"{base_name}_fixed.png"
    mem.add_image(image_id, "gen_mask", name, out_path, W, H, I.sha256_file(out_path), new_meta)
    mask_obj = {
        "id": image_id,
        "role": "gen_mask",
        "name": name,
        "width": W,
        "height": H,
        "url": f"/api/image/{image_id}",
        "road_px": int(updated_bool.sum()),
        "coords": new_meta.get("coords"),
        "source_mask_id": new_meta.get("source_mask_id"),
        "selected_street_ids": new_meta.get("selected_street_ids"),
        "selected_island_ids": new_meta.get("selected_island_ids"),
    }
    return {"ok": True, "mask": mask_obj, "report": report}


@app.post("/api/coords/cancel/{jid}")
def coords_cancel(jid: str):
    from app import coords as CO
    return {"ok": CO.cancel(jid)}


@app.get("/api/coords/analysis/{key}")
def coords_analysis(key: str):
    """
    An area's satellite analysis (app/sat_analysis.py): running (tiles done of all, each
    done tile's confidence, the time left) or done (its summary and tiles), or none yet.
    """
    from app import sat_analysis as SA
    if not re.fullmatch(r"[0-9a-f]{12}", key):
        raise HTTPException(404, "unknown area")
    r = SA.state(key)
    disk = COORDS / key / "analysis" / "tiles.json"
    if r is None or (r["state"] == "done" and disk.exists()):
        if disk.exists():
            d = json.loads(disk.read_text())
            return {"state": "done", "summary": d["summary"], "done": len(d["tiles"]), "total": len(d["tiles"]),
                    "grid": [{k: t[k] for k in ("id", "core", "row", "col")} for t in d["tiles"]],
                    "tiles": {t["id"]: {k: t.get(k) for k in ("state", "confidence", "confidence_marks", "reasons",
                                                              "reasons_marks", "counts")} for t in d["tiles"]}}
        return {"state": "none"}
    snap = prog.of(r["job"]) or {}
    return {"state": r["state"], "done": r["done"], "total": r["total"], "grid": r.get("grid", []),
            "tiles": r["tiles"], "error": r["error"], "summary": r["summary"],
            "stage": snap.get("stage"), "progress": snap.get("done"), "left": snap.get("left"), "elapsed": snap.get("elapsed")}


@app.post("/api/coords/analyse/{key}")
def coords_analyse(key: str, specialized_workers: bool = False):
    """The satellite analysis of an area again (or for the first time)."""
    from app import sat_analysis as SA
    folder = COORDS / key
    if not re.fullmatch(r"[0-9a-f]{12}", key) or not (folder / "area.json").exists():
        raise HTTPException(404, "unknown area")
    area = json.loads((folder / "area.json").read_text())
    area["specialized_workers"] = bool(specialized_workers)
    if not (folder / "alpha.png").exists():
        raise HTTPException(409, "make the area's alpha first")
    return {"job": SA.start(folder, area)}


# ------------------------------------------------------------------ the dataset
# What an area's satellite analysis found, kept as training examples when asked (Save to
# the dataset, on the satellite card): the kinds ticked, saved in the background
# (app/dataset.py), each kind's progress shown at the bottom right of the page.
DATASET = WORK / "dataset"


def _area_of(key):
    folder = COORDS / key
    if not re.fullmatch(r"[0-9a-f]{12}", key or "") or not (folder / "area.json").exists():
        raise HTTPException(404, "unknown area")
    return folder, json.loads((folder / "area.json").read_text())


@app.get("/api/dataset/categories/{key}")
def dataset_categories(key: str):
    """What an area's analysis can give the dataset (each kind: how many here, how many kept already)."""
    from app import dataset as DS
    folder, area = _area_of(key)
    cats = DS.categories(DATASET, folder)
    if not cats:
        raise HTTPException(409, "the satellite analysis of this area is not done yet")
    return {"key": key, "bounds": area.get("bounds"), "categories": cats, "folder": str(DATASET)}


@app.post("/api/dataset/save")
def dataset_save(payload: dict):
    """Save an area's chosen kinds (payload "kinds") to the dataset, in the background: the job."""
    from app import dataset as DS
    folder, area = _area_of(payload.get("key"))
    have = {c["id"] for c in DS.categories(DATASET, folder)}
    if not have:
        raise HTTPException(409, "the satellite analysis of this area is not done yet")
    order = [k for k, _ in DS.KINDS] + [DS.ROAD]
    kinds = [k for k in order if k in set(payload.get("kinds") or []) and k in have]
    if not kinds:
        raise HTTPException(400, "tick at least one kind to save")
    b = area.get("bounds") or []
    title = (f"Area {folder.name} ({b[0]:.5f} to {b[1]:.5f}, {b[3]:.5f} to {b[2]:.5f})" if len(b) == 4
             else f"Area {folder.name}")
    mem.record("dataset_save", f"saving {', '.join(kinds)} of area {folder.name} to the dataset",
               {"key": folder.name, "kinds": kinds})
    return DS.start(DATASET, folder, area, kinds, title)


@app.get("/api/dataset/jobs")
def dataset_jobs():
    from app import dataset as DS
    return {"jobs": DS.jobs()}


@app.post("/api/dataset/cancel/{jid}")
def dataset_cancel(jid: str):
    from app import dataset as DS
    j = DS.cancel(jid)
    if j is None:
        raise HTTPException(404, "no such job")
    return j


@app.post("/api/dataset/dismiss/{jid}")
def dataset_dismiss(jid: str):
    from app import dataset as DS
    return {"ok": DS.dismiss(jid)}


@app.post("/api/coords/place-decals")
def coords_place_decals(payload: dict):
    """
    Place decals from the satellite analysis (app/observed.py): in the tiles it rated
    at or above payload "threshold" (%), the crossings, stop lines, give way lines,
    cyclist crossings and arrows it saw, where it saw them; below, the rules (that tile
    only). "fill": the rules also lay what the satellite did not see in its tiles. "on"
    false: the rules alone again. Kept with the generation, so laying its decals again
    (Update decals, Update 2D texture) keeps to it. A road marking preset the layers
    lack is added for what the satellite saw (and laid only from it).
    """
    from app import observed as OBS
    gid = payload.get("generation")
    art = mem.artifact(f"{gid}_map")
    if not art or not mem.artifact(f"{gid}_result"):
        raise HTTPException(400, "unknown generation: run Generate texture first")
    coords = _mask_coords(art)
    if not coords:
        raise HTTPException(409, "this texture was not made from coordinates: Place decals reads the satellite of its area")
    key = coords["key"]
    if OBS.load_analysis(COORDS / key) is None:
        raise HTTPException(409, "the satellite analysis of this area has not finished")
    old = OBS.load_settings(ARTIFACTS, gid) or {}
    layers = _layers_checked(payload["layers"] if isinstance(payload.get("layers"), list) else _decal_layers())
    have = {L["preset"] for L in layers if L.get("preset")}
    # presets added for the satellite before, still there: still the satellite's alone
    only = [p for p in old.get("satellite_only") or [] if p in have]
    added = []
    if payload.get("on", True):
        for p in OBS.SEEN:
            if p not in have:
                layers.append(RM.new_layer(p))
                added.append(p)
        if added:
            DECALS.mkdir(parents=True, exist_ok=True)
            _write_json(DECALS / "layers.json", layers)
    st = OBS.check_settings(dict(payload, key=key, satellite_only=only + added))
    _write_json(OBS.settings_path(ARTIFACTS, gid), st)
    base_rec = mem.image(art["meta"].get("base_mask") or art["meta"]["mask"])
    area = LN.area_check(payload["mark_area"] if "mark_area" in payload else _load_area(base_rec))
    # the lane lines: each street's lanes as the satellite shows them, among the Lanes tool's choices
    # (yours win), then the streets whose lanes changed laid again
    saved = LN.picks_list(_load_lanes(base_rec))
    lane_rep, sat_picks = None, []
    streets_art = mem.artifact(f"{gid}_streets")
    if st["on"] and streets_art and Path(streets_art["path"]).exists():
        dashes = art["meta"].get("dashes") or {}
        cfg = dict(dashes.get("marks") or RM.legacy_config(9.0, 0.6, 0.15, None, 2.0))
        cfg.update({k: v for k, v in (_marks_overrides(payload.get("marks")) or {}).items() if v})
        rec = mem.image(art["meta"]["mask"])
        sat_picks, lane_rep = OBS.read_lanes(json.loads(Path(streets_art["path"]).read_text()).get("streets") or [],
                                             OBS.load_analysis(COORDS / key), float(art["meta"]["scale"]),
                                             (int(rec["height"]), int(rec["width"])), cfg, st["threshold"], st["fill"])
    picks = OBS.merge_picks(saved, sat_picks)
    lanes_moved = None
    if picks != saved:
        path = ARTIFACTS / f"{_lanes_key(base_rec)}.json"
        _write_json(path, picks)
        mem.add_artifact(_lanes_key(base_rec), "lane_picks", path, {"mask": base_rec["id"], "picks": len(picks)})
    lanes_art = mem.artifact(f"{gid}_lanes")
    if lanes_art and Path(lanes_art["path"]).exists() and LN.picks_list((lanes_art["meta"] or {}).get("picks")) != picks:
        out = _lanes_repaint({"generation": gid, "lane_picks": picks, "mark_area": area})
        lanes_moved = {"streets": len(out["changed"]), "seconds": out["seconds"]}
    res = _lay_decals(gid, layers, "painted" if payload.get("mode") == "painted" else "separate",
                      int(payload.get("seed", 7)), area, True, _marks_overrides(payload.get("marks")))
    mem.record("place_decals_satellite",
               f"decals from the satellite: {(res.get('observed') or {}).get('laid', 0)} seen, threshold {st['threshold']}%"
               if st["on"] else "decals by the rules alone", {"generation": gid, "settings": st, "added": added,
                                                            "lanes": lane_rep and {k: v for k, v in lane_rep.items() if k != "streets"}})
    return dict(res, settings=st, added=added, decal_layers=layers, lane_picks=picks, lanes=lane_rep,
                lanes_read_moved=lanes_moved)


@app.get("/api/coords/placed/{gid}")
def coords_placed_picture(gid: str):
    """
    The decals laid on a generation made from coordinates, over its satellite: those
    the satellite saw in green, those the rules laid in amber, the tiles under the
    threshold shaded, and the lanes it read on each street it set (app/observed.py).
    """
    from app import observed as OBS
    art, dec = mem.artifact(f"{gid}_map"), mem.artifact(f"{gid}_decals")
    coords = _mask_coords(art) if art else None
    if not coords or not dec or not Path(dec["path"]).exists():
        raise HTTPException(404, "no decals laid on a texture made from coordinates")
    folder = COORDS / coords["key"]
    out = ARTIFACTS / f"gen_{gid}_placed.jpg"
    if out.exists() and out.stat().st_mtime >= Path(dec["path"]).stat().st_mtime:
        return FileResponse(out)
    sat = Image.open(folder / "satellite.png").convert("RGB")
    k = min(1.0, 1600 / max(sat.size))
    im = sat.resize((max(1, round(sat.width * k)), max(1, round(sat.height * k))), Image.LANCZOS)
    st = (dec["meta"] or {}).get("observed") or {}
    an = OBS.load_analysis(folder)
    over = Image.new("RGBA", im.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(over)
    if an and st:
        for t in an["tiles"].values():
            c = t.get("confidence_marks", t.get("confidence"))
            if c is not None and c < st.get("threshold", OBS.THRESHOLD):
                x0, y0, x1, y1 = (v * k for v in t["core"])
                d.rectangle([x0, y0, x1, y1], fill=(220, 60, 40, 60), outline=(220, 60, 40, 160))
    im = Image.alpha_composite(im.convert("RGBA"), over).convert("RGB")
    d = ImageDraw.Draw(im)
    mpp = float(art["meta"]["scale"])
    W = mem.image(art["meta"]["mask"])["width"]
    km = k * sat.width / max(1, W)                       # picture pixels per mask pixel
    for q in json.loads(Path(dec["path"]).read_text()).get("placements") or []:
        if not q.get("rm"):
            continue
        c = DC._corners(q, mpp) * km
        col = (60, 230, 90) if q.get("source") == "satellite" else (255, 170, 30)
        d.polygon([tuple(v) for v in c], outline=col, width=2)
        if q.get("rm") in ("S", "L", "R", "SL", "SR", "LR", "SLR") and km * q["h_m"] / mpp >= 10:
            # an arrow: a tick at its head
            hx, hy = q["x"] + q["ux"] * q["h_m"] / mpp / 2, q["y"] + q["uy"] * q["h_m"] / mpp / 2
            d.ellipse([hx * km - 2, hy * km - 2, hx * km + 2, hy * km + 2], fill=col)
    # the lanes the satellite read: on each street it set, how many (cyan)
    from app import sat_analysis as SA
    font = SA._font(14)
    for q in LN.picks_list(_load_lanes(mem.image(art["meta"].get("base_mask") or art["meta"]["mask"]))):
        if q.get("src") != "satellite":
            continue
        for t in q.get("trace") or []:                           # the lines as traced, where they are painted
            d.line([(x * km, y * km) for x, y in t["pts"]], fill=(90, 220, 255), width=1)
        a, b = q["sides"]
        t = f"{a} + {b} lanes" if a + b else "no lines"
        x, y = q["pt"][0] * km, q["pt"][1] * km
        w_ = d.textlength(t, font=font)
        d.rectangle([x - w_ / 2 - 4, y - 10, x + w_ / 2 + 4, y + 10], fill=(10, 30, 40))
        d.text((x - w_ / 2, y - 8), t, font=font, fill=(90, 220, 255))
    im.save(out, quality=88)
    return FileResponse(out)


@app.get("/api/coords/place-decals/{gid}")
def coords_place_decals_settings(gid: str):
    """A generation's Place decals settings (none: the rules alone)."""
    from app import observed as OBS
    return {"settings": OBS.load_settings(ARTIFACTS, gid)}


@app.get("/api/coords/area/{key}/{name}")
def coords_file(key: str, name: str):
    """An area's picture: satellite, street, alpha, sea, water_mask, check, overlay, terrain, cliffs."""
    files = {"satellite": "satellite_preview.jpg", "street": "street_preview.png", "alpha": "alpha_preview.png",
             "street_low": "street_low_preview.png",
             "check": "check_preview.jpg", "overlay": "overlay.png", "satellite_full": "satellite.png",
             "street_full": "street.png", "alpha_full": "alpha.png", "buildings": "buildings_preview.png",
             "sea": "water_preview.png", "water_mask": "water_mask.png",
             "terrain": "terrain_preview.png", "cliffs": "cliffs_preview.png",
             "findings": "analysis/findings_preview.jpg", "confidence": "analysis/confidence_preview.jpg"}
    if not re.fullmatch(r"[0-9a-f]{12}", key) or name not in files:
        raise HTTPException(404, "unknown file")
    folder = COORDS / key
    path = folder / files[name]
    if not path.is_file() and name in ("sea", "water_mask") and (folder / "street.png").is_file():
        # On-demand sea mask generation for previously downloaded areas
        try:
            from scipy import ndimage as _ndi
            from app import road_brain as _RB
            s_arr = np.asarray(Image.open(folder / "street.png").convert("RGB"))
            wm = _RB.detect_water_mask(s_arr, mpp=0.5)
            if wm.any():
                Image.fromarray((wm * 255).astype(np.uint8), "L").save(folder / "water_mask.png", compress_level=1)
                prev_arr = (s_arr.astype(np.float32) * 0.35).astype(np.uint8)
                prev_arr[wm] = [26, 178, 224]
                w_edge = wm ^ _ndi.binary_erosion(wm, structure=np.ones((3, 3), bool))
                prev_arr[w_edge] = [135, 245, 255]
                prev_im = Image.fromarray(prev_arr, "RGB")
                if max(prev_im.size) > 1600:
                    prev_im.thumbnail((1600, 1600), Image.BILINEAR)
                prev_im.save(folder / "water_preview.png", compress_level=1)
        except Exception:
            pass
    if not path.is_file():
        raise HTTPException(404, "not made yet")
    return FileResponse(path)



def _port_in_use(port):
    import socket
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sck:
        return sck.connect_ex(("127.0.0.1", port)) == 0


def _running_version(port):
    import json as _json, urllib.request
    try:
        with urllib.request.urlopen("http://127.0.0.1:%d/api/health" % port, timeout=2) as r:
            return _json.loads(r.read().decode()).get("version") or "an older version (no version number)"
    except Exception:
        return None


# Large road projects persist bounded coordinate/alpha patches and Active Area layers.
from app import large_areas as LA

def _large_mask_record(path,mpp,project,patch):
    image_id=uuid.uuid4().hex[:12];path=Path(path);w,h=I.size_of(path)
    meta={'pair':'','road_px':I.road_pixels(path),'large_area':{'project':project,'patch':patch,'mpp':mpp}}
    mem.add_image(image_id,'gen_mask',path.name,path,w,h,I.sha256_file(path),meta)
    return {'id':image_id,'role':'gen_mask','name':path.name,'width':w,'height':h,'url':f'/api/image/{image_id}',**meta}

def _large_artifact(url):
    from urllib.parse import urlsplit
    aid=urlsplit(url).path.removeprefix('/api/download/')
    if '/' in aid:raise ValueError('Invalid model artifact')
    result=mem.artifact(aid)
    if not result:raise ValueError('Model artifact is unavailable')
    return result['path']

def _large_generate(payload):
    payload=dict(payload);layers=payload.pop('_area_layers',None);mode=payload.pop('_area_decal_mode','separate')
    result=generate(payload)
    if layers:apply_decals({'generation':result['id'],'layers':layers,'mode':mode,'seed':payload.get('seed',7),'mark_area':payload.get('mark_area'),'marks':payload.get('marks')})
    return result


_large_service=LA.Service(WORK/'large_areas',mem.image,_large_mask_record,COORDS,_coords_register,_large_generate,export3d,_large_artifact)
LA.mount(app,_large_service)

from app import imported_scene as ISC
ISC.register(app,WORK,OBJECTS,_building_lock,_object_meta,mem)
from app import baked_ert as BAKED_ERT
BAKED_ERT.register(app,WORK,OBJECTS,_building_lock,_object_meta)
from starlette.concurrency import run_in_threadpool

# Smart cleanup (app/cleanup.py): automatically a minute after start and when the page reloads or
# closes (at most every ten minutes), and at once from the header button.
from app import cleanup as CLEAN
_cleanup_state = {"last_auto": 0.0, "running": threading.Lock()}


def _forget_removed_model(item):
    # a removed road model: its record goes too (building that 3D scene again makes both again)
    if item["category"] == "road_models":
        gid = item["path"].stem[len("gen_"):]
        rec = mem.artifact(f"{gid}_glb")
        if rec and not Path(rec["path"]).exists():
            mem.delete_artifact(f"{gid}_glb")


def _run_cleanup(mode="auto", dry_run=False):
    if not _cleanup_state["running"].acquire(blocking=False):
        return {"busy": True, "bytes": 0, "categories": {}, "errors": []}
    try:
        with _building_lock:
            return CLEAN.run(WORK, OBJECTS, mode, getattr(app.state, "purge_imported_scene", None), dry_run,
                             removed=_forget_removed_model)
    finally:
        _cleanup_state["running"].release()


@app.post("/api/cleanup")
async def cleanup_workspace(request: Request):
    # the page sends its reload/close request as a beacon (plain text), the button as JSON
    try:
        payload = json.loads((await request.body()) or b"{}")
    except ValueError:
        payload = {}
    payload = payload if isinstance(payload, dict) else {}
    return await run_in_threadpool(_cleanup_request, payload)


def _cleanup_request(payload):
    mode = "manual" if payload.get("mode") == "manual" else "auto"
    if mode == "auto" and not payload.get("dry_run"):
        if time.time() - _cleanup_state["last_auto"] < 600:
            return {"skipped": True, "bytes": 0, "categories": {}, "errors": []}
        _cleanup_state["last_auto"] = time.time()
        threading.Thread(target=_run_cleanup, args=("auto",), daemon=True).start()   # page is closing: answer at once
        return {"started": True, "bytes": 0, "categories": {}, "errors": []}
    try:
        return _run_cleanup(mode, bool(payload.get("dry_run")))
    except OSError as e:
        raise HTTPException(500, str(e))


def _cleanup_after_start():
    def later():
        time.sleep(60)
        _cleanup_state["last_auto"] = time.time()
        try:
            _run_cleanup("auto")
        except Exception as e:  # never stop the server for a cleanup
            print("cleanup:", e)
    if os.environ.get("RTA_NO_AUTO_CLEANUP") != "1":
        threading.Thread(target=later, daemon=True).start()


app.router.add_event_handler("startup", _cleanup_after_start)

import atexit
from app import session_trash as SESSION_TRASH


def _purge_session_trash_on_exit():
    try:
        SESSION_TRASH.purge_all(WORK, OBJECTS, clear_legacy_removed=False)
    except Exception as e:
        print("session_trash purge:", e)


def _sweep_stale_session_trash_on_start():
    # Remove any leftover session-trash from a previous session that terminated abruptly
    try:
        if SESSION_TRASH.trash_dir(WORK).exists():
            SESSION_TRASH.purge_all(WORK, OBJECTS, clear_legacy_removed=False)
    except Exception as e:
        print("session_trash startup sweep:", e)


def _stop_background_jobs_on_exit():
    try:
        _large_service.stop_all()
    except Exception as e:
        print("large_areas shutdown:", e)


app.router.add_event_handler("startup", _sweep_stale_session_trash_on_start)
app.router.add_event_handler("shutdown", _purge_session_trash_on_exit)
app.router.add_event_handler("shutdown", _stop_background_jobs_on_exit)
atexit.register(_purge_session_trash_on_exit)


@app.get("/api/session-trash")
def list_session_trash(scene_id: str = None):
    entries = SESSION_TRASH.list_entries(WORK, scene_id=scene_id)
    return {
        "entries": [
            {
                "id": e.get("id"),
                "kind": e.get("kind"),
                "name": e.get("name"),
                "scene_id": e.get("scene_id"),
                "deleted_at": e.get("deleted_at"),
            }
            for e in entries
        ],
        "count": len(entries),
        "bytes": SESSION_TRASH.trash_size_bytes(WORK),
    }


@app.post("/api/session-trash/undo")
def undo_session_trash(payload: dict = None):
    payload = payload if isinstance(payload, dict) else {}
    entry_id = payload.get("entry_id")
    kinds = payload.get("kinds")
    if isinstance(kinds, list):
        kinds = tuple(str(k) for k in kinds)
    else:
        kinds = ("object", "building")
    with _building_lock:
        entry = SESSION_TRASH.pop_entry(WORK, entry_id=entry_id, kinds=kinds)
        if entry is None:
            raise HTTPException(404, "No deleted object or building left to restore.")
        kind = entry.get("kind")
        if kind == "object":
            oid = _safe_id(entry.get("object_id") or "")
            if not SESSION_TRASH.restore_path(WORK, entry.get("payload_path"), OBJECTS / oid):
                raise HTTPException(410, "Deleted object files are no longer available in session trash.")
            if entry.get("package") and entry.get("package_slot") and _package(entry["package"]) is not None:
                pk = _package(entry["package"])
                if not any(sl.get("object") == oid for sl in pk.get("slots") or []):
                    pk.setdefault("slots", []).append(entry["package_slot"])
                    _save_package(entry["package"], pk)
            return {"ok": True, "kind": "object", "id": oid, "name": entry.get("name") or oid}
        if kind == "building":
            bid = _safe_id(entry.get("building_id") or "")
            if not SESSION_TRASH.restore_path(WORK, entry.get("payload_path"), BUILDINGS / ("%s.json" % bid)):
                raise HTTPException(410, "Deleted building file is no longer available in session trash.")
            return {"ok": True, "kind": "building", "id": bid, "name": entry.get("name") or bid}
        raise HTTPException(400, f"Use the scene restore endpoint for {kind}.")


@app.post("/api/session-trash/clear")
def clear_session_trash():
    with _building_lock:
        res = SESSION_TRASH.purge_all(WORK, OBJECTS, clear_legacy_removed=False)
    return {"ok": True, **res}
from app import layout_surfaces as LS
LS.register(app,WORK,OBJECTS,_building_lock,_object_meta)
from app import object_materials as OM
OM.register(app,WORK,OBJECTS,_building_lock,_object_meta)
from app import geometry_edits as GE
GE.register(app,WORK,OBJECTS,_building_lock,_object_meta)
from app import original_slots as OS
OS.register(app,WORK,OBJECTS,_building_lock,_object_meta)
from app import original_slots as OS
OS.register(app,WORK,OBJECTS,_building_lock,_object_meta)
from app import html_projects as HP
HP.register(app,WORK,ROOT/'ui')
from app import layout_geometry as LG
LG.register(app,WORK)
from app import traffic_store as TS
TS.register(app,WORK)
from app import foliage_lod as FL
FL.register(app,OBJECTS,_object_meta,lambda oid,meta:_write_json(OBJECTS/oid/'meta.json',meta),_safe_id,_building_lock)
from app import scene_plants as SP
SP.register(app,WORK,mem,_object_meta,lambda raw:_scatter_for_export(raw,parts=False))
from app import site_assets as SITE
SITE.register(app, OBJECTS, mem)
from app import web_publish as WP
WP.register(app,WORK)
from app import neural_render as NR
NR.register(app)
from app import exported_materials as EM
EM.register(app, ROOT / "exported_materials")
from app import about as ABOUT
ABOUT.register(app, ROOT, WORK, VERSION)
# The Agent tab (ui/agent/): project tabs, the chat tree, templates, renders, the code index it learns from
from app import agent as AGENT
AGENT.register(app, ROOT, WORK)
from app import model_export as MEX
MEX.register(app, WORK)

@app.middleware("http")
async def _no_cache_ui_code(request: Request, call_next):
    resp = await call_next(request)
    p = request.url.path.lower()
    if p == "/" or p.endswith((".js", ".css", ".html")):
        resp.headers["Cache-Control"] = "no-store"
    return resp


app.mount("/", StaticFiles(directory=ROOT / "ui", html=True), name="ui")


if __name__ == "__main__":
    import sys
    import uvicorn
    if _port_in_use(8765):
        other = _running_version(8765)
        print("")
        print("  !! Port 8765 is already in use, so this server cannot start.")
        if other:
            print("  !! Another Road Texture Agent is already running there: version %s." % other)
            print("  !! Your browser is talking to THAT one, which is why you may see an old page.")
        else:
            print("  !! Another program is using it.")
        print("  !! Close every other server window (or restart the computer), then start this one again.")
        print("  !! This one is version %s, in %s" % (VERSION, ROOT))
        print("")
        input("  Press Enter to close this window...")
        sys.exit(1)
    # the speed-up files of the session before go, and from now on those unused for an hour
    # (app/caches.py); only once this server is the one running (not a second copy)
    from app import caches as CA
    _n, _freed = CA.release(ARTIFACTS)
    _freed += CA.clear_leftovers(ARTIFACTS)
    if _freed:
        print("  Freed %s: the speed-up files of the textures of the last session." % CA.size_text(_freed))
    CA.start_sweeper(ARTIFACTS)
    print("Road Texture Agent %s: http://127.0.0.1:8765" % VERSION)
    uvicorn.run(app, host="127.0.0.1", port=8765, log_level="warning")
