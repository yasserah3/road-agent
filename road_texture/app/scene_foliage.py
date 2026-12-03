"""
Plants imported into an imported 3D scene (3D tab → Import → Foliage).

A file exported from another program (GLB, FBX or OBJ) holds plants where they stand: several
kinds of trees and bushes, each kind usually copied many times. Here:
  * each top-level object of the file is one plant (a tree of trunk and leaves stays together;
    a single wrapper node, as FBX conversions add, is looked through);
  * plants that are the same model (the same mesh data in the same arrangement) are one kind;
  * each kind becomes a plant of the library (leaf textures keep their alpha, metres, base at 0,
    footprint centred), which the Optimise plant window then gives levels of detail;
  * every copy keeps its exact place: position, turn about the up axis and scale, in the scene's
    coordinates (the file's units times the import scale, less the scene's origin).
The copies are drawn by the plant's instanced field (ui/plants-3d.js), which turns copies only
about the up axis with one scale: a copy tilted or stretched in the file is drawn upright with
its average scale (counted in "approximated").
"""
import hashlib
import json
import math
import re
import tempfile
import uuid
from pathlib import Path

import numpy as np

from app import native_glb as NG
from app import objects as OB

MAX_KINDS = 64
MAX_COPIES = 200000


def _source_glb(source, suffix, workdir):
    """The file as a GLB (FBX converted in Blender, OBJ through trimesh)."""
    if suffix == ".glb":
        return Path(source)
    if suffix == ".fbx":
        from app.layout_geometry import convert
        return Path(convert(source))
    if suffix == ".obj":
        import trimesh
        out = Path(workdir) / "source-obj.glb"
        out.write_bytes(trimesh.load(source, force="scene", process=False).export(file_type="glb"))
        return out
    raise ValueError("Choose a GLB, OBJ or FBX file.")


def _worlds(d):
    nodes, worlds, parents = d.get("nodes", []), {}, {}

    def walk(i, parent):
        worlds[i] = parent @ NG.matrix(nodes[i])
        for c in nodes[i].get("children", []):
            parents[c] = i
            walk(c, worlds[i])
    roots = d["scenes"][d.get("scene", 0)]["nodes"]
    for r in roots:
        walk(r, np.eye(4))
    return worlds, roots


def _subtree_meshes(d, i):
    nodes, out, stack = d["nodes"], [], [i]
    while stack:
        n = stack.pop()
        if "mesh" in nodes[n]:
            out.append(n)
        stack.extend(nodes[n].get("children", []))
    return sorted(out)


def plant_name(name):
    """A copy's name without its copy number: 'Oak.003', 'oak_12', 'Oak 2' -> 'Oak'."""
    base = re.sub(r"([._\s-]*\d+)+$", "", str(name or "")).strip(" ._-")
    return base[:80] or "Plant"


def find_plants(d, b):
    """The file's plants by kind: [{name, nodes, worlds: [root world matrices], representative}]."""
    nodes = d.get("nodes", [])
    worlds, roots = _worlds(d)
    start = list(roots)
    # look through wrappers: one node holding everything, with no mesh of its own
    while len(start) == 1 and "mesh" not in nodes[start[0]] and nodes[start[0]].get("children"):
        start = list(nodes[start[0]]["children"])
    mesh_hash = {}

    def mesh_key(m):
        if m not in mesh_hash:
            h = hashlib.sha1()
            for p in d["meshes"][m]["primitives"]:
                h.update(NG.accessor(d, b, p["attributes"]["POSITION"]).tobytes())
                if "indices" in p:
                    h.update(NG.accessor(d, b, p["indices"]).tobytes())
                h.update(str(p.get("material")).encode())
            mesh_hash[m] = h.hexdigest()
        return mesh_hash[m]

    kinds = {}
    for root in start:
        meshes = _subtree_meshes(d, root)
        if not meshes:
            continue
        W = worlds[root]
        inv = np.linalg.inv(W)
        sig = hashlib.sha1()
        for m in meshes:
            rel = np.round(inv @ worlds[m], 4) + 0.0                      # -0.0 -> 0.0
            sig.update(mesh_key(nodes[m]["mesh"]).encode())
            sig.update(rel.tobytes())
        key = sig.hexdigest()
        kind = kinds.setdefault(key, {"name": plant_name(nodes[root].get("name") or nodes[meshes[0]].get("name")),
                                      "nodes": meshes, "root": root, "worlds": []})
        kind["worlds"].append(W)
    out = list(kinds.values())
    if not out:
        raise ValueError("The file contains no plants (no mesh objects).")
    if len(out) > MAX_KINDS:
        raise ValueError(f"The file has {len(out)} different plant models; import at most {MAX_KINDS} kinds at a time.")
    if sum(len(k["worlds"]) for k in out) > MAX_COPIES:
        raise ValueError(f"The file has more than {MAX_COPIES:,} plants.")
    # names unique, largest kinds first
    out.sort(key=lambda k: -len(k["worlds"]))
    seen = {}
    for k in out:
        seen[k["name"]] = seen.get(k["name"], 0) + 1
        if seen[k["name"]] > 1:
            k["name"] = f'{k["name"]} {seen[k["name"]]}'
    return out


