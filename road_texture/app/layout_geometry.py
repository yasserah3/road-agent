"""Bake a high-poly, material-bearing model to a flat low-poly outline and one parallax texture."""
from pathlib import Path
import json
import math
import shutil
import subprocess
import threading
import uuid
import os
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from skimage.measure import find_contours
from shapely.geometry import Polygon
from app import objects as OB, model3d as M3

def convert(source):
    if source.suffix.lower()!='.fbx':return source
    blender=shutil.which('blender')
    if not blender:
        paths=sorted(Path(os.environ.get('ProgramFiles','C:/Program Files')).glob('Blender Foundation/Blender */blender.exe'));blender=str(paths[-1]) if paths else None
    if not blender:raise ValueError('FBX import needs Blender installed. Use an embedded-texture GLB otherwise.')
    target=source.with_suffix('.glb')
    temporary=source.with_name('converting.glb')
    log=source.with_name('conversion.log')
    try:
        with log.open('wb') as output:
            result=subprocess.run([blender,'--background','--threads','4','--factory-startup','--disable-autoexec','--python-exit-code','1','--python',str(Path(__file__).with_name('fbx_to_glb.py')),'--',str(source.resolve()),str(temporary.resolve())],stdout=output,stderr=subprocess.STDOUT,timeout=int(os.environ.get('RTA_FBX_TIMEOUT_S','1800')))
        if result.returncode or not temporary.exists():raise ValueError(f'Blender could not convert this FBX. See {log.name} in this import folder for the conversion error.')
        # Publish only a finished GLB. Never feed an incomplete conversion to a loader.
        import struct
        with temporary.open('rb') as stream:header=stream.read(12)
        if len(header)!=12 or struct.unpack('<III',header)!=(0x46546c67,2,temporary.stat().st_size):
            raise ValueError('Blender produced an incomplete GLB. Check conversion.log and free workspace disk space.')
        temporary.replace(target)
    except subprocess.TimeoutExpired as error:
        raise ValueError('FBX conversion timed out. See conversion.log; RTA_FBX_TIMEOUT_S controls the conversion time limit.') from error
    finally:temporary.unlink(missing_ok=True)
    return target

RESOLUTIONS = (512, 1024, 2048, 4096)
MAX_TRIANGLES = max(1, int(os.environ.get('RTA_MAX_IMPORT_TRIANGLES','10000000')))
BLOCKING_EXTENSIONS = {'KHR_draco_mesh_compression', 'EXT_meshopt_compression'}


def glb_triangles(document):
    from app import native_glb as NG
    return sum(document['accessors'][p['indices']]['count'] // 3 if 'indices' in p else document['accessors'][p['attributes']['POSITION']]['count'] // 3
               for r in NG.records(document) for p in document['meshes'][document['nodes'][r['node']]['mesh']]['primitives'])


def prepare_geometry(source, folder, progress=lambda *args: None):
    """Keep the model itself (no bake): a GLB the editor loads as real 3D geometry.

    Nothing is simplified. The HTML export later stores it quantized and compressed
    (ui/mesh-pack.js), so millions of triangles stay a manageable file.
    """
    from app import native_glb as NG
    progress(.1, 'Converting FBX in Blender (large files may take several minutes)…' if source.suffix.lower()=='.fbx' else 'Reading the model…')
    source = convert(source)
    progress(.6, 'Checking model buffers and source transforms…')
    model = folder / 'source.glb'
    if source.suffix.lower() == '.obj':
        import trimesh
        trimesh.load(source, force='scene').export(model, file_type='glb')
    elif source != model:
        shutil.copyfile(source, model)
    document, binary = NG.read(model)
    if BLOCKING_EXTENSIONS & set(document.get('extensionsRequired', [])):
        raise ValueError('Export the model without Draco or meshopt compression; the app compresses it for HTML itself.')
    from app.gltf_buffers import validate_buffers
    validate_buffers(document, binary)
    if any(im.get('uri') and not im['uri'].startswith('data:') for im in document.get('images', [])):
        raise ValueError('Embed the material textures in the GLB before importing it.')
    records = NG.records(document)
    if not records:
        raise ValueError('No mesh geometry found.')
    count = glb_triangles(document)
    if count > MAX_TRIANGLES:
        raise ValueError(f'Use at most {MAX_TRIANGLES:,} triangles per import. Split very large layouts first.')
    lo = np.min([r['lo'] for r in records], 0)
    hi = np.max([r['hi'] for r in records], 0)
    span = hi - lo
    result = {'kind': 'geometry', 'input_triangles': int(count), 'output_triangles': int(count), 'width_m': float(span[0]), 'depth_m': float(span[2]), 'height_m': float(span[1]),
              'bounds_lo': lo.tolist(), 'bounds_hi': hi.tolist(),
              'note': f'The model itself, {count:,} triangles, nothing simplified. HTML exports store it quantized (within 0.25 mm) and compressed.'}
    (folder / 'geometry.json').write_text(json.dumps(result), encoding='utf-8')
    progress(1, 'Real geometry ready.')
    return result
