"""Reviewable suggestions from normalized import geometry, never inferred apartment ownership."""
import io
import re
import math
import numpy as np
from shapely.geometry import Polygon, box
from app import model3d as M3


def analyze(parts, meta):
    height=float(meta['height_m']); area=max(.01,meta['width_m']*meta['depth_m'])
    bands={}; records=[]
    for i,p in enumerate(parts):
        points=p['pos']; lo=points.min(axis=0); hi=points.max(axis=0)
        records.append({'id':f'part_{i}','name':p['name'],'bounds':[float(lo[0]),float(lo[2]),float(hi[0]),float(hi[2])],
                        'base':float(lo[1]),'top':float(hi[1])})
        triangles=points[p['faces']]; cross=np.cross(triangles[:,1]-triangles[:,0],triangles[:,2]-triangles[:,0])
        norm=np.linalg.norm(cross,axis=1); horizontal=(np.abs(cross[:,1])>=norm*.97)&(norm>1e-8)
        ys=triangles[horizontal,:,1].mean(axis=1); weights=norm[horizontal]/2
        # Quantize and aggregate areas without a Python loop per triangle on large city models.
        bins=np.rint(ys/.1).astype(int)
        for band in np.unique(bins):
            keep=bins==band; weight=float(weights[keep].sum())
            old=bands.setdefault(int(band),[0.,0.]);old[0]+=weight;old[1]+=float((ys[keep]*weights[keep]).sum())
    levels=[]
    for _,(weight,total) in sorted(bands.items()):
        if weight<max(.5,area*.08):continue
        y=total/weight
        if levels and y-levels[-1]['elevation_m']<.4:
            # Top and underside of one slab are one candidate; retain the walking surface.
            levels[-1]['elevation_m']=round(y,3);levels[-1]['area_m2']+=round(weight,2)
        else:levels.append({'elevation_m':round(y,3),'underside_m':round(y,3),'area_m2':round(weight,2)})
    named_floors={}
    for record in records:
        match=re.search(r'((?:floor|storey|story|level)[ _.-]*\d+|ground[ _.-]*floor)',record['name'],re.I)
        if match:
            label=match.group(1);named_floors[label]=min(named_floors.get(label,height),record['base'])
    for label,y in named_floors.items():
        if not any(abs(level['elevation_m']-y)<.4 for level in levels):levels.append({'elevation_m':round(y,3),'area_m2':0})
    levels.sort(key=lambda f:f['elevation_m'])
    candidates=[]
    for level in levels:
        if height-level['elevation_m']<1.5:continue  # A roof is not another occupied floor.
        if candidates and level['elevation_m']-candidates[-1]['elevation_m']<1.8:continue
        candidates.append(level)
    uncertain=not candidates
    if uncertain:candidates=[{'elevation_m':0.,'area_m2':0}]
    floors=[]
    for i,c in enumerate(candidates[:200]):
        base=c['elevation_m']
        # Cut below the next slab/roof underside so its ceiling cannot obscure the plan.
        above=next((level for level in levels if level.get('underside_m',level['elevation_m'])>=base+1.5),None)
        top=above.get('underside_m',above['elevation_m']) if above else height
        label=next((name for name,y in named_floors.items() if abs(y-base)<.4),'')
        floors.append({'number':i+1,'elevation_m':base,'height_m':round(max(.5,top-base),3),
                       'source':('named group: '+label) if label else 'manual fallback' if uncertain else 'horizontal surfaces','area_m2':c['area_m2']})
    # Names are hints, not proof. Group named apartment meshes per detected floor for review.
    groups={}
    for p in records:
        match=re.search(r'(?:unit|apartment|apt)[ _./-]*([a-z0-9]+)',p['name'],re.I)
        if not match:continue
        floor=next((f for f in reversed(floors) if p['base']>=f['elevation_m']-.4),floors[0])
        key=(floor['number'],match.group(1));group=groups.setdefault(key,{'floor':floor['number'],'number':match.group(1),'part_ids':[],'bounds':p['bounds'][:]})
        group['part_ids'].append(p['id']);a=group['bounds'];b=p['bounds'];group['bounds']=[min(a[0],b[0]),min(a[1],b[1]),max(a[2],b[2]),max(a[3],b[3])]
    from app.imported_scene import footprint
    outline=footprint(parts)
    return {'footprint':outline,'floors':floors,'parts':records,'named_units':list(groups.values()),
            'notice':'Suggestions need review. Horizontal surfaces may include terraces or furniture; apartment names are hints. No interior rooms are inferred.'}


