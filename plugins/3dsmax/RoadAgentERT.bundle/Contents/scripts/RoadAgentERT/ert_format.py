"""The .ert file: light baked in another program (3ds Max) for the objects of one floor.

Road Agent's own format, written by the 3ds Max plugin (plugins/3dsmax/RoadAgentERT) and read by
the server (app/baked_ert.py) and the viewer (ui/web-baked.js). Only the standard library is used:
the same file runs inside 3ds Max's Python. The plugin keeps a byte-identical copy of this file.

Layout (little endian, every block starts on a multiple of 8 bytes):

    0   8  magic            89 45 52 54 0D 0A 1A 0A   ("\\x89ERT\\r\\n\\x1a\\n")
    8   4  version          2 (version 1 files are still read)
   12   4  flags            0
   16   4  manifest bytes   UTF-8 JSON, padded with spaces to a multiple of 8
   20   4  chunk count
   24   8  file bytes       the whole file
   32  32  SHA-256 of the manifest (without its padding)
   64      manifest
    .      chunk table: per chunk  u64 offset, u64 length, 32 bytes SHA-256 of its data
    .      chunk data

The manifest:

    {"format": "ert", "version": 2,
     "generator": {"name", "version", "host", "renderer"},
     "created": "2026-11-28T10:00:00Z",
     "space": {"units": "m", "up": "+y", "handedness": "right"},   # glTF's: x, z, -y of 3ds Max
     "scene": {"file": "tower.max"},
     "floor": {"number": 1, "name": "Ground floor"},
     "maps": ["lighting", "ambient_occlusion"],                     # what was baked
     "objects": [{"name": "Wall_01", "group": "walls",               # objects | walls | interiors
                  "triangles": 120, "bounds": [[x, y, z], [x, y, z]], "area_m2": 31.5,
                  "geometry": {"chunk": 0, "encoding": "deflate"},   # float32 xyz * 3 per triangle,
                                                                     # then float32 uv * 3 per triangle
                  "maps": {"lighting": {"chunk": 1, "mime": "image/png", "width": 512, "height": 512}}}]}

Version 2 adds (all optional, so a version 2 file can also be a version 1 file with another number):

     "units": [{"id": "u1", "name": "Flat 101", "bounds": [[x, y, z], [x, y, z]]}],   # the floor group's child groups
     "lamps": [{"id": "L1", "name": "Pendant", "unit": "u1", "objects": ["Pendant_Shade"],
                "lights": ["VRayLight001"], "on": false, "how": "child"}],          # how the light was linked
     "warnings": ["VRayLight007 is linked to no lamp: it is baked into the base light"],
     objects[i]: "unit": "u1" (or null: the floor's own, shared by its units),
                 "movable": true (baked without casting shadows on the room; see "shadow"),
                 "maps": {"diffuse", "light" (the base light layer, HDR), "ambient_occlusion", "glossiness", ...},
                 "layers": {"L1": {map}},          # the light of lamp L1 alone (HDR), added on the base light
                 "shadow": {map, "corners": [[x, y, z] * 4]}   # a movable's soft contact shadow: a card
                                                               # under it, UV (0,0) (1,0) (1,1) (0,1) at the corners

The look: colour = diffuse x (light + sum of the lamps that are on: layer) x ambient occlusion. Light
adds up, so switching a lamp adds or takes away its layer and the result is what the renderer gives
with that lamp on or off. HDR maps are Radiance RGBE (image/vnd.radiance, linear light).

Object names are the link between the two programs: the system finds each object by its name,
so names must not change between the bake and the model imported into Road Agent.
"""
import hashlib
import json
import struct
import time
import zlib

