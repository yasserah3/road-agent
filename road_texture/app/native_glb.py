"""GLB scene assembly preserving shared meshes, source UVs and complete materials."""
import json,struct,copy,math
from pathlib import Path
import numpy as np

def accessor(d,b,index):
 a=d['accessors'][index];width={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}[a['type']];dtype=np.dtype({5120:'i1',5121:'u1',5122:'<i2',5123:'<u2',5125:'<u4',5126:'<f4'}[a['componentType']])
 def array(view_index,offset,count,columns,kind):
  view=d['bufferViews'][view_index];return np.ndarray((count,columns),dtype=kind,buffer=b,offset=view.get('byteOffset',0)+offset,strides=(view.get('byteStride',kind.itemsize*columns),kind.itemsize)).copy()
 out=array(a['bufferView'],a.get('byteOffset',0),a['count'],width,dtype) if 'bufferView' in a else np.zeros((a['count'],width),dtype=dtype)
 if a.get('sparse'):
  s=a['sparse'];i=s['indices'];v=s['values'];itype=np.dtype({5121:'u1',5123:'<u2',5125:'<u4'}[i['componentType']]);indices=array(i['bufferView'],i.get('byteOffset',0),s['count'],1,itype).ravel();out[indices]=array(v['bufferView'],v.get('byteOffset',0),s['count'],width,dtype)
 if a.get('normalized') and a['componentType']!=5126:out=np.maximum(out.astype(float)/np.iinfo(dtype).max,-1)
 return out

def geometry(d,b):
 """World-space primitives with original UVs and material indices for floor cuts."""
 from app import model3d as M3
 if not d.get('materials'):d['materials']=[{'name':'Default material','pbrMetallicRoughness':{'baseColorFactor':[1,1,1,1]}}]
 output=[]
 for r in records(d):
  world=np.asarray(r['world']);normal_matrix=np.linalg.pinv(world[:3,:3]).T;primitives=[]
  for p in d['meshes'][d['nodes'][r['node']]['mesh']]['primitives']:
   if p.get('mode',4)!=4:continue
   attrs=p['attributes'];v=accessor(d,b,attrs['POSITION']);positions=(np.column_stack([v,np.ones(len(v))])@world.T)[:,:3]
   indices=accessor(d,b,p['indices']).reshape(-1,3) if 'indices' in p else np.arange(len(v)).reshape(-1,3)
   if np.linalg.det(world[:3,:3])<0:indices=indices[:,::-1].copy()
   normals=accessor(d,b,attrs['NORMAL'])@normal_matrix.T if 'NORMAL' in attrs else M3._vertex_normals(positions,indices)
   normals/=np.maximum(np.linalg.norm(normals,axis=1,keepdims=True),1e-12)
   q={'positions':positions,'normals':normals,'indices':indices,'material':p.get('material',0)}
   for i in range(4):
    if 'TEXCOORD_'+str(i) in attrs:q['uv'+str(i)]=accessor(d,b,attrs['TEXCOORD_'+str(i)])
   if 'COLOR_0' in attrs:
    colors=accessor(d,b,attrs['COLOR_0']);q['colors']=np.column_stack([colors,np.ones(len(colors))]) if colors.shape[1]==3 else colors
   primitives.append(q)
  if primitives:output.append({'name':d['nodes'][r['node']].get('name','Imported floor'),'primitives':primitives})
 return output

