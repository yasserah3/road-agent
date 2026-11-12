"""Portable modular meshes and editable floor-owned construction records."""
import json,math
from pathlib import Path
from functools import lru_cache
import numpy as np
from PIL import Image
from app import objects as OB
ROOT=Path(__file__).resolve().parents[1]/'ui'/'modular'

@lru_cache(maxsize=160)
def asset(asset_id):
    catalog=json.loads((ROOT/'catalog.json').read_text())
    entry=next((p for p in catalog['parts'] if p['id']==asset_id),None)
    if not entry:raise ValueError('Unknown modular part: '+str(asset_id))
    return json.loads((ROOT/entry['category'].replace('building','buildings')/(asset_id+'.json')).read_text())

@lru_cache(maxsize=32)
def assembly(assembly_id):
    entry=next((a for a in json.loads((ROOT/'assemblies.json').read_text())['assemblies'] if a['id']==assembly_id),None)
    if entry is None:raise ValueError('Unknown foliage assembly: '+str(assembly_id))
    return entry

def validate(items):
    ids=set()
    for item in items or []:
        if item['id'] in ids:raise ValueError('Duplicate free build part')
        ids.add(item['id'])
        if item.get('asset_id'):asset(item['asset_id'])
        if item['kind']=='assembly':assembly(item.get('assembly_id'))
        points=item.get('points') or []
        if item['kind']=='wall' and (len(points)!=2 or math.hypot(points[1]['x']-points[0]['x'],points[1]['z']-points[0]['z'])<.1):raise ValueError('A free wall needs two different endpoints, at least 0.1 m apart.')
        if item['kind'] in ('slab','column'):
            from shapely.geometry import Polygon
            poly=Polygon([(p['x'],p['z']) for p in points])
            if len(points)<3 or not poly.is_valid or poly.area<.005:raise ValueError('Use a simple, non-crossing slab or column outline.')
        if item['operation']=='subtract' and (item['kind']!='column' or not item.get('host_id')):raise ValueError('Subtraction needs a column profile attached to a wall.')
    for item in items or []:
        if item.get('parent_id'):
            parent=next((p for p in items if p['id']==item['parent_id']),None)
            if not parent or parent['kind']!='part' or asset(parent.get('asset_id'))['kind']!='trunk':raise ValueError('Branches must be attached to a trunk on this floor.')

def material_parts(record,points,base):
    out=[]
    for p in record['parts']:
        q=OB._part(points(np.asarray(p['pos'],float)),p['faces'],uv=p.get('uv'),colour=p['colour'],name='modular')
        q.update(texture=p.get('texture'),roughness=p.get('roughness',.8));out.append(q)
    return out

def prism(points,height,base):
    import manifold3d as M
    from shapely.geometry import Polygon
    from shapely.geometry.polygon import orient
    pts=list(orient(Polygon([(p['x'],p['z']) for p in points]),sign=1).exterior.coords)[:-1]
    solid=M.Manifold.extrude(M.CrossSection([pts]),height)
    # Cross-section X/Y becomes world X/Z; reverse Z so this remains a rotation.
    return solid.rotate((-90,0,0)).mirror((0,0,1)).translate((0,base,0))

def from_solid(solid,colour=(.72,.67,.56,1)):
    m=solid.to_mesh();return OB._part(m.vert_properties[:,:3],m.tri_verts,colour=colour)

def subtract_parts(parts,cutters):
    if not cutters:return parts
    import manifold3d as M
    verts=[];faces=[];tags=[];offset=0
    for i,p in enumerate(parts):
        uv=p.get('uv');uv=np.zeros((len(p['pos']),2)) if uv is None else uv
        verts.extend(np.column_stack((p['pos'],uv)));faces.extend(np.asarray(p['faces'])+offset);tags.extend([i]*len(p['faces']));offset+=len(p['pos'])
    if not faces:return []
    mesh=M.Mesh(np.asarray(verts,dtype=np.float32),np.asarray(faces,dtype=np.uint32),face_id=np.asarray(tags,dtype=np.uint32));mesh.merge();solid=M.Manifold(mesh)
    if solid.status()!=M.Error.NoError:raise ValueError('This modular mesh is not a closed solid and cannot be cut. Choose a solid wall part.')
    for cutter in cutters:solid=solid-cutter
    mesh=solid.to_mesh();out=[];tags=np.asarray(mesh.face_id)
    for tag in np.unique(tags):
        original=parts[int(tag)] if int(tag)<len(parts) else parts[0];q={**original,'pos':np.asarray(mesh.vert_properties[:,:3]),'uv':np.asarray(mesh.vert_properties[:,3:5]),'faces':np.asarray(mesh.tri_verts)[tags==tag]};out.append(q)
    return out

