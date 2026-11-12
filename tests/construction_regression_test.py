from copy import deepcopy
import unittest
from workshop_api_test import WorkshopTests,design,wall
class ConstructionRegression(WorkshopTests):
 def test_free_build_floor_is_independent_of_building_preset(self):
  from app import buildings as BLD
  for preset in ['apartments','room','block','modular']:
   raw=design();raw['preset']=preset;raw['storeys'][0]['free_build']=True;raw['storeys'][0]['workshop']=[wall()]
   checked=BLD.check(raw);self.assertFalse(BLD.boxes(checked));self.assertTrue(BLD.parts(checked))
 def test_hard_corners_and_water_maps_survive_publish(self):
  from app.workshop import pieces
  from app import objects as OB
  import numpy as np
  b=design();b['storeys'][0]['workshop']=[{'id':'pool_test','name':'Pool','kind':'sports','sport':'pool','width_m':8,'depth_m':12}]
  saved=self.client.post('/api/buildings',json=b);self.assertEqual(saved.status_code,200,saved.text);ps=pieces(saved.json());water=next(p for p in ps if p.get('water_surface'));self.assertGreater(np.ptp(water['pos'][:,1]),.02);self.assertEqual(water['normal_image'].size,(256,256));self.assertLess(water['roughness'],.25)
  rim=next(p for p in ps if p['pos'][:,1].max()>.44);self.assertGreater(len(rim['faces']),600)
  exported=self.client.post('/api/buildings/'+b['id']+'/object');self.assertEqual(exported.status_code,200,exported.text);loaded=OB.load_saved(self.server.OBJECTS/exported.json()['id']);self.assertTrue(any(p.get('normal_image') is not None for p in loaded));self.assertTrue(any(p.get('normals') is not None for p in loaded))
  scene=self.client.post('/api/buildings/'+b['id']+'/road-preview',json={'count':1,'gap_m':4});self.assertEqual(scene.status_code,200,scene.text)
  import struct,json
  data=self.client.get(scene.json()['url']).content;size=struct.unpack_from('<I',data,12)[0];doc=json.loads(data[20:20+size]);water_mats=[m for m in doc['materials'] if m.get('extras',{}).get('water_surface')];self.assertTrue(water_mats);self.assertTrue(all(m.get('normalTexture') for m in water_mats))
 def test_native_room_kit_is_exported_without_duplicate_native_walls(self):
  import json
  from pathlib import Path
  from app import buildings as BLD
  b=json.loads((Path(__file__).parent/'fixtures'/'apartment-building-v2.json').read_text());b['defaults']['wall_asset_id']='CITA_WALL_Solid'
  from app.workshop import ROOT
  catalog=json.loads((ROOT/'catalog.json').read_text());b['defaults']['wall_asset_id']=next(p['id'] for p in catalog['parts'] if p['kind']=='wall')
  saved=self.client.post('/api/buildings',json=b);self.assertEqual(saved.status_code,200,saved.text);preview=self.client.post('/api/workshop/preview',json=saved.json());self.assertEqual(preview.status_code,200,preview.text);self.assertEqual(len(preview.json()['hidden_wall_ids']),sum(len(s['walls']) for s in b['storeys']))
  parts=BLD.parts(saved.json());self.assertTrue(any(p.get('workshop_id') in preview.json()['hidden_wall_ids'] for p in parts))
  single=deepcopy(saved.json());single['defaults']['wall_asset_id']=None;single['storeys'][0]['walls'][0]['kit_asset_id']=b['defaults']['wall_asset_id'];partial=self.client.post('/api/workshop/preview',json=single);self.assertEqual(partial.status_code,200,partial.text);self.assertEqual(partial.json()['hidden_wall_ids'],[single['storeys'][0]['walls'][0]['id']])
 def test_object_edge_cage_deforms_all_meshes_and_roundtrips(self):
  from app.workshop import pieces
  import numpy as np
  b=design();b['storeys'][0]['workshop']=[{'id':'court_test','name':'Court','kind':'sports','sport':'football','width_m':10,'depth_m':20,'deform':[{'x':-7,'z':-10},{'x':7,'z':-10},{'x':5,'z':10},{'x':-5,'z':10}]}]
  saved=self.client.post('/api/buildings',json=b);self.assertEqual(saved.status_code,200,saved.text);ps=pieces(saved.json());v=np.concatenate([p['pos'] for p in ps]);self.assertLessEqual(v[:,0].max(),7);self.assertGreater(v[:,0].max(),6.9);self.assertGreaterEqual(v[:,0].min(),-7);self.assertLess(v[:,0].min(),-6.9)
if __name__=='__main__':unittest.main()

