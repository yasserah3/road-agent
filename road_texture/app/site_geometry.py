"""Site geometry shared with ui/site-model.js. Rectangular union, supports and modular fences."""
import math
from shapely.geometry import LineString
EPS=1e-6
def near(a,b):return abs(a-b)<EPS
def inside(p,r):return r[0]-EPS<p[0]<r[1]+EPS and r[2]-EPS<p[1]<r[3]+EPS
def key(p):return tuple(round(v,6) for v in p)
def rect_bounds(r):return [r['x']-r['w']/2,r['x']+r['w']/2,r['z']-r['l']/2,r['z']+r['l']/2]
def finite(v,lo,hi,label):
    if not isinstance(v,(int,float)) or isinstance(v,bool) or not math.isfinite(v) or not lo<=v<=hi:raise ValueError(f'{label} must be between {lo} and {hi} m.')
def ground_rects(b):
    if not b['storeys'] or not b['storeys'][0]['footprint']:return []
    s=b['storeys'][0]
    if not s['rooms']:return [rect_bounds(s['footprint']['rect'])]
    from app.room_plan import room_region,polygon_tiles
    regions=[room_region(s,r) for r in s['rooms']]
    if any(not r['rectangular'] for r in regions):return [tile for r in regions for tile in polygon_tiles(r['points'],r['thickness']/2)]
    out=[]
    for r in s['rooms']:
        ws=[next((w for w in s['walls'] if w['id']==e['wall_id']),None) for e in r['boundary']]
        if any(w is None for w in ws):raise ValueError('Room boundary references a missing wall.')
        t=ws[0]['thickness_m']/2;ps=[p for w in ws for p in (w['start'],w['end'])]
        out.append([min(p['x'] for p in ps)-t,max(p['x'] for p in ps)+t,min(p['z'] for p in ps)-t,max(p['z'] for p in ps)+t])
    return out

def coverage(rects,subtract=None):
    subtract=subtract or []
    if not rects:return {'tiles':[],'edges':[]}
    xs=sorted({v for r in rects+subtract for v in r[:2]});zs=sorted({v for r in rects+subtract for v in r[2:]});cells=set()
    for j in range(len(zs)-1):
        for i in range(len(xs)-1):
            p=[(xs[i]+xs[i+1])/2,(zs[j]+zs[j+1])/2]
            if any(inside(p,r) for r in rects) and not any(inside(p,r) for r in subtract):cells.add((i,j))
    strips=[];raw=[]
    for j in range(len(zs)-1):
        start=None
        for i in range(len(xs)):
            filled=(i,j) in cells
            if filled and start is None:start=i
            if not filled and start is not None:strips.append([xs[start],xs[i],zs[j],zs[j+1]]);start=None
            if not filled:continue
            if (i,j-1) not in cells:raw.append({'a':[xs[i],zs[j]],'b':[xs[i+1],zs[j]],'side':'front'})
            if (i+1,j) not in cells:raw.append({'a':[xs[i+1],zs[j]],'b':[xs[i+1],zs[j+1]],'side':'right'})
            if (i,j+1) not in cells:raw.append({'a':[xs[i+1],zs[j+1]],'b':[xs[i],zs[j+1]],'side':'back'})
            if (i-1,j) not in cells:raw.append({'a':[xs[i],zs[j+1]],'b':[xs[i],zs[j]],'side':'left'})
    tiles=[]
    for r in strips:
        old=next((t for t in tiles if near(t[0],r[0]) and near(t[1],r[1]) and near(t[3],r[2])),None)
        if old is not None:old[3]=r[3]
        else:tiles.append(r[:])
    edges=[]
    for side in ('front','right','back','left'):
        axis=0 if side in ('front','back') else 1;other=1-axis;sign=1 if side in ('front','right') else -1
        ordered=sorted((e for e in raw if e['side']==side),key=lambda e:(e['a'][other],sign*e['a'][axis]))
        for e in ordered:
            if edges and edges[-1]['side']==side and key(edges[-1]['b'])==key(e['a']):edges[-1]['b']=e['b']
            else:edges.append(dict(e))
    return {'tiles':tiles,'edges':edges}

