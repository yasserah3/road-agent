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
        if item.get('deform'):
            from shapely.geometry import Polygon
            shape=Polygon([(p['x'],p['z']) for p in item['deform']])
            if not shape.is_valid or shape.area<.005:raise ValueError('Keep the object edge cage non-crossing and visible.')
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

@lru_cache(maxsize=1)
def water_normal():
    # Tileable derivative normal map from crossed wave trains, in linear tangent space.
    u,v=np.meshgrid(np.linspace(0,math.tau,256,endpoint=False),np.linspace(0,math.tau,256,endpoint=False))
    dx=.32*np.cos(3*u+2*v)+.18*np.cos(7*u-4*v);dy=.25*np.cos(3*u+2*v)-.22*np.cos(7*u-4*v)
    n=np.stack((-dx,-dy,np.ones_like(u)),axis=-1);n/=np.linalg.norm(n,axis=-1,keepdims=True)
    return Image.fromarray(np.uint8(np.clip(n*.5+.5,0,1)*255),'RGB')


def sports(item,base):
    import trimesh
    out=[];w=item['width_m'];d=item['depth_m'];x=item['x'];z=item['z'];pool=item['sport']=='pool'
    def box(name,cx,cy,cz,sx,sy,sz,col):
        mesh=trimesh.creation.box([sx,sy,sz]);mesh.apply_translation([x+cx,base+cy,z+cz]);p=OB._part(mesh.vertices,mesh.faces,colour=col,name=name);p['roughness']=.7;out.append(p)
    if pool:
        # Basin, recessed lining, tiled apron and a continuous multi-profile rounded coping.
        box('basin bottom',0,-1.24,0,w,.18,d,(.12,.35,.42,1))
        for side in [-1,1]:
            box('basin side',side*w/2,-.52,0,.18,1.4,d,(.28,.65,.72,1))
            box('basin end',0,-.52,side*d/2,w,1.4,.18,(.28,.65,.72,1))
        # A rounded rectangle ring, six bevel bands and twelve segments per corner.
        def ring(width,depth,radius,y):
            pts=[]
            for cx,cz,angle in [(width/2-radius,depth/2-radius,0),(-width/2+radius,depth/2-radius,90),(-width/2+radius,-depth/2+radius,180),(width/2-radius,-depth/2+radius,270)]:
                for step in range(13):
                    a=math.radians(angle+step*90/12);pts.append([x+cx+radius*math.cos(a),base+y,z+cz+radius*math.sin(a)])
            return pts
        profiles=[(w+.8,d+.8,.5,.12),(w+.8,d+.8,.5,.34),(w+.77,d+.77,.485,.40),(w+.67,d+.67,.435,.45),(w-.13,d-.13,.22,.45),(w-.23,d-.23,.17,.40),(w-.26,d-.26,.155,.34),(w-.26,d-.26,.155,.12)]
        rings=[ring(a,b,min(r,a/4,b/4),y) for a,b,r,y in profiles];n=len(rings[0]);faces=[]
        for j in range(len(rings)):
            k=(j+1)%len(rings)
            for i in range(n):
                q=(i+1)%n;faces.extend([[j*n+i,k*n+i,k*n+q],[j*n+i,k*n+q,j*n+q]])
        out.append(OB._part(np.asarray(rings).reshape(-1,3),faces,colour=(.85,.84,.77,1),name='bevelled coping'))
        # Genuine shallow wave relief plus a tiled tangent-space normal map.
        nx=min(120,max(12,math.ceil(w/.22)));nz=min(180,max(12,math.ceil(d/.22)))
        xs=np.linspace(-w/2+.16,w/2-.16,nx+1);zs=np.linspace(-d/2+.16,d/2-.16,nz+1);xx,zz=np.meshgrid(xs,zs)
        yy=.27+.012*np.sin(xx*2.1+zz*.8)+.007*np.cos(zz*3.7-xx*.7)
        vertices=np.column_stack((xx.ravel()+x,yy.ravel()+base,zz.ravel()+z));faces=[]
        for j in range(nz):
            for i in range(nx):
                a=j*(nx+1)+i;faces.extend([[a,a+nx+1,a+1],[a+1,a+nx+1,a+nx+2]])
        p=OB._part(vertices,faces,uv=np.column_stack(((xx.ravel()+w/2)/1.7,(zz.ravel()+d/2)/1.7)),colour=(.055,.37,.46,1),name='rippled water');p.update(roughness=.18,water_surface=True,normal_image=water_normal());out.append(p)
        # Fine lining joints seen through water, not raised tubular markings.
        for u in np.arange(-w/2+.5,w/2,.5):box('lining grout',u,-1.143,0,.012,.006,d-.2,(.18,.45,.51,1))
        for v in np.arange(-d/2+.5,d/2,.5):box('lining grout',0,-1.143,v,w-.2,.006,.012,(.18,.45,.51,1))
    else:
        colour=(.11,.39,.19,1) if item['sport']=='football' else (.31,.24,.18,1)
        box('surface',0,-.12,0,w,.24,d,colour);line=(.95,.95,.91,1)
        for a,b,c,e in [(-w/2+.15,0,.07,d-.3),(w/2-.15,0,.07,d-.3),(0,-d/2+.15,w-.3,.07),(0,d/2-.15,w-.3,.07),(0,0,w-.3,.07)]:box('line',a,.003,b,c,.006,e,line)
        # A single flat annular strip eliminates the faceted chain of short cylinders.
        n=160;r=min(w,d)*.15;vertices=[];faces=[]
        for i in range(n):
            a=i*math.tau/n
            for radius in [r-.035,r+.035]:vertices.append([x+radius*math.cos(a),base+.007,z+radius*math.sin(a)])
        for i in range(n):
            a=2*i;b=2*((i+1)%n);faces.extend([[a,b,a+1],[a+1,b,b+1]])
        out.append(OB._part(vertices,faces,colour=line,name='painted circle'))
        for side in [-1,1]:
            if item['sport']=='football':
                for dx in [-min(w*.23,3.66),min(w*.23,3.66)]:box('goal post',dx,1.2,side*d/2,.1,2.4,.1,line)
                box('goal crossbar',0,2.4,side*d/2,min(w*.46,7.32),.1,.1,line)
            else:
                box('basket post',0,1.5,side*(d/2-.4),.15,3,.15,(.2,.22,.24,1));box('backboard',0,3.1,side*(d/2-.8),1.8,1.05,.1,line)
                mesh=trimesh.creation.annulus(r_min=.2,r_max=.24,height=.035,sections=64);mesh.apply_transform(trimesh.transformations.rotation_matrix(math.pi/2,[1,0,0]));mesh.apply_translation([x,base+3.05,z+side*(d/2-1.2)]);out.append(OB._part(mesh.vertices,mesh.faces,colour=(1,.3,.05,1),name='hoop'))
    return out


