import sys, tempfile, unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"road_texture"))
from app.datasmith_bridge import inspect_file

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
if __name__=="__main__":unittest.main()
