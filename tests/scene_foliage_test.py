"""Plants imported into a 3D scene: kinds found, one plant each, every copy exactly where it stood."""
import math, sys, tempfile, unittest
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'road_texture'))
from app import scene_foliage as SF, objects as OB, native_glb as NG


def ry(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, 0, s, 0], [0, 1, 0, 0], [-s, 0, c, 0], [0, 0, 0, 1.0]])


def at(x, y, z, turn=0.0, scale=1.0):
    m = ry(turn) @ np.diag([scale, scale, scale, 1.0])
    m[:3, 3] = (x, y, z)
    return m


OAKS = [at(10, 0, 5, 0.3, 1.0), at(-20, 1.5, 30, 2.0, 1.4), at(3, 0, -12, -1.1, 0.8)]
BUSHES = [at(0, 0, 0), at(7, 0.2, 7, 1.0, 1.2)]


def forest(path):
    """A file as another program exports it: a wrapper, oaks of a trunk and a crown, bushes."""
    import trimesh
    trunk = trimesh.creation.cylinder(radius=0.3, height=4, sections=8); trunk.apply_translation([0.5, 2, 0])
    crown = trimesh.creation.icosphere(subdivisions=1, radius=2.5); crown.apply_translation([0.5, 5.5, 0])
    bush = trimesh.creation.cone(radius=1.2, height=1.5, sections=7)
    sc = trimesh.Scene()
    sc.graph.update(frame_to='RootNode', frame_from=sc.graph.base_frame, matrix=np.eye(4))
    for i, m in enumerate(OAKS):
        sc.graph.update(frame_to=f'Oak.{i:03d}', frame_from='RootNode', matrix=m)
        sc.add_geometry(trunk, geom_name='trunk', node_name=f'Oak.{i:03d}_trunk', parent_node_name=f'Oak.{i:03d}')
        sc.add_geometry(crown, geom_name='crown', node_name=f'Oak.{i:03d}_crown', parent_node_name=f'Oak.{i:03d}')
    for i, m in enumerate(BUSHES):
        sc.add_geometry(bush, geom_name='bush', node_name=f'Bush_{i + 1}', parent_node_name='RootNode', transform=m)
    Path(path).write_bytes(sc.export(file_type='glb'))
    return {'trunk': trunk, 'crown': crown, 'bush': bush}


def world_vertices(meshes, names, matrix):
    v = np.vstack([meshes[n].vertices for n in names])
    return (np.c_[v, np.ones(len(v))] @ matrix.T)[:, :3]


def drawn(parts, instance):
    """Where the 3D tab's field draws a copy: Ry(turn) * scale * vertex + position."""
    x, y, z, turn, s = instance
    v = np.vstack([p['pos'] for p in parts])
    return (np.c_[v * s, np.ones(len(v))] @ ry(turn).T)[:, :3] + (x, y, z)


class FoliageImportTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.dir = Path(self.tmp.name)
        self.src = self.dir / 'forest.glb'; self.meshes = forest(self.src)

    def tearDown(self):
        self.tmp.cleanup()

    def test_kinds_are_found_through_the_wrapper(self):
        d, b = NG.read(self.src)
        kinds = SF.find_plants(d, b)
        self.assertEqual(sorted((k['name'], len(k['worlds'])) for k in kinds), [('Bush', 2), ('Oak', 3)])
        oak = next(k for k in kinds if k['name'] == 'Oak')
        self.assertEqual(len(oak['nodes']), 2)                          # trunk and crown stay one plant

    def test_every_copy_is_drawn_where_it_stood(self):
        for scale, origin in [(1.0, [0, 0, 0]), (0.5, [3.0, -1.0, 2.0])]:
            objects = self.dir / f'objects-{scale}'; objects.mkdir()
            groups, plants = SF.import_foliage(self.src, '.glb', scale, origin, objects, 'scene1', 'forest.glb', self.dir)
            self.assertEqual(len(groups), 2)
            for g in groups:
                meta = next(p for p in plants if p['id'] == g['object_id'])
                self.assertTrue(meta['foliage'])
                parts = OB.load_saved(objects / g['object_id'])
                lo = np.vstack([p['pos'] for p in parts]).min(0)
                self.assertAlmostEqual(lo[1], 0, places=5)               # base at 0, as every plant
                names, mats = (['trunk', 'crown'], OAKS) if g['name'] == 'Oak' else (['bush'], BUSHES)
                self.assertEqual(len(g['instances']), len(mats))
                self.assertEqual(g['approximated'], 0)
                for m, inst in zip(mats, g['instances']):
                    want = world_vertices(self.meshes, names, m) * scale - origin
                    got = drawn(parts, inst)
                    # the same points (the plant's parts may list them in another order)
                    np.testing.assert_allclose(np.sort(got, axis=0), np.sort(want, axis=0), atol=2e-3)

    def test_a_tilted_copy_is_stood_upright_and_counted(self):
        tilt = at(0, 0, 0); tilt[:3, :3] = np.array([[1, 0, 0], [0, math.cos(.3), -math.sin(.3)], [0, math.sin(.3), math.cos(.3)]])
        v, approx = SF.pose(tilt, [0, 0, 0], 1.0, [0, 0, 0])
        self.assertTrue(approx)
        v, approx = SF.pose(at(1, 2, 3, 0.7, 2.0), [0, 0, 0], 1.0, [0, 0, 0])
        self.assertFalse(approx)
        self.assertAlmostEqual(v[3], 0.7); self.assertAlmostEqual(v[4], 2.0)

    def test_copy_numbers_are_dropped_from_names(self):
        for raw, want in [('Oak.003', 'Oak'), ('oak_12', 'oak'), ('Pine Tree 2', 'Pine Tree'), ('', 'Plant'), ('42', 'Plant')]:
            self.assertEqual(SF.plant_name(raw), want)