# Triangles whose pixel box fits one of these windows are rasterized many at a time;
# only the rare larger ones (big flat panels) are drawn one by one.
TIERS = (4, 8, 16, 32)
SAMPLES_PER_BATCH = 2_000_000


def _sampler(part, source):
    """The part's colour at barycentric points of triangles ((n, 3) vertex indices) -> RGBA uint8."""
    factor = np.clip(np.asarray(part['colour'][:3], dtype=np.float64), 0, 1)
    texture = np.asarray(part['image'].convert('RGBA')) if part['image'] is not None else None
    uvs = part['uv'] if texture is not None else None
    flip = source.suffix.lower() != '.glb'

    def sample(triangles, u, v, t):
        rgba = np.empty((len(u), 4), dtype=np.uint8)
        if uvs is None:
            rgba[:, :3] = (factor * 255).astype(np.uint8)
            rgba[:, 3] = 255
            return rgba
        uv = uvs[triangles]
        tx = (u * uv[:, 0, 0] + v * uv[:, 1, 0] + t * uv[:, 2, 0]) % 1
        ty = u * uv[:, 0, 1] + v * uv[:, 1, 1] + t * uv[:, 2, 1]
        if flip:
            ty = 1 - ty
        ty %= 1
        texels = texture[np.minimum(texture.shape[0] - 1, (ty * texture.shape[0]).astype(np.int64)),
                         np.minimum(texture.shape[1] - 1, (tx * texture.shape[1]).astype(np.int64))]
        rgba[:, :3] = np.clip(texels[:, :3] * factor, 0, 255).astype(np.uint8)
        rgba[:, 3] = texels[:, 3]
        return rgba

    # Alpha cut-outs (leaves, grilles) must not hide what is below them.
    cutout = texture is not None and uvs is not None and int(texture[..., 3].min()) <= 16
    return sample, cutout


