"""Editable copies of original glTF slots; source assets and untouched inputs stay intact."""
from pathlib import Path
import base64
import copy
import io
import json
import math
import re
import shutil
import struct
import uuid
from PIL import Image, ImageOps

MAX_MAP_BYTES = 256 * 1048576

def material_document(path):
    """Read only GLB metadata: inspecting a slot must not copy city geometry/images."""
    with Path(path).open('rb') as stream:
        header=stream.read(12)
        if len(header)!=12 or struct.unpack('<4sII',header)[:2]!=(b'glTF',2):raise ValueError('Invalid GLB source.')
        chunk=stream.read(8)
        if len(chunk)!=8:raise ValueError('Missing GLB metadata.')
        size,kind=struct.unpack('<II',chunk)
        if kind!=0x4e4f534a or size>64*1048576:raise ValueError('Invalid GLB metadata.')
        raw=stream.read(size)
        if len(raw)!=size:raise ValueError('Incomplete GLB metadata.')
        return json.loads(raw)

MAP_PATHS = {
    'base_color': ('pbrMetallicRoughness', 'baseColorTexture'),
    'metallic_roughness': ('pbrMetallicRoughness', 'metallicRoughnessTexture'),
    'normal': ('normalTexture',), 'ambient_occlusion': ('occlusionTexture',),
    'emissive': ('emissiveTexture',),
    'specular': ('extensions', 'KHR_materials_specular', 'specularColorTexture'),
}


def member(material, path):
    for key in path:
        material = material.get(key, {})
    return material


def clean_values(values):
    def number(value, lo=0, hi=1):
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or not lo <= value <= hi:
            raise ValueError('Material values are outside their allowed range.')
        return value
    result = {}
    for key in ('base_color', 'emissive'):
        if key in values:
            n = 4 if key == 'base_color' else 3
            if not isinstance(values[key], list) or len(values[key]) != n:
                raise ValueError('Invalid material colour.')
            result[key] = [number(v, 0, 64 if key == 'emissive' else 1) for v in values[key]]
    for key in ('roughness', 'metallic', 'alpha_cutoff', 'occlusion_strength'):
        if key in values: result[key] = number(values[key])
    if 'normal_scale' in values: result['normal_scale'] = number(values['normal_scale'], -10, 10)
    for key in ('tile_x','tile_y'):
        if key in values: result[key]=number(values[key],.001,10000)
    if 'alpha_mode' in values:
        if values['alpha_mode'] not in ('OPAQUE', 'MASK', 'BLEND'): raise ValueError('Choose an opacity mode.')
        result['alpha_mode'] = values['alpha_mode']
    if 'double_sided' in values:
        if not isinstance(values['double_sided'], bool): raise ValueError('Invalid double-sided value.')
        result['double_sided'] = values['double_sided']
    return result


def edited_material(material, values):
    result = copy.deepcopy(material)
    pbr = result.setdefault('pbrMetallicRoughness', {})
    for key, field in [('base_color', 'baseColorFactor'), ('roughness', 'roughnessFactor'), ('metallic', 'metallicFactor')]:
        if key in values: pbr[field] = values[key]
    for key, field in [('emissive', 'emissiveFactor'), ('alpha_mode', 'alphaMode'), ('alpha_cutoff', 'alphaCutoff'), ('double_sided', 'doubleSided')]:
        if key in values: result[field] = values[key]
    for key, field in [('normal_scale', 'normalTexture'), ('occlusion_strength', 'occlusionTexture')]:
        if key in values and field in result: result[field]['scale' if key == 'normal_scale' else 'strength'] = values[key]
    return result


