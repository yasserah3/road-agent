"""Baked ERT: the .ert format, checking a file against a building, and keeping it per floor."""
import json
import unittest
from pathlib import Path

import numpy as np

from ert_samples import sample_ert, ERT
from phase0_smoke import RestoredBaseline
from building_floors_import_test import tower


def box(name, size, at, group='walls'):
    import trimesh
    b = trimesh.creation.box(size)
    b.apply_translation(at)
    return (name, group, np.asarray(b.vertices), np.asarray(b.faces))


def turn(degrees, scale=1.0, offset=(0, 0, 0)):
    a = np.radians(degrees)
    m = np.eye(4)
    m[:3, :3] = scale * np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]])
    m[:3, 3] = offset
    return m


class Format(unittest.TestCase):
    def sample(self):
        return sample_ert([box('Wall 01', [4, 3, .2], [0, 1.5, 0]), box('Sofa.002', [2, .5, 1], [1, .25, 1], 'interiors')], {'number': 2, 'name': 'First floor'}, maps=('lighting', 'ambient_occlusion'), size=64)

    def test_round_trip_keeps_names_groups_geometry_and_maps(self):
        data = self.sample()
        r = ERT.Reader(data)
        self.assertTrue(r.verify())
        m = r.manifest
        self.assertEqual((m['format'], m['version'], m['floor']), ('ert', 1, {'number': 2, 'name': 'First floor'}))
        self.assertEqual([o['name'] for o in m['objects']], ['Wall 01', 'Sofa.002'])
        self.assertEqual([o['group'] for o in m['objects']], ['walls', 'interiors'])
        self.assertEqual(m['maps'], ['lighting', 'ambient_occlusion'])
        wall = m['objects'][0]
        self.assertEqual(wall['triangles'], 12)
        positions, uvs = r.geometry(wall)
        self.assertEqual((len(positions), len(uvs)), (108, 72))
        self.assertAlmostEqual(wall['area_m2'], 2 * (4 * 3 + 4 * .2 + 3 * .2), places=3)
        self.assertEqual(wall['bounds'], [[-2, 0, -.1], [2, 3, .1]])
        image = r.image(wall, 'lighting')
        self.assertTrue(image.startswith(b'\x89PNG'))
        self.assertEqual((wall['maps']['lighting']['width'], wall['maps']['lighting']['height']), (64, 64))
        self.assertEqual(len(data) % 8, 0)

    def test_damage_is_found(self):
        data = bytearray(self.sample())
        with self.assertRaises(ERT.ERTError):
            ERT.Reader(bytes(data[:-8]))                          # cut short
        bad = bytearray(data); bad[70] ^= 1                        # the object list
        with self.assertRaises(ERT.ERTError):
            ERT.Reader(bytes(bad))
        bad = bytearray(data); bad[-40] ^= 1                       # a map's bytes
        with self.assertRaises(ERT.ERTError):
            ERT.Reader(bytes(bad)).verify()
        bad = bytearray(data); bad[8] = 9                          # a newer version
        with self.assertRaisesRegex(ERT.ERTError, 'version 9'):
            ERT.Reader(bytes(bad))
        with self.assertRaisesRegex(ERT.ERTError, 'not an .ert'):
            ERT.Reader(b'GLB.' + bytes(100))

    def test_name_key_is_threes(self):
        self.assertEqual(ERT.name_key('Wall 01 [a].b:c/d'), 'Wall_01_abcd')

    def test_plugin_copy_is_identical(self):
        root = Path(__file__).resolve().parents[1]
        self.assertEqual((root / 'plugins/3dsmax/RoadAgentERT.bundle/Contents/scripts/RoadAgentERT/ert_format.py').read_bytes(), (root / 'road_texture/app/ert_format.py').read_bytes())