def retain_material_resources(path,source,binary):
 """Reattach only used source PBR materials/textures to newly clipped geometry."""
 import base64
 d,raw=read(path);blob=bytearray(raw);used=sorted({p['material'] for m in d['meshes'] for p in m['primitives']});material_map={old:new for new,old in enumerate(used)};materials=[copy.deepcopy(d['materials'][i]) for i in used]
 texture_ids=set()
 def visit(value,remap=None):
  if isinstance(value,dict):
   for key,item in value.items():
    if (key.endswith('Texture') or key=='texture') and isinstance(item,dict) and 'index' in item:
     if remap is None:texture_ids.add(item['index'])
     else:item['index']=remap[item['index']]
    else:visit(item,remap)
  elif isinstance(value,list):
   for item in value:visit(item,remap)
 for m in materials:visit(m)
 textures=[];images=[];samplers=[];image_map={};sampler_map={};texture_map={}
 def image_index(old):
  if old in image_map:return image_map[old]
  image=copy.deepcopy(source['images'][old])
  if 'bufferView' in image:
   view=source['bufferViews'][image['bufferView']];data=binary[view.get('byteOffset',0):view.get('byteOffset',0)+view['byteLength']]
  elif image.get('uri','').startswith('data:'):
   header,data=image.pop('uri').split(',',1);image['mimeType']=header.split(';')[0].split(':',1)[1];data=base64.b64decode(data)
  else:raise ValueError('Embed imported material images before exporting floor views.')
  blob.extend(b'\0'*((-len(blob))%4));image['bufferView']=len(d['bufferViews']);d['bufferViews'].append({'buffer':0,'byteOffset':len(blob),'byteLength':len(data)});blob.extend(data);image_map[old]=len(images);images.append(image);return image_map[old]
 for old in sorted(texture_ids):
  texture=copy.deepcopy(source['textures'][old]);texture_map[old]=len(textures)
  if 'source' in texture:texture['source']=image_index(texture['source'])
  for ext in texture.get('extensions',{}).values():
   if isinstance(ext,dict) and 'source' in ext:ext['source']=image_index(ext['source'])
  if 'sampler' in texture:
   index=texture['sampler']
   if index not in sampler_map:sampler_map[index]=len(samplers);samplers.append(copy.deepcopy(source['samplers'][index]))
   texture['sampler']=sampler_map[index]
  textures.append(texture)
 for m in materials:visit(m,texture_map)
 for mesh in d['meshes']:
  for p in mesh['primitives']:p['material']=material_map[p['material']]
 d.update(materials=materials,textures=textures,images=images,samplers=samplers)
 extensions=set(source.get('extensionsUsed',[]))|{key for m in materials for key in m.get('extensions',{})}
 if extensions:d['extensionsUsed']=sorted(extensions)
 write(path,d,bytes(blob))

def read(path):
 from app.gltf_buffers import read_glb
 import mmap
 with Path(path).open('rb') as stream:
  if not Path(path).stat().st_size:return read_glb(b'')
  with mmap.mmap(stream.fileno(),0,access=mmap.ACCESS_READ) as raw:return read_glb(raw)

def complete(path):
 try:
  with Path(path).open('rb') as stream:header=stream.read(12)
  return len(header)==12 and struct.unpack('<III',header)==(0x46546c67,2,Path(path).stat().st_size)
 except FileNotFoundError:return False

def write(path,d,binary):
 d=copy.deepcopy(d);d['buffers']=[{'byteLength':len(binary)}];j=json.dumps(d,separators=(',',':')).encode();j+=b' '*((-len(j))%4);padding=b'\0'*((-len(binary))%4)
 from app.storage import require_space
 import tempfile,os
 path=Path(path);size=28+len(j)+len(binary)+len(padding);require_space(path,size);temporary=None
 try:
  with tempfile.NamedTemporaryFile(dir=path.parent,prefix=path.name+'.',suffix='.partial',delete=False) as stream:
   temporary=Path(stream.name)
   stream.write(struct.pack('<III',0x46546c67,2,size));stream.write(struct.pack('<II',len(j),0x4e4f534a));stream.write(j);stream.write(struct.pack('<II',len(binary)+len(padding),0x004e4942));stream.write(binary);stream.write(padding)
  os.replace(temporary,path)
 except OSError as error:
  from app.storage import is_full,StorageFullError,message,RESERVE
  if is_full(error):
   if temporary is not None:temporary.unlink(missing_ok=True);temporary=None
   raise StorageFullError(error.errno,message(path.parent,size+RESERVE)) from error
  raise
 finally:
  if temporary is not None:temporary.unlink(missing_ok=True)

