"""Layout bake: vectorized top-down rasterizer, one parallax texture and the surface built from it."""
import importlib.util
import io
import json
import os
from pathlib import Path
import sys
import tempfile
import time
import unittest
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'road_texture'))
from app import layout_geometry as LG, model3d as M3, native_glb as NG


def reference(xz, heights, faces, shape, sample):
    """Brute force: every pixel centre against every triangle, keeping the highest."""
    h, w = shape
    zbuffer = np.full(shape, -np.inf)
    colour = np.zeros((h, w, 4), np.uint8)
    for face in faces:
        a, b, c = xz[face]
        den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-10:
            continue
        for y in range(h):
            for x in range(w):
                u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / den
                v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / den
                t = 1 - u - v
                if min(u, v, t) < -1e-5:
                    continue
                z = u * heights[face[0]] + v * heights[face[1]] + t * heights[face[2]]
                rgba = sample(np.asarray([face]), np.array([u]), np.array([v]), np.array([t]))[0]
                if rgba[3] > 16 and z > zbuffer[y, x]:
                    zbuffer[y, x] = z
                    colour[y, x] = rgba
    return zbuffer, colour


class RasterizerTests(unittest.TestCase):
    def test_vectorized_tiers_match_brute_force_including_large_triangles_and_cutouts(self):
        rng = np.random.default_rng(5)
        w, h = 48, 40
        # Small, medium and screen-sized triangles at random heights, overlapping.
        centres = rng.uniform(0, [w - 1, h - 1], (60, 2))
        sizes = rng.choice([1.5, 5, 12, 26, 60], 60)
        xz = np.concatenate([centres[:, None] + rng.uniform(-1, 1, (60, 3, 2)) * sizes[:, None, None]]).reshape(-1, 2)
        heights = rng.uniform(0, 5, len(xz))
        faces = np.arange(len(xz)).reshape(-1, 3)
        uvs = rng.uniform(0, 1, (len(xz), 2))
        texture = rng.integers(0, 256, (8, 8, 4), dtype=np.uint8)
        texture[..., 3][texture[..., 3] < 60] = 0                      # transparent cut-outs
        part = {'colour': [1, 1, 1, 1], 'image': Image.fromarray(texture, 'RGBA'), 'uv': uvs}
        sample, cutout = LG._sampler(part, Path('a.glb'))
        self.assertTrue(cutout)
        expected_z, expected_c = reference(xz, heights, faces, (h, w), sample)
        zbuffer = np.full((h, w), -np.inf, dtype=np.float32)
        colour = np.zeros((h, w, 4), np.uint8)
        tri = xz[faces]
        extent = np.maximum(np.ceil(tri[:, :, 0].max(1)) - np.floor(tri[:, :, 0].min(1)), np.ceil(tri[:, :, 1].max(1)) - np.floor(tri[:, :, 1].min(1))) + 1
        remaining = np.ones(len(faces), bool)
        for window in LG.TIERS:
            ids = np.nonzero(remaining & (extent <= window))[0]
            remaining[ids] = False
            LG._rasterize_batch(xz, heights, faces, ids, window, zbuffer, colour, sample, cutout)
        self.assertTrue(remaining.any(), 'the fixture includes triangles drawn one by one')
        for i in np.nonzero(remaining)[0]:
            LG._rasterize_one(xz, heights, faces[i], zbuffer, colour, sample)
        covered = np.isfinite(expected_z)
        np.testing.assert_array_equal(np.isfinite(zbuffer), covered)
        np.testing.assert_allclose(zbuffer[covered], expected_z[covered], atol=1e-4)
        np.testing.assert_array_equal(colour[covered], expected_c[covered])


