"""Independent, revisioned scene imports. Source coordinates and building identities survive export."""
import json,math,re,time,uuid,shutil
from pathlib import Path
from types import SimpleNamespace
import numpy as np
from shapely.geometry import box,Polygon
from shapely.ops import unary_union
from app import objects as OB,model3d as M3,imported_building as IB,native_glb as NG

ROLES={'building','street','layout','asset','foliage','interior','character'}
RESERVED_SYSTEM_TYPES=ROLES|{'buildings','layouts','streets','plant','plants','assets','interiors','furniture','characters'}
_ROLE_SLUG=re.compile(r'^[a-z0-9][a-z0-9_]{0,63}$')

def _slug_type_id(raw,fallback=''):
    s=re.sub(r'[^a-z0-9]+','_',str(raw or '').strip().lower()).strip('_')[:64]
    return s or fallback

def _is_valid_role(role):
    return isinstance(role,str) and (role in ROLES or bool(_ROLE_SLUG.fullmatch(role)))

def _normalize_custom_groups(raw):
    out=[];seen=set()
    for item in (raw if isinstance(raw,list) else []):
        if isinstance(item,(list,tuple)) and item:
            gid=_slug_type_id(item[0] or (item[1] if len(item)>1 else ''))
            label=str(item[1] if len(item)>1 and item[1] else item[0]).strip()
        elif isinstance(item,dict):
            gid=_slug_type_id(item.get('id') or item.get('label') or item.get('name'))
            label=str(item.get('label') or item.get('name') or item.get('id') or '').strip()
        elif isinstance(item,str):
            label=item.strip();gid=_slug_type_id(label)
        else:
            continue
        if not label or not gid or gid in seen:continue
        seen.add(gid);out.append([gid,label[:80]])
    return out or [['general','General']]

def _normalize_client_type(raw,scope='system'):
    if not isinstance(raw,dict):return None
    label=str(raw.get('label') or raw.get('name') or raw.get('id') or '').strip()[:80]
    if not label:return None
    tid=_slug_type_id(raw.get('id') or label)
    if not tid or tid in RESERVED_SYSTEM_TYPES:return None
    return {'id':tid,'label':label,'shortLabel':label,'category':'client','scope':scope,'builtin':False,'groups':_normalize_custom_groups(raw.get('groups'))}

def _merge_client_types(existing,incoming):
    nxt=list(existing)
    for i,t in enumerate(nxt):
        if t.get('id')==incoming['id']:
            nxt[i]={**t,**incoming,'groups':_normalize_custom_groups(list(t.get('groups') or [])+list(incoming.get('groups') or []))}
            return nxt
    nxt.append(incoming)
    return nxt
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
    budget=max(4096,len(parts))
    for index,p in enumerate(parts):
        # Leave room for every authored object; detail islands are not buildings.
        allowance=budget-len(result)-(len(parts)-index-1)
        mesh=trimesh.Trimesh(p['pos'],p['faces'],process=False);mesh.merge_vertices()
        groups=trimesh.graph.connected_components(mesh.face_adjacency,nodes=np.arange(len(mesh.faces)),min_len=1)
        if len(groups)>min(64,allowance):
            result.append(p)
            continue
        for indices in groups:
            faces=np.asarray(p['faces'])[indices];used,inverse=np.unique(faces.reshape(-1),return_inverse=True)
            q={**p,'pos':p['pos'][used],'faces':inverse.reshape(-1,3)}
            for key in ('uv','normals'):
                if p.get(key) is not None:q[key]=p[key][used]
            result.append(q)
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


WRAPPERS={'world','scene','root','rootnode','root node','scene root','scene_root'}


def file_tree(document,names,part_of,filename):
    """The file's objects as a tree for the building import window: every node with meshes under it,
    with the mesh pieces (part ids) of its whole subtree. The entries the window lists are the file's
    top objects: its single top object (generic wrappers such as 'Root' opened), or the file itself
    when it has several top objects."""
    nodes=document.get('nodes',[])
    def walk(index,depth=0):
        if depth>64:return None
        node=nodes[index];children=[c for c in (walk(i,depth+1) for i in node.get('children',[])) if c]
        own=[part_of[index]] if index in part_of else []
        parts=own+[p for c in children for p in c['parts']]
        if not parts:return None
        name=(names[index] if index<len(names) else None) or ('Object '+str(index))
        return {'name':str(name)[:160],'node':index,'mesh':bool(own),'parts':parts,'children':children}
    roots=[t for t in (walk(i) for i in document['scenes'][document.get('scene',0)]['nodes']) if t]
    while len(roots)==1 and not roots[0]['mesh'] and str(roots[0]['name']).strip().lower() in WRAPPERS and roots[0]['children']:roots=roots[0]['children']
    if len(roots)==1:return roots
    return [{'name':filename or 'Imported file','node':None,'mesh':False,'parts':[p for r in roots for p in r['parts']],'children':roots}]


OBJECT_GROUPS = {
    'building': ('main_building', 'surrounding'),
    'foliage': ('palm', 'trees', 'bushes'),
    'asset': ('street_lamps', 'streets_assets', 'traffic_signs', 'environment', 'cars'),
    'layout': ('street', 'paving'),
    'street': ('street', 'paving'),
    'interior': ('interior',),
    'character': ('character',),
}

def clean_walk_start(value):
    """Where the walk simulation starts: a point in metres (its height never under 0) and the way it faces."""
    if value is None:return None
    if not isinstance(value,dict):raise ValueError('The walk start must be an object.')
    pos=value.get('position')
    if not isinstance(pos,(list,tuple)) or len(pos)!=3:raise ValueError('The walk start needs a position [x, y, z].')
    p=[float(v) for v in pos]
    if not all(math.isfinite(v) and abs(v)<=1e6 for v in p):raise ValueError('The walk start position is out of range.')
    yaw=float(value.get('yaw_deg') or 0)
    if not math.isfinite(yaw):raise ValueError('The walk start direction must be a number.')
    return {'position':[round(p[0],4),round(max(0.0,p[1]),4),round(p[2],4)],'yaw_deg':round(yaw%360,3)}

def clean_object_group(role, value):
    allowed = OBJECT_GROUPS.get(role) or ()
    v = str(value or '').strip().lower()
    if v in allowed:
        return v
    return allowed[0] if allowed else ''


def validate_groups(groups,count):
    if not isinstance(groups,list) or not 1<=len(groups)<=1000:raise ValueError('Use 1 to 1000 reviewed groups.')
    seen=set();ids=set();out=[]
    for g in groups:
        if not isinstance(g,dict) or not _is_valid_role(g.get('role')):raise ValueError('Choose a valid System or Client type for every group.')
        identity=str(g.get('id',''));parts=g.get('part_ids')
        if not re.fullmatch(r'[A-Za-z0-9_-]{1,80}',identity) or identity in ids:raise ValueError('Group IDs must be unique.')
        if not isinstance(parts,list) or not parts:raise ValueError('Every group needs at least one mesh piece.')
        for p in parts:
            if not isinstance(p,str) or not re.fullmatch(r'part_\d+',p) or int(p[5:])>=count or p in seen:raise ValueError('Each mesh piece must belong to exactly one group.')
            seen.add(p)
        ids.add(identity);out.append({'id':identity,'role':g['role'],'object_group':clean_object_group(g['role'],g.get('object_group')),'name':str(g.get('name') or 'Object').strip()[:160],'part_ids':parts})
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


def _yxz_rot_quat(rx_deg,ry_deg,rz_deg):
    rx,ry,rz=math.radians(float(rx_deg or 0.0)),math.radians(float(ry_deg or 0.0)),math.radians(float(rz_deg or 0.0))
    cx,sx=math.cos(rx),math.sin(rx);cy,sy=math.cos(ry),math.sin(ry);cz,sz=math.cos(rz),math.sin(rz)
    R=np.array([
        [cy*cz+sy*sx*sz, sy*sx*cz-cy*sz, sy*cx],
        [cx*sz,          cx*cz,         -sx  ],
        [cy*sx*sz-sy*cz, sy*sz+cy*sx*cz, cy*cx],
    ],dtype=float)
    hx,hy,hz=rx*0.5,ry*0.5,rz*0.5
    c1,s1=math.cos(hy),math.sin(hy);c2,s2=math.cos(hx),math.sin(hx);c3,s3=math.cos(hz),math.sin(hz)
    qx=s2*c1*c3+c2*s1*s3;qy=c2*s1*c3-s2*c1*s3;qz=c2*c1*s3-s2*s1*c3;qw=c2*c1*c3+s2*s1*s3
    return R,[qx,qy,qz,qw]


def _glb_item_key(item,meta):
    return {
        'id':item['id'],'object_id':item['object_id'],'name':item['name'],'role':item['role'],
        'object_group':item.get('object_group') or '','position':item['position'],
        'rotation_deg':item['rotation_deg'],
        'rotation_x_deg':float(item.get('rotation_x_deg') or 0.0),
        'rotation_z_deg':float(item.get('rotation_z_deg') or 0.0),
        'scale':item['scale'],
        'mirror_x':bool(item.get('mirror_x',False)),'mirror_z':bool(item.get('mirror_z',False)),
        'content_revision':meta.get('content_revision'),'format':meta.get('format'),
        'size':[meta.get('width_m'),meta.get('height_m'),meta.get('depth_m')],
        'properties':meta.get('properties'),
    }


def render_scene(root,objects,doc,meta_for):
    if doc['items'] and any((objects/i['object_id']/'native-ref.json').exists() for i in doc['items']):return render_native(root,objects,doc,meta_for)
    layers=[];scatter={'objects':{},'placements':[]}
    for item in doc['items']:
        meta=meta_for(item['object_id'])
        if not meta:raise ValueError('An imported scene object is missing.')
        layers.append({**item,'object':{'id':item['object_id'],**meta}})
    key_items=[_glb_item_key(l,l['object']) for l in layers if l.get('visible',True)]
    signature=__import__('hashlib').sha256(json.dumps(['legacy-v1',doc['id'],key_items],sort_keys=True).encode()).hexdigest()[:20]
    path=root/('scene_'+signature+'.glb');cache=path.with_suffix('.json')
    if path.exists() and cache.exists():
        prune_scene_models(root,path)
        return {**doc,'layers':layers,**json.loads(cache.read_text())}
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
        prune_scene_models(root,path)
        temp=path.with_suffix('.tmp');M3.write_glb_scene(temp,meshes,materials,images);temp.replace(path);prune_scene_models(root,path)
    result={'model':path.name,'url':f"/api/imported-scenes/{doc['id']}/models/{path.name}",'content_revision':signature,'materials':len(materials),'objects':len(scatter['placements'])};write(cache,result)
    return {**doc,'layers':layers,**result}


def prune_scene_models(root,keep,age_s=0):
    """Remove superseded scene_*.glb cache files immediately so only one merged GLB occupies disk."""
    import time
    now=time.time()
    for old in root.glob('scene_*.glb'):
        if old!=keep and (age_s<=0 or now-old.stat().st_mtime>age_s):
            try:old.unlink(missing_ok=True)
            except OSError:pass
            try:old.with_suffix('.json').unlink(missing_ok=True)
            except OSError:pass


