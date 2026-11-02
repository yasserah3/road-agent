"""Storey-to-storey stair solids and automatically derived upper slab openings."""
import math
from app.spiral_stairs import spiral_layout
from app.stair_railings import stair_railings
from app.stair_opening_rails import opening_rail_segments
from shapely.geometry import box,Polygon
from shapely.ops import unary_union
from app.room_plan import room_plan
from app.feature_geometry import feature_boxes
E=1e-6

def stair_layout(s,height,base=0):
    if s['type'] not in ('straight','l','u','spiral') or s['turn'] not in ('left','right') or type(s['rotation_deg']) is not int or s['rotation_deg'] not in (0,90,180,270):raise ValueError('choose a valid stair type, turn and direction')
    def finite(v,lo,hi,label):
        if not isinstance(v,(int,float)) or isinstance(v,bool) or not math.isfinite(v) or not lo<=v<=hi:raise ValueError(f'{label} must be between {lo} and {hi}')
    finite(s['x'],-5000,5000,'Start X');finite(s['z'],-5000,5000,'Start Z');finite(s['width_m'],.5,5,'Stair width');finite(s['run_m'],.5,30,'Flight run');finite(s['landing_m'],s['width_m'],5,'Landing length');finite(s['gap_m'],0,3,'Flight gap')
    if type(s['steps']) is not int or not 4<=s['steps']<=128:raise ValueError('use 4–128 steps')
    finite(height/s['steps'],.05,.5,'Riser height')
    if s['type']=='spiral':return spiral_layout(s,height,base)
    n1=s['steps'] if s['type']=='straight' else math.ceil(s['steps']/2);n2=s['steps']-n1;w=s['width_m'];flight=s['run_m']/(1 if s['type']=='straight' else 2);landing=s['landing_m'];gap=s['gap_m']
    if flight/n1<.1-E or n2 and flight/n2<.1-E:raise ValueError('increase the run or reduce steps: each tread needs at least 0.1 m')
    mirror=-1 if s['type']!='straight' and s['turn']=='left' else 1
    def point(u,v):
        u*=mirror;r=s['rotation_deg']
        return (s['x']-v,s['z']+u) if r==90 else (s['x']-u,s['z']-v) if r==180 else (s['x']+v,s['z']-u) if r==270 else (s['x']+u,s['z']+v)
    def rect(bounds):
        u0,u1,v0,v1=bounds;ps=[point(u0,v0),point(u1,v0),point(u1,v1),point(u0,v1)]
        return [min(p[0] for p in ps),max(p[0] for p in ps),min(p[1] for p in ps),max(p[1] for p in ps)]
    pieces=[]
    def emit(suffix,role,r,y):
        b=rect(r);pieces.append({'id':s['id']+'_'+suffix,'stair_id':s['id'],'role':role,'bounds':[b[0],b[1],base,base+y,b[2],b[3]],'material_id':s['material_id']})
    for i in range(n1):emit('step_'+str(i),'stair-step',[-w/2,w/2,i*flight/n1,(i+1)*flight/n1],height*(i+1)/s['steps'])
    holes=[[-w/2,w/2,0,flight]];exit=[-w/2,w/2,flight,flight+landing]
    if s['type']=='l':
        u=landing-w/2;v=flight+landing-w;emit('landing','stair-landing',[-w/2,u,flight,flight+landing],height*n1/s['steps']);holes.extend([[-w/2,u,flight,flight+landing],[u,u+flight,v,v+w]])
        for i in range(n2):emit('step_'+str(n1+i),'stair-step',[u+i*flight/n2,u+(i+1)*flight/n2,v,v+w],height*(n1+i+1)/s['steps'])
        exit=[u+flight,u+flight+landing,v,v+w]
    elif s['type']=='u':
        u=w+gap;emit('landing','stair-landing',[-w/2,u+w/2,flight,flight+landing],height*n1/s['steps']);holes=[[-w/2,u+w/2,0,flight+landing]]
        for i in range(n2):emit('step_'+str(n1+i),'stair-step',[u-w/2,u+w/2,flight-(i+1)*flight/n2,flight-i*flight/n2],height*(n1+i+1)/s['steps'])
        exit=[u-w/2,u+w/2,-landing,0]
    opening_segments=opening_rail_segments(holes,exit,height)
    entry=rect([-w/2,w/2,-landing,0]);holes=[rect(r) for r in holes];exit=rect(exit)
    if any(abs(v)>5000 for r in [*holes,entry,exit] for v in r):raise ValueError('stairs exceed the building coordinate range')
    pieces.extend(stair_railings(s,height,base,point));pieces.extend(stair_railings(s,height,base,point,opening_segments))
    return {'pieces':pieces,'holes':holes,'entry':entry,'exit':exit,'riser_m':height/s['steps'],'tread_m':flight/n1}

