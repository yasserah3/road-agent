"""Portable, user-authored information for source objects and placed copies."""
import json
import re
import math

LIMITS = {"name": 160, "description": 4000, "category": 100, "status": 100}


def clean(raw):
    raw = raw if isinstance(raw, dict) else {}
    out = {key: str(raw.get(key) or "").strip()[:limit] for key, limit in LIMITS.items()}
    image = raw.get("image")
    out["image"] = image if isinstance(image, str) and re.fullmatch(r"[0-9a-f]{64}", image) else ""
    out["custom"] = []
    fields = raw.get("custom")
    for field in (fields if isinstance(fields, list) else [])[:30]:
        if not isinstance(field, dict):
            continue
        label = str(field.get("label") or "").strip()[:100]
        if label:
            out["custom"].append({"label": label, "value": str(field.get("value") or "").strip()[:2000]})
    # Reusable object classification. Labels/icons are snapshotted for offline exports.
    for key in ("category_id", "type_id"):
        value = str(raw.get(key) or "").strip().lower()
        if re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,79}", value):
            out[key] = value
    for key, limit in (("type_name", 100), ("type_icon", 12)):
        value = str(raw.get(key) or "").strip()
        if value:
            out[key] = value[:limit]
    colour = str(raw.get("type_color") or "")
    if re.fullmatch(r"#[0-9a-fA-F]{6}", colour):
        out["type_color"] = colour.lower()
    tags = raw.get("tags") if isinstance(raw.get("tags"), list) else []
    out["tags"] = list(dict.fromkeys(str(tag).strip()[:60] for tag in tags[:20] if str(tag).strip()))
    out["importance"] = raw.get("importance") if raw.get("importance") in ("low", "normal", "high") else "normal"
    if isinstance(raw.get("public_access"), bool):
        out["public_access"] = raw["public_access"]
    typed = raw.get("typed_properties") if isinstance(raw.get("typed_properties"), dict) else {}
    out["typed_properties"] = {}
    for key, value in list(typed.items())[:30]:
        field_id = str(key).strip().lower()
        if not re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,79}", field_id):
            continue
        if isinstance(value, bool):
            out["typed_properties"][field_id] = value
        elif isinstance(value, (int, float)) and math.isfinite(float(value)):
            out["typed_properties"][field_id] = float(value)
        elif isinstance(value, str):
            out["typed_properties"][field_id] = value.strip()[:1000]
    if isinstance(raw.get('units'),list):out['units']=clean_units(raw['units'])
    if isinstance(raw.get('floors'),list):out['floors']=clean_floors(raw['floors'])
    # imported buildings: how the floors were set at import (auto: the file's objects or groups,
    # manual: even slices, none: the building has no floors) and whether its windows get parallax rooms
    if raw.get('floors_mode') in ('auto','manual','none'):out['floors_mode']=raw['floors_mode']
    if isinstance(raw.get('parallax'),bool):out['parallax']=raw['parallax']
    slices=raw.get('floor_slices')
    if isinstance(slices,dict):
        try:
            clean={'count':max(0,min(200,int(slices.get('count',0)))),'height_m':float(slices.get('height_m',3)),'roof':bool(slices.get('roof')),'roof_height_m':float(slices.get('roof_height_m',3))}
            for key in ('start_m','end_m'):
                v=slices.get(key)
                if v is not None and math.isfinite(float(v)) and 0<=float(v)<=10000:clean[key]=float(v)
            if all(math.isfinite(v) and .1<=v<=100 for v in (clean['height_m'],clean['roof_height_m'])):out['floor_slices']=clean
        except (TypeError,ValueError,OverflowError):pass
    out.update(clean_building_info(raw))
    if isinstance(raw.get('material_package'), list):
        out['material_package'] = list(dict.fromkeys(
            str(m).strip()[:80] for m in raw['material_package'][:120] if isinstance(m, str) and m.strip()
        ))
    if isinstance(raw.get('collider'), dict):
        col = raw['collider']
        ctype = str(col.get('type') or 'convex').lower()
        if ctype not in ('concave', 'convex', 'mesh'):
            ctype = 'convex'
        clayer = str(col.get('collisionLayer') or 'default').strip()[:40] or 'default'
        margin = number(col.get('margin'), 0.0, 5.0)
        friction = number(col.get('friction'), 0.0, 2.0)
        bounce = number(col.get('bounciness'), 0.0, 1.0)
        out['collider'] = {
            'enabled': bool(col.get('enabled', False)),
            'type': ctype,
            'isTrigger': bool(col.get('isTrigger', False)),
            'doubleSided': bool(col.get('doubleSided', False)),
            'stepClimb': bool(col.get('stepClimb', False)),
            'margin': 0.05 if margin is None else round(margin, 3),
            'friction': 0.6 if friction is None else round(friction, 3),
            'bounciness': 0.0 if bounce is None else round(bounce, 3),
            'collisionLayer': clayer,
            'showWireframe': bool(col.get('showWireframe', True)),
        }
    if isinstance(raw.get('character'), dict):
        try:
            encoded = json.dumps(raw['character'])
            if len(encoded) <= 2_000_000:
                out['character'] = json.loads(encoded)
        except (TypeError, ValueError):
            pass
    return out