def render_native(root,objects,doc,meta_for):
    layers=[{**i,'object':{'id':i['object_id'],**(meta_for(i['object_id']) or {})}} for i in doc['items']]
    from app.object_materials import derived_source
    key_items=[];entries=[]
    for item in layers:
        if not item['visible']:continue
        meta=item['object'];refpath=objects/item['object_id']/'native-ref.json'
        if not meta.get('format') and not refpath.exists() and not (objects/item['object_id']/'scene-source.glb').exists():continue
        if not refpath.exists():
            folder=objects/item['object_id'];path_legacy=folder/'scene-source.glb'
            if not path_legacy.exists():
                images=[];materials=[];meshes=[];scatter={'objects':{'legacy':{'meta':{**meta,'scale':1,'turn':0},'parts':OB.load_saved(folder)}},'placements':[{'auto':{},'items':[{'id':'legacy','object':'legacy','x':0,'y':0,'a':0}]}]};M3._object_meshes(SimpleNamespace(kerb_surface=box(1e9,1e9,1e9+1,1e9+1)),scatter,1,1,1,0,0,0,images,materials,meshes);M3.write_glb_scene(path_legacy,meshes,materials,images)
            legacy,_=NG.read(path_legacy);ref={'source':'scene-source.glb','nodes':[r['node'] for r in NG.records(legacy)],'transform':np.eye(4).tolist()}
        else:ref=json.loads(refpath.read_text())
        R,q_xyzw=_yxz_rot_quat(item.get('rotation_x_deg',0),item.get('rotation_deg',0),item.get('rotation_z_deg',0));k=item['scale']
        mx=-1.0 if item.get('mirror_x') else 1.0;mz=-1.0 if item.get('mirror_z') else 1.0
        pose=np.eye(4,dtype=float)
        pose[:3,:3]=R@np.diag([k*mx,k,k*mz])
        pose[:3,3]=item['position']
        info={'id':item['object_id']+':'+item['id'],'object_id':item['object_id'],'copy_id':item['id'],'name':item['name'],'kind':'building' if item['role']=='building' else 'object','scene_role':item['role'],'object_group':item.get('object_group') or clean_object_group(item['role'],meta.get('object_group')),'format':meta.get('format','glb'),'properties':meta.get('properties',{}),'size_m':[float(meta.get('width_m',1))*k,float(meta.get('height_m',1))*k,float(meta.get('depth_m',1))*k],'floor_revision':meta.get('content_revision',''),'floor_scale':[k]*3,'floor_origin':[0,0,0],'floor_pose':{'position':item['position'],'quaternion':q_xyzw}}
        info['_material_source']=str((objects/item['object_id']/ref['source']).resolve())
        source=derived_source(objects/item['object_id'],(objects/item['object_id']/ref['source']).resolve())
        try:src_sig=f'{source.name}:{source.stat().st_mtime_ns}:{source.stat().st_size}'
        except OSError:src_sig=str(source.name)
        key_items.append({**_glb_item_key(item,meta),'source':src_sig})
        entries.append((source,ref['nodes'],pose@np.asarray(ref['transform']),info))
    signature=__import__('hashlib').sha256(json.dumps(['native-material-origins-v2',doc['id'],key_items],sort_keys=True).encode()).hexdigest()[:20]
    path=root/('scene_'+signature+'.glb')
    if not NG.complete(path):
        # A previous version could leave a truncated cache after a full-disk error.
        path.unlink(missing_ok=True)
        prune_scene_models(root,path)
        NG.merge(entries,path)
        prune_scene_models(root,path)
    else:
        prune_scene_models(root,path)
    return {**doc,'layers':layers,'url':f"/api/imported-scenes/{doc['id']}/models/{path.name}",'model':path.name,'content_revision':signature,'objects':len(entries),'materials':0}


