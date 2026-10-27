"""Orthogonal joined-room validation and non-overlapping wall/slab coverage."""
import math
from shapely.geometry import Polygon, box
from app.opening_geometry import validate_openings

EPS=1e-6
def near(a,b):return abs(a-b)<EPS
def equal(a,b):return near(a['x'],b['x']) and near(a['z'],b['z'])
def on(p,w):
    return abs((p['x']-w['start']['x'])*(w['end']['z']-w['start']['z'])-(p['z']-w['start']['z'])*(w['end']['x']-w['start']['x']))<EPS and all(min(w['start'][k],w['end'][k])-EPS<=p[k]<=max(w['start'][k],w['end'][k])+EPS for k in ('x','z'))

def room_region(s,room):
    by_id={w['id']:w for w in s['walls']}
    try:walls=[by_id[e['wall_id']] for e in room['boundary']]
    except KeyError:raise ValueError('Room boundary references a missing wall.')
    vertices=[w['end'] if e['reversed'] else w['start'] for w,e in zip(walls,room['boundary'])]
    ends=[w['start'] if e['reversed'] else w['end'] for w,e in zip(walls,room['boundary'])]
    if any(not equal(p,vertices[(i+1)%len(vertices)]) for i,p in enumerate(ends)):raise ValueError('Room boundary must be a closed ordered loop.')
    poly=Polygon([(p['x'],p['z']) for p in vertices]);x0,z0,x1,z1=poly.bounds
    area=sum(p['x']*vertices[(i+1)%len(vertices)]['z']-vertices[(i+1)%len(vertices)]['x']*p['z'] for i,p in enumerate(vertices))/2
    if not poly.is_valid or not near(area,(x1-x0)*(z1-z0)) or any(not(near(w['start']['x'],w['end']['x']) or near(w['start']['z'],w['end']['z'])) for w in walls):raise ValueError('Rooms must be axis-aligned rectangles with clockwise boundaries.')
    return {'room':room,'walls':walls,'thickness':walls[0]['thickness_m'],'bounds':[x0,x1,z0,z1],'rect':{'x':(x0+x1)/2,'z':(z0+z1)/2,'w':x1-x0,'l':z1-z0}}

def room_plan(s):
    if s['kind']!='floor' or not s['rooms'] or not s['footprint']:raise ValueError('A room plan needs a floor and closed rooms.')
    if len(s['rooms'])>100:raise ValueError('Use at most 100 rectangular rooms per storey.')
    regions=[room_region(s,r) for r in s['rooms']];t=s['walls'][0]['thickness_m'];uses={w['id']:[] for w in s['walls']}
    for r in regions:
        if min(r['rect']['w'],r['rect']['l'])-t<.5-EPS:raise ValueError('Room needs at least 0.5 m clear interior width and length.')
        for e in r['room']['boundary']:uses[e['wall_id']].append({'room':r['room'],'reversed':e['reversed']})
    for w in s['walls']:
        refs=uses[w['id']]
        if not refs or len(refs)>2 or len(refs)==2 and refs[0]['reversed']==refs[1]['reversed']:raise ValueError('A shared wall needs opposite references from two rooms.')
        if not near(w['thickness_m'],t) or w['height_m'] is not None and not near(w['height_m'],s['height_m']):raise ValueError('Joined rooms share the storey wall thickness and height.')
        if math.hypot(w['end']['x']-w['start']['x'],w['end']['z']-w['start']['z'])<=t+EPS:raise ValueError('Keep junctions more than one wall thickness apart.')
    for i,r in enumerate(regions):
        for other in regions[:i]:
            if box(r['bounds'][0],r['bounds'][2],r['bounds'][1],r['bounds'][3]).intersection(box(other['bounds'][0],other['bounds'][2],other['bounds'][1],other['bounds'][3])).area>EPS:raise ValueError('Room interiors cannot overlap.')
    for i,a in enumerate(s['walls']):
        for b in s['walls'][:i]:
            h=near(a['start']['z'],a['end']['z']);bh=near(b['start']['z'],b['end']['z'])
            if h==bh:
                axis,other=('x','z') if h else ('z','x')
                if near(a['start'][other],b['start'][other]) and min(max(a['start'][axis],a['end'][axis]),max(b['start'][axis],b['end'][axis]))-max(min(a['start'][axis],a['end'][axis]),min(b['start'][axis],b['end'][axis]))>EPS:raise ValueError('Coincident walls must share one identity.')
            else:
                p={'x':b['start']['x'] if h else a['start']['x'],'z':a['start']['z'] if h else b['start']['z']}
                if on(p,a) and on(p,b) and (not any(equal(p,v) for v in (a['start'],a['end'])) or not any(equal(p,v) for v in (b['start'],b['end']))):raise ValueError('Split walls at every junction.')
    reached={regions[0]['room']['id']}
    while True:
        before=len(reached)
        for refs in uses.values():
            if any(r['room']['id'] in reached for r in refs):reached.update(r['room']['id'] for r in refs)
        if len(reached)==before:break
    if len(reached)!=len(regions):raise ValueError('Each room must join another room along a shared wall.')
    bounds=[min(r['bounds'][0] for r in regions)-t/2,max(r['bounds'][1] for r in regions)+t/2,min(r['bounds'][2] for r in regions)-t/2,max(r['bounds'][3] for r in regions)+t/2];f=s['footprint']['rect']
    if not all(near(a,b) for a,b in zip([f['x']-f['w']/2,f['x']+f['w']/2,f['z']-f['l']/2,f['z']+f['l']/2],bounds)):raise ValueError('Storey footprint must bound its rooms.')
    validate_openings(s)
    return {'regions':regions,'uses':uses,'thickness':t,'bounds':bounds}

def wall_bounds(s,w,base):
    h=near(w['start']['z'],w['end']['z']);t=w['thickness_m']/2
    def adjust(p):
        ns=[v for v in s['walls'] if v['id']!=w['id'] and any(equal(q,p) for q in (v['start'],v['end']))]
        if not h and any(near(v['start']['z'],v['end']['z']) for v in ns):return -t
        return 0 if any(near(v['start']['z'],v['end']['z'])==h for v in ns) else t
    lo,hi=sorted([w['start'],w['end']],key=lambda p:p['x'] if h else p['z']);a,b=adjust(lo),adjust(hi)
    return [lo['x']-a,hi['x']+b,base,base+s['height_m'],lo['z']-t,lo['z']+t] if h else [lo['x']-t,lo['x']+t,base,base+s['height_m'],lo['z']-a,hi['z']+b]

def plan_slabs(s,base,slab):
    plan=room_plan(s);t=plan['thickness']/2
    rs=[{**r,'b':[r['bounds'][0]-t,r['bounds'][1]+t,r['bounds'][2]-t,r['bounds'][3]+t]} for r in plan['regions']]
    xs=sorted(set(v for r in rs for v in r['b'][:2]));zs=sorted(set(v for r in rs for v in r['b'][2:]));out=[]
    for i in range(len(xs)-1):
        for j in range(len(zs)-1):
            x,z=(xs[i]+xs[i+1])/2,(zs[j]+zs[j+1])/2
            r=next((r for r in rs if r['b'][0]-EPS<x<r['b'][1]+EPS and r['b'][2]-EPS<z<r['b'][3]+EPS),None)
            if r:out.append((f"{r['room']['id']}_floor_{i}_{j}",'slab',(.57,.53,.46),xs[i],xs[i+1],base-slab,base,zs[j],zs[j+1]))
    return out
