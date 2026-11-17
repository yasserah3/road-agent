import io,json,struct,unittest,tempfile
from pathlib import Path
import numpy as np
from PIL import Image
from phase0_smoke import RestoredBaseline

class ReworkedImports(RestoredBaseline):
 def glb(self,count=3):
  import trimesh
  mesh=trimesh.creation.box([8,6,8]);mesh.apply_translation([0,3,0]);im=Image.new('RGB',(4,4),(170,130,80));normal=Image.new('RGB',(4,4),(128,128,255));material=trimesh.visual.material.PBRMaterial(baseColorTexture=im,normalTexture=normal,metallicRoughnessTexture=im,roughnessFactor=.35,metallicFactor=.1)
  mesh.visual=trimesh.visual.texture.TextureVisuals(uv=np.array([[i%2,(i//2)%2] for i in range(len(mesh.vertices))],float),material=material)
  scene=trimesh.Scene();scene.add_geometry(mesh,geom_name='SharedVilla',node_name='Villa_000')
  for i in range(1,count):scene.graph.update(frame_to=f'Villa_{i:03}',matrix=trimesh.transformations.translation_matrix([i*12,0,0]),geometry='SharedVilla')
  return scene.export(file_type='glb')
 def staged(self,count=3):
  d=self.client.post('/api/imported-scenes',json={'name':'Rework verification'}).json();r=self.client.post('/api/imported-scenes/'+d['id']+'/imports',data={'role':'building'},files={'file':('villas.glb',self.glb(count),'model/gltf-binary')});self.assertEqual(r.status_code,200,r.text);return d,r.json()
 def apply(self,d,s):
  base=f"/api/imported-scenes/{d['id']}/imports/{s['id']}"
  for i in range(len(s['groups'])):
   r=self.client.post(base+'/apply-one',json={'revision':d['revision'],'groups':s['groups'],'index':i});self.assertEqual(r.status_code,200,r.text);step=r.json();self.assertEqual(step['completed'],i+1);self.assertEqual(step['total'],len(s['groups']));d['revision']=step['revision']
  return self.client.get('/api/imported-scenes/'+d['id']).json()
 def unpack(self,data):return json.loads(data[20:20+struct.unpack_from('<I',data,12)[0]])
 def test_255_villas_preserve_one_shared_mesh_full_materials_and_progress(self):
  d,s=self.staged(255);self.assertTrue(s['native']);self.assertEqual(len(s['groups']),255);done=self.apply(d,s);out=self.unpack(self.client.get(done['url']).content);original=self.unpack(self.glb(255));self.assertEqual(len(out['meshes']),1);self.assertEqual([{k:v for k,v in m.items() if k!='extras'} for m in out['materials']],original['materials']);self.assertTrue(all(m['extras']['original_material']['key'] for m in out['materials']));self.assertEqual(len([n for n in out['nodes'] if n.get('extras',{}).get('road_object')]),255);self.assertLessEqual(out['buffers'][0]['byteLength'],original['buffers'][0]['byteLength']+3)
 def test_outline_height_roof_and_editable_wall_thickness_export(self):
  d,s=self.staged();done=self.apply(d,s);oid=done['layers'][0]['object_id'];outline=[[-4,-4],[4,-4],[4,4],[-4,4]];floors=[{'number':1,'name':'Ground floor','elevation_m':0,'height_m':3,'kind':'floor','outline':outline,'wall_thickness_m':.2},{'number':2,'elevation_m':3,'height_m':2.8,'kind':'floor','outline':outline,'wall_thickness_m':.3},{'number':3,'elevation_m':5.8,'height_m':.2,'kind':'roof','outline':outline}]
  response=self.client.post('/api/objects/'+oid,json={'properties':{'floors':floors}});self.assertEqual(response.status_code,200,response.text);self.assertEqual(response.json()['properties']['floors'][1]['wall_thickness_m'],.3)
  catalog=self.client.get('/api/objects/'+oid+'/floors');self.assertEqual(catalog.status_code,200,catalog.text);self.assertEqual(len(catalog.json()['floors']),2)
  mesh=self.unpack(self.client.get(catalog.json()['floors'][0]['url']).content);self.assertTrue(any(m.get('name')=='Solid floor shell' for m in mesh['meshes']));self.assertTrue(any(m.get('normalTexture') for m in mesh['materials']))
 def test_horizontal_cut_is_closed_and_inward_shell_is_present(self):
  import trimesh
  from app.mesh_sections import section,solid_shell
  m=trimesh.creation.box([4,6,.2]);m.apply_translation([0,3,0]);q=section({'positions':m.vertices,'indices':m.faces,'normals':m.vertex_normals},0,3);cut=trimesh.Trimesh(q['positions'],q['indices'],process=True);self.assertTrue(cut.is_watertight)
  shell=solid_shell([[-4,-4],[4,-4],[4,4],[-4,4]],0,3,.2,0);v=shell['positions'];self.assertTrue(np.any(np.isclose(np.abs(v[:,0]),3.8)));self.assertAlmostEqual(v[:,1].max(),3)
 def test_delete_preserves_other_objects_and_survives_reopen(self):
  d,s=self.staged();done=self.apply(d,s);target=done['layers'][1];r=self.client.post(f"/api/imported-scenes/{d['id']}/layers/{target['id']}/delete",json={'revision':done['revision']});self.assertEqual(r.status_code,200,r.text);reopened=self.client.get('/api/imported-scenes/'+d['id']).json();self.assertEqual(len(reopened['layers']),2);self.assertNotIn(target['id'],[l['id'] for l in reopened['layers']]);raw=self.unpack(self.client.get(reopened['url']).content);self.assertEqual(len([n for n in raw['nodes'] if n.get('extras',{}).get('road_object')]),2)
 def test_delete_scene_hides_only_target_preserves_files_and_rejects_stale_revision(self):
  d,s=self.staged();done=self.apply(d,s);other=self.client.post('/api/imported-scenes',json={'name':'Keep me'}).json();base='/api/imported-scenes/'+d['id'];source=Path(self.server.WORK)/'imported-scenes'/d['id']/'scene.json'
  stale=self.client.post(base+'/delete',json={'revision':d['revision']-1});self.assertEqual(stale.status_code,409)
  r=self.client.post(base+'/delete',json={'revision':done['revision']});self.assertEqual(r.status_code,200,r.text);self.assertTrue(r.json()['recoverable']);ids=[i['id'] for i in self.client.get('/api/imported-scenes').json()['scenes']];self.assertNotIn(d['id'],ids);self.assertIn(other['id'],ids);self.assertTrue(source.exists());self.assertTrue(json.loads(source.read_text())['deleted']);self.assertEqual(self.client.get(base).status_code,400);restored=self.client.post(base+'/restore');self.assertEqual(restored.status_code,200,restored.text);self.assertEqual(len(restored.json()['layers']),3);self.assertIn(d['id'],[i['id'] for i in self.client.get('/api/imported-scenes').json()['scenes']])

 def test_layout_image_plane_generates_maps_and_joins_building_scene(self):
  import trimesh
  buf=io.BytesIO();Image.fromarray(np.tile(np.arange(64,dtype=np.uint8),(64,1))).convert('RGB').save(buf,'PNG');plane=trimesh.creation.box([30,.02,30]).export(file_type='glb')
  response=self.client.post('/api/layout-surfaces',data={'name':'Site detail','depth_m':.025},files={'image':('site.png',buf.getvalue(),'image/png'),'plane':('plane.glb',plane,'model/gltf-binary')});self.assertEqual(response.status_code,200,response.text);layout=response.json()
  for key in ['url','height_url','normal_url']:self.assertEqual(self.client.get(layout[key]).status_code,200)
  material=self.unpack(self.client.get(layout['url']).content)['materials'][0];self.assertEqual(material['extras']['relief']['depth_m'],.025)
  d,s=self.staged();done=self.apply(d,s);r=self.client.post(f"/api/imported-scenes/{d['id']}/layout-surfaces/{layout['id']}",json={'revision':done['revision']});self.assertEqual(r.status_code,200,r.text);reopened=self.client.get('/api/imported-scenes/'+d['id']).json();self.assertEqual(len(reopened['layers']),4);self.assertEqual(reopened['layers'][-1]['role'],'layout');merged=self.unpack(self.client.get(reopened['url']).content);self.assertTrue(any(m.get('extras',{}).get('relief') for m in merged['materials']))
  added=r.json();self.assertIn('item_id',added)
  again=self.client.post(f"/api/imported-scenes/{d['id']}/layout-surfaces/{layout['id']}",json={'revision':reopened['revision'],'position':[12,.75,-8]});self.assertEqual(again.status_code,200,again.text);self.assertFalse(again.json()['added']);self.assertEqual(again.json()['item_id'],added['item_id'])
  moved=self.client.get('/api/imported-scenes/'+d['id']).json();self.assertEqual(len(moved['layers']),4);self.assertEqual(moved['items'][-1]['position'],[12,.75,-8])
  invalid=self.client.post(f"/api/imported-scenes/{d['id']}/layout-surfaces/{layout['id']}",json={'revision':moved['revision'],'position':[1,2]});self.assertEqual(invalid.status_code,400)


if __name__=='__main__':unittest.main()
