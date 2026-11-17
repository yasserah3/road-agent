"""Per-object PBR materials. Originals remain immutable; replacements are derived GLBs."""
from pathlib import Path
import copy
import io
import json
import os
import shutil
import uuid
import numpy as np
from PIL import Image, ImageOps
from app import native_glb as NG, material_maps as MM

CHANNELS = tuple(MM.CHANNELS)

def save_json(path, value):
    temp = path.with_suffix('.tmp')
    temp.write_text(json.dumps(value), encoding='utf-8'); temp.replace(path)

def safe(value):
    import re
    if not re.fullmatch(r'[a-f0-9]{12}', value): raise ValueError('Invalid material or object ID.')
    return value

def source_ref(folder):
    """Also give legacy imports a native representation, once, without changing geometry."""
    refpath = folder / 'native-ref.json'
    if not refpath.exists():
        from app import objects as OB, imported_building as IB
        path = folder / 'material-original.glb'
        IB.write_preview(path, OB.load_saved(folder))
        doc, _ = NG.read(path)
        save_json(refpath, {'source': path.name, 'nodes': [r['node'] for r in NG.records(doc)], 'transform': np.eye(4).tolist()})
    return json.loads(refpath.read_text())

def derived_source(folder, source):
    if (folder/'original-material-pending.json').exists():rebuild(folder,folder.parent.parent/'object-materials')
    path = folder / 'material-derived.glb'
    return path if path.exists() and (folder / 'material-overrides.json').exists() else source

