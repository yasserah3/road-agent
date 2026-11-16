"""Run with Blender --background --factory-startup --disable-autoexec --python."""
import sys
from pathlib import Path
import bpy
source,target=sys.argv[sys.argv.index('--')+1:]
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
print('Importing FBX, preserving authoring transforms and unit metadata',flush=True)
bpy.ops.import_scene.fbx(filepath=str(Path(source).resolve()),use_anim=False)
print('Exporting geometry, shared meshes and embedded materials to GLB',flush=True)
bpy.ops.export_scene.gltf(filepath=str(Path(target).resolve()),export_format='GLB',export_yup=True,export_animations=False,export_extras=True)
print('Conversion complete',flush=True)