def path_segments(f):
    ps=f['points']
    if not 2<=len(ps)<=32:raise ValueError('Fence needs 2 to 32 points.')
    if f['closed'] and len(ps)<4:raise ValueError('A closed fence needs at least four corners.')
    for p in ps:
        finite(p['x'],-5000,5000,'Fence X');finite(p['z'],-5000,5000,'Fence Z')
    if len({key([p['x'],p['z']]) for p in ps})!=len(ps):raise ValueError('Do not repeat fence points; use Close loop instead.')
    seq=ps+[ps[0]] if f['closed'] else ps;segments=[]
    for a,b in zip(seq,seq[1:]):
        n=math.hypot(a['x']-b['x'],a['z']-b['z'])
        if n<.3-EPS or n>200+EPS or not(near(a['x'],b['x']) or near(a['z'],b['z'])):raise ValueError('Fence segments must be horizontal or vertical, from 0.3 to 200 m long.')
        segments.append({'a':[a['x'],a['z']],'b':[b['x'],b['z']]})
    if not LineString([(p['x'],p['z']) for p in seq]).is_simple:raise ValueError('Fence runs cannot cross or overlap themselves.')
    return segments

def site_boxes(b):
    s=b.get('site')
    if not s:return []
    plot=s.get('plot')
    if plot:
        for field in ('w','l'):finite(plot[field],1,1000,'Plot size')
        if any(abs(v)>5000 for v in rect_bounds(plot)):raise ValueError('Plot exceeds the supported coordinate range.')
    h=s['foundation_height_m'];slab=b['defaults']['slab_thickness_m'];ground=ground_rects(b);floor_ground=-slab if b['storeys'] and b['storeys'][0]['rooms'] else 0
    for field,lo,hi,label in [('foundation_height_m',0,10,'Foundation height'),('deck_elevation_m',-10,10,'Deck elevation'),('deck_thickness_m',.05,1,'Deck thickness'),('deck_fence_height_m',.4,3,'Fence height'),('deck_fence_spacing_m',.4,5,'Post spacing'),('entry_width_m',0,5,'Entry width')]:finite(s[field],lo,hi,label)
    if (h>0 or s['decks']) and not ground:raise ValueError('Draw the ground floor before adding foundations or decks.')
    result=[]
    def emit(id,role,bounds,material_id,entity_id=None):
        if len(result)>=20000:raise ValueError('Site exceeds the 20,000-piece limit. Reduce fence length or increase post spacing.')
        if all(bounds[i+1]-bounds[i]>EPS for i in (0,2,4)):result.append({'id':id,'role':role,'bounds':bounds,'material_id':material_id,'entity_id':entity_id})
    if h>0:
        for i,r in enumerate(coverage(ground)['tiles']):emit(f'site_foundation_{i}','foundation',[r[0],r[1],floor_ground,h+floor_ground,r[2],r[3]],s['foundation_material'])
    rects=[]
    for d in s['decks']:
        r=d['rect']
        for field,lo,hi,label in [('x',-5000,5000,'Deck X'),('z',-5000,5000,'Deck Z'),('w',.5,200,'Deck width'),('l',.5,200,'Deck length')]:finite(r[field],lo,hi,label)
        r=rect_bounds(r)
        if any(abs(v)>5000 for v in r):raise ValueError('Deck exceeds the supported coordinate range.')
        if not coverage([r],ground)['tiles']:raise ValueError('A deck must extend beyond the ground-floor walls.')
        rects.append(r)
    merged=coverage(rects,ground);top=h+s['deck_elevation_m'];bottom=top-s['deck_thickness_m']
    if s['decks'] and bottom<floor_ground-EPS:raise ValueError('Deck underside is below ground. Raise its elevation or reduce its thickness.')
    deck_posts={};fence_posts={};runs=[]
    def fence(segments,base,height,spacing,material,prefix,entity=None):
        finite(height,.4,3,'Fence height');finite(spacing,.4,5,'Post spacing');finite(base-floor_ground,0,30,'Fence base')
        for index,e in enumerate(segments):
            for old,old_base in runs:
                if not near(base,old_base):continue
                hit=LineString([e['a'],e['b']]).intersection(LineString([old['a'],old['b']]))
                if hit.is_empty:continue
                if hit.length>EPS:raise ValueError('Fence runs at the same elevation cannot overlap.')
                if hit.geom_type!='Point' or not(any(key(p)==key([hit.x,hit.y]) for p in [e['a'],e['b']]) and any(key(p)==key([hit.x,hit.y]) for p in [old['a'],old['b']])):raise ValueError('Fence runs must meet at endpoints rather than cross.')
            runs.append((e,base))
            n=math.dist(e['a'],e['b']);count=math.ceil(n/spacing);dx=(e['b'][0]-e['a'][0])/n;dz=(e['b'][1]-e['a'][1])/n
            for i in range(count+1):
                p=[e['a'][0]+dx*n*i/count,e['a'][1]+dz*n*i/count];k=key([*p,base])
                if k not in fence_posts:
                    emit(f'{prefix}_post_{index}_{i}','fence-post',[p[0]-.05,p[0]+.05,base,base+height,p[1]-.05,p[1]+.05],material,entity);fence_posts[k]=result[-1]
                else:fence_posts[k]['bounds'][3]=max(fence_posts[k]['bounds'][3],base+height)
            for i in range(count):
                for rail in range(2):
                    a=n*i/count+.05;c=n*(i+1)/count-.05;y=base+height*(.35 if rail==0 else .85)
                    if c>a:emit(f'{prefix}_rail_{index}_{i}_{rail}','fence-rail',[min(e['a'][0]+dx*a,e['a'][0]+dx*c)-abs(dz)*.03,max(e['a'][0]+dx*a,e['a'][0]+dx*c)+abs(dz)*.03,y-.035,y+.035,min(e['a'][1]+dz*a,e['a'][1]+dz*c)-abs(dx)*.03,max(e['a'][1]+dz*a,e['a'][1]+dz*c)+abs(dx)*.03],material,entity)
    for i,r in enumerate(merged['tiles']):
        emit(f'site_deck_{i}','deck',[r[0],r[1],bottom,top,r[2],r[3]],s['deck_material'])
        for x in r[:2]:
            for z in r[2:]:deck_posts[key([x,z])]=[x,z]
    edges=[]
    for e in merged['edges']:
        axis=0 if near(e['a'][1],e['b'][1]) else 1;sign=1 if e['b'][axis]>e['a'][axis] else -1
        cuts=sorted({e['a'][axis],e['b'][axis],*(v for r in ground for v in (r[:2] if axis==0 else r[2:]) if min(e['a'][axis],e['b'][axis])+EPS<v<max(e['a'][axis],e['b'][axis])-EPS)},reverse=sign<0)
        for i in range(len(cuts)-1):
            a=e['a'][:];c=e['b'][:];a[axis]=cuts[i];c[axis]=cuts[i+1];dx=c[0]-a[0];dz=c[1]-a[1];n=math.hypot(dx,dz);p=[(a[0]+c[0])/2+dz/n*.001,(a[1]+c[1])/2-dx/n*.001]
            if any(inside(p,r) for r in ground):continue
            if edges and edges[-1]['side']==e['side'] and key(edges[-1]['b'])==key(a):edges[-1]['b']=c
            else:edges.append({'a':a,'b':c,'side':e['side']})
    choices=sorted((e for e in edges if e['side']==s['entry_side']),key=lambda e:-math.dist(e['a'],e['b']));entry=choices[0] if choices else None
    if entry and s['entry_width_m']>0 and s['deck_fence']:
        n=math.dist(entry['a'],entry['b'])
        if n<s['entry_width_m']+.5:raise ValueError('Deck entry is too wide for its fence edge. Reduce entry width.')
        dx=(entry['b'][0]-entry['a'][0])/n;dz=(entry['b'][1]-entry['a'][1])/n;a=(n-s['entry_width_m']-.1)/2;c=(n+s['entry_width_m']+.1)/2
        edges=[p for e in edges for p in ([e] if e is not entry else [{'a':e['a'],'b':[e['a'][0]+dx*a,e['a'][1]+dz*a]},{'a':[e['a'][0]+dx*c,e['a'][1]+dz*c],'b':e['b']}])]
    for e in edges:
        n=math.dist(e['a'],e['b']);count=max(1,math.ceil(n/2))
        for i in range(count+1):
            p=[e['a'][0]+(e['b'][0]-e['a'][0])*i/count,e['a'][1]+(e['b'][1]-e['a'][1])*i/count];deck_posts[key(p)]=p
    if s['deck_supports'] and bottom>floor_ground+EPS:
        for i,p in enumerate(deck_posts.values()):emit(f'site_support_{i}','deck-support',[p[0]-.07,p[0]+.07,floor_ground,bottom,p[1]-.07,p[1]+.07],s['deck_material'])
    if s['deck_fence']:fence(edges,top,s['deck_fence_height_m'],s['deck_fence_spacing_m'],s['deck_fence_material'],'site_deck_fence')
    for f in s['fences']:
        finite(f['base_m'],0,10,'Fence elevation');fence(path_segments(f),floor_ground+f['base_m'],f['height_m'],f['post_spacing_m'],f['material_id'],f['id'],f['id'])
    return result
