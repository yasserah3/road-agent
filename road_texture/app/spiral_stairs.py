"""Closed annular tread sectors, centre column and an upper landing for one turn."""
import math
from app.stair_railings import stair_railings
from app.stair_opening_rails import opening_rail_segments

def spiral_layout(s,height,base=0):
    R=s.get('spiral_radius_m') if s.get('spiral_radius_m') is not None else 1.5;w=s['width_m'];inner=R-w;L=s['landing_m']
    if isinstance(R,bool) or not isinstance(R,(int,float)) or not math.isfinite(R) or not .75<=R<=5 or inner<.12-1e-8:raise ValueError('spiral radius must be 0.75–5 m and at least flight width + 0.12 m')
    if s['steps']<8:raise ValueError('spiral stairs need at least 8 steps per turn')
    tread=2*math.pi*(inner+w*2/3)/s['steps']
    if tread<.1:raise ValueError('increase the spiral radius or reduce the step count')
    mirror=-1 if s['turn']=='left' else 1
    def point(u,v):
        u*=mirror;r=s['rotation_deg'];return (s['x']-v,s['z']+u) if r==90 else (s['x']-u,s['z']-v) if r==180 else (s['x']+v,s['z']-u) if r==270 else (s['x']+u,s['z']+v)
    def polar(r,a):return [r*math.sin(a),-r*math.cos(a)]
    def rect(r):
        ps=[point(u,v) for u,v in [(r[0],r[2]),(r[1],r[2]),(r[1],r[3]),(r[0],r[3])]];return [min(p[0] for p in ps),max(p[0] for p in ps),min(p[1] for p in ps),max(p[1] for p in ps)]
    pieces=[];rise=height/s['steps'];thickness=min(.12,rise*.6)
    def prism(name,role,polygon,y0,y1):
        ps=[point(*p) for p in polygon];area=sum(p[0]*ps[(i+1)%len(ps)][1]-ps[(i+1)%len(ps)][0]*p[1] for i,p in enumerate(ps))
        if area<0:ps.reverse()
        lower=[[p[0],base+y0,p[1]] for p in ps];upper=[[p[0],base+y1,p[1]] for p in ps];faces=[lower,list(reversed(upper))]
        for i in range(len(ps)):
            j=(i+1)%len(ps);faces.append([lower[i],upper[i],upper[j],lower[j]])
        pieces.append({'id':s['id']+'_'+name,'stair_id':s['id'],'role':role,'material_id':s['material_id'],'rail_faces':faces,'bounds':[min(p[0] for p in ps),max(p[0] for p in ps),base+y0,base+y1,min(p[1] for p in ps),max(p[1] for p in ps)]})
    subdivisions=max(1,math.ceil(360/s['steps']/5))
    for i in range(s['steps']):
        for j in range(subdivisions):
            a=2*math.pi*(i+j/subdivisions)/s['steps'];b=2*math.pi*(i+(j+1)/subdivisions)/s['steps'];prism(f'step_{i}_sector_{j}','stair-step',[polar(inner,a),polar(R,a),polar(R,b),polar(inner,b)],(i+1)*rise-thickness,(i+1)*rise)
    prism('core','stair-core',[polar(inner,2*math.pi*i/72) for i in range(72)],0,height)
    local_holes=[[-R,0,-R,R],[0,R,-inner,R]];local_exit=[0,R+L,-R,-inner];holes=[rect(r) for r in local_holes];exit=rect(local_exit);entry=rect([-L,0,-R,-inner]);footprint=[rect([-R,R,-R,R])]
    if any(abs(v)>5000 for r in [*holes,exit,entry,*footprint] for v in r):raise ValueError('spiral stairs exceed the building coordinate range')
    side_names=['left','right'] if (s.get('railing') or {}).get('sides')=='both' else [(s.get('railing') or {}).get('sides','right')];segments=[]
    for side in side_names:
        inner_side=(side=='left')==(s['turn']=='right');radius=inner+.035 if inner_side else R-.035
        for i in range(72):
            a=polar(radius,2*math.pi*i/72);b=polar(radius,2*math.pi*(i+1)/72);segments.append([[a[0],rise+(height-rise)*i/72,a[1]],[b[0],rise+(height-rise)*(i+1)/72,b[1]]])
    pieces.extend(stair_railings(s,height,base,point,None,segments));pieces.extend(stair_railings(s,height,base,point,opening_rail_segments(local_holes,local_exit,height)))
    return dict(pieces=pieces,holes=holes,exit=exit,entry=entry,footprint=footprint,upper_landing=rect([0,R,-R,-inner]),riser_m=rise,tread_m=tread)
