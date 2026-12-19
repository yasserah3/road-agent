"""Sentence -> textured GLB with the built-in agent: script (recipes) -> Sculta -> lint -> UVs + textures."""
from __future__ import annotations

import json
import re
import time
import uuid
from pathlib import Path

from . import recipes, runtime
from .texturize import texturize


class NoRecipe(ValueError):
    pass


def out_dir(work: Path) -> Path:
    d = Path(work) / "agent" / "model3d" / "out"
    d.mkdir(parents=True, exist_ok=True)
    return d


def build_model(text: str, work: Path, progress=None) -> dict:
    say = progress or (lambda *_: None)
    spec, script, tex = recipes.build_script(text)
    if not spec["kind"]:
        names = ", ".join(o["name"] for o in recipes.known_objects())
        raise NoRecipe(f"The built-in agent has no recipe for that yet. It can build: {names}.")
    st = runtime.status()
    if not st["ready"]:
        raise runtime.ToolsMissing("The model tools are not installed: " + ", ".join(st["missing"]) + ". " + st["how"])
    t0 = time.time()
    mid = uuid.uuid4().hex[:12]
    folder = out_dir(work) / mid
    folder.mkdir(parents=True)
    sp, raw, final = folder / "model.sculta", folder / "model_plain.glb", folder / "model.glb"
    sp.write_text(script, "utf-8")
    sculta = runtime.sculta_path()
    say("Building the shapes", 0.15)
    rc, out = runtime.run([sculta, "eval", "--strict", "--scene", "--out", str(raw), str(sp)], timeout=120)
    if not out.startswith("OK"):
        raise RuntimeError("The modeling engine refused the script: " + out.strip()[:300])
    parts = len(re.findall(r"^- ", out, re.M))
    watertight = out.count("WT=ok") == parts
    say("Checking the model", 0.45)
    rc, lint_out = runtime.run([sculta, "lint", "--json", str(sp)], timeout=60)
    findings = []
    try:
        j = json.loads(lint_out[lint_out.index("{"):])
        findings = sorted({f.get("code", "?") for f in j.get("findings", [])})
    except (ValueError, KeyError):
        pass
    report = {}
    if tex:
        say("Drawing the textures", 0.6)
        keys = {a["key"] for a in tex.values()}
        texdir = runtime.ensure_textures(work, recipes.TEX_PHRASES, keys)
        say("Putting the textures on", 0.85)
        report = texturize(str(raw), str(final), tex, str(texdir))
    else:
        final.write_bytes(raw.read_bytes())
    return {"id": mid, "kind": spec["kind"], "name": recipes.RECIPE_NAMES[spec["kind"]], "glb": str(final), "script": str(sp),
            "spec": {k: spec[k] for k in ("kind", "dims", "count", "colors", "detail")},
            "parts": parts, "watertight": watertight, "lint": findings, "textured_parts": len(report),
            "ms": int((time.time() - t0) * 1000)}