MAGIC = b'\x89ERT\r\n\x1a\n'
VERSION = 2
VERSIONS = (1, 2)
HEADER = 64
ROW = 48                                   # one chunk table row
MAX_FILE = 2 * 1024 ** 3                   # 2 GiB
MAX_MANIFEST = 32 * 1024 ** 2
MAX_OBJECTS = 50000
MAX_TRIANGLES = 20_000_000                 # all objects of a file together
MAX_UNITS = 2000
MAX_LAMPS = 5000
GROUPS = ('objects', 'walls', 'interiors')
# what can be baked and what the viewer does with it (see docs/BAKED_ERT.md)
MAPS = {
    'complete': 'Complete map: the finished look (colour and light together)',
    'lighting': 'Lighting map: the light alone (direct, bounced and shadows); the colours stay the object\'s own',
    'shadows': 'Shadows map: where shadows fall',
    'ambient_occlusion': 'Ambient occlusion: the soft darkening in corners',
    'diffuse': 'Diffuse map: the colours alone, without light',
    'light': 'Base light (HDR): sun, sky and the lights that do not switch, with their bounce; lamps add their layers on it',
    'glossiness': 'Glossiness: 1 is a mirror (roughness = 1 - glossiness)',
    'roughness': 'Roughness: 0 is a mirror',
    'metalness': 'Metalness',
    'specular': 'Specular: the colour of reflections',
    'normal': 'Normal map (tangent space): the small relief of the material',
    'opacity': 'Opacity: white is solid',
}
MIMES = {'image/png': b'\x89PNG\r\n\x1a\n', 'image/jpeg': b'\xff\xd8\xff', 'image/vnd.radiance': b'#?'}


class ERTError(ValueError):
    """The file is not a valid .ert file (or cannot be written as one)."""


def _pad(n):
    return (-n) % 8


def name_key(name):
    """The name as three.js keeps it on a loaded object (and as the viewer compares names):
    white space becomes _, and [ ] . : / are taken out."""
    import re
    return re.sub(r'[\[\]\.:/]', '', re.sub(r'\s', '_', str(name or '')))


def pack_geometry(positions, uvs):
    """positions: 9 floats per triangle (three corners), uvs: 6 floats per triangle -> deflated bytes."""
    if len(positions) % 9 or len(uvs) * 3 != len(positions) * 2:
        raise ERTError('Each triangle needs three corners and three UVs.')
    raw = struct.pack('<%df' % len(positions), *positions) + struct.pack('<%df' % len(uvs), *uvs)
    return zlib.compress(raw, 6)


def unpack_geometry(data, triangles, encoding='deflate'):
    """-> (positions, uvs) as tuples of floats."""
    raw = zlib.decompress(data) if encoding == 'deflate' else bytes(data)
    if len(raw) != triangles * 60:
        raise ERTError('An object\'s geometry is incomplete.')
    return struct.unpack_from('<%df' % (triangles * 9), raw, 0), struct.unpack_from('<%df' % (triangles * 6), raw, triangles * 36)


def image_size(data):
    """(width, height) of a PNG, JPEG or Radiance HDR (RGBE) image."""
    data = bytes(data[:65536]) if not isinstance(data, bytes) else data
    if data.startswith(b'#?'):
        import re
        head = data[:4096]
        end = head.find(b'\n\n')
        if end < 0 or b'FORMAT=32-bit_rle_rgbe' not in head[:end]:
            raise ERTError('An HDR map is not a Radiance RGBE image.')
        line = head[end + 2:head.find(b'\n', end + 2)].decode('ascii', 'replace')
        found = re.fullmatch(r'-Y (\d+) \+X (\d+)', line.strip())
        if not found:
            raise ERTError('An HDR map must be stored top to bottom (-Y h +X w).')
        return int(found.group(2)), int(found.group(1))
    if data.startswith(MIMES['image/png']) and len(data) >= 24:
        return struct.unpack('>II', data[16:24])
    if data.startswith(MIMES['image/jpeg']):
        at = 2
        while at + 9 < len(data):
            if data[at] != 0xFF:
                at += 1
                continue
            marker = data[at + 1]
            if marker in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
                h, w = struct.unpack('>HH', data[at + 5:at + 9])
                return w, h
            at += 2 + struct.unpack('>H', data[at + 2:at + 4])[0]
    raise ERTError('Baked maps must be PNG, JPEG or HDR images.')


def mime_of(data):
    for mime, magic in MIMES.items():
        if bytes(data[:len(magic)]) == magic:
            return mime
    raise ERTError('Baked maps must be PNG, JPEG or HDR images.')


def _bounds(values):
    return isinstance(values, list) and len(values) == 2 and all(isinstance(c, list) and len(c) == 3 and all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in c) for c in values)


