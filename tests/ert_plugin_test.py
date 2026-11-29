"""The 3ds Max plugin (plugins/3dsmax/RoadAgentERT.bundle) outside 3ds Max: its floors model, the
renderer table, and a whole floor bake against a stand-in for 3ds Max's Python (pymxs), whose
.ert file Road Agent's own check then accepts."""
import os
import sys
import tempfile
import types
import unittest
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ROOT / 'plugins/3dsmax/RoadAgentERT.bundle/Contents/scripts'
sys.path.insert(0, str(SCRIPTS))
from RoadAgentERT import model as M  # noqa: E402
from RoadAgentERT import renderers as R  # noqa: E402


class Floors(unittest.TestCase):
    def test_floors_groups_and_moving_objects(self):
        p = M.Project()
        self.assertEqual([f.name for f in p.floors], ['Ground floor'])
        p.apply_count(3)
        self.assertEqual([f.name for f in p.floors], ['Ground floor', 'Floor 02', 'Floor 03'])
        a, b = M.ObjectRef(1, 'Wall_A'), M.ObjectRef(2, 'Sofa')
        p.floors[0].add('walls', [a, b], p)
        self.assertEqual(p.floors[0].count, 2)
        p.floors[1].add('interiors', [b], p)          # an object is in one place only
        self.assertEqual(p.where(b), (p.floors[1], 'interiors'))
        self.assertEqual(p.floors[0].groups['walls'], [a])
        count, doomed = p.set_count(1)
        self.assertEqual((count, [f.number for f in doomed]), (1, [2]))
        p.apply_count(1)
        self.assertEqual(len(p.floors), 1)

    def test_a_change_makes_the_bake_stale_and_state_round_trips(self):
        p = M.Project(maps=['lighting', 'ambient_occlusion'], detail='high')
        f = p.floors[0]
        f.add('objects', [M.ObjectRef(5, 'Slab')], p)
        f.ert_path, f.baked_at = '/tmp/x.ert', 10.0
        self.assertEqual(f.state, 'baked')
        again = M.Project.from_json(p.to_json())
        self.assertEqual((again.maps, again.detail, again.floors[0].ert_path), (['lighting', 'ambient_occlusion'], 'high', '/tmp/x.ert'))
        f.add('walls', [M.ObjectRef(6, 'Wall')], p)
        self.assertEqual((f.state, f.ert_path), ('ready', ''))
        self.assertEqual(M.Project.from_json('not json').floors[0].name, 'Ground floor')

    def test_deleted_objects_are_forgotten_and_renames_followed(self):
        p = M.Project()
        p.floors[0].add('walls', [M.ObjectRef(1, 'Old name'), M.ObjectRef(2, 'Gone')], p)
        self.assertEqual(p.prune(lambda r: 'New name' if r.handle == 1 else None), 1)
        self.assertEqual([r.name for r in p.floors[0].groups['walls']], ['New name'])

    def test_map_sizes_follow_the_surface(self):
        self.assertEqual(M.map_size(0.2, 'medium'), 64)        # a small object: the smallest map
        self.assertEqual(M.map_size(30, 'medium'), 256)        # a 3 x 10 m wall: 350 px, the nearest power of two
        self.assertEqual(M.map_size(400, 'medium'), 1024)      # capped by the detail
        self.assertEqual(M.map_size(400, 'high'), 2048)
        self.assertEqual(M.map_size(30, 'low'), 128)

    def test_names_used_twice(self):
        p = M.Project()
        p.floors[0].add('walls', [M.ObjectRef(1, 'Wall'), M.ObjectRef(2, 'Wall'), M.ObjectRef(3, 'Door')], p)
        self.assertEqual(M.duplicate_names(p), {1: ['Wall']})


class Renderers(unittest.TestCase):
    def test_families(self):
        self.assertEqual([R.family(n) for n in ('V_Ray_7', 'V_Ray_GPU_6', 'CoronaRenderer', 'Arnold', 'Default_Scanline_Renderer', 'ART_Renderer')],
                         ['vray', 'vray', 'corona', 'arnold', 'scanline', 'other'])

    def test_maps_offered_only_when_3ds_max_has_the_element(self):
        allowed = R.available('vray', lambda n: n != 'VRayDirt')
        self.assertIsNone(allowed['lighting'])
        self.assertIn("can't bake ambient occlusion", allowed['ambient_occlusion']); self.assertEqual(R.needs('vray', 'ambient_occlusion'), 'Needs VRayExtraTex and VRayDirt')
        self.assertTrue(all(v and 'Arnold' in v for v in R.available('arnold', lambda n: True).values()))