def write_preview(path,parts):
    images=[];materials=[];meshes=[]
    for i,p in enumerate(parts):
        material={'name':p['name'],'doubleSided':True,'pbrMetallicRoughness':{'baseColorFactor':list(p['colour']), 'metallicFactor':0.,'roughnessFactor':.8}}
        uv=None
        if p['image'] is not None and p['uv'] is not None:
            buf=io.BytesIO();p['image'].save(buf,'PNG');images.append((buf.getvalue(),'image/png'))
            material['pbrMetallicRoughness']['baseColorTexture']={'index':len(images)-1};uv=p['uv']
        materials.append(material)
        meshes.append({'name':f'part_{i}','primitives':[{'positions':p['pos'],'normals':M3._vertex_normals(p['pos'],p['faces']),
            'indices':p['faces'],'material':i,'uv0':uv}]})
    M3.write_glb_scene(path,meshes,materials,images)


def unit_polygon(unit):
    if unit.get('polygon'):return Polygon(unit['polygon'])
    return box(*unit['bounds']) if unit.get('bounds') else None


def validate_units(units,floors=None):
    if floors:
        ordered=sorted(floors,key=lambda f:f['elevation_m'])
        roofs=[f for f in ordered if f.get('kind')=='roof']
        if len(roofs)>1 or roofs and roofs[0] is not ordered[-1]:raise ValueError('The roof must be the last level, above all occupied floors.')
        for f in ordered:
            if f.get('outline') is not None:
                poly=Polygon(f['outline'])
                if not poly.is_valid or poly.area<.01:raise ValueError('Use a valid, non-crossing floor outline.')
        # Auto floors and units are the file's own objects: their heights and outlines may overlap
        bands=[f for f in ordered if not f.get('nodes')]
        for a,b in zip(bands,bands[1:]):
            if a['elevation_m']+a['height_m']>b['elevation_m']+.001:raise ValueError('Floor height bands must not overlap.')
        for u in units:
            f=next((f for f in floors if f['number']==u['floor']),None)
            if f is None or f.get('kind')=='roof' or abs(f['elevation_m']-u['elevation_m'])>.001 or abs(f['height_m']-u['height_m'])>.001:raise ValueError('Unit floor levels must match the saved floors.')
    for i,a in enumerate(units):
        pa=unit_polygon(a)
        if pa is None or not pa.is_valid or pa.area<.01:raise ValueError('Every imported unit needs a valid boundary.')
        for b in units[i+1:]:
            if a['floor']!=b['floor'] or a.get('nodes') or b.get('nodes'):continue
            if abs(a['elevation_m']-b['elevation_m'])>.001 or abs(a['height_m']-b['height_m'])>.001:
                raise ValueError('Units on the same floor need matching elevations and heights.')
            pb=unit_polygon(b)
            if pb is not None and pa.intersection(pb).area>.001:raise ValueError('Units on the same floor must not overlap.')


def validate_floor_volumes(floors,meta):
    for f in floors or []:
        if f.get('outline') is None:continue
        if f['elevation_m']+f['height_m']>meta['height_m']+.05:raise ValueError('The floor stack exceeds the imported building height. Adjust the level heights before saving.')
        if any(abs(p[0])>meta['width_m']/2+.05 or abs(p[1])>meta['depth_m']/2+.05 for p in f['outline']):raise ValueError('Keep floor outlines inside the imported building bounds.')


