"""Baked ERT: light baked in 3ds Max (an .ert file per floor) for an imported building.

The files are kept in a folder of their own, <workspace>/baked-ert/<object id>/, one per floor:
    index.json                     {"floors": {"<number>": record}}
    floor-<number>-<hash>.ert      the uploaded file as it came
Deleting the scene (or the building) deletes that folder; Smart cleanup removes any folder whose
building no longer exists.

On upload the file is read whole and checked: every part's checksum, then each of its objects is
looked up by name in the building and compared with it (its size and surface), after finding how
the 3ds Max coordinates sit in the building's (an offset, a unit scale, a quarter turn). The result
(the report and that placement) is saved with the file; the viewer uses both.
"""
import hashlib
import json
import math
import re
import shutil
import time
from pathlib import Path

import numpy as np

from app import ert_format as ERT

FOLDER = 'baked-ert'
MAX_UPLOAD = ERT.MAX_FILE
KEEP_NAMES = 30            # names listed per problem in a report


def folder_for(work, oid):
    if not re.fullmatch(r'[0-9a-f]{12}', str(oid)):
        raise ValueError('Unknown building.')
    return Path(work) / FOLDER / oid


def read_index(work, oid):
    path = folder_for(work, oid) / 'index.json'
    try:
        doc = json.loads(path.read_text())
    except (OSError, ValueError):
        doc = {}
    floors = doc.get('floors') if isinstance(doc.get('floors'), dict) else {}
    return {'floors': floors}


def write_index(work, oid, doc):
    folder = folder_for(work, oid)
    folder.mkdir(parents=True, exist_ok=True)
    temporary = folder / 'index.json.tmp'
    temporary.write_text(json.dumps(doc))
    temporary.replace(folder / 'index.json')


def delete_building(work, oid):
    """All baked files of one building (when its scene or the building is deleted)."""
    try:
        folder = folder_for(work, oid)
    except ValueError:
        return False
    if folder.is_dir():
        shutil.rmtree(folder)
        return True
    return False


def orphans(work, objects):
    """Baked folders whose building no longer exists (Smart cleanup)."""
    root = Path(work) / FOLDER
    out = []
    for entry in (root.iterdir() if root.is_dir() else []):
        if entry.is_dir() and re.fullmatch(r'[0-9a-f]{12}', entry.name) and not (Path(objects) / entry.name / 'meta.json').exists():
            out.append(entry)
    return out


# ---------------------------------------------------------------- placing the 3ds Max objects

def turns():
    """The eight ways the file's axes can sit in the building's: a quarter turn about up (y), with
    or without a mirror (some exporters flip one horizontal axis)."""
    out = []
    for mirror in (1, -1):
        for k in range(4):
            c, s = [1, 0, -1, 0][k], [0, 1, 0, -1][k]
            out.append(np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]], float) @ np.diag([mirror, 1, 1]))
    return out


def box_of(lo, hi, rotation):
    corners = np.array([[x, y, z] for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])]) @ rotation.T
    return corners.min(0), corners.max(0)


def triangle_area(positions, indices):
    t = positions[indices.reshape(-1, 3)]
    return float(0.5 * np.linalg.norm(np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]), axis=1).sum())


def tolerance(size):
    return max(.03, .02 * float(np.linalg.norm(size)))


