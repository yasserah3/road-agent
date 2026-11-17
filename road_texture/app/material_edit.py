"""Editing library materials from the node view: replace a map, delete it, or disconnect it.

Each material keeps its maps per channel in sources/ (what the node view shows). The maps
used for rendering (base_color.png, the packed metallic_roughness.png, normal.png, ...) are
rebuilt from them, leaving out disconnected channels. Older materials, which kept only the
render maps, get their sources split out of them on first use.
"""
from pathlib import Path
import io
import json
import shutil
import uuid
import numpy as np
from PIL import Image, ImageOps

SOURCES = ('base_color', 'roughness', 'metallic', 'normal', 'height', 'specular', 'ambient_occlusion')
OPTIONAL = ('normal', 'specular', 'ambient_occlusion', 'height')
MODES = {'base_color': 'RGBA', 'roughness': 'L', 'metallic': 'L', 'normal': 'RGB', 'height': 'L', 'specular': 'RGB', 'ambient_occlusion': 'L'}
# Neutral values for a new UDIM atlas, and Blender's defaults for a disconnected input.
FILL = {'base_color': (255, 255, 255, 255), 'roughness': 190, 'metallic': 0, 'normal': (128, 128, 255), 'height': 128, 'specular': (255, 255, 255), 'ambient_occlusion': 255}
UNCONNECTED_ROUGHNESS = 128


def ensure_sources(folder, meta):
    """Split an older material's render maps into per-channel sources (once)."""
    src = folder / 'sources'
    if src.exists() and 'sources' in meta:
        return meta
    src.mkdir(exist_ok=True)
    with Image.open(folder / 'base_color.png') as im:
        im.convert('RGBA').save(src / 'base_color.png')
    names = ['base_color']
    with Image.open(folder / 'metallic_roughness.png') as im:
        _, g, b = im.convert('RGB').split()
        g.save(src / 'roughness.png'); names.append('roughness')
        if meta.get('metallic'):
            b.save(src / 'metallic.png'); names.append('metallic')
    for c in OPTIONAL:
        if c in meta.get('channels', []) and (folder / (c + '.png')).exists():
            shutil.copyfile(folder / (c + '.png'), src / (c + '.png')); names.append(c)
    meta['sources'] = [c for c in SOURCES if c in names]
    meta.setdefault('unlinked', [])
    return meta


def thumbnail(folder, base, rows, size):
    """The sphere preview, from the first tile."""
    tile = base.crop((0, (rows - 1) * size, size, rows * size)).resize((180, 180)); pixels = np.asarray(tile, dtype=float) / 255
    yy, xx = np.mgrid[-1:1:180j, -1:1:180j]; radius = xx * xx + yy * yy; zz = np.sqrt(np.maximum(0, 1 - radius)); light = np.maximum(0, -.45 * xx - .6 * yy + .67 * zz)
    colour = np.clip(pixels[:, :, :3] * (.28 + .72 * light[:, :, None]) + .16 * np.maximum(0, zz - xx * .3 - yy * .3)[:, :, None] ** 24, 0, 1)
    sphere = np.dstack([(colour * 255).astype('uint8'), np.where(radius <= 1, pixels[:, :, 3] * 255, 0).astype('uint8')])
    Image.fromarray(sphere).save(folder / 'thumb.png')