def building_floors(spec,parts,building_parts,base_y,height):
    """The floors of one imported building from the import window.
    spec: {mode:'auto'|'manual'|'none', ...}
      auto:   rows [{type:'object'|'group', name, label, part_ids}] - each row is one floor, made of
              those mesh pieces of the file; anything not picked stays as the building's shell
      manual: count, height_m, roof, roof_height_m, rows [{name, color}] - even slices from the ground:
              floor k from (k-1)*height_m; the top floor reaches the roof slice (roof_height_m above
              the last slice) when roof is on, else the top of the building
    parts: part id -> {'node','base','top'}; base_y: the building's lowest point; height: its height.
    Returns (mode, floors, slices) with floor heights relative to the building's ground."""
    spec=spec if isinstance(spec,dict) else {}
    mode=spec.get('mode') if spec.get('mode') in ('auto','manual','none') else 'none'
    rows=spec.get('rows') if isinstance(spec.get('rows'),list) else []
    colour=lambda row:row.get('color') if isinstance(row,dict) and isinstance(row.get('color'),str) and re.fullmatch(r'#[0-9a-fA-F]{6}',row['color']) else None
    name=lambda row,k:(str(row.get('name') or '').strip()[:100] if isinstance(row,dict) else '') or ('Ground floor' if k==1 else 'Floor '+str(k))
    if mode=='auto':
        if not 1<=len(rows)<=200:raise ValueError('Auto floors need 1 to 200 rows, or 0 floors.')
        used=set();floors=[]
        for k,row in enumerate(rows,1):
            ids=row.get('part_ids') if isinstance(row,dict) else None
            if not isinstance(ids,list) or not ids:raise ValueError(f'Pick an object or group for floor {k}.')
            if any(p not in building_parts for p in ids):raise ValueError(f'Floor {k} uses pieces from outside this building.')
            if used.intersection(ids):raise ValueError(f'Floor {k} uses an object already picked for another floor.')
            used.update(ids);lo=min(parts[p]['base'] for p in ids);hi=max(parts[p]['top'] for p in ids)
            # an Auto floor is named after its object or group unless named otherwise
            label=str(row.get('label') or '').strip()[:100] if isinstance(row,dict) else ''
            floor={'number':k,'name':(str(row.get('name') or '').strip()[:100] or label or name(row,k)),'kind':'floor','elevation_m':round(max(0.,lo-base_y),3),'height_m':round(max(.05,hi-lo),3),
                   'nodes':sorted({int(parts[p]['node']) for p in ids}),'source':'group' if row.get('type')=='group' else 'object','source_name':str(row.get('label') or '')[:160]}
            if colour(row):floor['color']=colour(row)
            floors.append(floor)
        return mode,floors,None
    if mode=='manual':
        try:count=int(spec.get('count',0));step=float(spec.get('height_m',3));roof=bool(spec.get('roof'));roof_step=float(spec.get('roof_height_m',3))
        except (TypeError,ValueError,OverflowError):raise ValueError('Use numbers for the floors and their heights.')
        if not 0<=count<=200:raise ValueError('Use 0 to 200 floors.')
        if count==0:return 'none',[],None
        if not (math.isfinite(step) and .5<=step<=100) or not (math.isfinite(roof_step) and .5<=roof_step<=100):raise ValueError('Slice heights must be between 0.5 and 100 m.')
        # the building runs from start_m to end_m (over its lowest point; end defaults to its top)
        try:start=float(spec.get('start_m',0) or 0);end=float(spec.get('end_m',height) if spec.get('end_m') is not None else height)
        except (TypeError,ValueError,OverflowError):raise ValueError('Use numbers for where the building starts and ends.')
        if not (math.isfinite(start) and math.isfinite(end)):raise ValueError('Use numbers for where the building starts and ends.')
        start=max(0.,min(start,height));end=max(start,min(end,height))
        if end-start<.5:raise ValueError('The building must end at least 0.5 m above where it starts.')
        last=start+(count-1)*step;top=last+roof_step if roof else end;height=end
        if top-last<.5 or (roof and top>height+.05):raise ValueError(f'{count} floors of {step:g} m'+(f' and a {roof_step:g} m top floor' if roof else '')+f' do not fit in this building ({height:.2f} m high). Lower the slice height or the number of floors.')
        floors=[]
        for k in range(1,count+1):
            row=rows[k-1] if k-1<len(rows) else {}
            floor={'number':k,'name':name(row,k),'kind':'floor','elevation_m':round(start+(k-1)*step,3),'height_m':round(step if k<count else top-last,3)}
            if colour(row):floor['color']=colour(row)
            floors.append(floor)
        if roof and height-top>=.05:
            roof_name=str(spec.get('roof_name') or '').strip()[:100] or 'Roof'
            roof_floor={'number':count+1,'name':roof_name,'kind':'roof','elevation_m':round(top,3),'height_m':round(min(100,height-top),3)}
            roof_col=colour({'color':spec.get('roof_color')})
            if roof_col:roof_floor['color']=roof_col
            floors.append(roof_floor)
        return mode,floors,{'count':count,'height_m':step,'roof':roof,'roof_height_m':roof_step,'start_m':round(start,3),'end_m':round(end,3)}
    return 'none',[],None


