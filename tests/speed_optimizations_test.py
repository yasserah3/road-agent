"""Speed-ups that must not change results: the training blur, and revalidated model files."""
import sys, tempfile, unittest
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'road_texture'))


class WrappedBlurTests(unittest.TestCase):
    def test_the_frequency_domain_blur_equals_the_wrap_round_gaussian(self):
        import scipy.ndimage as ndi
        from app.tiles import _wrapped_blur
        for shape in [(256, 256, 3), (200, 320, 3), (96, 96, 4)]:
            t = np.random.default_rng(4).random(shape) * 255
            s = shape[0] / 12
            np.testing.assert_allclose(_wrapped_blur(t, s), ndi.gaussian_filter(t, sigma=(s, s, 0), mode='wrap'), atol=2e-3)

    def test_a_training_tile_is_the_same_tile(self):
        from PIL import Image
        from app.tiles import build_tile
        src = np.array(Image.open(Path(__file__).resolve().parents[1] / 'road_texture/app/scans/clean_asphalt_diff.jpg').convert('RGB'))[:512, :512]
        a, _ = build_tile(src, 2.0, 2.0, 256, tone=110, seed=5)
        b, _ = build_tile(src, 2.0, 2.0, 256, tone=110, seed=5)
        np.testing.assert_array_equal(a, b)
        self.assertEqual(a.dtype, np.uint8)


class RevalidatedFileTests(unittest.TestCase):
    def test_an_unchanged_model_is_answered_not_modified_and_a_changed_one_is_sent(self):
        from fastapi import FastAPI, Request
        from fastapi.testclient import TestClient
        from app.http_cache import cached_file
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'scene.glb'; path.write_bytes(b'x' * 1000)
            app = FastAPI()
            @app.get('/m')
            def m(request: Request):
                return cached_file(request, path, 'model/gltf-binary')
            c = TestClient(app)
            first = c.get('/m'); self.assertEqual(first.status_code, 200); self.assertEqual(first.headers['cache-control'], 'no-cache')
            tag = first.headers['etag']
            again = c.get('/m', headers={'If-None-Match': tag}); self.assertEqual(again.status_code, 304); self.assertEqual(again.content, b'')
            import os, time
            path.write_bytes(b'y' * 1200); os.utime(path, (time.time() + 5, time.time() + 5))
            changed = c.get('/m', headers={'If-None-Match': tag}); self.assertEqual(changed.status_code, 200); self.assertEqual(len(changed.content), 1200)


if __name__ == '__main__':
    unittest.main()


class NarrowIndexTests(unittest.TestCase):
    def glb(self, faces, verts):
        import tempfile, json, struct
        from app import model3d as M3
        pos = np.random.default_rng(1).random((verts, 3))
        meshes = [{'name': 'm', 'primitives': [{'positions': pos, 'normals': np.tile([0, 1.0, 0], (verts, 1)), 'indices': faces, 'material': 0}]}]
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'm.glb'
            M3.write_glb_scene(path, meshes, [{'name': 'x', 'pbrMetallicRoughness': {}}], [])
            raw = path.read_bytes()
        n = struct.unpack_from('<I', raw, 12)[0]
        return json.loads(raw[20:20 + n]), raw[20 + n + 8:]

    def triangles(self, d, b):
        a = d['accessors'][d['meshes'][0]['primitives'][0]['indices']]; v = d['bufferViews'][a['bufferView']]
        dtype = {5123: '<u2', 5125: '<u4'}[a['componentType']]
        return a['componentType'], np.frombuffer(b, dtype, a['count'], v.get('byteOffset', 0) + a.get('byteOffset', 0)).astype(np.int64)

    def test_written_models_use_16_bit_triangle_lists_when_they_fit_and_32_bit_otherwise(self):
        small = np.random.default_rng(2).integers(0, 1000, (500, 3))
        kind, values = self.triangles(*self.glb(small, 1000)); self.assertEqual(kind, 5123); np.testing.assert_array_equal(values, small.reshape(-1))
        big = np.random.default_rng(3).integers(0, 70000, (500, 3))
        kind, values = self.triangles(*self.glb(big, 70000)); self.assertEqual(kind, 5125); np.testing.assert_array_equal(values, big.reshape(-1))

    def test_a_merged_scene_narrows_32_bit_lists_without_changing_a_triangle(self):
        from app.gltf_subset import narrow_indices
        faces = np.random.default_rng(4).integers(0, 900, (300, 3))
        flat = faces.reshape(-1).astype('<u4')
        pos = np.zeros((900, 3), '<f4')
        binary = pos.tobytes() + flat.tobytes()
        d = {'asset': {'version': '2.0'}, 'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': [{'mesh': 0}],
             'meshes': [{'primitives': [{'attributes': {'POSITION': 0}, 'indices': 1}]}],
             'accessors': [{'bufferView': 0, 'componentType': 5126, 'count': 900, 'type': 'VEC3'}, {'bufferView': 1, 'componentType': 5125, 'count': flat.size, 'type': 'SCALAR'}],
             'bufferViews': [{'buffer': 0, 'byteOffset': 0, 'byteLength': len(pos.tobytes())}, {'buffer': 0, 'byteOffset': len(pos.tobytes()), 'byteLength': len(flat.tobytes())}],
             'buffers': [{'byteLength': len(binary)}]}
        out, b = narrow_indices(d, binary)
        kind, values = self.triangles(out, b)
        self.assertEqual(kind, 5123); np.testing.assert_array_equal(values, flat)
        self.assertLess(len(b), len(binary)); self.assertEqual(d['accessors'][1]['componentType'], 5125, 'the input is not changed')