def _rasterize_batch(xz, heights, faces, ids, window, zbuffer, colour, sample, cutout):
    """Top-down z-buffer for many triangles whose pixel boxes fit window x window."""
    h, w = zbuffer.shape
    tri = xz[faces[ids]]                                   # (n, 3, 2) in pixels
    a, b, c = tri[:, 0], tri[:, 1], tri[:, 2]
    den = (b[:, 1] - c[:, 1]) * (a[:, 0] - c[:, 0]) + (c[:, 0] - b[:, 0]) * (a[:, 1] - c[:, 1])
    usable = np.abs(den) > 1e-10
    if not usable.all():
        ids, tri, a, b, c, den = ids[usable], tri[usable], a[usable], b[usable], c[usable], den[usable]
    if not len(ids):
        return
    x0 = np.maximum(0, np.floor(tri[:, :, 0].min(1))).astype(np.int64)
    y0 = np.maximum(0, np.floor(tri[:, :, 1].min(1))).astype(np.int64)
    x1 = np.minimum(w - 1, np.ceil(tri[:, :, 0].max(1))).astype(np.int64)
    y1 = np.minimum(h - 1, np.ceil(tri[:, :, 1].max(1))).astype(np.int64)
    oy, ox = np.divmod(np.arange(window * window), window)
    px = x0[:, None] + ox[None, :]
    py = y0[:, None] + oy[None, :]
    dx, dy = px - c[:, 0, None], py - c[:, 1, None]
    u = ((b[:, 1] - c[:, 1])[:, None] * dx + (c[:, 0] - b[:, 0])[:, None] * dy) / den[:, None]
    v = ((c[:, 1] - a[:, 1])[:, None] * dx + (a[:, 0] - c[:, 0])[:, None] * dy) / den[:, None]
    t = 1 - u - v
    inside = (px <= x1[:, None]) & (py <= y1[:, None]) & (u >= -1e-5) & (v >= -1e-5) & (t >= -1e-5)
    row, col = np.nonzero(inside)
    if not len(row):
        return
    face = ids[row]
    triangles = faces[face]
    uu, vv, tt = u[row, col], v[row, col], t[row, col]
    hv = heights[triangles]
    z = uu * hv[:, 0] + vv * hv[:, 1] + tt * hv[:, 2]
    pixel = py[row, col] * w + px[row, col]
    rgba = None
    if cutout:
        rgba = sample(triangles, uu, vv, tt)
        keep = rgba[:, 3] > 16
        pixel, z, triangles, uu, vv, tt, rgba = pixel[keep], z[keep], triangles[keep], uu[keep], vv[keep], tt[keep], rgba[keep]
        if not len(pixel):
            return
    # The highest sample of each pixel, kept only where it is above what is drawn already.
    order = np.lexsort((z, pixel))
    last = np.r_[pixel[order][1:] != pixel[order][:-1], True]
    pick = order[last]
    above = z[pick] > zbuffer.ravel()[pixel[pick]]
    pick = pick[above]
    if not len(pick):
        return
    zbuffer.ravel()[pixel[pick]] = z[pick]
    colour.reshape(-1, 4)[pixel[pick]] = rgba[pick] if cutout else sample(triangles[pick], uu[pick], vv[pick], tt[pick])


def _rasterize_one(xz, heights, face, zbuffer, colour, sample):
    """One large triangle, drawn over its own pixel box."""
    h, w = zbuffer.shape
    tri = xz[face]
    a, b, c = tri
    den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
    if abs(den) < 1e-10:
        return
    x0, y0 = np.maximum(0, np.floor(tri.min(0)).astype(int))
    x1, y1 = np.minimum([w - 1, h - 1], np.ceil(tri.max(0)).astype(int))
    if x1 < x0 or y1 < y0:
        return
    ys, xs = np.mgrid[y0:y1 + 1, x0:x1 + 1]
    u = ((b[1] - c[1]) * (xs - c[0]) + (c[0] - b[0]) * (ys - c[1])) / den
    v = ((c[1] - a[1]) * (xs - c[0]) + (a[0] - c[0]) * (ys - c[1])) / den
    t = 1 - u - v
    z = u * heights[face[0]] + v * heights[face[1]] + t * heights[face[2]]
    rows, cols = np.nonzero((u >= -1e-5) & (v >= -1e-5) & (t >= -1e-5) & (z > zbuffer[y0:y1 + 1, x0:x1 + 1]))
    if not len(rows):
        return
    rgba = sample(np.broadcast_to(face, (len(rows), 3)), u[rows, cols], v[rows, cols], t[rows, cols])
    keep = rgba[:, 3] > 16
    rows, cols = rows[keep], cols[keep]
    zbuffer[y0 + rows, x0 + cols] = z[rows, cols]
    colour[y0 + rows, x0 + cols] = rgba[keep]


def _mask_polygons(mask, lo, span, w, h, holes):
    """Vector polygons of a pixel mask, in metres (pixel-accurate; only a filler here)."""
    import shapely
    from shapely.geometry import Polygon
    rings = []
    for contour in find_contours(np.pad(mask.astype(float), 1), .5, positive_orientation='high'):
        if len(contour) < 4:
            continue
        xy = np.column_stack([(contour[:, 1] - 1) / (w - 1) * span[0] + lo[0], (contour[:, 0] - 1) / (h - 1) * span[2] + lo[2]])
        ring = Polygon(xy)
        if ring.is_valid and ring.area > 0:
            rings.append(ring)
    if not rings:
        return Polygon()
    if not holes:
        return shapely.union_all(rings)
    rings.sort(key=lambda p: p.area, reverse=True)
    geometry = Polygon()
    for ring in rings:
        geometry = geometry.symmetric_difference(ring)
    return geometry


