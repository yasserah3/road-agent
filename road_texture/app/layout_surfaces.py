"""Image-derived small surface relief on an imported plane; no terrain reconstruction."""
from pathlib import Path
import json,uuid,io,asyncio
import numpy as np
from PIL import Image,ImageFilter
from app import objects as OB,model3d as M3,imported_scene as ISC

def register(app,work,objects,lock,meta_for):
 from fastapi import UploadFile,File,Form,HTTPException
 from fastapi.responses import FileResponse
 root=Path(work)/'layout-surfaces';root.mkdir(exist_ok=True)
 @app.get('/api/layout-surfaces')
 def listing():return {'layouts':[json.loads(p.read_text()) for p in root.glob('*/layout.json')]}
 @app.post('/api/layout-surfaces')
 async def create(image:UploadFile=File(None),plane:UploadFile=File(None),name:str=Form('Layout surface'),depth_m:float=Form(.02),shape_id:str=Form(''),map_id:str=Form('')):
  if not np.isfinite(depth_m) or not 0<=depth_m<=.2:raise HTTPException(400,'Choose surface relief from 0 to 0.2 metres.')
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
    if image:
     raw=image_bytes
     if len(raw)>64*1048576:raise ValueError('Use an image smaller than 64 MB.')
     with Image.open(io.BytesIO(raw)) as im:im.thumbnail((2048,2048));colour=im.convert('RGB')
    else:
     with Image.open(geometry_root/map_id/'colour.png') as im:colour=im.convert('RGB')
    colour.save(folder/'colour.jpg',quality=94)
    if map_id and not image:
     with Image.open(geometry_root/map_id/'height.png') as im:height=im.convert('L')
    else:height=colour.convert('L').filter(ImageFilter.GaussianBlur(1))
    h=np.asarray(height,dtype=float)/255;gy,gx=np.gradient(h);normal=np.stack([-gx*5,-gy*5,np.ones_like(h)],-1);normal/=np.linalg.norm(normal,axis=-1,keepdims=True)
    normal=Image.fromarray(((normal*.5+.5)*255).astype('uint8'));packed=np.dstack([np.full_like(h,255),np.full_like(h,190),h*255]).astype('uint8');height.save(folder/'height.png');normal.save(folder/'normal.png')
    parts=OB._from_fbx(source,preserve_scene=True) if suffix=='.fbx' else OB._from_trimesh(source,preserve_scene=True)
    if not parts or sum(len(p['faces']) for p in parts)>200000:raise ValueError('Use a lightweight plane with at most 200,000 triangles.')
    lo,hi=ISC.bounds(parts);center=np.array([(lo[0]+hi[0])/2,lo[1],(lo[2]+hi[2])/2]);span=np.maximum(hi-lo,.001)
    images=[]
    for im in [colour,normal,Image.fromarray(packed)]:buf=io.BytesIO();im.save(buf,'PNG');images.append((buf.getvalue(),'image/png'))
    material={'name':name,'doubleSided':True,'pbrMetallicRoughness':{'baseColorTexture':{'index':0},'metallicFactor':0,'roughnessFactor':1,'metallicRoughnessTexture':{'index':2}},'normalTexture':{'index':1},'extras':{'relief':{'index':2,'channel':2,'depth_m':depth_m},'layout_surface':True}}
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
    result={'id':identity,'object_id':identity,'name':name[:160],'depth_m':depth_m,'url':f'/api/layout-surfaces/{identity}/model','colour_url':f'/api/layout-surfaces/{identity}/colour','height_url':f'/api/layout-surfaces/{identity}/height','normal_url':f'/api/layout-surfaces/{identity}/normal','note':'Image-derived small surface detail; not measured terrain height.'};ISC.write(folder/'layout.json',result);return result
   return await asyncio.to_thread(build)
  except (ValueError,OSError) as e:raise HTTPException(400,str(e)) from e
 @app.get('/api/layout-surfaces/{identity}/{kind}')
 def get(identity:str,kind:str):
  ISC.safe(identity);names={'model':'surface.glb','colour':'colour.jpg','height':'height.png','normal':'normal.png'}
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
   position=payload.get('position',[0,.25,0])
   if not isinstance(position,list) or len(position)!=3 or any(not isinstance(v,(int,float)) or not np.isfinite(v) or abs(v)>1e9 for v in position):raise HTTPException(400,'Enter valid X, Y and Z positions.')
   meta=meta_for(identity);item=next((i for i in doc['items'] if i['object_id']==identity and i['role']=='layout'),None);added=item is None
   if item is None:
    item={'id':uuid.uuid4().hex[:12],'object_id':identity,'name':meta['name'],'role':'layout','visible':True,'position':position,'rotation_deg':0,'scale':1};doc['items'].append(item)
   else:item.update(position=position,visible=True)
   doc['revision']+=1;ISC.write(path,doc)
   return {'id':sid,'revision':doc['revision'],'item_id':item['id'],'added':added}
