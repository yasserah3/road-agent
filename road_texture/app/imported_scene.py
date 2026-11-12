"""Independent, revisioned scene imports. Source coordinates and building identities survive export."""
import json,math,re,uuid
from pathlib import Path
from types import SimpleNamespace
import numpy as np
from shapely.geometry import box,Polygon
from shapely.ops import unary_union
from app import objects as OB,model3d as M3,imported_building as IB

ROLES={'building','street','layout','asset'}
def uid():return uuid.uuid4().hex[:12]
def safe(value):
    if not re.fullmatch('[0-9a-f]{12}',str(value)):raise ValueError('Invalid scene identity.')
    return value
def write(path,doc):
    temporary=path.with_suffix('.tmp');temporary.write_text(json.dumps(doc),encoding='utf-8');temporary.replace(path)
def bounds(parts):
    v=np.concatenate([p['pos'] for p in parts]);return v.min(axis=0),v.max(axis=0)


def footprint(parts):
    polygons=[];fallback=[];base=bounds(parts)[0][1]
    for p in parts:
        tris=p['pos'][p['faces']];a=tris[:,1][:,[0,2]]-tris[:,0][:,[0,2]];b=tris[:,2][:,[0,2]]-tris[:,0][:,[0,2]];area=np.abs(a[:,0]*b[:,1]-a[:,1]*b[:,0])
        chosen=tris[area>.001][::max(1,int((area>.001).sum()/30000))]
        for tri in chosen:
            poly=Polygon(tri[:,[0,2]]);fallback.append(poly)
            if tri[:,1].max()<=base+.35:polygons.append(poly)
    if not polygons:polygons=fallback
    if polygons:
        merged=unary_union(polygons).buffer(0);regions=[merged] if merged.geom_type=='Polygon' else list(getattr(merged,'geoms',[]))
        if regions:
            shape=max(regions,key=lambda p:p.area).simplify(.02,preserve_topology=True)
            if len(shape.exterior.coords)<=129:return np.asarray(shape.exterior.coords[:-1]).tolist()
    lo,hi=bounds(parts);return [[lo[0],lo[2]],[hi[0],lo[2]],[hi[0],hi[2]],[lo[0],hi[2]]]


def split_components(parts):
    import trimesh
    result=[]
    for p in parts:
        mesh=trimesh.Trimesh(p['pos'],p['faces'],process=False);mesh.merge_vertices()
        groups=trimesh.graph.connected_components(mesh.face_adjacency,nodes=np.arange(len(mesh.faces)),min_len=1)
        if len(groups)>1024:groups=[np.arange(len(p['faces']))]
        for indices in groups:
            faces=np.asarray(p['faces'])[indices];used,inverse=np.unique(faces.reshape(-1),return_inverse=True)
            q={**p,'pos':p['pos'][used],'faces':inverse.reshape(-1,3)}
            for key in ('uv','normals'):
                if p.get(key) is not None:q[key]=p[key][used]
            result.append(q)
    if len(result)>4096:raise ValueError('This file has more than 4096 disconnected mesh pieces. Import smaller groups.')
    return result


