import sys, tempfile, unittest, zipfile
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"road_texture"))
from app.datasmith_bridge import inspect_file, extract_package, expected_assets_folder_name, find_assets_folder, publish_native_glb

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
    package.writestr("Scene_Assets/mesh.bin",b"abc")
   scene=extract_package(z,out);self.assertEqual(scene.name,"Scene.udatasmith");self.assertTrue((out/"Scene_Assets"/"mesh.bin").is_file())

 def test_assets_folder_name_comes_from_scene_filename(self):
  self.assertEqual(expected_assets_folder_name(Path("Building01.udatasmith")),"Building01_Assets")
 def test_discovers_matching_assets_folder_nested_in_package(self):
  with tempfile.TemporaryDirectory() as td:
   root=Path(td);scene=root/"Building01.udatasmith";scene.write_text("<DatasmithScene/>")
   nested=root/"Export"/"Building01_Assets";nested.mkdir(parents=True);(nested/"mesh.udsmesh").write_bytes(b"mesh")
   found=find_assets_folder(scene,root)
   self.assertEqual(found,root/"Building01_Assets")
   self.assertTrue((found/"mesh.udsmesh").is_file())
 def test_does_not_accept_a_different_scene_assets_folder(self):
  with tempfile.TemporaryDirectory() as td:
   root=Path(td);scene=root/"Building01.udatasmith";scene.write_text("<DatasmithScene/>")
   other=root/"OtherBuilding_Assets";other.mkdir();(other/"mesh.udsmesh").write_bytes(b"mesh")
   with self.assertRaisesRegex(ValueError,"Building01_Assets"):find_assets_folder(scene,root)
 def test_rejects_ambiguous_matching_assets_folders(self):
  with tempfile.TemporaryDirectory() as td:
   root=Path(td);scene=root/"Building01.udatasmith";scene.write_text("<DatasmithScene/>")
   for parent in ("A","B"):
    folder=root/parent/"Building01_Assets";folder.mkdir(parents=True);(folder/"mesh.udsmesh").write_bytes(b"mesh")
   with self.assertRaisesRegex(ValueError,"multiple"):find_assets_folder(scene,root)

 def test_publishes_converted_glb_at_native_scene_source_path(self):
  with tempfile.TemporaryDirectory() as td:
   root=Path(td);converted=root/"datasmith-level-export.glb";converted.write_bytes(b"glTF"+b"\x02\x00\x00\x00"+b"12345678")
   folder=root/"imports"/"abc123";folder.mkdir(parents=True)
   published=publish_native_glb(converted,folder)
   self.assertEqual(published,folder/"source.glb")
   self.assertEqual(published.read_bytes(),converted.read_bytes())
   self.assertFalse((folder/"source.glb.tmp").exists())
 def test_datasmith_bridge_exports_glb_with_embedded_png_textures(self):
  from app import datasmith_bridge
  self.assertIn("GLTFExporter",datasmith_bridge.UE_SCRIPT)
  self.assertIn("GLTFTextureImageFormat.PNG",datasmith_bridge.UE_SCRIPT)
  self.assertIn("GLTFMaterialBakeMode.USE_MESH_DATA",datasmith_bridge.UE_SCRIPT)
  self.assertNotIn("-nullrhi",datasmith_bridge.__file__ and Path(datasmith_bridge.__file__).read_text(encoding="utf-8"))
  self.assertIn("GLTFMaterialBakeSize(2048,2048,True)",datasmith_bridge.UE_SCRIPT)
  self.assertNotIn("unreal.TextureFilter.TRILINEAR",datasmith_bridge.UE_SCRIPT)
  self.assertIn("Keep Unreal's version-specific default bake filter",datasmith_bridge.UE_SCRIPT)
  self.assertNotIn("unreal.TextureAddress.WRAP",datasmith_bridge.UE_SCRIPT)
  self.assertNotIn("default_material_bake_tiling",datasmith_bridge.UE_SCRIPT)
  self.assertIn("export_to_gltf",datasmith_bridge.UE_SCRIPT)
 def test_datasmith_bridge_explicitly_imports_materials_and_checks_export_result(self):
  from app import datasmith_bridge
  self.assertIn("options.base_options.include_material=True",datasmith_bridge.UE_SCRIPT)
  self.assertIn("options.base_options.include_geometry=True",datasmith_bridge.UE_SCRIPT)
  self.assertIn("if not export_ok",datasmith_bridge.UE_SCRIPT)
  self.assertIn("material texture references",datasmith_bridge.UE_SCRIPT)
  self.assertIn("EditorAssetLibrary.list_assets",datasmith_bridge.UE_SCRIPT)
  self.assertIn("get_material_used_textures",datasmith_bridge.UE_SCRIPT)
  self.assertIn("source_textured_materials",datasmith_bridge.UE_SCRIPT)
  self.assertIn("GLB export lost textures or material assignments",datasmith_bridge.UE_SCRIPT)
  self.assertNotIn("get_texture_parameter_names",datasmith_bridge.UE_SCRIPT)
  self.assertNotIn("rta_identity",datasmith_bridge.UE_SCRIPT)
  self.assertIn("assets_folder=find_assets_folder(source)",Path(datasmith_bridge.__file__).read_text(encoding="utf-8"))
  compile(datasmith_bridge.UE_SCRIPT.replace("__SOURCE__","scene.udatasmith").replace("__OUTPUT__","scene.glb").replace("__ASSETS__","scene_Assets"),"import_export.py","exec")
 def test_unreal_command_keeps_rendering_enabled_offscreen_for_material_baking(self):
  from app.datasmith_bridge import build_unreal_command
  command=build_unreal_command("UnrealEditor-Cmd.exe","bridge.uproject","import_export.py")
  self.assertIn("-RenderOffscreen",command)
  self.assertNotIn("-nullrhi",command)
  self.assertIn("-ExecutePythonScript=import_export.py",command)
 def test_zip_path_traversal_is_rejected(self):
  with tempfile.TemporaryDirectory() as td:
   z=Path(td)/"bad.zip";out=Path(td)/"extract"
   with zipfile.ZipFile(z,"w") as package:package.writestr("../escape.udatasmith","<x/>")
   with self.assertRaisesRegex(ValueError,"unsafe path"):extract_package(z,out)
if __name__=="__main__":unittest.main()