UNIT_COLOURS=['#60a5fa','#f59e0b','#34d399','#f472b6','#a78bfa','#22d3ee','#fb7185','#a3e635','#fbbf24','#38bdf8','#c084fc','#4ade80']


PINS_MAX=10
def unit_pins(raw,shape,offset=(0.,0.)):
    """Walkthrough start pins [[x,z],...] inside the unit's outline (5 cm of slack at its edge)."""
    from shapely.geometry import Point
    out=[];area=shape.buffer(.05)
    for p in (raw if isinstance(raw,list) else [])[:PINS_MAX]:
        try:x,z=float(p[0])-offset[0],float(p[1])-offset[1]
        except (TypeError,ValueError,IndexError,OverflowError):continue
        if math.isfinite(x) and math.isfinite(z) and area.contains(Point(x,z)):out.append([round(x,3),round(z,3)])
    return out

def building_units(spec,floors,mode,parts,footprints,offset=(0.,0.)):
    """The units of one building from the floors window (only when its Units box is checked).
    auto:   rows [{floor, part_ids:[one object], name, color}] - an object inside the floor's group;
            its outline is the object's footprint (footprints: node -> [[x,z],...], building coordinates)
    manual: rows [{floor, name, color, polygon:[[x,z],...]}] - drawn on the floor, in the window's
            coordinates (offset: what to take off to reach the building's own coordinates)
    Each unit keeps its floor's elevation and height. Returns the units (properties.units records)."""
    spec=spec if isinstance(spec,dict) else {}
    if not spec.get('on'):return []
    rows=spec.get('rows') if isinstance(spec.get('rows'),list) else []
    if len(rows)>1000:raise ValueError('At most 1000 units per building.')
    by_number={f['number']:f for f in floors if f.get('kind')!='roof'};units=[];seen=set()
    for i,row in enumerate(rows):
        if not isinstance(row,dict):continue
        try:number=int(row.get('floor'))
        except (TypeError,ValueError):raise ValueError('Every unit needs its floor.')
        floor=by_number.get(number)
        if floor is None:raise ValueError(f'Unit {i+1} is on a floor that does not exist.')
        identity=str(row.get('id') or '');identity=identity if re.fullmatch(r'unit_[A-Za-z0-9]{4,40}',identity) and identity not in seen else 'unit_'+__import__('uuid').uuid4().hex[:12]
        seen.add(identity)
        name=str(row.get('name') or '').strip()[:100] or f'Unit {number}{len([u for u in units if u["floor"]==number])+1:02d}'
        colour=row.get('color') if isinstance(row.get('color'),str) and re.fullmatch(r'#[0-9a-fA-F]{6}',row['color']) else UNIT_COLOURS[i%len(UNIT_COLOURS)]
        unit={'id':identity,'name':name,'number':name[:40],'color':colour.lower(),'floor':number,'floor_id':'','status':'available','room_ids':[],'room_count':0,'gallery':[],'plan_image':'','pano_enabled':False,'pano_image':'',
              'elevation_m':floor['elevation_m'],'height_m':floor['height_m']}
        if mode=='auto':
            ids=row.get('part_ids')
            if not isinstance(ids,list) or not ids or any(pid not in parts for pid in ids):raise ValueError(f'Unit {name}: pick one object or group.')
            unit_nodes=sorted({int(parts[pid]['node']) for pid in ids})
            floor_nodes=set(floor.get('nodes') or [])
            if any(n not in floor_nodes for n in unit_nodes):raise ValueError(f'Unit {name} is not inside floor {number}.')
            if len(unit_nodes)==1 and not row.get('grouped'):
                outline=footprints.get(unit_nodes[0])
            else:
                pts=[pt for n in unit_nodes for pt in (footprints.get(n) or []) if isinstance(pt,(list,tuple)) and len(pt)>=2]
                if not pts:
                    outline=None
                else:
                    off=0.05  # 5 cm outward offset so the unit detection box sits inside shared walls
                    min_x=min(float(p[0]) for p in pts)-off
                    max_x=max(float(p[0]) for p in pts)+off
                    min_z=min(float(p[1]) for p in pts)-off
                    max_z=max(float(p[1]) for p in pts)+off
                    outline=[[round(min_x,3),round(min_z,3)],[round(max_x,3),round(min_z,3)],[round(max_x,3),round(max_z,3)],[round(min_x,3),round(max_z,3)]]
            if not outline:raise ValueError(f'Unit {name} has no footprint.')
            unit.update(nodes=unit_nodes,polygon=outline)
        else:
            polygon=row.get('polygon')
            if not isinstance(polygon,list) or not 3<=len(polygon)<=128:raise ValueError(f'Unit {name}: draw at least three points.')
            try:polygon=[[round(float(p[0])-offset[0],3),round(float(p[1])-offset[1],3)] for p in polygon]
            except (TypeError,ValueError,IndexError):raise ValueError(f'Unit {name}: its outline is not valid.')
            shape=Polygon(polygon)
            if not shape.is_valid or shape.area<.01:raise ValueError(f'Unit {name}: its outline crosses itself or is too small.')
            for other in units:
                if other['floor']==number and Polygon(other['polygon']).intersection(shape).area>.001:raise ValueError(f'Units {other["name"]} and {name} overlap on floor {number}.')
            unit['polygon']=polygon
        shape=Polygon(unit['polygon']);unit['bounds']=list(shape.bounds)
        # the unit survey: availability, rooms, price, area (its outline's when not given), gallery
        unit['status']='unavailable' if row.get('status')=='unavailable' else 'available'
        try:unit['room_count']=max(0,min(500,int(float(row.get('room_count') or 0))))
        except (TypeError,ValueError,OverflowError):pass
        for key,high in (('price',1e12),('area_m2',1e6)):
            try:v=float(row.get(key))
            except (TypeError,ValueError,OverflowError):continue
            if math.isfinite(v) and 0<=v<=high:unit[key]=round(v,2)
        unit.setdefault('area_m2',round(shape.area,2))
        if isinstance(row.get('gallery'),list):unit['gallery']=list(dict.fromkeys(g for g in row['gallery'][:20] if isinstance(g,str) and re.fullmatch(r'[0-9a-f]{64}',g)))
        unit['pano_enabled']=bool(row.get('pano_enabled'))
        unit['pano_image']=row.get('pano_image') if isinstance(row.get('pano_image'),str) and re.fullmatch(r'[0-9a-f]{64}',row['pano_image']) else ''
        unit['pano_depth']=row.get('pano_depth') if isinstance(row.get('pano_depth'),str) and re.fullmatch(r'[0-9a-f]{64}',row['pano_depth']) else ''
        unit['pano_seg']=row.get('pano_seg') if isinstance(row.get('pano_seg'),str) and re.fullmatch(r'[0-9a-f]{64}',row['pano_seg']) else ''
        unit['pano_elements']=[{'id':int(e['id']),'name':str(e.get('name') or f"Element {e['id']}")[:60],'category':str(e.get('category') or 'furniture')[:24],'color':e['color'].lower() if isinstance(e.get('color'),str) and re.fullmatch(r'#[0-9a-fA-F]{6}',e['color']) else '#8899aa','area_pct':round(float(e.get('area_pct') or 0),2),'depth_avg':round(float(e.get('depth_avg') or 0),3)} for e in (row.get('pano_elements') if isinstance(row.get('pano_elements'),list) else [])[:32] if isinstance(e,dict) and isinstance(e.get('id'),(int,float)) and 1<=int(e['id'])<=255]
        # where a walkthrough of the unit starts (pins dropped in the Units setup page, the window's
        # coordinates like a drawn outline); a pin outside the unit is left out
        unit['pins']=unit_pins(row.get('pins'),shape,offset)
        units.append(unit)
    return units


def node_footprints(geometry,nodes_of_index):
    """Each object's footprint (convex outline from above), in the building's coordinates.
    geometry: native_glb.geometry output (with 'index'); nodes_of_index: index -> source node."""
    from shapely.geometry import MultiPoint
    out={}
    for mesh in geometry:
        points=np.concatenate([q['positions'][:,[0,2]] for q in mesh['primitives']]) if mesh['primitives'] else None
        if points is None or len(points)<3:continue
        hull=MultiPoint([tuple(p) for p in np.unique(np.round(points,3),axis=0)]).convex_hull
        tolerance=.02
        while hull.geom_type=='Polygon' and len(hull.exterior.coords)>129 and tolerance<10:hull=hull.simplify(tolerance);tolerance*=2
        if hull.geom_type=='Polygon' and hull.area>=.01:out[nodes_of_index[mesh['index']]]=[[round(x,3),round(z,3)] for x,z in list(hull.exterior.coords)[:-1]]
    return out