class Writer:
    """Collects one floor's objects and writes the .ert file.

        w = Writer(floor={'number': 1, 'name': 'Ground floor'}, generator={...})
        w.add_object('Wall_01', 'walls', positions, uvs, {'lighting': png_bytes})
        w.write('ground-floor.ert')
    """

    def __init__(self, floor, generator=None, scene=None, maps=None):
        self.floor = {'number': int(floor.get('number', 1)), 'name': str(floor.get('name') or 'Floor')[:160]}
        self.generator = dict(generator or {'name': 'Road Agent ERT'})
        self.scene = dict(scene or {})
        self.maps = list(maps or [])
        self.objects, self.chunks = [], []
        self.units, self.lamps, self.warnings = [], [], []

    def _chunk(self, data):
        self.chunks.append(bytes(data))
        return len(self.chunks) - 1

    def _map(self, data):
        width, height = image_size(data)
        return {'chunk': self._chunk(data), 'mime': mime_of(data), 'width': width, 'height': height}

    def add_unit(self, ident, name, bounds=None):
        """A unit of the floor (a child group of the floor group in 3ds Max)."""
        record = {'id': str(ident), 'name': str(name or ident)[:160]}
        if bounds is not None:
            record['bounds'] = [[float(v) for v in bounds[0]], [float(v) for v in bounds[1]]]
        self.units.append(record)
        return record

    def add_lamp(self, ident, name, unit=None, objects=(), lights=(), on=False, how=''):
        """A lamp: the objects its lights belong to; its light is baked as a layer of its own."""
        record = {'id': str(ident), 'name': str(name or ident)[:160], 'unit': unit, 'objects': [str(o) for o in objects],
                  'lights': [str(l) for l in lights], 'on': bool(on), 'how': str(how or '')}
        self.lamps.append(record)
        return record

    def warn(self, text):
        if len(self.warnings) < 500:
            self.warnings.append(str(text)[:400])

    def add_object(self, name, group, positions, uvs, maps, unit=None, layers=None, movable=False, shadow=None):
        name = str(name or '')
        if not name.strip():
            raise ERTError('Every object needs a name.')
        if group not in GROUPS:
            raise ERTError('Unknown group %r.' % group)
        if not positions:
            raise ERTError('%s has no triangles.' % name)
        triangles = len(positions) // 9
        xs, ys, zs = positions[0::3], positions[1::3], positions[2::3]
        area = 0.0
        for t in range(triangles):
            a = positions[t * 9:t * 9 + 3]; b = positions[t * 9 + 3:t * 9 + 6]; c = positions[t * 9 + 6:t * 9 + 9]
            u = (b[0] - a[0], b[1] - a[1], b[2] - a[2]); v = (c[0] - a[0], c[1] - a[1], c[2] - a[2])
            area += 0.5 * ((u[1] * v[2] - u[2] * v[1]) ** 2 + (u[2] * v[0] - u[0] * v[2]) ** 2 + (u[0] * v[1] - u[1] * v[0]) ** 2) ** 0.5
        record = {'name': name, 'group': group, 'triangles': triangles,
                  'bounds': [[min(xs), min(ys), min(zs)], [max(xs), max(ys), max(zs)]], 'area_m2': round(area, 4),
                  'geometry': {'chunk': self._chunk(pack_geometry(positions, uvs)), 'encoding': 'deflate'}, 'maps': {}}
        for kind, data in (maps or {}).items():
            if kind not in MAPS:
                raise ERTError('Unknown map %r.' % kind)
            record['maps'][kind] = self._map(data)
            if kind not in self.maps:
                self.maps.append(kind)
        if unit is not None:
            record['unit'] = str(unit)
        if movable:
            record['movable'] = True
        if layers:
            record['layers'] = {str(k): self._map(v) for k, v in layers.items()}
        if shadow:
            data, corners = shadow
            if not (isinstance(corners, (list, tuple)) and len(corners) == 4 and all(len(c) == 3 for c in corners)):
                raise ERTError('%s: a shadow card needs four corners.' % name)
            record['shadow'] = dict(self._map(data), corners=[[float(v) for v in c] for c in corners])
        self.objects.append(record)
        return record

    def manifest(self):
        out = {'format': 'ert', 'version': VERSION, 'generator': self.generator,
               'created': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
               'space': {'units': 'm', 'up': '+y', 'handedness': 'right'},
               'scene': self.scene, 'floor': self.floor, 'maps': self.maps, 'objects': self.objects}
        if self.units:
            out['units'] = self.units
        if self.lamps:
            out['lamps'] = self.lamps
        if self.warnings:
            out['warnings'] = self.warnings
        return out

    def to_bytes(self):
        return build(self.manifest(), self.chunks)

    def write(self, path):
        """Writes the file part by part (the maps are not copied into one block first)."""
        head, total = _layout(self.manifest(), self.chunks)
        temporary = str(path) + '.part'
        with open(temporary, 'wb') as f:
            f.write(head)
            for data in self.chunks:
                f.write(data)
                f.write(b'\0' * _pad(len(data)))
        import os
        os.replace(temporary, str(path))
        return total