def suggestions(parts,role):
    records=[];parents=list(range(len(parts)))
    def find(a):
        while parents[a]!=a:parents[a]=parents[parents[a]];a=parents[a]
        return a
    for i,p in enumerate(parts):
        lo,hi=bounds([p]);name=p['name'];match=re.search(r'((?:building|villa|tower|house|block)(?:[ _.\-]+[a-z0-9]+|\d+[a-z0-9]*))',name,re.I)
        label=match.group(1) if match else None
        if label and re.search(r'[_ .-](?:floor|roof|wall|slab|mesh|window|door|columns?)$',label,re.I):label=None
        records.append({'id':'part_'+str(i),'name':name,'bounds':[float(lo[0]),float(lo[2]),float(hi[0]),float(hi[2])],'base':float(lo[1]),'top':float(hi[1]),'label':label})
    # Overlapping/touching footprints reunite floors, facade panels and roofs into buildings.
    from shapely.strtree import STRtree
    shapes=[box(*r['bounds']).buffer(.08) for r in records];tree=STRtree(shapes)
    for i,shape in enumerate(shapes):
        for j in tree.query(shape,predicate='intersects'):
            if i>=j:continue
            a,b=records[i],records[j]
            if a['label'] and b['label'] and a['label'].lower()!=b['label'].lower():continue
            if role=='layout' and any(re.search(r'road|street|terrain|ground|landscape|layout|site|plot',r['name'],re.I) for r in (a,b)):continue
            parents[find(j)]=find(i)
    groups={}
    for i,r in enumerate(records):
        key=find(i);group=groups.setdefault(key,{'id':'group_'+str(len(groups)+1),'name':r['label'] or Path(r['name']).name or 'Object','role':role,'part_ids':[]})
        group['part_ids'].append(r['id'])
    out=list(groups.values())
    counts={}
    for g in out:counts[g['name']]=counts.get(g['name'],0)+1
    numbers={}
    for n,g in enumerate(out):
        if role=='layout':
            names=' '.join(records[int(i[5:])]['name'] for i in g['part_ids'])
            g['role']='building' if re.search(r'building|villa|tower|house',names,re.I) else 'street' if re.search(r'road|street|lane',names,re.I) else 'layout' if re.search(r'terrain|ground|layout|site|landscape',names,re.I) else 'asset'
        if counts.get(g['name'],0)>1:numbers[g['name']]=numbers.get(g['name'],0)+1;g['name']+=' '+str(numbers[g['name']])
        if not any(records[int(i[5:])]['label'] for i in g['part_ids']):g['name']=f'{role.title()} {n+1}'
    return records,out


def validate_groups(groups,count):
    if not isinstance(groups,list) or not 1<=len(groups)<=1000:raise ValueError('Use 1 to 1000 reviewed groups.')
    seen=set();ids=set();out=[]
    for g in groups:
        if not isinstance(g,dict) or g.get('role') not in ROLES:raise ValueError('Choose Buildings, Streets, Layout or Assets for every group.')
        identity=str(g.get('id',''));parts=g.get('part_ids')
        if not re.fullmatch(r'[A-Za-z0-9_-]{1,80}',identity) or identity in ids:raise ValueError('Group IDs must be unique.')
        if not isinstance(parts,list) or not parts:raise ValueError('Every group needs at least one mesh piece.')
        for p in parts:
            if not isinstance(p,str) or not re.fullmatch(r'part_\d+',p) or int(p[5:])>=count or p in seen:raise ValueError('Each mesh piece must belong to exactly one group.')
            seen.add(p)
        ids.add(identity);out.append({'id':identity,'role':g['role'],'name':str(g.get('name') or 'Object').strip()[:160],'part_ids':parts})
    if len(seen)!=count:raise ValueError('Assign every mesh piece before applying the import.')
    return out


def split_review(parts,groups,selected,rect):
    """Extract an upright rectangle from even one connected mesh; retain every outside surface."""
    from app.mesh_sections import convex_clip,compact
    validate_groups(groups,len(parts))
    if not isinstance(rect,list) or len(rect)!=4 or not all(isinstance(v,(float,int)) and math.isfinite(v) and abs(v)<1e7 for v in rect) or min(rect[2]-rect[0],rect[3]-rect[1])<.05:raise ValueError('Draw a visible top-view split rectangle.')
    selected=set(selected)
    if not selected or not selected<={f'part_{i}' for i in range(len(parts))}:raise ValueError('Select existing mesh pieces to split.')
    x,z,X,Z=rect;n=lambda a:np.array(a,float)
    inside=[(n([1,0,0]),-x),(n([-1,0,0]),X),(n([0,0,1]),-z),(n([0,0,-1]),Z)]
    outside=[[(n([-1,0,0]),x)],[(n([1,0,0]),-X)],[(n([1,0,0]),-x),(n([-1,0,0]),X),(n([0,0,-1]),z)],[(n([1,0,0]),-x),(n([-1,0,0]),X),(n([0,0,1]),-Z)]]
    outside=[[(normal,offset-(2e-8 if j==(0 if i<2 else len(planes)-1) else 0)) for j,(normal,offset) in enumerate(planes)] for i,planes in enumerate(outside)]
    output=[];mapping={};extracted=[]
    def append(p):
        identity='part_'+str(len(output));output.append(p);return identity
    def convert(p,q):return {**p,'pos':q['positions'],'faces':q['indices'],'uv':q.get('uv0'),'normals':q.get('normals')}
    for i,p in enumerate(parts):
        identity='part_'+str(i)
        if identity not in selected:mapping[identity]=[append(p)];continue
        primitive={'positions':p['pos'],'indices':p['faces'],'uv0':p.get('uv'),'normals':p.get('normals')};cut=convex_clip(primitive,inside)
        if cut is None:mapping[identity]=[append(p)];continue
        extracted.append(append(convert(p,compact(cut))));remaining=[convex_clip(primitive,planes) for planes in outside];remaining=[q for q in remaining if q is not None]
        if remaining:
            total={**primitive};offset=0;faces=[]
            for q in remaining:faces.append(q['indices']+offset);offset+=len(q['positions'])
            for key in ('positions','uv0','normals'):
                if primitive.get(key) is not None:total[key]=np.concatenate([q[key] for q in remaining])
            total['indices']=np.concatenate(faces);mapping[identity]=[append(convert(p,compact(total)))]
        else:mapping[identity]=[]
    if not extracted:raise ValueError('The split rectangle did not intersect the selected geometry.')
    reviewed=[{**g,'part_ids':[q for old in g['part_ids'] for q in mapping[old]]} for g in groups];reviewed=[g for g in reviewed if g['part_ids']]
    reviewed.append({'id':'group_'+uid(),'name':'Extracted building '+str(len(reviewed)+1),'role':'building','part_ids':extracted})
    if len(output)>4096:raise ValueError('Split a smaller set of mesh pieces at a time.')
    validate_groups(reviewed,len(output));return output,reviewed