def placement(pairs):
    """pairs: [(file lo, file hi, building lo, building hi)] of objects with one candidate each.
    -> (rotation, scale, offset, how many agree): building = scale * rotation @ file + offset."""
    best = None
    for rotation in turns():
        boxes = [(box_of(lo, hi, rotation), (blo, bhi)) for lo, hi, blo, bhi in pairs]
        sizes_file = np.array([b[0][1] - b[0][0] for b in boxes]); sizes_building = np.array([b[1][1] - b[1][0] for b in boxes])
        # each object's own ratio (its sides over 5 cm), the median of all: a changed object can't pull it
        ratios = [float(np.median(sb[sf > .05 * sf.max()] / sf[sf > .05 * sf.max()])) for sf, sb in zip(sizes_file, sizes_building) if sf.max() > 1e-9]
        scale = float(np.median(ratios)) if ratios else 1.0
        if not math.isfinite(scale) or scale <= 0:
            continue
        # common unit factors land exactly (an inch, a centimetre exported as metres...)
        for unit in (1, .001, .01, .0254, .3048, 10, 100, 1000, 39.37007874, 3.280839895):
            if abs(scale / unit - 1) < .02:
                scale = unit
                break
        centres_file = np.array([(b[0][0] + b[0][1]) / 2 for b in boxes]) * scale
        centres_building = np.array([(b[1][0] + b[1][1]) / 2 for b in boxes])
        offset = np.median(centres_building - centres_file, axis=0)
        agree = 0
        for (fb, bb), cf, cb in zip(boxes, centres_file, centres_building):
            size = bb[1] - bb[0]
            if np.abs(cf + offset - cb).max() <= tolerance(size) and np.abs((fb[1] - fb[0]) * scale - size).max() <= tolerance(size):
                agree += 1
        # inliers decide the offset exactly
        inliers = [cb - cf for (fb, bb), cf, cb in zip(boxes, centres_file, centres_building) if np.abs(cf + offset - cb).max() <= tolerance(bb[1] - bb[0])]
        if inliers:
            offset = np.mean(inliers, axis=0)
        score = (agree, -abs(math.log(scale)), -float(np.abs(rotation - np.eye(3)).sum()))
        if best is None or score > best[0]:
            best = (score, rotation, scale, offset, agree)
    if best is None:
        return np.eye(3), 1.0, np.zeros(3), 0
    return best[1], best[2], best[3], best[4]


def matrix(rotation, scale, offset):
    m = np.eye(4)
    m[:3, :3] = scale * rotation
    m[:3, 3] = offset
    return m


def inside(point, polygon):
    """A point (x, z) inside a polygon [[x, z], ...]."""
    x, z, hit = point[0], point[1], False
    for i in range(len(polygon)):
        (x1, z1), (x2, z2) = polygon[i][:2], polygon[i - 1][:2]
        if (z1 > z) != (z2 > z) and x < (x2 - x1) * (z - z1) / ((z2 - z1) or 1e-12) + x1:
            hit = not hit
    return hit


def match_units(manifest, rotation, scale, offset, units, number):
    """The file's units (3ds Max's groups inside the floor group) and Road Agent's units of the floor:
    by where they stand (the centre of the file's unit inside the unit's outline), else by name."""
    mine = [u for u in units or [] if u.get('floor') == number and isinstance(u.get('polygon'), list)]
    out = []
    for u in manifest.get('units') or []:
        found, how = None, None
        if u.get('bounds'):
            lo, hi = box_of(np.asarray(u['bounds'][0], float), np.asarray(u['bounds'][1], float), rotation)
            centre = (lo + hi) / 2 * scale + offset
            found = next((m for m in mine if inside((centre[0], centre[2]), m['polygon'])), None)
            how = 'place' if found else None
        if found is None:
            key = re.sub(r'\W+', '', str(u.get('name', '')).lower())
            found = next((m for m in mine if key and re.sub(r'\W+', '', str(m.get('name', '')).lower()) == key), None)
            how = 'name' if found else None
        count = sum(1 for o in manifest['objects'] if o.get('unit') == u['id'])
        out.append({'id': u['id'], 'name': u.get('name'), 'objects': count, 'unit': found.get('name') if found else None,
                    'unit_id': found.get('id') if found else None, 'how': how})
    return out


