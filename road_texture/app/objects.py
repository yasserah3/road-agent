"""
Objects to scatter on blocks and sidewalks: importing and normalising them.

Every object is brought to the same convention, whatever file it came from:
metres, Y up, its footprint centred on the origin and its lowest point at
height 0. Its footprint (width along X, depth along Z) is then exactly the size
of the rectangle shown on the map.

Axes: the object keeps its own axes, the ones Blender shows on the object. Its
front is its own +Y (the green arrow), which arrives here as -Z: the top of the
map at rotation 0, where the arrow on the map points. Only the object's turn
about the up axis in its scene is undone, so it still stands as it did. Every
conversion on the way is a rotation, never a mirror, so nothing is flipped. A
layer's quarter-turn setting handles objects modelled facing another way.

GLB and OBJ are read with trimesh. FBX has no ready-made Python reader, so a
small reader for binary FBX is included: meshes, UVs, model transforms, unit
scale, axis settings, material colour and embedded textures. ASCII FBX, rigs and
animation are not read.
"""

import io
import json
import math
import struct
import zlib

import numpy as np
from PIL import Image


# ----------------------------------------------------------------- normalised parts
def _part(pos, faces, uv=None, image=None, colour=None, name="part"):
    return {"pos": np.asarray(pos, float), "faces": np.asarray(faces, np.int64).reshape(-1, 3),
            "uv": None if uv is None else np.asarray(uv, float),
            "image": image, "colour": colour if colour is not None else (0.7, 0.7, 0.7, 1.0),
            "name": name}


def _colour_image(img, keep_alpha=False):
    """A base colour texture as RGB, or as RGBA when keep_alpha and its alpha cuts anything out
    (leaf cards: the alpha is the leaf's outline)."""
    if keep_alpha and ("A" in img.getbands() or img.mode == "P"):
        rgba = img.convert("RGBA")
        if rgba.getchannel("A").getextrema()[0] < 250:
            return rgba
    return img if img.mode == "RGB" else img.convert("RGB")


# ----------------------------------------------------------------- the object's own axes
def _heading(right, front):
    """
    How far the object's own axes are turned about the up axis (Y) in the
    scene, in radians: where its X axis points across the ground or, when X
    stands upright, where its front (Blender's +Y, -Z here) points.
    """
    right, front = np.asarray(right, float), np.asarray(front, float)
    if math.hypot(right[0], right[2]) > 0.3 * max(np.linalg.norm(right), 1e-12):
        return math.atan2(-right[2], right[0])
    if math.hypot(front[0], front[2]) > 1e-12:
        return math.atan2(-front[0], -front[2])
    return 0.0


def _unturn(theta):
    """The turn about Y (up) that undoes a heading of theta."""
    c, s = math.cos(-theta), math.sin(-theta)
    return np.array([[c, 0.0, s], [0.0, 1.0, 0.0], [-s, 0.0, c]])


def _main_note(name, count):
    return ("its own axes" if count == 1 else
            "the axes of its main part '%s' (%d separate objects in the file)" % (name, count))


