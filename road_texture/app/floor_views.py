"""Revision-bound floor assets from published Dynamic creation source data."""
import hashlib
import json
from pathlib import Path
from types import SimpleNamespace

import numpy as np
from shapely.geometry import Polygon, box
from shapely.ops import unary_union
from app import buildings as BLD, model3d as M3

VERSION = 12


def plan(model, index, base):
    from app.room_plan import room_plan
    from app.room_geometry import has_structure, storey_room_boxes
    from app.stair_geometry import stair_openings
    storey=model['storeys'][index];r=storey['footprint']['rect']
    out={'bounds':[r['x']-r['w']/2,r['z']-r['l']/2,r['x']+r['w']/2,r['z']+r['l']/2],
         'rooms':[],'walls':[],'openings':[],'columns':[],'holes':stair_openings(model,index),'interior':bool(storey['rooms'])}
    if not has_structure(storey):
        items=storey.get('workshop') or []
        if items:
            out['units_defined']=False
            out['outlines']=[{'points':[[p['x'],p['z']] for p in it['points']],'holes':[]} for it in items if it['kind']=='slab']
            out['walls']=[{'id':it['id'],'start':[it['points'][0]['x'],it['points'][0]['z']],'end':[it['points'][1]['x'],it['points'][1]['z']],'thickness':it['thickness_m']} for it in items if it['kind']=='wall']
            points=[p for it in items for p in it.get('points') or []]
            if points:out['bounds']=[min(p['x'] for p in points),min(p['z'] for p in points),max(p['x'] for p in points),max(p['z'] for p in points)]
        return out
    pieces=storey_room_boxes(model,index,base)
    out['columns']=[[p[3],p[7],p[4],p[8]] for p in pieces if p[1]=='column']
    for region in room_plan(storey)['regions']:
        room=region['room'];slabs=[box(p[3],p[7],p[4],p[8]) for p in pieces if p[1]=='slab' and p[0].startswith(room['id']+'_floor')]
        polygon=Polygon(region['points']).buffer(-region['thickness']/2,join_style=2)
        if slabs:polygon=polygon.intersection(unary_union(slabs))
        polygons=[polygon] if polygon.geom_type=='Polygon' else list(getattr(polygon,'geoms',[]))
        for poly in polygons:
            if poly.is_empty or poly.geom_type!='Polygon':continue
            point=poly.representative_point()
            out['rooms'].append({'id':room['id'],'name':room['name'],'wall_ids':[e['wall_id'] for e in room['boundary']],'points':list(poly.exterior.coords)[:-1],
                                 'holes':[list(ring.coords)[:-1] for ring in poly.interiors],
                                 'label':[point.x,point.y],'area_m2':round(poly.area,2)})
    for wall in storey['walls']:
        if any(f['kind']=='balcony' and f.get('balcony_type')=='interior' and f.get('wall_id')==wall['id'] for f in storey.get('features') or []):continue
        a=[wall['start']['x'],wall['start']['z']];b=[wall['end']['x'],wall['end']['z']]
        out['walls'].append({'id':wall['id'],'start':a,'end':b,'thickness':wall['thickness_m']})
        direction=(np.asarray(b)-a)/np.linalg.norm(np.asarray(b)-a)
        for opening in storey['openings']:
            if opening['wall_id']==wall['id']:
                out['openings'].append({'kind':opening['kind'],'start':(np.asarray(a)+direction*opening['offset_m']).tolist(),
                                        'end':(np.asarray(a)+direction*(opening['offset_m']+opening['width_m'])).tolist(),
                                        'thickness':wall['thickness_m']})
    return out