def matrix(node):
 if 'matrix' in node:return np.asarray(node['matrix']).reshape(4,4).T
 import trimesh.transformations as T
 q=node.get('rotation',[0,0,0,1]);m=T.quaternion_matrix([q[3],*q[:3]]);m[:3,:3]*=np.asarray(node.get('scale',[1,1,1]));m[:3,3]=node.get('translation',[0,0,0]);return m

def records(d):
 nodes=d.get('nodes',[]);result=[]
 def walk(index,parent,root):
  node=nodes[index];world=parent@matrix(node)
  if 'mesh' in node:
   ps=[]
   for p in d['meshes'][node['mesh']]['primitives']:
    a=d['accessors'][p['attributes']['POSITION']]
    if 'min' not in a or 'max' not in a:raise ValueError('GLB position bounds are required; re-export the model.')
    import itertools
    corners=np.array([(*c,1) for c in itertools.product(*zip(a['min'],a['max']))]);ps.extend((corners@world.T)[:,:3])
   ps=np.asarray(ps);result.append({'node':index,'root':root,'world':world.tolist(),'name':nodes[root].get('name',node.get('name','Building')),'lo':ps.min(0).tolist(),'hi':ps.max(0).tolist()})
  for child in node.get('children',[]):walk(child,world,root)
 for root in d['scenes'][d.get('scene',0)]['nodes']:walk(root,np.eye(4),root)
 return result

def extract(source,selected,transform=None):
 d,b=read(source);rs={r['node']:r for r in records(d)};nodes=[]
 from app.object_materials import stamp_origins
 if Path(source).name!='material-derived.glb':stamp_origins(d,source)
 for i in selected:
  n=copy.deepcopy(d['nodes'][i]);n.pop('children',None)
  for key in ['translation','rotation','scale']:n.pop(key,None)
  n['matrix']=((np.eye(4) if transform is None else transform)@np.asarray(rs[i]['world'])).T.reshape(-1).tolist();nodes.append(n)
 d['nodes']=nodes;d['scenes']=[{'nodes':list(range(len(nodes)))}];d['scene']=0;d.pop('animations',None);d.pop('skins',None)
 from app.gltf_subset import compact
 return compact(d,b)

