"""Plants: leaf cut-outs kept at import, levels of detail stored with the object, and plants
placed on an imported scene's plan turned into copies in the scene's metres."""
import base64, io, json, math, struct, tempfile, unittest
from pathlib import Path
import numpy as np
from phase0_smoke import RestoredBaseline


def tree_glb(cards=40):
    """A small test tree: a trunk and alpha-cut leaf cards."""
    import trimesh
    from PIL import Image, ImageDraw
    leaf = Image.new('RGBA', (32, 32), (0, 0, 0, 0)); ImageDraw.Draw(leaf).ellipse([4, 8, 28, 24], fill=(60, 150, 50, 255))
    trunk = trimesh.creation.cylinder(radius=.2, height=4, sections=8); trunk.apply_translation([0, 0, 2])
    trunk.apply_transform(trimesh.transformations.rotation_matrix(-math.pi / 2, [1, 0, 0]))
    trunk.visual = trimesh.visual.TextureVisuals(material=trimesh.visual.material.PBRMaterial(baseColorFactor=[110, 80, 50, 255], metallicFactor=0.0))
    rng, V, F, UV = np.random.default_rng(1), [], [], []
    for i in range(cards):
        c = rng.normal(size=3); c = c / np.linalg.norm(c) * 1.5 + [0, 4.5, 0]
        q = [c + [-.3, -.3, 0], c + [.3, -.3, 0], c + [.3, .3, 0], c + [-.3, .3, 0]]
        b = len(V); V += q; UV += [[0, 0], [1, 0], [1, 1], [0, 1]]; F += [[b, b + 1, b + 2], [b, b + 2, b + 3]]
    leaves = trimesh.Trimesh(np.array(V), np.array(F), process=False)
    leaves.visual = trimesh.visual.TextureVisuals(uv=np.array(UV, float), material=trimesh.visual.material.PBRMaterial(
        baseColorTexture=leaf, alphaMode='MASK', alphaCutoff=.5, doubleSided=True, metallicFactor=0.0))
    scene = trimesh.Scene(); scene.add_geometry(trunk, node_name='Trunk'); scene.add_geometry(leaves, node_name='Leaves')
    out = io.BytesIO(); scene.export(out, file_type='glb'); return out.getvalue()


def glb_json(data):
    n = struct.unpack('<I', data[12:16])[0]
    return json.loads(data[20:20 + n])


def png(w=64, h=64):
    from PIL import Image
    out = io.BytesIO(); Image.new('RGBA', (w, h), (40, 120, 40, 255)).save(out, 'PNG'); return out.getvalue()


def b64(faces):
    return base64.b64encode(np.asarray(faces, '<u4').reshape(-1).tobytes()).decode()