def validate_stairs(model):
    if not any(s.get('stairs') for s in model['storeys']):return
    ids=set();clear={};layouts={}
    def indoor(s):
        if s['id'] not in clear:
            plan=room_plan(s);outdoor={f.get('balcony_room_id') for f in s.get('features') or [] if f.get('balcony_type')=='interior'}
            clear[s['id']]=unary_union([Polygon(r['points']).buffer(-plan['thickness']/2,join_style=2) for r in plan['regions'] if r['room']['id'] not in outdoor])
        return clear[s['id']]
    def poly(r):return box(r[0],r[2],r[1],r[3])
    def overlap(a,b):return min(a[1],b[1])-max(a[0],b[0])>E and min(a[3],b[3])-max(a[2],b[2])>E
    def fits(s,rects):
        if any(poly(r).difference(indoor(s)).area>E for r in rects):raise ValueError('stairs, their landings and the opening must fit inside clear indoor space on both floors')
    for i,source in enumerate(model['storeys']):
        if not source.get('stairs'):continue
        if len(source['stairs'])>32:raise ValueError('use at most 32 stairs per floor')
        target=model['storeys'][i+1] if i+1<len(model['storeys']) else None
        if source['kind']!='floor' or not source['rooms'] or not target or target['kind']!='floor' or not target['rooms']:raise ValueError('stairs need a hollow room floor immediately above their starting floor')
        own=[]
        for stair in source['stairs']:
            if stair['id'] in ids:raise ValueError('duplicate stair identity')
            ids.add(stair['id']);layout=stair_layout(stair,source['height_m']);fits(source,[*layout.get('footprint',layout['holes']),layout['entry']]);fits(target,[*layout['holes'],layout['exit']])
            if layout.get('upper_landing') and any(not p.get('opening_guard') and p['role'] in ('stair-handrail','stair-post','stair-infill') and overlap([p['bounds'][0],p['bounds'][1],p['bounds'][4],p['bounds'][5]],layout['upper_landing']) and min(p['bounds'][3],source['height_m'])-max(p['bounds'][2],source['height_m']-model['defaults']['slab_thickness_m'])>E for p in layout['pieces']):raise ValueError('the spiral railing intersects the upper landing; reduce its height or the slab thickness')
            for floor in (source,target):
                for p in feature_boxes(floor):
                    if p['role']!='column':continue
                    b=p['bounds'];access=layout['entry'] if floor is source else layout['exit']
                    if any(overlap(r,[b[0],b[1],b[4],b[5]]) for r in [*(layout.get('footprint',layout['holes']) if floor is source else layout['holes']),access]):raise ValueError('stairs or their landing would intersect a column')
            for other in own:
                if any(overlap(a,b) for a in layout.get('footprint',layout['holes']) for b in other.get('footprint',other['holes'])) or any(overlap(a,b) for a in layout.get('footprint',layout['holes']) for b in (other['entry'],other['exit'])) or any(overlap(a,b) for a in other.get('footprint',other['holes']) for b in (layout['entry'],layout['exit'])):raise ValueError('stairs and their access landings cannot block another staircase')
            own.append(layout)
        layouts[i]=own
    for i,own in layouts.items():
        if any(overlap(a['entry'],b) for a in own for incoming in layouts.get(i-1,[]) for b in incoming['holes']):raise ValueError('the stair entry needs intact floor beside the incoming stair opening')

def stairs_for_storey(model,index,base=0):
    s=model['storeys'][index]
    own=[p for stair in s.get('stairs') or [] for p in stair_layout(stair,s['height_m'],base)['pieces'] if not p.get('opening_guard')]
    if index<1:return own
    previous=model['storeys'][index-1];guards=[p for stair in previous.get('stairs') or [] for p in stair_layout(stair,previous['height_m'],base-previous['height_m'])['pieces'] if p.get('opening_guard')]
    if not guards:return own
    plan=room_plan(s);outdoor={f.get('balcony_room_id') for f in s.get('features') or [] if f.get('balcony_type')=='interior'};floor=unary_union([Polygon(r['points']).buffer(-plan['thickness']/2,join_style=2) for r in plan['regions'] if r['room']['id'] not in outdoor]);holes=unary_union([box(r[0],r[2],r[1],r[3]) for r in stair_openings(model,index)]);columns=[box(p['bounds'][0],p['bounds'][4],p['bounds'][1],p['bounds'][5]) for p in feature_boxes(s) if p['role']=='column']
    def supported(p):
        b=p['bounds'];shape=box(b[0],b[4],b[1],b[5]);return shape.difference(floor).area<1e-8 and shape.intersection(holes).area<1e-8 and not any(shape.intersection(c).area>1e-8 for c in columns)
    return own+[p for p in guards if supported(p)]

def stair_openings(model,index):
    if index<1:return []
    source=model['storeys'][index-1]
    return [r for stair in source.get('stairs') or [] for r in stair_layout(stair,source['height_m'])['holes']]
