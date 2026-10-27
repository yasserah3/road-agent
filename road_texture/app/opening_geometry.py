"""Hosted opening validation and axis-aligned wall cuts; mirrored in opening-model.js."""
import math

GAP=0.1
EPS=1e-6


def validate_openings(storey):
    walls={w['id']:w for w in storey['walls']}
    groups={}
    for opening in storey['openings']:
        wall=walls.get(opening['wall_id'])
        if wall is None: raise ValueError('Opening needs a wall on its own floor.')
        length=math.hypot(wall['end']['x']-wall['start']['x'],wall['end']['z']-wall['start']['z'])
        margin=wall['thickness_m']/2+GAP
        if opening['offset_m']<margin-EPS or opening['offset_m']+opening['width_m']>length-margin+EPS:
            raise ValueError('Keep the opening at least 0.1 m clear of each inside corner.')
        if opening['kind']=='door' and abs(opening['sill_m'])>EPS: raise ValueError('A door must start at floor level (sill 0 m).')
        if opening['kind']=='window' and opening['sill_m']<GAP-EPS: raise ValueError('A window needs at least 0.1 m of wall below it.')
        if opening['sill_m']+opening['height_m']>(wall['height_m'] or storey['height_m'])-GAP+EPS:
            raise ValueError('Keep at least 0.1 m of wall above the opening.')
        groups.setdefault(wall['id'],[]).append(opening)
    for openings in groups.values():
        openings.sort(key=lambda o:o['offset_m'])
        if any(a['offset_m']+a['width_m']+GAP>b['offset_m']+EPS for a,b in zip(openings,openings[1:])):
            raise ValueError('Openings on a wall need at least 0.1 m between them; stacked openings are not supported yet.')


def wall_box(wall,s0,s1,y0,y1,depth=None,normal_offset=0):
    if depth is None: depth=wall['thickness_m']
    length=math.hypot(wall['end']['x']-wall['start']['x'],wall['end']['z']-wall['start']['z'])
    dx=(wall['end']['x']-wall['start']['x'])/length;dz=(wall['end']['z']-wall['start']['z'])/length
    x0=wall['start']['x']+dx*s0-dz*normal_offset;x1=wall['start']['x']+dx*s1-dz*normal_offset
    z0=wall['start']['z']+dz*s0+dx*normal_offset;z1=wall['start']['z']+dz*s1+dx*normal_offset
    return (min(x0,x1)-abs(dz)*depth/2,max(x0,x1)+abs(dz)*depth/2,y0,y1,min(z0,z1)-abs(dx)*depth/2,max(z0,z1)+abs(dx)*depth/2)


def cut_wall_boxes(wall,bounds,openings,base,style=None):
    holes=sorted((o for o in openings if o['wall_id']==wall['id']),key=lambda o:o['offset_m'])
    colour=(.86,.85,.82)
    if not holes:return [(wall['id'],'wall',colour,*bounds)]
    length=math.hypot(wall['end']['x']-wall['start']['x'],wall['end']['z']-wall['start']['z'])
    dx=(wall['end']['x']-wall['start']['x'])/length;dz=(wall['end']['z']-wall['start']['z'])/length
    stations=[(x-wall['start']['x'])*dx+(z-wall['start']['z'])*dz for x in bounds[:2] for z in bounds[4:]]
    cuts=[min(stations),*[v for o in holes for v in (o['offset_m'],o['offset_m']+o['width_m'])],max(stations)]
    result=[]
    for i,(a,b) in enumerate(zip(cuts,cuts[1:])):
        if b-a<EPS:continue
        hole=next((o for o in holes if o['offset_m']<(a+b)/2<o['offset_m']+o['width_m']),None)
        spans=[(base,base+hole['sill_m']),(base+hole['sill_m']+hole['height_m'],bounds[3])] if hole else [(base,bounds[3])]
        for j,(lo,hi) in enumerate(spans):
            if hi-lo>EPS:result.append((f"{wall['id']}_cut_{i}_{j}",'wall',colour,*wall_box(wall,a,b,lo,hi)))
    for opening in holes:
        oid=opening['id'];a=opening['offset_m'];b=a+opening['width_m'];lo=base+opening['sill_m'];hi=lo+opening['height_m']
        slot=style['slots']['door_frame' if opening['kind']=='door' else 'window_frame'] if style else {}
        f=min(slot.get('member_width_m',.06),opening['width_m']/8,opening['height_m']/8);depth=min(wall['thickness_m'],slot.get('depth_m',.12))
        sign=1 if opening['facing']=='left' else -1;face=sign*(wall['thickness_m']-depth)/2
        frame=[(a,a+f,lo,hi),(b-f,b,lo,hi),(a+f,b-f,hi-f,hi)]
        if opening['kind']=='window':frame.append((a+f,b-f,lo,lo+f))
        for i,(s0,s1,y0,y1) in enumerate(frame):result.append((f'{oid}_frame_{i}','frame',(.24,.28,.32,1),*wall_box(wall,s0,s1,y0,y1,depth,face)))
        if opening['kind']=='window':result.append((f'{oid}_glass','glass',(.45,.7,.9,.3),*wall_box(wall,a+f,b-f,lo+f,hi-f,min(.012,wall['thickness_m']/3),face)))
        else:
            width=opening['width_m']-2*f
            result.append((f'{oid}_leaf','door-leaf',(.40,.25,.13,1),*wall_box(wall,a+f,a+f+.035,lo,hi-f,width,face+sign*width/2)))
    return result
