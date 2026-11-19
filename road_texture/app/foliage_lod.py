"""A plant's levels of detail, stored with the object.

The browser builds them (ui/foliage-lod.js: meshoptimizer for the simplified meshes, an
impostor atlas rendered from 8 directions at 2 heights) from the plant's source model, which
this module writes from the object's parts. Each level is a triangle list over a part's own
vertices, so only indices travel; the LOD file written here holds every level as its own
meshes ("LOD<level>_part_<part>", vertices compacted to the ones it uses) and the impostor card
("Impostor") with its atlas. The 3D tab and the HTML export draw the plant from that file
(ui/foliage-field.js).
"""
import base64
import io
import json
import uuid

import numpy as np
from PIL import Image

from app import model3d as M3
from app import objects as OB

MAX_LEVELS = 6
MAX_BYTES = 96 * 1048576


def _material(part, images, name):
    colour = [float(c) for c in part["colour"]][:4]
    colour += [1.0] * (4 - len(colour))
    material = {"name": name, "doubleSided": True,
                "pbrMetallicRoughness": {"baseColorFactor": colour, "metallicFactor": float(part.get("metallic") or 0.0),
                                         "roughnessFactor": float(part.get("roughness", 0.8))}}
    if part["image"] is not None and part["uv"] is not None:
        buf = io.BytesIO(); part["image"].save(buf, "PNG")
        material["pbrMetallicRoughness"]["baseColorTexture"] = {"index": M3._image_index(images, buf.getvalue(), "image/png")}
        if part["image"].mode == "RGBA":
            material["alphaMode"], material["alphaCutoff"] = "MASK", 0.5
    elif colour[3] < 1.0:
        material["alphaMode"] = "BLEND"
    return material


def _primitive(part, material, faces=None):
    """A part's mesh; with faces, only the vertices those faces use."""
    pos, uv = np.asarray(part["pos"], float), part["uv"] if part["image"] is not None else None
    normals = part.get("normals")
    if normals is None:
        normals = M3._vertex_normals(pos, np.asarray(part["faces"]))
    faces = np.asarray(part["faces"] if faces is None else faces, np.int64).reshape(-1, 3)
    used, inverse = np.unique(faces.reshape(-1), return_inverse=True)
    return {"positions": pos[used], "normals": np.asarray(normals)[used], "uv0": None if uv is None else np.asarray(uv)[used],
            "indices": inverse.reshape(-1, 3), "material": material}


def write_source(folder, path):
    """The plant as the browser simplifies it: one mesh per part, named part_<n>, in part order,
    every vertex kept in order (the levels' indices refer to them)."""
    parts = OB.load_saved(folder)
    images, materials, meshes = [], [], []
    for i, part in enumerate(parts):
        materials.append(_material(part, images, "part_%d" % i))
        pos = np.asarray(part["pos"], float)
        normals = part.get("normals")
        if normals is None:
            normals = M3._vertex_normals(pos, np.asarray(part["faces"]))
        meshes.append({"name": "part_%d" % i, "primitives": [{
            "positions": pos, "normals": np.asarray(normals), "indices": np.asarray(part["faces"], np.int64).reshape(-1, 3),
            "uv0": part["uv"] if part["image"] is not None else None, "material": i}]})
    temporary = path.with_suffix(".tmp")
    M3.write_glb_scene(temporary, meshes, materials, images)
    temporary.replace(path)
    return parts


def _indices(text, vertices):
    try:
        raw = base64.b64decode(text, validate=True)
    except Exception as error:
        raise ValueError("A level's triangles could not be read.") from error
    if len(raw) % 12:
        raise ValueError("A level's triangle list is incomplete.")
    index = np.frombuffer(raw, dtype="<u4").astype(np.int64)
    if index.size and index.max() >= vertices:
        raise ValueError("A level refers to vertices the plant does not have.")
    return index.reshape(-1, 3)


def _number(value, low, high, name):
    try:
        v = float(value)
    except (TypeError, ValueError) as error:
        raise ValueError(name + " must be a number.") from error
    if not np.isfinite(v) or v < low or v > high:
        raise ValueError("%s must be between %g and %g." % (name, low, high))
    return v


