"""A self-contained road test scene, using the production instance/material exporter."""
from types import SimpleNamespace
import math
import numpy as np
from shapely.geometry import box
from app import model3d as M3
from app.scene_buildings import capture_spacing


def settings(count,gap):
    if type(count) is not int or not 1<=count<=8:raise ValueError('Use 1 to 8 buildings on each side.')
    if not math.isfinite(gap) or not 0<=gap<=100:raise ValueError('Gap must be between 0 and 100 m.')
    return count,gap


def layout(oid,meta,count=3,gap=4):
    count,gap=settings(count,gap)
    k=meta.get('scale',1);w=meta['width_m']*k;d=meta['depth_m']*k
    if meta.get('turn',0)%2:w,d=d,w
    width=max(48,count*w+(count-1)*gap+24);depth=max(48,2*d+40)
    placements=[]
    for sign,angle in ((-1,180),(1,0)):
        p={'object':oid,'cx':width/2,'cy':depth/2+sign*(12+d/2),'angle':angle,'nx':count,'ny':1,'gap_x':gap,'gap_y':0}
        capture_spacing(p,{oid:meta},{})
        placements.append(p)
    return {'width_m':width,'depth_m':depth,'count_per_side':count,'gap_m':gap,'placements':placements}


def write(path,doc,scatter):
    width,depth=doc['width_m'],doc['depth_m'];materials=[];meshes=[];images=[]
    # Original simple road, kerbs, sidewalks and plots, in the same metre/Y-up frame.
    def horizontal(name,x0,x1,z0,z1,y,colour):
        index=len(materials);materials.append({'name':name,'doubleSided':False,'pbrMetallicRoughness':{'baseColorFactor':[*colour,1],'metallicFactor':0,'roughnessFactor':.9}})
        points=np.array([[x0,y,z0],[x0,y,z1],[x1,y,z1],[x1,y,z0]],float)
        meshes.append({'name':name,'primitives':[{'positions':points,'normals':np.array([[0,1,0]]*4,float),'indices':np.array([[0,1,2],[0,2,3]]),'material':index}]})
    horizontal('Block_plot',-width/2,width/2,-depth/2,depth/2,0,[.26,.31,.25])
    horizontal('Road_preview',-width/2,width/2,-4,4,.02,[.13,.15,.17])
    for sign in (-1,1):
        horizontal('Block_plot',-width/2,width/2,*sorted([sign*8,sign*depth/2]),.18,[.26,.31,.25])
        horizontal('Sidewalk_preview',-width/2,width/2,*sorted([sign*4,sign*8]),.18,[.58,.59,.56])
        horizontal('Kerb_preview',-width/2,width/2,*sorted([sign*4,sign*4.25]),.20,[.72,.73,.70])
    for x in np.arange(-width/2+2,width/2-2,6):horizontal('RoadMarkings_preview',x,min(x+3,width/2),-.06,.06,.025,[.9,.87,.67])
    # Road collision tests use mask axes; the scene uses the same centered transform.
    stats=M3._object_meshes(SimpleNamespace(kerb_surface=box(0,depth/2-4,width,depth/2+4)),scatter,1,1,1,width,depth,.18,images,materials,meshes)
    size=M3.write_glb_scene(path,meshes,materials,images)
    return {'size_m':[width,depth],'file_bytes':size,'scatter':{k:v for k,v in stats.items() if not k.startswith('_')},'materials':len(materials),'images':len(images)}
