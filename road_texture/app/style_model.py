"""Original building catalog and semantic face bindings (style-model.js parity)."""
from functools import lru_cache
from pathlib import Path
import json
import math


@lru_cache(maxsize=1)
def get_catalog():
    return json.loads((Path(__file__).resolve().parents[1]/'ui/building-catalog.json').read_text(encoding='utf-8'))


def get_style(sid):return next((s for s in get_catalog()['styles'] if s['id']==sid),None)
def get_material(mid):return next((m for m in get_catalog()['materials'] if m['id']==mid),None)
def needs_finishes(storey):
    return bool(storey.get('features')) or any(r.get('style_id') or r['materials']['floor'] for r in storey['rooms']) or any(w['materials']['left'] or w['materials']['right'] for w in storey['walls'])


NORMALS=[(0,0,1),(0,0,-1),(1,0,0),(-1,0,0),(0,1,0),(0,-1,0)]
QUADS=[(4,5,6,7),(1,0,3,2),(5,1,2,6),(0,4,7,3),(3,7,6,2),(0,1,5,4)]
DEFAULTS={'wall':[.86,.85,.82,1],'slab':[.57,.53,.46,1],'frame':[.24,.28,.32,1],'glass':[.45,.7,.9,.3],'door-leaf':[.40,.25,.13,1]}


def surface_faces(piece,storey,base=0):
    if piece.get('rail_faces'):
        faces=surface_faces({**piece,'rail_faces':None},storey,base);material=get_material(piece.get('material_id'));tile=material['tile_m'] if material else [1,1]
        result=[]
        for i,points in enumerate(piece['rail_faces']):
            face=dict(faces[i%len(faces)]);a=points[0];u=[points[1][k]-a[k] for k in range(3)];v=[points[-1][k]-a[k] for k in range(3)];n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];length=math.sqrt(sum(x*x for x in n));U=math.sqrt(sum(x*x for x in u));normal=[x/length for x in n];axis=[x/U for x in u];other=[normal[1]*axis[2]-normal[2]*axis[1],normal[2]*axis[0]-normal[0]*axis[2],normal[0]*axis[1]-normal[1]*axis[0]]
            face.update(id=piece['id']+'_face_'+str(i),points=points,normal=normal,uv=[[sum((p[k]-a[k])*axis[k] for k in range(3))/tile[0],sum((p[k]-a[k])*other[k] for k in range(3))/tile[1]] for p in points]);result.append(face)
        return result
    x0,x1,y0,y1,z0,z1=piece['bounds']
    owner=next((r for r in storey['rooms'] if piece['id'].startswith(r['id']+'_')),storey['rooms'][0] if storey['rooms'] else {});style=get_style(owner.get('style_id'))
    corners=[[x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0],[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]]
    wall=next((w for w in storey['walls'] if w['id']==piece.get('wall_id') or w['id']==piece['id'] or piece['id'].startswith(w['id']+'_cut_')),None)
    opening=next((o for o in storey['openings'] if o['id']==piece.get('opening_id') or piece['id'].startswith(o['id']+'_')),None)
    length=math.hypot(wall['end']['x']-wall['start']['x'],wall['end']['z']-wall['start']['z']) if wall else 1
    dx=(wall['end']['x']-wall['start']['x'])/length if wall else 0;dz=(wall['end']['z']-wall['start']['z'])/length if wall else 0
    def station(p):return (p[0]-wall['start']['x'])*dx+(p[2]-wall['start']['z'])*dz
    result=[]
    for face,indices in enumerate(QUADS):
        normal=NORMALS[face];side=normal[0]*(-dz)+normal[2]*dx if wall and piece['role']=='wall' else 0
        surface=('left' if side>0 else 'right') if abs(side)>.5 else 'floor' if piece['role']=='slab' and normal[1]>.5 else 'edge'
        outdoor={f.get('balcony_room_id') for f in storey.get('features') or [] if f.get('balcony_type')=='interior'}
        side_room=next((r for r in storey['rooms'] if r['id'] not in outdoor and any(e['wall_id']==wall['id'] and e['reversed']==(surface=='right') for e in r['boundary'])),None) if wall else None
        if side_room:style=get_style(side_room.get('style_id'))
        elif wall:style=get_style(next((r for r in storey['rooms'] if r['id'] not in outdoor and any(e['wall_id']==wall['id'] for e in r['boundary'])),{}).get('style_id'))
        mid=None;style_m=style['materials'] if style else {}
        if 'material_id' in piece:mid=piece['material_id']
        elif piece['role']=='wall':mid=wall['materials']['left' if surface=='left' else 'right'] or style_m.get('interior' if side_room else 'exterior')
        elif piece['role']=='slab':mid=(owner['materials']['floor'] or style_m.get('floor')) if surface=='floor' else style_m.get('exterior')
        elif piece['role']=='corner-trim':mid=style['slots']['corner']['material_id'] if style else None
        elif piece['role']=='frame':mid=style['slots']['door_frame' if opening and opening['kind']=='door' else 'window_frame']['material_id'] if style else None
        elif piece['role']=='door-leaf':mid=style_m.get('leaf')
        material=get_material(mid);colour=material['colour'] if material else piece.get('colour') or DEFAULTS.get(piece['role'],DEFAULTS['wall'])
        colour=list(colour)+([1] if len(colour)==3 else [])
        original=[list(corners[i]) for i in indices];runs=[]
        if style and abs(side)>.5:
            values=[station(p) for p in original];a=min(values);end=max(values)
            while end-a>1e-8:
                slot='wall_long' if end-a>style['slots']['wall_short']['nominal_length_m']+1e-8 else 'wall_short'
                b=min(end,a+style['slots'][slot]['nominal_length_m']);runs.append({'a':a,'b':b,'slot':slot});a=b
        else:runs=[{'slot':'corner' if piece['role']=='corner-trim' else ('door_frame' if opening and opening['kind']=='door' else 'window_frame') if piece['role']=='frame' else None}]
        for i,run in enumerate(runs):
            points=[list(p) for p in original]
            if 'a' in run:
                values=[station(p) for p in original];lo=min(values);hi=max(values)
                points=[[p[0]+dx*((run['a'] if abs(u-lo)<abs(u-hi) else run['b'])-u),p[1],p[2]+dz*((run['a'] if abs(u-lo)<abs(u-hi) else run['b'])-u)] for p,u in zip(points,values)]
            tile=material['tile_m'] if material else [1,1]
            uv=[]
            for p in points:
                if abs(normal[1])>.5:uv.append([p[0]/tile[0],p[2]/tile[1]])
                elif wall and piece['role']=='wall':uv.append([(station(p) if abs(side)>.5 else -dz*p[0]+dx*p[2])/tile[0],(p[1]-base)/tile[1]])
                else:uv.append([(p[2] if abs(normal[0])>.5 else p[0])/tile[0],(p[1]-base)/tile[1]])
            result.append({'id':f"{piece['id']}_{surface}_{face}_{i}",'surface_id':f"{wall['id']}:{surface}" if wall and piece['role']=='wall' else piece['id'],'slot':run['slot'],'points':points,'normal':list(normal),'uv':uv,'material_id':mid,'colour':colour,'roughness':material['roughness'] if material else .15 if piece['role']=='glass' else .85,'image':material['image'] if material else None})
    return result