def register(app,work,objects,lock,meta_for,mem=None):
    from fastapi import UploadFile,File,Form,HTTPException,Request
    from fastapi.responses import FileResponse
    root=Path(work)/'imported-scenes';root.mkdir(exist_ok=True)
    def load(sid):
        path=root/safe(sid)/'scene.json'
        if not path.exists():raise ValueError('Imported scene not found.')
        doc=json.loads(path.read_text())
        if doc.get('deleted'):raise ValueError('This scene has been deleted.')
        return doc
    def check_revision(doc,payload):
        if payload.get('revision')!=doc['revision']:raise HTTPException(409,'This scene changed. Reopen it before editing.')
    ALL_TIMES=['dawn','golden','day','night']
    def clean_level_lighting(raw):
        raw=raw if isinstance(raw,dict) else {}
        times=raw.get('times')
        if isinstance(times,list):times=[t for t in ALL_TIMES if t in times]
        else:times=list(ALL_TIMES)
        hdris=raw.get('hdris')
        if hdris is None:clean_hdris=None
        elif isinstance(hdris,list):clean_hdris=[str(h)[:120] for h in hdris if isinstance(h,str) and h.strip()]
        else:clean_hdris=None
        return {'times':times,'hdris':clean_hdris}
    def ensure_levels(doc):
        levels=doc.get('levels')
        if not isinstance(levels,list) or not levels:
            levels=[{'id':'main','name':'Main','is_main':True,'lighting':{'times':list(ALL_TIMES),'hdris':None},'instances':[],'foliage_ids':None}]
            doc['levels']=levels
        if not any(lv.get('is_main') or lv.get('id')=='main' for lv in levels):
            levels.insert(0,{'id':'main','name':'Main','is_main':True,'lighting':{'times':list(ALL_TIMES),'hdris':None},'instances':[],'foliage_ids':None})
        for lv in levels:
            lv['lighting']=clean_level_lighting(lv.get('lighting'))
            if lv.get('id')=='main':lv['is_main']=True
            lv.setdefault('instances',[])
        active=doc.get('active_level') or 'main'
        if not any(lv['id']==active for lv in levels):active='main'
        doc['active_level']=active
        return levels
    def get_level(doc,lvid=None):
        levels=ensure_levels(doc);target=lvid or doc.get('active_level') or 'main'
        return next((lv for lv in levels if lv['id']==target),levels[0])
    def resolve_level_items(doc,level):
        if level.get('is_main'):return list(doc.get('items') or [])
        by_id={i['id']:i for i in doc.get('items') or []}
        resolved=[]
        for inst in level.get('instances') or []:
            src=by_id.get(inst.get('source_id'))
            if src is None:continue
            ov=inst.get('overrides') or {}
            merged={**src,**ov,'id':inst['id'],'source_id':src['id'],'object_id':src['object_id']}
            resolved.append(merged)
        return resolved
    def resolve_level_foliage(doc,level):
        all_fol=doc.get('foliage') or []
        if level.get('is_main') or level.get('foliage_ids') is None:
            return [{**{k:v for k,v in g.items() if k!='instances'},'count':len(g.get('instances') or [])} for g in all_fol]
        fmap=level.get('foliage_ids') or {}
        out=[]
        for g in all_fol:
            if g['id'] not in fmap:continue
            entry=fmap[g['id']]
            vis=entry.get('visible',g.get('visible',True)) if isinstance(entry,dict) else bool(entry)
            out.append({**{k:v for k,v in g.items() if k!='instances'},'visible':vis,'count':len(g.get('instances') or [])})
        return out
    def dir_size_bytes(path):
        total=0
        if path.exists():
            for p in path.rglob('*'):
                if p.is_file():
                    try:total+=p.stat().st_size
                    except OSError:pass
        return total
    def level_stats(doc,level):
        items=resolve_level_items(doc,level)
        fol=resolve_level_foliage(doc,level)
        counts={'building':0,'layout':0,'foliage':0,'asset':0,'total':0}
        tris=0;oids=set()
        for it in items:
            r='layout' if it.get('role')=='street' else (it.get('role') or 'asset')
            if r not in counts:r='asset'
            counts[r]+=1;counts['total']+=1
            oid=it.get('object_id')
            if oid:
                oids.add(oid)
                meta=meta_for(oid) or {}
                if it.get('visible',True):tris+=int(meta.get('triangles') or 0)
        for g in fol:
            counts['foliage']+=1;counts['total']+=1
            oid=g.get('object_id')
            if oid:
                oids.add(oid)
                meta=meta_for(oid) or {}
                if g.get('visible',True):tris+=int(meta.get('triangles') or 0)*max(1,int(g.get('count') or 1))
        size_bytes=sum(dir_size_bytes(objects/oid) for oid in oids)
        return {'size_mb':round(size_bytes/1048576,2),'triangles':int(tris),'counts':counts}
    def response(doc):
        # imported plants are drawn by their instanced fields, not baked into the scene model: the model
        # (and its cache) never depend on them, and the reply lists the groups without every copy's place
        # (plant edits count in foliage_edits: the model is keyed on the other edits only)
        levels=ensure_levels(doc);active_lv=get_level(doc)
        active_items=resolve_level_items(doc,active_lv)
        plain={k:v for k,v in doc.items() if k not in ('foliage','removed_foliage','foliage_edits','levels','active_level')}
        plain['revision']=doc['revision']-int(doc.get('foliage_edits',0))
        out=render_scene(root/doc['id'],objects,plain,meta_for);out['revision']=doc['revision']
        out['items']=active_items
        out['layers']=[{**i,'object':{'id':i['object_id'],**(meta_for(i['object_id']) or {})}} for i in active_items]
        out['foliage']=resolve_level_foliage(doc,active_lv)
        out['active_level']=active_lv['id']
        out['levels']=[{
            'id':lv['id'],'name':lv['name'],'is_main':bool(lv.get('is_main')),
            'lighting':lv['lighting'],'stats':level_stats(doc,lv),
            'resolved_items':resolve_level_items(doc,lv),
            'foliage':resolve_level_foliage(doc,lv),
        } for lv in levels]
        from app import session_trash as ST
        trash_items=ST.list_entries(work,scene_id=doc['id'],kinds=('scene_layer','scene_level_instance','scene_foliage'))
        legacy_items=doc.get('removed_items') or []
        legacy_fol=doc.get('removed_foliage') or []
        preview=[{'id':e.get('id'),'name':e.get('name') or 'Deleted object','kind':e.get('kind')} for e in trash_items[-10:]]
        if not preview:
            preview=[{'id':None,'name':it.get('name') or it.get('id') or 'Deleted object','kind':'legacy_layer'} for it in legacy_items[-10:]]
            preview+=[{'id':None,'name':g.get('name') or g.get('id') or 'Deleted foliage','kind':'legacy_foliage'} for g in legacy_fol[-10:]]
        out['deleted_count']=len(trash_items)+len(legacy_items)+len(legacy_fol)
        out['deleted_preview']=preview
        return out
    def fail(error):
        from app.storage import is_full,message,StorageFullError
        detail=error.strerror if isinstance(error,StorageFullError) else message(work) if is_full(error) else str(error)
        raise HTTPException(507 if is_full(error) else 400,detail) from error

    @app.get('/api/imported-scenes')
    def list_scenes():
        scenes=[]
        for path in sorted(root.glob('*/scene.json')):
            doc=json.loads(path.read_text())
            if not doc.get('deleted'):scenes.append({'id':path.parent.name,'name':doc.get('name','Imported scene'),**({'attach':doc['attach']} if doc.get('attach') else {})})
        return {'scenes':scenes}

    @app.post('/api/imported-scenes')
    def create(payload:dict):
        with lock:
            sid=uid();folder=root/sid;folder.mkdir();doc={'id':sid,'name':str(payload.get('name') or 'Imported scene')[:160],'revision':1,'origin':None,'items':[],'client_types':[]}
            # 'attach':'road': the objects drawn on top of the generated road scene (the 3D tab), not a scene of their own
            if payload.get('attach')=='road':doc['attach']='road'
            write(folder/'scene.json',doc)
            return response(doc)

    def clean_layer_item(it,original):
        position=it.get('position',original['position']);scale=float(it.get('scale',original.get('scale',1)));rotation=float(it.get('rotation_deg',original.get('rotation_deg',0)));rot_x=float(it.get('rotation_x_deg',original.get('rotation_x_deg',0)));rot_z=float(it.get('rotation_z_deg',original.get('rotation_z_deg',0)));role=it.get('role',original['role'])
        if not _is_valid_role(role) or not isinstance(position,list) or len(position)!=3 or not all(isinstance(n,(int,float)) and not isinstance(n,bool) and math.isfinite(n) and abs(n)<1e7 for n in position) or not math.isfinite(scale) or not .0001<=scale<=10000 or not math.isfinite(rotation) or not math.isfinite(rot_x) or not math.isfinite(rot_z):raise ValueError('Use valid roles, positions, rotation and a positive scale.')
        override=it.get('material_override',original.get('material_override')) or {}
        if not isinstance(override,dict):raise ValueError('Material override settings must be an object.')
        enabled=override.get('enabled',False)
        if not isinstance(enabled,bool):raise ValueError('Material override must be enabled or disabled.')
        clean_override={'enabled':enabled}
        for prop in ('specular','roughness','metalness'):
            setting=override.get(prop,{})
            if not isinstance(setting,dict):raise ValueError('Each material override must contain an enabled flag and value.')
            prop_enabled=setting.get('enabled',False);value=setting.get('value',{'specular':.5,'roughness':.5,'metalness':0}[prop])
            if not isinstance(prop_enabled,bool) or isinstance(value,bool):raise ValueError('Material override values must be valid numbers.')
            value=float(value)
            if not math.isfinite(value) or not 0<=value<=1:raise ValueError('Specular, roughness and metalness values must be between 0 and 1.')
            clean_override[prop]={'enabled':prop_enabled,'value':value}
        object_group=clean_object_group(role,it.get('object_group',original.get('object_group')))
        out={**original,'name':str(it.get('name') or original['name'])[:160],'role':role,'object_group':object_group,'visible':bool(it.get('visible',original.get('visible',True))),'position':[float(n) for n in position],'rotation_deg':rotation,'rotation_x_deg':rot_x,'rotation_z_deg':rot_z,'scale':scale,'mirror_x':bool(it.get('mirror_x',original.get('mirror_x',False))),'mirror_z':bool(it.get('mirror_z',original.get('mirror_z',False))),'material_override':clean_override}
        # Cast shadow (right-click on selected objects): saved only when off, so other items stay as they were
        if it.get('cast_shadow',original.get('cast_shadow',True)) is False:out['cast_shadow']=False
        else:out.pop('cast_shadow',None)
        return out

    def sync_item_name_meta(item,original):
        if item['name']==original.get('name'):return
        meta=meta_for(item['object_id'])
        if meta:meta['name']=item['name'];meta['properties']={**meta.get('properties',{}),'name':item['name']};write(objects/item['object_id']/'meta.json',meta)

    @app.get('/api/imported-scenes/{sid}')
    def get(sid:str):
        try:
            with lock:return response(load(sid))
        except ValueError as e:fail(e)

    @app.get('/api/imported-scenes/{sid}/download.glb')
    def download_glb(sid:str):
        try:
            with lock:
                doc=load(sid);out=response(doc);path=root/doc['id']/out['model']
                safe_name=re.sub(r'[^A-Za-z0-9._-]+','-',str(doc.get('name') or 'imported-scene')).strip('-') or 'imported-scene'
                return FileResponse(path,media_type='model/gltf-binary',filename=safe_name+'.glb')
        except ValueError as e:fail(e)

    @app.post('/api/imported-scenes/{sid}/layers/batch')
    def batch_update_layers(sid:str,payload:dict):
        """Fast lightweight batch update for visibility, role/type, object_group, mirror_x/z, or foliage updates (no GLB rebuild)."""
        try:
            with lock:
                doc=load(sid)
                ids=set(payload.get('ids') or [])
                patch=payload.get('patch') if isinstance(payload.get('patch'),dict) else {}
                fol_ids=set(payload.get('foliage_ids') or [])
                active_lv=get_level(doc)
                updated_count=0
                if ids and patch:
                    if active_lv.get('is_main'):
                        for idx,item in enumerate(doc['items']):
                            if item['id'] not in ids:continue
                            merged=dict(item)
                            if 'visible' in patch:merged['visible']=bool(patch['visible'])
                            if 'role' in patch:
                                new_role=str(patch['role'] or '').strip().lower()
                                if _is_valid_role(new_role):
                                    merged['role']=new_role
                                    merged['object_group']=clean_object_group(new_role,patch.get('object_group',''))
                            if 'object_group' in patch and 'role' not in patch:
                                merged['object_group']=clean_object_group(merged['role'],patch['object_group'])
                            if 'name' in patch and str(patch['name']).strip():
                                merged['name']=str(patch['name']).strip()[:160]
                            if 'mirror_x' in patch:merged['mirror_x']=bool(patch['mirror_x'])
                            if 'mirror_z' in patch:merged['mirror_z']=bool(patch['mirror_z'])
                            if 'cast_shadow' in patch:merged['cast_shadow']=bool(patch['cast_shadow'])
                            if 'rotation_deg' in patch:merged['rotation_deg']=float(patch['rotation_deg'])
                            if 'rotation_delta' in patch:merged['rotation_deg']=float(item.get('rotation_deg',0))+float(patch['rotation_delta'])
                            cleaned=clean_layer_item(merged,item)
                            doc['items'][idx]=cleaned
                            if 'name' in patch:sync_item_name_meta(cleaned,item)
                            updated_count+=1
                    else:
                        main_by_id={i['id']:i for i in doc['items']}
                        for inst in active_lv.get('instances') or []:
                            if inst['id'] not in ids:continue
                            src=main_by_id.get(inst.get('source_id'))
                            if not src:continue
                            ov=dict(inst.get('overrides') or {})
                            cur={**src,**ov,'id':inst['id'],'source_id':src['id'],'object_id':src['object_id']}
                            merged=dict(cur)
                            if 'visible' in patch:merged['visible']=bool(patch['visible'])
                            if 'role' in patch:
                                new_role=str(patch['role'] or '').strip().lower()
                                if _is_valid_role(new_role):
                                    merged['role']=new_role
                                    merged['object_group']=clean_object_group(new_role,patch.get('object_group',''))
                            if 'object_group' in patch and 'role' not in patch:
                                merged['object_group']=clean_object_group(merged['role'],patch['object_group'])
                            if 'name' in patch and str(patch['name']).strip():
                                merged['name']=str(patch['name']).strip()[:160]
                            if 'mirror_x' in patch:merged['mirror_x']=bool(patch['mirror_x'])
                            if 'mirror_z' in patch:merged['mirror_z']=bool(patch['mirror_z'])
                            if 'cast_shadow' in patch:merged['cast_shadow']=bool(patch['cast_shadow'])
                            if 'rotation_deg' in patch:merged['rotation_deg']=float(patch['rotation_deg'])
                            if 'rotation_delta' in patch:merged['rotation_deg']=float(cur.get('rotation_deg',0))+float(patch['rotation_delta'])
                            cleaned=clean_layer_item(merged,cur)
                            for key in ('visible','role','object_group','name','mirror_x','mirror_z','rotation_deg'):
                                if cleaned.get(key)==src.get(key):ov.pop(key,None)
                                else:ov[key]=cleaned[key]
                            if 'cast_shadow' in patch:
                                casts=cleaned.get('cast_shadow',True) is not False
                                if casts==(src.get('cast_shadow',True) is not False):ov.pop('cast_shadow',None)
                                else:ov['cast_shadow']=casts
                            inst['overrides']=ov
                            updated_count+=1
                fol_updated=0
                if fol_ids and ('foliage_visible' in payload or 'foliage_group' in payload):
                    for g in doc.get('foliage') or []:
                        if g['id'] in fol_ids:
                            if 'foliage_visible' in payload:g['visible']=bool(payload['foliage_visible'])
                            if 'foliage_group' in payload:g['object_group']=clean_object_group('foliage',payload['foliage_group'])
                            fol_updated+=1
                    if fol_updated:
                        doc['foliage_edits']=int(doc.get('foliage_edits',0))+1
                if updated_count or fol_updated:
                    doc['revision']+=1
                    write(root/sid/'scene.json',doc)
                return {'id':doc['id'],'revision':doc['revision'],'updated':updated_count,'foliage_updated':fol_updated}
        except (ValueError,TypeError,KeyError) as e:fail(e)

    @app.post('/api/imported-scenes/{sid}/layers/batch-rename')
    def batch_rename_layers(sid:str,payload:dict):
        """Rename multiple scene objects and/or foliage layers in one atomic write (fast, no GLB rebuild)."""
        try:
            with lock:
                doc=load(sid)
                raw_renames=payload.get('renames') or []
                raw_fol=payload.get('foliage_renames') or []
                rename_map={str(r['id']):str(r['name']).strip()[:160] for r in raw_renames if isinstance(r,dict) and r.get('id') and str(r.get('name') or '').strip()}
                fol_map={str(r['id']):str(r['name']).strip()[:160] for r in raw_fol if isinstance(r,dict) and r.get('id') and str(r.get('name') or '').strip()}
                active_lv=get_level(doc)
                renamed=0
                fol_renamed=0
                if rename_map:
                    if active_lv.get('is_main'):
                        for idx,item in enumerate(doc['items']):
                            new_name=rename_map.get(item['id'])
                            if not new_name or new_name==item.get('name'):continue
                            old_item=dict(item)
                            item['name']=new_name
                            sync_item_name_meta(item,old_item)
                            renamed+=1
                    else:
                        main_by_id={i['id']:i for i in doc['items']}
                        for inst in active_lv.get('instances') or []:
                            new_name=rename_map.get(inst['id'])
                            if not new_name:continue
                            src=main_by_id.get(inst.get('source_id'))
                            if not src:continue
                            ov=dict(inst.get('overrides') or {})
                            if new_name==src.get('name'):ov.pop('name',None)
                            else:ov['name']=new_name
                            inst['overrides']=ov
                            renamed+=1
                if fol_map:
                    for g in doc.get('foliage') or []:
                        new_name=fol_map.get(g['id'])
                        if not new_name or new_name==g.get('name'):continue
                        g['name']=new_name
                        fol_renamed+=1
                    if fol_renamed:
                        doc['foliage_edits']=int(doc.get('foliage_edits',0))+1
                if renamed or fol_renamed:
                    doc['revision']+=1
                    write(root/sid/'scene.json',doc)
                return {'id':doc['id'],'revision':doc['revision'],'renamed':renamed,'foliage_renamed':fol_renamed}
        except (ValueError,TypeError,KeyError) as e:fail(e)

    @app.post('/api/imported-scenes/{sid}/layers/duplicate')
    def duplicate_layers(sid:str,payload:dict):
        """Duplicate one or more scene layers with a small position offset (fast, no GLB rebuild)."""
        try:
            with lock:
                doc=load(sid)
                ids=list(payload.get('ids') or [])
                off=payload.get('offset') or [3.0,0.0,3.0]
                is_instance=bool(payload.get('instance'))
                if not isinstance(off,list) or len(off)!=3:off=[3.0,0.0,3.0]
                dx,dy,dz=float(off[0]),float(off[1]),float(off[2])
                active_lv=get_level(doc)
                created=[]
                for lid in ids:
                    if active_lv.get('is_main'):
                        src=next((i for i in doc['items'] if i['id']==lid),None)
                        if src is None:continue
                        dup=json.loads(json.dumps(src))
                        dup['id']=uid()
                        suffix=' (Instance)' if is_instance else ' (Copy)'
                        dup['name']=(str(src.get('name') or 'Object')+suffix)[:160]
                        if is_instance:
                            dup['instance_of']=src.get('instance_of') or src['id']
                            dup['is_instance']=True
                        else:
                            dup.pop('instance_of',None)
                            dup.pop('is_instance',None)
                        p=list(src.get('position') or [0,0,0])
                        dup['position']=[float(p[0])+dx,float(p[1])+dy,float(p[2])+dz]
                        doc['items'].append(dup)
                        created.append({**dup,'object':{'id':dup['object_id'],**(meta_for(dup['object_id']) or {})}})
                    else:
                        inst=next((x for x in active_lv.get('instances') or [] if x['id']==lid),None)
                        if inst is None:continue
                        src=next((i for i in doc['items'] if i['id']==inst.get('source_id')),None)
                        if src is None:continue
                        ov=json.loads(json.dumps(inst.get('overrides') or {}))
                        p=list(ov.get('position',src.get('position') or [0,0,0]))
                        ov['position']=[float(p[0])+dx,float(p[1])+dy,float(p[2])+dz]
                        suffix=' (Instance)' if is_instance else ' (Copy)'
                        ov['name']=(str(ov.get('name',src.get('name') or 'Object'))+suffix)[:160]
                        new_inst={'id':uid(),'source_id':src['id'],'object_id':src['object_id'],'overrides':ov}
                        if is_instance:new_inst['is_instance']=True
                        active_lv.setdefault('instances',[]).append(new_inst)
                        merged={**src,**ov,'id':new_inst['id'],'source_id':src['id'],'object_id':src['object_id']}
                        if is_instance:
                            merged['instance_of']=src['id']
                            merged['is_instance']=True
                        created.append({**merged,'object':{'id':src['object_id'],**(meta_for(src['object_id']) or {})}})
                if not created:raise ValueError('No matching objects found to duplicate.')
                doc['revision']+=1
                write(root/sid/'scene.json',doc)
                return {'id':doc['id'],'revision':doc['revision'],'created':created}
        except (ValueError,TypeError,KeyError) as e:fail(e)

    @app.post('/api/imported-scenes/{sid}/layers/make-unique')
    def make_layers_unique(sid:str,payload:dict):
        """Make unique: a layer that shares its object with other layers (a linked instance, or a copy)
        gets its own copy of that object, so editing its geometry or materials no longer changes the others."""
        import shutil
        try:
            with lock:
                doc=load(sid)
                if not get_level(doc).get('is_main'):raise ValueError('Make unique works on the main level.')
                ids=list(payload.get('ids') or [])
                users={}
                for i in doc['items']:users[i['object_id']]=users.get(i['object_id'],0)+1
                updated=[]
                for lid in ids:
                    item=next((i for i in doc['items'] if i['id']==lid),None)
                    if item is None:continue
                    oid=item['object_id']
                    if users.get(oid,0)>1 and (objects/oid).is_dir():
                        new=uid()
                        while (objects/new).exists():new=uid()
                        shutil.copytree(objects/oid,objects/new,ignore=shutil.ignore_patterns('.edit-backup'))
                        users[oid]-=1;users[new]=1;item['object_id']=new
                    item.pop('instance_of',None);item.pop('is_instance',None)
                    updated.append({'id':lid,'object_id':item['object_id'],'object':{'id':item['object_id'],**(meta_for(item['object_id']) or {})}})
                if not updated:raise ValueError('No matching objects found to make unique.')
                doc['revision']+=1
                write(root/sid/'scene.json',doc)
                return {'id':doc['id'],'revision':doc['revision'],'updated':updated}
        except (ValueError,TypeError,KeyError,OSError) as e:fail(e)

    @app.post('/api/imported-scenes/{sid}/layers/batch-delete')
    def batch_delete_layers(sid:str,payload:dict):
        """Delete multiple layers and/or foliage groups in one atomic operation, moving all into session trash."""
        try:
            from app import session_trash as ST
            with lock:
                doc=load(sid)
                ids=set(payload.get('ids') or [])
                fol_ids=set(payload.get('foliage_ids') or [])
                active_lv=get_level(doc)
                trash_ids=[]
                if ids:
                    if active_lv.get('is_main'):
                        kept=[]
                        for idx,item in enumerate(doc['items']):
                            if item['id'] not in ids:
                                kept.append(item)
                                continue
                            removed_lv_insts=[]
                            for lv in ensure_levels(doc):
                                if not lv.get('is_main'):
                                    lv_kept=[]
                                    for x in lv.get('instances') or []:
                                        if x.get('source_id')==item['id']:removed_lv_insts.append({'level_id':lv['id'],'instance':x})
                                        else:lv_kept.append(x)
                                    lv['instances']=lv_kept
                            rec=ST.push_entry(work,{'kind':'scene_layer','scene_id':sid,'level_id':'main','name':item.get('name') or item['id'],'index':idx,'item':item,'level_instances':removed_lv_insts})
                            trash_ids.append(rec['id'])
                        doc['items']=kept
                    else:
                        kept=[]
                        for idx,inst in enumerate(active_lv.get('instances') or []):
                            if inst['id'] not in ids:
                                kept.append(inst)
                                continue
                            rec=ST.push_entry(work,{'kind':'scene_level_instance','scene_id':sid,'level_id':active_lv['id'],'name':inst.get('name') or inst['id'],'index':idx,'item':inst})
                            trash_ids.append(rec['id'])
                        active_lv['instances']=kept
                if fol_ids:
                    groups=doc.get('foliage') or []
                    f_kept=[]
                    for idx,g in enumerate(groups):
                        if g['id'] in fol_ids:
                            rec=ST.push_entry(work,{'kind':'scene_foliage','scene_id':sid,'name':g.get('name') or g['id'],'index':idx,'item':g})
                            trash_ids.append(rec['id'])
                        else:
                            f_kept.append(g)
                    doc['foliage']=f_kept
                    doc['foliage_edits']=int(doc.get('foliage_edits',0))+1
                if not trash_ids:raise ValueError('No matching objects found to delete.')
                doc['revision']+=1
                write(root/sid/'scene.json',doc)
                res=response(doc)
                res['trash_entry_ids']=trash_ids
                return res
        except (ValueError,TypeError,KeyError) as e:fail(e)

    @app.post('/api/imported-scenes/{sid}/layers/restore')
    def restore_layer(sid:str,payload:dict=None):
        """Restore the most recently deleted object (or specific trash entry/entries) back into this scene."""
        try:
            from app import session_trash as ST
            payload=payload if isinstance(payload,dict) else {}
            with lock:
                doc=load(sid)
                req_ids=payload.get('entry_ids')
                if isinstance(req_ids,list) and req_ids:
                    targets=[str(x) for x in req_ids if x]
                elif payload.get('entry_id'):
                    targets=[str(payload.get('entry_id'))]
                else:
                    targets=[None]
                restored_list=[]
                for entry_id in targets:
                    entry=ST.pop_entry(work,scene_id=sid,entry_id=entry_id,kinds=('scene_layer','scene_level_instance','scene_foliage'))
                    if entry is None and not entry_id:
                        # Fallback for objects deleted before session-trash was introduced (stored in scene.json)
                        rem_items=doc.get('removed_items') or []
                        rem_fol=doc.get('removed_foliage') or []
                        if rem_items:
                            it=rem_items.pop()
                            doc['removed_items']=rem_items
                            entry={'kind':'scene_layer','scene_id':sid,'level_id':'main','name':it.get('name') or it.get('id'),'index':len(doc['items']),'item':it,'level_instances':[]}
                        elif rem_fol:
                            fg=rem_fol.pop()
                            doc['removed_foliage']=rem_fol
                            entry={'kind':'scene_foliage','scene_id':sid,'name':fg.get('name') or fg.get('id'),'index':len(doc.get('foliage') or []),'item':fg}
                    if entry is None:
                        continue
                    kind=entry.get('kind')
                    restored_item=entry.get('item')
                    if not isinstance(restored_item,dict):
                        continue
                    if kind=='scene_layer':
                        oid=restored_item.get('object_id')
                        if not oid or not meta_for(oid):
                            raise ValueError(f"Object files for “{entry.get('name') or oid}” are no longer on disk.")
                        if not any(i.get('id')==restored_item.get('id') for i in doc['items']):
                            pos=entry.get('index')
                            if isinstance(pos,int) and 0<=pos<=len(doc['items']):
                                doc['items'].insert(pos,restored_item)
                            else:
                                doc['items'].append(restored_item)
                        for lv_rec in entry.get('level_instances') or []:
                            lv=next((x for x in ensure_levels(doc) if x['id']==lv_rec.get('level_id')),None)
                            inst=lv_rec.get('instance')
                            if lv and isinstance(inst,dict) and not any(x.get('id')==inst.get('id') for x in (lv.get('instances') or [])):
                                lv.setdefault('instances',[]).append(inst)
                    elif kind=='scene_level_instance':
                        lv=next((x for x in ensure_levels(doc) if x['id']==entry.get('level_id')),None)
                        if lv is None:
                            raise ValueError('The level this object belonged to no longer exists.')
                        insts=lv.setdefault('instances',[])
                        if not any(x.get('id')==restored_item.get('id') for x in insts):
                            pos=entry.get('index')
                            if isinstance(pos,int) and 0<=pos<=len(insts):
                                insts.insert(pos,restored_item)
                            else:
                                insts.append(restored_item)
                    elif kind=='scene_foliage':
                        oid=restored_item.get('object_id')
                        if not oid or not meta_for(oid):
                            raise ValueError(f"Foliage files for “{entry.get('name') or oid}” are no longer on disk.")
                        groups=doc.setdefault('foliage',[])
                        if not any(g.get('id')==restored_item.get('id') for g in groups):
                            pos=entry.get('index')
                            if isinstance(pos,int) and 0<=pos<=len(groups):
                                groups.insert(pos,restored_item)
                            else:
                                groups.append(restored_item)
                        doc['foliage_edits']=int(doc.get('foliage_edits',0))+1
                    else:
                        raise ValueError('Unsupported deleted object type.')
                    restored_list.append({'id':restored_item.get('id'),'name':entry.get('name') or restored_item.get('name') or 'Object','kind':kind})
                if not restored_list:
                    raise ValueError('No deleted objects left to restore in this scene.')
                doc['revision']+=1;write(root/sid/'scene.json',doc)
                res=response(doc)
                res['restored']=restored_list[-1]
                res['restored_items']=restored_list
                return res
        except ValueError as e:fail(e)

    @app.post('/api/imported-scenes/{sid}/layers/{lid}')
    def update_layer(sid:str,lid:str,payload:dict):
        """Commit transform, visibility, role, name or material overrides for a single object only."""
        try:
            with lock:
                doc=load(sid)
                if 'revision' in payload:check_revision(doc,payload)
                active_lv=get_level(doc)
                if active_lv.get('is_main'):
                    idx=next((i for i,item in enumerate(doc['items']) if item['id']==lid),None)
                    if idx is None:raise ValueError('Scene object not found.')
                    original=doc['items'][idx];updated=clean_layer_item(payload,original);sync_item_name_meta(updated,original)
                    doc['items'][idx]=updated;doc['revision']=doc['revision']+1;write(root/sid/'scene.json',doc)
                    return {'id':doc['id'],'revision':doc['revision'],'item':updated}
                inst=next((x for x in active_lv.get('instances') or [] if x['id']==lid),None)
                if inst is None:raise ValueError('Level instance not found.')
                src=next((i for i in doc['items'] if i['id']==inst.get('source_id')),None)
                if src is None:raise ValueError('Source object in Main level not found.')
                current_merged={**src,**(inst.get('overrides') or {}),'id':inst['id'],'source_id':src['id'],'object_id':src['object_id']}
                updated=clean_layer_item(payload,current_merged)
                ov=dict(inst.get('overrides') or {})
                for key in ('name','role','object_group','visible','position','rotation_deg','rotation_x_deg','rotation_z_deg','scale','mirror_x','mirror_z','material_override'):
                    if key in payload:
                        if updated.get(key)==src.get(key):ov.pop(key,None)
                        else:ov[key]=updated[key]
                inst['overrides']=ov
                doc['revision']=doc['revision']+1;write(root/sid/'scene.json',doc)
                return {'id':doc['id'],'revision':doc['revision'],'item':{**src,**ov,'id':inst['id'],'source_id':src['id'],'object_id':src['object_id']}}
        except (ValueError,TypeError,KeyError) as e:fail(e)

    @app.post('/api/imported-scenes/{sid}/levels')
    def create_level(sid:str,payload:dict):
        try:
            with lock:
                doc=load(sid);check_revision(doc,payload)
                levels=ensure_levels(doc);cur_lv=get_level(doc)
                name=str(payload.get('name') or '').strip()[:80] or f'Level {len(levels)}'
                src_layer_ids=set(payload.get('source_layer_ids') or [])
                src_foliage_ids=payload.get('source_foliage_ids')
                cur_items=resolve_level_items(doc,cur_lv)
                main_by_id={i['id']:i for i in doc.get('items') or []}
                instances=[]
                for it in cur_items:
                    if it['id'] not in src_layer_ids:continue
                    main_id=it.get('source_id') or it['id']
                    src=main_by_id.get(main_id)
                    if src is None:continue
                    ov={}
                    for key in ('name','role','object_group','visible','position','rotation_deg','rotation_x_deg','rotation_z_deg','scale','material_override'):
                        if it.get(key)!=src.get(key):ov[key]=it[key]
                    if (it.get('cast_shadow',True) is not False)!=(src.get('cast_shadow',True) is not False):ov['cast_shadow']=it.get('cast_shadow',True) is not False
                    instances.append({'id':uid(),'source_id':main_id,'object_id':src['object_id'],'overrides':ov})
                if src_foliage_ids is None:
                    fmap={}
                else:
                    wanted_f=set(src_foliage_ids)
                    fmap={g['id']:{'visible':bool(g.get('visible',True))} for g in (doc.get('foliage') or []) if g['id'] in wanted_f}
                lighting=clean_level_lighting(payload.get('lighting') or cur_lv.get('lighting'))
                new_lv={'id':uid(),'name':name,'is_main':False,'lighting':lighting,'instances':instances,'foliage_ids':fmap}
                levels.append(new_lv)
                doc['active_level']=new_lv['id']
                doc['revision']=doc['revision']+1;write(root/sid/'scene.json',doc)
                return response(doc)
        except (ValueError,TypeError,KeyError) as e:fail(e)

    @app.post('/api/imported-scenes/{sid}/levels/{lvid}/activate')
    def activate_level(sid:str,lvid:str,payload:dict):
        try:
            with lock:
                doc=load(sid)
                levels=ensure_levels(doc)
                if not any(lv['id']==lvid for lv in levels):raise ValueError('Level not found.')
                doc['active_level']=lvid
                write(root/sid/'scene.json',doc)
                return response(doc)
        except ValueError as e:fail(e)

    @app.post('/api/imported-scenes/{sid}/levels/{lvid}/settings')
    def update_level_settings(sid:str,lvid:str,payload:dict):
        try:
            with lock:
                doc=load(sid);check_revision(doc,payload)
                levels=ensure_levels(doc)
                lv=next((x for x in levels if x['id']==lvid),None)
                if lv is None:raise ValueError('Level not found.')
                if 'name' in payload and str(payload['name']).strip():
                    lv['name']=str(payload['name']).strip()[:80]
                if 'lighting' in payload:
                    lv['lighting']=clean_level_lighting(payload['lighting'])
                doc['revision']=doc['revision']+1;write(root/sid/'scene.json',doc)
                return response(doc)
        except (ValueError,TypeError,KeyError) as e:fail(e)

    @app.post('/api/imported-scenes/{sid}/levels/{lvid}/delete')
    def delete_level(sid:str,lvid:str,payload:dict):
        try:
            with lock:
                doc=load(sid);check_revision(doc,payload)
                levels=ensure_levels(doc)
                lv=next((x for x in levels if x['id']==lvid),None)
                if lv is None:raise ValueError('Level not found.')
                if lv.get('is_main') or lv['id']=='main':raise ValueError('The Main level cannot be deleted.')
                doc['levels']=[x for x in levels if x['id']!=lvid]
                if doc.get('active_level')==lvid:doc['active_level']='main'
                doc['revision']=doc['revision']+1;write(root/sid/'scene.json',doc)
                return response(doc)
        except ValueError as e:fail(e)

    @app.post('/api/imported-scenes/{sid}/interior')
    def update_interior(sid:str,payload:dict):
        """Saves the interior setup: lights, doors, movable objects and seats with their keys."""
        from app.interior import clean_interior
        try:
            with lock:
                doc=load(sid);check_revision(doc,payload)
                doc['interior']=clean_interior(payload.get('interior'))
                doc['revision']=doc['revision']+1;write(root/sid/'scene.json',doc)
                return {'id':doc['id'],'revision':doc['revision'],'interior':doc['interior']}
        except (ValueError,TypeError,KeyError) as e:fail(e)

    @app.post('/api/imported-scenes/{sid}/walk-start')
    def update_walk_start(sid:str,payload:dict):
        """Saves the walk simulation's start point (3D tab): position (height at least 0) and facing."""
        try:
            with lock:
                doc=load(sid);check_revision(doc,payload)
                doc['walk_start']=clean_walk_start(payload.get('walk_start'))
                doc['revision']=doc['revision']+1;write(root/sid/'scene.json',doc)
                return {'id':doc['id'],'revision':doc['revision'],'walk_start':doc['walk_start']}
        except (ValueError,TypeError,KeyError) as e:fail(e)

    @app.post('/api/imported-scenes/{sid}/character')
    def update_character(sid:str,payload:dict):
        """Saves the scene's character & animation indicator configuration, clips, and key maps."""
        try:
            with lock:
                doc=load(sid);check_revision(doc,payload)
                ch=payload.get('character')
                if ch is not None:
                    if not isinstance(ch,dict):raise ValueError('Character setup must be an object.')
                    encoded=json.dumps(ch)
                    if len(encoded)>4_000_000:raise ValueError('Character setup exceeds maximum size.')
                    doc['character']=json.loads(encoded)
                else:
                    doc.pop('character',None)
                doc['revision']=doc['revision']+1;write(root/sid/'scene.json',doc)
                return {'id':doc['id'],'revision':doc['revision'],'character':doc.get('character')}
        except (ValueError,TypeError,KeyError) as e:fail(e)

    client_types_file=Path(work)/'client-object-types.json'
    def _load_system_client_types():
        try:
            if not client_types_file.exists():return []
            raw=json.loads(client_types_file.read_text(encoding='utf-8'))
            lst=raw.get('client_types') if isinstance(raw,dict) else []
            return [x for x in (_normalize_client_type(t,'system') for t in (lst if isinstance(lst,list) else [])) if x]
        except (OSError,ValueError,TypeError):
            return []
    def _save_system_client_types(lst):
        client_types_file.parent.mkdir(parents=True,exist_ok=True)
        write(client_types_file,{'client_types':lst})

    @app.get('/api/client-object-types')
    def get_client_object_types():
        return {'client_types':_load_system_client_types()}

    @app.post('/api/client-object-types')
    def save_client_object_type(payload:dict):
        item=_normalize_client_type(payload,'system')
        if not item:raise HTTPException(400,'Enter a valid client type name that does not conflict with a System type.')
        with lock:
            merged=_merge_client_types(_load_system_client_types(),item)
            _save_system_client_types(merged)
            return {'ok':True,'item':item,'client_types':merged}

    @app.delete('/api/client-object-types/{type_id}')
    def delete_client_object_type(type_id:str):
        tid=_slug_type_id(type_id)
        with lock:
            filtered=[t for t in _load_system_client_types() if t.get('id')!=tid]
            _save_system_client_types(filtered)
            return {'ok':True,'client_types':filtered}

    @app.post('/api/imported-scenes/{sid}/client-types')
    def save_scene_client_type(sid:str,payload:dict):
        item=_normalize_client_type(payload,'project')
        if not item:raise HTTPException(400,'Enter a valid client type name that does not conflict with a System type.')
        try:
            with lock:
                doc=load(sid)
                existing=[x for x in (_normalize_client_type(t,'project') for t in (doc.get('client_types') or [])) if x]
                merged=_merge_client_types(existing,item)
                doc['client_types']=merged
                doc['revision']=doc['revision']+1;write(root/sid/'scene.json',doc)
                return {'ok':True,'item':item,'client_types':merged,'revision':doc['revision']}
        except (ValueError,TypeError,KeyError) as e:fail(e)

    @app.delete('/api/imported-scenes/{sid}/client-types/{type_id}')
    def delete_scene_client_type(sid:str,type_id:str):
        tid=_slug_type_id(type_id)
        try:
            with lock:
                doc=load(sid)
                existing=[x for x in (_normalize_client_type(t,'project') for t in (doc.get('client_types') or [])) if x]
                filtered=[t for t in existing if t.get('id')!=tid]
                doc['client_types']=filtered
                doc['revision']=doc['revision']+1;write(root/sid/'scene.json',doc)
                return {'ok':True,'client_types':filtered,'revision':doc['revision']}
        except (ValueError,TypeError,KeyError) as e:fail(e)

    @app.post('/api/imported-scenes/{sid}')
    def update(sid:str,payload:dict):
        try:
            with lock:
                doc=load(sid);check_revision(doc,payload);known={i['id']:i for i in doc['items']};items=payload.get('items',doc['items'])
                if not isinstance(items,list) or len(items)!=len(known) or {i.get('id') for i in items}!=set(known):raise ValueError('Scene layer identities cannot be replaced. Hide layers to exclude them.')
                clean=[clean_layer_item(it,known[it['id']]) for it in items]
                for item in clean:sync_item_name_meta(item,known[item['id']])
                doc.update(items=clean,name=str(payload.get('name') or doc['name'])[:160],revision=doc['revision']+1);write(root/sid/'scene.json',doc);return response(doc)
        except (ValueError,TypeError,KeyError) as e:fail(e)

    def purge(identity,doc):
        """Removes a scene for good: its folder, the objects only it owns, and its plan."""
        # Only remove object folders owned by this scene. Keep any object still
        # referenced by another live imported scene.
        owned={i.get('object_id') for i in doc.get('items',[])}
        owned.update(g.get('object_id') for g in doc.get('foliage',[]))
        referenced=set()
        for scene_file in root.glob('*/scene.json'):
            if scene_file.parent.name==identity:continue
            try:other=json.loads(scene_file.read_text())
            except (OSError,ValueError):continue
            if other.get('deleted'):continue
            referenced.update(i.get('object_id') for i in other.get('items',[]))
            referenced.update(g.get('object_id') for g in other.get('foliage',[]))
        for oid in owned-referenced:
            if not re.fullmatch(r'[0-9a-f]{12}',str(oid or '')):continue
            folder=objects/oid
            if folder.is_dir():
                try:meta=json.loads((folder/'meta.json').read_text())
                except (OSError,ValueError):meta={}
                if meta.get('scene_only')==identity or meta.get('from_scene')==identity:
                    shutil.rmtree(folder)
        # Remove this scene's plan image, picture, scatter data and metadata.
        plans=Path(work)/'scene-plans';plan_file=plans/(identity+'.json')
        if plan_file.exists():
            try:plan=json.loads(plan_file.read_text())
            except (OSError,ValueError):plan={}
            mask=str(plan.get('mask') or '')
            if re.fullmatch(r'[0-9a-f]{12}',mask):
                image=mem.delete_image(mask) if hasattr(mem,'delete_image') else None
                if image:
                    image_path=Path(image)
                    if image_path.is_file():image_path.unlink()
                artifact=mem.delete_artifact('scatter_'+mask) if hasattr(mem,'delete_artifact') else None
                if artifact:
                    artifact_path=Path(artifact)
                    if artifact_path.is_file():artifact_path.unlink()
                (plans/(mask+'-mask.png')).unlink(missing_ok=True)
                (plans/(mask+'-picture.jpg')).unlink(missing_ok=True)
            plan_file.unlink(missing_ok=True)
        from app import baked_ert as BE
        for oid in owned|{i.get('object_id') for i in doc.get('removed_items',[])}:BE.delete_building(work,oid)
        shutil.rmtree(root/identity)

    @app.post('/api/imported-scenes/{sid}/delete')
    def delete_scene(sid:str,payload:dict):
        try:
            with lock:
                identity=safe(sid);doc=load(identity);check_revision(doc,payload)
                # the baked light files (Baked ERT) of the scene's buildings go with the scene
                from app import baked_ert as BE
                for oid in {i.get('object_id') for i in doc.get('items',[])+doc.get('removed_items',[])}:BE.delete_building(work,oid)
                if payload.get('delete_files'):
                    purge(identity,doc)
                    return {'deleted':identity,'recoverable':False,'files_deleted':True}
                doc['deleted']=True;doc['deleted_at']=time.time();doc['revision']+=1
                write(root/identity/'scene.json',doc)
                return {'deleted':identity,'recoverable':True,'files_deleted':False}
        except (ValueError,OSError) as e:fail(e)

    app.state.purge_imported_scene=lambda sid:purge(safe(sid),json.loads((root/safe(sid)/'scene.json').read_text()))

    @app.post('/api/imported-scenes/{sid}/restore')
    def restore_scene(sid:str):
        with lock:
            path=root/safe(sid)/'scene.json'
            if not path.exists():raise HTTPException(404,'Scene not found.')
            doc=json.loads(path.read_text())
            if doc.get('deleted'):
                doc['deleted']=False;doc['revision']+=1;write(path,doc)
            return response(doc)

    @app.post('/api/imported-scenes/{sid}/layers/{lid}/delete')
    def delete_layer(sid:str,lid:str,payload:dict):
        try:
            from app import session_trash as ST
            with lock:
                doc=load(sid);check_revision(doc,payload)
                active_lv=get_level(doc)
                if not active_lv.get('is_main'):
                    insts=active_lv.get('instances') or []
                    idx=next((k for k,x in enumerate(insts) if x['id']==lid),None)
                    if idx is None:raise ValueError('Level instance not found.')
                    inst=insts[idx]
                    src_item=next((i for i in doc.get('items') or [] if i['id']==inst.get('source_id')),None)
                    trash_rec=ST.push_entry(work,{
                        'kind':'scene_level_instance','scene_id':sid,'level_id':active_lv['id'],
                        'name':inst.get('name') or (src_item.get('name') if src_item else lid),
                        'index':idx,'item':inst,
                    })
                    active_lv['instances']=[x for x in insts if x['id']!=lid]
                    doc['revision']+=1;write(root/sid/'scene.json',doc)
                    res=response(doc);res['trash_entry_id']=trash_rec['id'];return res
                idx=next((k for k,i in enumerate(doc['items']) if i['id']==lid),None)
                if idx is None:raise ValueError('Scene object not found.')
                item=doc['items'][idx]
                removed_lv_insts=[]
                for lv in ensure_levels(doc):
                    if not lv.get('is_main'):
                        kept=[]
                        for x in lv.get('instances') or []:
                            if x.get('source_id')==lid:
                                removed_lv_insts.append({'level_id':lv['id'],'instance':x})
                            else:
                                kept.append(x)
                        lv['instances']=kept
                trash_rec=ST.push_entry(work,{
                    'kind':'scene_layer','scene_id':sid,'level_id':'main',
                    'name':item.get('name') or lid,'index':idx,'item':item,
                    'level_instances':removed_lv_insts,
                })
                doc['items']=[i for i in doc['items'] if i['id']!=lid]
                doc['revision']+=1;write(root/sid/'scene.json',doc)
                res=response(doc);res['trash_entry_id']=trash_rec['id'];return res
        except ValueError as e:fail(e)

    import_jobs={}

    def import_plants(sid,upload_id,scale,object_group=''):
        """Foliage: every plant of the file where it stands, one library plant per kind (app/scene_foliage.py)."""
        from app import model_uploads as uploads,scene_foliage as SF
        filename=uploads.info(work,upload_id)['name'];suffix=Path(filename).suffix.lower()
        if suffix not in ('.glb','.obj','.fbx'):raise ValueError('Choose a GLB, OBJ or FBX file for foliage import.')
        iid=uid();folder=root/sid/'imports'/iid;folder.mkdir(parents=True);source=folder/('source'+suffix);uploads.consume(work,upload_id,source)
        doc=load(sid);origin=doc['origin'] if doc['origin'] is not None else [0,0,0]
        fg=clean_object_group('foliage',object_group)
        groups,plants=SF.import_foliage(source,suffix,scale,origin,objects,sid,Path(filename).name,folder)
        for g in groups:
            g['object_group']=fg
            mpath=objects/g['object_id']/'meta.json'
            if mpath.exists():
                mdata=json.loads(mpath.read_text());mdata['object_group']=fg;write(mpath,mdata)
        for p in plants:
            p['object_group']=fg
        with lock:
            doc=load(sid);doc.setdefault('foliage',[]).extend(groups);doc.update(origin=origin,revision=doc['revision']+1,foliage_edits=int(doc.get('foliage_edits',0))+1);write(root/sid/'scene.json',doc)
        return {'foliage':True,'scene':response(doc),'plants':plants,'groups':[{k:v for k,v in g.items() if k!='instances'}|{'count':len(g['instances'])} for g in groups]}

    @app.post('/api/imported-scenes/{sid}/foliage/{fid}')
    def update_foliage(sid:str,fid:str,payload:dict):
        """Show or hide, rename, or remove ({remove:true}) a group of plants imported into the scene."""
        try:
            from app import session_trash as ST
            with lock:
                doc=load(sid);check_revision(doc,payload);groups=doc.get('foliage') or []
                idx=next((k for k,g in enumerate(groups) if g['id']==fid),None)
                if idx is None:raise ValueError('Plant group not found.')
                group=groups[idx]
                trash_rec=None
                if payload.get('remove'):
                    trash_rec=ST.push_entry(work,{'kind':'scene_foliage','scene_id':sid,'name':group.get('name') or fid,'index':idx,'item':group})
                    doc['foliage']=[g for g in groups if g['id']!=fid]
                else:
                    if 'visible' in payload:group['visible']=bool(payload['visible'])
                    if payload.get('name'):group['name']=str(payload['name']).strip()[:160] or group['name']
                    if 'object_group' in payload:group['object_group']=clean_object_group('foliage',payload.get('object_group'))
                    if 'material_override' in payload:
                        ov=payload.get('material_override') or {}
                        if not isinstance(ov,dict):raise ValueError('Material override settings must be an object.')
                        clean_ov={'enabled':bool(ov.get('enabled',False))}
                        for prop,default_v in (('specular',.5),('roughness',.5),('metalness',0.0)):
                            st=ov.get(prop) if isinstance(ov.get(prop),dict) else {}
                            v=float(st.get('value',default_v))
                            if not math.isfinite(v) or not 0<=v<=1:raise ValueError('Specular, roughness and metalness values must be between 0 and 1.')
                            clean_ov[prop]={'enabled':bool(st.get('enabled',False)),'value':v}
                        group['material_override']=clean_ov
                doc['revision']+=1;doc['foliage_edits']=int(doc.get('foliage_edits',0))+1;write(root/sid/'scene.json',doc)
                res=response(doc)
                if trash_rec is not None:res['trash_entry_id']=trash_rec['id']
                return res
        except ValueError as e:fail(e)

    @app.post('/api/imported-scenes/{sid}/imports/start')
    def start_import(sid:str,upload_id:str=Form(...),role:str=Form('building'),scale:float=Form(1),object_group:str=Form('')):
        """Long FBX conversion runs independently of browser/proxy request timeouts."""
        import asyncio,threading,time
        from app import model_uploads as uploads
        try:
            load(sid);meta=uploads.info(work,upload_id)
            if meta['offset']!=meta['size']:raise ValueError('Finish uploading the model before importing it.')
            if (not _is_valid_role(role) and role!='foliage') or not math.isfinite(scale) or not .0001<=scale<=10000:raise ValueError('Choose an object type and valid scale.')
            # Keep this registry bounded. Completed imports themselves remain on disk.
            if len(import_jobs)>128:
                for key,value in list(import_jobs.items()):
                    if value['state']!='running':import_jobs.pop(key,None)
            identity=uid();job={'id':identity,'scene_id':sid,'state':'running','started':time.time(),'message':('Converting FBX in Blender and finding the plants…' if role=='foliage' else 'Converting FBX in Blender and reading groups…') if meta['name'].lower().endswith('.fbx') else 'Finding the plants and their places…' if role=='foliage' else 'Reading geometry and object groups…'}
            import_jobs[identity]=job
            def run():
                try:
                    result=import_plants(sid,upload_id,scale,object_group) if role=='foliage' else asyncio.run(stage(sid,file=None,upload_id=upload_id,role=role,scale=scale,front='+y'))
                    job.update(state='ready',result=result,message='Ready to review.')
                except Exception as error:
                    job.update(state='error',message=str(getattr(error,'detail',error)))
            threading.Thread(target=run,daemon=True).start()
            return job
        except ValueError as error:fail(error)

    @app.get('/api/imported-scenes/{sid}/imports/jobs/{identity}')
    def import_status(sid:str,identity:str):
        import time
        job=import_jobs.get(identity)
        if job is None or job['scene_id']!=sid:raise HTTPException(404,'Import job not found. Reopen the file after restarting the server.')
        return {**job,'elapsed_s':int(time.time()-job['started'])}

    @app.post('/api/imported-scenes/{sid}/imports')
    async def stage(sid:str,file:UploadFile=File(None),upload_id:str=Form(''),role:str=Form('building'),scale:float=Form(1),front:str=Form('+y')):
        try:
            if not _is_valid_role(role) or not math.isfinite(scale) or not .0001<=scale<=10000 or front not in OB.FRONT_TURN:raise ValueError('Choose an object type, valid scale and front axis.')
            from app import model_uploads as uploads
            if bool(file) == bool(upload_id):raise ValueError('Choose one model file.')
            filename=uploads.info(work,upload_id)['name'] if upload_id else file.filename or ''
            doc=load(sid);suffix=Path(filename).suffix.lower()
            if suffix not in ('.glb','.obj','.fbx','.udatasmith','.zip'):raise ValueError('Choose a GLB, OBJ, FBX, Datasmith or Datasmith ZIP package.')
            if suffix=='.udatasmith':raise ValueError('A Datasmith scene needs its assets folder (for building.udatasmith, building_Assets). Import it from the 3D tab: Import objects… asks for that folder and packs both. Or upload a ZIP holding the .udatasmith file and its _Assets folder.')
            iid=uid();folder=root/sid/'imports'/iid;folder.mkdir(parents=True);source=folder/('source'+suffix)
            if upload_id:uploads.consume(work,upload_id,source)
            else:await uploads.save_file(file,source)
            package_scene=None
            if suffix=='.zip':
                from app.datasmith_bridge import extract_package
                package_scene=extract_package(source,folder/'datasmith-package')
            def prepare():
                source_path=package_scene or source
                source_suffix='.udatasmith' if package_scene else suffix
                is_datasmith=source_suffix=='.udatasmith'
                if is_datasmith:
                    from app.datasmith_bridge import convert as convert_datasmith
                    bridge_glb=folder/'datasmith-level-export.glb'
                    conversion=convert_datasmith(source_path,bridge_glb)
                    from app.datasmith_bridge import publish_native_glb
                    source_path=publish_native_glb(bridge_glb,folder);source_suffix='.glb'
                elif source_suffix=='.fbx':
                    from app.layout_geometry import convert
                    source_path=convert(source_path);source_suffix='.glb'
                if source_suffix=='.glb':
                    document,binary=NG.read(source_path)
                    from app.gltf_buffers import validate_buffers
                    validate_buffers(document,binary);rs=NG.records(document)
                    if not rs:raise ValueError('The file contains no mesh objects.')
                    lo=np.min([r['lo'] for r in rs],0)*scale;hi=np.max([r['hi'] for r in rs],0)*scale
                    origin=doc['origin'] if doc['origin'] is not None else [0,0,0]
                    names=[n.get('name') for n in document.get('nodes',[])]
                    groups={};records=[]
                    for index,r in enumerate(rs):
                        node=document['nodes'][r['node']];label=r['name']
                        if label.lower() in ('world','scene','root'):label=node.get('name','Object')
                        label=label.split('/')[0];kind=role
                        if role=='layout':kind='street' if re.search('road|street',label,re.I) else 'layout' if re.search('ground|site|terrain',label,re.I) else 'building'
                        g=groups.setdefault(label,{'id':'group_'+str(len(groups)+1),'name':label,'role':kind,'part_ids':[]});identity='part_'+str(index);g['part_ids'].append(identity)
                        a=np.asarray(r['lo'])*scale-origin;b=np.asarray(r['hi'])*scale-origin
                        records.append({'id':identity,'node':r['node'],'name':label,'bounds':[a[0],a[2],b[0],b[2]],'base':a[1],'top':b[1]})
                        document['nodes'][r['node']]['name']=identity
                    shift=np.eye(4);shift[:3,:3]*=scale;shift[:3,3]=-np.asarray(origin)
                    for index in document['scenes'][document.get('scene',0)]['nodes']:
                        node=document['nodes'][index];node['matrix']=(shift@NG.matrix(node)).T.reshape(-1).tolist()
                        for key in ('translation','rotation','scale'):node.pop(key,None)
                    NG.write(folder/'preview.glb',document,binary)
                    staged={'id':iid,'scene_id':sid,'revision':doc['revision'],'origin':origin,'filename':Path(filename).name,'parts':records,'groups':list(groups.values()),'format':'datasmith' if is_datasmith else 'glb','native':True,'scale':scale,'datasmith_conversion':conversion if is_datasmith else None,
                            'tree':file_tree(document,names,{r['node']:r['id'] for r in records},Path(filename).stem)}
                    write(folder/'review.json',staged)
                    return {**staged,'model_url':f'/api/imported-scenes/{sid}/imports/{iid}/model','notice':('Datasmith translated using Unreal '+conversion['engine_version']+'. Review imported actors and mesh groups below.' if is_datasmith else 'One selectable object per building. Shared meshes, UVs and complete materials are preserved. Review building names below.')}
                parts=OB._from_fbx(source,preserve_scene=True) if source_suffix=='.fbx' else OB._from_trimesh(source,preserve_scene=True)
                if not parts or sum(len(p['faces']) for p in parts)>5000000:raise ValueError('Use a file with geometry and at most five million triangles.')
                angle=math.radians(OB.FRONT_TURN[front]);c,s=math.cos(angle),math.sin(angle);rotation=np.array([[c,0,s],[0,1,0],[-s,0,c]])
                for p in parts:p['pos']=p['pos']@rotation.T*scale
                lo,hi=bounds(parts);origin=doc['origin'] if doc['origin'] is not None else [0,0,0]
                for p in parts:p['pos']-=origin
                parts=split_components(parts);OB.save(parts,folder);records,groups=suggestions(parts,role);IB.write_preview(folder/'preview.glb',parts)
                staged={'id':iid,'scene_id':sid,'revision':doc['revision'],'origin':origin,'filename':Path(filename).name,'parts':records,'groups':groups,'format':source_suffix[1:]};write(folder/'review.json',staged)
                return {**staged,'model_url':f'/api/imported-scenes/{sid}/imports/{iid}/model','notice':'Suggestions only. Review building groups and types. Mesh pieces can be reassigned before import. Source coordinates are kept across files.'}
            from starlette.concurrency import run_in_threadpool
            return await run_in_threadpool(prepare)
        except (ValueError,TypeError,KeyError,OSError) as e:fail(e)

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
                if review.get('native'):
                    # Advanced extraction materializes this source only when explicitly requested.
                    parts=OB._from_trimesh(folder/'preview.glb',preserve_scene=True);OB.save(parts,folder);review['native']=False
                parts,groups=split_review(OB.load_saved(folder),payload.get('groups'),payload.get('part_ids'),payload.get('bounds'))
                records=[{**r} for r in suggestions(parts,'asset')[0]];review.update(parts=records,groups=groups,generation=review.get('generation',0)+1);OB.save(parts,folder);IB.write_preview(folder/'preview.glb',parts);write(folder/'review.json',review)
                return {**review,'model_url':f'/api/imported-scenes/{sid}/imports/{iid}/model?v='+str(review['generation'])}
        except (ValueError,TypeError,KeyError,FileNotFoundError) as e:fail(e)

    def apply_native(doc,folder,review,groups,index=None):
        selected=groups if index is None else [groups[index]]
        done=review.setdefault('completed',{})
        for group in selected:
            if group['id'] in done:continue
            records=[review['parts'][int(p[5:])] for p in group['part_ids']];lo=np.min([[r['bounds'][0],r['base'],r['bounds'][1]] for r in records],0);hi=np.max([[r['bounds'][2],r['top'],r['bounds'][3]] for r in records],0)
            offset=np.array([(lo[0]+hi[0])/2,lo[1],(lo[2]+hi[2])/2]);size=hi-lo;oid=uid();target=objects/oid;target.mkdir()
            transform=np.eye(4);transform[:3,:3]*=review['scale'];transform[:3,3]=-np.asarray(review['origin'])-offset
            write(target/'native-ref.json',{'source':__import__('os').path.relpath(folder/'source.glb',target),'nodes':[r['node'] for r in records],'transform':transform.tolist()})
            og=clean_object_group(group['role'],group.get('object_group'))
            meta={'name':group['name'],'format':'glb','file':review['filename'],'scale':1,'turn':0,'scene_only':doc['id'],'scene_role':group['role'],'object_group':og,'content_revision':uid(),'width_m':max(.001,float(size[0])),'depth_m':max(.001,float(size[2])),'height_m':max(.001,float(size[1])),'parts':len(records),'triangles':0,'properties':{'name':group['name'],'floors':[],'units':[]}}
            write(target/'meta.json',meta);item={'id':uid(),'object_id':oid,'name':group['name'],'role':group['role'],'object_group':og,'visible':True,'position':offset.tolist(),'rotation_deg':0,'scale':1};doc['items'].append(item);done[group['id']]=item['id']
        doc.update(origin=review['origin'],revision=doc['revision']+1);write(root/doc['id']/'scene.json',doc);review['revision']=doc['revision'];review['applied']=len(done)==len(groups);write(folder/'review.json',review)
        return {'revision':doc['revision'],'completed':len(done),'total':len(groups),'id':doc['id']}

    item_offset={}

    def building_info(info,name):
        """The building survey for properties: its name and the cleaned building fields."""
        from app.property_info import clean_building_info
        info=info if isinstance(info,dict) else {}
        out=clean_building_info(info)
        if str(info.get('name') or '').strip():out['name']=str(info['name']).strip()[:160]
        return out

    def object_geometry(target):
        """A native object's meshes in its own coordinates, and source node of each."""
        ref=json.loads((target/'native-ref.json').read_text())
        d,b=NG.extract((target/ref['source']).resolve(),ref['nodes'],np.asarray(ref['transform']))
        return ref,NG.geometry(d,b),{i:n for i,n in enumerate(ref['nodes'])}

    def set_units(target,units_spec,parts,offset):
        """The building's units from the floors window, saved with its floors (properties)."""
        meta=json.loads((target/'meta.json').read_text());props=meta['properties']
        if not (isinstance(units_spec,dict) and units_spec.get('on')):props['units']=[];props['units_on']=False
        else:
            footprints={}
            if props.get('floors_mode')=='auto':
                _,geometry,nodes_of=object_geometry(target);footprints=IB.node_footprints(geometry,nodes_of)
            props['units']=IB.building_units(units_spec,props.get('floors') or [],props.get('floors_mode'),parts,footprints,offset);props['units_on']=True
        meta['content_revision']=uid();write(target/'meta.json',meta)

    def native_object(doc,folder,review,name,role,part_ids,properties=None,object_group=''):
        """One scene object made of these mesh pieces of a native import (the source is referenced, not copied)."""
        records=[review['parts'][int(p[5:])] for p in part_ids];lo=np.min([[r['bounds'][0],r['base'],r['bounds'][1]] for r in records],0);hi=np.max([[r['bounds'][2],r['top'],r['bounds'][3]] for r in records],0)
        offset=np.array([(lo[0]+hi[0])/2,lo[1],(lo[2]+hi[2])/2]);size=hi-lo;oid=uid();target=objects/oid;target.mkdir()
        transform=np.eye(4);transform[:3,:3]*=review['scale'];transform[:3,3]=-np.asarray(review['origin'])-offset
        write(target/'native-ref.json',{'source':__import__('os').path.relpath(folder/'source.glb',target),'nodes':[r['node'] for r in records],'transform':transform.tolist()})
        og=clean_object_group(role,object_group)
        meta={'name':name,'format':'glb','file':review['filename'],'scale':1,'turn':0,'scene_only':doc['id'],'scene_role':role,'object_group':og,'content_revision':uid(),'width_m':max(.001,float(size[0])),'depth_m':max(.001,float(size[2])),'height_m':max(.001,float(size[1])),'parts':len(records),'triangles':0,
              'properties':properties or {'name':name,'floors':[],'units':[]}}
        write(target/'meta.json',meta);item={'id':uid(),'object_id':oid,'name':name,'role':role,'object_group':og,'visible':True,'position':offset.tolist(),'rotation_deg':0,'scale':1};doc['items'].append(item)
        item_offset[item['id']]=(float(offset[0]),float(offset[2]))
        return item

    @app.post('/api/imported-scenes/{sid}/imports/{iid}/apply-buildings')
    def apply_buildings(sid:str,iid:str,payload:dict):
        """The building import window's result: buildings made of the file's objects, each with its floors
        (auto: the file's objects or groups, manual: even slices, none) and parallax rooms on or off."""
        try:
            with lock:
                doc=load(sid);folder=root/sid/'imports'/safe(iid);review=json.loads((folder/'review.json').read_text());check_revision(doc,payload)
                if review.get('applied'):raise ValueError('This import has already been applied.')
                if review['revision']!=doc['revision']:raise HTTPException(409,'The scene changed during review. Import the file again.')
                if not review.get('native'):raise ValueError('This file is read without its object tree; use the review window.')
                buildings=payload.get('buildings')
                default_og=clean_object_group('building',payload.get('object_group'))
                if not isinstance(buildings,list) or not 1<=len(buildings)<=1000:raise ValueError('Import 1 to 1000 buildings.')
                count=len(review['parts']);seen=set();plans=[]
                parts={r['id']:r for r in review['parts']}
                for b in buildings:
                    ids=b.get('part_ids') if isinstance(b,dict) else None
                    if not isinstance(ids,list) or not ids:raise ValueError('Every building needs at least one object.')
                    for p in ids:
                        if not isinstance(p,str) or not re.fullmatch(r'part_\d+',p) or int(p[5:])>=count or p in seen:raise ValueError('Each object must belong to exactly one building.')
                        seen.add(p)
                    name=str(b.get('name') or 'Building').strip()[:160] or 'Building'
                    if isinstance(b.get('info'),dict) and str(b['info'].get('name') or '').strip():name=str(b['info']['name']).strip()[:160]   # renamed in the survey
                    base=min(parts[p]['base'] for p in ids);height=max(parts[p]['top'] for p in ids)-base
                    mode,floors,slices=IB.building_floors(b.get('floors'),parts,set(ids),base,height)
                    properties={'name':name,'floors':floors,'units':[],'floors_mode':mode,'parallax':bool(b.get('parallax'))}
                    properties.update(building_info(b.get('info'),name))
                    if slices:properties['floor_slices']=slices
                    plans.append((name,ids,properties,b.get('units'),clean_object_group('building',b.get('object_group') or default_og)))
                created=[]
                for name,ids,properties,units,og in plans:
                    item=native_object(doc,folder,review,name,'building',ids,properties,og);created.append(item['id'])
                    if isinstance(units,dict) and units.get('on'):set_units(objects/item['object_id'],units,parts,item_offset[item['id']])
                doc.update(origin=review['origin'],revision=doc['revision']+1);write(root/sid/'scene.json',doc)
                review.update(applied=True,revision=doc['revision'],completed={'buildings':created});write(folder/'review.json',review)
                return response(doc)
        except (ValueError,TypeError,KeyError,FileNotFoundError) as e:fail(e)

    def building_setup(oid):
        """A building's objects as the floors window needs them: its tree, its pieces (part ids, source
        node, heights and bounds in the building's own coordinates) and its saved floors and units."""
        target=objects/safe(oid);meta=json.loads((target/'meta.json').read_text())
        if meta.get('scene_role')!='building' or not (target/'native-ref.json').exists():raise ValueError('Floors can be set on buildings imported from GLB, FBX or Datasmith.')
        ref=json.loads((target/'native-ref.json').read_text());d,_=NG.read((target/ref['source']).resolve());transform=np.asarray(ref['transform'])
        part_of={n:'part_'+str(i) for i,n in enumerate(ref['nodes'])};parts=[]
        for r in NG.records(d):
            if r['node'] not in part_of:continue
            lo=transform[:3,:3]@np.asarray(r['lo'])+transform[:3,3];hi=transform[:3,:3]@np.asarray(r['hi'])+transform[:3,3]
            parts.append({'id':part_of[r['node']],'node':r['node'],'bounds':[float(lo[0]),float(lo[2]),float(hi[0]),float(hi[2])],'base':float(lo[1]),'top':float(hi[1])})
        names=[n.get('name') for n in d.get('nodes',[])];tree=file_tree(d,names,part_of,meta.get('name') or 'Building')
        while len(tree)==1 and not tree[0]['mesh'] and len(tree[0]['children'])==1:tree=tree[0]['children']
        if len(tree)!=1:tree=[{'name':meta.get('name') or 'Building','node':None,'mesh':False,'parts':[p for t in tree for p in t['parts']],'children':tree}]
        return target,meta,ref,parts,tree

    @app.get('/api/objects/{oid}/floors-setup')
    def floors_setup(oid:str):
        try:
            _,meta,_,parts,tree=building_setup(oid);parts_ids={p['node']:p['id'] for p in parts}
            return {'id':oid,'name':meta.get('name'),'filename':meta.get('name'),'parts':parts,'tree':tree,'native':True,'height_m':meta.get('height_m'),
                    'properties':meta.get('properties') or {},'part_of_node':{str(k):v for k,v in parts_ids.items()},'model_url':f'/api/objects/{safe(oid)}/floors-setup/model?v='+str(meta.get('content_revision',''))}
        except (ValueError,KeyError,FileNotFoundError,json.JSONDecodeError) as e:fail(e)

    @app.get('/api/objects/{oid}/floors-setup/model')
    def floors_setup_model(oid:str):
        """The building in its own coordinates, each object named by its part id."""
        try:
            target,_,ref,_,_=building_setup(oid);path=target/'floors-setup.glb'
            d,b=NG.extract((target/ref['source']).resolve(),ref['nodes'],np.asarray(ref['transform']))
            for i,node in enumerate(d['nodes']):node['name']='part_'+str(i)
            NG.write(path,d,b);return FileResponse(path,media_type='model/gltf-binary')
        except (ValueError,KeyError,FileNotFoundError) as e:fail(e)

    @app.post('/api/objects/{oid}/floors-setup')
    def save_floors_setup(oid:str,payload:dict):
        """The floors window again, after import: new floors, units and parallax choice for this building."""
        try:
            with lock:
                target,meta,_,parts,_=building_setup(oid);by_id={p['id']:p for p in parts}
                mode,floors,slices=IB.building_floors(payload.get('floors'),by_id,set(by_id),0.,float(meta['height_m']))
                props=dict(meta.get('properties') or {});props.update(floors=floors,floors_mode=mode,parallax=bool(payload.get('parallax')),units=[])
                if isinstance(payload.get('info'),dict):
                    for key in ('location','location_url','floors_count','units_count','area_m2','currency'):props.pop(key,None)
                    props.update(building_info(payload['info'],meta.get('name')))
                    if props.get('name'):meta['name']=props['name']
                if slices:props['floor_slices']=slices
                else:props.pop('floor_slices',None)
                meta['properties']=props;write(target/'meta.json',meta)
                set_units(target,payload.get('units') if mode!='none' else None,by_id,(0.,0.))
                return json.loads((target/'meta.json').read_text())
        except (ValueError,KeyError,TypeError,FileNotFoundError) as e:fail(e)

    @app.post('/api/imported-scenes/{sid}/imports/{iid}/apply-one')
    def apply_one(sid:str,iid:str,payload:dict):
        try:
            with lock:
                doc=load(sid);check_revision(doc,payload);folder=root/sid/'imports'/safe(iid);review=json.loads((folder/'review.json').read_text())
                groups=validate_groups(payload.get('groups'),len(review['parts']));index=int(payload['index'])
                if not review.get('native') or not 0<=index<len(groups):raise ValueError('Invalid import step.')
                return apply_native(doc,folder,review,groups,index)
        except (ValueError,KeyError,TypeError) as e:fail(e)

    @app.post('/api/imported-scenes/{sid}/imports/{iid}/apply')
    def apply(sid:str,iid:str,payload:dict):
        try:
            with lock:
                doc=load(sid);folder=root/sid/'imports'/safe(iid);review=json.loads((folder/'review.json').read_text());check_revision(doc,payload)
                if review.get('applied'):raise ValueError('This import has already been applied.')
                if review['revision']!=doc['revision']:raise HTTPException(409,'The scene changed during review. Import the file again.')
                if review.get('native'):
                    groups=validate_groups(payload.get('groups'),len(review['parts']));apply_native(doc,folder,review,groups);return response(doc)
                parts=OB.load_saved(folder);groups=validate_groups(payload.get('groups'),len(parts));created=[]
                for group in groups:
                    own=[{**parts[int(p[5:])]} for p in group['part_ids']];lo,hi=bounds(own);offset=np.array([(lo[0]+hi[0])/2,lo[1],(lo[2]+hi[2])/2]);size=hi-lo;oid=uid();target=objects/oid
                    for p in own:p['pos']=p['pos']-offset
                    og=clean_object_group(group['role'],group.get('object_group'))
                    OB.save(own,target);meta={'name':group['name'],'format':review['format'],'file':review['filename'],'scale':1,'turn':0,'scene_only':sid,'scene_role':group['role'],'object_group':og,'content_revision':uid(),'width_m':max(.001,float(size[0])),'depth_m':max(.001,float(size[2])),'height_m':max(.001,float(size[1])),'parts':len(own),'triangles':sum(len(p['faces']) for p in own),'properties':{'name':group['name'],'floors':[],'units':[]}}
                    write(target/'meta.json',meta);created.append({'id':uid(),'object_id':oid,'name':group['name'],'role':group['role'],'object_group':og,'visible':True,'position':offset.tolist(),'rotation_deg':0,'scale':1})
                doc.update(origin=review['origin'],items=doc['items']+created,revision=doc['revision']+1);write(root/sid/'scene.json',doc);review['applied']=True;write(folder/'review.json',review);return response(doc)
        except (ValueError,TypeError,KeyError,FileNotFoundError) as e:fail(e)

    @app.get('/api/imported-scenes/{sid}/models/{filename}')
    def model(sid:str,filename:str,request:Request):
        try:
            if not re.fullmatch(r'scene_[0-9a-f]{20}\.glb',filename):raise ValueError('Unknown scene model.')
            path=root/safe(sid)/filename
            if not path.exists():raise ValueError('Scene model not found.')
            from app.http_cache import cached_file
            return cached_file(request,path,'model/gltf-binary')
        except ValueError as e:fail(e)
