"""Sample .ert files for tests and browser checks: what the 3ds Max plugin writes, made here from
known meshes (each triangle laid flat in a cell of its object's map, and a made-up light baked
into it). Not used by the app."""
import io
import math
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'road_texture'))
from app import ert_format as ERT  # noqa: E402


def charts(positions, faces):
    """Bake UVs as 3ds Max's flatten mapping makes them: the triangles of each flat side (same
    plane) are one chart, laid flat; chart k fills cell k of a square grid (6 % margin).
    -> uv (T,3,2), cells."""
    count = len(faces)
    groups = {}
    for t, f in enumerate(faces):
        a, b, c = positions[f]
        n = np.cross(b - a, c - a)
        if np.linalg.norm(n) < 1e-12:
            groups.setdefault(('degenerate',), []).append(t)
            continue
        n = n / np.linalg.norm(n)
        groups.setdefault((*np.round(n, 3), round(float(np.dot(n, a)), 3)), []).append(t)
    keys = list(groups)
    cells = max(1, math.ceil(math.sqrt(len(keys))))
    uv = np.zeros((count, 3, 2))
    for k, key in enumerate(keys):
        members = groups[key]
        if key == ('degenerate',):
            continue
        n = np.asarray(key[:3], float)
        x = np.cross(n, [0, 1, 0] if abs(n[1]) < .9 else [1, 0, 0])
        x /= np.linalg.norm(x)
        y = np.cross(n, x)
        flat = np.stack([[[np.dot(p, x), np.dot(p, y)] for p in positions[faces[t]]] for t in members])
        flat -= flat.reshape(-1, 2).min(0)
        flat /= max(flat.max(), 1e-12)
        col, row = k % cells, k // cells
        uv[members] = (np.array([col, row]) + .06 + flat * .88) / cells
    return uv, cells


def bake(positions, faces, uv, size, light):
    """Fill each triangle's texels with light(points, normals) -> rgb in 0..1 (and the gap round it)."""
    image = np.zeros((size, size, 3))
    filled = np.zeros((size, size), bool)
    for t, f in enumerate(faces):
        tri = positions[f]
        n = np.cross(tri[1] - tri[0], tri[2] - tri[0])
        if np.linalg.norm(n) < 1e-12:
            continue
        n = n / np.linalg.norm(n)
        p = uv[t] * size
        lo = np.floor(p.min(0)).astype(int) - 1
        hi = np.ceil(p.max(0)).astype(int) + 1
        xs, ys = np.meshgrid(np.arange(max(lo[0], 0), min(hi[0], size)), np.arange(max(lo[1], 0), min(hi[1], size)))
        q = np.stack([xs.ravel() + .5, ys.ravel() + .5], 1)
        m = np.array([p[1] - p[0], p[2] - p[0]]).T
        if abs(np.linalg.det(m)) < 1e-12:
            continue
        w = np.linalg.solve(m, (q - p[0]).T).T
        bary = np.column_stack([1 - w.sum(1), w])
        inside = (bary >= -.08).all(1)
        points = bary[inside] @ tri
        rgb = light(points, np.repeat(n[None], len(points), 0))
        image[ys.ravel()[inside], xs.ravel()[inside]] = rgb
        filled[ys.ravel()[inside], xs.ravel()[inside]] = True
    image[~filled] = image[filled].mean(0) if filled.any() else .5
    # images are stored with v going up from the bottom (as UVs are), like 3ds Max's
    return np.flipud(image)


def png(image):
    from PIL import Image
    out = io.BytesIO()
    Image.fromarray((np.clip(image, 0, 1) ** (1 / 2.2) * 255 + .5).astype(np.uint8)).save(out, 'PNG')
    return out.getvalue()


def warm_light(points, normals):
    """A made-up interior light: warm from the +x side, darker near the floor, a little blue sky."""
    side = np.clip(.35 + .25 * points[:, 0] / 6, .1, 1)[:, None]
    floor = np.clip(.55 + .45 * points[:, 1] % 3 / 2.8, .4, 1)[:, None]
    facing = (.75 + .25 * np.clip(normals @ np.array([.4, .8, .45]), -1, 1))[:, None]
    return np.clip(side * floor * facing * np.array([1.0, .82, .6]) * 1.6, 0, 1)