def material_images(folder, files, assignments, kind):
    if kind not in ('standard', 'udim'): raise ValueError('Choose Standard or UDIM.')
    if not assignments or len(files) != len(assignments): raise ValueError('Assign every selected map.')
    occupied = {}; tiles = set()
    for data, assignment in zip(files, assignments):
        channel = assignment.get('channel'); tile = int(assignment.get('tile') or 1001)
        if channel not in CHANNELS: raise ValueError('Assign a channel to every image.')
        if not 1001 <= tile <= 1999: raise ValueError('UDIM numbers must be 1001–1999.')
        key = (channel, tile if kind == 'udim' else 1001)
        if key in occupied: raise ValueError('Duplicate channel / tile assignment.')
        try:
            with Image.open(data if isinstance(data,Path) else io.BytesIO(data)) as im:
                if im.width * im.height > 64 * 1024 * 1024: raise ValueError('Map exceeds 64 megapixels.')
                im.thumbnail((2048,2048),Image.Resampling.LANCZOS)
                image = im.convert('RGBA' if channel == 'base_color' else 'RGB')
        except (OSError, Image.DecompressionBombError) as e:
            raise ValueError('Cannot decode this map. Convert unsupported EXR or compressed maps to PNG/TIFF.') from e
        if channel == 'normal':
            convention = assignment.get('normal_convention')
            if convention not in ('opengl', 'directx'): raise ValueError('Choose OpenGL or DirectX for every normal map.')
            if convention == 'directx':
                r, g, b = image.split(); image = Image.merge('RGB', (r, ImageOps.invert(g), b))
        occupied[key] = image; tiles.add(key[1])
    if any(c == 'roughness' for c, _ in occupied) and any(c == 'glossiness' for c, _ in occupied):
        raise ValueError('Choose roughness or glossiness, not both. Remove the unused maps.')
    cols = max((t - 1001) % 10 for t in tiles) + 1 if kind == 'udim' else 1
    rows = max((t - 1001) // 10 for t in tiles) + 1 if kind == 'udim' else 1
    # Bound the atlas itself, including sparse UDIM sets, to 4096 on either axis.
    size = min(2048 if kind == 'standard' else 1024, max(16, 4096 // max(cols, rows)),max(max(im.size) for im in occupied.values()))
    width, height = cols * size, rows * size
    defaults = {'base_color': (255,255,255,255), 'specular': (255,255,255), 'roughness': (190,)*3,
                'glossiness': (65,)*3, 'ambient_occlusion': (255,)*3, 'opacity': (255,)*3, 'normal': (128,128,255),
                'metallic': (0,)*3, 'height': (128,)*3}
    maps = {}; warnings = []
    for channel in {c for c, _ in occupied} | {'base_color', 'roughness'}:
        if channel == 'roughness' and any(c == 'glossiness' for c, _ in occupied): continue
        image = Image.new('RGBA' if channel == 'base_color' else 'RGB', (width,height), defaults[channel])
        for tile in tiles:
            original = occupied.get((channel,tile))
            if original is None:
                if channel not in ('base_color','roughness') or any(c == channel for c, _ in occupied):
                    warnings.append(f'{channel}: tile {tile} uses its neutral default.')
                continue
            x = ((tile-1001)%10)*size if kind == 'udim' else 0
            y = (rows-1-(tile-1001)//10)*size if kind == 'udim' else 0
            image.paste(original.resize((size,size), Image.Resampling.LANCZOS), (x,y))
        maps[channel] = image
    if 'opacity' in maps:
        alpha = np.asarray(maps['base_color'].getchannel('A'),dtype=np.uint16) * np.asarray(maps['opacity'].convert('L'),dtype=np.uint16) // 255
        maps['base_color'].putalpha(Image.fromarray(alpha.astype('uint8')))
    rough = maps.get('roughness')
    if rough is None: rough = ImageOps.invert(maps['glossiness'].convert('L'))
    # glTF packing: roughness in green, metallic in blue.
    metal = maps['metallic'].convert('L') if 'metallic' in maps else Image.new('L',(width,height),0)
    packed = Image.merge('RGB',(Image.new('L',(width,height),255),rough.convert('L'),metal))
    output = {'base_color': maps['base_color'], 'metallic_roughness': packed}
    for c in ('normal','specular','ambient_occlusion','height'):
        if c in maps: output[c] = maps[c]
    for c, image in output.items(): image.save(folder/(c+'.png'))
    # Compact sphere preview, using the first tile rather than shrinking an entire UDIM atlas.
    tile=maps['base_color'].crop((0,(rows-1)*size,size,rows*size)).resize((180,180));pixels=np.asarray(tile,dtype=float)/255
    yy,xx=np.mgrid[-1:1:180j,-1:1:180j];radius=xx*xx+yy*yy;zz=np.sqrt(np.maximum(0,1-radius));light=np.maximum(0,-.45*xx-.6*yy+.67*zz)
    colour=np.clip(pixels[:,:,:3]*(.28+.72*light[:,:,None])+.16*np.maximum(0,zz-xx*.3-yy*.3)[:,:,None]**24,0,1)
    sphere=np.dstack([(colour*255).astype('uint8'),np.where(radius<=1,pixels[:,:,3]*255,0).astype('uint8')]);Image.fromarray(sphere).save(folder/'thumb.png')
    return {'columns':cols,'rows':rows,'tiles':sorted(tiles),'warnings':warnings,'channels':list(output),'atlas_size':[width,height],'has_alpha':maps['base_color'].getchannel('A').getextrema()[0]<255,'metallic':'metallic' in maps}

def append_material(doc, blob, folder, meta):
    textures = {}
    for channel in meta['channels']:
        raw = (folder/(channel+'.png')).read_bytes(); blob.extend(b'\0'*((-len(blob))%4)); start=len(blob); blob.extend(raw)
        vi=len(doc.setdefault('bufferViews',[])); doc['bufferViews'].append({'buffer':0,'byteOffset':start,'byteLength':len(raw)})
        ii=len(doc.setdefault('images',[]));doc['images'].append({'bufferView':vi,'mimeType':'image/png'})
        ti=len(doc.setdefault('textures',[]));doc['textures'].append({'source':ii});textures[channel]={'index':ti}
    material={'name':meta['name'],'doubleSided':True,'pbrMetallicRoughness':{'baseColorTexture':textures['base_color'],'metallicFactor':1 if meta.get('metallic') else 0,'roughnessFactor':1,'metallicRoughnessTexture':textures['metallic_roughness']}}
    # glTF has no height map: it travels as an extra and is applied as bump detail on load.
    if 'height' in textures:material['extras']={'height':{'index':textures['height']['index'],'scale':1}}
    if 'normal' in textures:material['normalTexture']=textures['normal']
    if 'ambient_occlusion' in textures:material['occlusionTexture']=textures['ambient_occlusion']
    if (meta.get('has_alpha') or 'opacity' in meta.get('input_channels',[])) and 'alpha' not in meta.get('unlinked',[]):material.update(alphaMode='BLEND')
    if 'specular' in textures:
        material['extensions']={'KHR_materials_specular':{'specularFactor':1,'specularColorTexture':textures['specular']}}
        doc['extensionsUsed']=sorted(set(doc.get('extensionsUsed',[])+['KHR_materials_specular']))
    return material

def remap_udim(doc, blob, primitive, columns, rows):
    ai=primitive.get('attributes',{}).get('TEXCOORD_0')
    if ai is None:raise ValueError('This material slot has no UV coordinates. Unwrap the model before assigning a UDIM.')
    a=doc['accessors'][ai];view=doc['bufferViews'][a['bufferView']]
    types={5126:np.dtype('<f4'),5123:np.dtype('<u2'),5121:np.dtype('u1')};dtype=types.get(a['componentType'])
    if dtype is None or a.get('sparse'):raise ValueError('Convert sparse or compressed UVs to ordinary UVs before assigning a UDIM.')
    start=view.get('byteOffset',0)+a.get('byteOffset',0);stride=view.get('byteStride',dtype.itemsize*2)
    # A view of the buffer, not a copy of the whole model for every part.
    uv=np.ndarray((a['count'],2),dtype=dtype,buffer=memoryview(blob),offset=start,strides=(stride,dtype.itemsize)).astype('float32')
    if a.get('normalized') and a['componentType']!=5126:uv/=np.iinfo(dtype).max
    uv[:,0]/=columns;uv[:,1]=(uv[:,1]+rows-1)/rows
    blob.extend(b'\0'*((-len(blob))%4));start=len(blob);raw=uv.astype('<f4').tobytes();blob.extend(raw)
    vi=len(doc['bufferViews']);doc['bufferViews'].append({'buffer':0,'byteOffset':start,'byteLength':len(raw),'target':34962})
    primitive['attributes']['TEXCOORD_0']=len(doc['accessors']);doc['accessors'].append({'bufferView':vi,'componentType':5126,'count':len(uv),'type':'VEC2'})

PLAIN='plain'

def plain_material():
    """A plain white principled material: no images, the clean slate for a slot."""
    return {'name':'Plain white','doubleSided':True,'pbrMetallicRoughness':{'baseColorFactor':[1,1,1,1],'metallicFactor':0,'roughnessFactor':.8}}

def original_key(source, slot):
    import hashlib
    return hashlib.sha256(str(Path(source).resolve()).encode()).hexdigest()[:24]+':'+str(slot)

def stamp_origins(doc, source):
    """Keep source-slot identity even when replacements share one library material."""
    cache={}
    for mesh in doc.get('meshes',[]):
        for primitive in mesh['primitives']:
            index=primitive.get('material')
            if index is None:continue
            slot=primitive.get('extras',{}).get('rta_original_slot',index)
            key=(index,slot)
            if key not in cache:
                material=copy.deepcopy(doc['materials'][index])
                material.setdefault('extras',{}).setdefault('original_material',{'key':original_key(source,slot)})
                cache[key]=len(doc['materials']);doc['materials'].append(material)
            primitive['material']=cache[key]

def rebuild(folder, library, source=None):
    """Write the object's material-derived GLB. The object is first cut down to its own parts, then
    its replacement materials are applied, so the work and the file scale with the object, not
    with the whole imported file. `source` (document, binary) lets a batch read the file once."""
    ref=source_ref(folder);path=(folder/ref['source']).resolve()
    if source is None:source=NG.read(path)
    doc=copy.deepcopy(source[0]);binary=source[1]
    from app.original_slots import apply_overrides
    doc,binary=apply_overrides(doc,binary,folder)
    overrides=json.loads((folder/'material-overrides.json').read_text());selected_meshes={doc['nodes'][i]['mesh'] for i in ref['nodes'] if 'mesh' in doc['nodes'][i]}
    # Clone selected meshes so shared, unselected nodes retain their original UVs, and tag every
    # part with its original material slot before indices change.
    for node in ref['nodes']:
        old=doc['nodes'][node].get('mesh')
        if old not in selected_meshes:continue
        selected_meshes.remove(old);mesh=copy.deepcopy(doc['meshes'][old]);new=len(doc['meshes']);doc['meshes'].append(mesh)
        for n in ref['nodes']:
            if doc['nodes'][n].get('mesh')==old:doc['nodes'][n]['mesh']=new
        for p in mesh['primitives']:p.setdefault('extras',{})['rta_original_slot']=int(p.get('material',-1))
    # Retain original node indices for native-ref, but discard unrelated city resources.
    worlds={r['node']:r['world'] for r in NG.records(doc)}
    selected=set(ref['nodes'])
    for i,node in enumerate(doc['nodes']):
        if i not in selected:doc['nodes'][i]={};continue
        node.pop('children',None)
        for key in ('translation','rotation','scale'):node.pop(key,None)
        node['matrix']=np.asarray(worlds[i]).T.reshape(-1).tolist()
    doc['scenes']=[{'nodes':ref['nodes']}];doc['scene']=0
    doc.pop('animations',None);doc.pop('skins',None)
    from app.gltf_subset import compact
    doc,binary=compact(doc,binary);blob=bytearray(binary)
    material_cache={}
    for mi in sorted({doc['nodes'][i]['mesh'] for i in ref['nodes'] if 'mesh' in doc['nodes'][i]}):
        for p in doc['meshes'][mi]['primitives']:
            mid=overrides.get(str(p.get('extras',{}).get('rta_original_slot',p.get('material',-1))))
            if not mid:continue
            if mid==PLAIN:
                if PLAIN not in material_cache:material_cache[PLAIN]=len(doc.setdefault('materials',[]));doc['materials'].append(plain_material())
                p['material']=material_cache[PLAIN];continue
            mf=library/safe(mid);meta=json.loads((mf/'material.json').read_text())
            if meta['kind']=='udim':remap_udim(doc,blob,p,meta['columns'],meta['rows'])
            if mid not in material_cache:
                material=append_material(doc,blob,mf,meta);material_cache[mid]=len(doc.setdefault('materials',[]));doc['materials'].append(material)
            p['material']=material_cache[mid]
    stamp_origins(doc,path)
    # Drop the replaced originals' images.
    doc,binary=compact(doc,bytes(blob))
    temp=folder/'material-derived.tmp';NG.write(temp,doc,binary);temp.replace(folder/'material-derived.glb')
    (folder/'original-material-pending.json').unlink(missing_ok=True)
    for name in ['native-local.glb','imported-setup-v1.glb','imported-setup-v3.json']:
        (folder/name).unlink(missing_ok=True)

def register(app,work,objects,lock,meta_for):
    from fastapi import File, Form, UploadFile, HTTPException
    from fastapi.responses import FileResponse
    library=Path(work)/'object-materials';library.mkdir(exist_ok=True)
    def obj(oid):
        safe(oid)
        if not meta_for(oid):raise ValueError('Object not found.')
        return objects/oid
    @app.get('/api/object-materials')
    def listing():return {'materials':[json.loads(p.read_text()) for p in sorted(library.glob('*/material.json'))]}
    @app.post('/api/object-materials/recognize')
    def recognize(payload:dict):
        try:return MM.plan(payload.get('filenames',[]),payload.get('kind','standard'))
        except ValueError as e:raise HTTPException(400,str(e))
    @app.post('/api/object-materials')
    async def create(files:list[UploadFile]=File(default=[]),upload_ids:str=Form(''),assignments:str=Form(...),name:str=Form('Imported material'),kind:str=Form('standard')):
        folder=None
        try:
            from app import model_uploads as uploads
            identities=json.loads(upload_ids) if upload_ids else []
            if not isinstance(identities,list) or bool(files)==bool(identities):raise ValueError('Choose one set of material maps.')
            if len(files or identities)>128:raise ValueError('Import at most 128 maps at a time.')
            data=[];total=0
            if identities:
                mid=uuid.uuid4().hex[:12];folder=library/mid;folder.mkdir();pending=folder/'pending';pending.mkdir()
                for index,identity in enumerate(identities):
                    meta=uploads.info(work,identity);total+=meta['size']
                    if meta['size']>64*1048576 or total>uploads.limit_bytes():raise ValueError('Use maps below 64 MB each; total upload limit is configured with RTA_MAX_IMPORT_MB.')
                    path=pending/str(index);uploads.consume(work,identity,path);data.append(path)
            for f in files:
                raw=await f.read(64*1048576+1);total+=len(raw)
                if len(raw)>64*1048576 or total>uploads.limit_bytes():raise ValueError('Use maps below 64 MB each; total upload limit is configured with RTA_MAX_IMPORT_MB.')
                data.append(raw)
            assigned=json.loads(assignments)
            if folder is None:mid=uuid.uuid4().hex[:12];folder=library/mid;folder.mkdir()
            from starlette.concurrency import run_in_threadpool
            metadata=await run_in_threadpool(material_images,folder,data,assigned,kind)
            shutil.rmtree(folder/'pending',ignore_errors=True)
            metadata.update(id=mid,name=name[:160],kind=kind,input_channels=sorted({a['channel'] for a in assigned}),thumb=f'/api/object-materials/{mid}/thumb')
            save_json(folder/'material.json',metadata);return metadata
        except (ValueError,TypeError,KeyError,OSError) as e:
            if folder:
                shutil.rmtree(folder)
            raise HTTPException(400,str(e))
    def users_of(mid):
        found=[]
        for path in objects.glob('*/material-overrides.json'):
            values=json.loads(path.read_text());slots=[s for s,v in values.items() if v==mid]
            if slots:found.append((path.parent,values,slots))
        return found
    @app.post('/api/object-materials/{mid}/edit')
    async def edit(mid:str,ops:str=Form(...),files:list[UploadFile]=File(default=[])):
        """Node view edits: replace, delete or disconnect maps. Every object using the material updates."""
        from app import material_edit as ME
        try:
            safe(mid);folder=library/mid
            if not (folder/'material.json').exists():raise HTTPException(404,'Material not found.')
            if len(files)>16:raise ValueError('Replace at most 16 maps at a time.')
            data=[]
            for f in files:
                raw=await f.read(32*1048576+1)
                if len(raw)>32*1048576:raise ValueError('Use images below 32 MB.')
                data.append(raw)
            operations=json.loads(ops)
            def run():
                with lock:
                    meta=json.loads((folder/'material.json').read_text());backup=folder/'.edit-backup'
                    shutil.rmtree(backup,ignore_errors=True);shutil.copytree(folder,backup,ignore=shutil.ignore_patterns('.edit-backup'))
                    try:
                        meta=ME.apply_edits(folder,meta,operations,data);save_json(folder/'material.json',meta)
                        updated=[]
                        for target,_,_ in users_of(mid):
                            rebuild(target,library);m=meta_for(target.name)
                            if m:m['content_revision']=uuid.uuid4().hex[:12];save_json(target/'meta.json',m)
                            updated.append(target.name)
                    except Exception:
                        for p in folder.iterdir():
                            if p.name!='.edit-backup':shutil.rmtree(p) if p.is_dir() else p.unlink()
                        for p in backup.iterdir():shutil.move(str(p),folder/p.name)
                        raise
                    finally:shutil.rmtree(backup,ignore_errors=True)
                    return {'material':meta,'objects':updated}
            from starlette.concurrency import run_in_threadpool
            return await run_in_threadpool(run)
        except (ValueError,TypeError,KeyError,json.JSONDecodeError) as e:raise HTTPException(400,str(e))
    @app.post('/api/object-materials/{mid}/duplicate')
    def make_unique(mid:str,payload:dict):
        """A copy for one object's slot, so editing it changes only that object."""
        from app import material_edit as ME
        try:
            safe(mid)
            if not (library/mid/'material.json').exists():raise HTTPException(404,'Material not found.')
            name=payload.get('name');name=name.strip() if isinstance(name,str) and name.strip() else None
            with lock:return ME.duplicate(library,mid,name)
        except ValueError as e:raise HTTPException(400,str(e))
    @app.get('/api/object-materials/{mid}/source/{channel}')
    def source_image(mid:str,channel:str):
        from app import material_edit as ME
        try:safe(mid)
        except ValueError as e:raise HTTPException(400,str(e))
        folder=library/mid
        if channel not in ME.SOURCES or not (folder/'material.json').exists():raise HTTPException(404,'Map not found.')
        with lock:
            meta=json.loads((folder/'material.json').read_text())
            if 'sources' not in meta:ME.ensure_sources(folder,meta);save_json(folder/'material.json',meta)
        path=folder/'sources'/(channel+'.png')
        if not path.exists():raise HTTPException(404,'Map not found.')
        return FileResponse(path,media_type='image/png',headers={'Cache-Control':'no-store'})
    @app.delete('/api/object-materials/{mid}')
    def remove_material(mid:str,force:bool=False):
        """Delete a library material. Objects still using it are listed first; with force,
        their slots go back to the original material and the material is deleted."""
        try:safe(mid)
        except ValueError as e:raise HTTPException(400,str(e))
        folder=library/mid
        if not (folder/'material.json').exists():raise HTTPException(404,'Material not found.')
        with lock:
            users=users_of(mid)
            if users and not force:
                raise HTTPException(409,{'message':'This material is used by objects.','objects':[{'id':f.name,'name':(meta_for(f.name) or {}).get('name',f.name),'slots':len(s)} for f,_,s in users]})
            for target,values,slots in users:
                for s in slots:values.pop(s)
                edits=target/'original-material-edits.json'
                if values or (edits.exists() and json.loads(edits.read_text())):
                    save_json(target/'material-overrides.json',values);rebuild(target,library)
                else:
                    for name in ['material-overrides.json','material-derived.glb','native-local.glb','imported-setup-v1.glb','imported-setup-v3.json']:(target/name).unlink(missing_ok=True)
                meta=meta_for(target.name)
                if meta:meta['content_revision']=uuid.uuid4().hex[:12];save_json(target/'meta.json',meta)
            import shutil;shutil.rmtree(folder)
        return {'ok':True,'restored':[{'id':f.name,'slots':len(s)} for f,_,s in users]}
    @app.get('/api/object-materials/{mid}/{channel}')
    def image(mid:str,channel:str):
        try:safe(mid)
        except ValueError as e:raise HTTPException(400,str(e))
        if channel not in ('thumb','base_color','normal','metallic_roughness','specular','ambient_occlusion','height'):raise HTTPException(404,'Map not found.')
        path=library/mid/(channel+'.png')
        if not path.exists():raise HTTPException(404,'Map not found.')
        return FileResponse(path,media_type='image/png',headers={'Cache-Control':'no-cache'})
    @app.get('/api/objects/{oid}/materials')
    def slots(oid:str):
        try:
            with lock:
                folder=obj(oid);ref=source_ref(folder)
                from app.original_slots import material_document
                doc=material_document((folder/ref['source']).resolve());used={}
                for ni in ref['nodes']:
                    for p in doc['meshes'][doc['nodes'][ni]['mesh']]['primitives']:
                        key=p.get('material',-1);used[key]=used.get(key,0)+1
                override=json.loads((folder/'material-overrides.json').read_text()) if (folder/'material-overrides.json').exists() else {}
                return {'slots':[{'id':k,'name':doc.get('materials',[])[k].get('name',f'Material {k+1}') if k>=0 else 'Unassigned','pieces':v,'replacement':override.get(str(k)),'original_key':original_key((folder/ref['source']).resolve(),k)} for k,v in sorted(used.items())],
                        'revision':meta_for(oid).get('content_revision'), 'url':f'/api/objects/{oid}/materials/model'}
        except ValueError as e:raise HTTPException(400,str(e))
    @app.get('/api/objects/{oid}/materials/model')
    def model(oid:str):
        try:
            with lock:
                folder=obj(oid);ref=source_ref(folder);source=derived_source(folder,(folder/ref['source']).resolve())
                doc,blob=NG.extract(source,ref['nodes'],np.asarray(ref['transform']))
                # Slot identity survives replacing material indices in the derived GLB.
                original,_=NG.read((folder/ref['source']).resolve())
                for node,old in zip(doc['nodes'],ref['nodes']):
                    for primitive,op in zip(doc['meshes'][node['mesh']]['primitives'],original['meshes'][original['nodes'][old]['mesh']]['primitives']):
                        primitive['extras']={**primitive.get('extras',{}),'material_slot':op.get('material',-1)}
                path=folder/'material-preview.glb';NG.write(path,doc,blob)
            return FileResponse(path,media_type='model/gltf-binary',headers={'Cache-Control':'no-store'})
        except ValueError as e:raise HTTPException(400,str(e))
    @app.post('/api/objects/{oid}/materials/{slot}')
    def assign(oid:str,slot:int,payload:dict):
        try:
            with lock:
                folder=obj(oid);catalog=slots(oid)
                if slot not in {s['id'] for s in catalog['slots']}:raise ValueError('Unknown material slot.')
                meta=meta_for(oid)
                if payload.get('revision')!=meta.get('content_revision'):raise HTTPException(409,'Object changed. Reopen Materials before saving.')
                mid=payload.get('material_id')
                if mid is not None and mid!=PLAIN and not (library/safe(mid)/'material.json').exists():raise ValueError('Material not found.')
                path=folder/'material-overrides.json';values=json.loads(path.read_text()) if path.exists() else {};previous=copy.deepcopy(values)
                if mid is None:values.pop(str(slot),None)
                else:values[str(slot)]=mid
                save_json(path,values)
                try:rebuild(folder,library)
                except Exception:save_json(path,previous);raise
                meta['content_revision']=uuid.uuid4().hex[:12];save_json(folder/'meta.json',meta)
                return slots(oid)
        except (ValueError,KeyError,OSError) as e:raise HTTPException(400,str(e))

    # Apply to original material: a background job, so a large imported file (hundreds of parts,
    # big UDIM images) never holds one request open or blocks other object requests for minutes.
    jobs={}
    def run_job(job,targets,slot,mid,source,oid):
        import threading
        backups=Path(work)/('material-batch-'+job['id']);backups.mkdir(exist_ok=True);done=[]
        try:
            original=NG.read(source)
            for folder,_ in targets:
                with lock:
                    saved=[]
                    for name in ('material-derived.glb','material-overrides.json','meta.json'):
                        target=folder/name;backup=backups/(folder.name+'-'+name)
                        if target.exists():shutil.copy2(target,backup) if name!='material-derived.glb' else os.replace(target,backup);saved.append(name)
                    done.append((folder,saved))
                    values=json.loads((backups/(folder.name+'-material-overrides.json')).read_text()) if 'material-overrides.json' in saved else {}
                    values[str(slot)]=mid;save_json(folder/'material-overrides.json',values)
                    rebuild(folder,library,original)
                    meta=meta_for(folder.name);meta['content_revision']=uuid.uuid4().hex[:12];save_json(folder/'meta.json',meta)
                job['done']+=1
            with lock:job['result']={**slots(oid),'object_ids':[f.name for f,_ in targets]}
            job['state']='done'
        except Exception as e:
            # Put every object back as it was: all or nothing.
            with lock:
                for folder,saved in reversed(done):
                    for name in ('material-derived.glb','material-overrides.json','meta.json'):
                        backup=backups/(folder.name+'-'+name)
                        if name in saved and backup.exists():os.replace(backup,folder/name)
                        elif name not in saved:(folder/name).unlink(missing_ok=True)
            job['state']='failed';job['error']=('Not enough disk space to finish. ' if isinstance(e,OSError) and getattr(e,'errno',None)==28 else '')+str(e)+' Nothing was changed.'
        finally:
            shutil.rmtree(backups,ignore_errors=True)

    @app.post('/api/objects/{oid}/materials/{slot}/apply-original')
    def apply_original(oid:str,slot:int,payload:dict):
        import threading
        try:
            with lock:
                catalog=slots(oid)
                selected=next((s for s in catalog['slots'] if s['id']==slot),None)
                if not selected:raise ValueError('Unknown material slot.')
                if catalog['revision']!=payload.get('revision'):raise HTTPException(409,'Object changed. Reopen Materials before saving.')
                mid=selected['replacement']
                if not mid:raise ValueError('Assign a replacement material before applying to the original material.')
                if any(j['state']=='running' for j in jobs.values()):raise ValueError('Another material update is still running. Wait for it to finish.')
                source=(obj(oid)/source_ref(obj(oid))['source']).resolve()
                original,_=NG.read(source)
                targets=[]
                for folder in objects.iterdir():
                    if not (folder/'native-ref.json').exists() or not (folder/'meta.json').exists():continue
                    ref=source_ref(folder)
                    if (folder/ref['source']).resolve()!=source:continue
                    meshes=[original['nodes'][ni].get('mesh') for ni in ref['nodes'] if ni<len(original['nodes'])]
                    if any(p.get('material',-1)==slot for m in meshes if m is not None for p in original['meshes'][m]['primitives']):targets.append((folder,ref))
                # Each object's file carries the material's images: check the disk can hold them.
                images=0 if mid==PLAIN else sum(f.stat().st_size for f in (library/safe(mid)).glob('*.png'))
                need=len(targets)*(images+2*1048576);free=shutil.disk_usage(work).free
                if need>free*.9:raise ValueError(f'Not enough disk space: updating {len(targets)} objects needs about {need/1073741824:.1f} GB, {free/1073741824:.1f} GB is free. Free some space or use a smaller material.')
            job={'id':uuid.uuid4().hex[:12],'state':'running','done':0,'total':len(targets),'error':None,'result':None}
            jobs[job['id']]=job
            threading.Thread(target=run_job,args=(job,targets,slot,mid,source,oid),daemon=True).start()
            return {'job':job['id'],'total':len(targets)}
        except (ValueError,KeyError,OSError) as e:raise HTTPException(400,str(e))

    @app.get('/api/object-material-jobs/{job_id}')
    def material_job(job_id:str):
        job=jobs.get(job_id)
        if not job:raise HTTPException(404,'This material update is no longer known. Reopen Materials.')
        return {k:job[k] for k in ('state','done','total','error','result')}