class SameTextureTests(unittest.TestCase):
    """Texture generation's batch draws must give exactly the one-at-a-time numbers: the same
    seed, the same texture, and the generator left in the same state."""

    def test_batch_draws_equal_one_at_a_time_draws_and_leave_the_same_state(self):
        from app.generation import _same_draws
        for seed in range(40):
            start = np.random.default_rng(seed)
            for _ in range(seed % 3):
                start.integers(0, 5)                      # sometimes a half-word is held
            n = 1 + seed * 37
            lows, highs = np.tile([-2, -2, 0, 0, 0], n), np.tile([3, 3, 1 + seed % 9, 4, 2], n)
            a, b = np.random.default_rng(), np.random.default_rng()
            a.bit_generator.state = b.bit_generator.state = start.bit_generator.state
            ref = np.array([a.integers(l, h) for l, h in zip(lows, highs)])
            got = _same_draws(b, lows, highs)
            np.testing.assert_array_equal(got, ref)
            self.assertEqual(a.bit_generator.state, b.bit_generator.state)
            self.assertEqual(a.integers(0, 1 << 30), b.integers(0, 1 << 30))

    def test_a_layer_is_bit_identical_to_the_one_at_a_time_loop(self):
        from unittest.mock import patch
        from app import generation as G
        rng = np.random.default_rng(3)
        patches = rng.integers(0, 255, (9, 6, 6, 3)).astype(np.uint8)
        masks = (rng.random((9, 6, 6)) > .2).astype(np.float32)
        need = np.zeros((90, 120), bool); need[20:70, 10:100] = True
        for kwargs in ({}, {'masks': masks}, {'need': need}):
            a, b = np.random.default_rng(11), np.random.default_rng(11)
            fast = G.synth_layer((90, 120), patches, a, .25, 1.0, **kwargs)
            with patch.object(G, '_same_draws', return_value=None):
                slow = G.synth_layer((90, 120), patches, b, .25, 1.0, **kwargs)
            np.testing.assert_array_equal(fast, slow)
            self.assertEqual(a.bit_generator.state, b.bit_generator.state)


class SceneBuildSpeedTests(unittest.TestCase):
    """Step 4: the 3D scene built faster, the same scene (byte for byte, checked on whole maps)."""

    def test_the_plain_cross_product_is_numpys(self):
        from app.model3d import _cross3
        r = np.random.default_rng(2)
        for _ in range(20000):
            u, v = r.normal(size=3) * r.uniform(0, 1e4), r.normal(size=3)
            u = u.astype(np.float32).astype(np.float64)              # as the kerb faces' corners are
            np.testing.assert_array_equal(_cross3(u, v), np.cross(u, v))

    def test_quads_made_all_at_once_are_the_same_polygons(self):
        import shapely
        from shapely.geometry import Polygon
        r = np.random.default_rng(3)
        V = [(float(x), float(y)) for x, y in r.uniform(0, 500, (400, 2))]
        Q = [tuple(int(i) for i in r.choice(400, 4, replace=False)) for _ in range(300)]
        bulk = shapely.polygons(np.asarray(V, dtype=float)[np.asarray(Q)] / 1.7)
        for g, q in zip(bulk, Q):
            one = Polygon([(V[i][0] / 1.7, V[i][1] / 1.7) for i in q])
            self.assertEqual(shapely.to_wkb(g), shapely.to_wkb(one))
            self.assertEqual(g.is_valid, one.is_valid)

    def test_the_kerb_apron_is_the_same_on_one_core_or_several(self):
        from unittest import mock
        import shapely
        from app import quadmesh as QM
        from app.model3d import prepare_mask
        m = np.zeros((320, 320), np.uint8)
        for c in (60, 160, 260):
            m[c - 7:c + 7, :] = 255
            m[:, c - 7:c + 7] = 255
        yy, xx = np.mgrid[:320, :320]
        m[(yy - 110) ** 2 + (xx - 210) ** 2 < 30 ** 2] = 255
        sw = {'share': 0.3, 'min_m': 1.5, 'max_m': 2.5, 'height_m': 0.1, 'max_road_m': 20.0}

        def build(cores):
            m1, c1 = prepare_mask(m, 1)
            with mock.patch('os.cpu_count', return_value=cores):
                return QM.build(m1, 1.0, 0.5, coverage=c1, kerb_band=True, dashes={}, sidewalk=sw)[0]
        a, b = build(1), build(4)
        self.assertGreater(len(a.sw_quads), 100)
        self.assertGreater(a.apron_m2, 0)
        self.assertEqual(a.apron_m2, b.apron_m2)
        self.assertEqual([shapely.to_wkb(g) for g in a.fill_polys], [shapely.to_wkb(g) for g in b.fill_polys])
