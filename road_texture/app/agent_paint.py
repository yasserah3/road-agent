"""Agent media phase 2: a texture the Agent drew becomes a material of the library.

POST /api/agent/paint/material  {name, maps: {base_color, normal, roughness, metallic?}: PNG data URLs or
base64, normal_convention: "opengl"}  →  {material}
The maps are saved the way the Object editor's own "New material" saves pictures
(`object_materials.material_images`), in `<workspace>/object-materials/<id>/`, so the material is used, listed
and removed like any other. Only the program's own page on this computer may call it.
"""
from __future__ import annotations

import base64
import binascii
import shutil
import uuid
from pathlib import Path

from fastapi import HTTPException, Request

from app import object_materials as OM

CHANNELS = ("base_color", "normal", "roughness", "metallic")
MAX_MAP_BYTES = 24 * 1024 * 1024


def _png(data) -> bytes:
    if not isinstance(data, str) or not data:
        raise ValueError("A map is missing.")
    if data.startswith("data:"):
        head, _, data = data.partition(",")
        if ";base64" not in head:
            raise ValueError("Maps must be base64 pictures.")
    try:
        raw = base64.b64decode(data, validate=True)
    except (binascii.Error, ValueError) as e:
        raise ValueError("A map is not a readable picture.") from e
    if len(raw) > MAX_MAP_BYTES:
        raise ValueError("A map is larger than 24 MB.")
    if not raw.startswith(b"\x89PNG"):
        raise ValueError("Maps must be PNG pictures.")
    return raw


def save_material(work: Path, body: dict) -> dict:
    maps = body.get("maps") if isinstance(body.get("maps"), dict) else {}
    if "base_color" not in maps:
        raise ValueError("The texture's colour picture is missing.")
    files, assignments = [], []
    for ch in CHANNELS:
        if ch not in maps:
            continue
        files.append(_png(maps[ch]))
        item = {"channel": ch, "tile": 1001}
        if ch == "normal":
            item["normal_convention"] = "directx" if body.get("normal_convention") == "directx" else "opengl"
        assignments.append(item)
    library = Path(work) / "object-materials"
    library.mkdir(parents=True, exist_ok=True)
    mid = uuid.uuid4().hex[:12]
    folder = library / mid
    folder.mkdir()
    try:
        meta = OM.material_images(folder, files, assignments, "standard")
        meta.update(
            id=mid,
            name=str(body.get("name") or "Drawn texture").strip()[:160] or "Drawn texture",
            kind="standard",
            input_channels=sorted(a["channel"] for a in assignments),
            thumb=f"/api/object-materials/{mid}/thumb",
            made_by="agent-paint",
            normal_convention="opengl" if "normal" in maps else None,
        )
        OM.save_json(folder / "material.json", meta)
    except Exception:
        shutil.rmtree(folder, ignore_errors=True)
        raise
    return {"material": meta}


def register(app, work: Path):
    def own_page_only(request):
        host = (request.headers.get("host") or "").lower()
        origin = (request.headers.get("origin") or "").lower()
        if origin and origin.split("://", 1)[-1] != host:
            raise HTTPException(403, "Only the program's own page can add materials.")
        client = request.client.host if request.client else ""
        if host.rsplit(":", 1)[0] not in ("127.0.0.1", "localhost", "[::1]") or client not in ("127.0.0.1", "::1", "localhost"):
            raise HTTPException(403, "Materials are added from the browser on the computer running Road Texture Agent.")

    @app.post("/api/agent/paint/material")
    async def agent_paint_material(req: Request):
        own_page_only(req)
        body = await req.json()
        try:
            return save_material(work, body if isinstance(body, dict) else {})
        except (ValueError, OSError) as e:
            raise HTTPException(400, str(e))