def outline(parts, covered, lo, span, holes=False, progress=lambda *args: None):
    """
    The model's exact top-down outline, made from its own triangle edges.

    No simplification, decimation or vertex budget: the coverage raster only says where
    the boundary runs, and the original triangles near it are united there, so the
    outline follows the source edges. Interior holes are filled unless holes=True: the
    detail inside belongs to the parallax texture, not to the outline.
    """
    import shapely
    from shapely.geometry import Polygon
    h, w = covered.shape
    pixel_m = max(span[0] / max(1, w - 1), span[2] / max(1, h - 1))
    mask = covered if holes else ndi.binary_fill_holes(covered)
    labels, count = ndi.label(mask)
    if count:
        sizes = ndi.sum(mask, labels, np.arange(1, count + 1))
        mask = np.isin(labels, np.nonzero(sizes >= 4)[0] + 1)     # stray specks of dust
    core = _mask_polygons(ndi.binary_erosion(mask, iterations=2), lo, span, w, h, holes)
    zone = ndi.binary_dilation(mask, iterations=3) & ~ndi.binary_erosion(mask, iterations=3)
    table = np.pad(zone.cumsum(0, dtype=np.int64).cumsum(1), ((1, 0), (1, 0)))
    pieces = []
    for p in parts:
        faces = np.asarray(p['faces'], dtype=np.int64)
        if not len(faces):
            continue
        flat = p['pos'][:, [0, 2]].astype(np.float64)
        pix = (flat - lo[[0, 2]]) / span[[0, 2]] * np.array([w - 1, h - 1])
        for start in range(0, len(faces), 500_000):
            f = faces[start:start + 500_000]
            tri = pix[f]
            x0 = np.clip(np.floor(tri[:, :, 0].min(1)), 0, w - 1).astype(np.int64)
            x1 = np.clip(np.ceil(tri[:, :, 0].max(1)), 0, w - 1).astype(np.int64)
            y0 = np.clip(np.floor(tri[:, :, 1].min(1)), 0, h - 1).astype(np.int64)
            y1 = np.clip(np.ceil(tri[:, :, 1].max(1)), 0, h - 1).astype(np.int64)
            near = (table[y1 + 1, x1 + 1] - table[y0, x1 + 1] - table[y1 + 1, x0] + table[y0, x0]) > 0
            metres = flat[f[near]]
            e1, e2 = metres[:, 1] - metres[:, 0], metres[:, 2] - metres[:, 0]
            area = np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0])
            metres = metres[area > (pixel_m * 1e-6) ** 2]           # walls seen edge-on add nothing
            if len(metres):
                pieces.append(shapely.polygons(metres))
    progress(.86, 'Uniting the source edges along the outline…')
    geometry = shapely.union_all(np.concatenate([np.asarray([core], dtype=object), *pieces]) if pieces else np.asarray([core], dtype=object))
    polygons = [g for g in getattr(geometry, 'geoms', [geometry]) if g.geom_type == 'Polygon' and g.area >= 4 * pixel_m * pixel_m]
    if holes:
        polygons = [Polygon(g.exterior, [r for r in g.interiors if Polygon(r).area >= 4 * pixel_m * pixel_m]) for g in polygons]
    else:
        polygons = [Polygon(g.exterior) for g in polygons]
        polygons = [Polygon(g.exterior) for g in getattr(shapely.union_all(polygons), 'geoms', [shapely.union_all(polygons)]) if g.geom_type == 'Polygon']
    # Only exactly redundant points (collinear to well under a millimetre) are removed.
    geometry = shapely.union_all(polygons).simplify(min(1e-4, pixel_m * 1e-3), preserve_topology=True)
    return [g for g in getattr(geometry, 'geoms', [geometry]) if g.geom_type == 'Polygon' and not g.is_empty]


AUTO_CAP_PERCENTILE = 98
SMOOTH_PX = .8