def render_scene(root,objects,doc,meta_for):
    layers=[];scatter={'objects':{},'placements':[]}
    for item in doc['items']:
        meta=meta_for(item['object_id'])
        if not meta:raise ValueError('An imported scene object is missing.')
        layers.append({**item,'object':{'id':item['object_id'],**meta}})
    signature=__import__('hashlib').sha256(json.dumps([doc,[l['object'] for l in layers]],sort_keys=True).encode()).hexdigest()[:20]
    path=root/('scene_'+signature+'.glb');cache=path.with_suffix('.json')
    if path.exists() and cache.exists():return {**doc,'layers':layers,**json.loads(cache.read_text())}
    layers=[]
    for item in doc['items']:
        meta=meta_for(item['object_id'])
        if not meta:raise ValueError('An imported scene object is missing.')
        layers.append({**item,'object':{'id':item['object_id'],**meta}})
        if not item['visible']:continue
        oid=item['object_id'];meta={**meta,'name':item['name'],'scene_role':item['role'],'scale':item['scale'],'turn':0}
        scatter['objects'][oid]={'meta':meta,'parts':OB.load_saved(objects/oid)}
        scatter['placements'].append({'id':item['id'],'auto':{},'stand_m':item['position'][1],'items':[{'id':item['id'],'object':oid,'x':item['position'][0],'y':item['position'][2],'a':-math.radians(item['rotation_deg'])}]})
    images=[];materials=[];meshes=[]
    # Individual elevations are applied below; no generated road or road collision is involved.
    for placement in scatter['placements']:
        stats=M3._object_meshes(SimpleNamespace(kerb_surface=box(1e9,1e9,1e9+1,1e9+1)),{'objects':scatter['objects'],'placements':[placement]},1,1,1,0,0,placement['stand_m'],images,materials,meshes)
        if stats['problems']:raise ValueError('; '.join(stats['problems']))
    if not path.exists():
        temp=path.with_suffix('.tmp');M3.write_glb_scene(temp,meshes,materials,images);temp.replace(path)
    result={'model':path.name,'url':f"/api/imported-scenes/{doc['id']}/models/{path.name}",'content_revision':signature,'materials':len(materials),'objects':len(scatter['placements'])};write(cache,result)
    return {**doc,'layers':layers,**result}


