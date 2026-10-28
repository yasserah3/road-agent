"""Storey-owned columns, exterior cladding and balcony solids; browser parity."""
import math
from shapely.geometry import Polygon,box
from shapely.ops import unary_union
from app.room_plan import room_plan
E=1e-6
def finite(v,lo,hi,label):
    if isinstance(v,bool) or not isinstance(v,(int,float)) or not math.isfinite(v) or not lo<=v<=hi:raise ValueError(f'{label} must be between {lo} and {hi} m.')
def feature_boxes(s,base=0):
    fs=s.get('features') or []
    if not fs:return []
    if s['kind']!='floor' or not s['rooms']:raise ValueError('Architectural additions need a hollow room floor.')
    if len(fs)>128:raise ValueError('Use at most 128 architectural additions per floor.')
    plan=room_plan(s);out=[];ids=set();envelope=unary_union([Polygon(r['points']).buffer(plan['thickness']/2,join_style=2) for r in plan['regions']])
    def emit(f,suffix,role,bounds,material=...):
        if len(out)>=20000:raise ValueError('Architectural additions exceed the piece limit.')
        out.append({'id':f['id']+'_'+suffix,'feature_id':f['id'],'role':role,'bounds':bounds,'material_id':f['material_id'] if material is ... else material})
    for f in fs:
        if f['id'] in ids:raise ValueError('Duplicate architectural addition identity.')
        ids.add(f['id'])
        if f['kind'] not in ('column','wall-column','cladding','balcony'):raise ValueError('Unknown architectural addition.')
        for k,lo,hi,label in [('x',-5000,5000,'Column X'),('z',-5000,5000,'Column Z'),('width_m',.1,200,'Width'),('depth_m',.1,10,'Depth'),('thickness_m',.01,.5,'Panel/slab thickness'),('offset_m',0,10000,'Wall offset'),('railing_height_m',.4,2,'Railing height')]:finite(f[k],lo,hi,label)
        bottom=(f.get('base_m') or 0) if f['kind']=='cladding' else 0;finite(bottom,0,s['height_m'],'Cladding base')
        h=s['height_m'] if f['kind'] in ('column','wall-column') else (s['height_m']-bottom if f['height_m'] is None else f['height_m']);finite(h,.1,s['height_m']-bottom,'Height')
        if f['kind']=='column':
            rect=box(f['x']-f['width_m']/2,f['z']-f['depth_m']/2,f['x']+f['width_m']/2,f['z']+f['depth_m']/2)
            if not any(rect.difference(Polygon(r['points']).buffer(-plan['thickness']/2,join_style=2)).area<E for r in plan['regions']):raise ValueError('Place the entire interior column inside one clear room floor.')
            emit(f,'body','column',[f['x']-f['width_m']/2,f['x']+f['width_m']/2,base,base+h,f['z']-f['depth_m']/2,f['z']+f['depth_m']/2]);continue
        w=next((w for w in s['walls'] if w['id']==f['wall_id']),None);refs=plan['uses'].get(f['wall_id'])
        if not w or len(refs or [])!=1:raise ValueError('Choose an exterior wall on this floor. Shared interior walls cannot host exterior additions.')
        length=math.hypot(w['end']['x']-w['start']['x'],w['end']['z']-w['start']['z']);dx=(w['end']['x']-w['start']['x'])/length;dz=(w['end']['z']-w['start']['z'])/length;sign=-1 if refs[0]['reversed'] else 1;nx,nz=sign*dz,-sign*dx;t=w['thickness_m']/2
        a=f['offset_m']-f['width_m']/2 if f['kind']=='wall-column' else f['offset_m'];b=a+f['width_m']
        if a<-E or b>length+E:raise ValueError('Width and offset must fit along the selected wall.')
        def face_box(a,b,d0,d1,y0,y1):
            ps=[(w['start']['x']+dx*u+nx*d,w['start']['z']+dz*u+nz*d) for u in (a,b) for d in (d0,d1)]
            return [min(p[0] for p in ps),max(p[0] for p in ps),y0,y1,min(p[1] for p in ps),max(p[1] for p in ps)]
        holes=[o for o in s['openings'] if o['wall_id']==w['id']]
        if f['kind']=='wall-column':
            if any(a<o['offset_m']+o['width_m']-E and b>o['offset_m']+E and o['sill_m']<h-E for o in holes):raise ValueError('An exterior column would block a door or window.')
            emit(f,'body','column',face_box(a,b,t,t+f['depth_m'],base,base+h))
        elif f['kind']=='cladding':
            cuts=sorted([a,b]+[v for o in holes for v in (o['offset_m'],o['offset_m']+o['width_m']) if a<v<b])
            for i,(lo,hi) in enumerate(zip(cuts,cuts[1:])):
                if hi-lo<E:continue
                hole=next((o for o in holes if o['offset_m']<(lo+hi)/2<o['offset_m']+o['width_m']),None)
                spans=[(bottom,min(bottom+h,hole['sill_m'])),(hole['sill_m']+hole['height_m'],bottom+h)] if hole else [(bottom,bottom+h)]
                for j,(y0,y1) in enumerate(spans):
                    if y1-y0>E:emit(f,f'panel_{i}_{j}','cladding',face_box(lo,hi,t,t+f['thickness_m'],base+y0,base+y1))
        else:
            finite(f['depth_m'],.5,10,'Balcony projection');slab=face_box(a,b,t,t+f['depth_m'],base-f['thickness_m'],base)
            if box(slab[0],slab[4],slab[1],slab[5]).intersection(envelope).area>E:raise ValueError('Balcony projection intersects another room.')
            emit(f,'slab','balcony',slab)
            if f['railing']:
                edges=[((a,t),(a,t+f['depth_m'])),((a,t+f['depth_m']),(b,t+f['depth_m'])),((b,t+f['depth_m']),(b,t))];posts=set()
                for i,(p,q) in enumerate(edges):
                    for j,y in [(0,f['railing_height_m']),(1,f['railing_height_m']*.5)]:emit(f,f'rail_{i}_{j}','balcony-rail',face_box(min(p[0],q[0])-.025,max(p[0],q[0])+.025,min(p[1],q[1])-.025,max(p[1],q[1])+.025,base+y-.05,base+y),f['railing_material_id'])
                    n=math.ceil(math.hypot(q[0]-p[0],q[1]-p[1])/1.5)
                    for j in range(n+1):
                        u=p[0]+(q[0]-p[0])*j/n;d=p[1]+(q[1]-p[1])*j/n;key=(round(u,6),round(d,6))
                        if key in posts:continue
                        posts.add(key);emit(f,f'post_{len(posts)}','balcony-post',face_box(u-.035,u+.035,d-.035,d+.035,base,base+f['railing_height_m']),f['railing_material_id'])
    for p in out:
        f=next(f for f in fs if f['id']==p['feature_id'])
        if p['role'] not in ('column','cladding') or f['kind']=='column':continue
        b=p['bounds']
        if box(b[0],b[4],b[1],b[5]).intersection(envelope).area>E:raise ValueError('Exterior addition intersects another part of the building.')
    bodies=[p for p in out if p['role'] in ('column','balcony')]
    for i,p in enumerate(bodies):
        for q in bodies[:i]:
            a,b=p['bounds'],q['bounds']
            if all(min(a[k+1],b[k+1])-max(a[k],b[k])>E for k in (0,2,4)):raise ValueError('Columns and balcony slabs cannot overlap.')
    if any(abs(p['bounds'][i])>5000 for p in out for i in (0,1,4,5)):raise ValueError('Addition exceeds the building coordinate range.')
    return out