def corner_boxes(storey,base):
    if len(storey['rooms'])>1 or len(storey['walls'])>4 or any(e['reversed'] for r in storey['rooms'] for e in r['boundary']):
        from app.room_plan import room_region,equal
        result=[]
        for room in storey['rooms']:
            region=room_region(storey,room)
            if not region['rectangular']:
                style=get_style(room.get('style_id'))
                if not style:continue
                slot=style['slots']['corner'];w=slot['width_m'];p=slot['projection_m'];t=region['thickness']/2;top=base+storey['height_m']
                # Keep original clockwise order, removing collinear segmentation only.
                raw=region['points'];ps=[v for i,v in enumerate(raw) if abs((v[0]-raw[i-1][0])*(raw[(i+1)%len(raw)][1]-v[1])-(v[1]-raw[i-1][1])*(raw[(i+1)%len(raw)][0]-v[0]))>1e-6]
                def sign(v):return (v>0)-(v<0)
                def ordered(a,b):return (min(a,b),max(a,b))
                for i,v in enumerate(ps):
                    a=ps[i-1];b=ps[(i+1)%len(ps)];dx,dz=v[0]-a[0],v[1]-a[1];ex,ez=b[0]-v[0],b[1]-v[1]
                    if dx*ez-dz*ex<=0:continue
                    incident=[wall for wall in storey['walls'] if any(equal(q,{'x':v[0],'z':v[1]}) for q in (wall['start'],wall['end']))]
                    if len(incident)!=2 or any(sum(any(e['wall_id']==wall['id'] for e in r['boundary']) for r in storey['rooms'])!=1 for wall in incident):continue
                    sx,sz=sign(dz)+sign(ez),-sign(dx)-sign(ex);x,z=v[0]+sx*t,v[1]+sz*t
                    result.append((f"{room['id']}_corner_vertex{i}_x",'corner-trim',(.24,.28,.32),*ordered(x-sx*w,x+sx*p),base,top,*ordered(z,z+sz*p)))
                    result.append((f"{room['id']}_corner_vertex{i}_z",'corner-trim',(.24,.28,.32),*ordered(x,x+sx*p),base,top,*ordered(z-sz*w,z)))
                continue
            t=region['thickness']/2;r={**region['rect'],'w':region['rect']['w']+2*t,'l':region['rect']['l']+2*t}
            mini={**storey,'walls':[],'rooms':[{**room,'boundary':[{**e,'reversed':False} for e in room['boundary']]}],'footprint':{'rect':r}}
            for piece in corner_boxes(mini,base):
                sx,sz=map(int,piece[0][len(room['id']+'_corner_'):].split('_')[:2]);p={'x':region['rect']['x']+sx*region['rect']['w']/2,'z':region['rect']['z']+sz*region['rect']['l']/2}
                incident=[w for w in storey['walls'] if any(equal(q,p) for q in (w['start'],w['end']))]
                if len(incident)==2 and all(sum(any(e['wall_id']==w['id'] for e in r['boundary']) for r in storey['rooms'])==1 for w in incident):result.append(piece)
        return result
    style=get_style(storey['rooms'][0].get('style_id'));fp=storey['footprint']
    if not style or not fp:return []
    r=fp['rect'];slot=style['slots']['corner'];w=slot['width_m'];p=slot['projection_m'];top=base+storey['height_m'];result=[]
    def ordered(a,b):return (min(a,b),max(a,b))
    for sx in (-1,1):
        for sz in (-1,1):
            x=r['x']+sx*r['w']/2;z=r['z']+sz*r['l']/2
            result.append((f"{storey['rooms'][0]['id']}_corner_{sx}_{sz}_x",'corner-trim',(.24,.28,.32),*ordered(x-sx*w,x+sx*p),base,top,*ordered(z,z+sz*p)))
            result.append((f"{storey['rooms'][0]['id']}_corner_{sx}_{sz}_z",'corner-trim',(.24,.28,.32),*ordered(x,x+sx*p),base,top,*ordered(z-sz*w,z)))
    return result
