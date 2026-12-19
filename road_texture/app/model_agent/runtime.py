"""Finding and running the tools of the model agent: Sculta (the modeling engine) and Node (for the textures)."""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
PROJECT = HERE.parents[1]                      # road_texture/
TOOLS = PROJECT / "tools" / "model_agent"       # package.json + node_modules (npm install)
PAINT = PROJECT / "ui" / "agent"                # the texture generator the browser also uses
NEEDED = ("paint/pattern.js", "paint/noise.js", "paint/colour.js", "lexicon.js")
WIN = os.name == "nt"


class ToolsMissing(RuntimeError):
    pass


def _bin(name: str) -> str | None:
    local = TOOLS / "node_modules" / ".bin" / (name + (".cmd" if WIN else ""))
    if local.exists():
        return str(local)
    return shutil.which(name)


def sculta_path() -> str | None:
    return os.environ.get("RTA_SCULTA") or _bin("sculta")


def node_path() -> str | None:
    return os.environ.get("RTA_NODE") or shutil.which("node")


def canvas_ready() -> bool:
    return (TOOLS / "node_modules" / "@napi-rs" / "canvas").exists()


def status() -> dict:
    missing = []
    if not node_path():
        missing.append("Node.js (nodejs.org)")
    if not sculta_path():
        missing.append("the Sculta modeling engine")
    if not canvas_ready():
        missing.append("the texture canvas")
    return {"ready": not missing, "missing": missing, "node": bool(node_path()), "sculta": bool(sculta_path()), "canvas": canvas_ready(),
            "how": "In a terminal: cd road_texture/tools/model_agent && npm install   (or press “Install tools” in the model source window)."}


def install(timeout: int = 420) -> dict:
    npm = shutil.which("npm")
    if not npm:
        return {"ok": False, "text": "npm was not found: install Node.js from nodejs.org first."}
    p = subprocess.run([npm, "install", "--no-audit", "--no-fund"], cwd=str(TOOLS), capture_output=True, text=True, timeout=timeout)
    return {"ok": p.returncode == 0, "text": (p.stdout + p.stderr).strip()[-600:] or "Done.", "status": status()}


def run(cmd: list[str], timeout: int = 120, cwd: str | None = None, env: dict | None = None) -> tuple[int, str]:
    p = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, cwd=cwd, env={**os.environ, **(env or {})})
    return p.returncode, (p.stdout or "") + (p.stderr or "")


def ensure_textures(work: Path, phrases: dict[str, str], keys: set[str]) -> Path:
    """Draw the textures in `keys` (once; again when pattern.js changes) with the program's own generator."""
    base = Path(work) / "agent" / "model3d" / "texgen"
    out = Path(work) / "agent" / "model3d" / "textures"
    stamp = max((PAINT / n).stat().st_mtime for n in NEEDED)
    sig = out / "_signature.json"
    done = {}
    try:
        done = json.loads(sig.read_text("utf-8"))
    except (OSError, ValueError):
        pass
    fresh = done.get("stamp") == stamp
    todo = {k: phrases[k] for k in keys if not (fresh and all((out / f"{k}_{c}.png").exists() and done.get("phrases", {}).get(k) == phrases[k] for c in ("color", "normal", "rough")))}
    if not todo:
        return out
    node = node_path()
    if not node or not canvas_ready():
        raise ToolsMissing("Textures need Node.js and the texture canvas (npm install in road_texture/tools/model_agent).")
    # a private copy laid out as the generator expects, marked as ES modules (the browser files stay untouched)
    for n in NEEDED:
        dst = base / "agent" / n
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(PAINT / n, dst)
    shutil.copyfile(HERE / "make.mjs", base / "make.mjs")
    (base / "package.json").write_text('{"type":"module"}', "utf-8")
    out.mkdir(parents=True, exist_ok=True)
    (base / "phrases.json").write_text(json.dumps(todo), "utf-8")
    rc, text = run([node, "make.mjs", "phrases.json", str(out)], timeout=180, cwd=str(base), env={"MODEL_AGENT_TOOLS": str(TOOLS)})
    if rc != 0:
        raise RuntimeError("The texture generator failed: " + text.strip()[-300:])
    merged = {"stamp": stamp, "phrases": {**(done.get("phrases") if fresh else {}), **todo}}
    sig.write_text(json.dumps(merged), "utf-8")
    return out