def _from_trimesh(path, preserve_scene=False, keep_alpha=False):
    import trimesh
    scene = trimesh.load(path, force="scene", process=False)
    turn, frame = (np.eye(3), "source scene axes") if preserve_scene else _gltf_own_axes(scene)
    if str(path).lower().endswith(".obj"):
        frame = "the file's axes (OBJ files keep no object axes)"
    T = np.eye(4); T[:3, :3] = turn
    parts = []
    images = {}
    for node in scene.graph.nodes_geometry:
        transform, geometry = scene.graph[node]
        m = scene.geometry[geometry]
        vertices = trimesh.transform_points(m.vertices, T @ transform)
        if not hasattr(m, "faces") or len(m.faces) == 0:
            continue
        uv, image, colour = None, None, None
        vis = m.visual
        if getattr(vis, "kind", None) == "texture":
            # a material: its texture needs texture coordinates, its plain colour does not
            mat = getattr(vis, "material", None)
            if getattr(vis, "uv", None) is not None:
                uv = np.array(vis.uv, float)
                if str(path).lower().endswith('.glb'):uv[:,1]=1-uv[:,1]
                img = getattr(mat, "baseColorTexture", None) or getattr(mat, "image", None)
                if img is not None:
                    key = id(img)
                    if key not in images:
                        images[key] = _colour_image(img, keep_alpha)
                    image = images[key]
            fac = getattr(mat, "baseColorFactor", None)
            if fac is not None:
                colour = tuple(np.asarray(fac, float).ravel()[:4] / (255.0 if np.max(fac) > 1 else 1.0))
            elif hasattr(mat,'baseColorFactor'):
                colour = (1.0,1.0,1.0,1.0)
            elif getattr(mat, "diffuse", None) is not None:
                colour = tuple(np.asarray(mat.diffuse, float).ravel()[:4] / 255.0)
        elif getattr(vis, "kind", None) == "vertex":
            c = np.asarray(vis.vertex_colors, float)[:, :4].mean(axis=0) / 255.0
            colour = tuple(c)
        elif getattr(vis, "kind", None) == "face":
            c = np.asarray(vis.face_colors, float)[:, :4].mean(axis=0) / 255.0
            colour = tuple(c)
        # Preserve authoring hierarchy labels (Floor / Unit groups) for reviewable import setup.
        metadata=getattr(m,'metadata',{});labels=[];seen=set()
        while node is not None and node!=scene.graph.base_frame and node not in seen:
            seen.add(node);labels.append(str(node));node=scene.graph.transforms.parents.get(node)
        name='/'.join(reversed(labels)) or str(metadata.get('name','part'))
        faces = m.faces[:, ::-1] if np.linalg.det((T @ transform)[:3,:3]) < 0 else m.faces
        parts.append(_part(vertices, faces, uv, image, colour, name=name))
        if getattr(vis,'kind',None)=='texture':
            for attr,key in [('normalTexture','normal_image'),('metallicRoughnessTexture','metallic_roughness_image')]:
                img=getattr(mat,attr,None)
                if img is not None:
                    cache_key=(id(img),key)
                    if cache_key not in images:images[cache_key]=img if img.mode=='RGB' else img.convert('RGB')
                    parts[-1][key]=images[cache_key]
            parts[-1]['roughness']=float(getattr(mat,'roughnessFactor',None) if getattr(mat,'roughnessFactor',None) is not None else 1)
            parts[-1]['metallic']=float(getattr(mat,'metallicFactor',None) if getattr(mat,'metallicFactor',None) is not None else 1)

    for q in parts:
        q["frame"] = frame
    return parts


def _gltf_own_axes(scene):
    """
    The turn that undoes the heading of the main top-level object (the one with
    the most geometry; every other part keeps its place relative to it), and a
    note for the console.
    """
    g = scene.graph
    base = g.base_frame
    parents = g.transforms.parents
    tops, weight = set(), {}
    for node in g.nodes_geometry:
        cur = node
        while parents.get(cur) not in (None, base):
            cur = parents[cur]
        tops.add(cur)
        geom = scene.geometry.get(g[node][1]) if g[node][1] is not None else None
        weight[cur] = weight.get(cur, 0) + (len(geom.faces) if geom is not None and hasattr(geom, "faces") else 0)
    if not tops:
        return np.eye(3), "the file's axes"
    top = max(tops, key=lambda k: weight.get(k, 0))
    T = g.get(top)[0]
    # glTF stores Blender's +Y, the object's front, as a node's -Z
    return _unturn(_heading(T[:3, 0], -T[:3, 2])), _main_note(top, len(tops))