def apply_overrides(doc, binary, folder):
    path = Path(folder) / 'original-material-edits.json'
    if not path.exists(): return doc, binary
    blob = bytearray(binary)
    for slot, edit in json.loads(path.read_text(encoding='utf-8')).items():
        index = int(slot)
        if index < 0 or index >= len(doc.get('materials', [])): continue
        material = edited_material(doc['materials'][index], clean_values(edit.get('values', {})))
        for channel, change in edit.get('maps', {}).items():
            if channel not in MAP_PATHS: raise ValueError('Unknown material map.')
            keys = MAP_PATHS[channel]; parent = material
            for key in keys[:-1]: parent = parent.setdefault(key, {})
            if change is None:
                parent.pop(keys[-1], None); continue
            # Only filenames created by this module are accepted, never arbitrary paths.
            if isinstance(change, str) and change.startswith('shared:'):
                sname = change[7:]
                if not re.fullmatch(r'[a-f0-9]{12}\.png', sname): raise ValueError('Invalid shared map reference.')
                shared_path = Path(folder).parent.parent / 'shared-material-maps' / sname
                local_path = Path(folder) / 'original-material-maps' / sname
                data = (shared_path if shared_path.exists() else local_path).read_bytes()
            else:
                if not re.fullmatch(r'[a-f0-9]{12}\.png', change): raise ValueError('Invalid map reference.')
                data = (Path(folder) / 'original-material-maps' / change).read_bytes()
            blob.extend(b'\0' * (-len(blob) % 4)); start = len(blob); blob.extend(data)
            vi = len(doc.setdefault('bufferViews', [])); doc['bufferViews'].append({'buffer': 0, 'byteOffset': start, 'byteLength': len(data)})
            ii = len(doc.setdefault('images', [])); doc['images'].append({'bufferView': vi, 'mimeType': 'image/png'})
            ti = len(doc.setdefault('textures', [])); old = parent.get(keys[-1], {})
            if not old: old=copy.deepcopy(material.get('pbrMetallicRoughness',{}).get('baseColorTexture',{}))
            texture = {}; old_index = old.get('index')
            if isinstance(old_index, int) and 0 <= old_index < len(doc['textures']): texture = copy.deepcopy(doc['textures'][old_index])
            texture['source'] = ii; texture.pop('extensions', None); doc['textures'].append(texture)
            parent[keys[-1]] = {**old, 'index': ti}
            if channel == 'specular':
                extensions = doc.setdefault('extensionsUsed', [])
                if 'KHR_materials_specular' not in extensions: extensions.append('KHR_materials_specular')
        # Apply strengths after a newly added map has been installed.
        doc['materials'][index] = edited_material(material, clean_values(edit.get('values', {})))
        values=edit.get('values',{});x=values.get('tile_x',1);y=values.get('tile_y',1)
        material=doc['materials'][index]
        material.setdefault('extras',{})['original_slot_tiling']={'x':x,'y':y}
        if x!=1 or y!=1:
            for keys in MAP_PATHS.values():
                info=member(material,keys)
                if 'index' not in info:continue
                transform=info.setdefault('extensions',{}).setdefault('KHR_texture_transform',{})
                scale=transform.get('scale',[1,1]);transform['scale']=[scale[0]*x,scale[1]*y]
                # Copy the sampler, leaving other materials' wrapping untouched.
                texture=copy.deepcopy(doc['textures'][info['index']]);info['index']=len(doc['textures']);doc['textures'].append(texture);samplers=doc.setdefault('samplers',[])
                sampler=copy.deepcopy(samplers[texture['sampler']]) if 'sampler' in texture else {}
                sampler.update(wrapS=10497,wrapT=10497);texture['sampler']=len(samplers);samplers.append(sampler)
            extensions=doc.setdefault('extensionsUsed',[])
            if 'KHR_texture_transform' not in extensions:extensions.append('KHR_texture_transform')
    return doc, bytes(blob)


def values_of(material):
    pbr = material.get('pbrMetallicRoughness', {})
    tiling=material.get('extras',{}).get('original_slot_tiling',{})
    return {'tile_x':tiling.get('x',1),'tile_y':tiling.get('y',1),'base_color': pbr.get('baseColorFactor', [1, 1, 1, 1]), 'roughness': pbr.get('roughnessFactor', 1),
            'metallic': pbr.get('metallicFactor', 1), 'emissive': material.get('emissiveFactor', [0, 0, 0]),
            'alpha_mode': material.get('alphaMode', 'OPAQUE'), 'alpha_cutoff': material.get('alphaCutoff', .5),
            'double_sided': material.get('doubleSided', False), 'normal_scale': material.get('normalTexture', {}).get('scale', 1),
            'occlusion_strength': material.get('occlusionTexture', {}).get('strength', 1)}