def dense_relief(path, n=300):
    """A finely tessellated textured relief (2 n^2 triangles) with a raised block."""
    xs, zs = np.meshgrid(np.linspace(0, 20, n + 1), np.linspace(0, 10, n + 1))
    ys = .3 * np.sin(xs) * np.cos(zs * 1.5)
    pos = np.column_stack([xs.ravel(), ys.ravel(), zs.ravel()])
    idx = np.arange((n + 1) ** 2).reshape(n + 1, n + 1)
    a, b, c, d = idx[:-1, :-1].ravel(), idx[:-1, 1:].ravel(), idx[1:, 1:].ravel(), idx[1:, :-1].ravel()
    faces = np.concatenate([np.column_stack([a, c, b]), np.column_stack([a, d, c])]).astype(np.uint32)
    uv = np.column_stack([(xs / 20).ravel(), (zs / 10).ravel()])
    texture = io.BytesIO()
    Image.fromarray(np.dstack([np.full((16, 16), 200), np.tile(np.arange(16) * 16, (16, 1)), np.full((16, 16), 60)]).astype(np.uint8)).save(texture, 'PNG')
    block = np.array([[4, 0, 4], [7, 0, 4], [7, 0, 7], [4, 0, 7], [4, 2.5, 4], [7, 2.5, 4], [7, 2.5, 7], [4, 2.5, 7]], float)
    block_faces = np.array([[4, 6, 5], [4, 7, 6], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]], np.uint32)
    M3.write_glb_scene(path, [{'name': 'Relief', 'primitives': [{'positions': pos, 'indices': faces, 'normals': np.tile([0, 1, 0], (len(pos), 1)).astype(float), 'uv0': uv, 'material': 0}]},
                              {'name': 'Block', 'primitives': [{'positions': block, 'indices': block_faces, 'normals': np.tile([0, 1, 0], (8, 1)).astype(float), 'material': 1}]}],
                       [{'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}}}, {'pbrMetallicRoughness': {'baseColorFactor': [.9, .1, .1, 1]}}], [(texture.getvalue(), 'image/png')])
    return len(faces) + len(block_faces)


class BakeAndSurfaceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory(prefix='road-layout-bake-')
        cls.previous = os.environ.get('RTA_WORKSPACE')
        os.environ['RTA_WORKSPACE'] = cls.temp.name
        spec = importlib.util.spec_from_file_location('layout_bake_test_server', ROOT / 'road_texture/server.py')
        cls.server = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.server)
        from fastapi.testclient import TestClient
        cls.client = TestClient(cls.server.app, raise_server_exceptions=False)

    @classmethod
    def tearDownClass(cls):
        cls.client.close()
        cls.server.mem.db.close()
        if cls.previous is None:
            os.environ.pop('RTA_WORKSPACE', None)
        else:
            os.environ['RTA_WORKSPACE'] = cls.previous
        cls.temp.cleanup()

    def ok(self, response):
        self.assertEqual(response.status_code, 200, response.text[:1500])
        return response.json()

    def test_dense_model_bakes_quickly_into_one_texture_with_real_height(self):
        folder = Path(self.temp.name) / 'dense'
        folder.mkdir()
        source = folder / 'source.glb'
        triangles = dense_relief(source)
        started = time.perf_counter()
        result = LG.bake(source, folder, 1024)
        self.assertLess(time.perf_counter() - started, 20, 'a 180k-triangle bake must not take minutes')
        self.assertEqual(result['input_triangles'], triangles)
        self.assertAlmostEqual(result['relief_m'], 2.5 + .3, delta=.02)
        self.assertEqual(result['outline'], 'exact')
        self.assertLessEqual(result['output_triangles'], 4)
        with Image.open(folder / 'surface.png') as im:
            self.assertEqual(im.mode, 'RGBA')
            surface = np.asarray(im)
        with Image.open(folder / 'height.png') as im:
            np.testing.assert_array_equal(surface[..., 3], np.asarray(im))
        self.assertEqual(surface[..., 3].max(), 255)
        # The raised block is the top of the height range and keeps its red colour.
        row, col = int(5.5 / 10 * (surface.shape[0] - 1)), int(5.5 / 20 * (surface.shape[1] - 1))
        self.assertEqual(surface[row, col, 3], 255)
        self.assertGreater(surface[row, col, 0], 200)

    def test_surface_uses_one_texture_with_height_in_alpha_and_keeps_the_real_depth(self):
        folder = Path(self.temp.name) / 'layout-geometry' / 'abc123abc123'
        folder.mkdir(parents=True)
        dense_relief(folder / 'source.glb', n=40)
        result = LG.bake(folder / 'source.glb', folder, 512)
        surface = self.ok(self.client.post('/api/layout-surfaces', data={'name': 'Baked', 'shape_id': 'abc123abc123', 'map_id': 'abc123abc123', 'depth_m': round(result['relief_m'], 3)}))
        glb = Path(self.temp.name) / 'surface.glb'
        glb.write_bytes(self.client.get(surface['url']).content)
        document, binary = NG.read(glb)
        self.assertEqual(len(document['images']), 1, 'one texture for colour and height')
        material = document['materials'][0]
        relief = material['extras']['relief']
        self.assertEqual((relief['index'], relief['channel']), (0, 3))
        self.assertAlmostEqual(relief['relief_m'], result['relief_m'], places=5)
        self.assertAlmostEqual(relief['depth_m'], round(result['relief_m'], 3))
        self.assertNotIn('normalTexture', material)
        self.assertNotIn('metallicRoughnessTexture', material['pbrMetallicRoughness'])
        self.assertNotEqual(material.get('alphaMode'), 'BLEND', 'alpha is height, not opacity')
        view = document['bufferViews'][document['images'][0]['bufferView']]
        embedded = binary[view.get('byteOffset', 0):view.get('byteOffset', 0) + view['byteLength']]
        self.assertEqual(embedded, (folder / 'surface.png').read_bytes())
        self.assertEqual(self.client.get(surface['surface_url']).content, (folder / 'surface.png').read_bytes())
        for depth, status in ((5, 200), (10, 200), (10.5, 400), (-1, 400)):
            response = self.client.post('/api/layout-surfaces', data={'shape_id': 'abc123abc123', 'map_id': 'abc123abc123', 'depth_m': depth})
            self.assertEqual(response.status_code, status, depth)

    def test_uploaded_image_becomes_the_same_single_texture_format(self):
        folder = Path(self.temp.name) / 'layout-geometry' / 'def456def456'
        folder.mkdir(parents=True)
        dense_relief(folder / 'source.glb', n=10)
        LG.bake(folder / 'source.glb', folder, 512)
        picture = io.BytesIO()
        Image.new('RGB', (64, 32), (40, 160, 90)).save(picture, 'PNG')
        surface = self.ok(self.client.post('/api/layout-surfaces', data={'shape_id': 'def456def456'}, files={'image': ('map.png', picture.getvalue(), 'image/png')}))
        with Image.open(io.BytesIO(self.client.get(surface['surface_url']).content)) as im:
            self.assertEqual(im.mode, 'RGBA')
            self.assertEqual(im.getpixel((5, 5))[:3], (40, 160, 90))

    def test_api_accepts_4096_and_keep_holes(self):
        path = Path(self.temp.name) / 'api.glb'
        dense_relief(path, n=6)
        job = self.ok(self.client.post('/api/layout-geometry', files={'file': ('api.glb', path.read_bytes(), 'model/gltf-binary')}, data={'resolution': 4096, 'keep_holes': 'true'}))
        deadline = time.monotonic() + 120
        while job['state'] == 'running' and time.monotonic() < deadline:
            time.sleep(.1)
            job = self.ok(self.client.get('/api/layout-geometry/' + job['id']))
        self.assertEqual(job['state'], 'ready', job)
        self.assertEqual(max(job['result']['map_size']), 4096)
        self.assertTrue(job['result']['holes'])
        self.assertEqual(self.client.get(job['result']['surface_url']).status_code, 200)
        bad = self.client.post('/api/layout-geometry', files={'file': ('api.glb', path.read_bytes(), 'model/gltf-binary')}, data={'resolution': 8192})
        self.assertEqual(bad.status_code, 400)

    def test_real_geometry_keeps_source_coordinates_and_allows_explicit_centering(self):
        path = Path(self.temp.name) / 'real.glb'
        triangles = dense_relief(path, n=30)
        job = self.ok(self.client.post('/api/layout-geometry', files={'file': ('real.glb', path.read_bytes(), 'model/gltf-binary')}, data={'mode': 'geometry'}))
        deadline = time.monotonic() + 60
        while job['state'] == 'running' and time.monotonic() < deadline:
            time.sleep(.05)
            job = self.ok(self.client.get('/api/layout-geometry/' + job['id']))
        self.assertEqual(job['state'], 'ready', job)
        result = job['result']
        self.assertEqual((result['kind'], result['input_triangles']), ('geometry', triangles))
        self.assertFalse((Path(self.temp.name) / 'layout-geometry' / result['id'] / 'surface.png').exists(), 'no bake in real-geometry mode')
        self.assertEqual(self.client.get(result['url']).content, path.read_bytes())
        item = self.ok(self.client.post('/api/layout-surfaces/geometry', data={'map_id': result['id'], 'name': 'Real'}))
        self.assertEqual((item['kind'], item['triangles']), ('geometry', triangles))
        out = Path(self.temp.name) / 'out.glb'
        out.write_bytes(self.client.get(item['url']).content)
        document, _ = NG.read(out)
        original, _ = NG.read(path)
        self.assertEqual(LG.glb_triangles(document), triangles, 'every triangle kept')
        self.assertEqual(document['accessors'], original['accessors'], 'vertex data unchanged')
        records = NG.records(document)
        lo, hi = np.min([r['lo'] for r in records], 0), np.max([r['hi'] for r in records], 0)
        source_records=NG.records(original)
        np.testing.assert_allclose(lo,np.min([r['lo'] for r in source_records],0),atol=1e-6)
        np.testing.assert_allclose(hi,np.max([r['hi'] for r in source_records],0),atol=1e-6)
        self.assertEqual(self.client.get(item['url']).content,path.read_bytes())
        centered=self.ok(self.client.post('/api/layout-surfaces/geometry',data={'map_id':result['id'],'preserve_source':'false'}))
        out.write_bytes(self.client.get(centered['url']).content);cr=NG.records(NG.read(out)[0])
        clo,chi=np.min([r['lo'] for r in cr],0),np.max([r['hi'] for r in cr],0)
        np.testing.assert_allclose([(clo[0]+chi[0])/2,clo[1],(clo[2]+chi[2])/2],0,atol=1e-6)
        self.assertIn(item['id'], [l['id'] for l in self.ok(self.client.get('/api/layout-surfaces'))['layouts']])
        self.assertEqual(self.client.post('/api/layout-surfaces/geometry', data={'map_id': 'ffffffffffff'}).status_code, 404)
        self.assertEqual(self.client.post('/api/layout-geometry', files={'file': ('real.glb', path.read_bytes(), 'model/gltf-binary')}, data={'mode': 'other'}).status_code, 400)

    def test_real_import_validates_binary_spans_and_keeps_short_interleaved_data(self):
        from gltf_buffers_test import interleaved_glb, glb_bytes
        document, binary = interleaved_glb()
        for invalid in (False, True):
            with self.subTest(invalid=invalid):
                data = json.loads(json.dumps(document))
                if invalid:
                    data['accessors'][1]['count'] = 176118
                # An extra exporter chunk exercises the native GLB reader too.
                import struct
                unknown = struct.pack('<II', 4, 0x12345678) + b'TEST'
                payload = glb_bytes(data, binary, unknown)
                job = self.ok(self.client.post('/api/layout-geometry',
                              files={'file': ('interleaved.glb', payload, 'model/gltf-binary')}, data={'mode': 'geometry'}))
                deadline = time.monotonic() + 10
                while job['state'] == 'running' and time.monotonic() < deadline:
                    time.sleep(.01)
                    job = self.ok(self.client.get('/api/layout-geometry/' + job['id']))
                if invalid:
                    self.assertEqual(job['state'], 'error', job)
                    self.assertIn('GLB accessor 1 needs 352236 bytes', job['message'])
                    # Old saved jobs must not bypass validation when creating a surface.
                    response = self.client.post('/api/layout-surfaces/geometry', data={'map_id': job['id']})
                    self.assertEqual(response.status_code, 400, response.text)
                    self.assertIn('incomplete', response.json()['detail'])
                    continue
                self.assertEqual(job['state'], 'ready', job)
                self.assertEqual(self.client.get(job['result']['url']).content, payload, 'source file kept exactly')
                item = self.ok(self.client.post('/api/layout-surfaces/geometry', data={'map_id': job['id']}))
                output_path = Path(self.temp.name) / 'interleaved-result.glb'
                output_path.write_bytes(self.client.get(item['url']).content)
                output, output_binary = NG.read(output_path)
                self.assertEqual(output['accessors'], document['accessors'])
                self.assertEqual(output_binary[:len(binary)], binary)
                self.assertEqual(item['triangles'], document['accessors'][1]['count'] // 3)

    def test_invalid_old_surface_does_not_change_saved_scene(self):
        from gltf_buffers_test import interleaved_glb, glb_bytes
        identity = 'badbadbad123'
        folder = Path(self.temp.name) / 'layout-surfaces' / identity
        folder.mkdir()
        (folder / 'layout.json').write_text(json.dumps({'id': identity, 'name': 'Old surface'}))
        document, binary = interleaved_glb()
        document['accessors'][1]['count'] = 176118
        (folder / 'surface.glb').write_bytes(glb_bytes(document, binary))
        scene = self.ok(self.client.post('/api/imported-scenes', json={'name': 'Keep unchanged'}))
        original = self.ok(self.client.get('/api/imported-scenes/' + scene['id']))
        response = self.client.post(f"/api/imported-scenes/{scene['id']}/layout-surfaces/{identity}",
                                    json={'revision': scene['revision'], 'position': [0, .25, 0]})
        self.assertEqual(response.status_code, 400, response.text)
        self.assertIn('GLB accessor 1 needs 352236 bytes', response.json()['detail'])
        self.assertEqual(self.ok(self.client.get('/api/imported-scenes/' + scene['id'])), original)


if __name__ == '__main__':
    unittest.main(verbosity=2)