# ----------------------------------------------------------------- binary FBX
class _FBX:
    """A minimal reader for binary FBX: the node tree, enough to find meshes."""

    def __init__(self, data):
        if not data.startswith(b"Kaydara FBX Binary  \x00"):
            raise ValueError("only binary FBX can be read: in Blender, export FBX (it is binary by default)")
        self.d = data
        self.version = struct.unpack("<I", data[23:27])[0]
        self.wide = self.version >= 7500
        self.nodes = []
        pos = 27
        while pos < len(data):
            node, pos = self._node(pos)
            if node is None:
                break
            self.nodes.append(node)

    def _node(self, pos):
        d = self.d
        if self.wide:
            end, nprops, _ = struct.unpack("<QQQ", d[pos:pos + 24]); pos += 24
        else:
            end, nprops, _ = struct.unpack("<III", d[pos:pos + 12]); pos += 12
        nlen = d[pos]; pos += 1
        if end == 0:
            return None, pos
        name = d[pos:pos + nlen].decode("latin-1"); pos += nlen
        props = []
        for _ in range(nprops):
            t = chr(d[pos]); pos += 1
            if t == "Y":
                props.append(struct.unpack("<h", d[pos:pos + 2])[0]); pos += 2
            elif t == "C":
                props.append(bool(d[pos])); pos += 1
            elif t == "I":
                props.append(struct.unpack("<i", d[pos:pos + 4])[0]); pos += 4
            elif t == "F":
                props.append(struct.unpack("<f", d[pos:pos + 4])[0]); pos += 4
            elif t == "D":
                props.append(struct.unpack("<d", d[pos:pos + 8])[0]); pos += 8
            elif t == "L":
                props.append(struct.unpack("<q", d[pos:pos + 8])[0]); pos += 8
            elif t in "SR":
                n = struct.unpack("<I", d[pos:pos + 4])[0]; pos += 4
                raw = d[pos:pos + n]; pos += n
                props.append(raw.decode("utf-8", "replace") if t == "S" else raw)
            elif t in "fdlib":
                n, enc, clen = struct.unpack("<III", d[pos:pos + 12]); pos += 12
                raw = d[pos:pos + clen]; pos += clen
                if enc == 1:
                    raw = zlib.decompress(raw)
                dt = {"f": "<f4", "d": "<f8", "l": "<i8", "i": "<i4", "b": "u1"}[t]
                props.append(np.frombuffer(raw, dt, n).copy())
            else:
                raise ValueError("unexpected FBX property type %r" % t)
        children = []
        while pos < end:
            child, pos = self._node(pos)
            if child is None:
                break
            children.append(child)
        return (name, props, children), end


def _kids(node, name):
    return [c for c in node[2] if c[0] == name]


def _kid(node, name):
    k = _kids(node, name)
    return k[0] if k else None


def _props70(node):
    out = {}
    p70 = _kid(node, "Properties70") if node else None
    for p in (p70[2] if p70 else []):
        if p[0] == "P" and p[1]:
            out[p[1][0]] = p[1][4:]
    return out


def _euler_xyz(deg):
    x, y, z = np.radians(deg)
    cx, sx, cy, sy, cz, sz = math.cos(x), math.sin(x), math.cos(y), math.sin(y), math.cos(z), math.sin(z)
    Rx = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    Ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    Rz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return Rz @ Ry @ Rx


