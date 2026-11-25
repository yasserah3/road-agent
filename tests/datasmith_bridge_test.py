import sys, tempfile, unittest, zipfile
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"road_texture"))
from app.datasmith_bridge import inspect_file, extract_package

class DatasmithBridgeTests(unittest.TestCase):
 def test_extracts_ue57_version(self):
  with tempfile.TemporaryDirectory() as td:
   p=Path(td)/"test.udatasmith";p.write_text('<DatasmithScene exporterVersion="UE 5.7.2"><Actor name="A"/></DatasmithScene>')
   d=inspect_file(p);self.assertEqual(d["root_tag"],"DatasmithScene");self.assertIn("5.7.2",d["version_strings"])
 def test_rejects_wrong_extension(self):
  with tempfile.TemporaryDirectory() as td:
   p=Path(td)/"test.fbx";p.write_text("x")
   with self.assertRaises(ValueError):inspect_file(p)
 def test_invalid_xml_has_actionable_error(self):
  with tempfile.TemporaryDirectory() as td:
   p=Path(td)/"test.udatasmith";p.write_text("<invalid")
   with self.assertRaisesRegex(ValueError,"not readable XML"):inspect_file(p)
 def test_safe_zip_extracts_scene_and_assets(self):
  with tempfile.TemporaryDirectory() as td:
   z=Path(td)/"package.zip";out=Path(td)/"extract"
   with zipfile.ZipFile(z,"w") as package:
    package.writestr("Scene.udatasmith","<DatasmithScene/>")
    package.writestr("Scene_assets/mesh.bin",b"abc")
   scene=extract_package(z,out);self.assertEqual(scene.name,"Scene.udatasmith");self.assertTrue((out/"Scene_assets"/"mesh.bin").is_file())
 def test_zip_path_traversal_is_rejected(self):
  with tempfile.TemporaryDirectory() as td:
   z=Path(td)/"bad.zip";out=Path(td)/"extract"
   with zipfile.ZipFile(z,"w") as package:package.writestr("../escape.udatasmith","<x/>")
   with self.assertRaisesRegex(ValueError,"unsafe path"):extract_package(z,out)
if __name__=="__main__":unittest.main()
