"""Real modular assets, CSG and persistence, isolated from the user's workspace."""
from copy import deepcopy
import unittest,uuid
from phase0_smoke import RestoredBaseline

def design():
 return {'schema_version':2,'id':uuid.uuid4().hex[:12],'revision':0,'name':'Free build regression','preset':'modular','units':'m','axes':{'up':'Y','front':'-Z'},'defaults':{'wall_thickness_m':.2,'slab_thickness_m':.2},'storeys':[{'id':'sty_free','kind':'floor','height_m':3.2,'footprint':{'id':'fp_free','kind':'rectangle','rect':{'x':0,'z':0,'w':20,'l':20}},'walls':[],'rooms':[],'openings':[],'workshop':[]}],'object':None}

def wall():
 return {'id':'mod_wall','kind':'wall','name':'Wall','points':[{'x':-3,'z':0},{'x':3,'z':0}],'thickness_m':.3,'asset_id':'MB_CITA_F_Window_Single'}

class WorkshopTests(RestoredBaseline):
 def test_kit_wall_preview_cut_and_export_preserve_textures_and_floor_ownership(self):
  from app import buildings as BLD
  from app.workshop import pieces
  import numpy as np
  import trimesh
  raw=design();raw['storeys'][0]['workshop']=[wall()]
  saved=self.client.post('/api/buildings',json=raw);self.assertEqual(saved.status_code,200,saved.text)
  b=saved.json();before=pieces(b);self.assertTrue(before);self.assertTrue(all(p['storey_id']=='sty_free' for p in before));self.assertTrue(any(p.get('texture') for p in before));self.assertEqual(BLD.boxes(b),[])
  def volume(ps):
   return sum(trimesh.Trimesh(p['pos'],p['faces'],process=False).volume for p in ps)
  b['storeys'][0]['workshop'].append({'id':'mod_cut','name':'Recess','kind':'column','host_id':'mod_wall','operation':'subtract','points':[{'x':-2.8,'z':.15},{'x':-1.8,'z':.15},{'x':-2,'z':-.08},{'x':-2.6,'z':-.08}]})
  saved=self.client.post('/api/buildings',json=b);self.assertEqual(saved.status_code,200,saved.text);b=saved.json();after=pieces(b);self.assertLess(volume(after),volume(before)-.1)
  preview=self.client.post('/api/workshop/preview',json=b);self.assertEqual(preview.status_code,200,preview.text);self.assertTrue(preview.json()['parts'])
  exported=self.client.post('/api/buildings/'+b['id']+'/object');self.assertEqual(exported.status_code,200,exported.text);self.assertEqual(exported.json()['asset_kind'],'modular');self.assertGreater(exported.json()['triangles'],0)
  floors=self.client.get('/api/objects/'+exported.json()['id']+'/floors');self.assertEqual(floors.status_code,200,floors.text);self.assertTrue(floors.json()['available']);self.assertFalse(floors.json()['floors'][0]['plan']['units_defined'])
  from app import objects as OB
  parts=OB.load_saved(self.server.OBJECTS/exported.json()['id']);self.assertTrue(any(p.get('image') is not None for p in parts));self.assertTrue(all(np.isfinite(p['pos']).all() for p in parts))
 def test_sports_and_foliage_assemblies_are_real_reusable_objects(self):
  for i,kind in enumerate(['basketball','football','pool']):
   raw=design();raw['id']='bb12340000'+str(i).zfill(2);raw['preset']='assets';raw['storeys'][0]['workshop']=[{'id':'mod_sport','name':kind,'kind':'sports','sport':kind,'width_m':15,'depth_m':28}]
   saved=self.client.post('/api/buildings',json=raw);self.assertEqual(saved.status_code,200,saved.text)
   exported=self.client.post('/api/buildings/'+raw['id']+'/object');self.assertEqual(exported.status_code,200,exported.text);self.assertEqual(exported.json()['asset_kind'],'sports');self.assertGreater(exported.json()['parts'],5)
  raw=design();raw['id']='cc1234000034';raw['preset']='foliage';raw['storeys'][0]['workshop']=[{'id':'mod_trunk','kind':'part','name':'Palm trunk','asset_id':'P01_DatePalm_TRUNK','x':2,'z':3},{'id':'mod_frond','kind':'part','name':'Fan frond','asset_id':'P02_Washingtonia_FROND_Outer_Fan','parent_id':'mod_trunk','rotation_deg':90},{'id':'mod_grass','kind':'part','name':'Grass','asset_id':'G01_Bermuda_Dense','x':4,'z':4}]
  saved=self.client.post('/api/buildings',json=raw);self.assertEqual(saved.status_code,200,saved.text);b=saved.json()
  from app.workshop import pieces
  parts=pieces(b);frond=[p for p in parts if p['workshop_id']=='mod_frond'];self.assertGreater(min(p['pos'][:,1].min() for p in frond),3)
  exported=self.client.post('/api/buildings/'+b['id']+'/object');self.assertEqual(exported.status_code,200,exported.text);self.assertTrue(exported.json()['foliage'])
 def test_category_libraries_and_legacy_blocks_retain_their_geometry(self):
  from app import buildings as BLD
  raw=design();raw['preset']='block';raw['storeys'][0]['workshop']=[{'id':'mod_grass','kind':'part','name':'Grass','asset_id':'G01_Bermuda_Dense'}]
  response=self.client.post('/api/buildings',json=raw);self.assertEqual(response.status_code,200,response.text);self.assertEqual(len(BLD.boxes(response.json())),1)
  entry=next(b for b in self.client.get('/api/buildings').json()['buildings'] if b['id']==raw['id']);self.assertEqual(set(entry['categories']),{'building','foliage'})
 def test_invalid_profiles_missing_hosts_and_unknown_assets_are_rejected_without_saving(self):
  raw=design();raw['storeys'][0]['workshop']=[wall()];self.assertEqual(self.client.post('/api/buildings',json=raw).status_code,200)
  original=self.client.get('/api/buildings/'+raw['id']).json()
  for change in ['unknown','zero','crossing','missing_parent']:
   bad=deepcopy(original);it=bad['storeys'][0]['workshop'][0]
   if change=='unknown':it['asset_id']='not_a_part'
   elif change=='zero':it['points'][1]=it['points'][0]
   elif change=='crossing':it.update(kind='slab',points=[{'x':0,'z':0},{'x':1,'z':1},{'x':1,'z':0},{'x':0,'z':1}])
   else:it.update(kind='part',asset_id='P01_DatePalm_TRUNK',parent_id='mod_missing')
   response=self.client.post('/api/buildings',json=bad);self.assertEqual(response.status_code,400,response.text);self.assertEqual(self.client.get('/api/buildings/'+raw['id']).json(),original)

if __name__=='__main__':unittest.main()
