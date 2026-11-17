"""Layout surfaces: a lightweight plane with ONE parallax texture (colour in RGB, height in alpha).

The height comes from a baked high-poly model (app/layout_geometry.py), whose real height
range it keeps, or from an uploaded image's brightness as small surface detail.
"""
from pathlib import Path
import json,uuid,io,asyncio
import numpy as np
from PIL import Image,ImageFilter
from app import objects as OB,model3d as M3,imported_scene as ISC
MAX_DEPTH_M=10.0

def register(app,work,objects,lock,meta_for):
 from fastapi import UploadFile,File,Form,HTTPException
 from fastapi.responses import FileResponse
 root=Path(work)/'layout-surfaces';root.mkdir(exist_ok=True)
 @app.get('/api/layout-surfaces')
 def listing():return {'layouts':[json.loads(p.read_text()) for p in root.glob('*/layout.json')]}
 @app.post('/api/layout-surfaces')
 async def create(image:UploadFile=File(None),plane:UploadFile=File(None),name:str=Form('Layout surface'),depth_m:float=Form(.02),shape_id:str=Form(''),map_id:str=Form('')):
  if not np.isfinite(depth_m) or not 0<=depth_m<=MAX_DEPTH_M:raise HTTPException(400,'Choose a relief depth from 0 to 10 metres.')
  if not plane and not shape_id:raise HTTPException(400,'Upload a plane or import a generated shape.')
  if not image and not map_id:raise HTTPException(400,'Upload an image or import generated maps.')
  geometry_root=Path(work)/'layout-geometry'
  if shape_id:ISC.safe(shape_id)
  if map_id:ISC.safe(map_id)
  suffix=Path(plane.filename or '').suffix.lower() if plane else '.glb'
  if suffix not in ('.fbx','.glb','.obj'):raise HTTPException(400,'Choose an FBX, GLB or OBJ plane.')
  identity=uuid.uuid4().hex[:12];folder=root/identity;folder.mkdir();source=folder/('plane'+suffix)
  try:
   plane_bytes=await plane.read(128*1048576+1) if plane else None
   image_bytes=await image.read(64*1048576+1) if image else None
   def build():
    if plane:
     data=plane_bytes
     if len(data)>128*1048576:raise ValueError('Use a plane smaller than 128 MB.')
     source.write_bytes(data)
    else:
     import shutil
     shutil.copyfile(geometry_root/shape_id/'shape.glb',source)
    relief_m=None;texture_m=None
    if image:
     raw=image_bytes
     if len(raw)>64*1048576:raise ValueError('Use an image smaller than 64 MB.')
     with Image.open(io.BytesIO(raw)) as im:im.thumbnail((4096,4096));colour=im.convert('RGB')
     # Small surface detail from the image's brightness.
     packed=Image.merge('RGBA',(*colour.split(),colour.convert('L').filter(ImageFilter.GaussianBlur(1))))
    else:
     baked=geometry_root/map_id
     if (baked/'surface.png').exists():
      with Image.open(baked/'surface.png') as im:packed=im.convert('RGBA')
     else:  # baked before the single texture existed
      with Image.open(baked/'colour.png') as c,Image.open(baked/'height.png') as hgt:packed=Image.merge('RGBA',(*c.convert('RGB').split(),hgt.convert('L').resize(c.size)))
     if (baked/'geometry.json').exists():
      info=json.loads((baked/'geometry.json').read_text());relief_m=info.get('relief_m');texture_m=[info.get('width_m'),info.get('depth_m')]
    # Previews of the one texture's two halves.
    packed.convert('RGB').save(folder/'colour.jpg',quality=94);height=packed.getchannel('A');height.save(folder/'height.png')
    h=np.asarray(height,dtype=np.float32)/255;gy,gx=np.gradient(h);normal=np.stack([-gx*5,-gy*5,np.ones_like(h)],-1);normal/=np.linalg.norm(normal,axis=-1,keepdims=True)
    Image.fromarray(((normal*.5+.5)*255).astype('uint8')).save(folder/'normal.png');packed.save(folder/'surface.png')
    parts=OB._from_fbx(source,preserve_scene=True) if suffix=='.fbx' else OB._from_trimesh(source,preserve_scene=True)
    if not parts or sum(len(p['faces']) for p in parts)>200000:raise ValueError('Use a lightweight plane with at most 200,000 triangles.')
    lo,hi=ISC.bounds(parts);center=np.array([(lo[0]+hi[0])/2,lo[1],(lo[2]+hi[2])/2]);span=np.maximum(hi-lo,.001)
    images=[((folder/'surface.png').read_bytes(),'image/png')]
    # One texture: alpha is height, not opacity (the material stays opaque).
    relief={'index':0,'channel':3,'depth_m':depth_m,'size_m':[float(v) for v in (texture_m or [span[0],span[2]])]}
    if relief_m is not None:relief['relief_m']=float(relief_m)
    material={'name':name,'doubleSided':True,'pbrMetallicRoughness':{'baseColorTexture':{'index':0},'metallicFactor':0,'roughnessFactor':.9},'extras':{'relief':relief,'layout_surface':True}}
    meshes=[]
    for p in parts:
     v=p['pos']-center
     if p['uv'] is not None:
      uv=p['uv'].copy()
      if suffix!='.glb':uv[:,1]=1-uv[:,1]
     else:uv=np.column_stack([(p['pos'][:,0]-lo[0])/span[0],(p['pos'][:,2]-lo[2])/span[2]])
     meshes.append({'name':name,'primitives':[{'positions':v,'indices':p['faces'],'normals':M3._vertex_normals(v,p['faces']),'uv0':uv,'material':0}]})
    path=folder/'surface.glb';M3.write_glb_scene(path,meshes,[material],images)
    target=objects/identity;target.mkdir();from app import native_glb as NG
    doc,_=NG.read(path);ISC.write(target/'native-ref.json',{'source':__import__('os').path.relpath(path,target),'nodes':[r['node'] for r in NG.records(doc)],'transform':np.eye(4).tolist()})
    meta={'name':name[:160],'format':'glb','file':plane.filename if plane else 'Generated silhouette','scale':1,'turn':0,'scene_only':'layout','scene_role':'layout','content_revision':identity,'width_m':float(span[0]),'height_m':float(span[1]),'depth_m':float(span[2]),'properties':{'name':name[:160],'floors':[],'units':[]}};ISC.write(target/'meta.json',meta)
    result={'id':identity,'object_id':identity,'name':name[:160],'depth_m':depth_m,'url':f'/api/layout-surfaces/{identity}/model','colour_url':f'/api/layout-surfaces/{identity}/colour','height_url':f'/api/layout-surfaces/{identity}/height','normal_url':f'/api/layout-surfaces/{identity}/normal','surface_url':f'/api/layout-surfaces/{identity}/surface','channel':3,'relief_m':relief_m,'note':('One parallax texture baked from the model: '+format(relief_m,'.2f')+' m of source height, shown '+format(depth_m,'.2f')+' m deep.') if relief_m is not None else 'One texture; its height is image-derived surface detail, not measured terrain.'};ISC.write(folder/'layout.json',result);return result
   return await asyncio.to_thread(build)
  except (ValueError,OSError) as e:raise HTTPException(400,str(e)) from e
 @app.post('/api/layout-surfaces/geometry')
 def create_geometry(map_id:str=Form(...),name:str=Form('Layout geometry'),preserve_source:bool=Form(True)):
  """The imported model itself as a layout object: real 3D, nothing simplified."""
  from app import native_glb as NG,layout_geometry as LG
  ISC.safe(map_id);source=Path(work)/'layout-geometry'/map_id/'source.glb'
  if not source.exists():raise HTTPException(404,'Import the geometry again: its model is no longer available.')
  identity=uuid.uuid4().hex[:12];folder=root/identity;folder.mkdir()
  try:
   d,b=NG.read(source)
   if LG.BLOCKING_EXTENSIONS&set(d.get('extensionsRequired',[])):raise ValueError('Export the model without Draco or meshopt compression.')
   from app.gltf_buffers import validate_buffers
   validate_buffers(d,b)
   records=NG.records(d)
   if not records:raise ValueError('No mesh geometry found.')
   count=LG.glb_triangles(d)
   if count>LG.MAX_TRIANGLES:raise ValueError(f'Use at most {LG.MAX_TRIANGLES:,} triangles per import.')
   lo=np.min([r['lo'] for r in records],0);hi=np.max([r['hi'] for r in records],0);span=np.maximum(hi-lo,.001)
   center=np.array([(lo[0]+hi[0])/2,lo[1],(lo[2]+hi[2])/2])
   path=folder/'surface.glb'
   if preserve_source:
    import shutil
    shutil.copyfile(source,path)
   else:
    scene=d['scenes'][d.get('scene',0)]
    d['nodes'].append({'name':name[:160],'translation':(-center).tolist(),'children':list(scene['nodes'])});scene['nodes']=[len(d['nodes'])-1]
    NG.write(path,d,b)
   target=objects/identity;target.mkdir();doc=d;del b
   ISC.write(target/'native-ref.json',{'source':__import__('os').path.relpath(path,target),'nodes':[r['node'] for r in NG.records(doc)],'transform':np.eye(4).tolist()})
   meta={'name':name[:160],'format':'glb','file':'Real geometry','scale':1,'turn':0,'scene_only':'layout','scene_role':'layout','content_revision':identity,'width_m':float(span[0]),'height_m':float(span[1]),'depth_m':float(span[2]),'properties':{'name':name[:160],'floors':[],'units':[]}};ISC.write(target/'meta.json',meta)
   result={'id':identity,'object_id':identity,'name':name[:160],'kind':'geometry','triangles':int(count),'preserve_source':preserve_source,'source_bounds_center':center.tolist(),'default_position':[0,0,0],'url':f'/api/layout-surfaces/{identity}/model',
    'note':f'Real geometry: {count:,} triangles, nothing simplified. HTML exports store it quantized (within 0.25 mm) and compressed.'}
   ISC.write(folder/'layout.json',result);return result
  except (ValueError,OSError) as e:
   import shutil;shutil.rmtree(folder,ignore_errors=True);shutil.rmtree(objects/identity,ignore_errors=True)
   raise HTTPException(400,str(e)) from e
 @app.get('/api/layout-surfaces/{identity}/{kind}')
 def get(identity:str,kind:str):
  ISC.safe(identity);names={'model':'surface.glb','colour':'colour.jpg','height':'height.png','normal':'normal.png','surface':'surface.png'}
  if kind not in names or not (root/identity/names[kind]).exists():raise HTTPException(404,'Layout file not found.')
  return FileResponse(root/identity/names[kind])
 @app.post('/api/imported-scenes/{sid}/layout-surfaces/{identity}')
 def add(sid:str,identity:str,payload:dict):
  ISC.safe(sid);ISC.safe(identity)
  with lock:
   path=Path(work)/'imported-scenes'/sid/'scene.json'
   if not path.exists() or not (root/identity/'layout.json').exists():raise HTTPException(404,'Scene or layout not found.')
   doc=json.loads(path.read_text())
   if payload.get('revision')!=doc['revision']:raise HTTPException(409,'Reopen the scene before adding the layout.')
   surface=json.loads((root/identity/'layout.json').read_text())
   position=payload.get('position',surface.get('default_position',[0,.25,0]))
   if not isinstance(position,list) or len(position)!=3 or any(not isinstance(v,(int,float)) or not np.isfinite(v) or abs(v)>1e9 for v in position):raise HTTPException(400,'Enter valid X, Y and Z positions.')
   if surface.get('preserve_source'):
    # Legacy imported scenes use a floating origin. Apply it equally to this source.
    position=(np.asarray(position)-np.asarray(doc.get('origin') or [0,0,0])).tolist()
   # Check old saved surfaces too, before changing the target scene.
   from app import native_glb as NG
   from app.gltf_buffers import validate_buffers
   try:
    model,binary=NG.read(root/identity/'surface.glb');validate_buffers(model,binary)
   except (ValueError,OSError) as error:
    raise HTTPException(400,str(error)) from error
   meta=meta_for(identity);item=next((i for i in doc['items'] if i['object_id']==identity and i['role']=='layout'),None);added=item is None
   if item is None:
    item={'id':uuid.uuid4().hex[:12],'object_id':identity,'name':meta['name'],'role':'layout','visible':True,'position':position,'rotation_deg':0,'scale':1};doc['items'].append(item)
   else:item.update(position=position,visible=True)
   doc['revision']+=1;ISC.write(path,doc)
   return {'id':sid,'revision':doc['revision'],'item_id':item['id'],'added':added}