def _from_fbx(path, preserve_scene=False, keep_alpha=False):
    f = _FBX(open(path, "rb").read())
    top = {n[0]: n for n in f.nodes}
    gs = _props70(top.get("GlobalSettings"))
    unit = float((gs.get("UnitScaleFactor") or [1.0])[0])             # centimetres per file unit
    up, up_s = int((gs.get("UpAxis") or [1])[0]), int((gs.get("UpAxisSign") or [1])[0])
    fr, fr_s = int((gs.get("FrontAxis") or [2])[0]), int((gs.get("FrontAxisSign") or [1])[0])
    co, co_s = int((gs.get("CoordAxis") or [0])[0]), int((gs.get("CoordAxisSign") or [1])[0])
    axis = np.zeros((3, 3))
    axis[0, co] = co_s                                                  # right
    axis[1, up] = up_s                                                  # up
    axis[2, fr] = fr_s                                                  # front
    objs = top.get("Objects")
    conns = top.get("Connections")
    if objs is None:
        raise ValueError("this FBX has no objects")
    by_id = {}
    for n in objs[2]:
        if n[1] and isinstance(n[1][0], int):
            by_id[n[1][0]] = n
    parent_of, children = {}, {}
    for c in (conns[2] if conns else []):
        if c[0] == "C" and len(c[1]) >= 3:
            kind, child, parent = c[1][0], c[1][1], c[1][2]
            prop = c[1][3] if len(c[1]) > 3 else None
            children.setdefault(parent, []).append((child, kind, prop))
            if kind == "OO":
                parent_of.setdefault(child, []).append(parent)

    def world(model_id):
        M = np.eye(4)
        cur = model_id
        seen = set()
        while cur in by_id and by_id[cur][0] == "Model" and cur not in seen:
            seen.add(cur)
            p = _props70(by_id[cur])
            T = np.eye(4)
            S = np.diag(list(p.get("Lcl Scaling", [1, 1, 1])[:3]) + [1])
            R = np.eye(4); R[:3, :3] = _euler_xyz(p.get("Lcl Rotation", [0, 0, 0])[:3])
            T[:3, 3] = p.get("Lcl Translation", [0, 0, 0])[:3]
            M = T @ R @ S @ M
            nxt = [q for q in parent_of.get(cur, []) if q in by_id and by_id[q][0] == "Model"]
            cur = nxt[0] if nxt else None
        return M

    def root_of(model_id):
        cur, seen = model_id, set()
        while cur not in seen:
            seen.add(cur)
            ups = [q for q in parent_of.get(cur, []) if q in by_id and by_id[q][0] == "Model"]
            if not ups:
                return cur
            cur = ups[0]
        return cur

    # the object's own axes: the main top-level object (the one with the most
    # geometry; every other part keeps its place relative to it). Its turn
    # about the up axis is undone, so its +Y (Blender's green arrow) is the
    # front and its +X the right. Only that turn: the object still stands as it
    # did in the scene, so a model with Blender's rotation X 90 is not laid
    # down. (Blender writes OriginalUpAxis -1, so the up axis cannot be read
    # from there.)
    weight = {}
    for gid, g in by_id.items():
        if g[0] == "Geometry":
            ms = [q for q in parent_of.get(gid, []) if q in by_id and by_id[q][0] == "Model"]
            if ms:
                pv = _kid(g, "PolygonVertexIndex")
                weight[root_of(ms[0])] = weight.get(root_of(ms[0]), 0) + (len(pv[1][0]) if pv else 0)
    turn, frame_note = np.eye(3), "the file's axes"
    if weight and not preserve_scene:
        r = max(weight, key=weight.get)
        rname = by_id[r][1][1].split("\x00")[0] if isinstance(by_id[r][1][1], str) else "object"
        Mr = world(r)[:3, :3]
        turn = _unturn(_heading(axis @ Mr[:, 0], axis @ Mr[:, 1]))     # FBX keeps Blender's +Y as +Y
        frame_note = _main_note(rname, len(weight))

    parts = []
    for gid, g in by_id.items():
        if g[0] != "Geometry" or len(g[1]) < 3 or g[1][2] != "Mesh":
            continue
        v_node, i_node = _kid(g, "Vertices"), _kid(g, "PolygonVertexIndex")
        if v_node is None or i_node is None:
            continue
        verts = np.asarray(v_node[1][0], float).reshape(-1, 3)
        pvi = np.asarray(i_node[1][0], np.int64)
        # polygons end at a negative index (stored as -(index+1))
        polys, cur = [], []
        for k, idx in enumerate(pvi):
            if idx < 0:
                cur.append((~idx, k)); polys.append(cur); cur = []
            else:
                cur.append((idx, k))
        uv_all = None
        uvl = _kid(g, "LayerElementUV")
        if uvl is not None and _kid(uvl, "UV") is not None:
            uvs = np.asarray(_kid(uvl, "UV")[1][0], float).reshape(-1, 2)
            mapping = (_kid(uvl, "MappingInformationType") or (0, ["ByPolygonVertex"]))[1][0]
            ref = (_kid(uvl, "ReferenceInformationType") or (0, ["Direct"]))[1][0]
            uidx = np.asarray(_kid(uvl, "UVIndex")[1][0], np.int64) if _kid(uvl, "UVIndex") is not None else None
            if mapping == "ByPolygonVertex":
                uv_all = uvs[uidx] if (ref == "IndexToDirect" and uidx is not None) else uvs[:len(pvi)]
            elif mapping in ("ByVertex", "ByVertice", "ByControlPoint"):
                uv_all = ("vertex", uvs[uidx] if (ref == "IndexToDirect" and uidx is not None) else uvs)
        models = [q for q in parent_of.get(gid, []) if q in by_id and by_id[q][0] == "Model"]
        model_id = models[0] if models else None
        M = world(model_id) if model_id is not None else np.eye(4)
        P_all = (M[:3, :3] @ verts.T).T + M[:3, 3]
        P_all = (axis @ P_all.T).T * unit / 100.0
        P_all = (turn @ P_all.T).T

        # FBX LayerElementMaterial maps polygons to material slots on the Model.
        # The order of OO material connections is the slot order used by FBX.
        material_ids = [c for c, kind, _ in children.get(model_id, [])
                        if c in by_id and by_id[c][0] == "Material"] if model_id is not None else []
        layer = _kid(g, "LayerElementMaterial")
        polygon_slots = np.zeros(len(polys), dtype=np.int64)
        if layer is not None and _kid(layer, "Materials") is not None:
            values = np.asarray(_kid(layer, "Materials")[1][0], np.int64).reshape(-1)
            mapping = (_kid(layer, "MappingInformationType") or (0, ["ByPolygon"]))[1][0]
            reference = (_kid(layer, "ReferenceInformationType") or (0, ["Direct"]))[1][0]
            if reference == "IndexToDirect":
                index_node = _kid(layer, "MaterialIndex")
                if index_node is not None:
                    indices = np.asarray(index_node[1][0], np.int64).reshape(-1)
                    values = values[indices]
            if mapping == "AllSame" and len(values):
                polygon_slots[:] = values[0]
            elif mapping == "ByPolygon":
                polygon_slots[:min(len(polys), len(values))] = values[:len(polys)]
            elif mapping == "ByPolygonVertex":
                for pi, poly in enumerate(polys):
                    if poly and poly[0][1] < len(values):
                        polygon_slots[pi] = values[poly[0][1]]

        def read_material(material_id):
            colour, image = None, None
            material_name = "material"
            material_node = by_id.get(material_id)
            if material_node is None:
                return colour, image, material_name
            if len(material_node[1]) > 1 and isinstance(material_node[1][1], str):
                material_name = material_node[1][1].split("\\x00")[0] or material_name
            pm = _props70(material_node)
            dc = pm.get("DiffuseColor") or pm.get("Diffuse")
            if dc:
                colour = tuple(float(x) for x in dc[:3]) + (1.0,)
            for tid, kind, prop in children.get(material_id, []):
                tex = by_id.get(tid)
                if tex is None or tex[0] != "Texture" or not (prop or "").startswith("Diffuse"):
                    continue
                for vid, _, _ in children.get(tid, []):
                    video = by_id.get(vid)
                    content = _kid(video, "Content") if video is not None and video[0] == "Video" else None
                    if content is None:
                        continue
                    raw = content[1][0]
                    if isinstance(raw, (bytes, bytearray)) and len(raw) > 16:
                        try:
                            image = _colour_image(Image.open(io.BytesIO(raw)), keep_alpha)
                        except Exception:
                            image = None
                    if image is not None:
                        break
                if image is not None:
                    break
            return colour, image, material_name

        # The downstream importer writes one glTF primitive per part. Split the
        # FBX mesh by its polygon material slot so no face inherits slot zero.
        slots = sorted(set(int(x) for x in polygon_slots)) or [0]
        base_name = g[1][1].split("\\x00")[0] if isinstance(g[1][1], str) else "mesh"
        for slot in slots:
            selected = [poly for poly, assigned in zip(polys, polygon_slots) if int(assigned) == slot]
            if not selected:
                continue
            P, U, T = [], [], []
            for poly in selected:
                base = len(P)
                for vi, corner_index in poly:
                    P.append(P_all[vi])
                    if isinstance(uv_all, np.ndarray) and corner_index < len(uv_all):
                        U.append(uv_all[corner_index])
                    elif isinstance(uv_all, tuple) and vi < len(uv_all[1]):
                        U.append(uv_all[1][vi])
                    else:
                        U.append((0.0, 0.0))
                for tri in range(1, len(poly) - 1):
                    T.append((base, base + tri, base + tri + 1))
            if not T:
                continue
            material_id = material_ids[slot] if 0 <= slot < len(material_ids) else (material_ids[0] if material_ids else None)
            colour, image, material_name = read_material(material_id)
            U = np.asarray(U, float)
            U[:, 1] = 1.0 - U[:, 1]
            name = base_name if len(slots) == 1 else "%s_%s" % (base_name, material_name)
            parts.append(_part(np.asarray(P, float), T, U if image is not None else None,
                               image, colour, name=name))
    if not parts:
        raise ValueError("no meshes found in this FBX")
    for q in parts:
        q["frame"] = frame_note
    return parts