def check(manifest, reader, meshes, floor, floors, node_of=None, units=None):
    """Compares the file's objects with the building.
    meshes: the building's meshes in its own coordinates [{'name', 'index', 'primitives':[{positions, indices}]}]
    floor: the floor definition the file is for; floors: all of them; node_of: mesh index -> source node.
    -> report (raises ERTError when nothing of the file is in the building)."""
    by_key = {}
    for mesh in meshes:
        if not mesh['primitives']:
            continue
        points = np.concatenate([p['positions'] for p in mesh['primitives']])
        area = sum(triangle_area(p['positions'], p['indices']) for p in mesh['primitives'])
        record = {'lo': points.min(0), 'hi': points.max(0), 'area': area, 'node': (node_of or {}).get(mesh['index'], mesh['index'])}
        by_key.setdefault(ERT.name_key(mesh['name']), []).append(record)
    objects = manifest['objects']
    pairs = []
    for o in objects:
        found = by_key.get(ERT.name_key(o['name'])) or []
        if len(found) == 1:
            lo, hi = np.asarray(o['bounds'][0], float), np.asarray(o['bounds'][1], float)
            pairs.append((lo, hi, found[0]['lo'], found[0]['hi']))
    if not pairs:
        missing = [o['name'] for o in objects][:KEEP_NAMES]
        raise ERT.ERTError('None of the %d objects in this file are in this building (for example %s). Object names must be the same in 3ds Max and in the imported model.' % (len(objects), ', '.join(missing[:3])))
    rotation, scale, offset, _ = placement(pairs)
    taken = {n: f['number'] for f in floors for n in f.get('nodes') or []}
    band = (float(floor.get('elevation_m', 0)) - .05, float(floor.get('elevation_m', 0)) + float(floor.get('height_m', 3)) + .05)
    matched, changed, missing, elsewhere = [], [], [], []
    for o in objects:
        found = by_key.get(ERT.name_key(o['name'])) or []
        if not found:
            missing.append(o['name'])
            continue
        lo, hi = box_of(np.asarray(o['bounds'][0], float), np.asarray(o['bounds'][1], float), rotation)
        lo, hi = lo * scale + offset, hi * scale + offset
        centre = (lo + hi) / 2
        best = min(found, key=lambda r: float(np.abs((r['lo'] + r['hi']) / 2 - centre).max()))
        size = best['hi'] - best['lo']
        same_box = np.abs((best['lo'] + best['hi']) / 2 - centre).max() <= tolerance(size) and np.abs((hi - lo) - size).max() <= tolerance(size)
        file_area = float(o.get('area_m2') or 0) * scale * scale
        same_area = best['area'] <= 1e-9 or abs(file_area - best['area']) <= max(.05, .05 * best['area'])
        on_floor = taken.get(best['node']) == floor.get('number') if floor.get('nodes') else None
        if on_floor is None:
            on_floor = band[0] <= (best['lo'][1] + best['hi'][1]) / 2 <= band[1]
        elif best['node'] not in taken:
            on_floor = True                      # the building's shell, cut at every floor
        if not on_floor:
            elsewhere.append(o['name'])
        if same_box and same_area:
            matched.append(o['name'])
        else:
            changed.append(o['name'])
    names = [o['name'] for o in objects]
    duplicates = sorted({n for n in names if names.count(n) > 1})
    layered = {}
    if manifest.get('units') or manifest.get('lamps') or manifest.get('warnings'):
        layered = {'units': match_units(manifest, rotation, scale, offset, units, floor.get('number')),
                   'lamps': [{'id': l['id'], 'name': l.get('name'), 'unit': l.get('unit'), 'objects': l.get('objects', [])[:KEEP_NAMES],
                              'layers': sum(1 for o in objects if l['id'] in (o.get('layers') or {})),
                              'found': any(by_key.get(ERT.name_key(n)) for n in l.get('objects', []))} for l in manifest.get('lamps') or []],
                   'movables': sum(1 for o in objects if o.get('movable')),
                   'cards': sum(1 for o in objects if o.get('shadow')),
                   'warnings': [str(w)[:400] for w in (manifest.get('warnings') or [])[:KEEP_NAMES]]}
    return {**layered, 'objects': len(objects), 'matched': len(matched), 'changed': changed[:KEEP_NAMES], 'changed_count': len(changed),
            'missing': missing[:KEEP_NAMES], 'missing_count': len(missing), 'other_floor': elsewhere[:KEEP_NAMES], 'other_floor_count': len(elsewhere),
            'duplicates': duplicates[:KEEP_NAMES], 'placement': matrix(rotation, scale, offset).T.reshape(-1).round(6).tolist(),
            'scale': round(scale, 6)}