# ------------------------------------------------------------ a stand-in for pymxs
class Node(object):
    def __init__(self, handle, name, vertices, faces):
        self.handle, self.name, self.vertices, self.faces = handle, name, np.asarray(vertices, float), np.asarray(faces, int)


def fake_pymxs(nodes, cm=True):
    rt = types.SimpleNamespace()
    by_handle = {n.handle: n for n in nodes}
    state = {'appdata': {}, 'selection': [], 'mode': 'create'}
    rt.execute = lambda text: None
    rt.Name = lambda s: s
    rt.GeometryClass = 'GeometryClass'
    rt.TargetObject = 'TargetObject'
    rt.superClassOf = lambda n: 'GeometryClass'
    rt.isKindOf = lambda n, c: False
    rt.isValidNode = lambda n: n is not None
    rt.maxOps = types.SimpleNamespace(getNodeByHandle=lambda h: by_handle.get(h))
    rt.getNodeByName = lambda name: next((n for n in nodes if n.name == name), None)
    rt.units = types.SimpleNamespace(SystemType='#centimeters' if cm else '#meters', SystemScale=1.0)
    rt.renderers = types.SimpleNamespace(current='V_Ray_7')
    rt.classOf = lambda x: x
    rt.raErtHasClass = lambda name: name != 'VRayDirt'
    rt.maxFileName = 'Tower.max'
    rt.rootNode = 'root'
    rt.getAppData = lambda node, i: state['appdata'].get(i)
    rt.setAppData = lambda node, i, text: state['appdata'].__setitem__(i, text)

    def area(node):
        t = node.vertices[node.faces]
        return float(0.5 * np.linalg.norm(np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]), axis=1).sum())
    rt.raErtArea = area
    rt.raErtUnwrap = lambda node, ch: 'modifier'
    rt.deleteModifier = lambda node, mod: None

    def bake(node, elements, size, out_dir, base, ch):
        from PIL import Image
        files = []
        for kind, element, texmap in elements:
            path = out_dir + base + '_' + kind + '.png'
            Image.new('RGB', (size, size), (200, 180, 150)).save(path)
            files.append(path)
        state.setdefault('baked', []).append((node.name, [e[1] for e in elements], size))
        return [files, False]
    rt.raErtBake = bake

    def dump(node, ch):
        tri = node.vertices[node.faces].reshape(-1)
        uv = np.tile([0, 0, 1, 0, 0, 1], len(node.faces)).astype(float)
        return [list(tri), list(uv)]
    rt.raErtMeshDump = dump
    rt.selection = []
    rt.clearSelection = lambda: None
    rt.select = lambda nodes: None
    rt.getCommandPanelTaskMode = lambda: 'create'
    rt.setCommandPanelTaskMode = lambda mode: None
    rt.maxVersion = lambda: [27000, 0, 0, 0, 0, 0, 0, 2025]
    module = types.ModuleType('pymxs')
    module.runtime = rt

    class undo(object):
        def __init__(self, on):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False
    module.undo = undo
    return module, state


