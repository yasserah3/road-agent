"""
Compatibility mesh output for versioned Dynamic creation designs.

The canonical design schema lives in app/building_model.py. Existing box geometry
remains available alongside four-wall rectangular rooms and their floor slabs.

Legacy shape (accepted and migrated by check):

A building is {"id", "name", "preset", "levels": [...], "object"?}: its levels from
the ground up, each {"kind": "floor" or "roof", "h": height, "rect": {"x", "z", "w",
"l"} or None (not drawn yet)}, in metres, Y up: x and w across (X), z and l front to
back (Z), the front of the building towards -Z (the top of the map at rotation 0,
where an object's +Y points). A level stands on the levels below it: its base is the
sum of their heights, drawn or not. Levels are named by where they are: the first
is the ground floor, then the first floor, the second, and so on; the roof is always
the last level, and there is one at most.

"object": the object layer made from it (Use as object), kept so that sending it
again updates that layer and every placement of it.
"""

import numpy as np

ORDINALS = ["Ground", "First", "Second", "Third", "Fourth", "Fifth", "Sixth", "Seventh", "Eighth", "Ninth",
            "Tenth", "Eleventh", "Twelfth", "Thirteenth", "Fourteenth", "Fifteenth", "Sixteenth",
            "Seventeenth", "Eighteenth", "Nineteenth", "Twentieth"]
MAX_LEVELS = 200
# the levels' colours, as in the tab: the ground floor, the floors above (in turn), the roof
GROUND_RGB = (0.80, 0.69, 0.55)
FLOOR_RGB = [(0.86, 0.85, 0.82), (0.76, 0.79, 0.83)]
ROOF_RGB = (0.45, 0.47, 0.50)


def level_name(levels, i):
    """A level's name from its place: Ground floor, First floor, ..., Roof."""
    if levels[i].get("kind") == "roof":
        return "Roof"
    return ("%s floor" % ORDINALS[i]) if i < len(ORDINALS) else "Floor %d" % i


# Public compatibility entry point; the versioned design validator owns normalization.
from app.building_model import check
from app.room_geometry import has_structure as structural, room_boxes, storey_room_boxes
from app.style_model import needs_finishes,surface_faces
from app.site_geometry import site_boxes
from app.feature_geometry import feature_boxes
from app.stair_geometry import stairs_for_storey
from app.roof_geometry import roof_geometry,roof_surfaces


def boxes(b):
    """The drawn levels as boxes: (name, kind, colour, x0, x1, y0, y1, z0, z1), from the ground up."""
    b = check(b)
    out=[(p['id'],p['role'],(.57,.53,.46),*p['bounds']) for p in site_boxes(b)]
    base=(b.get('site') or {}).get('foundation_height_m',0)
    levels = b["storeys"]
    for i, lv in enumerate(levels):
        if lv.get('roof') and lv.get('footprint'):
            mesh=roof_geometry(lv,base);out.append((lv['id'],'roof',ROOF_RGB,*mesh['bounds']));base+=lv['height_m'];continue
        if structural(lv):
            out.extend(storey_room_boxes(b,i,base))
            base += lv['height_m']
            continue
        r = lv["footprint"]["rect"] if lv["footprint"] else None
        if r and not lv.get('free_build') and (lv.get('workshop') is None or b['preset'] not in ('modular','foliage','assets')):
            colour = (ROOF_RGB if lv["kind"] == "roof" else GROUND_RGB if i == 0 else FLOOR_RGB[(i - 1) % 2])
            out.append((level_name(levels, i), lv["kind"], colour, r["x"] - r["w"] / 2, r["x"] + r["w"] / 2,
                        base, base + lv["height_m"], r["z"] - r["l"] / 2, r["z"] + r["l"] / 2))
        base += lv["height_m"]
    return out


