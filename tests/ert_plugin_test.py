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


def fresh_host():
    """max_host imported again, on the pymxs stand-in of this test."""
    import importlib
    import RoadAgentERT
    sys.modules.pop('RoadAgentERT.max_host', None)
    if hasattr(RoadAgentERT, 'max_host'):
        delattr(RoadAgentERT, 'max_host')
    return importlib.import_module('RoadAgentERT.max_host')


def rt_env(module):
    return module.runtime.useEnvironmentMap


class Lamps(unittest.TestCase):
    def test_light_names_and_the_plan(self):
        self.assertEqual((M.name_key('VRayLight_Pendant_01', True), M.name_key('Lamp_B Light', True), M.name_key('Lamp_B')), ('pendant', 'lampb', 'lampb'))
        lamps, loose = M.link_lights([{'handle': 1, 'name': 'Pendant Light', 'on': True}, {'handle': 2, 'name': 'Omni007', 'on': False}],
                                     {10: 'Pendant'}, {10: 'u1'})
        self.assertEqual([(l['name'], l['how'], l['lights']) for l in lamps], [('Pendant', 'name', [1])])
        self.assertEqual([l['name'] for l in loose], ['Omni007'])
        # a light in a lamp's own group (not the floor, not a unit) belongs to that group's objects
        lamps, _ = M.link_lights([{'handle': 3, 'name': 'L1', 'groups': [(100, 'Floor'), (101, 'Flat'), (200, 'Floor lamp')]}],
                                 {20: 'Stand', 21: 'Shade'}, {20: 'u1', 21: 'u1'}, (100, 'Floor'), [101], {200: [20, 21, 3]})
        self.assertEqual([(l['name'], l['objects'], l['how']) for l in lamps], [('Floor lamp', [20, 21], 'group')])
        # but not a unit's group: a light loose in a flat is not that flat's lamp
        _, loose = M.link_lights([{'handle': 4, 'name': 'Spot', 'groups': [(100, 'Floor'), (101, 'Flat')]}], {20: 'Stand'}, {20: 'u1'}, (100, 'Floor'), [101], {101: [20, 4]})
        self.assertEqual(len(loose), 1)
        items = [{'handle': i, 'unit': 'u1', 'movable': i == 3, 'bounds': [[0, 0, 0], [1, 1, 1]]} for i in range(1, 4)]
        steps = M.plan(items, [{'id': 'L1', 'unit': 'u1'}], {'u1': [[0, 0, 0], [1, 1, 1]]}, chunk=1)
        self.assertEqual([s['key'] for s in steps], ['base-u1-r-0', 'base-u1-r-1', 'base-u1-m-0', 'lamp-L1-r-0', 'lamp-L1-r-1', 'lamp-L1-m-0', 'card-3'])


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
    def __init__(self, handle, name, vertices, faces, groups=()):
        self.handle, self.name, self.vertices, self.faces = handle, name, np.asarray(vertices, float), np.asarray(faces, int)
        self.groups = list(groups)          # [(group handle, group name)] outer to inner
        self.isHidden = False


def rgbe(width, height, value=1.0):
    """A flat Radiance HDR image (as 3ds Max writes a bake element to .hdr)."""
    import math
    m, e = math.frexp(value)
    pixel = bytes([int(m * 256), int(m * 256), int(m * 256), e + 128])
    return b'#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y %d +X %d\n' % (height, width) + pixel * (width * height)