class EndpointTests(unittest.TestCase):
    def test_import_hide_and_remove_plants_in_a_scene(self):
        import threading, time
        from fastapi import FastAPI
        from fastapi.testclient import TestClient
        from app import imported_scene as IS, scene_plants as SP, model_uploads as MU
        with tempfile.TemporaryDirectory() as tmp:
            work = Path(tmp); objects = work / 'objects'; objects.mkdir()
            meta = lambda oid: __import__('json').loads((objects / oid / 'meta.json').read_text()) if (objects / oid / 'meta.json').exists() else None
            app = FastAPI(); MU.register(app, work); IS.register(app, work, objects, threading.RLock(), meta)

            class Mem:
                def image(self, rec): return None
            SP.register(app, work, Mem(), meta, lambda raw: None)
            c = TestClient(app)
            scene = c.post('/api/imported-scenes', json={'name': 'Park'}).json()
            src = work / 'forest.glb'; forest(src); data = src.read_bytes()
            up = c.post('/api/model-uploads', json={'name': 'forest.glb', 'size': len(data)})
            self.assertEqual(up.status_code, 200, up.text); uid = up.json()['id']
            r = c.put(f'/api/model-uploads/{uid}', params={'offset': 0}, content=data)
            self.assertIn(r.status_code, (200, 204), r.text)
            job = c.post(f"/api/imported-scenes/{scene['id']}/imports/start", data={'upload_id': uid, 'role': 'foliage', 'scale': '1'}).json()
            for _ in range(200):
                job = c.get(f"/api/imported-scenes/{scene['id']}/imports/jobs/{job['id']}").json()
                if job['state'] != 'running': break
                time.sleep(0.05)
            self.assertEqual(job['state'], 'ready', job.get('message'))
            res = job['result']
            self.assertEqual(sorted((g['name'], g['count']) for g in res['groups']), [('Bush', 2), ('Oak', 3)])
            self.assertNotIn('instances', res['scene']['foliage'][0])     # the reply lists groups, not every copy
            plants = c.get(f"/api/imported-scenes/{scene['id']}/plants").json()
            self.assertEqual(plants['copies'], 5)
            self.assertTrue(all(o['stride'] == 5 for o in plants['objects']))
            doc = res['scene']; oak = next(g for g in doc['foliage'] if g['name'] == 'Oak')
            doc = c.post(f"/api/imported-scenes/{scene['id']}/foliage/{oak['id']}", json={'revision': doc['revision'], 'visible': False}).json()
            self.assertEqual(c.get(f"/api/imported-scenes/{scene['id']}/plants").json()['copies'], 2)
            doc = c.post(f"/api/imported-scenes/{scene['id']}/foliage/{oak['id']}", json={'revision': doc['revision'], 'remove': True}).json()
            self.assertEqual([g['name'] for g in doc['foliage']], ['Bush'])
            self.assertEqual(c.post(f"/api/imported-scenes/{scene['id']}/foliage/{oak['id']}", json={'revision': doc['revision'] - 1}).status_code, 409)


if __name__ == '__main__':
    unittest.main()