def parts(b):
    """
    The building as an object's parts (app/objects.py): legacy blocks or room walls/slabs,
    flat-shaded (four corners for each face, so every face keeps its own normal).
    """
    from app import objects as OB
    from PIL import Image
    from pathlib import Path
    b = check(b)
    styled = {}
    site={p['id']:p for p in site_boxes(b)}
    feature_base=(b.get('site') or {}).get('foundation_height_m',0)
    for s in b['storeys']:
        site.update({p['id']:p for p in feature_boxes(s,feature_base)})
        feature_base+=s['height_m']
    base = (b.get('site') or {}).get('foundation_height_m',0)
    for i,storey in enumerate(b['storeys']):
        if structural(storey):
            features={p['id']:p for p in [*feature_boxes(storey,base),*stairs_for_storey(b,i,base)]}
            for piece in storey_room_boxes(b,i,base):
                if needs_finishes(storey):styled[piece[0]]=(storey,base)
                original=next((p for name,p in features.items() if piece[0]==name or piece[0].startswith(name+'_cut_ceiling_')),None)
                if original:site[piece[0]]={**original,'id':piece[0],'bounds':piece[3:]}
        base += storey['height_m']
    roofs={};roof_base=(b.get('site') or {}).get('foundation_height_m',0)
    for s in b['storeys']:
        if s.get('roof') and s.get('footprint'):roofs[s['id']]=roof_geometry(s,roof_base)
        roof_base+=s['height_m']
    images = {}
    out = []
    owners={};level_base=(b.get('site') or {}).get('foundation_height_m',0)
    for i,level in enumerate(b['storeys']):
        if structural(level):names=[p[0] for p in storey_room_boxes(b,i,level_base)]
        elif level.get('roof'):names=[level['id']]
        else:names=[level_name(b['storeys'],i)]
        owners.update({name:level['id'] for name in names});level_base+=level['height_m']
    owner=None
    def add(part):
        if owner:part['storey_id']=owner
        out.append(part)
    for name, kind, colour, x0, x1, y0, y1, z0, z1 in boxes(b):
        owner=owners.get(name)
        if kind=='wall' and any(name.startswith(w['id']) for s in b['storeys'] for w in s['walls'] if w.get('kit_asset_id') or b['defaults'].get('wall_asset_id')):continue
        from app.workshop import cutters_for,box_parts
        cutters=cutters_for(b,owner,name) if owner else []
        if cutters and kind=='wall':
            for part in box_parts([x0,x1,y0,y1,z0,z1],cutters,tuple(colour) if len(colour)==4 else tuple(colour)+(1,)):
                part['name']=name;add(part)
            continue
        if name in roofs:
            from app.style_model import get_material
            mesh=roofs[name];material=get_material(mesh['material_id']);image=None
            if material and material.get('image'):
                if material['image'] not in images:
                    with Image.open(Path(__file__).resolve().parents[1]/'ui'/material['image']) as source:images[material['image']]=source.convert('RGB')
                image=images[material['image']]
            for face in roof_surfaces(mesh,material['tile_m'] if material else (1,1)):
                part=OB._part(face['points'],[[0,j,j+1] for j in range(1,len(face['points'])-1)],uv=face['uv'],image=image,colour=material['colour'] if material else (.23,.26,.3,1),name=face['id'])
                part.update(material_id=mesh['material_id'],roughness=material['roughness'] if material else .85,surface_id=face['id'],style_slot='roof')
                add(part)
            continue
        if name in styled or name in site:
            storey,base=styled[name] if name in styled else ({'rooms':[],'walls':[],'openings':[]},0)
            piece=site[name] if name in site else {'id':name,'role':kind,'colour':colour,'bounds':[x0,x1,y0,y1,z0,z1]}
            for face in surface_faces(piece,storey,base):
                image=None
                if face['image']:
                    if face['image'] not in images:
                        with Image.open(Path(__file__).resolve().parents[1]/'ui'/face['image']) as source:
                            images[face['image']]=source.convert('RGB')
                    image=images[face['image']]
                part=OB._part(face['points'],[[0,j,j+1] for j in range(1,len(face['points'])-1)],uv=face['uv'] if image else None,image=image,colour=face['colour'],name=face['id'])
                part.update(material_id=face['material_id'],roughness=face['roughness'],surface_id=face['surface_id'],style_slot=face['slot'])
                add(part)
            continue
        c = np.array([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0],
                      [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], float)
        # each face's corners counter-clockwise seen from outside
        faces = [(4, 5, 6, 7), (1, 0, 3, 2), (5, 1, 2, 6), (0, 4, 7, 3), (3, 7, 6, 2), (0, 1, 5, 4)]
        pos = np.array([c[k] for f in faces for k in f])
        tri = np.array([[4 * n, 4 * n + 1, 4 * n + 2, 4 * n, 4 * n + 2, 4 * n + 3] for n in range(6)]).reshape(-1, 3)
        rgba = tuple(colour) if len(colour) == 4 else tuple(colour) + (1.0,)
        add(OB._part(pos, tri, colour=rgba, name=name.replace(" ", "_")))
    from app.workshop import pieces,attach_images
    out.extend(attach_images(pieces(b)))
    return out
