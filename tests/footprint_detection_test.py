"""Street-map colour classification and layout regressions; no user data/downloads."""
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "road_texture"))
from app import footprints as FP, layout as LY, coords as CO


class FootprintDetection(unittest.TestCase):
    def test_desert_colour_variants_are_not_buildings(self):
        # Not a position/size-specific mask: reject each nearby rendering colour.
        colours = [(247 + r, 243 + g, 230 + b)
                   for r in range(-1, 2) for g in range(-1, 2) for b in range(-1, 2)]
        rgb = np.array([colours], dtype=np.uint8)
        fills, _, tol, _ = FP.palette(None, "new")
        self.assertTrue((FP.fill_mask(rgb, fills, tol) > 0).any())  # old collision
        self.assertFalse(FP.fill_mask(rgb, fills, tol, FP.backgrounds(None, "new")).any())

    def test_building_rendering_tolerance_is_preserved(self):
        rgb = np.array([[(233, 234, 239), (239, 235, 239),
                         (250, 245, 235), (249, 244, 234)]], dtype=np.uint8)
        fills, _, tol, _ = FP.palette(None, "new")
        np.testing.assert_array_equal(
            FP.fill_mask(rgb, fills, tol, FP.backgrounds(None, "new")), [[1, 1, 2, 2]])

    def test_empty_land_at_multiple_sizes_and_scales(self):
        for size, mpp in [((60, 120), .5), ((240, 80), 1), ((128, 128), 2)]:
            for colour in FP.BACKGROUNDS["new"]:
                with self.subTest(size=size, mpp=mpp, colour=colour):
                    rgb = np.full((*size, 3), colour, dtype=np.uint8)
                    buildings, _ = FP.find(rgb, np.zeros(size, bool), mpp, "new")
                    items, _ = LY.lay(buildings, [("house", 8, 10)], skip_edge=False)
                    self.assertEqual(items, [])

    def test_real_buildings_in_desert_including_large_warehouse(self):
        for mpp in (.5, 1, 2):
            with self.subTest(mpp=mpp):
                rgb = np.full((260, 400, 3), (247, 243, 230), np.uint8)
                rgb[20:40, 20:45] = (239, 235, 239)
                rgb[75:235, 100:375] = (250, 245, 235)
                road = np.zeros(rgb.shape[:2], bool)
                road[55:60] = True
                buildings, notes = FP.find(rgb, road, mpp, "new")
                self.assertEqual(notes["by_fill"], {"grey": 1, "cream": 1})
                self.assertEqual(len(buildings), 2)
                self.assertGreater(max(b["area_m2"] for b in buildings), 40000 * mpp ** 2)
                items, _ = LY.lay(buildings, [("house", 8, 10)])
                self.assertEqual(len(items), 2)
                self.assertTrue(all((i["x"] < 50 and i["y"] < 45) or
                                    (100 < i["x"] < 375 and 75 < i["y"] < 235)
                                    for i in items))

    def test_classic_map_still_detects_building(self):
        rgb = np.full((80, 100, 3), 255, np.uint8)
        rgb[20:40, 30:60] = FP.FILLS["classic"][0]
        buildings, _ = FP.find(rgb, np.zeros((80, 100), bool), 1, "classic")
        self.assertEqual(len(buildings), 1)
        self.assertEqual(buildings[0]["fill"], "grey")

    def test_custom_palette_and_nearest_fill_and_ties(self):
        pal = {"buildings": {"new": [[100, 100, 100], [104, 100, 100]],
                             "new_backgrounds": [[96, 100, 100]]}}
        fills, _, tol, _ = FP.palette(pal, "new")
        rgb = np.array([[(96, 100, 100), (98, 100, 100), (103, 100, 100)]], np.uint8)
        np.testing.assert_array_equal(
            FP.fill_mask(rgb, fills, tol, FP.backgrounds(pal, "new")), [[0, 0, 2]])
        self.assertEqual(FP.backgrounds({"buildings": {"new_backgrounds": []}}, "new"), [])

    def test_road_repair_uses_same_land_filter(self):
        rgb = np.full((80, 100, 3), (247, 243, 230), np.uint8)
        rgb[20:40, 30:60] = FP.FILLS["new"][1]
        with patch.object(CO, "street_style", return_value="new"), \
                patch.object(CO, "under_buildings", side_effect=lambda road, mask, mpp: (road, {})) as repair:
            CO.street_alpha(rgb, 1)
        mask = repair.call_args.args[1]
        self.assertFalse(mask[0, 0])
        self.assertTrue(mask[30, 40])

    def test_old_cache_is_rebuilt_from_saved_images(self):
        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp)
            (folder / "buildings.json").write_text(json.dumps({"version": 2, "buildings": [{"id": 1}]}))
            self.assertIsNone(FP.load(folder))
            Image.new("RGB", (80, 60), (247, 243, 230)).save(folder / "street.png")
            Image.new("L", (80, 60), 0).save(folder / "alpha.png")
            doc = FP.read_area(folder, {"key": "test", "mpp": 1}, pal={}, style="new")
            self.assertEqual(doc["buildings"], [])
            self.assertEqual(FP.load(folder)["version"], FP.VERSION)
            self.assertTrue((folder / "buildings_preview.png").exists())

    def test_palette_change_invalidates_cached_detection(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            folder = root / "area"
            folder.mkdir()
            Image.new("RGB", (40, 40), (247, 243, 230)).save(folder / "street.png")
            Image.new("L", (40, 40), 0).save(folder / "alpha.png")
            FP.read_area(folder, {"mpp": 1}, style="new")
            self.assertIsNotNone(FP.load(folder))
            (root / "palette.json").write_text(json.dumps({"buildings": {"new_backgrounds": []}}))
            self.assertIsNone(FP.load(folder))
            updated = FP.read_area(folder, {"mpp": 1}, style="new")
            self.assertTrue(updated["buildings"])
            self.assertIsNotNone(FP.load(folder))


if __name__ == "__main__":
    unittest.main()