def pose(W, shift, scale, origin, ref_scale=1.0):
    """
    A copy's [x, y, z, turn, scale] in the scene, and whether it had to be stood upright. W: its
    world matrix in the file; shift: the plant's base centre in its own frame, in metres (the
    plant's geometry is the representative's times the import scale and ref_scale). A point q of
    the plant (centred) lands at (A / ref_scale) (q + shift) + scale t - origin: the copy's place
    is (A / ref_scale) shift + scale t - origin, and its relative scale is s / ref_scale.
    """
    A, t = W[:3, :3], W[:3, 3]
    s = abs(np.linalg.det(A)) ** (1 / 3) or 1.0
    ref = ref_scale or 1.0
    R = A / s
    turn = math.atan2(R[0, 2], R[0, 0])                                 # about +Y, as three.js turns
    p = (A / ref) @ np.asarray(shift) + scale * t - np.asarray(origin)
    upright = abs(R[1, 1] - 1) < 1e-3 and np.allclose(np.linalg.norm(A, axis=0), s, rtol=1e-3)
    return [float(p[0]), float(p[1]), float(p[2]), turn, float(s / ref)], not upright


def _plant_parts(source_glb, kind, scale):
    """The kind's representative as a plant object's parts: metres, footprint centred, base at 0."""
    W0 = kind["worlds"][0]
    ref_scale = float(abs(np.linalg.det(W0[:3, :3])) ** (1 / 3)) or 1.0
    s_eff = scale * ref_scale
    T = np.diag([s_eff, s_eff, s_eff, 1.0]) @ np.linalg.inv(W0)
    d, b = NG.extract(source_glb, kind["nodes"], T)
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "plant.glb"
        NG.write(path, d, b)
        parts = OB._from_trimesh(path, preserve_scene=True, keep_alpha=True)
    if not parts:
        raise ValueError(f'The plant "{kind["name"]}" has no geometry.')
    allp = np.vstack([p["pos"] for p in parts])
    lo, hi = allp.min(axis=0), allp.max(axis=0)
    shift = np.array([(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2])
    for p in parts:
        p["pos"] = p["pos"] - shift
    size = hi - lo
    info = {"frame": "its place in the scene file", "width_m": round(float(size[0]), 3), "depth_m": round(float(size[2]), 3),
            "height_m": round(float(size[1]), 3), "triangles": int(sum(len(p["faces"]) for p in parts)), "parts": len(parts)}
    return parts, info, shift, ref_scale                                # metres, in the plant's own frame


def import_foliage(source, suffix, scale, origin, objects_dir, scene_id, filename, workdir):
    """
    Read the plants of a file and make one library plant per kind. Returns the scene's foliage
    groups ({id, name, object_id, visible, instances, approximated}) and the plants' metas.
    """
    glb = _source_glb(source, suffix, workdir)
    d, b = NG.read(glb)
    kinds = find_plants(d, b)
    groups, plants = [], []
    for kind in kinds:
        parts, info, shift, ref_scale = _plant_parts(glb, kind, scale)
        oid = uuid.uuid4().hex[:12]
        folder = Path(objects_dir) / oid
        folder.mkdir(parents=True)
        OB.save(parts, folder)
        meta = {"name": kind["name"], "file": filename, "format": "glb", "scale": 1.0, "turn": 0, "front": "+y", **info,
                "foliage": True, "from_scene": scene_id, "content_revision": uuid.uuid4().hex[:12]}
        (folder / "meta.json").write_text(json.dumps(meta))
        instances, approximated = [], 0
        for W in kind["worlds"]:
            # the base centre, in the plant's own frame: each copy carries it with its own turn and scale
            v, approx = pose(W, shift, scale, origin, ref_scale)
            instances.append([round(x, 5) for x in v])
            approximated += approx
        groups.append({"id": uuid.uuid4().hex[:12], "name": kind["name"], "object_id": oid, "visible": True,
                       "instances": instances, "approximated": approximated})
        plants.append({"id": oid, **meta})
    return groups, plants