def bake(source, folder, resolution=1024, tolerance=0, progress=lambda *args: None, holes=False, height_cap_m=0):
    """
    Project a model straight down onto a flat outline and bake what is seen from above.

    Writes the flat low-poly outline (shape.glb) and:
      surface.png  ONE RGBA texture for it: the colour seen from above in RGB, the height of
                   that surface in alpha (0 the lowest point, 255 the highest), relief_m
                   metres apart, so the flat outline shows the model's relief by parallax;
      colour.png, height.png, normal.png  the same information split, for previews.
    The colour is extended past the outline, so texture filtering and parallax at its
    edges never pick up a black background.
    """
    source = convert(source)
    if source.suffix.lower() == '.glb':
        from app import native_glb as NG
        document, binary = NG.read(source)
        records = NG.records(document)
        faces = glb_triangles(document)
        if faces > 3000000:
            raise ValueError('Bake at most 3 million triangles per import. Split this layout first.')
        if any(im.get('uri') and not im['uri'].startswith('data:') for im in document.get('images', [])):
            raise ValueError('Embed the material textures in the GLB before generating maps.')
        del document, binary, records
    parts = OB._from_trimesh(source, preserve_scene=True)
    if not parts:
        raise ValueError('No mesh geometry found.')
    count = sum(len(p['faces']) for p in parts)
    if count > 3000000:
        raise ValueError('Bake at most 3 million triangles per geometry import. Split very large layouts first.')
    lo = np.min([p['pos'].min(0) for p in parts], 0)
    hi = np.max([p['pos'].max(0) for p in parts], 0)
    span = hi - lo
    if min(span[0], span[2]) < 1e-5:
        raise ValueError('The model needs a non-zero X/Z footprint. Export it Y up.')
    w = int(resolution)
    h = max(16, round(resolution * span[2] / span[0]))
    if h > resolution:
        w = max(16, round(resolution * span[0] / span[2]))
        h = resolution
    zbuffer = np.full((h, w), -np.inf, dtype='float32')
    colour = np.zeros((h, w, 4), dtype='uint8')
    done = 0
    for p in parts:
        xz = (p['pos'][:, [0, 2]] - lo[[0, 2]]) / span[[0, 2]] * np.array([w - 1, h - 1])
        heights = p['pos'][:, 1].astype(np.float64)
        faces = np.asarray(p['faces'], dtype=np.int64)
        if not len(faces):
            continue
        sample, cutout = _sampler(p, source)
        tri = xz[faces]
        extent = np.maximum(np.ceil(tri[:, :, 0].max(1)) - np.floor(tri[:, :, 0].min(1)), np.ceil(tri[:, :, 1].max(1)) - np.floor(tri[:, :, 1].min(1))) + 1
        del tri
        remaining = np.ones(len(faces), dtype=bool)
        for window in TIERS:
            ids = np.nonzero(remaining & (extent <= window))[0]
            remaining[ids] = False
            step = max(1, SAMPLES_PER_BATCH // (window * window))
            for start in range(0, len(ids), step):
                chunk = ids[start:start + step]
                _rasterize_batch(xz, heights, faces, chunk, window, zbuffer, colour, sample, cutout)
                done += len(chunk)
                progress(done / count * .8, f'Baking triangle {done:,} / {count:,}')
        for i, face_index in enumerate(np.nonzero(remaining)[0]):
            _rasterize_one(xz, heights, faces[face_index], zbuffer, colour, sample)
            done += 1
            if i % 500 == 0:
                progress(done / count * .8, f'Baking triangle {done:,} / {count:,}')
    covered = np.isfinite(zbuffer)
    if not covered.any():
        raise ValueError('No upward area could be projected from this geometry.')
    progress(.82, 'Tracing the outline from the source edges…')
    shapes = outline(parts, covered, lo, span, holes, progress)
    if not shapes:
        raise ValueError('The projected outline is empty.')
    used = max(0, float(tolerance))
    if used > 0:
        # Only on request, and never to a vertex budget.
        shapes = [s.simplify(used, preserve_topology=True) for s in shapes]
    outline_vertices = sum(len(s.exterior.coords) - 1 + sum(len(r.coords) - 1 for r in s.interiors) for s in shapes)
    points, faces = M3.triangulate(shapes)
    pos = np.column_stack([points[:, 0] - (lo[0] + hi[0]) / 2, np.zeros(len(points)), points[:, 1] - (lo[2] + hi[2]) / 2])
    if np.cross(pos[faces[:, 1]] - pos[faces[:, 0]], pos[faces[:, 2]] - pos[faces[:, 0]])[:, 1].mean() < 0:
        faces = faces[:, ::-1].copy()
    uv = np.column_stack([(points[:, 0] - lo[0]) / span[0], (points[:, 1] - lo[2]) / span[2]])

    progress(.9, 'Writing the parallax texture…')
    # The outline is flat; the surface seen from above keeps its real height range in the texture.
    valid = zbuffer[covered]
    # Parallax shows shallow relief well. A few tall thin objects (trees, poles) would set
    # the whole range and squash everything else into a few levels, so heights are capped:
    # automatically at a high percentile, or at height_cap_m above the ground.
    bottom = float(np.percentile(valid, .5))
    full_relief = float(valid.max()) - bottom
    cap = float(height_cap_m) if height_cap_m and height_cap_m > 0 else float(np.percentile(valid, AUTO_CAP_PERCENTILE)) - bottom
    relief = min(full_relief, cap) if cap > 1e-6 else full_relief
    clipped_share = float(np.mean(valid > bottom + relief + 1e-6)) if relief < full_relief else 0.0
    height = np.zeros((h, w), dtype=np.float32)
    if relief > 1e-6:
        height[covered] = np.clip((zbuffer[covered] - bottom) / relief, 0, 1)
    del zbuffer
    # Colour and height continue past the outline from the nearest covered pixel.
    rows, cols = ndi.distance_transform_edt(~covered, return_distances=False, return_indices=True).astype(np.int32)
    padded = colour[rows, cols, :3]
    height = height[rows, cols]
    # Soften one-pixel steps: hard steps show as serrated, comb-like edges under parallax.
    height = ndi.gaussian_filter(height, SMOOTH_PX)
    del rows, cols, colour
    height8 = np.round(height * 255).astype(np.uint8)
    Image.fromarray(np.dstack([padded, height8]), 'RGBA').save(folder / 'surface.png')
    Image.fromarray(np.dstack([padded, np.where(covered, 255, 0).astype(np.uint8)]), 'RGBA').save(folder / 'colour.png')
    Image.fromarray(height8, 'L').save(folder / 'height.png')
    del padded
    # Slopes in metres per metre, for the preview normal map.
    height *= relief
    gy, gx = np.gradient(height, np.float32(span[2] / max(1, h - 1)), np.float32(span[0] / max(1, w - 1)))
    del height
    length = np.sqrt(gx * gx + gy * gy + 1, dtype=np.float32)
    normal = np.empty((h, w, 3), dtype=np.uint8)
    for channel, value in enumerate((-gx / length, -gy / length, 1 / length)):
        normal[..., channel] = np.round((value * .5 + .5) * 255).astype(np.uint8)
    del gx, gy, length
    Image.fromarray(normal).save(folder / 'normal.png')
    M3.write_glb_scene(folder / 'shape.glb', [{'name': 'Flat layout silhouette', 'primitives': [{'positions': pos, 'indices': faces, 'normals': np.tile([0, 1, 0], (len(pos), 1)), 'uv0': uv, 'material': 0}]}],
                       [{'name': 'Flat silhouette', 'doubleSided': True, 'pbrMetallicRoughness': {'baseColorFactor': [.4, .65, .75, 1], 'metallicFactor': 0, 'roughnessFactor': .9}}], [])
    result = {'input_triangles': count, 'output_triangles': len(faces), 'output_vertices': len(pos), 'width_m': float(span[0]), 'depth_m': float(span[2]), 'height_m': 0,
              'relief_m': relief, 'full_relief_m': full_relief, 'clipped_share': clipped_share, 'tolerance_m': used, 'outline': 'exact' if used == 0 else 'simplified', 'outline_vertices': outline_vertices, 'holes': bool(holes),
              'texture_pixel_m': float(max(span[0] / w, span[2] / h)), 'map_size': [w, h], 'packed': True,
              'note': (f'Flat plane with the exact outline of the source ({outline_vertices:,} outline points from its own edges, no decimation'
                       + (', interior holes kept' if holes else ', interior filled') + f'). {relief:.2f} m of height is baked into one parallax texture' + (f' (capped from {full_relief:.2f} m; {clipped_share * 100:.1f}% of the surface stands higher)' if clipped_share else '') + ' '
                       '(colour in RGB, height in alpha).')}
    (folder / 'geometry.json').write_text(json.dumps(result), encoding='utf-8')
    progress(1, 'Shape and parallax texture ready.')
    return result


def register(app, work):
    from fastapi import UploadFile, File, Form, HTTPException
    from fastapi.responses import FileResponse
    root = Path(work) / 'layout-geometry'
    root.mkdir(exist_ok=True)
    jobs = {}

    @app.post('/api/layout-geometry')
    async def create(file: UploadFile = File(None), upload_id: str = Form(''), resolution: int = Form(1024), tolerance_m: float = Form(0), keep_holes: bool = Form(False), height_cap_m: float = Form(0), mode: str = Form('parallax')):
        if mode not in ('parallax', 'geometry'):
            raise HTTPException(400, 'Choose a parallax plane or real geometry.')
        if not np.isfinite(height_cap_m) or not 0 <= height_cap_m <= 500:
            raise HTTPException(400, 'Use a height cap from 0 (automatic) to 500 metres.')
        if resolution not in RESOLUTIONS or not np.isfinite(tolerance_m) or not 0 <= tolerance_m <= 10:
            raise HTTPException(400, 'Use 512, 1024, 2048 or 4096 pixels and a valid outline tolerance.')
        from app import model_uploads as uploads
        if bool(file)==bool(upload_id):raise HTTPException(400,'Choose one model file.')
        try:filename=uploads.info(work,upload_id)['name'] if upload_id else file.filename or ''
        except ValueError as error:raise HTTPException(400,str(error)) from error
        suffix = Path(filename).suffix.lower()
        if suffix not in ('.glb', '.fbx', '.obj'):
            raise HTTPException(400, 'Choose material-bearing GLB, FBX or OBJ geometry. GLB embeds textures reliably.')
        identity = uuid.uuid4().hex[:12]
        folder = root / identity
        folder.mkdir()
        source = folder / ('source' + suffix)
        try:
            if upload_id:uploads.consume(work,upload_id,source)
            else:await uploads.save_file(file,source)
        except (ValueError,OSError) as error:
            shutil.rmtree(folder,ignore_errors=True)
            raise HTTPException(400,str(error)) from error
        job = {'id': identity, 'state': 'running', 'progress': 0, 'message': 'Reading source materials and geometry…'}
        jobs[identity] = job

        def run():
            try:
                if mode == 'geometry':
                    result = prepare_geometry(source, folder, lambda p, m: job.update(progress=p, message=m))
                    job.update(state='ready', result={**result, 'id': identity, 'url': f'/api/layout-geometry/{identity}/model'})
                    return
                result = bake(source, folder, resolution, tolerance_m, lambda p, m: job.update(progress=p, message=m), keep_holes, height_cap_m)
                urls = {kind + '_url': f'/api/layout-geometry/{identity}/{kind}' for kind in ('colour', 'height', 'normal', 'surface')}
                job.update(state='ready', result={**result, 'id': identity, 'url': f'/api/layout-geometry/{identity}/shape', **urls})
            except Exception as e:
                job.update(state='error', message=str(e))
        threading.Thread(target=run, daemon=True).start()
        return job

    @app.get('/api/layout-geometry/{identity}')
    def status(identity: str):
        if identity not in jobs:
            raise HTTPException(404, 'Geometry generation not found. Generate again after restarting the app.')
        return jobs[identity]

    @app.get('/api/layout-geometry/{identity}/{kind}')
    def asset(identity: str, kind: str):
        import re
        if not re.fullmatch('[a-f0-9]{12}', identity):
            raise HTTPException(400, 'Invalid geometry ID.')
        name = {'shape': 'shape.glb', 'model': 'source.glb', 'colour': 'colour.png', 'height': 'height.png', 'normal': 'normal.png', 'surface': 'surface.png'}.get(kind)
        path = root / identity / (name or 'missing')
        if not name or not path.exists():
            raise HTTPException(404, 'Generated asset not found.')
        return FileResponse(path)
