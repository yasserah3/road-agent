"""Bake a material-bearing model to a flat silhouette and bounded surface-relief maps."""
from pathlib import Path
import json
import math
import shutil
import subprocess
import threading
import uuid
import os
import numpy as np
from PIL import Image
from skimage.measure import find_contours
from shapely.geometry import Polygon
from app import objects as OB, model3d as M3

def convert(source):
    if source.suffix.lower()!='.fbx':return source
    blender=shutil.which('blender')
    if not blender:
        paths=sorted(Path(os.environ.get('ProgramFiles','C:/Program Files')).glob('Blender Foundation/Blender */blender.exe'));blender=str(paths[-1]) if paths else None
    if not blender:raise ValueError('FBX material baking needs Blender installed. Use an embedded-texture GLB otherwise.')
    target=source.with_suffix('.glb')
    result=subprocess.run([blender,'--background','--factory-startup','--disable-autoexec','--python',str(Path(__file__).with_name('fbx_to_glb.py')),'--',str(source.resolve()),str(target.resolve())],capture_output=True,timeout=300)
    if result.returncode or not target.exists():raise ValueError('FBX conversion failed. Export an embedded-texture GLB from Blender.')
    return target

def bake(source,folder,resolution=1024,tolerance=.05,progress=lambda *args:None):
    source=convert(source)
    if source.suffix.lower()=='.glb':
        from app import native_glb as NG
        document,binary=NG.read(source);records=NG.records(document)
        faces=sum(document['accessors'][p['indices']]['count']//3 if 'indices' in p else document['accessors'][p['attributes']['POSITION']]['count']//3 for r in records for p in document['meshes'][document['nodes'][r['node']]['mesh']]['primitives'])
        if faces>3000000:raise ValueError('Bake at most 3 million triangles per import. Split this layout first.')
        if any(im.get('uri') and not im['uri'].startswith('data:') for im in document.get('images',[])):raise ValueError('Embed the material textures in the GLB before generating maps.')
        del document,binary,records
    parts=OB._from_trimesh(source,preserve_scene=True)
    if not parts:raise ValueError('No mesh geometry found.')
    count=sum(len(p['faces']) for p in parts)
    if count>3000000:raise ValueError('Bake at most 3 million triangles per geometry import. Split very large layouts first.')
    lo=np.min([p['pos'].min(0) for p in parts],0);hi=np.max([p['pos'].max(0) for p in parts],0);span=hi-lo
    if min(span[0],span[2])<1e-5:raise ValueError('The model needs a non-zero X/Z footprint. Export it Y up.')
    w=int(resolution);h=max(16,round(resolution*span[2]/span[0]))
    if h>resolution:w=max(16,round(resolution*span[0]/span[2]));h=resolution
    zbuffer=np.full((h,w),-np.inf,dtype='float32');colour=np.zeros((h,w,4),dtype='uint8');done=0
    for p in parts:
        vertices=p['pos'];xz=(vertices[:,[0,2]]-lo[[0,2]])/span[[0,2]]*np.array([w-1,h-1]);texture=np.asarray(p['image'].convert('RGBA')) if p['image'] is not None else None
        factor=np.asarray(p['colour'][:3],dtype=float);factor=np.clip(factor,0,1)
        for face in p['faces']:
            done+=1
            if done%2500==0:progress(done/count*.82,f'Baking triangle {done:,} / {count:,}')
            tri=xz[face];a,b,c=tri;den=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1])
            if abs(den)<1e-10:continue
            x0,y0=np.maximum(0,np.floor(tri.min(0)).astype(int));x1,y1=np.minimum([w-1,h-1],np.ceil(tri.max(0)).astype(int))
            if x1<x0 or y1<y0:continue
            ys,xs=np.mgrid[y0:y1+1,x0:x1+1]
            u=((b[1]-c[1])*(xs-c[0])+(c[0]-b[0])*(ys-c[1]))/den;v=((c[1]-a[1])*(xs-c[0])+(a[0]-c[0])*(ys-c[1]))/den;t=1-u-v
            heights=u*vertices[face[0],1]+v*vertices[face[1],1]+t*vertices[face[2],1]
            mask=(u>=-1e-5)&(v>=-1e-5)&(t>=-1e-5)&(heights>zbuffer[y0:y1+1,x0:x1+1])
            if not mask.any():continue
            rgba=np.empty((*u.shape,4),dtype='uint8');rgba[:,:,:3]=factor*255;rgba[:,:,3]=255
            if texture is not None and p['uv'] is not None:
                uv=p['uv'][face];tx=(u*uv[0,0]+v*uv[1,0]+t*uv[2,0])%1;ty=(u*uv[0,1]+v*uv[1,1]+t*uv[2,1])
                if source.suffix.lower()!='.glb':ty=1-ty
                ty%=1
                samples=texture[np.minimum(texture.shape[0]-1,(ty*texture.shape[0]).astype(int)),np.minimum(texture.shape[1]-1,(tx*texture.shape[1]).astype(int))]
                rgba[:,:,:3]=np.clip(samples[:,:,:3]*factor,0,255).astype('uint8');rgba[:,:,3]=samples[:,:,3]
            mask&=rgba[:,:,3]>16
            zbuffer[y0:y1+1,x0:x1+1][mask]=heights[mask];colour[y0:y1+1,x0:x1+1][mask]=rgba[mask]
    covered=np.isfinite(zbuffer)
    if not covered.any():raise ValueError('No upward area could be projected from this geometry.')
    progress(.85,'Tracing the exterior silhouette and holes…')
    # Marching contours preserve concavities, separate islands and courtyards.
    contours=find_contours(np.pad(covered.astype(float),1),.5)
    rings=[]
    for contour in contours:
        xy=np.column_stack([(contour[:,1]-1)/(w-1)*span[0]+lo[0],(contour[:,0]-1)/(h-1)*span[2]+lo[2]])
        poly=Polygon(xy)
        if poly.is_valid and poly.area>span[0]*span[2]/(w*h):rings.append(poly)
    rings.sort(key=lambda p:p.area,reverse=True);geometry=Polygon()
    for ring in rings:geometry=geometry.symmetric_difference(ring)
    if geometry.is_empty:raise ValueError('The projected silhouette is empty.')
    used=max(0,float(tolerance));simple=geometry.simplify(used,preserve_topology=True)
    def polygons(g):return [g] if g.geom_type=='Polygon' else [p for p in g.geoms if p.geom_type=='Polygon']
    def vertex_count(g):return sum(len(p.exterior.coords)+sum(len(r.coords) for r in p.interiors) for p in polygons(g))
    minimum=4*sum(1+len(p.interiors) for p in polygons(geometry));budget=max(512,minimum)
    for _ in range(20):
        if vertex_count(simple)<=budget:break
        used=max(used*1.5,span[[0,2]].max()/max(w,h));simple=geometry.simplify(used,preserve_topology=True)
    points,faces=M3.triangulate(polygons(simple));pos=np.column_stack([points[:,0]-(lo[0]+hi[0])/2,np.zeros(len(points)),points[:,1]-(lo[2]+hi[2])/2])
    if np.cross(pos[faces[:,1]]-pos[faces[:,0]],pos[faces[:,2]]-pos[faces[:,0]])[:,1].mean()<0:faces=faces[:,::-1].copy()
    uv=np.column_stack([(points[:,0]-lo[0])/span[0],(points[:,1]-lo[2])/span[2]])
    # The model is completely flat. All height becomes a bounded detail texture.
    valid=zbuffer[covered];height=np.zeros((h,w),dtype=float);height[covered]=(valid-valid.min())/max(1e-6,float(valid.max()-valid.min()))
    gy,gx=np.gradient(height);normal=np.stack([-gx*4,-gy*4,np.ones_like(height)],axis=-1);normal/=np.linalg.norm(normal,axis=-1,keepdims=True)
    Image.fromarray(colour).save(folder/'colour.png');Image.fromarray((height*255).astype('uint8')).save(folder/'height.png');Image.fromarray(((normal*.5+.5)*255).astype('uint8')).save(folder/'normal.png')
    M3.write_glb_scene(folder/'shape.glb',[{'name':'Flat layout silhouette','primitives':[{'positions':pos,'indices':faces,'normals':np.tile([0,1,0],(len(pos),1)),'uv0':uv,'material':0}]}],[{'name':'Flat silhouette','doubleSided':True,'pbrMetallicRoughness':{'baseColorFactor':[.4,.65,.75,1],'metallicFactor':0,'roughnessFactor':.9}}],[])
    result={'input_triangles':count,'output_triangles':len(faces),'output_vertices':len(pos),'width_m':float(span[0]),'depth_m':float(span[2]),'height_m':0,'tolerance_m':used,'raster_error_m':float(math.hypot(span[0]/w,span[2]/h)),'map_size':[w,h],
            'note':'Flat silhouette; original height is baked into small parallax detail. Outline tolerance '+str(round(used,4))+' m plus pixel sampling. Courtyard holes and separate islands are retained.'}
    (folder/'geometry.json').write_text(json.dumps(result),encoding='utf-8');progress(1,'Shape and parallax maps ready.');return result

