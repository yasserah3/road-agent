"""Small, validated scene deltas; the full snapshot changes only on commit."""
import math
import re

PROPERTIES = {'color', 'emissive', 'roughness', 'metalness', 'opacity', 'transparent',
              'emissiveIntensity', 'normalScale', 'aoMapIntensity', 'side', 'alphaTest'}
MAPS = {'map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'specularColorMap'}


def clean(edits):
    if not isinstance(edits, dict) or set(edits) - {'objects', 'materials'}:
        raise ValueError('Invalid scene edits.')
    result = {'objects': {}, 'materials': {}}
    for kind in result:
        values = edits.get(kind, {})
        if not isinstance(values, dict) or len(values) > 10000:
            raise ValueError('Invalid scene edit list.')
        for identity, value in values.items():
            if not isinstance(identity, str) or not re.fullmatch(r'[A-Za-z0-9_.:-]{1,128}', identity) or not isinstance(value, dict):
                raise ValueError('Invalid scene identity.')
            if kind == 'objects':
                if set(value) - {'position', 'rotation', 'scale', 'name', 'visible'}:
                    raise ValueError('Unsupported object setting.')
                for key in ('position', 'rotation', 'scale'):
                    if key in value:
                        vector(value[key], 3)
                        if key == 'scale' and any(abs(n) < 1e-9 for n in value[key]):
                            raise ValueError('Scale cannot be zero.')
                if 'name' in value and (not isinstance(value['name'], str) or len(value['name']) > 256):
                    raise ValueError('Invalid object name.')
                if 'visible' in value and not isinstance(value['visible'], bool):
                    raise ValueError('Invalid visibility.')
            else:
                if set(value) - {'values', 'maps'} or set(value.get('values', {})) - PROPERTIES or set(value.get('maps', {})) - MAPS:
                    raise ValueError('Unsupported material setting.')
                for key, number in value.get('values', {}).items():
                    if key == 'normalScale':
                        vector(number, 2)
                    elif key == 'transparent':
                        if not isinstance(number, bool):
                            raise ValueError('Invalid transparency.')
                    elif not isinstance(number, (int, float)) or not math.isfinite(number):
                        raise ValueError('Invalid material value.')
                    elif key in {'roughness', 'metalness', 'opacity', 'alphaTest'} and not 0 <= number <= 1:
                        raise ValueError('Material value must be between 0 and 1.')
                for texture in value.get('maps', {}).values():
                    if texture is None:
                        continue
                    if not isinstance(texture, dict) or set(texture) - {'uuid', 'source', 'url', 'repeat', 'offset', 'rotation', 'colorSpace', 'flipY', 'wrapS', 'wrapT'}:
                        raise ValueError('Invalid texture edit.')
                    if not re.fullmatch(r'[A-Za-z0-9_.:-]{1,128}', texture.get('uuid', '')):
                        raise ValueError('Invalid texture identity.')
                    if 'url' in texture and not re.fullmatch(r'data:image/(?:png|jpeg|webp|avif);base64,[A-Za-z0-9+/=\s]+', texture['url']):
                        raise ValueError('Upload a PNG, JPEG, WebP or AVIF image.')
                    for key in ('repeat', 'offset'):
                        if key in texture:
                            vector(texture[key], 2)
                    if 'rotation' in texture and (not isinstance(texture['rotation'], (int, float)) or not math.isfinite(texture['rotation'])):
                        raise ValueError('Invalid texture rotation.')
            result[kind][identity] = value
    return result


def vector(value, length):
    if not isinstance(value, list) or len(value) != length or any(not isinstance(n, (int, float)) or not math.isfinite(n) for n in value):
        raise ValueError('Use finite numeric coordinates.')


def matrix(position, rotation, scale):
    x, y, z = (n / 2 for n in rotation)
    c1, c2, c3 = math.cos(x), math.cos(y), math.cos(z)
    s1, s2, s3 = math.sin(x), math.sin(y), math.sin(z)
    x, y, z, w = s1*c2*c3+c1*s2*s3, c1*s2*c3-s1*c2*s3, c1*c2*s3+s1*s2*c3, c1*c2*c3-s1*s2*s3
    xx, yy, zz, xy, xz, yz, wx, wy, wz = 2*x*x, 2*y*y, 2*z*z, 2*x*y, 2*x*z, 2*y*z, 2*w*x, 2*w*y, 2*w*z
    a, b, c = scale
    return [(1-yy-zz)*a, (xy+wz)*a, (xz-wy)*a, 0, (xy-wz)*b, (1-xx-zz)*b, (yz+wx)*b, 0,
            (xz+wy)*c, (yz-wx)*c, (1-xx-yy)*c, 0, *position, 1]


def apply(state, edits):
    edits = clean(edits)
    source = state['scene']
    seen = set()
    def node(original):
        out = dict(original)
        if original.get('uuid') in edits['objects']:
            patch = edits['objects'][original['uuid']]
            seen.add(original['uuid'])
            if any(key in patch for key in ('position', 'rotation', 'scale')):
                if not all(key in patch for key in ('position', 'rotation', 'scale')):
                    raise ValueError('Object transforms require position, rotation and scale together.')
                out['matrix'] = matrix(patch['position'], patch['rotation'], patch['scale'])
                for key in ('position', 'rotation', 'quaternion', 'scale'):
                    out.pop(key, None)
            for key in ('name', 'visible'):
                if key in patch:
                    out[key] = patch[key]
            if 'name' in patch and 'road_object' in original.get('userData', {}):
                out['userData'] = {**original['userData'], 'road_object': {**original['userData']['road_object'], 'name': patch['name']}}
        if 'children' in original:
            out['children'] = [node(child) for child in original['children']]
        return out
    scene = {**source, 'object': node(source['object'])}
    if seen != set(edits['objects']):
        raise ValueError('An edited object no longer exists. Reopen the project.')
    textures = {t['uuid']: t for t in source.get('textures', [])}
    images = {t['uuid']: t for t in source.get('images', [])}
    materials = []
    found = set()
    for original in source.get('materials', []):
        identity = original['uuid']
        if identity not in edits['materials']:
            materials.append(original)
            continue
        found.add(identity)
        patch = edits['materials'][identity]
        material = {**original, **patch.get('values', {})}
        for key, texture in patch.get('maps', {}).items():
            if texture is None:
                material.pop(key, None)
                continue
            base = textures.get(texture.get('source'))
            if not base and not texture.get('url'):
                raise ValueError('The original texture is missing.')
            record = {**(base or {}), **{k: v for k, v in texture.items() if k not in {'source', 'url'}}}
            if 'url' in texture:
                record['image'] = texture['uuid'] + '-image'
                record['format'] = 1023  # A replacement PNG/WebP is ordinary RGBA, not a GPU block format.
                record['type'] = 1009
                record['generateMipmaps'] = True
                if 'userData' in record:
                    record['userData'] = {key: value for key, value in record['userData'].items() if key not in {'rtaKTX2', 'rtaOriginalFlipY'}}
                images[record['image']] = {'uuid': record['image'], 'url': texture['url']}
            textures[record['uuid']] = record
            material[key] = record['uuid']
        materials.append(material)
    if found != set(edits['materials']):
        raise ValueError('An edited material no longer exists. Reopen the project.')
    scene.update(materials=materials, textures=list(textures.values()), images=list(images.values()))
    return {**state, 'scene': scene}
