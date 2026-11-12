from pathlib import Path
from copy import deepcopy
import json,unittest
import numpy as np
from phase0_smoke import RestoredBaseline
from workshop_api_test import design

class FoliageAssemblyTests(RestoredBaseline):
 def test_authored_crowns_and_whole_plants_match_the_supplied_blender_bounds(self):
  from app.workshop import assembly,pieces
  from app.building_model import check
  for key,count in [('P01',28),('P02',35),('T01',10),('T02',5),('T03',9)]:
   for kind in ['crown','plant']:
    record=assembly(key+'_'+kind)
    if kind=='crown':self.assertGreater(record['bounds'][0][1],1.0);self.assertGreater(record['bounds'][1][0]-record['bounds'][0][0],2.0)
    self.assertEqual(len(record['components']),count+(kind=='plant'))
    raw=design();raw['preset']='foliage';raw['storeys'][0]['workshop']=[{'id':'mod_tree','name':record['name'],'kind':'assembly','assembly_id':record['id']}]
    parts=pieces(check(raw));verts=np.vstack([p['pos'] for p in parts]);np.testing.assert_allclose([verts.min(axis=0),verts.max(axis=0)],record['bounds'],atol=2e-5)
 def test_bulk_crown_attaches_to_trunk_and_moves_with_it_without_inserting_individual_records(self):
  raw=design();raw['preset']='foliage';raw['storeys'][0]['workshop']=[{'id':'mod_trunk','kind':'part','name':'Trunk','asset_id':'P01_DatePalm_TRUNK','x':3,'z':4},{'id':'mod_crown','kind':'assembly','name':'Crown','assembly_id':'P01_crown','parent_id':'mod_trunk'}]
  saved=self.client.post('/api/buildings',json=raw);self.assertEqual(saved.status_code,200,saved.text);b=saved.json();self.assertEqual(len(b['storeys'][0]['workshop']),2)
  from app.workshop import pieces
  before=np.vstack([p['pos'] for p in pieces(b) if p['workshop_id']=='mod_crown']);b['storeys'][0]['workshop'][0]['x']+=5;after=np.vstack([p['pos'] for p in pieces(b) if p['workshop_id']=='mod_crown']);np.testing.assert_allclose(after-before,np.tile([5,0,0],(len(after),1)),atol=1e-7)
  exported=self.client.post('/api/buildings/'+b['id']+'/object');self.assertEqual(exported.status_code,200,exported.text);self.assertTrue(exported.json()['foliage']);self.assertGreater(exported.json()['triangles'],1000)
 def test_every_grass_variant_is_a_single_bulk_patch_and_mixed_layout_preserves_named_parts(self):
  from app.workshop import assembly,pieces
  from app.building_model import check
  for i in range(1,7):
   record=assembly('G0'+str(i)+'_patch');self.assertEqual(len(record['components']),9);self.assertEqual(len({c['asset_id'] for c in record['components']}),1)
   raw=design();raw['preset']='foliage';raw['storeys'][0]['workshop']=[{'id':'mod_grass','kind':'assembly','name':'Patch','assembly_id':record['id']}];parts=pieces(check(raw));self.assertGreater(len(parts),0)
  mixed=assembly('GRASS_mixed');self.assertEqual(len({c['asset_id'] for c in mixed['components']}),6)
 def test_unknown_assemblies_are_rejected_without_overwriting_design(self):
  raw=design();raw['preset']='foliage';raw['storeys'][0]['workshop']=[{'id':'mod_tree','kind':'assembly','name':'Sidr','assembly_id':'T01_plant'}];saved=self.client.post('/api/buildings',json=raw);self.assertEqual(saved.status_code,200,saved.text);original=saved.json();bad=deepcopy(original);bad['storeys'][0]['workshop'][0]['assembly_id']='missing';self.assertEqual(self.client.post('/api/buildings',json=bad).status_code,400);self.assertEqual(self.client.get('/api/buildings/'+raw['id']).json(),original)

if __name__=='__main__':unittest.main()
