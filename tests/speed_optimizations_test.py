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