def register(app, work, objects, lock, meta_for):
    from fastapi import HTTPException, File, Form, UploadFile
    from fastapi.responses import Response
    from app import object_materials as OM, native_glb as NG
    library = Path(work) / 'object-materials'

    def read(oid, slot, include_binary=True):
        OM.safe(oid); folder = Path(objects) / oid; meta = meta_for(oid)
        if not meta: raise ValueError('Object not found.')
        ref = OM.source_ref(folder);source=(folder/ref['source']).resolve()
        doc,binary=NG.read(source) if include_binary else (material_document(source),b'')
        used = {p.get('material', -1) for i in ref['nodes'] if 'mesh' in doc['nodes'][i] for p in doc['meshes'][doc['nodes'][i]['mesh']]['primitives']}
        if slot not in used or not 0 <= slot < len(doc.get('materials', [])): raise ValueError('This slot has no original material.')
        return folder, meta, doc, binary

    def result(oid, slot):
        folder,meta,doc,_=read(oid,slot,False)
        path=folder/'original-material-edits.json';edits=json.loads(path.read_text(encoding='utf-8')) if path.exists() else {}
        edit=edits.get(str(slot),{});values=clean_values(edit.get('values',{}));material=edited_material(doc['materials'][slot],values)
        material.setdefault('extras',{})['original_slot_tiling']={'x':values.get('tile_x',1),'y':values.get('tile_y',1)}
        for channel,change in edit.get('maps',{}).items():
            parent=material;keys=MAP_PATHS[channel]
            for key in keys[:-1]:parent=parent.setdefault(key,{})
            if change is None:parent.pop(keys[-1],None)
            else:parent[keys[-1]]={'index':-1}  # Presence only; image endpoint reads bytes on demand.
        material=edited_material(material,values)
        return {'fast_values_supported':True,'name': material.get('name', 'Original material'), 'revision': meta.get('content_revision'), 'values': values_of(material),
                'maps': {c: {'present': bool(member(material, p)), 'url': f'/api/objects/{oid}/materials/{slot}/original/maps/{c}?v={meta.get("content_revision", "")}'} for c, p in MAP_PATHS.items()}}

    def prune_maps(folder, edits):
        used = {v for edit in edits.values() for v in edit.get('maps', {}).values() if isinstance(v, str)}
        for item in (folder / 'original-material-maps').glob('*.png'):
            if item.name not in used: item.unlink(missing_ok=True)

    @app.get('/api/objects/{oid}/materials/{slot}/original')
    def get_original(oid: str, slot: int):
        try:
            with lock: return result(oid, slot)
        except (ValueError, KeyError, OSError) as e: raise HTTPException(400, str(e))

    @app.get('/api/objects/{oid}/materials/{slot}/original/maps/{channel}')
    def map_image(oid: str, slot: int, channel: str):
        try:
            with lock:
                if channel not in MAP_PATHS: raise ValueError('Unknown material map.')
                folder, _, doc, binary = read(oid, slot); doc, binary = apply_overrides(doc, binary, folder)
                info = member(doc['materials'][slot], MAP_PATHS[channel]); texture = doc['textures'][info['index']]
                image = doc['images'][texture['source']]
                if 'bufferView' in image:
                    view = doc['bufferViews'][image['bufferView']]; start = view.get('byteOffset', 0); data = binary[start:start + view['byteLength']]
                elif image.get('uri', '').startswith('data:'): data = base64.b64decode(image['uri'].split(',', 1)[1], validate=True)
                else: raise ValueError('Original map is external or unavailable. Embed its images in the model to preview it.')
            return Response(data, media_type=image.get('mimeType', 'image/png'), headers={'Cache-Control': 'no-store'})
        except (ValueError, KeyError, IndexError, OSError) as e: raise HTTPException(400, str(e))

    def matching_folders(oid, slot, doc):
        source = (Path(objects) / oid / OM.source_ref(Path(objects) / oid)['source']).resolve()
        targets = []
        for f in Path(objects).iterdir():
            if not (f / 'native-ref.json').exists() or not (f / 'meta.json').exists(): continue
            r = OM.source_ref(f)
            if (f / r['source']).resolve() != source: continue
            meshes = [doc['nodes'][ni].get('mesh') for ni in r['nodes'] if ni < len(doc['nodes'])]
            if any(p.get('material', -1) == slot for m in meshes if m is not None for p in doc['meshes'][m]['primitives']):
                targets.append(f)
        return targets

    @app.post('/api/objects/{oid}/materials/{slot}/original')
    def save_original(oid: str, slot: int, payload: str = Form(...), files: list[UploadFile] = File(default=[]), upload_ids: str = Form('')):
        created = []
        try:
            request = json.loads(payload); values = clean_values(request.get('values', {})); changes = request.get('maps', {})
            apply_all = bool(request.get('apply_all'))
            if not isinstance(changes, dict) or any(c not in MAP_PATHS for c in changes) or len(files) > 6: raise ValueError('Invalid map changes.')
            identities=json.loads(upload_ids) if upload_ids else []
            if not isinstance(identities,list) or len(identities)>6 or (identities and files): raise ValueError('Choose one set of up to six maps.')
            uploads = []
            # Chunked uploads stay in the workspace, avoiding large multipart requests and OS temp files.
            from app import model_uploads as MU
            for identity in identities:
                info=MU.info(work,identity)
                if info['offset']!=info['size']: raise ValueError('Map upload is incomplete. Choose the map again.')
                if info['size']>MAX_MAP_BYTES: raise ValueError('Each source map can be up to 256 MB. Maps are resized to 4096 pixels for the scene.')
                with Image.open(MU.folder_for(work,identity)/'data') as image:
                    if image.width*image.height>64*1048576: raise ValueError('Map exceeds 64 megapixels.')
                    image.thumbnail((4096,4096));uploads.append(image.convert('RGBA'))
            for f in files:
                f.file.seek(0, 2); size=f.file.tell(); f.file.seek(0)
                if size > MAX_MAP_BYTES: raise ValueError('Each source map can be up to 256 MB. Maps are resized to 4096 pixels for the scene.')
                with Image.open(f.file) as image:
                    if image.width * image.height > 64 * 1048576: raise ValueError('Map exceeds 64 megapixels.')
                    image.thumbnail((4096, 4096)); uploads.append(image.convert('RGBA'))
            with lock:
                folder, meta, doc, _ = read(oid, slot,False)
                if request.get('revision') != meta.get('content_revision'): raise HTTPException(409, 'Object changed. Reopen Materials before saving.')
                path = folder / 'original-material-edits.json'; old = path.read_bytes() if path.exists() else None
                edits = json.loads(old) if old else {}; previous = edits.get(str(slot), {}); maps = dict(previous.get('maps', {}))
                mapfolder = folder / 'original-material-maps'; mapfolder.mkdir(exist_ok=True)
                for channel, change in changes.items():
                    if change == 'keep': continue
                    if change is None: maps[channel] = None; continue
                    if not isinstance(change, dict) or isinstance(change.get('file'), bool) or not isinstance(change.get('file'), int) or not 0 <= change['file'] < len(uploads): raise ValueError('Choose a replacement map.')
                    image = uploads[change['file']]
                    if channel == 'normal' and change.get('convention') == 'directx':
                        r, g, b, a = image.split(); image = Image.merge('RGBA', (r, ImageOps.invert(g), b, a))
                    name = uuid.uuid4().hex[:12] + '.png'; image.save(mapfolder / name); created.append(mapfolder / name); maps[channel] = name
                slot_edit = {'values': {**previous.get('values', {}), **values}, 'maps': maps}
                edits[str(slot)] = slot_edit; OM.save_json(path, edits)
                overrides = folder / 'material-overrides.json'
                if not overrides.exists(): OM.save_json(overrides, {})
                fast=request.get('values_only') is True and not changes and not files and not identities
                try:
                    if fast:OM.save_json(folder/'original-material-pending.json',{'pending':True})
                    else:OM.rebuild(folder, library)
                except Exception:
                    if old is None: path.unlink(missing_ok=True)
                    else: path.write_bytes(old)
                    raise
                meta['content_revision'] = uuid.uuid4().hex[:12]; OM.save_json(folder / 'meta.json', meta)
                # Prune replaced map files only after the derived model was saved successfully.
                prune_maps(folder, edits)

                applied_ids = [folder.name]
                if apply_all:
                    shared_dir = Path(work) / 'shared-material-maps'; shared_dir.mkdir(exist_ok=True)
                    shared_maps = {}
                    for ch, mname in maps.items():
                        if mname is None: shared_maps[ch] = None
                        elif isinstance(mname, str):
                            raw_name = mname[7:] if mname.startswith('shared:') else mname
                            if not (shared_dir / raw_name).exists() and (mapfolder / raw_name).exists():
                                shutil.copy2(mapfolder / raw_name, shared_dir / raw_name)
                            shared_maps[ch] = 'shared:' + raw_name
                    shared_edit = {'values': slot_edit['values'], 'maps': shared_maps}
                    if shared_maps != maps:
                        edits[str(slot)] = copy.deepcopy(shared_edit); OM.save_json(path, edits)
                        prune_maps(folder, edits)
                    targets = [tf for tf in matching_folders(oid, slot, doc) if tf != folder]
                    for tf in targets:
                        t_edits_path = tf / 'original-material-edits.json'
                        t_edits = json.loads(t_edits_path.read_text(encoding='utf-8')) if t_edits_path.exists() else {}
                        t_edits[str(slot)] = copy.deepcopy(shared_edit); OM.save_json(t_edits_path, t_edits)
                        t_over = tf / 'material-overrides.json'
                        if not t_over.exists(): OM.save_json(t_over, {})
                        OM.save_json(tf / 'original-material-pending.json', {'pending': True})
                        t_meta = meta_for(tf.name)
                        if t_meta:
                            t_meta['content_revision'] = uuid.uuid4().hex[:12]; OM.save_json(tf / 'meta.json', t_meta)
                        prune_maps(tf, t_edits)
                        applied_ids.append(tf.name)
                return {**result(oid, slot),'values_only':fast,'object_ids':applied_ids,'applied_count':len(applied_ids)}
        except HTTPException: raise
        except (ValueError, TypeError, KeyError, IndexError, OSError, Image.DecompressionBombError) as e:
            for path in created: path.unlink(missing_ok=True)
            raise HTTPException(400, str(e))

    @app.post('/api/objects/{oid}/materials/{slot}/original/reset')
    def reset_original(oid: str, slot: int, payload: dict):
        try:
            with lock:
                folder, meta, doc, _ = read(oid, slot,False)
                if payload.get('revision') != meta.get('content_revision'): raise HTTPException(409, 'Object changed. Reopen Materials before resetting.')
                apply_all = bool(payload.get('apply_all'))
                path = folder / 'original-material-edits.json'; old = path.read_bytes() if path.exists() else None
                edits = json.loads(old) if old else {}; edits.pop(str(slot), None); OM.save_json(path, edits)
                overrides = folder / 'material-overrides.json'
                old_overrides = overrides.read_bytes() if overrides.exists() else None
                replacements = json.loads(old_overrides) if old_overrides else {}; replacements.pop(str(slot), None); OM.save_json(overrides, replacements)
                try: OM.rebuild(folder, library)
                except Exception:
                    if old is None: path.unlink(missing_ok=True)
                    else: path.write_bytes(old)
                    if old_overrides is None: overrides.unlink(missing_ok=True)
                    else: overrides.write_bytes(old_overrides)
                    raise
                meta['content_revision'] = uuid.uuid4().hex[:12]; OM.save_json(folder / 'meta.json', meta)
                prune_maps(folder, edits)

                applied_ids = [folder.name]
                if apply_all:
                    targets = [tf for tf in matching_folders(oid, slot, doc) if tf != folder]
                    for tf in targets:
                        tp = tf / 'original-material-edits.json'
                        te = json.loads(tp.read_text(encoding='utf-8')) if tp.exists() else {}
                        te.pop(str(slot), None); OM.save_json(tp, te)
                        to = tf / 'material-overrides.json'
                        tr = json.loads(to.read_text(encoding='utf-8')) if to.exists() else {}
                        tr.pop(str(slot), None); OM.save_json(to, tr)
                        OM.save_json(tf / 'original-material-pending.json', {'pending': True})
                        tm = meta_for(tf.name)
                        if tm:
                            tm['content_revision'] = uuid.uuid4().hex[:12]; OM.save_json(tf / 'meta.json', tm)
                        prune_maps(tf, te)
                        applied_ids.append(tf.name)
                return {**result(oid, slot), 'object_ids': applied_ids, 'applied_count': len(applied_ids)}
        except HTTPException: raise
        except (ValueError, KeyError, OSError) as e: raise HTTPException(400, str(e))