def build(manifest, chunks):
    head, _ = _layout(manifest, chunks)
    return head + b''.join(bytes(d) + b'\0' * _pad(len(d)) for d in chunks)


def _layout(manifest, chunks):
    """The header, the manifest and the chunk table (what comes before the chunks) -> (bytes, file size)."""
    text = json.dumps(manifest, separators=(',', ':'), ensure_ascii=False).encode('utf-8')
    if len(text) > MAX_MANIFEST:
        raise ERTError('Too many objects for one file.')
    padded = text + b' ' * _pad(len(text))
    table_at = HEADER + len(padded)
    at = table_at + ROW * len(chunks)
    table = bytearray()
    for data in chunks:
        table += struct.pack('<QQ', at, len(data)) + hashlib.sha256(data).digest()
        at += len(data) + _pad(len(data))
    total = at
    if total > MAX_FILE:
        raise ERTError('The file would be larger than 2 GB.')
    head = MAGIC + struct.pack('<IIII', VERSION, 0, len(text), len(chunks)) + struct.pack('<Q', total) + hashlib.sha256(text).digest()
    return head + padded + bytes(table), total


class Reader:
    """Reads and checks an .ert file: Reader(data).manifest, .chunk(i), .geometry(obj), .image(obj, kind)."""

    def __init__(self, data):
        self.data = memoryview(data)
        if len(data) < HEADER or bytes(self.data[:8]) != MAGIC:
            raise ERTError('This is not an .ert file.')
        version, _flags, length, count = struct.unpack_from('<IIII', self.data, 8)
        (total,) = struct.unpack_from('<Q', self.data, 24)
        if version not in VERSIONS:
            raise ERTError('This .ert file is version %d; this Road Agent reads versions 1 and %d. Update Road Agent.' % (version, VERSION))
        if total != len(data):
            raise ERTError('The .ert file is incomplete (%d of %d bytes).' % (len(data), total))
        if not 2 <= length <= MAX_MANIFEST or HEADER + length + _pad(length) + ROW * count > len(data):
            raise ERTError('The .ert file header is damaged.')
        text = bytes(self.data[HEADER:HEADER + length])
        if hashlib.sha256(text).digest() != bytes(self.data[32:64]):
            raise ERTError('The .ert file is damaged (its object list does not match its checksum).')
        try:
            self.manifest = json.loads(text.decode('utf-8'))
        except ValueError:
            raise ERTError('The .ert object list cannot be read.')
        table_at = HEADER + length + _pad(length)
        self.table = []
        for i in range(count):
            offset, size = struct.unpack_from('<QQ', self.data, table_at + i * ROW)
            digest = bytes(self.data[table_at + i * ROW + 16:table_at + i * ROW + 48])
            if offset % 8 or offset < table_at + ROW * count or offset + size > len(data):
                raise ERTError('The .ert file is damaged (a part lies outside the file).')
            self.table.append((offset, size, digest))
        self._check_manifest()

    def _check_manifest(self):
        m = self.manifest
        if not isinstance(m, dict) or m.get('format') != 'ert':
            raise ERTError('This is not an .ert file.')
        objects = m.get('objects')
        if not isinstance(objects, list) or not 1 <= len(objects) <= MAX_OBJECTS:
            raise ERTError('The .ert file has no objects.')
        floor = m.get('floor')
        if not isinstance(floor, dict):
            raise ERTError('The .ert file names no floor.')
        units = m.get('units', [])
        if not isinstance(units, list) or len(units) > MAX_UNITS or not all(isinstance(u, dict) and isinstance(u.get('id'), str) and u['id'] for u in units):
            raise ERTError('The .ert file\'s units are not valid.')
        unit_ids = {u['id'] for u in units}
        if len(unit_ids) != len(units) or any('bounds' in u and not _bounds(u['bounds']) for u in units):
            raise ERTError('The .ert file\'s units are not valid.')
        lamps = m.get('lamps', [])
        if not isinstance(lamps, list) or len(lamps) > MAX_LAMPS or not all(isinstance(l, dict) and isinstance(l.get('id'), str) and l['id'] and (l.get('unit') is None or l.get('unit') in unit_ids) and isinstance(l.get('objects', []), list) for l in lamps):
            raise ERTError('The .ert file\'s lamps are not valid.')
        lamp_ids = {l['id'] for l in lamps}
        if len(lamp_ids) != len(lamps):
            raise ERTError('The .ert file names a lamp twice.')
        if not isinstance(m.get('warnings', []), list):
            raise ERTError('The .ert file\'s warnings are not valid.')
        triangles = 0
        for o in objects:
            if not isinstance(o, dict) or not isinstance(o.get('name'), str) or not o['name'].strip():
                raise ERTError('An object in the .ert file has no name.')
            if o.get('group') not in GROUPS:
                raise ERTError('%s: unknown group.' % o['name'])
            n = o.get('triangles')
            if not isinstance(n, int) or n < 1:
                raise ERTError('%s: no triangles.' % o['name'])
            triangles += n
            g = o.get('geometry')
            if not isinstance(g, dict) or not self._index(g.get('chunk')) or g.get('encoding') not in ('deflate', 'raw'):
                raise ERTError('%s: its geometry is missing.' % o['name'])
            b = o.get('bounds')
            if not (isinstance(b, list) and len(b) == 2 and all(isinstance(c, list) and len(c) == 3 and all(isinstance(v, (int, float)) for v in c) for c in b)):
                raise ERTError('%s: its bounds are missing.' % o['name'])
            maps = o.get('maps')
            if not isinstance(maps, dict):
                raise ERTError('%s: its maps are missing.' % o['name'])
            for kind, ref in maps.items():
                if kind not in MAPS:
                    raise ERTError('%s: the %s map is not valid.' % (o['name'], kind))
                self._check_map(o['name'], kind, ref)
            if o.get('unit') is not None and o['unit'] not in unit_ids:
                raise ERTError('%s: its unit is not in the file.' % o['name'])
            layers = o.get('layers', {})
            if not isinstance(layers, dict) or any(k not in lamp_ids for k in layers):
                raise ERTError('%s: a light layer names a lamp that is not in the file.' % o['name'])
            for k, ref in layers.items():
                self._check_map(o['name'], 'lamp ' + k, ref)
            shadow = o.get('shadow')
            if shadow is not None:
                self._check_map(o['name'], 'shadow', shadow)
                corners = shadow.get('corners')
                if not (isinstance(corners, list) and len(corners) == 4 and all(isinstance(c, list) and len(c) == 3 and all(isinstance(v, (int, float)) for v in c) for c in corners)):
                    raise ERTError('%s: its shadow card has no corners.' % o['name'])
        if triangles > MAX_TRIANGLES:
            raise ERTError('The .ert file has too many triangles.')

    def _check_map(self, name, kind, ref):
        if not isinstance(ref, dict) or not self._index(ref.get('chunk')) or ref.get('mime') not in MIMES:
            raise ERTError('%s: the %s map is not valid.' % (name, kind))
        if not all(isinstance(ref.get(k), int) and 1 <= ref[k] <= 16384 for k in ('width', 'height')):
            raise ERTError('%s: the %s map has no size.' % (name, kind))

    def maps_of(self, obj):
        """(label, ref) of every image of an object: its maps, its light layers, its shadow card."""
        out = [(k, r) for k, r in obj['maps'].items()] + [('lamp ' + k, r) for k, r in (obj.get('layers') or {}).items()]
        return out + ([('shadow', obj['shadow'])] if obj.get('shadow') else [])

    def _index(self, value):
        return isinstance(value, int) and not isinstance(value, bool) and 0 <= value < len(self.table)

    def chunk(self, index, verify=True):
        offset, size, digest = self.table[index]
        data = self.data[offset:offset + size]
        if verify and hashlib.sha256(data).digest() != digest:
            raise ERTError('The .ert file is damaged (part %d does not match its checksum).' % index)
        return data

    def verify(self):
        """Checks every part's checksum (the manifest's is checked on opening)."""
        for i in range(len(self.table)):
            self.chunk(i)
        for o in self.manifest['objects']:
            for kind, ref in self.maps_of(o):
                if mime_of(self.chunk(ref['chunk'], False)) != ref['mime']:
                    raise ERTError('%s: the %s map is not the image it says.' % (o['name'], kind))
        return True

    def geometry(self, obj):
        g = obj['geometry']
        return unpack_geometry(self.chunk(g['chunk']), obj['triangles'], g['encoding'])

    def image(self, obj, kind):
        return bytes(self.chunk(obj['maps'][kind]['chunk']))
