"""Production placement algorithms keep their transforms when source sizes change."""
from copy import deepcopy
from pathlib import Path
import sys,tempfile,unittest
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'road_texture'))
from app import placements as PL
from app.scene_buildings import capture_spacing,spacing_list,dependency_signature
A='bb6600000001';B='bb6600000002';P='bb6600000003'


class RoadPlacementTests(unittest.TestCase):
 def setUp(self):
  self.meta={A:{'width_m':8,'depth_m':6,'height_m':3,'scale':1.25,'turn':1},B:{'width_m':5,'depth_m':4,'height_m':2,'scale':1,'turn':0}}
  self.packages={P:{'slots':[{'object':A,'weight':1},{'object':B,'weight':2}]}}
 def spots(self,p,meta):return PL.copies_of(p,{k:{'meta':v} for k,v in meta.items()},self.packages,.5)[0]
 def compare(self,before,after):
  self.assertEqual([(o[0],o[2],o[3],o[4]) for o in before],[(o[0],o[2],o[3],o[4]) for o in after]);np.testing.assert_allclose([o[1] for o in before],[o[1] for o in after],atol=1e-9)
 def updated(self):
  m=deepcopy(self.meta);m[A].update(width_m=14,depth_m=10);return m
 def grid(self):return {'object':A,'cx':100,'cy':100,'angle':23,'nx':3,'ny':2,'gap_x':4,'gap_y':3,'turns':{'1-2':90},'empty':['2-3']}
 def test_grid_preserves_centres_rotations_scale_and_empty_ids(self):
  p=self.grid();capture_spacing(p,self.meta,self.packages);self.compare(self.spots(p,self.meta),self.spots(p,self.updated()))
 def test_curve_preserves_count_and_transforms(self):
  p=self.grid();p.update(path=[[10,30],[90,40],[200,20]],flip=True);capture_spacing(p,self.meta,self.packages)
  before=self.spots(p,self.meta);self.assertTrue(before);self.compare(before,self.spots(p,self.updated()))
 def test_package_mix_preserves_slot_assignment_and_transforms(self):
  p=self.grid();p.pop('object');p.update(package=P,seed=3,length=180)
  capture_spacing(p,self.meta,self.packages);self.assertEqual(set(p['spacing']),{A,B});self.compare(self.spots(p,self.meta),self.spots(p,self.updated()))
 def test_island_and_dataset_layouts_keep_their_explicit_targets(self):
  p=self.grid();p.update(auto={},items=[{'id':'1-1','object':A,'x':30,'y':40,'a':70}]);capture_spacing(p,self.meta,self.packages);self.assertNotIn('spacing',p);self.compare(self.spots(p,self.meta),self.spots(p,self.updated()))
  p.pop('auto');p['layout']={};p['items'][0].update(id='b1',w=10,d=8)
  before,after=self.spots(p,self.meta),self.spots(p,self.updated());np.testing.assert_allclose(before[0][1],after[0][1]);self.assertEqual(before[0][2:4],after[0][2:4])
  np.testing.assert_allclose(PL.copy_size(self.meta[A],before[0][4])[1],PL.copy_size(self.updated()[A],after[0][4])[1])
 def test_explicit_reflow_replaces_snapshot_and_changes_layout(self):
  p=self.grid();capture_spacing(p,self.meta,self.packages);before=self.spots(p,self.meta);p.pop('spacing');capture_spacing(p,self.updated(),self.packages)
  self.assertNotEqual([tuple(o[1]) for o in before],[tuple(o[1]) for o in self.spots(p,self.updated())])
 def test_invalid_spacing_is_ignored_and_dimensions_are_finite(self):
  self.assertEqual(spacing_list({A:{'width_m':float('nan'),'depth_m':4},'invalid':{'width_m':4,'depth_m':4}}),{})
  p=self.grid();p['spacing']={A:{'width_m':-1,'depth_m':6}};capture_spacing(p,self.meta,self.packages);self.assertEqual(p['spacing'][A]['width_m'],8)
 def test_object_cache_fingerprint_uses_metadata_and_geometry(self):
  with tempfile.TemporaryDirectory() as root:
   folder=Path(root);(folder/A).mkdir();(folder/A/'geometry.npz').write_bytes(b'initial')
   objects={A:{'meta':self.meta[A]}};a=dependency_signature(objects,folder)
   (folder/A/'geometry.npz').write_bytes(b'updated geometry');b=dependency_signature(objects,folder);self.assertNotEqual(a,b)
   objects[A]['meta']={**self.meta[A],'content_revision':'new'};self.assertNotEqual(b,dependency_signature(objects,folder))


if __name__=='__main__':unittest.main(verbosity=2)