def register(app,work,objects,lock,meta_for):
    from fastapi import UploadFile,File,Form,HTTPException
    from fastapi.responses import FileResponse
    root=Path(work)/'imported-scenes';root.mkdir(exist_ok=True)
    def load(sid):
        path=root/safe(sid)/'scene.json'
        if not path.exists():raise ValueError('Imported scene not found.')
        return json.loads(path.read_text())
    def check_revision(doc,payload):
        if payload.get('revision')!=doc['revision']:raise HTTPException(409,'This scene changed. Reopen it before editing.')
    def response(doc):return render_scene(root/doc['id'],objects,doc,meta_for)
    def fail(error):raise HTTPException(400,str(error)) from error

    @app.get('/api/imported-scenes')
    def list_scenes():
        return {'scenes':[{'id':d.parent.name,'name':json.loads(d.read_text()).get('name','Imported scene')} for d in sorted(root.glob('*/scene.json'))]}

    @app.post('/api/imported-scenes')
    def create(payload:dict):
        with lock:
            sid=uid();folder=root/sid;folder.mkdir();doc={'id':sid,'name':str(payload.get('name') or 'Imported scene')[:160],'revision':1,'origin':None,'items':[]};write(folder/'scene.json',doc)
            return response(doc)

    @app.get('/api/imported-scenes/{sid}')
    def get(sid:str):
        try:
            with lock:return response(load(sid))
        except ValueError as e:fail(e)

    @app.post('/api/imported-scenes/{sid}')
    def update(sid:str,payload:dict):
        try:
            with lock:
                doc=load(sid);check_revision(doc,payload);known={i['id']:i for i in doc['items']};items=payload.get('items',doc['items'])
                if not isinstance(items,list) or len(items)!=len(known) or {i.get('id') for i in items}!=set(known):raise ValueError('Scene layer identities cannot be replaced. Hide layers to exclude them.')
                clean=[]
                for it in items:
                    original=known[it['id']];position=it.get('position');scale=float(it.get('scale',1));rotation=float(it.get('rotation_deg',0))
                    if it.get('role') not in ROLES or not isinstance(position,list) or len(position)!=3 or not all(isinstance(n,(int,float)) and math.isfinite(n) and abs(n)<1e7 for n in position) or not math.isfinite(scale) or not .0001<=scale<=10000 or not math.isfinite(rotation):raise ValueError('Use valid roles, positions, rotation and a positive scale.')
                    clean.append({**original,'name':str(it.get('name') or original['name'])[:160],'role':it['role'],'visible':bool(it.get('visible',True)),'position':position,'rotation_deg':rotation,'scale':scale})
                for item in clean:
                    meta=meta_for(item['object_id']);meta['name']=item['name'];meta['properties']={**meta.get('properties',{}),'name':item['name']};write(objects/item['object_id']/'meta.json',meta)
                doc.update(items=clean,name=str(payload.get('name') or doc['name'])[:160],revision=doc['revision']+1);write(root/sid/'scene.json',doc);return response(doc)
        except (ValueError,TypeError,KeyError) as e:fail(e)

    @app.post('/api/imported-scenes/{sid}/imports')
    async def stage(sid:str,file:UploadFile=File(...),role:str=Form('building'),scale:float=Form(1),front:str=Form('+y')):
        try:
            if role not in ROLES or not math.isfinite(scale) or not .0001<=scale<=10000 or front not in OB.FRONT_TURN:raise ValueError('Choose an object type, valid scale and front axis.')
            doc=load(sid);suffix=Path(file.filename or '').suffix.lower()
            if suffix not in ('.glb','.obj','.fbx'):raise ValueError('Choose a GLB, OBJ or FBX file.')
            data=await file.read(256*1048576+1)
            if len(data)>256*1048576:raise ValueError('Import files smaller than 256 MB, or split the source scene.')
            iid=uid();folder=root/sid/'imports'/iid;folder.mkdir(parents=True);source=folder/('source'+suffix);source.write_bytes(data)
            parts=OB._from_fbx(source,preserve_scene=True) if suffix=='.fbx' else OB._from_trimesh(source,preserve_scene=True)
            if not parts or sum(len(p['faces']) for p in parts)>5000000:raise ValueError('Use a file with geometry and at most five million triangles.')
            angle=math.radians(OB.FRONT_TURN[front]);c,s=math.cos(angle),math.sin(angle);rotation=np.array([[c,0,s],[0,1,0],[-s,0,c]])
            for p in parts:p['pos']=p['pos']@rotation.T*scale
            lo,hi=bounds(parts);origin=doc['origin'] or [(lo[0]+hi[0])/2,lo[1],(lo[2]+hi[2])/2]
            for p in parts:p['pos']-=origin
            parts=split_components(parts);OB.save(parts,folder);records,groups=suggestions(parts,role);IB.write_preview(folder/'preview.glb',parts)
            staged={'id':iid,'scene_id':sid,'revision':doc['revision'],'origin':origin,'filename':Path(file.filename).name,'parts':records,'groups':groups,'format':suffix[1:]};write(folder/'review.json',staged)
            return {**staged,'model_url':f'/api/imported-scenes/{sid}/imports/{iid}/model','notice':'Suggestions only. Review building groups and types. Mesh pieces can be reassigned before import. Source coordinates are kept across files.'}
        except (ValueError,TypeError,KeyError) as e:fail(e)

    @app.get('/api/imported-scenes/{sid}/imports/{iid}/model')
    def review_model(sid:str,iid:str):
        try:
            path=root/safe(sid)/'imports'/safe(iid)/'preview.glb'
            if not path.exists():raise ValueError('Import preview not found.')
            return FileResponse(path,media_type='model/gltf-binary')
        except ValueError as e:fail(e)

    @app.post('/api/imported-scenes/{sid}/imports/{iid}/split')
    def split(sid:str,iid:str,payload:dict):
        try:
            with lock:
                doc=load(sid);folder=root/sid/'imports'/safe(iid);review=json.loads((folder/'review.json').read_text());check_revision(doc,payload)
                if review.get('applied'):raise ValueError('This import has already been applied.')
                parts,groups=split_review(OB.load_saved(folder),payload.get('groups'),payload.get('part_ids'),payload.get('bounds'))
                records=[{**r} for r in suggestions(parts,'asset')[0]];review.update(parts=records,groups=groups,generation=review.get('generation',0)+1);OB.save(parts,folder);IB.write_preview(folder/'preview.glb',parts);write(folder/'review.json',review)
                return {**review,'model_url':f'/api/imported-scenes/{sid}/imports/{iid}/model?v='+str(review['generation'])}
        except (ValueError,TypeError,KeyError,FileNotFoundError) as e:fail(e)

    @app.post('/api/imported-scenes/{sid}/imports/{iid}/apply')
    def apply(sid:str,iid:str,payload:dict):
        try:
            with lock:
                doc=load(sid);folder=root/sid/'imports'/safe(iid);review=json.loads((folder/'review.json').read_text());check_revision(doc,payload)
                if review.get('applied'):raise ValueError('This import has already been applied.')
                if review['revision']!=doc['revision']:raise HTTPException(409,'The scene changed during review. Import the file again.')
                parts=OB.load_saved(folder);groups=validate_groups(payload.get('groups'),len(parts));created=[]
                for group in groups:
                    own=[{**parts[int(p[5:])]} for p in group['part_ids']];lo,hi=bounds(own);offset=np.array([(lo[0]+hi[0])/2,lo[1],(lo[2]+hi[2])/2]);size=hi-lo;oid=uid();target=objects/oid
                    for p in own:p['pos']=p['pos']-offset
                    OB.save(own,target);meta={'name':group['name'],'format':review['format'],'file':review['filename'],'scale':1,'turn':0,'scene_only':sid,'scene_role':group['role'],'content_revision':uid(),'width_m':max(.001,float(size[0])),'depth_m':max(.001,float(size[2])),'height_m':max(.001,float(size[1])),'parts':len(own),'triangles':sum(len(p['faces']) for p in own),'properties':{'name':group['name'],'floors':[],'units':[]}}
                    write(target/'meta.json',meta);created.append({'id':uid(),'object_id':oid,'name':group['name'],'role':group['role'],'visible':True,'position':offset.tolist(),'rotation_deg':0,'scale':1})
                doc.update(origin=review['origin'],items=doc['items']+created,revision=doc['revision']+1);write(root/sid/'scene.json',doc);review['applied']=True;write(folder/'review.json',review);return response(doc)
        except (ValueError,TypeError,KeyError,FileNotFoundError) as e:fail(e)

    @app.get('/api/imported-scenes/{sid}/models/{filename}')
    def model(sid:str,filename:str):
        try:
            if not re.fullmatch(r'scene_[0-9a-f]{20}\.glb',filename):raise ValueError('Unknown scene model.')
            path=root/safe(sid)/filename
            if not path.exists():raise ValueError('Scene model not found.')
            return FileResponse(path,media_type='model/gltf-binary')
        except ValueError as e:fail(e)