def merge(entries,path):
 entries=list(entries);needed={}
 for source,selected,_,_ in entries:needed.setdefault(str(source),set()).update(selected)
 out={'asset':{'version':'2.0'},'scene':0,'scenes':[{'nodes':[]}],'nodes':[]};blob=bytearray();cache={}
 # Identical images (one material applied to many objects) are stored once: each object file
 # carries its own copy, and the scene would otherwise hold hundreds of copies of one texture.
 import hashlib;seen_images={}
 for source,selected,transform,info in entries:
  key=str(source)
  if key not in cache:
   d,b=read(source);records_by_node={r['node']:r for r in records(d)};selected_nodes=sorted(needed[key]);node_map={old:new for new,old in enumerate(selected_nodes)}
   d['nodes']=[copy.deepcopy(d['nodes'][i]) for i in selected_nodes]
   for node in d['nodes']:node.pop('children',None)
   d['scenes']=[{'nodes':list(range(len(selected_nodes)))}];d['scene']=0;d.pop('animations',None);d.pop('skins',None)
   from app.object_materials import stamp_origins
   if info.get('_material_source') and Path(source).name!='material-derived.glb':stamp_origins(d,info['_material_source'])
   from app.gltf_subset import compact,narrow_indices
   d,b=compact(d,b)
   d,b=narrow_indices(d,b)   # 16-bit triangle lists where they fit: lossless, a smaller scene model
   shared={}
   for i,im in enumerate(d.get('images',[])):
    if 'bufferView' not in im:continue
    v=d['bufferViews'][im['bufferView']];start=v.get('byteOffset',0)
    h=hashlib.sha1(b[start:start+v['byteLength']]).hexdigest()+':'+str(im.get('mimeType'))
    if h in seen_images:shared[i]=seen_images[h];d['images'][i]={'_shared':seen_images[h]}
    else:im['_hash']=h
   if shared:d,b=compact(d,b)
   offset=len(blob);blob.extend(b);blob.extend(b'\0'*((-len(blob))%4));maps={k:len(out.get(k,[])) for k in ['bufferViews','accessors','images','samplers','textures','materials','meshes']}
   for k in maps:out.setdefault(k,[])
   for v in d.get('bufferViews',[]):v=copy.deepcopy(v);v['buffer']=0;v['byteOffset']=v.get('byteOffset',0)+offset;out['bufferViews'].append(v)
   for a in d.get('accessors',[]):
    a=copy.deepcopy(a)
    if 'bufferView' in a:a['bufferView']+=maps['bufferViews']
    if 'sparse' in a:
     for k in ['indices','values']:a['sparse'][k]['bufferView']+=maps['bufferViews']
    out['accessors'].append(a)
   image_map=[]
   for im in d.get('images',[]):
    if '_shared' in im:image_map.append(im['_shared']);continue
    im=copy.deepcopy(im);h=im.pop('_hash',None)
    if 'bufferView' in im:im['bufferView']+=maps['bufferViews']
    image_map.append(len(out['images']))
    if h:seen_images[h]=len(out['images'])
    out['images'].append(im)
   out['samplers'].extend(copy.deepcopy(d.get('samplers',[])))
   for t in d.get('textures',[]):
    t=copy.deepcopy(t)
    if 'source' in t:t['source']=image_map[t['source']]
    if 'sampler' in t:t['sampler']+=maps['samplers']
    for extension in t.get('extensions',{}).values():
     if isinstance(extension,dict) and 'source' in extension:extension['source']=image_map[extension['source']]
    out['textures'].append(t)
   def textures(v):
    if isinstance(v,dict):
     for k,item in v.items():
      if (k.endswith('Texture') or k=='texture') and isinstance(item,dict) and 'index' in item:item['index']+=maps['textures']
      else:textures(item)
    elif isinstance(v,list):
     for item in v:textures(item)
   for m in d.get('materials',[]):
    m=copy.deepcopy(m);textures(m)
    if m.get('extras',{}).get('relief'):m['extras']['relief']['index']+=maps['textures']
    out['materials'].append(m)
   for mesh in d.get('meshes',[]):
    mesh=copy.deepcopy(mesh)
    for p in mesh['primitives']:
     p['attributes']={k:v+maps['accessors'] for k,v in p['attributes'].items()}
     if 'indices' in p:p['indices']+=maps['accessors']
     if 'material' in p:p['material']+=maps['materials']
     if p.get('extensions',{}).get('KHR_draco_mesh_compression'):p['extensions']['KHR_draco_mesh_compression']['bufferView']+=maps['bufferViews']
     if p.get('targets'):p['targets']=[{k:v+maps['accessors'] for k,v in t.items()} for t in p['targets']]
    out['meshes'].append(mesh)
   if d.get('extensionsRequired'):out['extensionsRequired']=sorted(set(out.get('extensionsRequired',[])+d['extensionsRequired']))
   out['extensionsUsed']=sorted(set(out.get('extensionsUsed',[])+d.get('extensionsUsed',[])));cache[key]=(d,maps,records_by_node,node_map)
  d,maps,rs,node_map=cache[key];children=[]
  for i in selected:
   n=copy.deepcopy(d['nodes'][node_map[i]]);n.pop('children',None);n['mesh']+=maps['meshes']
   attributes=n.get('extensions',{}).get('EXT_mesh_gpu_instancing',{}).get('attributes')
   if attributes is not None:n['extensions']['EXT_mesh_gpu_instancing']['attributes']={k:v+maps['accessors'] for k,v in attributes.items()}
   for k in ['translation','rotation','scale']:n.pop(k,None)
   n['matrix']=(transform@np.asarray(rs[i]['world'])).T.reshape(-1).tolist();children.append(len(out['nodes']));out['nodes'].append(n)
  out['scenes'][0]['nodes'].append(len(out['nodes']));out['nodes'].append({'name':info.get('name','Scene object'),'children':children,'extras':{'road_object':{k:v for k,v in info.items() if not k.startswith('_')}}})
 write(path,out,bytes(blob))
