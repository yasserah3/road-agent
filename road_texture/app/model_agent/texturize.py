"""Add textures to a Sculta GLB: metric UV density + baseColor/normal/metallicRoughness maps."""
import json, struct, io
import numpy as np
from PIL import Image

PAD = lambda b, c=b"\x00": b + c * (-len(b) % 4)


def read_glb(path):
    d = open(path, "rb").read()
    jl = struct.unpack("<I", d[12:16])[0]
    j = json.loads(d[20:20 + jl])
    bl = struct.unpack("<I", d[20 + jl:24 + jl])[0]
    return j, bytearray(d[28 + jl:28 + jl + bl])


def write_glb(path, j, binary):
    j["buffers"] = [{"byteLength": len(binary)}]
    js = PAD(json.dumps(j, separators=(",", ":")).encode(), b" ")
    bn = PAD(bytes(binary))
    total = 12 + 8 + len(js) + 8 + len(bn)
    with open(path, "wb") as f:
        f.write(b"glTF" + struct.pack("<II", 2, total))
        f.write(struct.pack("<I", len(js)) + b"JSON" + js)
        f.write(struct.pack("<I", len(bn)) + b"BIN\x00" + bn)


def accessor_view(j, binary, i, dtype, ncomp):
    a = j["accessors"][i]
    bv = j["bufferViews"][a["bufferView"]]
    off = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    return np.frombuffer(bytes(binary), dtype=dtype, count=a["count"] * ncomp, offset=off).reshape(-1, ncomp).copy()


def png_bytes(img):
    b = io.BytesIO()
    img.save(b, "PNG")
    return b.getvalue()


def prepare_maps(texdir, key, tint, metal):
    """Return (color PNG, normal PNG, metalRough PNG) as bytes; tint => grey-scale colour map (colour from factor)."""
    col = Image.open(f"{texdir}/{key}_color.png").convert("RGB")
    nor = Image.open(f"{texdir}/{key}_normal.png").convert("RGB")
    rough = Image.open(f"{texdir}/{key}_rough.png").convert("L")
    if tint:
        g = np.asarray(col.convert("L"), dtype=np.float32)
        g = np.clip(g * (0.8 * 255 / max(g.mean(), 1)), 0, 255).astype(np.uint8)
        col = Image.merge("RGB", [Image.fromarray(g)] * 3)
    r = np.asarray(rough)
    mr = np.zeros(r.shape + (3,), np.uint8)
    mr[..., 1] = r                       # G = roughness
    mr[..., 2] = 255                     # B = metalness (scaled by the material's metallicFactor)
    return png_bytes(col), png_bytes(nor), png_bytes(Image.fromarray(mr))


def texturize(src, dst, assignments, texdir):
    """assignments: {part_name: {key, tile_m, tint, color, metallic}}"""
    j, binary = read_glb(src)
    images, textures, cache, report = j.setdefault("images", []), j.setdefault("textures", []), {}, {}
    j["samplers"] = [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}]

    def add_image(data):
        while len(binary) % 4:
            binary.append(0)
        off = len(binary)
        binary.extend(data)
        j["bufferViews"].append({"buffer": 0, "byteOffset": off, "byteLength": len(data)})
        images.append({"bufferView": len(j["bufferViews"]) - 1, "mimeType": "image/png"})
        textures.append({"sampler": 0, "source": len(images) - 1})
        return len(textures) - 1

    def maps_for(key, tint, metal):
        k = (key, tint, metal)
        if k not in cache:
            c, n, m = prepare_maps(texdir, key, tint, metal)
            cache[k] = (add_image(c), add_image(n), add_image(m))
        return cache[k]

    for mesh in j["meshes"]:
        a = assignments.get(mesh["name"])
        if not a:
            continue
        prim = mesh["primitives"][0]
        if "TEXCOORD_0" not in prim["attributes"]:
            report[mesh["name"]] = "no uv"
            continue
        P = accessor_view(j, binary, prim["attributes"]["POSITION"], np.float32, 3)
        uacc = j["accessors"][prim["attributes"]["TEXCOORD_0"]]
        U = accessor_view(j, binary, prim["attributes"]["TEXCOORD_0"], np.float32, 2)
        I = accessor_view(j, binary, prim["indices"], np.uint16 if j["accessors"][prim["indices"]]["componentType"] == 5123 else np.uint32, 1).reshape(-1, 3).astype(int)
        a3 = 0.5 * np.linalg.norm(np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]), axis=1).sum()
        e1, e2 = U[I[:, 1]] - U[I[:, 0]], U[I[:, 2]] - U[I[:, 0]]
        au = 0.5 * np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]).sum()
        m_per_uv = (a3 / max(au, 1e-9)) ** 0.5
        size = P.max(0) - P.min(0)
        tile = min(a["tile_m"], max(0.05, float(size.max()) / 3))   # a small part still shows at least ~3 repeats
        s = m_per_uv / tile                              # one texture repeat = `tile` metres
        view = (U * np.float32(s)).astype(np.float32)
        ua = j["accessors"][prim["attributes"]["TEXCOORD_0"]]
        uo = j["bufferViews"][ua["bufferView"]].get("byteOffset", 0) + ua.get("byteOffset", 0)
        binary[uo:uo + view.nbytes] = view.tobytes()
        uacc["min"], uacc["max"] = view.min(0).tolist(), view.max(0).tolist()
        ci, ni, mi = maps_for(a["key"], a.get("tint", False), a.get("metallic", 0) > 0)
        mat = j["materials"][prim["material"]]
        pbr = mat.setdefault("pbrMetallicRoughness", {})
        col = a["color"]
        if a.get("tint"):
            # recipe colours are sRGB; the factor is linear and multiplies a map whose mean is 0.8 sRGB (0.604 linear)
            pbr["baseColorFactor"] = [min(1.0, (c ** 2.2) / 0.604) for c in col] + [pbr.get("baseColorFactor", [0, 0, 0, 1])[3]]
        else:
            pbr["baseColorFactor"] = [1, 1, 1, pbr.get("baseColorFactor", [0, 0, 0, 1])[3]]
        pbr["baseColorTexture"] = {"index": ci}
        pbr["metallicRoughnessTexture"] = {"index": mi}
        pbr["roughnessFactor"] = 1.0
        pbr["metallicFactor"] = float(a.get("metallic", 0))
        mat["normalTexture"] = {"index": ni}
        report[mesh["name"]] = {"tex": a["key"], "tile_m": round(tile, 3), "uv_scale": round(float(s), 3),
                                "uv_range": [round(float(x), 2) for x in view.max(0)]}
    write_glb(dst, j, binary)
    return report