def build(folder,meta,source):
    """Cache each storey's actual surfaces, excluding roofs/other storeys/site geometry."""
    model=BLD.check(source,building_id=meta['building'])
    signature=hashlib.sha256(json.dumps([VERSION,meta.get('content_revision'),model],sort_keys=True).encode()).hexdigest()[:20]
    target=Path(folder)/'floor-views'/signature;manifest=target/'manifest.json'
    if manifest.exists():return target,json.loads(manifest.read_text())
    target.mkdir(parents=True,exist_ok=True)
    parts=BLD.parts(model);floors=[];base=(model.get('site') or {}).get('foundation_height_m',0)
    for i,storey in enumerate(model['storeys']):
        own=[p for p in parts if p.get('storey_id')==storey['id']]
        if storey['kind']=='floor' and storey.get('footprint') and own:
            images,materials,meshes=[],[],[]
            scatter={'objects':{'floor':{'meta':{'name':BLD.level_name(model['storeys'],i),'format':'floor','width_m':meta['width_m'],
                       'height_m':storey['height_m'],'depth_m':meta['depth_m']},'parts':own}},
                     'placements':[{'auto':{},'items':[{'id':'floor','object':'floor','x':0,'y':0,'a':0}]}]}
            result=M3._object_meshes(SimpleNamespace(kerb_surface=box(0,0,1,1)),scatter,1,1,1,0,0,0,images,materials,meshes)
            if result['problems']:raise ValueError('; '.join(result['problems']))
            path=target/(storey['id']+'.glb');temporary=path.with_suffix('.tmp')
            M3.write_glb_scene(temporary,meshes,materials,images);temporary.replace(path)
            floors.append({'id':storey['id'],'number':i+1,'name':BLD.level_name(model['storeys'],i),'elevation_m':base,
                           'height_m':storey['height_m'],'plan':plan(model,i,base),'bytes':path.stat().st_size})
        base+=storey['height_m']
    doc={'available':bool(floors),'source_revision':meta['source_revision'],'revision':meta.get('content_revision',''),
         'floors':floors,'version':VERSION}
    temporary=manifest.with_suffix('.tmp');temporary.write_text(json.dumps(doc));temporary.replace(manifest)
    return target,doc


def unit_room(u):
    """A unit as a room of the floor plan (its outline, label point and area), named as set."""
    polygon=Polygon(u['polygon']);label=polygon.representative_point()
    return {'id':u['id'],'name':u.get('name') or ('Unit '+str(u.get('number',''))),'points':list(polygon.exterior.coords)[:-1],'holes':[],'label':[label.x,label.y],'area_m2':polygon.area,**({'color':u['color']} if u.get('color') else {})}


