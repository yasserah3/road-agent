import runpy,sys,types,unittest
from pathlib import Path
SCRIPT=Path(__file__).resolve().parents[1]/'road_texture'/'app'/'fbx_to_glb.py'


class Socket:
    def __init__(self,value,linked=False):self.default_value=value;self.is_linked=linked
class Node:
    def __init__(self,kind,inputs):self.type=kind;self.inputs=inputs
class Material:
    def __init__(self,*nodes,use_nodes=True):self.use_nodes=use_nodes;self.node_tree=types.SimpleNamespace(nodes=list(nodes))


class FbxMetallic(unittest.TestCase):
    """app/fbx_to_glb.py: FBX reflection no longer turns untextured objects into metal."""
    def run_script(self,materials):
        calls=[]
        record=lambda name:(lambda **kw:calls.append((name,kw)))
        ops=types.SimpleNamespace(object=types.SimpleNamespace(select_all=record('select'),delete=record('delete')),
                                  import_scene=types.SimpleNamespace(fbx=record('import')),
                                  export_scene=types.SimpleNamespace(gltf=lambda **kw:calls.append(('export',[m.node_tree.nodes[0].inputs['Metallic'].default_value for m in materials if m.node_tree.nodes]))))
        fake=types.SimpleNamespace(ops=ops,data=types.SimpleNamespace(materials=materials))
        old_argv,old_bpy=sys.argv,sys.modules.get('bpy')
        sys.argv=['blender','--','in.fbx','out.glb'];sys.modules['bpy']=fake
        try:runpy.run_path(str(SCRIPT),run_name='__main__')
        finally:
            sys.argv=old_argv
            if old_bpy is None:sys.modules.pop('bpy',None)
            else:sys.modules['bpy']=old_bpy
        return calls

    def test_reflection_metallic_is_cleared_before_export_and_textured_metallic_kept(self):
        reflection=Material(Node('BSDF_PRINCIPLED',{'Metallic':Socket(1.0)}))
        partial=Material(Node('BSDF_PRINCIPLED',{'Metallic':Socket(.4)}))
        textured=Material(Node('BSDF_PRINCIPLED',{'Metallic':Socket(1.0,linked=True)}))
        plain=Material(Node('BSDF_PRINCIPLED',{'Metallic':Socket(0.0)}))
        calls=self.run_script([reflection,partial,textured,plain])
        self.assertEqual([c[0] for c in calls],['select','delete','import','export'])
        self.assertEqual(calls[-1][1],[0.0,0.0,1.0,0.0])     # what was exported

    def test_materials_without_nodes_or_principled_are_left_alone(self):
        other=Material(Node('BSDF_DIFFUSE',{'Metallic':Socket(1.0)}))
        legacy=Material(Node('BSDF_PRINCIPLED',{'Metallic':Socket(1.0)}),use_nodes=False)
        self.run_script([other,legacy])
        self.assertEqual(other.node_tree.nodes[0].inputs['Metallic'].default_value,1.0)
        self.assertEqual(legacy.node_tree.nodes[0].inputs['Metallic'].default_value,1.0)


if __name__=='__main__':unittest.main()