def save(folder, meta, data, atlas_bytes):
    """Write the LOD file from the levels and the atlas; the object's lod record."""
    if len(atlas_bytes) > 32 * 1048576:
        raise ValueError("The impostor image is too large.")
    try:
        atlas = Image.open(io.BytesIO(atlas_bytes))
        if atlas.format != "PNG" or atlas.width > 4096 or atlas.height > 4096:
            raise ValueError
        atlas = atlas.convert("RGBA")
    except Exception as error:
        raise ValueError("The impostor image must be a PNG up to 4096 pixels.") from error
    levels = data.get("levels")
    if not isinstance(levels, list) or not 1 <= len(levels) <= MAX_LEVELS:
        raise ValueError("Send 1 to %d levels." % MAX_LEVELS)
    imp = data.get("impostor") or {}
    impostor = {"frames": int(_number(imp.get("frames"), 1, 64, "Impostor views")),
                "elevations": [_number(e, -1.6, 1.6, "Impostor height") for e in (imp.get("elevations") or [0])][:4],
                "cols": int(_number(imp.get("cols"), 1, 16, "Atlas columns")), "rows": int(_number(imp.get("rows"), 1, 16, "Atlas rows")),
                "tile": int(_number(imp.get("tile"), 16, 1024, "Atlas tile")), "radius": _number(imp.get("radius"), 1e-3, 1e4, "Impostor size"),
                "center": [_number(v, -1e4, 1e4, "Impostor centre") for v in (imp.get("center") or [0, 0, 0])][:3],
                "alphaTest": _number(imp.get("alphaTest", 0.4), 0.01, 0.99, "Impostor cut-out")}
    if impostor["frames"] * len(impostor["elevations"]) > impostor["cols"] * impostor["rows"]:
        raise ValueError("The impostor atlas has fewer tiles than views.")
    distances = [_number(d, 0.1, 1e6, "A level distance") for d in data.get("distances") or []]
    if len(distances) != len(levels) + 1 or any(b <= a for a, b in zip(distances, distances[1:])):
        raise ValueError("Give one increasing distance for each level and one for the impostor.")
    parts = OB.load_saved(folder)
    images, materials, meshes, records = [], [], [], []
    for i, part in enumerate(parts):
        materials.append(_material(part, images, "part_%d" % i))
    for li, level in enumerate(levels):
        triangles = 0
        given = {}
        for lp in level.get("parts") or []:
            k = int(lp.get("part", -1))
            if not 0 <= k < len(parts) or k in given:
                raise ValueError("A level names a part the plant does not have.")
            given[k] = _indices(lp.get("indices", ""), len(parts[k]["pos"]))
        for k, faces in sorted(given.items()):
            if not len(faces):
                continue
            meshes.append({"name": "LOD%d_part_%d" % (li, k), "primitives": [_primitive(parts[k], k, faces)]})
            triangles += len(faces)
        if not triangles:
            raise ValueError("Level %d has no triangles." % li)
        records.append({"ratio": _number(level.get("ratio", 1), 0.001, 1, "A level's share"), "triangles": int(triangles),
                        "error": float(level.get("error") or 0), "method": str(level.get("method") or "")[:20]})
    # the impostor card: a unit square, turned to the camera by its shader
    buf = io.BytesIO(); atlas.save(buf, "PNG")
    materials.append({"name": "Plant impostor", "doubleSided": True, "alphaMode": "MASK", "alphaCutoff": impostor["alphaTest"],
                      "pbrMetallicRoughness": {"baseColorTexture": {"index": M3._image_index(images, buf.getvalue(), "image/png")},
                                               "metallicFactor": 0.0, "roughnessFactor": 1.0}})
    quad = np.array([[-.5, -.5, 0], [.5, -.5, 0], [.5, .5, 0], [-.5, .5, 0]], float)
    meshes.append({"name": "Impostor", "primitives": [{"positions": quad, "normals": np.tile([0, 0, 1.0], (4, 1)),
                                                       "uv0": np.array([[0, 1], [1, 1], [1, 0], [0, 0]], float),
                                                       "indices": np.array([[0, 1, 2], [0, 2, 3]]), "material": len(materials) - 1}]})
    path = folder / "foliage-lod.glb"
    temporary = path.with_suffix(".tmp")
    M3.write_glb_scene(temporary, meshes, materials, images)
    if temporary.stat().st_size > MAX_BYTES:
        temporary.unlink(missing_ok=True)
        raise ValueError("The levels are too large to store.")
    temporary.replace(path)
    (folder / "foliage-impostor.png").write_bytes(buf.getvalue())
    allp = np.vstack([p["pos"] for p in parts])
    lo, hi = allp.min(axis=0), allp.max(axis=0)
    return {"version": 1, "revision": uuid.uuid4().hex[:12], "levels": records, "distances": distances, "impostor": impostor,
            "source_revision": str(meta.get("content_revision") or ""),
            "height": round(float(hi[1] - lo[1]), 4), "radius": round(float(np.linalg.norm(hi - lo) / 2), 4),
            "original_triangles": int(sum(len(p["faces"]) for p in parts)), "bytes": path.stat().st_size}