def render_outputs(folder, meta):
    """Rebuild the render maps from the sources, leaving disconnected channels out."""
    src = folder / 'sources'
    width, height = meta['atlas_size']
    linked = [c for c in meta['sources'] if c not in meta.get('unlinked', [])]
    load = lambda c: Image.open(src / (c + '.png')).convert(MODES[c])
    base = load('base_color') if 'base_color' in linked else Image.new('RGBA', (width, height), (255, 255, 255, 255))
    # The base colour image's own transparency; with the Alpha wire deleted the material is opaque
    # (the source keeps its alpha, so reconnecting brings it back).
    meta['source_alpha'] = 'base_color' in linked and base.getchannel('A').getextrema()[0] < 255
    if 'alpha' in meta.get('unlinked', []): base.putalpha(255)
    rough = load('roughness') if 'roughness' in linked else Image.new('L', (width, height), UNCONNECTED_ROUGHNESS)
    metal = load('metallic') if 'metallic' in linked else Image.new('L', (width, height), 0)
    base.save(folder / 'base_color.png')
    Image.merge('RGB', (Image.new('L', (width, height), 255), rough, metal)).save(folder / 'metallic_roughness.png')
    for c in OPTIONAL:
        target = folder / (c + '.png')
        if c in linked:
            shutil.copyfile(src / (c + '.png'), target)
        else:
            target.unlink(missing_ok=True)
    meta['channels'] = ['base_color', 'metallic_roughness'] + [c for c in ('normal', 'specular', 'ambient_occlusion', 'height') if c in linked]
    meta['metallic'] = 'metallic' in linked
    meta['has_alpha'] = base.getchannel('A').getextrema()[0] < 255
    meta['revision'] = uuid.uuid4().hex[:12]
    thumbnail(folder, base, meta.get('rows', 1), width // max(1, meta.get('columns', 1)))
    return meta


def _decode(data, channel, convention):
    try:
        with Image.open(io.BytesIO(data)) as im:
            if im.width * im.height > 64 * 1024 * 1024:
                raise ValueError('Map exceeds 64 megapixels.')
            im.load(); image = im.convert('RGBA' if channel == 'base_color' else 'RGB')
    except (OSError, Image.DecompressionBombError) as e:
        raise ValueError('Cannot decode this image. Use PNG, JPEG or TIFF.') from e
    if channel == 'normal':
        if convention not in ('opengl', 'directx'):
            raise ValueError('Choose OpenGL or DirectX for the normal map.')
        if convention == 'directx':
            r, g, b = image.split(); image = Image.merge('RGB', (r, ImageOps.invert(g), b))
    return image.convert(MODES[channel])


def apply_edits(folder, meta, ops, files):
    """ops: [{op: replace|remove|unlink|link, channel, file?, tile?, normal_convention?}]."""
    ensure_sources(folder, meta)
    src = folder / 'sources'
    sources, unlinked = list(meta['sources']), list(meta.get('unlinked', []))
    width, height = meta['atlas_size']
    columns, rows = meta.get('columns', 1), meta.get('rows', 1)
    size = width // max(1, columns)
    if not isinstance(ops, list) or not ops or len(ops) > 64:
        raise ValueError('Nothing to save.')
    for op in ops:
        channel, kind = op.get('channel'), op.get('op')
        if channel == 'alpha':
            # The Alpha wire from the base colour image: only connected or not.
            if kind not in ('unlink', 'link'):
                raise ValueError('Alpha can only be connected or disconnected.')
            unlinked = [c for c in unlinked if c != 'alpha'] + (['alpha'] if kind == 'unlink' else [])
            continue
        if channel not in SOURCES:
            raise ValueError('Unknown map.')
        if kind == 'replace':
            index = op.get('file')
            if not isinstance(index, int) or not 0 <= index < len(files):
                raise ValueError('Choose an image for the map.')
            image = _decode(files[index], channel, op.get('normal_convention'))
            if meta.get('kind') == 'udim':
                tile = int(op.get('tile') or 1001)
                col, row = (tile - 1001) % 10, (tile - 1001) // 10
                if not 1001 <= tile <= 1999 or col >= columns or row >= rows:
                    raise ValueError(f'This UDIM material has tiles 1001–{1001 + (rows - 1) * 10 + columns - 1}; choose one of them.')
                path = src / (channel + '.png')
                canvas = Image.open(path).convert(MODES[channel]) if path.exists() else Image.new(MODES[channel], (width, height), FILL[channel])
                canvas.paste(image.resize((size, size), Image.Resampling.LANCZOS), (col * size, (rows - 1 - row) * size))
                canvas.save(path)
            else:
                image.resize((width, height), Image.Resampling.LANCZOS).save(src / (channel + '.png'))
            if channel not in sources:
                sources.append(channel)
            if channel in unlinked:
                unlinked.remove(channel)
        elif kind == 'remove':
            (src / (channel + '.png')).unlink(missing_ok=True)
            sources = [c for c in sources if c != channel]
            unlinked = [c for c in unlinked if c != channel]
        elif kind == 'unlink':
            if channel in sources and channel not in unlinked:
                unlinked.append(channel)
        elif kind == 'link':
            if channel not in sources:
                raise ValueError('That map was deleted; replace its image first.')
            unlinked = [c for c in unlinked if c != channel]
        else:
            raise ValueError('Unknown edit.')
    meta['sources'] = [c for c in SOURCES if c in sources]
    meta['unlinked'] = [c for c in SOURCES if c in unlinked] + (['alpha'] if 'alpha' in unlinked else [])
    return render_outputs(folder, meta)


def duplicate(library, mid, name=None):
    """A copy of a library material with its own id, for one object's slot."""
    source = library / mid
    meta = json.loads((source / 'material.json').read_text())
    new = uuid.uuid4().hex[:12]
    shutil.copytree(source, library / new)
    meta.update(id=new, name=(name or meta['name'] + ' (unique)')[:160], thumb=f'/api/object-materials/{new}/thumb', revision=uuid.uuid4().hex[:12])
    (library / new / 'material.json').write_text(json.dumps(meta), encoding='utf-8')
    return meta