class Placing(unittest.TestCase):
    """The file's coordinates (3ds Max's) are found in the building's: offset, unit scale, a turn."""

    def building(self):
        parts = [box('Wall_A', [6, 3, .2], [0, 1.5, -3]), box('Wall_B', [.2, 3, 6], [3, 1.5, 0]), box('Table', [1.2, .75, .7], [-1, .375, 1], 'interiors'), box('Lamp', [.3, 1.6, .3], [2, .8, 2], 'interiors')]
        meshes = [{'name': n, 'index': i, 'primitives': [{'positions': p, 'indices': f}]} for i, (n, g, p, f) in enumerate(parts)]
        return parts, meshes

    def report(self, to_file, parts=None, floor=None):
        from app import baked_ert as BE
        own, meshes = self.building()
        data = sample_ert(parts or own, {'number': 1, 'name': 'Ground'}, to_file=to_file, size=32)
        reader = ERT.Reader(data)
        return BE.check(reader.manifest, reader, meshes, floor or {'number': 1, 'elevation_m': 0, 'height_m': 3}, [])

    def test_offset_centimetres_and_a_quarter_turn(self):
        to_file = turn(90, 100, (1500, 0, -820))
        r = self.report(to_file)
        self.assertEqual((r['objects'], r['matched'], r['changed'], r['missing']), (4, 4, [], []))
        placement = np.asarray(r['placement']).reshape(4, 4).T
        self.assertTrue(np.allclose(placement @ to_file, np.eye(4), atol=1e-4))
        self.assertAlmostEqual(r['scale'], .01)

    def test_mirrored_axis(self):
        r = self.report(np.diag([-1, 1, 1, 1]) @ turn(0, 1, (5, 0, 5)))
        self.assertEqual(r['matched'], 4)

    def test_changed_missing_and_other_floor(self):
        own, _ = self.building()
        parts = [own[0], box('Wall_B', [.2, 3, 4], [3, 1.5, 0]), own[2], box('Ghost', [1, 1, 1], [0, 0, 0]), box('Lamp', [.3, 1.6, .3], [2, 6.8, 2], 'interiors')]
        r = self.report(turn(0), parts)
        self.assertEqual(r['matched'], 2)
        self.assertEqual(r['missing'], ['Ghost'])
        self.assertIn('Wall_B', r['changed'])
        self.assertIn('Lamp', r['changed'])

    def test_nothing_in_the_building_is_refused(self):
        with self.assertRaisesRegex(ERT.ERTError, 'None of the 1 objects'):
            self.report(turn(0), [box('Elsewhere', [1, 1, 1], [0, 0, 0])])