def sample_ert(meshes, floor, to_file=None, maps=('lighting',), size=256, light=warm_light, generator=None):
    """meshes: [(name, group, positions (N,3) in the building's coordinates, faces (M,3))].
    to_file: 4x4 building -> file coordinates (what the plugin's 3ds Max coordinates are)."""
    to_file = np.eye(4) if to_file is None else np.asarray(to_file, float)
    writer = ERT.Writer(floor=floor, generator=generator or {'name': 'Road Agent test bake', 'version': '1', 'host': 'tests', 'renderer': 'made up'})
    for name, group, positions, faces in meshes:
        positions = np.asarray(positions, float)
        faces = np.asarray(faces, int)
        uv, _ = charts(positions, faces)
        image = bake(positions, faces, uv, size, light)
        file_positions = (np.column_stack([positions, np.ones(len(positions))]) @ to_file.T)[:, :3]
        tri = file_positions[faces].reshape(-1)
        payload = {}
        for kind in maps:
            payload[kind] = png(image if kind != 'ambient_occlusion' else np.repeat(image.mean(2, keepdims=True), 3, 2))
        writer.add_object(name, group, [float(v) for v in tri], [float(v) for v in uv.reshape(-1)], payload)
    return writer.to_bytes()


def glb_meshes(path, names=None):
    """The named meshes of a GLB in its scene coordinates: [(name, positions, faces)]."""
    import trimesh
    scene = trimesh.load(path, force='scene')
    out = []
    for node in scene.graph.nodes_geometry:
        if names and node not in names:
            continue
        transform, geometry = scene.graph[node]
        mesh = scene.geometry[geometry]
        positions = (np.column_stack([mesh.vertices, np.ones(len(mesh.vertices))]) @ np.asarray(transform).T)[:, :3]
        out.append((node, positions, np.asarray(mesh.faces)))
    return out


def rgbe(width, height, value):
    """A flat Radiance HDR image of one grey value (linear)."""
    m, e = math.frexp(value)
    return b'#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y %d +X %d\n' % (height, width) + bytes([int(m * 256)] * 3 + [e + 128]) * (width * height)


def layered_sample():
    """A version 2 file: a wall and a chair in flat "u1", lit by a base light (0.5) and the lamp
    "L1" (its layer: 1.0, half the size), off as baked; the chair is movable, with a shadow card."""
    import trimesh
    from PIL import Image
    w = ERT.Writer({'number': 1, 'name': 'Ground floor'})
    w.add_unit('u1', 'Flat A', [[-2, 0, -1], [2, 3, 1]])
    w.add_lamp('L1', 'Lamp', 'u1', ['Lamp'], ['VRayLight001'], False, 'child')
    card = io.BytesIO()
    Image.new('L', (8, 8), 128).save(card, 'PNG')
    for name, size, at, extra in (('Wall 01', [4, 3, .2], [0, 1.5, 0], {}),
                                  ('Chair', [.5, .9, .5], [1, .45, .5], {'movable': True, 'shadow': (card.getvalue(), [[.5, 0, 0], [1.5, 0, 0], [1.5, 0, 1], [.5, 0, 1]])})):
        b = trimesh.creation.box(size)
        b.apply_translation(at)
        v, f = np.asarray(b.vertices), np.asarray(b.faces)
        uv, _ = charts(v, f)
        w.add_object(name, 'interiors', v[f].reshape(-1).tolist(), uv.reshape(-1).tolist(), {'light': rgbe(8, 8, .5)}, unit='u1', layers={'L1': rgbe(4, 4, 1.0)}, **extra)
    return w.to_bytes()


if __name__ == '__main__' and len(sys.argv) > 1 and sys.argv[1] == 'layered':
    Path(sys.argv[2]).write_bytes(layered_sample())
