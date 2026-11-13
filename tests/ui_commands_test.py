import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'road_texture'))
from app.ui_commands import plan,supply

class Commands(unittest.TestCase):
 def test_users_example_reuses_style_and_collects_dimensions(self):
  p=plan('create in the bottom right corner a tab with glossy style the same style the other tabs have',[{'id':'tabs','kind':'tab','label':'Existing tabs'}])
  self.assertEqual(p['anchor'],'bottom-right');self.assertEqual(p['style_source'],'tabs');self.assertEqual([f['key'] for f in p['fields']],['width','height'])
  p=supply(p,{'width':'240'});self.assertEqual(p['fields'][0]['key'],'height');p=supply(p,{'height':'70'});self.assertEqual(p['status'],'ready');self.assertTrue(p['appearance_only'])
 def test_values_already_in_prompt_are_not_requested_again(self):
  p=plan('create a button width 180 px length 50 px with gradient style');self.assertEqual(p['status'],'ready');self.assertEqual(p['values']['height'],50)
 def test_ambiguous_targets_are_clarified(self):
  p=plan('move button to top left',[{'id':'a','kind':'button'},{'id':'b','kind':'button'}]);self.assertEqual(p['status'],'choose_target')
 def test_bulk_styling_selects_only_matching_elements(self):
  p=plan('change all tabs to gradient',[{'id':'a','kind':'tab'},{'id':'b','kind':'panel'}]);self.assertEqual(p['target']['ids'],['a']);self.assertEqual(p['style'],'gradient')
 def test_invalid_values_are_rejected(self):
  p=plan('create a panel')
  with self.assertRaises(ValueError):supply(p,{'width':'NaN'})
 def test_unknown_requests_do_not_execute(self):
  self.assertEqual(plan('run arbitrary python')['status'],'clarify')

if __name__=='__main__':unittest.main()