# ----------------------------------------------------------------- normalise and store
def load(path, keep_alpha=False):
    """Read an object file and bring it to metres, Y up, footprint centred, base at 0.
    keep_alpha (plants): base colour textures keep their alpha, drawn as a cut-out."""
    ext = str(path).lower().rsplit(".", 1)[-1]
    if ext == "fbx":
        parts = _from_fbx(path, keep_alpha=keep_alpha)
    elif ext in ("glb", "gltf", "obj"):
        parts = _from_trimesh(path, keep_alpha=keep_alpha)
    else:
        raise ValueError("unsupported format .%s: use GLB, OBJ or FBX" % ext)
    if not parts:
        raise ValueError("no geometry found in the file")
    # the object stays in its own axes: nothing here turns it. (Squaring it up
    # by the tightest rectangle around its footprint turned objects away from
    # their own axes, by up to 45 degrees.)
    allp = np.vstack([p["pos"] for p in parts])
    lo, hi = allp.min(axis=0), allp.max(axis=0)
    shift = np.array([(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2])
    for p in parts:
        p["pos"] = p["pos"] - shift
    size = hi - lo
    return parts, {"frame": parts[0].get("frame", "its own axes"),
                   "width_m": round(float(size[0]), 3), "depth_m": round(float(size[2]), 3),
                   "height_m": round(float(size[1]), 3),
                   "triangles": int(sum(len(p["faces"]) for p in parts)), "parts": len(parts)}


# a file's front, as Blender shows its axes (Z up), to this app's (+Y, the green arrow): the turn
# about the up axis (degrees, counter-clockwise seen from above) that brings it there
FRONT_TURN = {"+y": 0.0, "+x": 90.0, "-y": 180.0, "-x": -90.0}
FRONT_NAME = {"+y": "+Y", "+x": "+X", "-y": "-Y", "-x": "-X"}


def face_front(parts, front):
    """
    An object whose front faces `front` in its file turned so its front is +Y (-Z here, the
    top of the map at rotation 0), then centred again: its new width, depth and height.
    """
    th = math.radians(FRONT_TURN.get(front, 0.0))
    if th:
        c, s = math.cos(th), math.sin(th)
        R = np.array([[c, 0.0, s], [0.0, 1.0, 0.0], [-s, 0.0, c]])      # about +Y (up)
        for p in parts:
            p["pos"] = p["pos"] @ R.T
            if p.get("normals") is not None:p["normals"]=p["normals"] @ R.T
    allp = np.vstack([p["pos"] for p in parts])
    lo, hi = allp.min(axis=0), allp.max(axis=0)
    shift = np.array([(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2])
    for p in parts:
        p["pos"] = p["pos"] - shift
    size = hi - lo
    return {"width_m": round(float(size[0]), 3), "depth_m": round(float(size[2]), 3), "height_m": round(float(size[1]), 3)}


def save(parts, folder):
    """Store normalised parts: one npz for geometry, one PNG per textured part."""
    folder.mkdir(parents=True, exist_ok=True)
    arrays, meta, saved_images = {}, [], {}
    for i, p in enumerate(parts):
        arrays["pos_%d" % i] = p["pos"]; arrays["faces_%d" % i] = p["faces"]
        if p["uv"] is not None:
            arrays["uv_%d" % i] = p["uv"]
        if p.get("normals") is not None:arrays["normals_%d" % i]=p["normals"]
        img = None
        if p["image"] is not None:
            key=id(p['image'])
            if key not in saved_images:
                saved_images[key]="tex_%d.png" % i
                p["image"].save(folder / saved_images[key])
            img=saved_images[key]
        entry={"colour": list(p["colour"]), "image": img, "name": p["name"]}
        if p["image"] is not None and p["image"].mode == "RGBA":entry["alpha_cutout"]=True
        entry.update({key:p[key] for key in ('material_id','roughness','metallic','surface_id','style_slot') if key in p})
        if p.get("normal_image") is not None:
            entry["normal_image"]="normal_%d.png" % i;p["normal_image"].save(folder/entry["normal_image"])
        if p.get('metallic_roughness_image') is not None:
            entry['metallic_roughness_image']='mr_%d.png'%i;p['metallic_roughness_image'].save(folder/entry['metallic_roughness_image'])
        if p.get("water_surface"):entry["water_surface"]=True
        meta.append(entry)
    np.savez_compressed(folder / "geometry.npz", **arrays)
    (folder / "parts.json").write_text(json.dumps(meta))


def load_saved(folder):
    if (folder/'native-ref.json').exists():
        from app import native_glb as NG
        ref=json.loads((folder/'native-ref.json').read_text());path=folder/'native-local.glb'
        if not NG.complete(path) or (folder/'original-material-pending.json').exists():
            from app.object_materials import derived_source
            doc,binary=NG.extract(derived_source(folder,(folder/ref['source']).resolve()),ref['nodes'],np.asarray(ref['transform']));NG.write(path,doc,binary)
        return _from_trimesh(path,preserve_scene=True)

    z = np.load(folder / "geometry.npz")
    meta = json.loads((folder / "parts.json").read_text())
    parts,images = [],{}
    for i, m in enumerate(meta):
        img=None
        if m.get('image'):
            if m['image'] not in images:
                with Image.open(folder/m['image']) as source:images[m['image']]=source.convert('RGBA' if m.get('alpha_cutout') else 'RGB')
            img=images[m['image']]
        parts.append(_part(z["pos_%d" % i], z["faces_%d" % i],
                           z["uv_%d" % i] if ("uv_%d" % i) in z.files else None, img,
                           tuple(m["colour"]), m.get("name", "part")))
        if "normals_%d" % i in z.files:parts[-1]["normals"]=z["normals_%d" % i]
        if m.get("normal_image"):
            with Image.open(folder/m["normal_image"]) as im:parts[-1]["normal_image"]=im.copy()
        if m.get('metallic_roughness_image'):
            with Image.open(folder/m['metallic_roughness_image']) as im:parts[-1]['metallic_roughness_image']=im.copy()
        if m.get("water_surface"):parts[-1]["water_surface"]=True
        parts[-1].update({key:m[key] for key in ('material_id','roughness','metallic','surface_id','style_slot') if key in m})
    return parts