def summary(record):
    keep = ('number', 'name', 'file', 'hash', 'bytes', 'uploaded_at', 'source_name', 'floor_in_file', 'maps', 'report', 'generator', 'triangles', 'exposure', 'version')
    return {k: record[k] for k in keep if k in record}


def store(work, oid, number, data, source_name, building_meshes, floor, floors, node_of=None, units=None):
    """Checks an uploaded .ert file against the building and keeps it for this floor."""
    reader = ERT.Reader(data)
    reader.verify()
    manifest = reader.manifest
    report = check(manifest, reader, building_meshes, floor, floors, node_of, units)
    digest = hashlib.sha256(data).hexdigest()
    folder = folder_for(work, oid)
    folder.mkdir(parents=True, exist_ok=True)
    name = 'floor-%d-%s.ert' % (number, digest[:16])
    temporary = folder / (name + '.part')
    temporary.write_bytes(data)
    temporary.replace(folder / name)
    doc = read_index(work, oid)
    old = doc['floors'].get(str(number))
    record = {'number': number, 'name': str(floor.get('name') or 'Floor %d' % number), 'file': name, 'hash': digest, 'bytes': len(data),
              'uploaded_at': time.time(), 'source_name': str(source_name or '')[:200], 'floor_in_file': manifest.get('floor'),
              'maps': list(manifest.get('maps') or []), 'generator': manifest.get('generator') if isinstance(manifest.get('generator'), dict) else {},
              'triangles': sum(o['triangles'] for o in manifest['objects']), 'report': report, 'version': int(manifest.get('version') or 1)}
    if old and isinstance(old.get('exposure'), (int, float)):
        record['exposure'] = old['exposure']          # a new bake of the floor keeps the brightness set
    doc['floors'][str(number)] = record
    write_index(work, oid, doc)
    if old and old.get('file') != name:
        (folder / old['file']).unlink(missing_ok=True)
    return summary(record)


def set_exposure(work, oid, number, stops):
    """The floor's baked light brighter or darker, in stops (-3 to +3): how it shows in Road Agent."""
    stops = float(stops)
    if not math.isfinite(stops) or not -3 <= stops <= 3:
        raise ValueError('Brightness must be between -3 and +3 stops.')
    doc = read_index(work, oid)
    record = doc['floors'].get(str(number))
    if not record:
        return None
    record['exposure'] = round(stops, 2)
    write_index(work, oid, doc)
    return summary(record)


def remove(work, oid, number):
    doc = read_index(work, oid)
    record = doc['floors'].pop(str(number), None)
    if record:
        (folder_for(work, oid) / record['file']).unlink(missing_ok=True)
        write_index(work, oid, doc)
    if not doc['floors']:
        delete_building(work, oid)
    return bool(record)


def file_of(work, oid, number):
    record = read_index(work, oid)['floors'].get(str(number))
    if not record:
        return None, None
    path = folder_for(work, oid) / record['file']
    return (path, record) if path.exists() else (None, None)


# ---------------------------------------------------------------- the API