CURRENCIES=('USD','EUR','GBP','EGP','SAR','AED','QAR','KWD','BHD','OMR','JOD','TRY','MAD','INR','CNY','JPY','CAD','AUD','CHF')


def number(value,low,high):
    try:value=float(value)
    except (TypeError,ValueError,OverflowError):return None
    return value if math.isfinite(value) and low<=value<=high else None


def clean_building_info(raw):
    """The building survey: location (address and a map link), floors, area, currency, number of units."""
    out={}
    if raw.get('location'):out['location']=str(raw['location']).strip()[:300]
    link=str(raw.get('location_url') or '').strip()[:1000]
    if re.fullmatch(r'https?://[^\s<>"]+',link):out['location_url']=link
    for key,high in (('floors_count',500),('units_count',10000)):
        v=number(raw.get(key),0,high)
        if v is not None:out[key]=int(v)
    v=number(raw.get('area_m2'),0,10000000)
    if v is not None:out['area_m2']=round(v,2)
    if raw.get('currency') in CURRENCIES:out['currency']=raw['currency']
    return out


def clean_floors(raw):
    out=[];seen=set()
    for f in raw[:200]:
        if not isinstance(f,dict):continue
        try:number=int(f['number']);base=float(f['elevation_m']);height=float(f['height_m'])
        except (KeyError,TypeError,ValueError,OverflowError):continue
        if number in seen or not 1<=number<=200 or not all(math.isfinite(v) for v in (base,height)) or not 0<=base<=20000 or not (.05 if f.get('kind')=='roof' or f.get('nodes') else .5)<=height<=100:continue
        record={'number':number,'elevation_m':base,'height_m':height}
        if 'wall_thickness_m' in f:
            thickness=float(f['wall_thickness_m'])
            if not math.isfinite(thickness) or not .01<=thickness<=2:raise ValueError('Wall thickness must be between 0.01 and 2 metres.')
            record['wall_thickness_m']=thickness
        if f.get('kind') in ('floor','roof'):record['kind']=f['kind']
        if f.get('name'):record['name']=str(f['name'])[:100]
        if isinstance(f.get('color'),str) and re.fullmatch(r'#[0-9a-fA-F]{6}',f['color']):record['color']=f['color'].lower()
        # an Auto floor: the file's objects (mesh nodes) that make it, and what it was picked from
        if isinstance(f.get('nodes'),list):
            nodes=[n for n in f['nodes'][:10000] if isinstance(n,int) and not isinstance(n,bool) and 0<=n<=1000000]
            if nodes:record['nodes']=sorted(set(nodes))
            if f.get('source') in ('object','group'):record['source']=f['source']
            if f.get('source_name'):record['source_name']=str(f['source_name'])[:160]
        if f.get('outline') is not None:
            polygon=f['outline']
            from shapely.geometry import Polygon
            if not isinstance(polygon,list) or not 3<=len(polygon)<=128 or not all(isinstance(p,list) and len(p)==2 and all(isinstance(v,(int,float)) and math.isfinite(v) and abs(v)<=50000 for v in p) for p in polygon):raise ValueError('Use a valid floor outline.')
            shape=Polygon(polygon)
            if not shape.is_valid or shape.area<.01:raise ValueError('Floor outlines must not cross or collapse.')
            record['outline']=polygon
        seen.add(number);out.append(record)
    return sorted(out,key=lambda f:f['elevation_m'])


