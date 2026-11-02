"""First structural slice: one axis-aligned rectangular room per storey.

Storey elevation is finished floor level. The slab is below that elevation;
wall height is measured above it. Opposite full-width walls close the corners,
with side walls fitted between them, so wall volumes do not overlap.
"""
import math
from app.opening_geometry import validate_openings, cut_wall_boxes
from app.style_model import get_style,corner_boxes


def has_structure(storey):
    return any(storey[key] for key in ('walls', 'rooms', 'openings'))


def rectangle_room(storey):
    if not has_structure(storey):
        return None
    if (len(storey['rooms'])>1 or len(storey['walls'])>4 or any(e['reversed'] for r in storey['rooms'] for e in r['boundary'])):
        from app.room_plan import room_plan
        return room_plan(storey)['regions'][0]
    def unsupported():
        raise ValueError('Structural geometry supports one rectangular room with four equal-thickness walls per floor. This design is preserved but cannot be generated yet.')
    fp = storey['footprint']
    if storey['kind'] != 'floor' or not fp or len(storey['walls']) != 4 or len(storey['rooms']) != 1:
        unsupported()
    room = storey['rooms'][0]
    if len(room['boundary']) != 4 or any(edge['reversed'] for edge in room['boundary']):
        unsupported()
    by_id = {wall['id']: wall for wall in storey['walls']}
    try:
        walls = [by_id[edge['wall_id']] for edge in room['boundary']]
    except KeyError:
        unsupported()
    r = fp['rect']; t = walls[0]['thickness_m']
    if min(r['w'], r['l']) - 2 * t < 0.5 - 1e-6:
        raise ValueError('Room needs at least 0.5 m clear interior width and length.')
    x0, x1 = r['x'] - r['w']/2, r['x'] + r['w']/2
    z0, z1 = r['z'] - r['l']/2, r['z'] + r['l']/2
    points = [(x0+t/2, z0+t/2), (x1-t/2, z0+t/2), (x1-t/2, z1-t/2), (x0+t/2, z1-t/2)]
    close = lambda a, b: math.isclose(a, b, rel_tol=0, abs_tol=1e-6)
    for i, wall in enumerate(walls):
        start, end = points[i], points[(i+1) % 4]
        if not close(wall['thickness_m'], t) or (wall['height_m'] is not None and not close(wall['height_m'], storey['height_m'])):
            unsupported()
        if not all(close(a, b) for a, b in zip((wall['start']['x'], wall['start']['z'], wall['end']['x'], wall['end']['z']), (*start, *end))):
            unsupported()
    validate_openings(storey)
    return {'room': room, 'walls': walls, 'thickness': t, 'bounds': (x0, x1, z0, z1)}


def room_base_boxes(storey, base, slab_thickness):
    if (len(storey['rooms'])>1 or len(storey['walls'])>4 or any(e['reversed'] for r in storey['rooms'] for e in r['boundary'])):
        from app.room_plan import room_plan,wall_bounds,plan_slabs
        plan=room_plan(storey)
        result=[part for wall in storey['walls'] for part in cut_wall_boxes(wall,wall_bounds(storey,wall,base),storey['openings'],base,get_style(plan['uses'][wall['id']][0]['room'].get('style_id')))]
        return result+corner_boxes(storey,base)+plan_slabs(storey,base,slab_thickness)
    layout = rectangle_room(storey)
    if layout is None:
        return []
    x0, x1, z0, z1 = layout['bounds']; t = layout['thickness']; top = base + storey['height_m']
    bounds = [(x0, x1, base, top, z0, z0+t),
              (x1-t, x1, base, top, z0+t, z1-t),
              (x0, x1, base, top, z1-t, z1),
              (x0, x0+t, base, top, z0+t, z1-t)]
    result = [part for wall, box in zip(layout['walls'], bounds) for part in cut_wall_boxes(wall,box,storey['openings'],base,get_style(layout['room'].get('style_id')))]
    result.extend(corner_boxes(storey,base))
    result.append((layout['room']['id'] + '_floor', 'slab', (0.57, 0.53, 0.46), x0, x1, base-slab_thickness, base, z0, z1))
    return result


def room_boxes(storey,base,slab):
    from app.feature_geometry import feature_boxes
    recesses=[f for f in storey.get('features') or [] if f['kind']=='balcony' and f.get('balcony_type')=='interior']
    pieces=[p for p in room_base_boxes(storey,base,slab) if not any(p[1]=='wall' and (p[0]==f['wall_id'] or p[0].startswith(f['wall_id']+'_cut_')) or p[1]=='slab' and p[0].startswith(f['balcony_room_id']+'_floor') for f in recesses)]
    return pieces+[(p['id'],p['role'],(.57,.53,.46),*p['bounds']) for p in feature_boxes(storey,base)]


def storey_room_boxes(model,index,base):
    from app.storey_geometry import trim_under_slabs,subtract_volumes
    from app.stair_geometry import stairs_for_storey,stair_openings
    storey=model['storeys'][index];slab=model['defaults']['slab_thickness_m']
    def cut(pieces,holes,y):return subtract_volumes(pieces,[[r[0],r[1],y-slab,y,r[2],r[3]] for r in holes],roles=('slab',),suffix='cut_stair')
    pieces=cut(room_boxes(storey,base,slab),stair_openings(model,index),base)
    above=model['storeys'][index+1] if index+1<len(model['storeys']) else None
    if above and has_structure(above):
        y=base+storey['height_m'];slabs=[p for p in cut(room_boxes(above,y,slab),stair_openings(model,index+1),y) if p[1] in ('slab','balcony')]
        pieces=trim_under_slabs(pieces,slabs)
    return pieces+[(p['id'],p['role'],(.57,.53,.46),*p['bounds']) for p in stairs_for_storey(model,index,base)]
