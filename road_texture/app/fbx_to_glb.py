"""Run with Blender --background --factory-startup --disable-autoexec --python."""
import sys
from pathlib import Path
import bpy
source,target=sys.argv[sys.argv.index('--')+1:]


def clear_reflection_metallic():
    """FBX's classic (Phong/Lambert) materials have no metalness. Blender's FBX importer copies the
    FBX ReflectionFactor into Principled Metallic, and 3ds Max, SketchUp and others write 1 there,
    so untextured objects arrived fully metallic. A Metallic value that no texture drives comes only
    from that: it is set to 0 (non-metal). Metallic driven by a texture is kept as authored."""
    cleared=0
    for material in bpy.data.materials:
        if not material.use_nodes or not material.node_tree:continue
        for node in material.node_tree.nodes:
            if node.type!='BSDF_PRINCIPLED':continue
            metallic=node.inputs.get('Metallic')
            if metallic is None or metallic.is_linked:continue
            if metallic.default_value!=0:
                metallic.default_value=0.0;cleared+=1
    return cleared


bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
print('Importing FBX, preserving authoring transforms and unit metadata',flush=True)
bpy.ops.import_scene.fbx(filepath=str(Path(source).resolve()),use_anim=False)
print(f'Set {clear_reflection_metallic()} FBX reflection value(s) to non-metal',flush=True)
print('Exporting geometry, shared meshes and embedded materials to GLB',flush=True)
bpy.ops.export_scene.gltf(filepath=str(Path(target).resolve()),export_format='GLB',export_yup=True,export_animations=False,export_extras=True)
print('Conversion complete',flush=True)