def clean_units(raw):
    out=[];seen=set()
    for i,u in enumerate(raw[:1000]):
        if not isinstance(u,dict):continue
        identity=str(u.get('id') or f'unit_{i+1}')[:80]
        if not re.fullmatch(r'[A-Za-z0-9_-]{1,80}',identity) or identity in seen:continue
        try:floor=int(u.get('floor',1));height=float(u.get('height_m',3));elevation=float(u.get('elevation_m',(floor-1)*height))
        except (ValueError,TypeError,OverflowError):continue
        if not 1<=floor<=200 or not all(math.isfinite(v) for v in (height,elevation)) or not .05<=height<=100 or not 0<=elevation<=20000:continue
        seen.add(identity)
        try:room_count=max(0,min(500,int(float(u.get('room_count',0)))))
        except (ValueError,TypeError,OverflowError):room_count=0
        room_ids=u.get('room_ids') if isinstance(u.get('room_ids'),list) else []
        gallery=u.get('gallery') if isinstance(u.get('gallery'),list) else []
        q={'id':identity,'number':str(u.get('number') or i+1)[:40],'floor':floor,'floor_id':str(u.get('floor_id') or '')[:80],
           'status':'unavailable' if u.get('status')=='unavailable' else 'available','room_ids':list(dict.fromkeys(str(r)[:80] for r in room_ids[:500])),
           'room_count':room_count,
           'height_m':height,'elevation_m':elevation,'gallery':list(dict.fromkeys(v for v in gallery[:20] if isinstance(v,str) and re.fullmatch(r'[0-9a-f]{64}',v))),
           'plan_image':u.get('plan_image') if isinstance(u.get('plan_image'),str) and re.fullmatch(r'[0-9a-f]{64}',u['plan_image']) else '',
           'pano_enabled':bool(u.get('pano_enabled')),
           'pano_image':u.get('pano_image') if isinstance(u.get('pano_image'),str) and re.fullmatch(r'[0-9a-f]{64}',u['pano_image']) else '',
           'pano_depth':u.get('pano_depth') if isinstance(u.get('pano_depth'),str) and re.fullmatch(r'[0-9a-f]{64}',u['pano_depth']) else '',
           'pano_seg':u.get('pano_seg') if isinstance(u.get('pano_seg'),str) and re.fullmatch(r'[0-9a-f]{64}',u['pano_seg']) else '',
           'pano_elements':[{'id':int(e['id']),'name':str(e.get('name') or f"Element {e['id']}")[:60],'category':str(e.get('category') or 'furniture')[:24],'color':e['color'].lower() if isinstance(e.get('color'),str) and re.fullmatch(r'#[0-9a-fA-F]{6}',e['color']) else '#8899aa','area_pct':round(float(e.get('area_pct') or 0),2),'depth_avg':round(float(e.get('depth_avg') or 0),3)} for e in (u.get('pano_elements') if isinstance(u.get('pano_elements'),list) else [])[:32] if isinstance(e,dict) and isinstance(e.get('id'),(int,float)) and 1<=int(e['id'])<=255]}
        bounds=u.get('bounds')
        if isinstance(bounds,list) and len(bounds)==4 and all(isinstance(v,(int,float)) and math.isfinite(v) and abs(v)<=50000 for v in bounds) and bounds[2]>bounds[0] and bounds[3]>bounds[1]:q['bounds']=bounds
        polygon=u.get('polygon')
        if polygon is not None:
            from shapely.geometry import Polygon
            if not isinstance(polygon,list) or not 3<=len(polygon)<=128 or not all(isinstance(p,list) and len(p)==2 and all(isinstance(v,(int,float)) and math.isfinite(v) and abs(v)<=50000 for v in p) for p in polygon):continue
            shape=Polygon(polygon)
            if not shape.is_valid or shape.area<.01:continue
            q['polygon']=polygon;q['bounds']=list(shape.bounds)
        if isinstance(u.get('part_ids'),list):q['part_ids']=list(dict.fromkeys(p for p in u['part_ids'][:2000] if isinstance(p,str) and re.fullmatch(r'part_\d{1,8}',p)))
        # units set in the building floors window: a name and colour of their own, and for an Auto
        # unit the file's object (mesh node) that is the unit
        if u.get('name'):q['name']=str(u['name']).strip()[:100]
        # the unit survey: price (in the building's currency) and area in m²
        for key,high in (('price',1e12),('area_m2',1e6)):
            v=number(u.get(key),0,high)
            if v is not None:q[key]=round(v,2)
        if isinstance(u.get('color'),str) and re.fullmatch(r'#[0-9a-fA-F]{6}',u['color']):q['color']=u['color'].lower()
        # walkthrough start pins inside the unit
        if isinstance(u.get('pins'),list):
            pins=[[round(float(p[0]),3),round(float(p[1]),3)] for p in u['pins'][:10] if isinstance(p,list) and len(p)==2 and all(isinstance(v,(int,float)) and not isinstance(v,bool) and math.isfinite(v) and abs(v)<=50000 for v in p)]
            if pins:q['pins']=pins
        if isinstance(u.get('nodes'),list):
            nodes=[n for n in u['nodes'][:2000] if isinstance(n,int) and not isinstance(n,bool) and 0<=n<=1000000]
            if nodes:q['nodes']=sorted(set(nodes))
        out.append(q)
    return out


def resolved(meta, placement, copy_id):
    overrides = placement.get("copy_properties") or {}
    return clean(overrides.get(str(copy_id), meta.get("properties")))