def register(app, work, objects, lock, meta_for):
    from fastapi import HTTPException, Request
    from fastapi.responses import FileResponse

    def building(oid):
        if not re.fullmatch(r'[0-9a-f]{12}', str(oid)):
            raise HTTPException(404, 'Unknown building.')
        meta = meta_for(oid)
        if not meta or meta.get('scene_role') != 'building':
            raise HTTPException(404, 'Unknown building.')
        return meta

    def floors_of(meta):
        return [f for f in ((meta.get('properties') or {}).get('floors') or []) if f.get('kind') != 'roof']

    def geometry(oid):
        from app import native_glb as NG
        from app.object_materials import derived_source
        folder = Path(objects) / oid
        ref = json.loads((folder / 'native-ref.json').read_text())
        d, b = NG.extract(derived_source(folder, (folder / ref['source']).resolve()), ref['nodes'], np.asarray(ref['transform']))
        return NG.geometry(d, b), {i: n for i, n in enumerate(ref['nodes'])}

    @app.get('/api/objects/{oid}/baked-ert')
    def list_baked(oid: str):
        meta = building(oid)
        doc = read_index(work, oid)
        return {'floors': [{'number': f['number'], 'name': f.get('name'), 'baked': summary(doc['floors'][str(f['number'])]) if str(f['number']) in doc['floors'] else None} for f in floors_of(meta)]}

    @app.post('/api/objects/{oid}/baked-ert/{number}')
    async def upload_baked(oid: str, number: int, request: Request):
        meta = building(oid)
        floor = next((f for f in floors_of(meta) if f['number'] == number), None)
        if floor is None:
            raise HTTPException(404, 'This building has no floor %d.' % number)
        if not (Path(objects) / oid / 'native-ref.json').exists():
            raise HTTPException(400, 'Baked light needs a building imported from GLB, FBX or Datasmith.')
        length = int(request.headers.get('content-length') or 0)
        if length > MAX_UPLOAD:
            raise HTTPException(413, 'The file is larger than 2 GB.')
        data = bytearray()
        async for part in request.stream():
            data.extend(part)
            if len(data) > MAX_UPLOAD:
                raise HTTPException(413, 'The file is larger than 2 GB.')
        source_name = request.headers.get('x-file-name') or ''
        try:
            from urllib.parse import unquote
            source_name = unquote(source_name)
        except Exception:
            pass
        from starlette.concurrency import run_in_threadpool

        def work_on():
            with lock:
                meshes, node_of = geometry(oid)
                return store(work, oid, number, bytes(data), source_name, meshes, floor, floors_of(meta), node_of, (meta.get('properties') or {}).get('units'))
        try:
            return await run_in_threadpool(work_on)
        except ERT.ERTError as error:
            raise HTTPException(400, str(error))
        except (OSError, ValueError) as error:
            raise HTTPException(400, 'The baked file could not be read: %s' % error)

    @app.get('/api/objects/{oid}/baked-ert/{number}/file')
    def baked_file(oid: str, number: int, hash: str = ''):
        building(oid)
        path, record = file_of(work, oid, number)
        if not path:
            raise HTTPException(404, 'No baked light for this floor.')
        if hash and hash != record['hash']:
            raise HTTPException(409, 'The baked light of this floor changed. Open the floor again.')
        return FileResponse(path, media_type='application/x-road-ert', headers={'Cache-Control': 'private, max-age=31536000, immutable' if hash else 'no-cache', 'ETag': '"' + record['hash'] + '"'})

    @app.get('/api/objects/{oid}/baked-ert/{number}/placement')
    def baked_placement(oid: str, number: int):
        building(oid)
        path, record = file_of(work, oid, number)
        if not path:
            raise HTTPException(404, 'No baked light for this floor.')
        return summary(record)

    @app.post('/api/objects/{oid}/baked-ert/{number}/brightness')
    def baked_brightness(oid: str, number: int, payload: dict):
        building(oid)
        try:
            with lock:
                record = set_exposure(work, oid, number, payload.get('exposure', 0))
        except (TypeError, ValueError) as error:
            raise HTTPException(400, str(error))
        if not record:
            raise HTTPException(404, 'No baked light for this floor.')
        return record

    @app.post('/api/objects/{oid}/baked-ert/{number}/delete')
    def delete_baked(oid: str, number: int):
        building(oid)
        with lock:
            return {'removed': remove(work, oid, number)}