class FloorBake(unittest.TestCase):
    def test_a_floor_bakes_into_an_ert_file_that_road_agent_accepts(self):
        import trimesh
        # 3ds Max: z up, centimetres; the same wall and table as in the building (y up, metres)
        wall = trimesh.creation.box([400, 20, 300]); wall.apply_translation([100, 50, 150])
        table = trimesh.creation.box([120, 70, 75]); table.apply_translation([-100, -150, 37.5])
        nodes = [Node(11, 'Wall 01', wall.vertices, wall.faces), Node(12, 'Table', table.vertices, table.faces)]
        module, state = fake_pymxs(nodes)
        sys.modules['pymxs'] = module
        try:
            for name in [k for k in sys.modules if k.startswith('RoadAgentERT.max_host')]:
                del sys.modules[name]
            from RoadAgentERT import max_host
            host = max_host.MaxHost()
            self.assertEqual(host.renderer(), ('vray', 'V-Ray 7'))
            self.assertIn("can't bake ambient occlusion", host.available_maps()['ambient_occlusion'])
            p = M.Project()
            p.floors[0].add('walls', [M.ObjectRef(11, 'Wall 01')], p)
            p.floors[0].add('interiors', [M.ObjectRef(12, 'Table')], p)
            steps = []
            with tempfile.TemporaryDirectory() as temp:
                host.output_folder = lambda floor: temp
                path, skipped = host.bake_floor(p.floors[0], ['lighting', 'ambient_occlusion'], 'medium', lambda *a: steps.append(a))
                data = Path(path).read_bytes()
            self.assertEqual(skipped, [])
            self.assertEqual([s[2] for s in steps], ['Wall 01', 'Table', ''])
            self.assertEqual(state['baked'][0][1], ['VRayRawTotalLightingMap'], 'ambient occlusion left out: no VRayDirt')
            self.assertEqual(state['baked'][0][2], 256)       # 26.8 m² of wall: 331 px, the nearest power of two
            # the file: metres, y up
            sys.path.insert(0, str(ROOT / 'road_texture'))
            from app import ert_format as ERT, baked_ert as BE
            reader = ERT.Reader(data)
            reader.verify()
            wall_record = reader.manifest['objects'][0]
            self.assertEqual((wall_record['name'], wall_record['group'], reader.manifest['maps']), ('Wall 01', 'walls', ['lighting']))
            np.testing.assert_allclose(wall_record['bounds'], [[-1, 0, -.6], [3, 3, -.4]], atol=1e-5)
            # Road Agent's check: the building has the same objects (as an FBX/GLB from 3ds Max gives them)
            def building(mesh, offset):
                v = np.asarray(mesh.vertices) / 100.0
                return np.column_stack([v[:, 0], v[:, 2], -v[:, 1]]) - offset
            offset = np.array([.5, 0, .2])
            meshes = [{'name': 'Wall 01', 'index': 0, 'primitives': [{'positions': building(wall, offset), 'indices': np.asarray(wall.faces)}]},
                      {'name': 'Table', 'index': 1, 'primitives': [{'positions': building(table, offset), 'indices': np.asarray(table.faces)}]}]
            report = BE.check(reader.manifest, reader, meshes, {'number': 1, 'elevation_m': 0, 'height_m': 3}, [])
            self.assertEqual((report['matched'], report['missing'], report['changed']), (2, [], []))
        finally:
            sys.modules.pop('pymxs', None)

    def test_saved_floors_live_in_the_scene(self):
        module, state = fake_pymxs([])
        sys.modules['pymxs'] = module
        try:
            from RoadAgentERT import max_host
            host = max_host.MaxHost()
            host.save_state('{"floors": []}')
            self.assertEqual(host.load_state(), '{"floors": []}')
        finally:
            sys.modules.pop('pymxs', None)


try:
    import PySide6  # noqa: F401
    HAVE_QT = True
except ImportError:
    HAVE_QT = False