class PlantLODTests(RestoredBaseline):
    def import_tree(self, foliage='1'):
        r = self.client.post('/api/objects/import', files={'file': ('tree.glb', tree_glb(), 'model/gltf-binary')}, data={'foliage': foliage})
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def lod_payload(self, oid):
        from app import objects as OB
        parts = OB.load_saved(Path(self.temporary.name) / 'objects' / oid)
        levels = [{'ratio': 1, 'parts': [{'part': k, 'indices': b64(p['faces'])} for k, p in enumerate(parts)]},
                  {'ratio': .5, 'parts': [{'part': k, 'indices': b64(p['faces'][:max(1, len(p['faces']) // 2)])} for k, p in enumerate(parts)]}]
        return parts, {'levels': levels, 'distances': [30, 80, 1500],
                       'impostor': {'frames': 8, 'elevations': [0, .7], 'cols': 4, 'rows': 4, 'tile': 16, 'radius': 3, 'center': [0, 3, 0], 'alphaTest': .4}}

    def save_lod(self, oid, payload, atlas=None):
        return self.client.post(f'/api/objects/{oid}/foliage-lod', files={'atlas': ('impostor.png', atlas or png(), 'image/png'),
                                                                          'data': ('lod.json', json.dumps(payload).encode(), 'application/json')})

    def test_plant_import_keeps_its_leaf_cutout_and_objects_do_not(self):
        plant = self.import_tree()
        folder = Path(self.temporary.name) / 'objects' / plant['id']
        meta = json.loads((folder / 'parts.json').read_text())
        self.assertEqual([m.get('alpha_cutout', False) for m in meta if m['image']], [True])
        from app import objects as OB
        leaves = [p for p in OB.load_saved(folder) if p['image'] is not None]
        self.assertEqual(leaves[0]['image'].mode, 'RGBA')
        source = self.client.get(f"/api/objects/{plant['id']}/foliage/source.glb")
        self.assertEqual(source.status_code, 200)
        doc = glb_json(source.content)
        self.assertEqual(sorted(n['name'] for n in doc['nodes']), ['part_0', 'part_1'])
        self.assertIn('MASK', [m.get('alphaMode') for m in doc['materials']], 'the leaves stay cut out')
        thing = self.import_tree(foliage='')
        meta = json.loads((Path(self.temporary.name) / 'objects' / thing['id'] / 'parts.json').read_text())
        self.assertFalse(any(m.get('alpha_cutout') for m in meta), 'an object keeps opaque textures as before')

    def test_levels_are_stored_with_the_plant_and_served_as_one_file(self):
        plant = self.import_tree()
        parts, payload = self.lod_payload(plant['id'])
        r = self.save_lod(plant['id'], payload)
        self.assertEqual(r.status_code, 200, r.text)
        lod = r.json()['lod']
        self.assertEqual([l['triangles'] for l in lod['levels']], [sum(len(p['faces']) for p in parts), sum(max(1, len(p['faces']) // 2) for p in parts)])
        self.assertEqual(lod['distances'], [30, 80, 1500])
        self.assertEqual(self.client.get('/api/objects').json()['objects'][-1]['lod']['revision'], lod['revision'])
        doc = glb_json(self.client.get(f"/api/objects/{plant['id']}/foliage-lod.glb").content)
        names = sorted(n['name'] for n in doc['nodes'])
        self.assertEqual(names, ['Impostor', 'LOD0_part_0', 'LOD0_part_1', 'LOD1_part_0', 'LOD1_part_1'])
        # a level keeps only the vertices it uses
        sizes = {n['name']: doc['accessors'][doc['meshes'][n['mesh']]['primitives'][0]['attributes']['POSITION']]['count'] for n in doc['nodes']}
        self.assertLess(sizes['LOD1_part_1'], sizes['LOD0_part_1'])
        moved = self.client.post(f"/api/objects/{plant['id']}/foliage-lod/distances", json={'distances': [20, 60, 900]})
        self.assertEqual(moved.json()['lod']['distances'], [20, 60, 900])
        gone = self.client.delete(f"/api/objects/{plant['id']}/foliage-lod")
        self.assertNotIn('lod', gone.json())
        self.assertEqual(self.client.get(f"/api/objects/{plant['id']}/foliage-lod.glb").status_code, 404)

    def test_bad_levels_are_refused_and_nothing_is_stored(self):
        plant = self.import_tree()
        parts, payload = self.lod_payload(plant['id'])
        bad = json.loads(json.dumps(payload)); bad['levels'][1]['parts'][0]['indices'] = b64([[0, 1, 10 ** 6]])
        self.assertEqual(self.save_lod(plant['id'], bad).status_code, 400)
        bad = json.loads(json.dumps(payload)); bad['distances'] = [30, 20, 1500]
        self.assertEqual(self.save_lod(plant['id'], bad).status_code, 400)
        bad = json.loads(json.dumps(payload)); bad['levels'][0]['parts'][0]['part'] = 9
        self.assertEqual(self.save_lod(plant['id'], bad).status_code, 400)
        self.assertEqual(self.save_lod(plant['id'], payload, atlas=b'not a png').status_code, 400)
        self.assertNotIn('lod', [o for o in self.client.get('/api/objects').json()['objects'] if o['id'] == plant['id']][0])


class ScenePlanTests(unittest.TestCase):
    def test_a_grown_plan_moves_every_saved_point_by_the_same_pixels(self):
        import sys
        sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'road_texture'))
        from app.scene_plants import shift
        moved = shift([{'cx': 10, 'cy': 20, 'path': [[1, 2], [3, 4]], 'lines': [[[5, 6], [7, 8]]], 'items': [{'x': 1, 'y': 1}]}], 5, -2)[0]
        self.assertEqual((moved['cx'], moved['cy']), (15, 18))
        self.assertEqual(moved['path'], [[6, 0], [8, 2]])
        self.assertEqual(moved['lines'], [[[10, 4], [12, 6]]])
        self.assertEqual(moved['items'][0], {'x': 6, 'y': -1})

    def test_copies_are_in_the_scenes_metres_turned_as_the_3d_model(self):
        import sys
        sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'road_texture'))
        from app.scene_plants import copies
        meta = {'name': 'tree', 'width_m': 2, 'depth_m': 2, 'height_m': 5, 'scale': 1.5, 'turn': 1}
        scatter = {'objects': {'abc': {'meta': meta}}, 'packages': {},
                   'placements': [{'object': 'abc', 'cx': 100, 'cy': 50, 'angle': 0, 'nx': 2, 'ny': 1, 'gap_x': 1, 'gap_y': 0}]}
        out, problems = copies(scatter, {'x0': -40, 'z0': 10, 'mpp': .5, 'width': 400, 'height': 300})
        self.assertEqual(problems, [])
        values = np.array(out['abc']).reshape(-1, 4)
        self.assertEqual(len(values), 2)
        np.testing.assert_allclose(values[:, 1], 10 + 50 * .5)                       # z: the row's centre
        np.testing.assert_allclose(values[:, 0].mean(), -40 + 100 * .5)               # x: centred on the placement
        self.assertAlmostEqual(abs(values[1, 0] - values[0, 0]), 2 * 1.5 + 1)        # the copies' widths and the gap
        np.testing.assert_allclose(values[:, 2], -math.pi / 2)                        # its quarter turn, as model3d
        np.testing.assert_allclose(values[:, 3], 1.5)


class ScenePlanAPITests(RestoredBaseline):
    def test_the_plan_is_a_mask_with_no_road_and_its_placements_become_plants(self):
        from PIL import Image
        r = self.client.post('/api/imported-scenes', json={'name': 'Park'}); self.assertEqual(r.status_code, 200, r.text)
        sid = r.json()['id']
        picture = io.BytesIO(); Image.new('RGB', (200, 100), (90, 90, 90)).save(picture, 'JPEG')
        frame = {'x0': -50, 'z0': -25, 'mpp': .5, 'width': 200, 'height': 100}
        made = self.client.post('/api/scene-plans', data={'scene': sid, 'frame': json.dumps(frame), 'name': 'Park'},
                                files={'picture': ('plan.jpg', picture.getvalue(), 'image/jpeg')})
        self.assertEqual(made.status_code, 200, made.text)
        plan = made.json()
        self.assertEqual((plan['width'], plan['height'], plan['road_px']), (200, 100, 0))
        self.assertEqual(self.client.get(plan['picture_url']).status_code, 200)
        plant = self.client.post('/api/objects/import', files={'file': ('tree.glb', tree_glb(8), 'model/gltf-binary')}, data={'foliage': '1'}).json()
        saved = self.client.post('/api/scatter', json={'mask': plan['id'], 'placements': [
            {'object': plant['id'], 'cx': 100, 'cy': 50, 'angle': 0, 'nx': 3, 'ny': 2, 'gap_x': 1, 'gap_y': 1, 'foliage': True,
             'jitter': {'seed': 5, 'scale': [.8, 1.2], 'rotate': [0, 360], 'offset': [0, 0], 'overlap': True}}]})
        self.assertEqual(saved.status_code, 200, saved.text)
        plants = self.client.get(f'/api/imported-scenes/{sid}/plants').json()
        self.assertEqual(plants['copies'], 6)
        values = np.array(plants['objects'][0]['instances']).reshape(-1, 4)
        self.assertTrue(np.all(np.abs(values[:, 0]) < 20) and np.all(np.abs(values[:, 1]) < 20), 'round the plan centre (0, 0)')
        self.assertTrue(np.all((values[:, 3] >= .8 - 1e-6) & (values[:, 3] <= 1.2 + 1e-6)), 'the random scale')
        # the same frame again: the same plan; a grown one: a new plan, the placements moved with it
        again = self.client.post('/api/scene-plans', data={'scene': sid, 'frame': json.dumps(frame)},
                                 files={'picture': ('plan.jpg', picture.getvalue(), 'image/jpeg')}).json()
        self.assertEqual(again['id'], plan['id'])
        grown = self.client.post('/api/scene-plans', data={'scene': sid, 'frame': json.dumps({**frame, 'x0': -60, 'width': 220})},
                                 files={'picture': ('plan.jpg', picture.getvalue(), 'image/jpeg')}).json()
        self.assertNotEqual(grown['id'], plan['id'])
        moved = self.client.get(f'/api/imported-scenes/{sid}/plants').json()
        np.testing.assert_allclose(np.array(moved['objects'][0]['instances']).reshape(-1, 4), values, atol=1e-3)
        # copies scattered on islands of a material slot: kept as laid, each with its own turn and scale
        surface = {'object': plant['id'], 'cx': 100, 'cy': 50, 'angle': 0, 'nx': 1, 'ny': 1, 'gap_x': 0, 'gap_y': 0, 'foliage': True,
                   'surface': {'slot': 'abc', 'slot_name': 'Grass', 'islands': [1], 'spacing_m': 3, 'seed': 4, 'scale': [.9, 1.1], 'rotate': [0, 360]},
                   'items': [{'id': '1-1', 'object': plant['id'], 'x': 20, 'y': 30, 'a': 90, 's': 1.5}, {'id': '1-2', 'object': plant['id'], 'x': 40, 'y': 30, 'a': 0, 's': .5}]}
        saved = self.client.post('/api/scatter', json={'mask': grown['id'], 'placements': [surface]}).json()
        self.assertEqual(saved['count'], 1)
        kept = self.client.get('/api/scatter?mask=' + grown['id']).json()['placements'][0]
        self.assertEqual((kept['surface']['slot_name'], len(kept['items'])), ('Grass', 2))
        scattered = np.array(self.client.get(f'/api/imported-scenes/{sid}/plants').json()['objects'][0]['instances']).reshape(-1, 4)
        np.testing.assert_allclose(scattered[:, :2], [[-60 + 20 * .5, -25 + 30 * .5], [-60 + 40 * .5, -25 + 30 * .5]])
        np.testing.assert_allclose(scattered[:, 2], [-math.pi / 2, 0], atol=1e-4)
        np.testing.assert_allclose(scattered[:, 3], [1.5, .5])
        bad = self.client.post('/api/scene-plans', data={'scene': sid, 'frame': json.dumps({**frame, 'mpp': 0})},
                               files={'picture': ('plan.jpg', picture.getvalue(), 'image/jpeg')})
        self.assertEqual(bad.status_code, 400)


if __name__ == '__main__':
    unittest.main()
