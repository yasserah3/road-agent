import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'road_texture'))
from app.material_maps import classify,plan

class MaterialMaps(unittest.TestCase):
 def test_standard_multi_map_import(self):
  p=plan(['Villa_Base_Color.png','Villa_Roughness.png','Villa_Specular.png','Villa_Ambient_Occlusion.png','Villa_Opacity.png','Villa_Normal_DirectX.png'])
  self.assertFalse(p['needs_review']);self.assertEqual(len(p['maps']),6);self.assertEqual(p['maps'][-1]['normal_convention'],'directx')
 def test_udim_tiles_are_grouped_by_channel_and_number(self):
  p=plan(['Villa_BaseColor.1001.png','Villa_BaseColor.1011.png','Villa_Normal_OpenGL.1001.png','Villa_Normal_OpenGL.1011.png'],'udim')
  self.assertEqual(p['tiles'],[1001,1011]);self.assertFalse(p['needs_review'])
 def test_ambiguous_names_require_review(self):
  self.assertTrue(classify('wall.png')['needs_assignment']);self.assertTrue(classify('Wall_Normal.png')['needs_assignment'])
 def test_duplicates_are_rejected(self):
  with self.assertRaisesRegex(ValueError,'Multiple maps'):plan(['a_BaseColor.1001.png','b_BaseColor.1001.png'],'udim')
 def test_missing_tiles_and_conflicting_roughness_are_reported(self):
  self.assertTrue(plan(['A_BaseColor.1001.png','A_BaseColor.1002.png','A_Roughness.1001.png'],'udim')['warnings'])
  self.assertTrue(plan(['A_Roughness.png','A_Glossiness.png'])['warnings'])
 def test_unsupported_files_are_rejected(self):
  with self.assertRaises(ValueError):classify('material.py')

if __name__=='__main__':unittest.main()