@unittest.skipUnless(HAVE_QT, 'PySide6 is not installed (3ds Max has it; the window is checked where it is)')
class Window(unittest.TestCase):
    """The window with a stand-in host: add from the selection, floors, bake, download."""

    def test_the_whole_flow(self):
        os.environ.setdefault('QT_QPA_PLATFORM', 'offscreen')
        from PySide6 import QtWidgets
        app = QtWidgets.QApplication.instance() or QtWidgets.QApplication([])
        from RoadAgentERT import ui

        class Host(object):
            state, sel, baked = '', [], []
            def renderer(self): return 'vray', 'V-Ray 7'
            def available_maps(self): return R.available('vray', lambda n: True)
            def scene_name(self): return 'Tower.max'
            def selection(self): return list(self.sel)
            def alive(self, ref): return ref.name
            def select(self, refs): pass
            def load_state(self): return self.state
            def save_state(self, text): self.state = text
            def bake_floor(self, floor, maps, detail, report, stop):
                for i, (_, r) in enumerate(floor.objects()):
                    report(i, floor.count, r.name)
                self.baked.append((floor.number, maps, detail))
                path = os.path.join(tempfile.gettempdir(), 'ert-window-test-%d.ert' % floor.number)
                Path(path).write_bytes(b'ert')
                return path, []

        host = Host()
        w = ui.ERTWindow(host)
        self.assertEqual(len(w.cards), 1)
        w.stepper.set(3)
        self.assertEqual([c.floor.name for c in w.cards], ['Floor 03', 'Floor 02', 'Ground floor'], 'top floor first')
        ground = w.project.floors[0]
        w.add_selected(ground, 'walls')
        self.assertIn('Select objects', w.status.text())
        host.sel = [M.ObjectRef(1, 'Wall_A'), M.ObjectRef(2, 'Wall_B')]
        w.add_selected(ground, 'walls')
        self.assertEqual(ground.count, 2)
        self.assertFalse(w.cards[2].download.isEnabled())
        self.assertTrue(M.Project.from_json(host.state).floors[0].groups['walls'])
        ui.BakeDialog.exec = lambda self: QtWidgets.QDialog.Accepted
        w.bake([ground])
        self.assertEqual(host.baked, [(1, w.project.maps, 'medium')])
        self.assertEqual(ground.state, 'baked')
        card = next(c for c in w.cards if c.floor is ground)
        self.assertTrue(card.download.isEnabled())
        with tempfile.TemporaryDirectory() as temp:
            target = os.path.join(temp, 'ground')
            QtWidgets.QFileDialog.getSaveFileName = staticmethod(lambda *a, **k: (target, ''))
            w.download(ground)
            self.assertEqual(Path(target + '.ert').read_bytes(), b'ert')
        # fewer floors: asks before taking off a floor with objects
        w.project.floors[2].add('interiors', [M.ObjectRef(3, 'Chair')], w.project)
        QtWidgets.QMessageBox.question = staticmethod(lambda *a, **k: QtWidgets.QMessageBox.Cancel)
        w.stepper.set(2)
        self.assertEqual(len(w.project.floors), 3)
        QtWidgets.QMessageBox.question = staticmethod(lambda *a, **k: QtWidgets.QMessageBox.Yes)
        w.stepper.set(2)
        self.assertEqual(len(w.project.floors), 2)
        # adding to the ground floor again makes its bake stale
        host.sel = [M.ObjectRef(4, 'Lamp')]
        w.add_selected(ground, 'interiors')
        self.assertEqual(ground.state, 'ready')


@unittest.skipUnless(HAVE_QT, 'PySide6 is not installed')
class HostThemes(unittest.TestCase):
    """Inside 3ds Max the window takes its neutrals from 3ds Max's palette; every word colour still
    reads at 4.5:1 or more on the surfaces it is drawn on, dark theme or light."""

    def test_text_contrast_in_dark_and_light_themes(self):
        import importlib
        os.environ.setdefault('QT_QPA_PLATFORM', 'offscreen')
        from PySide6 import QtGui, QtWidgets
        QtWidgets.QApplication.instance() or QtWidgets.QApplication([])
        from RoadAgentERT import ui
        for window, base, text in [('#444444', '#2b2b2b', '#dcdcdc'), ('#3a3a3a', '#262626', '#c8c8c8'), ('#d6d6d6', '#f2f2f2', '#141414'), ('#bebebe', '#e4e4e4', '#202020'), ('#363636', '#2a2a2a', '#e8e8ec')]:
            importlib.reload(ui)
            palette = QtGui.QPalette()
            for role, colour in ((QtGui.QPalette.Window, window), (QtGui.QPalette.Base, base), (QtGui.QPalette.WindowText, text)):
                palette.setColor(role, QtGui.QColor(colour))
            ui.adopt_host_palette(palette)
            for key, grounds in ui.TEXT_ON.items():
                for ground in grounds:
                    self.assertGreaterEqual(ui.contrast(ui.C[key], ui.C[ground]), 4.5, (window, key, ground))


class Package(unittest.TestCase):
    def test_bundle_parts(self):
        bundle = ROOT / 'plugins/3dsmax/RoadAgentERT.bundle'
        xml = (bundle / 'PackageContents.xml').read_text()
        for part in ('./Contents/scripts/RoadAgentERT_startup.ms', './Contents/macroscripts/RoadAgentERT.mcr'):
            self.assertIn(part, xml)
            self.assertTrue((bundle / part).exists(), part)
        self.assertIn('ert.show()', (bundle / 'Contents/macroscripts/RoadAgentERT.mcr').read_text())
        self.assertEqual(sorted(p.name for p in (bundle / 'Contents/fonts').glob('*.ttf')), ['IBMPlexSans-Medium.ttf', 'IBMPlexSans-Regular.ttf', 'IBMPlexSans-SemiBold.ttf'])


if __name__ == '__main__':
    unittest.main()
