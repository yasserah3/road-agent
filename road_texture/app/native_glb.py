"""GLB scene assembly preserving shared meshes, source UVs and complete materials."""
import json,struct,copy,math
from pathlib import Path
import numpy as np

def read(path):
 b=Path(path).read_bytes();n=struct.unpack_from('<I',b,12)[0];d=json.loads(b[20:20+n]);offset=20+n;binary=b[offset+8:offset+8+struct.unpack_from('<I',b,offset)[0]] if offset<len(b) else b''
 if any('uri' in x for x in d.get('buffers',[])):raise ValueError('Embed the GLB buffers before import.')
 return d,binary

def write(path,d,binary):
 d=copy.deepcopy(d);d['buffers']=[{'byteLength':len(binary)}];j=json.dumps(d,separators=(',',':')).encode();j+=b' '*((-len(j))%4);binary+=b'\0'*((-len(binary))%4)
 Path(path).write_bytes(struct.pack('<III',0x46546c67,2,28+len(j)+len(binary))+struct.pack('<II',len(j),0x4e4f534a)+j+struct.pack('<II',len(binary),0x004e4942)+binary)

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
 for i in selected:
  n=copy.deepcopy(d['nodes'][i]);n.pop('children',None)
  for key in ['translation','rotation','scale']:n.pop(key,None)
  n['matrix']=((np.eye(4) if transform is None else transform)@np.asarray(rs[i]['world'])).T.reshape(-1).tolist();nodes.append(n)
 d['nodes']=nodes;d['scenes']=[{'nodes':list(range(len(nodes)))}];d['scene']=0;d.pop('animations',None);d.pop('skins',None)
 return d,b

def merge(entries,path):
 out={'asset':{'version':'2.0'},'scene':0,'scenes':[{'nodes':[]}],'nodes':[]};blob=bytearray();cache={}
 for source,selected,transform,info in entries:
  key=str(source)
  if key not in cache:
   d,b=read(source);offset=len(blob);blob.extend(b);blob.extend(b'\0'*((-len(blob))%4));maps={k:len(out.get(k,[])) for k in ['bufferViews','accessors','images','samplers','textures','materials','meshes']}
   for k in maps:out.setdefault(k,[])
   for v in d.get('bufferViews',[]):v=copy.deepcopy(v);v['buffer']=0;v['byteOffset']=v.get('byteOffset',0)+offset;out['bufferViews'].append(v)
   for a in d.get('accessors',[]):
    a=copy.deepcopy(a)
    if 'bufferView' in a:a['bufferView']+=maps['bufferViews']
    if 'sparse' in a:
     for k in ['indices','values']:a['sparse'][k]['bufferView']+=maps['bufferViews']
    out['accessors'].append(a)
   for im in d.get('images',[]):
    im=copy.deepcopy(im)
    if 'bufferView' in im:im['bufferView']+=maps['bufferViews']
    out['images'].append(im)
   out['samplers'].extend(copy.deepcopy(d.get('samplers',[])))
   for t in d.get('textures',[]):
    t=copy.deepcopy(t)
    if 'source' in t:t['source']+=maps['images']
    if 'sampler' in t:t['sampler']+=maps['samplers']
    for extension in t.get('extensions',{}).values():
     if isinstance(extension,dict) and 'source' in extension:extension['source']+=maps['images']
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
   out['extensionsUsed']=sorted(set(out.get('extensionsUsed',[])+d.get('extensionsUsed',[])));cache[key]=(d,maps,{r['node']:r for r in records(d)})
  d,maps,rs=cache[key];children=[]
  for i in selected:
   n=copy.deepcopy(d['nodes'][i]);n.pop('children',None);n['mesh']+=maps['meshes']
   for k in ['translation','rotation','scale']:n.pop(k,None)
   n['matrix']=(transform@np.asarray(rs[i]['world'])).T.reshape(-1).tolist();children.append(len(out['nodes']));out['nodes'].append(n)
  out['scenes'][0]['nodes'].append(len(out['nodes']));out['nodes'].append({'name':info.get('name','Scene object'),'children':children,'extras':{'road_object':info}})
 write(path,out,bytes(blob))
