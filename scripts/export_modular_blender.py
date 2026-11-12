import bpy,json,sys,math,re
from pathlib import Path
from mathutils import Vector
out=Path(sys.argv[sys.argv.index('--')+1]);out.mkdir(parents=True,exist_ok=True)
fol='Foliage' in bpy.data.filepath
for image in bpy.data.images:
 if image.source=='TILED' and image.packed_files:
  dst=out/'packed';dst.mkdir(exist_ok=True)
  for pf in image.packed_files:
   name=Path(pf.filepath.replace('\\','/')).name
   if '<UDIM>' in name:name=name.replace('<UDIM>',str(1001+len(list(dst.glob(image.name.split('_')[0]+'*')))))
   (dst/name).write_bytes(bytes(pf.packed_file.data))
records=[]
for obj in bpy.data.objects:
 if obj.type!='MESH':continue
 if fol:
  if not re.match(r'^(P0[12]_|T0[123]_|G0[1-6]_)',obj.name):continue
 else:
  if not obj.name.startswith('MB_') or not any(c.name.startswith('MB_KIT_') for c in obj.users_collection):continue
 obj_eval=obj.evaluated_get(bpy.context.evaluated_depsgraph_get());mesh=obj_eval.to_mesh();mesh.calc_loop_triangles()
 coords=[obj.matrix_world.to_3x3()@v.co for v in mesh.vertices]
 mins=[min(v[k] for v in coords) for k in range(3)];maxs=[max(v[k] for v in coords) for k in range(3)]
 anchored=fol and any(s in obj.name for s in ['FROND','BRANCH','BUNCH'])
 origin=Vector((0,0,0)) if anchored else Vector(((mins[0]+maxs[0])/2,(mins[1]+maxs[1])/2,mins[2]))
 groups={};uvs=mesh.uv_layers.active.data if mesh.uv_layers.active else None
 for tri in mesh.loop_triangles:
  uv=[list(uvs[i].uv) if uvs else [0,0] for i in tri.loops];tile=1001+math.floor(sum(p[0] for p in uv)/3)+10*math.floor(sum(p[1] for p in uv)/3)
  mat=obj.data.materials[tri.material_index] if tri.material_index<len(obj.data.materials) else None
  key=(tri.material_index,tile);g=groups.get(key)
  if g is None:
   colour=list(mat.diffuse_color) if mat else [.65,.65,.65,1];rough=.8;texture=None
   if mat and mat.use_nodes:
    node=next((n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED'),None)
    if node:colour=list(node.inputs['Base Color'].default_value);rough=node.inputs['Roughness'].default_value
    if any(n.type=='TEX_IMAGE' and n.image and 'BaseColor' in n.image.name for n in mat.node_tree.nodes):texture=('FOL' if fol else 'MB')+'_BaseColor.'+str(tile)+'.jpg';colour=[1,1,1,1]
   g={'pos':[],'faces':[],'uv':[],'colour':[round(v,5) for v in colour],'roughness':round(rough,5),'texture':texture};groups[key]=g
  start=len(g['pos'])
  for idx,uv in zip(tri.vertices,uv):
   v=coords[idx]-origin;g['pos'].append([round(v.x,6),round(v.z,6),round(-v.y,6)]);g['uv'].append([round(uv[0]-((tile-1001)%10),6),round(uv[1]-((tile-1001)//10),6)])
  g['faces'].append([start,start+1,start+2])
 name=obj.name;kind=('trunk' if 'TRUNK' in name else 'grass' if name.startswith('G0') else 'branch' if any(x in name for x in ['FROND','BRANCH','BUNCH']) else 'part') if fol else ('slab' if 'Slab' in name else 'column' if '_COL' in name or 'Pilaster' in name else 'cladding' if '_CL' in name else 'door' if '_D0' in name else 'wall' if any(x in name for x in ['_G_','_F_','Parapet']) else 'part')
 preset=name.split('_')[0] if fol else next(c.name.removeprefix('MB_KIT_') for c in obj.users_collection if c.name.startswith('MB_KIT_'))
 asset={'id':name,'name':name.replace('MB_','').replace('_',' '),'preset':preset,'category':'foliage' if fol else 'building','kind':kind,'size':[round(maxs[0]-mins[0],5),round(maxs[2]-mins[2],5),round(maxs[1]-mins[1],5)],'parts':list(groups.values())}
 (out/(name+'.json')).write_text(json.dumps(asset,separators=(',',':')));records.append({k:v for k,v in asset.items() if k!='parts'});obj_eval.to_mesh_clear()
(out/'index.json').write_text(json.dumps(records,indent=2));print('EXPORTED',len(records))