def build_imported(folder,meta):
    """Slice the actual imported mesh at explicitly authored floor elevations; never infer rooms."""
    from app import objects as OB
    from app.mesh_sections import section,solid_shell
    units=(meta.get('properties') or {}).get('units') or []
    definitions=(meta.get('properties') or {}).get('floors') or []
    if not definitions:
        definitions=[{'number':n,'elevation_m':next(u['elevation_m'] for u in units if u['floor']==n),'height_m':next(u['height_m'] for u in units if u['floor']==n)} for n in sorted({u['floor'] for u in units})]
    if not definitions:return None,{'available':False,'reason':'No saved floors for this imported model. Open Imported Building Setup, apply the detected floors, save properties, then update the 3D scene and export again.','floors':[]}
    signature=hashlib.sha256(json.dumps([VERSION,meta.get('content_revision'),definitions,units],sort_keys=True).encode()).hexdigest()[:20]
    target=Path(folder)/'floor-views'/signature;manifest=target/'manifest.json'
    if manifest.exists():return target,json.loads(manifest.read_text())
    target.mkdir(parents=True,exist_ok=True);images=[];materials=[];meshes=[];native=None
    if (Path(folder)/'native-ref.json').exists():
        from app import native_glb as NG
        from app.object_materials import derived_source
        ref=json.loads((Path(folder)/'native-ref.json').read_text());native,native_binary=NG.extract(derived_source(Path(folder),(Path(folder)/ref['source']).resolve()),ref['nodes'],np.asarray(ref['transform']));meshes=NG.geometry(native,native_binary);materials=__import__('copy').deepcopy(native['materials'])
    else:
        parts=OB.load_saved(Path(folder));scatter={'objects':{'imported':{'meta':meta,'parts':parts}},'placements':[{'auto':{},'items':[{'id':'imported','object':'imported','x':0,'y':0,'a':0}]}]}
        M3._object_meshes(SimpleNamespace(kerb_surface=box(0,0,1,1)),scatter,1,1,1,0,0,0,images,materials,meshes)
    shell_meshes=[]
    if native is not None and any(d.get('nodes') for d in definitions):
        taken={n for d in definitions for n in d.get('nodes') or []}
        shell_meshes=[m for m in meshes if ref['nodes'][m['index']] not in taken]
    floors=[]
    for definition in sorted(definitions,key=lambda f:f['elevation_m']):
        # the roof (Manual: from the roof slice up) is a floor of its own: shown, selectable, no units
        number=definition['number'];own=[u for u in units if u['floor']==number];base=definition['elevation_m'];height=definition['height_m'];output=[];slabs=[]
        if definition.get('nodes') and native is not None:
            # an Auto floor: the file's own objects for this floor, whole, and the building's shell
            # (objects no floor took: frame, facade, core) cut at this floor's height
            # an Auto unit is its own object: its meshes are named rtaunit-<id> for the viewer to colour and pick
            own_nodes=set(definition['nodes']);unit_of={n:u['id'] for u in own for n in u.get('nodes') or []}
            output.extend({'name':('rtaunit-'+unit_of[ref['nodes'][m['index']]]) if ref['nodes'][m['index']] in unit_of else m['name'],'primitives':m['primitives']} for m in meshes if ref['nodes'][m['index']] in own_nodes)
            for mesh in shell_meshes:
                prims=[q for q in (section(primitive,base-.03,base+height-.06,None) for primitive in mesh['primitives']) if q is not None]
                if prims:output.append({'name':mesh['name'],'primitives':prims})
            if not output:raise ValueError('Floor '+str(number)+' contains no imported geometry.')
            identity='floor_import_'+str(number);path=target/(identity+'.glb');M3.write_glb_scene(path,output,materials,images);NG.retain_material_resources(path,native,native_binary)
            bounds=[-meta['width_m']/2,-meta['depth_m']/2,meta['width_m']/2,meta['depth_m']/2]
            rooms=[unit_room(u) for u in own if u.get('polygon')]
            floors.append({'id':identity,'number':number,'kind':definition.get('kind','floor'),'name':definition.get('name') or ('Ground floor' if number==1 else 'Floor '+str(number)),'elevation_m':base,'height_m':height,'plan':{'bounds':bounds,'rooms':rooms,'outlines':[],'units_defined':bool(own),'walls':[],'openings':[],'holes':[],'columns':[],'interior':True},'bytes':path.stat().st_size})
            continue
        top_cut=base+height+(.05 if definition.get('kind')=='roof' else -.06)
        for mesh in meshes:
            prims=[]
            for primitive in mesh['primitives']:
                q=section(primitive,base-.03,top_cut,definition.get('outline'))
                if q is not None:
                    prims.append(q)
                    if not own:
                        triangles=q['positions'][q['indices'].reshape(-1,3)]
                        for tri in triangles:
                            if max(tri[:,1])-min(tri[:,1])<.01 and base-.04<=float(tri[:,1].mean())<=base+.25:
                                polygon=Polygon(tri[:,[0,2]])
                                if polygon.is_valid and polygon.area>.0001:slabs.append(polygon)
            if prims:output.append({'name':mesh['name'],'primitives':prims})
        if definition.get('wall_thickness_m') and definition.get('outline'):
            capmat=len(materials);materials.append({'name':'Interior wall and section cap','doubleSided':True,'pbrMetallicRoughness':{'baseColorFactor':[.75,.73,.68,1],'roughnessFactor':.85,'metallicFactor':0}})
            output.append({'name':'Solid floor shell','primitives':[solid_shell(definition['outline'],base,top_cut,definition['wall_thickness_m'],capmat,add_floor=not bool(slabs))]})
        if not output:raise ValueError('Floor '+str(number)+' contains no imported geometry. Adjust its elevation, height or outline.')
        identity='floor_import_'+str(number);path=target/(identity+'.glb');M3.write_glb_scene(path,output,materials,images)
        if native is not None:NG.retain_material_resources(path,native,native_binary)
        bounds=[-meta['width_m']/2,-meta['depth_m']/2,meta['width_m']/2,meta['depth_m']/2];rooms=[]
        for u in own:
            r=u.get('bounds',bounds);x,z,X,Z=r
            polygon=Polygon(u.get('polygon') or [[x,z],[X,z],[X,Z],[x,Z]]);label=polygon.representative_point()
            rooms.append({'id':u['id'],'name':u.get('name') or ('Unit '+u['number']),'points':list(polygon.exterior.coords)[:-1],'holes':[],'label':[label.x,label.y],'area_m2':polygon.area,**({'color':u['color']} if u.get('color') else {})})
        outlines=[{'points':definition['outline'],'holes':[]}] if definition.get('outline') else []
        if not outlines and slabs:
            footprint=unary_union(slabs).simplify(.005,preserve_topology=True)
            for polygon in ([footprint] if footprint.geom_type=='Polygon' else getattr(footprint,'geoms',[])):
                if polygon.geom_type=='Polygon':outlines.append({'points':list(polygon.exterior.coords)[:-1],'holes':[list(r.coords)[:-1] for r in polygon.interiors]})
        if definition.get('outline'):bounds=list(Polygon(definition['outline']).bounds)
        floors.append({'id':identity,'number':number,'kind':definition.get('kind','floor'),'name':definition.get('name') or ('Ground floor' if number==1 else 'Floor '+str(number)),'elevation_m':base,'height_m':height,'plan':{'bounds':bounds,'rooms':rooms,'outlines':outlines,'units_defined':bool(own),'walls':[],'openings':[],'holes':[],'columns':[],'interior':True},'bytes':path.stat().st_size})
    doc={'available':True,'revision':meta.get('content_revision',''),'source_revision':-1,'floors':floors,'version':VERSION};manifest.write_text(json.dumps(doc));return target,doc