def register(app, objects_dir, meta_for, write_meta, safe_id, lock):
    from fastapi import File, HTTPException, UploadFile
    from fastapi.responses import FileResponse

    def folder_of(oid):
        oid = safe_id(oid)
        meta = meta_for(oid)
        if not meta:
            raise HTTPException(404, "unknown object")
        return objects_dir / oid, meta

    @app.get("/api/objects/{oid}/foliage/source.glb")
    def foliage_source(oid: str):
        folder, meta = folder_of(oid)
        path = folder / ("foliage-source-%s.glb" % (meta.get("content_revision") or "0"))
        with lock:
            if not path.exists():
                for old in folder.glob("foliage-source-*.glb"):
                    old.unlink(missing_ok=True)
                write_source(folder, path)
        return FileResponse(path, media_type="model/gltf-binary", headers={"Cache-Control": "no-cache"})

    @app.post("/api/objects/{oid}/foliage-lod")
    async def save_lod(oid: str, atlas: UploadFile = File(...), data: UploadFile = File(...)):
        folder, meta = folder_of(oid)
        raw = await data.read(64 * 1048576 + 1)
        if len(raw) > 64 * 1048576:
            raise HTTPException(400, "The levels are too large to store.")
        try:
            payload = json.loads(raw)
            with lock:
                record = save(folder, meta, payload, await atlas.read(32 * 1048576 + 1))
                meta = meta_for(oid)
                meta["lod"] = record
                write_meta(oid, meta)
        except ValueError as error:
            raise HTTPException(400, str(error)) from error
        return {"id": oid, **meta}

    @app.post("/api/objects/{oid}/foliage-lod/distances")
    def lod_distances(oid: str, payload: dict):
        folder, meta = folder_of(oid)
        record = meta.get("lod")
        if not record:
            raise HTTPException(404, "This plant has no levels of detail yet.")
        try:
            distances = [_number(d, 0.1, 1e6, "A level distance") for d in payload.get("distances") or []]
        except ValueError as error:
            raise HTTPException(400, str(error)) from error
        if len(distances) != len(record["distances"]) or any(b <= a for a, b in zip(distances, distances[1:])):
            raise HTTPException(400, "Give one increasing distance for each level and one for the impostor.")
        record["distances"] = distances
        write_meta(oid, meta)
        return {"id": oid, **meta}

    @app.delete("/api/objects/{oid}/foliage-lod")
    def remove_lod(oid: str):
        folder, meta = folder_of(oid)
        meta.pop("lod", None)
        write_meta(oid, meta)
        for name in ("foliage-lod.glb", "foliage-impostor.png"):
            (folder / name).unlink(missing_ok=True)
        return {"id": oid, **meta}

    @app.get("/api/objects/{oid}/foliage-lod.glb")
    def lod_file(oid: str):
        folder, meta = folder_of(oid)
        path = folder / "foliage-lod.glb"
        if not meta.get("lod") or not path.exists():
            raise HTTPException(404, "This plant has no levels of detail yet.")
        return FileResponse(path, media_type="model/gltf-binary")