class BakedFloors(RestoredBaseline):
    def building(self):
        sid = self.client.post('/api/imported-scenes', json={'name': 'Baked'}).json()['id']
        st = self.client.post(f'/api/imported-scenes/{sid}/imports', data={'role': 'building'}, files={'file': ('tower.glb', tower(), 'model/gltf-binary')}).json()
        top = st['tree'][0]
        r = self.client.post(f"/api/imported-scenes/{sid}/imports/{st['id']}/apply-buildings", json={'revision': st['revision'], 'buildings': [{'name': 'Tower', 'part_ids': top['parts'], 'floors': {'mode': 'manual', 'count': 3, 'height_m': 3}, 'parallax': False}]})
        self.assertEqual(r.status_code, 200, r.text)
        doc = r.json()
        return sid, doc, doc['items'][-1]['object_id']

    def file(self, floor=1, names=('Level_1_slab', 'Level_1_wall'), turned=True):
        import trimesh
        scene = trimesh.load(trimesh.util.wrap_as_stream(tower()), file_type='glb', force='scene')
        meshes = []
        for node in names:
            transform, geometry = scene.graph[node]
            mesh = scene.geometry[geometry]
            positions = (np.column_stack([mesh.vertices, np.ones(len(mesh.vertices))]) @ np.asarray(transform).T)[:, :3]
            meshes.append((node, 'walls', positions, np.asarray(mesh.faces)))
        return sample_ert(meshes, {'number': floor, 'name': 'Level %d' % floor}, to_file=turn(-90, 100, (300, 0, 120)) if turned else None, size=32)

    def test_upload_check_list_download_and_remove(self):
        sid, doc, oid = self.building()
        floors = self.client.get(f'/api/objects/{oid}/baked-ert').json()['floors']
        self.assertEqual([(f['number'], f['baked']) for f in floors], [(1, None), (2, None), (3, None)])
        data = self.file()
        r = self.client.post(f'/api/objects/{oid}/baked-ert/1', content=data, headers={'x-file-name': 'level%201.ert'})
        self.assertEqual(r.status_code, 200, r.text)
        baked = r.json()
        self.assertEqual((baked['report']['matched'], baked['report']['objects'], baked['source_name'], baked['maps']), (2, 2, 'level 1.ert', ['lighting']))
        self.assertEqual(baked['report']['other_floor'], [])
        self.assertAlmostEqual(baked['report']['scale'], .01)
        listed = self.client.get(f'/api/objects/{oid}/baked-ert').json()['floors']
        self.assertEqual(listed[0]['baked']['hash'], baked['hash'])
        got = self.client.get(f"/api/objects/{oid}/baked-ert/1/file?hash={baked['hash']}")
        self.assertEqual((got.status_code, got.content), (200, data))
        self.assertIn('immutable', got.headers['cache-control'])
        self.assertEqual(self.client.get(f'/api/objects/{oid}/baked-ert/1/file?hash=0').status_code, 409)
        folder = Path(self.temporary.name) / 'baked-ert' / oid
        self.assertEqual(len(list(folder.glob('*.ert'))), 1)
        # the same floor again replaces its file
        again = self.client.post(f'/api/objects/{oid}/baked-ert/1', content=self.file(turned=False))
        self.assertEqual(again.status_code, 200, again.text)
        self.assertEqual(len(list(folder.glob('*.ert'))), 1)
        # objects of another floor are named in the report
        other = self.client.post(f'/api/objects/{oid}/baked-ert/2', content=self.file(1)).json()
        self.assertEqual(sorted(other['report']['other_floor']), ['Level_1_slab', 'Level_1_wall'])
        self.assertEqual(self.client.post(f'/api/objects/{oid}/baked-ert/2/delete').json(), {'removed': True})
        self.assertIsNone(self.client.get(f'/api/objects/{oid}/baked-ert').json()['floors'][1]['baked'])

    def test_brightness_is_kept_with_the_floor_and_its_next_bake(self):
        sid, doc, oid = self.building()
        self.assertEqual(self.client.post(f'/api/objects/{oid}/baked-ert/1/brightness', json={'exposure': .5}).status_code, 404)
        self.client.post(f'/api/objects/{oid}/baked-ert/1', content=self.file())
        r = self.client.post(f'/api/objects/{oid}/baked-ert/1/brightness', json={'exposure': -1.25})
        self.assertEqual((r.status_code, r.json()['exposure']), (200, -1.25))
        self.assertEqual(self.client.post(f'/api/objects/{oid}/baked-ert/1/brightness', json={'exposure': 9}).status_code, 400)
        self.assertEqual(self.client.get(f'/api/objects/{oid}/baked-ert').json()['floors'][0]['baked']['exposure'], -1.25)
        again = self.client.post(f'/api/objects/{oid}/baked-ert/1', content=self.file(turned=False)).json()
        self.assertEqual(again['exposure'], -1.25, 'a new bake of the floor keeps the brightness')

    def test_bad_files_are_refused_and_nothing_is_kept(self):
        sid, doc, oid = self.building()
        r = self.client.post(f'/api/objects/{oid}/baked-ert/1', content=b'not a bake')
        self.assertEqual(r.status_code, 400)
        self.assertIn('not an .ert', r.json()['detail'])
        r = self.client.post(f'/api/objects/{oid}/baked-ert/1', content=sample_ert([box('Nowhere', [1, 1, 1], [0, 0, 0])], {'number': 1}, size=16))
        self.assertEqual(r.status_code, 400)
        self.assertIn('Object names must be the same', r.json()['detail'])
        self.assertEqual(self.client.post(f'/api/objects/{oid}/baked-ert/9', content=self.file()).status_code, 404)
        self.assertFalse((Path(self.temporary.name) / 'baked-ert' / oid).exists())

    def test_deleting_the_scene_deletes_its_baked_files(self):
        sid, doc, oid = self.building()
        self.assertEqual(self.client.post(f'/api/objects/{oid}/baked-ert/1', content=self.file()).status_code, 200)
        folder = Path(self.temporary.name) / 'baked-ert' / oid
        self.assertTrue(folder.is_dir())
        r = self.client.post(f'/api/imported-scenes/{sid}/delete', json={'revision': doc['revision'], 'delete_files': True})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertFalse(folder.exists())

    def test_cleanup_removes_baked_files_of_buildings_that_are_gone(self):
        from app import cleanup
        work = Path(self.temporary.name)
        lost = work / 'baked-ert' / 'abcdefabcdef'
        lost.mkdir(parents=True)
        (lost / 'index.json').write_text(json.dumps({'floors': {}}))
        items = cleanup.plan(work, work / 'objects', now=__import__('time').time() + 3600)
        self.assertIn(lost, [i['path'] for i in items if i['category'] == 'baked_light'])


if __name__ == '__main__':
    unittest.main()