def sports(item,base):
    import trimesh
    out=[];w=item['width_m'];d=item['depth_m'];x=item['x'];z=item['z'];pool=item['sport']=='pool'
    def box(name,cx,cy,cz,sx,sy,sz,col):
        mesh=trimesh.creation.box([sx,sy,sz]);mesh.apply_translation([x+cx,base+cy,z+cz]);out.append(OB._part(mesh.vertices,mesh.faces,colour=col,name=name))
    colour=(.07,.48,.67,1) if pool else (.11,.39,.19,1) if item['sport']=='football' else (.31,.24,.18,1)
    box('surface',0,-.12,0,w,.24,d,colour)
    if pool:
        for a,b,c,e in [(-w/2,0,.25,d+.5),(w/2,0,.25,d+.5),(0,-d/2,w,.25),(0,d/2,w,.25)]:box('coping',a,.05,b,c,.2,e,(.85,.85,.8,1))
        box('water',0,.02,0,w-.3,.02,d-.3,(.08,.56,.76,.65))
    else:
        line=(.95,.95,.91,1)
        for a,b,c,e in [(-w/2+.15,0,.07,d-.3),(w/2-.15,0,.07,d-.3),(0,-d/2+.15,w-.3,.07),(0,d/2-.15,w-.3,.07),(0,0,w-.3,.07)]:box('line',a,.012,b,c,.025,e,line)
        n=48;r=min(w,d)*.15
        for i in range(n):
            a=i*math.tau/n;b=(i+1)*math.tau/n;pa=np.array([r*math.cos(a),.03,r*math.sin(a)]);pb=np.array([r*math.cos(b),.03,r*math.sin(b)]);mesh=trimesh.creation.cylinder(radius=.035,segment=[pa+[x,base,z],pb+[x,base,z]],sections=5);out.append(OB._part(mesh.vertices,mesh.faces,colour=line,name='circle'))
        for side in [-1,1]:
            if item['sport']=='football':
                for dx in [-min(w*.23,3.66),min(w*.23,3.66)]:box('goal post',dx,1.2,side*d/2,.1,2.4,.1,line)
                box('goal crossbar',0,2.4,side*d/2,min(w*.46,7.32),.1,.1,line)
            else:
                box('basket post',0,1.5,side*(d/2-.4),.15,3,.15,(.2,.22,.24,1));box('backboard',0,3.1,side*(d/2-.8),1.8,1.05,.1,line)
                mesh=trimesh.creation.annulus(r_min=.2,r_max=.24,height=.035,sections=24);mesh.apply_transform(trimesh.transformations.rotation_matrix(math.pi/2,[1,0,0]));mesh.apply_translation([x,base+3.05,z+side*(d/2-1.2)]);out.append(OB._part(mesh.vertices,mesh.faces,colour=(1,.3,.05,1),name='hoop'))
    return out