def register(app,work):
    from fastapi import UploadFile,File,Form,HTTPException
    from fastapi.responses import FileResponse
    root=Path(work)/'layout-geometry';root.mkdir(exist_ok=True);jobs={}
    @app.post('/api/layout-geometry')
    async def create(file:UploadFile=File(...),resolution:int=Form(1024),tolerance_m:float=Form(.05)):
        if resolution not in (512,1024,2048) or not np.isfinite(tolerance_m) or not 0<=tolerance_m<=10:raise HTTPException(400,'Use 512, 1024 or 2048 pixels and a valid outline tolerance.')
        suffix=Path(file.filename or '').suffix.lower()
        if suffix not in ('.glb','.fbx','.obj'):raise HTTPException(400,'Choose material-bearing GLB, FBX or OBJ geometry. GLB embeds textures reliably.')
        identity=uuid.uuid4().hex[:12];folder=root/identity;folder.mkdir();source=folder/('source'+suffix)
        total=0
        with source.open('wb') as stream:
            while chunk:=await file.read(1048576):
                total+=len(chunk)
                if total>256*1048576:raise HTTPException(400,'Geometry must be below 256 MB.')
                stream.write(chunk)
        job={'id':identity,'state':'running','progress':0,'message':'Reading source materials and geometry…'};jobs[identity]=job
        def run():
            try:
                result=bake(source,folder,resolution,tolerance_m,lambda p,m:job.update(progress=p,message=m))
                job.update(state='ready',result={**result,'id':identity,'url':f'/api/layout-geometry/{identity}/shape','colour_url':f'/api/layout-geometry/{identity}/colour','height_url':f'/api/layout-geometry/{identity}/height','normal_url':f'/api/layout-geometry/{identity}/normal'})
            except Exception as e:job.update(state='error',message=str(e))
        threading.Thread(target=run,daemon=True).start();return job
    @app.get('/api/layout-geometry/{identity}')
    def status(identity:str):
        if identity not in jobs:raise HTTPException(404,'Geometry generation not found. Generate again after restarting the app.')
        return jobs[identity]
    @app.get('/api/layout-geometry/{identity}/{kind}')
    def asset(identity:str,kind:str):
        import re
        if not re.fullmatch('[a-f0-9]{12}',identity):raise HTTPException(400,'Invalid geometry ID.')
        name={'shape':'shape.glb','colour':'colour.png','height':'height.png','normal':'normal.png'}.get(kind)
        path=root/identity/(name or 'missing')
        if not name or not path.exists():raise HTTPException(404,'Generated asset not found.')
        return FileResponse(path)