def fake_pymxs(nodes, cm=True, lights=()):
    rt = types.SimpleNamespace()
    by_handle = {n.handle: n for n in nodes}
    state = {'appdata': {}, 'selection': [], 'mode': 'create', 'lights': {l['handle']: l['on'] for l in lights}, 'renders': [],
             'props': {'progressive_max_render_time': 0, 'progressive_noise_threshold': .01}}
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
    rt.useEnvironmentMap, rt.backgroundColor = True, (40, 60, 90)
    rt.color = lambda r, g, b: (r, g, b)

    def get_property(obj, name):
        if name not in state['props']:
            raise AttributeError(name)
        return state['props'][name]
    rt.getProperty = get_property
    rt.setProperty = lambda obj, name, value: state['props'].__setitem__(name, value) if name in state['props'] else (_ for _ in ()).throw(AttributeError(name))
    rt.raErtGroups = lambda node: [list(g) for g in node.groups]
    rt.raErtMembers = lambda h: [n.handle for n in nodes if any(g[0] == h for g in n.groups)]
    rt.raErtLights = lambda: [[l['handle'], l['name'], state['lights'][l['handle']], list(l.get('parents', [])), [list(g) for g in l.get('groups', [])]] for l in lights]
    rt.raErtLightOn = lambda h, v: state['lights'].__setitem__(h, bool(v))

    def hide(handles):
        out = [h for h in handles if not by_handle[h].isHidden]
        for h in out:
            by_handle[h].isHidden = True
        return out
    rt.raErtHide = hide
    rt.raErtShow = lambda handles: [setattr(by_handle[h], 'isHidden', False) for h in handles if h in by_handle]

    def bake_many(handles, elements, size, out_dir, bases, ch):
        from PIL import Image
        files = []
        for h, base in zip(handles, bases):
            own = []
            for kind, element, texmap, ext in elements:
                path = out_dir + base + '_' + kind + ext
                if ext == '.hdr':
                    Path(path).write_bytes(rgbe(size, size))
                else:
                    Image.new('RGB', (size, size), (200, 180, 150)).save(path)
                own.append(path)
            files.append(own)
        state['renders'].append({'objects': [by_handle[h].name for h in handles], 'elements': [e[1] for e in elements], 'size': size,
                                 'lights': dict(state['lights']), 'hidden': sorted(n.name for n in nodes if n.isHidden), 'environment': rt.useEnvironmentMap,
                                 'props': dict(state['props'])})
        state.setdefault('baked', []).append(([by_handle[h].name for h in handles], [e[1] for e in elements], size))
        if state.get('crash_after') is not None and len(state['renders']) > state['crash_after']:
            raise RuntimeError('3ds Max crashed')
        return [files, False]
    rt.raErtBakeMany = bake_many

    def card(h, element, size, f):
        from PIL import Image
        Image.new('L', (size, size), 180).save(f)
        state['renders'].append({'card': by_handle[h].name, 'elements': [element[1]]})
        v = by_handle[h].vertices
        return [f, False, [v[:, 0].min() - 10, v[:, 1].min() - 10, v[:, 0].max() + 10, v[:, 1].max() + 10, v[:, 2].min()]]
    rt.raErtCard = card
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
            max_host = fresh_host()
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
            self.assertEqual([s[2] for s in steps], ['Preparing 2 objects', 'Wall 01', ''])
            self.assertEqual(state['baked'][0][1], ['VRayRawTotalLightingMap'], 'ambient occlusion left out: no VRayDirt')
            # one render per map size: the table (4.5 m²: 128 px), then the wall (26.8 m²: 331 px, the nearest power of two)
            self.assertEqual([(b[0], b[2]) for b in state['baked']], [(['Table'], 128), (['Wall 01'], 256)])
            self.assertEqual(state['props'], {'progressive_max_render_time': 0, 'progressive_noise_threshold': .01}, 'the limits are put back')
            self.assertEqual(state['renders'][0]['props']['progressive_max_render_time'], 3.0, 'each render is limited (Quality: Good)')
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

    def test_units_lamps_movables_in_layers_and_a_crashed_bake_goes_on(self):
        import trimesh
        F, A, B = (100, 'Floor 1'), (101, 'Flat A'), (102, 'Flat B')

        def box(size, at):
            m = trimesh.creation.box(size)
            m.apply_translation(at)
            return m
        parts = [(11, 'Wall', box([1000, 20, 300], [0, 0, 150]), [F]),            # the floor's own: shared by both flats
                 (12, 'Floor A', box([480, 480, 10], [-250, 250, -5]), [F, A]),
                 (13, 'Lamp_A', box([30, 30, 30], [-250, 250, 250]), [F, A]),
                 (14, 'Chair', box([50, 50, 90], [-200, 200, 45]), [F, A]),
                 (15, 'Floor B', box([480, 480, 10], [250, 250, -5]), [F, B]),
                 (16, 'Lamp_B', box([30, 30, 30], [250, 250, 250]), [F, B])]
        nodes = [Node(h, n, m.vertices, m.faces, g) for h, n, m, g in parts]
        lights = [{'handle': 50, 'name': 'VRayLight001', 'on': True, 'parents': [13, 101, 100], 'groups': [F, A]},
                  {'handle': 51, 'name': 'Lamp_B Light', 'on': False, 'parents': [], 'groups': [F, B]},
                  {'handle': 52, 'name': 'Fill', 'on': True, 'parents': [], 'groups': [F]},
                  {'handle': 53, 'name': 'VRaySun', 'on': True, 'parents': [], 'groups': []}]
        module, state = fake_pymxs(nodes, lights=lights)
        module.runtime.raErtHasClass = lambda name: True          # this V-Ray has VRayDirt: ambient occlusion and the shadow cards
        sys.modules['pymxs'] = module
        try:
            max_host = fresh_host()
            host = max_host.MaxHost()
            p = M.Project()
            f = p.floors[0]
            f.add('walls', [M.ObjectRef(11, 'Wall')], p)
            f.add('interiors', [M.ObjectRef(h, n) for h, n in ((12, 'Floor A'), (13, 'Lamp_A'), (15, 'Floor B'), (16, 'Lamp_B'))], p)
            f.add('movables', [M.ObjectRef(14, 'Chair')], p)
            scan = host.scan_floor(f)
            self.assertEqual([(u['id'], u['name']) for u in scan['units']], [('u1', 'Flat A'), ('u2', 'Flat B')])
            self.assertEqual({i['name']: i['unit'] for i in scan['items']}, {'Wall': None, 'Floor A': 'u1', 'Lamp_A': 'u1', 'Floor B': 'u2', 'Lamp_B': 'u2', 'Chair': 'u1'})
            self.assertEqual([(l['name'], l['light_names'], l['how'], l['unit'], l['on']) for l in scan['lamps']],
                             [('Lamp_A', ['VRayLight001'], 'child', 'u1', True), ('Lamp_B', ['Lamp_B Light'], 'name', 'u2', False)])
            self.assertTrue(scan['warnings'][0].startswith('Fill belongs to no lamp'))
            self.assertIn('1 light outside the floor', scan['warnings'][1])
            with tempfile.TemporaryDirectory() as temp:
                host.output_folder = lambda floor: temp
                state['crash_after'] = 3
                with self.assertRaises(RuntimeError):
                    host.bake_floor(f, ['light', 'ambient_occlusion', 'diffuse'], 'medium')
                self.assertEqual(state['lights'], {50: True, 51: False, 52: True, 53: True}, 'a crash still puts the lights back')
                self.assertFalse(any(n.isHidden for n in nodes))
                first = len(state['renders'])
                state['crash_after'] = None
                state['baked'] = []
                path, skipped = host.bake_floor(f, ['light', 'ambient_occlusion', 'diffuse'], 'medium')
                data = Path(path).read_bytes()
            renders = [r for r in state['renders'] if 'objects' in r]
            before, after = renders[:first], renders[first:]
            # the room of flat A without the chair; its lamps' lights off in the base light (one render per map size)
            room_a = [r for r in renders if set(r['objects']) <= {'Floor A', 'Lamp_A'} and 'VRayDiffuseFilterMap' in r['elements']]
            self.assertEqual(sorted(sum((r['objects'] for r in room_a), [])), ['Floor A', 'Lamp_A'])
            self.assertTrue(all(r['hidden'] == ['Chair'] and r['lights'] == {50: False, 51: False, 52: True, 53: True} for r in room_a))
            self.assertEqual(room_a[0]['elements'], ['VRayRawTotalLightingMap', 'VRayExtraTex', 'VRayDiffuseFilterMap'])
            chair = [r for r in after if r['objects'] == ['Chair'] and 'VRayDiffuseFilterMap' in r['elements']]
            self.assertEqual(chair[0]['hidden'], [], 'the movable is baked with the room shown')
            # went on after the crash (in the chair's render): what finished before it is not baked again
            self.assertEqual(first, 4)
            self.assertEqual([r['objects'] for r in before], [['Wall'], ['Lamp_A'], ['Floor A'], ['Chair']])
            self.assertEqual([r['objects'] for r in after if 'VRayDiffuseFilterMap' in r['elements']][:1], [['Chair']])
            self.assertFalse({'Wall', 'Floor A', 'Lamp_A'} & set(sum((r['objects'] for r in after if 'VRayDiffuseFilterMap' in r['elements']), [])))
            lamp_a = [r for r in after if r['lights'] == {50: True, 51: False, 52: False, 53: False}]
            self.assertTrue(lamp_a and all(not r['environment'] for r in lamp_a), 'a lamp alone: no sky, no other light')
            self.assertEqual(sorted(sum((r['objects'] for r in lamp_a), [])), ['Chair', 'Floor A', 'Lamp_A', 'Wall'], 'flat A and the wall it shares')
            base_size = {o: r['size'] for r in renders if 'VRayDiffuseFilterMap' in r['elements'] for o in r['objects']}
            self.assertTrue(all(r['size'] == max(64, base_size[o] // 2) for r in lamp_a for o in r['objects']), 'lamp layers at half size')
            self.assertEqual([r['card'] for r in state['renders'] if 'card' in r][-1:], ['Chair'])
            self.assertEqual((state['props'], state['lights'], rt_env(module)), ({'progressive_max_render_time': 0, 'progressive_noise_threshold': .01}, {50: True, 51: False, 52: True, 53: True}, True))
            sys.path.insert(0, str(ROOT / 'road_texture'))
            from app import ert_format as ERT
            reader = ERT.Reader(data)
            reader.verify()
            m = reader.manifest
            self.assertEqual(m['version'], 2)
            self.assertEqual([u['name'] for u in m['units']], ['Flat A', 'Flat B'])
            self.assertEqual([(l['id'], l['name'], l['objects'], l['unit']) for l in m['lamps']], [('L1', 'Lamp_A', ['Lamp_A'], 'u1'), ('L2', 'Lamp_B', ['Lamp_B'], 'u2')])
            objects = {o['name']: o for o in m['objects']}
            self.assertEqual(sorted(objects['Wall']['layers']), ['L1', 'L2'])
            self.assertEqual(sorted(objects['Floor B']['layers']), ['L2'])
            self.assertEqual(objects['Floor A']['maps']['light']['mime'], 'image/vnd.radiance')
            self.assertEqual((objects['Chair']['movable'], objects['Chair']['group'], objects['Chair']['unit']), (True, 'interiors', 'u1'))
            corners = np.array(objects['Chair']['shadow']['corners'])
            np.testing.assert_allclose(corners[:, 1], 0, atol=1e-6)                 # on the floor (y up, metres)
            np.testing.assert_allclose(corners[0], [-2.35, 0, -1.65], atol=1e-6)     # 3ds Max (x, y) -> file (x, -y)
            self.assertTrue(any('Fill belongs to no lamp' in w for w in m['warnings']))
        finally:
            sys.modules.pop('pymxs', None)

    def test_the_background_bake_writes_its_progress(self):
        from RoadAgentERT import batch

        class Host(object):
            def bake_floor(self, floor, maps, detail, report, stop, quality):
                report(0, 2, 'Flat A · Floor A')
                report(2, 2, '')
                return '/x/%s.ert' % floor.name, []
        with tempfile.TemporaryDirectory() as job:
            p = M.Project()
            p.apply_count(2)
            import json
            Path(job, 'job.json').write_text(json.dumps({'floors': [f.to_json() for f in p.floors], 'maps': ['light'], 'detail': 'low', 'quality': 'draft'}))
            state = batch.run(job, Host())
            self.assertEqual(state['state'], 'done')
            self.assertEqual(json.loads(Path(job, 'progress.json').read_text())['floors']['2']['path'], '/x/Floor 02.ert')
            Path(job, 'stop').write_text('')

            class Stopping(Host):
                def bake_floor(self, *a):
                    raise type('Cancelled', (Exception,), {})()
            self.assertEqual(batch.run(job, Stopping())['state'], 'stopped')

    def test_saved_floors_live_in_the_scene(self):
        module, state = fake_pymxs([])
        sys.modules['pymxs'] = module
        try:
            max_host = fresh_host()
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

    def test_the_background_bake_and_what_the_scene_holds(self):
        os.environ.setdefault('QT_QPA_PLATFORM', 'offscreen')
        from PySide6 import QtWidgets
        QtWidgets.QApplication.instance() or QtWidgets.QApplication([])
        from RoadAgentERT import ui

        class Host(object):
            state, sel = '', []
            progress = {}
            def renderer(self): return 'corona', 'Corona 12'
            def available_maps(self): return R.available('corona', lambda n: n.startswith('Corona_') and n not in ('Corona_Metalness', 'Corona_Opacity'))
            def scene_name(self): return 'Tower.max'
            def selection(self): return list(self.sel)
            def alive(self, ref): return ref.name
            def select(self, refs): pass
            def load_state(self): return self.state
            def save_state(self, text): self.state = text
            def batch_program(self): return 'C:/3dsmaxbatch.exe'
            def scan_floor(self, floor):
                return {'items': [{'movable': True}], 'units': [{'id': 'u1'}, {'id': 'u2'}],
                        'lamps': [{'name': 'Pendant', 'light_names': ['CoronaLight001'], 'how': 'child'}], 'warnings': ['Fill belongs to no lamp: it is baked into the base light.']}
            def start_background(self, floors, maps, detail, quality):
                self.started = (len(floors), maps, detail, quality)
                return '/job'
            def job_state(self, job): return dict(self.progress, alive=True)
            def stop_background(self, job, now=False): self.stopped = True

        host = Host()
        w = ui.ERTWindow(host)
        ground = w.project.floors[0]
        ground.add('walls', [M.ObjectRef(1, 'Wall')], w.project)
        shown = {}

        def look(dialog):
            shown['text'] = dialog.findChild(QtWidgets.QLabel, 'scanText').text()
            shown['warn'] = dialog.findChild(QtWidgets.QLabel, 'scanWarn').text()
            shown['background'] = (dialog.background.isChecked(), dialog.background.isEnabled())
            shown['metal'] = dialog.checks['metalness'].isEnabled()
            dialog.checks['light'].setChecked(True)
            dialog.quality_buttons['best'].setChecked(True)
            dialog.adjustSize()
            dialog.grab().save(os.environ.get('ERT_DIALOG_SHOT') or os.path.join(tempfile.gettempdir(), 'ert-dialog.png'))
            return QtWidgets.QDialog.Accepted
        ui.BakeDialog.exec = look
        w.bake([ground])
        self.assertIn('2 units · 1 lamp · 1 movable', shown['text'])
        self.assertIn('Pendant ← CoronaLight001 (child of it)', shown['text'])
        self.assertIn('Fill belongs to no lamp', shown['warn'])
        self.assertEqual((shown['background'], shown['metal']), ((True, True), False))
        self.assertEqual(host.started[0], 1)
        self.assertIn('light', host.started[1])
        self.assertEqual(host.started[3], 'best')
        self.assertEqual((ground.state, w.busy), ('baking', True))
        host.progress = {'state': 'running', 'floor': 1, 'done': 3, 'total': 10, 'text': 'Flat A · Sofa'}
        w.follow()
        self.assertIn('Baking 4 of 10 · Flat A · Sofa', ground.message)
        host.progress = {'state': 'done', 'floor': 1, 'floors': {'1': {'path': '/out/ground.ert'}}}
        w.follow()
        self.assertEqual((ground.state, ground.ert_path, w.busy), ('baked', '/out/ground.ert', False))
        self.assertEqual(M.Project.from_json(host.state).quality, 'best')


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
