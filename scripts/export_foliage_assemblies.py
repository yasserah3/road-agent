"""Export authored whole plants/crowns by matching assembly mesh data to named kit parts."""
import bpy,json,sys,math
from pathlib import Path
from mathutils import Matrix,Vector
bpy.context.view_layer.update();bpy.context.evaluated_depsgraph_get().update()
out=Path(sys.argv[sys.argv.index('--')+1]);C=Matrix(((1,0,0,0),(0,0,1,0),(0,-1,0,0),(0,0,0,1)))
kit=[o for o in bpy.data.objects if o.type=='MESH' and o.name.startswith(('P01_','P02_','T01_','T02_','T03_','G01_','G02_','G03_','G04_','G05_','G06_'))]
by_data={o.data.as_pointer():o for o in kit}
def world(obj):
 # Excluded presentation collections do not have evaluated matrix_world values.
 # Their authored local transforms still contain the complete arrangement.
 rotation=obj.rotation_quaternion if obj.rotation_mode=='QUATERNION' else obj.rotation_euler.to_quaternion()
 matrix=Matrix.LocRotScale(obj.location,rotation,obj.scale)
 return world(obj.parent)@obj.matrix_parent_inverse@matrix if obj.parent else matrix
def origin(obj):
 if any(s in obj.name for s in ['FROND','BRANCH','BUNCH']):return Vector((0,0,0))
 v=[world(obj).to_3x3()@v.co for v in obj.data.vertices];return Vector(((min(p.x for p in v)+max(p.x for p in v))/2,(min(p.y for p in v)+max(p.y for p in v))/2,min(p.z for p in v)))
def mapping(obj,pivot):
 source=by_data[obj.data.as_pointer()];R=world(source).to_3x3().to_4x4();norm=Matrix.Translation(origin(source))
 matrix=Matrix.Translation(-pivot)@world(obj)@R.inverted()@norm@C.inverted()
 matrix=C@matrix
 return {'asset_id':source.name,'matrix':[round(matrix[r][c],8) for c in range(4) for r in range(4)],'source_name':obj.name}
entries=[]
for key,label in [('P01','Date palm'),('P02','Washingtonia'),('T01','Sidr'),('T02','Samur'),('T03','Neem')]:
 objs=[o for o in bpy.data.objects if o.type=='MESH' and o.name.startswith('ASM_'+key+'_')];trunk=next(o for o in objs if 'TRUNK' in o.name);src=by_data[trunk.data.as_pointer()];pivot=world(trunk)@(world(src).to_3x3().inverted()@origin(src));height=max((world(trunk)@v.co).z for v in trunk.data.vertices)-min((world(trunk)@v.co).z for v in trunk.data.vertices)
 for kind,selected in [('plant',objs),('crown',[o for o in objs if o!=trunk])]:
  verts=[C@(world(o)@v.co-pivot) for o in selected for v in o.data.vertices];bounds=[[round(min(v[k] for v in verts),6) for k in range(3)],[round(max(v[k] for v in verts),6) for k in range(3)]]
  entries.append({'bounds':bounds,'id':key+'_'+kind,'name':label+(' · complete plant' if kind=='plant' else ' · complete crown'),'category':'foliage','kind':kind,'preset':key,'reference_height':round(height,6),'components':[mapping(o,pivot) for o in sorted(selected,key=lambda o:o.name)]})
for o in kit:
 if not o.name.startswith('G0'):continue
 dx=o.dimensions.x*.9;dz=o.dimensions.y*.9
 components=[]
 for ix in [-1,0,1]:
  for iz in [-1,0,1]:components.append({'asset_id':o.name,'matrix':[1,0,0,0,0,1,0,0,0,0,1,0,round(ix*dx,6),0,round(iz*dz,6),1],'source_name':o.name+' · patch cell'})
 entries.append({'id':o.name[:3]+'_patch','name':o.name[4:].replace('_',' ')+' · 3 × 3 patch','category':'foliage','kind':'grass-patch','preset':o.name[:3],'reference_height':0,'components':components})
grass=[o for o in bpy.data.objects if o.type=='MESH' and o.name.startswith('ASM_G0')];pivot=Vector((sum(o.location.x for o in grass)/len(grass),sum(o.location.y for o in grass)/len(grass),0))
entries.append({'id':'GRASS_mixed','name':'Mixed grass · authored arrangement','category':'foliage','kind':'grass-patch','preset':'GRASS','reference_height':0,'components':[mapping(o,pivot) for o in grass]})
out.write_text(json.dumps({'version':1,'assemblies':entries},indent=2));print('Assemblies',[(a['id'],len(a['components'])) for a in entries])