def native_kit_items(building,storey):
    out=[]
    for w in storey['walls']:
        kit=w.get('kit_asset_id') or building['defaults'].get('wall_asset_id')
        if not kit:continue
        if asset(kit)['kind']!='wall':raise ValueError('Building kit must use a wall component.')
        out.append(dict(id=w['id'],name='Kit wall',kind='wall',asset_id=kit,points=[w['start'],w['end']],thickness_m=w['thickness_m'],height_m=w.get('height_m'),operation='add'))
    return out


def creased(part,angle=math.pi/4):
    # Preserve hard corners while sharing normals across curved adjacent faces.
    v=np.asarray(part['pos']);f=np.asarray(part['faces']);a=v[f];n=np.cross(a[:,1]-a[:,0],a[:,2]-a[:,0]);n/=np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-15)
    groups={}
    for i,tri in enumerate(f):
        for vertex in tri:groups.setdefault(tuple(np.round(v[vertex],6)),[]).append(i)
    normals=[]
    for i,tri in enumerate(f):
        for vertex in tri:
            adjacent=n[groups[tuple(np.round(v[vertex],6))]];total=adjacent[adjacent@n[i]>math.cos(angle)].sum(axis=0);normals.append(total/max(np.linalg.norm(total),1e-15))
    q={**part,'pos':a.reshape(-1,3),'faces':np.arange(len(f)*3).reshape(-1,3),'normals':np.asarray(normals)}
    if part.get('uv') is not None:q['uv']=np.asarray(part['uv'])[f].reshape(-1,2)
    return q

def pieces(building):
    estimate=sum(sum(sum(len(p['faces']) for p in asset(c['asset_id'])['parts']) for c in assembly(it['assembly_id'])['components']) if it['kind']=='assembly' else sum(len(p['faces']) for p in asset(it['asset_id'])['parts']) if it.get('asset_id') else 200 for s in building['storeys'] for it in (s.get('workshop') or [])+native_kit_items(building,s))
    if estimate>2000000:raise ValueError('This design exceeds the two-million-triangle modular geometry limit.')
    out=[];base=(building.get('site') or {}).get('foundation_height_m',0)
    for storey in building['storeys']:
        items=(storey.get('workshop') or [])+native_kit_items(building,storey);validate(items);cuts={}
        for it in items:
            if it['operation']=='subtract':cuts.setdefault(it['host_id'],[]).append(prism(it['points'],storey['height_m']+.02,base-.01))
        for w in storey['walls']:
            if not any(it.get('asset_id') for it in items if it['id']==w['id']):continue
            a,b=w['start'],w['end'];length=math.hypot(b['x']-a['x'],b['z']-a['z']);dx=(b['x']-a['x'])/length;dz=(b['z']-a['z'])/length;t=w['thickness_m']+1
            for o in storey['openings']:
                if o['wall_id']!=w['id']:continue
                lo=o['offset_m'];hi=lo+o['width_m'];pts=[{'x':a['x']+dx*u-dz*v,'z':a['z']+dz*u+dx*v} for u,v in [(lo,-t),(hi,-t),(hi,t),(lo,t)]]
                cuts.setdefault(w['id'],[]).append(prism(pts,o['height_m'],base+o['sill_m']))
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
            if item.get('deform') and parts:
                vertices=np.concatenate([p['pos'] for p in parts]);lo=vertices.min(axis=0);hi=vertices.max(axis=0);target=np.array([[p['x'],p['z']] for p in item['deform']])
                for p in parts:
                    v=p['pos'];u=np.clip((v[:,0]-lo[0])/max(hi[0]-lo[0],.001),0,1)[:,None];t=np.clip((v[:,2]-lo[2])/max(hi[2]-lo[2],.001),0,1)[:,None]
                    warped=(1-u)*(1-t)*target[0]+u*(1-t)*target[1]+u*t*target[2]+(1-u)*t*target[3];v[:,0]=warped[:,0];v[:,2]=warped[:,1]
            parts=subtract_parts(parts,cuts.get(item['id'],[]))
            for j,p in enumerate(parts):p.update(name=item['id']+'_'+str(j),workshop_id=item['id'],storey_id=storey['id']);out.append(creased(p) if kind in ('wall','slab','column','sports') else p)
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
