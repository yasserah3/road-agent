"""Reviewable suggestions from normalized import geometry, never inferred apartment ownership."""
import io
import re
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
        for a,b in zip(ordered,ordered[1:]):
            if a['elevation_m']+a['height_m']>b['elevation_m']+.001:raise ValueError('Floor height bands must not overlap.')
        for u in units:
            f=next((f for f in floors if f['number']==u['floor']),None)
            if f is None or f.get('kind')=='roof' or abs(f['elevation_m']-u['elevation_m'])>.001 or abs(f['height_m']-u['height_m'])>.001:raise ValueError('Unit floor levels must match the saved floors.')
    for i,a in enumerate(units):
        pa=unit_polygon(a)
        if pa is None or not pa.is_valid or pa.area<.01:raise ValueError('Every imported unit needs a valid boundary.')
        for b in units[i+1:]:
            if a['floor']!=b['floor']:continue
            if abs(a['elevation_m']-b['elevation_m'])>.001 or abs(a['height_m']-b['height_m'])>.001:
                raise ValueError('Units on the same floor need matching elevations and heights.')
            pb=unit_polygon(b)
            if pb is not None and pa.intersection(pb).area>.001:raise ValueError('Units on the same floor must not overlap.')


def validate_floor_volumes(floors,meta):
    for f in floors or []:
        if f.get('outline') is None:continue
        if f['elevation_m']+f['height_m']>meta['height_m']+.05:raise ValueError('The floor stack exceeds the imported building height. Adjust the level heights before saving.')
        if any(abs(p[0])>meta['width_m']/2+.05 or abs(p[1])>meta['depth_m']/2+.05 for p in f['outline']):raise ValueError('Keep floor outlines inside the imported building bounds.')
