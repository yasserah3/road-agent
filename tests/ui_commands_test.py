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
 def test_slider_prompts_and_supplied_settings(self):
  p=plan('create a slider "Brightness" in the bottom right with glossy style')
  self.assertEqual(p['kind'],'slider');self.assertEqual([f['key'] for f in p['fields']],['width','height','min','max','step','value'])
  for key,value in [('width',260),('height',90),('min',-10),('max',10),('step',0.5),('value',2)]:p=supply(p,{key:value})
  self.assertEqual(p['status'],'ready');self.assertEqual(p['values']['min'],-10)
  p=plan('create slider "Speed" width 250 height 90 minimum 0 maximum 100 step 1 starting value 25')
  self.assertEqual(p['status'],'ready');self.assertEqual(p['values']['value'],25)
 def test_invalid_slider_ranges_are_rejected(self):
  for suffix in ['min 10 max 5 step 1 value 6','min 0 max 100 step 0 value 10','min 0 max 1 step 2 value 0','min 0 max 10 step 1 value 30']:
   with self.assertRaises(ValueError):plan('create slider width 200 height 90 '+suffix)
 def test_button_actions_prompt_for_text_values_and_preserve_supplied_values(self):
  p=plan('create button "Website" that opens a link width 200 height 50')
  self.assertEqual(p['fields'],[{'key':'action_url','label':'Link URL','type':'url'}])
  p=supply(p,{'action_url':'https://example.com'});self.assertEqual(p['status'],'ready');self.assertEqual(p['behavior']['url'],'https://example.com')
  p=plan('create button "Site" that opens https://example.com width 200 height 50')
  self.assertEqual(p['status'],'ready');self.assertEqual(p['behavior']['type'],'open_link')
 def test_button_behavior_assignment_and_invalid_url(self):
  p=plan('assign action to button "Gallery" to reset view',[{'id':'gallery','kind':'button','label':'Gallery'}])
  self.assertEqual(p['action'],'behavior');self.assertEqual(p['behavior']['type'],'reset_view')
  p=plan('create button "Website" that opens a link width 200 height 50')
  with self.assertRaises(ValueError):supply(p,{'action_url':'javascript:alert(1)'})
  p=plan('create button "Floor" that focuses a floor width 200 height 50');self.assertEqual(p['fields'][0]['key'],'action_floor')
  self.assertEqual(plan('create button \"Sky\" that switches sky to \"Cloudy night\" width 200 height 50')['behavior'],{'type':'sky','sky':'Cloudy night'})
 def test_unknown_requests_do_not_execute(self):
  self.assertEqual(plan('run arbitrary python')['status'],'clarify')

if __name__=='__main__':unittest.main()
