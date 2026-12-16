import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "road_texture"))

from app import coords as CO
from app import footprints as FP


def _make_sample_map(w=512, h=512):
    im = Image.new("RGB", (w, h), (247, 243, 230))
    dr = ImageDraw.Draw(im)
    dr.rectangle((0, 120, w, 152), fill=(175, 185, 200))
    dr.rectangle((220, 0, 252, h), fill=(175, 185, 200))
    # Thin footpath strip (< 2 m at 0.25 m/px = 8 px -> 4 px wide)
    dr.rectangle((320, 160, 323, 380), fill=(175, 185, 200))
    # Grey & cream buildings (including one right by the road edge)
    dr.rectangle((60, 180, 120, 240), fill=(233, 234, 239))
    dr.rectangle((270, 175, 340, 235), fill=(250, 245, 235))
    return im


class CoordsOptimizationTests(unittest.TestCase):
    def test_fill_mask_and_precomputed_kind_parity(self):
        im = _make_sample_map(512, 512)
        rgb = np.asarray(im)
        osm = np.zeros((512, 512), bool)
        osm[136, :] = True
        osm[:, 236] = True

        cache = {}
        road, notes = CO.street_alpha(rgb, 0.25, CO.PALETTE, osm_lines=osm, _cache=cache)
        self.assertIn("bld_kind", cache)
        self.assertGreater(notes["road_px"], 0)

        b1, n1 = FP.find(rgb, road, 0.25, "new", CO.PALETTE)
        b2, n2 = FP.find(rgb, road, 0.25, "new", CO.PALETTE, precomputed_kind=cache["bld_kind"])
        self.assertEqual(len(b1), len(b2))
        self.assertGreaterEqual(len(b1), 2)
        self.assertEqual(n1, n2)
        for a, b in zip(b1, b2):
            self.assertEqual((a["cx"], a["cy"], a["fill"], a["a"]), (b["cx"], b["cy"], b["fill"], b["a"]))

    def test_missing_tiles_and_previews_handle_small_and_large_scales(self):
        sat = Image.new("RGB", (512, 512), (120, 130, 140))
        sat_arr = np.asarray(sat).copy()
        # Simulate one blank white missing tile at top-left (256x256)
        sat_arr[:256, :256] = 252
        ext = (-100.0, -100.0, 100.0, 100.0)
        gaps = CO.missing_tiles(sat_arr, ext, 20)
        self.assertGreaterEqual(len(gaps), 1)

        street = _make_sample_map(512, 512)
        road = np.zeros((512, 512), bool)
        road[120:152, :] = True
        osm = np.zeros((512, 512), bool)
        osm[136, :] = True
        with tempfile.TemporaryDirectory() as td:
            td = Path(td)
            CO._previews(td, Image.fromarray(sat_arr), street, road, osm, gaps)
            for name in ("satellite_preview.jpg", "street_preview.png", "alpha_preview.png", "check_preview.jpg"):
                self.assertTrue((td / name).is_file(), f"Missing {name}")

    def test_large_area_log_streaming_updates_stage_and_log(self):
        from app import large_areas as LA
        with tempfile.TemporaryDirectory() as td:
            td = Path(td)
            mask_path = td / "mask.png"
            _make_sample_map(256, 256).convert("L").save(mask_path)
            svc = LA.Service(
                td / "la",
                lambda mid: {"id": mid, "path": str(mask_path), "width": 256, "height": 256},
                lambda *a: {},
                td / "coords",
                lambda *a: {},
                lambda *a: {},
                lambda *a: {},
                lambda *a: td,
            )
            doc = svc.create({"kind": "alpha", "mask": "m1", "mpp": 0.25})
            svc._log(doc["id"], "P001-001: road alpha mask done in 0.42 s", stage="P001-001: alpha")
            svc._log(doc["id"], "P001-001: road alpha mask done in 0.42 s")  # consecutive duplicate collapsed
            latest = svc.get(doc["id"])
            self.assertEqual(latest["stage"], "P001-001: alpha")
            self.assertEqual(latest["log"], ["P001-001: road alpha mask done in 0.42 s"])
            self.assertEqual(svc._fmt_secs(125), "2 min 05 s")

    def test_tile_progress_reports_tile_duration_and_remaining_time(self):
        from app import generation as G
        from app import progress as prog
        with prog.job("test_tiles_eta", "Generate", G.TILED_PLAN) as j:
            cb = G._tile_progress(None, "material")
            cb("texture_tile", {"id": "r0c0", "seconds": 2.5}, 1, 4)
            snap = j.snapshot()
            self.assertIn("2.5 s/tile", snap["stage"])
            self.assertIn("left", snap["stage"])
            self.assertEqual(snap["detail"]["last_tile"], "r0c0")
            self.assertEqual(snap["detail"]["tile_s"], 2.5)
            self.assertIn("2.50 s", snap["detail"]["last_log"])
            self.assertGreaterEqual(snap["detail"]["left_s"], 0.0)


if __name__ == "__main__":
    unittest.main()
