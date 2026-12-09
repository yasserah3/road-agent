import json,struct,unittest
from copy import deepcopy
import numpy as np
from phase0_smoke import RestoredBaseline
class ImportedSceneAPI(RestoredBaseline):
 def city(self):
  import trimesh
  scene=trimesh.Scene()
  for label,x in [('Building_A',-15),('Villa_B',15)]:
   for floor in range(2):
    slab=trimesh.creation.box([8,.2,7]);slab.apply_translation([x,floor*3,0]);scene.add_geometry(slab,node_name=label+'/Floor_'+str(floor+1)+'/slab')
    wall=trimesh.creation.box([8,2.8,.2]);wall.apply_translation([x,floor*3+1.5,3.4]);scene.add_geometry(wall,node_name=label+'/Floor_'+str(floor+1)+'/wall')
   roof=trimesh.creation.box([8,.2,7]);roof.apply_translation([x,6,0]);scene.add_geometry(roof,node_name=label+'/Roof')
  road=trimesh.creation.box([45,.1,5]);road.apply_translation([0,-.2,-9]);scene.add_geometry(road,node_name='Street_Main')
  terrain=trimesh.creation.box([50,.1,30]);terrain.apply_translation([0,-.4,0]);scene.add_geometry(terrain,node_name='Site_Ground')
  return scene.export(file_type='glb')
 def import_city(self):
  scene=self.client.post('/api/imported-scenes',json={'name':'Independent city'});self.assertEqual(scene.status_code,200,scene.text);sid=scene.json()['id']
  stage=self.client.post('/api/imported-scenes/'+sid+'/imports',data={'role':'layout'},files={'file':('city.glb',self.city(),'model/gltf-binary')});self.assertEqual(stage.status_code,200,stage.text);return sid,stage.json()
 def test_road_objects_scene_is_marked_and_listed(self):
  # objects imported on top of the generated road scene live in a scene marked attach=road
  road=self.client.post('/api/imported-scenes',json={'name':'Road objects','attach':'road'});self.assertEqual(road.status_code,200,road.text);rid=road.json()['id'];self.assertEqual(road.json().get('attach'),'road')
  plain=self.client.post('/api/imported-scenes',json={'name':'Plain','attach':'anything else'});self.assertNotIn('attach',plain.json())
  listed={s['id']:s for s in self.client.get('/api/imported-scenes').json()['scenes']};self.assertEqual(listed[rid].get('attach'),'road');self.assertNotIn('attach',listed[plain.json()['id']])
  self.assertEqual(self.client.get('/api/imported-scenes/'+rid).json().get('attach'),'road')
  stage=self.client.post('/api/imported-scenes/'+rid+'/imports',data={'role':'building'},files={'file':('city.glb',self.city(),'model/gltf-binary')});self.assertEqual(stage.status_code,200,stage.text);st=stage.json()
  applied=self.client.post(f"/api/imported-scenes/{rid}/imports/{st['id']}/apply",json={'revision':st['revision'],'groups':st['groups']});self.assertEqual(applied.status_code,200,applied.text);self.assertEqual(applied.json().get('attach'),'road');self.assertGreater(applied.json()['objects'],0)
 def test_group_review_preserves_multiple_buildings_roles_and_source_positions(self):
  sid,stage=self.import_city();buildings=[g for g in stage['groups'] if g['role']=='building'];self.assertEqual(len(buildings),2,stage['groups']);self.assertTrue(any(g['role']=='street' for g in stage['groups']))
  preview=self.client.get(stage['model_url']);self.assertEqual(preview.content[:4],b'glTF')
  applied=self.client.post(f"/api/imported-scenes/{sid}/imports/{stage['id']}/apply",json={'revision':stage['revision'],'groups':stage['groups']});self.assertEqual(applied.status_code,200,applied.text);doc=applied.json();bs=[l for l in doc['layers'] if l['role']=='building'];self.assertAlmostEqual(abs(bs[0]['position'][0]-bs[1]['position'][0]),30)
  raw=self.client.get(doc['url']).content;size=struct.unpack_from('<I',raw,12)[0];gltf=json.loads(raw[20:20+size]);infos=[n['extras']['road_object'] for n in gltf['nodes'] if n.get('extras')];self.assertEqual(len({i['id'] for i in infos if i['kind']=='building'}),2);self.assertTrue(all(i['scene_role']!='building' or i['kind']=='building' for i in infos));self.assertFalse(any(o.get('scene_only')==sid for o in self.client.get('/api/objects').json()['objects']))
  again=self.client.post(f"/api/imported-scenes/{sid}/imports/{stage['id']}/apply",json={'revision':doc['revision'],'groups':stage['groups']});self.assertEqual(again.status_code,400)
  items=deepcopy(doc['items']);items[0]['position'][1]=2;items[0]['visible']=False
  changed=self.client.post('/api/imported-scenes/'+sid,json={'revision':doc['revision'],'items':items});self.assertEqual(changed.status_code,200,changed.text);self.assertEqual(changed.json()['objects'],len(items)-1)
  self.assertEqual(self.client.post('/api/imported-scenes/'+sid,json={'revision':doc['revision'],'items':items}).status_code,409)
 def test_monolithic_file_with_disconnected_buildings_gets_independent_suggestions(self):
  import trimesh
  from app.imported_scene import split_components,suggestions
  from app.objects import _part
  a=trimesh.creation.box([8,8,8]);a.apply_translation([-15,4,0]);b=trimesh.creation.box([8,8,8]);b.apply_translation([15,4,0]);mesh=trimesh.util.concatenate([a,b]);parts=split_components([_part(mesh.vertices,mesh.faces,name='Buildings')]);records,groups=suggestions(parts,'building');self.assertEqual(len(groups),2);self.assertEqual(sum(len(g['part_ids']) for g in groups),len(parts))
 def test_dense_villa_details_do_not_exhaust_the_review_piece_budget(self):
  import trimesh
  from app.imported_scene import split_components
  from app.objects import _part
  meshes=[]
  for n in range(80):
   m=trimesh.creation.box([.1,.1,.1]);m.apply_translation([n*.2,0,0]);meshes.append(m)
  mesh=trimesh.util.concatenate(meshes)
  original=_part(mesh.vertices,mesh.faces,name='Villa_01/details')
  parts=split_components([original]*60)
  self.assertEqual(len(parts),60)
  self.assertEqual(sum(len(p['faces']) for p in parts),60*len(mesh.faces))

 def test_connected_meshes_can_be_manually_split_without_losing_context(self):
  import trimesh
  from app.imported_scene import split_review
  from app.objects import _part
  mesh=trimesh.creation.box([20,6,10]);original=_part(mesh.vertices,mesh.faces,name='One connected mesh');groups=[{'id':'group_one','name':'Context','role':'layout','part_ids':['part_0']}]
  parts,reviewed=split_review([original],groups,['part_0'],[-10,-5,-2,5]);self.assertEqual(len(reviewed),2);self.assertEqual(reviewed[-1]['role'],'building');inside=np.concatenate([parts[int(p[5:])]['pos'] for p in reviewed[-1]['part_ids']]);self.assertLessEqual(inside[:,0].max(),-2+1e-6);outside=np.concatenate([parts[int(p[5:])]['pos'] for p in reviewed[0]['part_ids']]);self.assertGreater(outside[:,0].max(),9.99)
  sid,stage=self.import_city();r=self.client.post(f"/api/imported-scenes/{sid}/imports/{stage['id']}/split",json={'revision':stage['revision'],'groups':stage['groups'],'part_ids':[p['id'] for p in stage['parts']],'bounds':[-20,-4.9,-10,4.9]});self.assertEqual(r.status_code,200,r.text);self.assertTrue(r.json()['generation']);applied=self.client.post(f"/api/imported-scenes/{sid}/imports/{stage['id']}/apply",json={'revision':stage['revision'],'groups':r.json()['groups']});self.assertEqual(applied.status_code,200,applied.text)
 def test_authoring_rotation_and_cross_file_coordinates_are_preserved(self):
  import trimesh
  scene=trimesh.Scene();matrix=trimesh.transformations.rotation_matrix(np.pi/2,[0,1,0]);matrix[:3,3]=[30,3,5];scene.add_geometry(trimesh.creation.box([2,6,8]),node_name='Building_01',transform=matrix)
  sid=self.client.post('/api/imported-scenes',json={'name':'Authored coordinates'}).json()['id'];base='/api/imported-scenes/'+sid
  stage=self.client.post(base+'/imports',data={'role':'building'},files={'file':('rotated.glb',scene.export(file_type='glb'),'model/gltf-binary')}).json();doc=self.client.post(base+'/imports/'+stage['id']+'/apply',json={'revision':stage['revision'],'groups':stage['groups']}).json();meta=doc['layers'][0]['object'];self.assertAlmostEqual(meta['width_m'],8,places=4);self.assertAlmostEqual(meta['depth_m'],2,places=4)
  other=trimesh.Scene();mesh=trimesh.creation.box([1,1,1]);mesh.apply_translation([50,2.5,5]);other.add_geometry(mesh,node_name='Asset')
  stage=self.client.post(base+'/imports',data={'role':'asset'},files={'file':('other.glb',other.export(file_type='glb'),'model/gltf-binary')}).json();result=self.client.post(base+'/imports/'+stage['id']+'/apply',json={'revision':stage['revision'],'groups':stage['groups']});self.assertEqual(result.status_code,200,result.text);position=result.json()['layers'][-1]['position'];self.assertEqual(doc['origin'],[0,0,0]);self.assertAlmostEqual(position[0],50,places=4);self.assertAlmostEqual(position[1],2,places=4);self.assertAlmostEqual(position[2],5,places=4)
 def test_manual_floor_outline_and_roof_cut_the_actual_building(self):
  sid,stage=self.import_city();doc=self.client.post(f"/api/imported-scenes/{sid}/imports/{stage['id']}/apply",json={'revision':stage['revision'],'groups':stage['groups']}).json();item=next(l for l in doc['layers'] if l['role']=='building');oid=item['object_id']
  setup=self.client.get(f'/api/objects/{oid}/imported-setup');self.assertEqual(setup.status_code,200,setup.text);self.assertTrue(setup.json()['footprint'])
  outline=[[-4,-3.5],[4,-3.5],[4,0],[0,0],[0,3.5],[-4,3.5]]
  floors=[{'number':1,'name':'Ground floor','kind':'floor','elevation_m':0,'height_m':3,'outline':outline},{'number':2,'name':'First floor','kind':'floor','elevation_m':3,'height_m':3,'outline':outline},{'number':3,'name':'Roof','kind':'roof','elevation_m':6,'height_m':.2,'outline':outline}]
  saved=self.client.post('/api/objects/'+oid,json={'properties':{'name':'Villa','floors':floors,'units':[]}});self.assertEqual(saved.status_code,200,saved.text);self.assertEqual(saved.json()['properties']['floors'][2]['kind'],'roof')
  catalog=self.client.get('/api/objects/'+oid+'/floors');self.assertEqual(catalog.status_code,200,catalog.text);self.assertEqual(len(catalog.json()['floors']),3);self.assertEqual(catalog.json()['floors'][-1]['kind'],'roof')  # the roof is a floor of its own
  floor=catalog.json()['floors'][0];self.assertEqual(floor['plan']['outlines'][0]['points'],outline);self.assertEqual(floor['name'],'Ground floor')
  data=self.client.get(floor['url']).content
  import trimesh,io
  scene=trimesh.load(io.BytesIO(data),file_type='glb',force='scene');vertices=np.concatenate([m.vertices for m in scene.dump()]);self.assertLessEqual(vertices[:,1].max(),2.941);self.assertGreaterEqual(vertices[:,1].min(),-.031);self.assertFalse(np.any((vertices[:,0]>.01)&(vertices[:,2]>.01)))
  floors[1]['outline']=[[0,0],[2,2],[0,2],[2,0]];self.assertEqual(self.client.post('/api/objects/'+oid,json={'properties':{'floors':floors}}).status_code,400)
 def test_duplicate_parts_and_invalid_roles_are_rejected_without_applying(self):
  sid,stage=self.import_city();groups=deepcopy(stage['groups']);groups[1]['part_ids'].append(groups[0]['part_ids'][0]);r=self.client.post(f"/api/imported-scenes/{sid}/imports/{stage['id']}/apply",json={'revision':stage['revision'],'groups':groups});self.assertEqual(r.status_code,400);self.assertEqual(self.client.get('/api/imported-scenes/'+sid).json()['items'],[])

 def test_permanent_scene_delete_removes_scene_owned_objects_and_files(self):
  sid,stage=self.import_city()
  applied=self.client.post(f"/api/imported-scenes/{sid}/imports/{stage['id']}/apply",json={'revision':stage['revision'],'groups':stage['groups']})
  self.assertEqual(applied.status_code,200,applied.text)
  from pathlib import Path
  work=Path(self.temporary.name)
  scene_folder=work/'imported-scenes'/sid
  self.assertTrue(scene_folder.exists())
  object_ids=[item['object_id'] for item in applied.json()['items']]
  for oid in object_ids:self.assertTrue((work/'objects'/oid).exists())
  deleted=self.client.post('/api/imported-scenes/'+sid+'/delete',json={'revision':applied.json()['revision'],'delete_files':True})
  self.assertEqual(deleted.status_code,200,deleted.text)
  self.assertFalse(scene_folder.exists())
  for oid in object_ids:self.assertFalse((work/'objects'/oid).exists())
  self.assertNotIn(sid,[s['id'] for s in self.client.get('/api/imported-scenes').json()['scenes']])

 def test_scene_delete_without_permanent_option_remains_recoverable(self):
  from pathlib import Path
  sid=self.client.post('/api/imported-scenes',json={'name':'Recoverable'}).json()['id']
  doc=self.client.get('/api/imported-scenes/'+sid).json()
  deleted=self.client.post('/api/imported-scenes/'+sid+'/delete',json={'revision':doc['revision']})
  self.assertEqual(deleted.status_code,200,deleted.text)
  self.assertTrue(deleted.json()['recoverable'])
  self.assertTrue((Path(self.temporary.name)/'imported-scenes'/sid/'scene.json').exists())

 def test_binary_fbx_7500_widens_node_headers_but_not_array_headers(self):
  # FBX 7.5+: node record headers are 64-bit; array property headers stay three 32-bit
  # integers (as Blender's and three.js's FBX readers read them).
  from app.objects import _FBX
  values=struct.pack('<3i',10,20,30)
  start=27
  node_end=start+24+1+1+1+12+len(values)
  data=b'Kaydara FBX Binary  '+bytes([0])+b'\x1a\x00'+struct.pack('<I',7500)
  data+=struct.pack('<QQQ',node_end,1,1+12+len(values))+bytes([1])+b'A'+b'i'
  data+=struct.pack('<III',3,0,len(values))+values
  data+=bytes(25)
  parsed=_FBX(data)
  self.assertEqual(parsed.nodes[0][0],'A')
  np.testing.assert_array_equal(parsed.nodes[0][1][0],np.array([10,20,30],dtype=np.int32))

 def test_binary_fbx_7400_and_7500_read_the_same_mesh(self):
  # the same mesh written as 7.4 (32-bit node headers) and as 7.5 (64-bit node headers)
  from app import objects as OB
  def node(name,props,children=(),wide=False):
   body=b''.join(children)+((bytes(25) if wide else bytes(13)) if children else b'')
   head=struct.calcsize('<QQQ' if wide else '<III')+1+len(name)
   return lambda offset:(lambda end:struct.pack('<QQQ' if wide else '<III',end,len(props),sum(len(p) for p in props))+bytes([len(name)])+name+b''.join(props)+body)(offset+head+sum(len(p) for p in props)+len(body))
  def array(kind,fmt,values):
   raw=struct.pack('<%d%s'%(len(values),fmt),*values);return kind+struct.pack('<III',len(values),0,len(raw))+raw
  def build(version,wide):
   out=bytearray(b'Kaydara FBX Binary  '+bytes([0])+b'\x1a\x00'+struct.pack('<I',version))
   def emit(name,props,kids=()):
    start=len(out);head=24 if wide else 12;out.extend(bytes(head));out.append(len(name));out.extend(name);out.extend(b''.join(props))
    for k in kids:emit(*k)
    if kids:out.extend(bytes(25 if wide else 13))
    struct.pack_into('<QQQ' if wide else '<III',out,start,len(out),len(props),sum(len(p) for p in props))
   verts=array(b'd','d',[0,0,0, 1,0,0, 0,1,0, 0,0,1]);faces=array(b'i','i',[0,1,-3, 0,2,-4])
   geom=(b'Geometry',[b'L'+struct.pack('<q',1),b'S'+struct.pack('<I',8)+b'Geometry',b'S'+struct.pack('<I',4)+b'Mesh'],[(b'Vertices',[verts]),(b'PolygonVertexIndex',[faces])])
   emit(b'Objects',[],[geom]);out.extend(bytes(25 if wide else 13));return bytes(out)
  read=lambda data:OB._FBX(data)
  for version,wide in ((7400,False),(7500,True)):
   parsed=read(build(version,wide))
   geometry=[n for n in parsed.nodes[0][2] if n[0]=='Geometry'][0]
   kids={k[0]:k[1][0] for k in geometry[2]}
   np.testing.assert_array_equal(kids['Vertices'],np.array([0,0,0,1,0,0,0,1,0,0,0,1],dtype=np.float64))
   np.testing.assert_array_equal(kids['PolygonVertexIndex'],np.array([0,1,-3,0,2,-4],dtype=np.int32))


 def test_scene_layer_material_overrides_are_saved_per_layer_and_range_checked(self):
  sid,stage=self.import_city()
  applied=self.client.post(f"/api/imported-scenes/{sid}/imports/{stage['id']}/apply",json={'revision':stage['revision'],'groups':stage['groups']})
  self.assertEqual(applied.status_code,200,applied.text)
  doc=applied.json();items=deepcopy(doc['items']);target=items[0]
  target['material_override']={'enabled':True,'specular':{'enabled':True,'value':.35},'roughness':{'enabled':False,'value':.82},'metalness':{'enabled':True,'value':.12}}
  saved=self.client.post('/api/imported-scenes/'+sid,json={'revision':doc['revision'],'items':items})
  self.assertEqual(saved.status_code,200,saved.text)
  persisted=self.client.get('/api/imported-scenes/'+sid).json()['layers'][0]['material_override']
  self.assertEqual(persisted,target['material_override'])
  invalid=deepcopy(saved.json()['items']);invalid[0]['material_override']['roughness']={'enabled':True,'value':1.01}
  rejected=self.client.post('/api/imported-scenes/'+sid,json={'revision':saved.json()['revision'],'items':invalid})
  self.assertEqual(rejected.status_code,400,rejected.text)
  self.assertEqual(self.client.get('/api/imported-scenes/'+sid).json()['layers'][0]['material_override'],target['material_override'])

if __name__=='__main__':unittest.main()