def pieces(building):
    estimate=sum(sum(sum(len(p['faces']) for p in asset(c['asset_id'])['parts']) for c in assembly(it['assembly_id'])['components']) if it['kind']=='assembly' else sum(len(p['faces']) for p in asset(it['asset_id'])['parts']) if it.get('asset_id') else 200 for s in building['storeys'] for it in s.get('workshop') or [])
    if estimate>2000000:raise ValueError('This design exceeds the two-million-triangle modular geometry limit.')
    out=[];base=(building.get('site') or {}).get('foundation_height_m',0)
    for storey in building['storeys']:
        items=storey.get('workshop') or [];validate(items);cuts={}
        for it in items:
            if it['operation']=='subtract':cuts.setdefault(it['host_id'],[]).append(prism(it['points'],storey['height_m']+.02,base-.01))
        for item in items:
            if item['operation']=='subtract':continue
            kind=item['kind'];h=item.get('height_m') or storey['height_m'];parts=[]
            if kind=='wall':
                a,b=item['points'];dx=b['x']-a['x'];dz=b['z']-a['z'];length=math.hypot(dx,dz);dx/=length;dz/=length
                if item.get('asset_id'):
                    record=asset(item['asset_id']);size=record['size']
                    def points(v):
                        x=v[:,0]*length/size[0];y=v[:,1]*h/size[1];z=v[:,2]*item['thickness_m']/max(size[2],.001)
                        return np.column_stack(((a['x']+b['x'])/2+dx*x-dz*z,base+y,(a['z']+b['z'])/2+dz*x+dx*z))
                    parts=material_parts(record,points,base)
                else:
                    t=item['thickness_m']/2;ps=[{'x':p['x']+n*dz*t,'z':p['z']-n*dx*t} for p,n in [(a,1),(b,1),(b,-1),(a,-1)]];parts=[from_solid(prism(ps,h,base))]
            elif kind in ('slab','column'):
                y=base-item['thickness_m'] if kind=='slab' else base;h=item['thickness_m'] if kind=='slab' else storey['height_m'];parts=[from_solid(prism(item['points'],h,y),(.68,.66,.6,1) if kind=='slab' else (.78,.73,.65,1))]
                if kind=='slab' and item.get('asset_id'):
                    record=asset(item['asset_id']);xs=[p['x'] for p in item['points']];zs=[p['z'] for p in item['points']];size=record['size']
                    parts=material_parts(record,lambda v:np.column_stack(((min(xs)+max(xs))/2+v[:,0]*(max(xs)-min(xs))/size[0],y+v[:,1]*h/size[1],(min(zs)+max(zs))/2+v[:,2]*(max(zs)-min(zs))/size[2])),base)
            elif kind=='part':
                record=asset(item['asset_id']);angle=math.radians(item['rotation_deg']);c,s=math.cos(angle),math.sin(angle);scale=np.array(item['scale']);parent=next((p for p in items if p['id']==item.get('parent_id')),None);px=parent['x'] if parent else 0;pz=parent['z'] if parent else 0;py=asset(parent['asset_id'])['size'][1]*parent['scale'][1] if parent else 0
                def points(v):
                    v=v*scale;return np.column_stack((item['x']+px+c*v[:,0]-s*v[:,2],base+item['y']+py+v[:,1],item['z']+pz+s*v[:,0]+c*v[:,2]))
                parts=material_parts(record,points,base)
            elif kind=='assembly':
                definition=assembly(item['assembly_id']);parent=next((p for p in items if p['id']==item.get('parent_id')),None)
                angle=math.radians(item['rotation_deg']);c,s=math.cos(angle),math.sin(angle);scale=np.array(item['scale'],float);offset=np.array([item['x'],base+item['y'],item['z']],float)
                if parent:
                    if definition['kind']!='crown':raise ValueError('Only a crown assembly attaches to a trunk.')
                    height=asset(parent['asset_id'])['size'][1]*parent['scale'][1];scale=scale*np.array([parent['scale'][0],height/definition['reference_height'],parent['scale'][2]])
                    offset+=np.array([parent['x'],parent['y'],parent['z']]);angle+=math.radians(parent['rotation_deg']);c,s=math.cos(angle),math.sin(angle)
                for component in definition['components']:
                    matrix=np.asarray(component['matrix'],float).reshape(4,4,order='F')
                    def points(v):
                        v=(np.column_stack((v,np.ones(len(v))))@matrix.T)[:,:3]*scale
                        return np.column_stack((offset[0]+c*v[:,0]-s*v[:,2],offset[1]+v[:,1],offset[2]+s*v[:,0]+c*v[:,2]))
                    parts.extend(material_parts(asset(component['asset_id']),points,base))
            elif kind=='sports':
                parts=sports(item,base)
                angle=math.radians(item['rotation_deg']);c,s=math.cos(angle),math.sin(angle)
                for p in parts:
                    v=p['pos'].copy();x=v[:,0]-item['x'];z=v[:,2]-item['z'];v[:,0]=item['x']+c*x-s*z;v[:,2]=item['z']+s*x+c*z;p['pos']=v
            parts=subtract_parts(parts,cuts.get(item['id'],[]))
            for j,p in enumerate(parts):p.update(name=item['id']+'_'+str(j),workshop_id=item['id'],storey_id=storey['id']);out.append(p)
        base+=storey['height_m']
    return out

def cutters_for(building,storey_id,name):
    base=(building.get('site') or {}).get('foundation_height_m',0)
    for s in building['storeys']:
        if s['id']==storey_id:return [prism(it['points'],s['height_m']+.02,base-.01) for it in s.get('workshop') or [] if it['operation']=='subtract' and it.get('host_id') and name.startswith(it['host_id'])]
        base+=s['height_m']
    return []

def box_parts(bounds,cutters,colour):
    import trimesh
    lo=np.array(bounds)[[0,2,4]];hi=np.array(bounds)[[1,3,5]];m=trimesh.creation.box(hi-lo);m.apply_translation((lo+hi)/2)
    return subtract_parts([OB._part(m.vertices,m.faces,colour=colour)],cutters)

def attach_images(parts):
    for p in parts:
        if p.get('texture'):
            image=ROOT/'textures'/p['texture']
            with Image.open(image) as im:p['image']=im.convert('RGBA' if im.mode=='RGBA' else 'RGB').copy()
    return parts
