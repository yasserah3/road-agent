import unittest

from phase0_smoke import RestoredBaseline


class SiteAssets(RestoredBaseline):
    def test_parking_plan_rows_aisles_and_bays(self):
        from app import site_assets as SA
        plan = SA.parking_plan(40, 30)
        self.assertTrue(plan["along_x"])
        self.assertEqual(len(plan["aisles"]), 2)
        self.assertEqual(len(plan["rows"]), 3)
        self.assertGreater(plan["bays"], 30)
        # every row of bays lies beside an aisle
        for r in plan["rows"]:
            self.assertTrue(any(abs(r["z0"] - a[3]) < 1e-6 or abs(r["z1"] - a[2]) < 1e-6 for a in plan["aisles"]), r)
        # a long narrow lot turns its rows along its length
        tall = SA.parking_plan(20, 60)
        self.assertFalse(tall["along_x"])
        self.assertGreater(tall["bays"], 30)
        # too narrow for bays: a drive area with no bays
        self.assertEqual(SA.parking_plan(12, 10)["bays"], 0)

    def test_parking_object_made_to_the_rectangle(self):
        r = self.client.post("/api/site-assets/parking", json={"width_m": 40, "depth_m": 30})
        self.assertEqual(r.status_code, 200, r.text)
        o = r.json()
        self.assertAlmostEqual(o["width_m"], 40, places=2)
        self.assertAlmostEqual(o["depth_m"], 30, places=2)
        self.assertLess(o["height_m"], 0.3)
        self.assertEqual(o["site_asset"], "parking")
        self.assertGreater(o["bays"], 30)
        ids = [x["id"] for x in self.client.get("/api/objects").json()["objects"]]
        self.assertIn(o["id"], ids)
        self.assertEqual(self.client.post("/api/site-assets/parking", json={"width_m": 3, "depth_m": 30}).status_code, 400)

    def test_park_ground_from_outline_paths_and_beds(self):
        outline = [[-20, -15], [25, -12], [22, 18], [-18, 16]]
        r = self.client.post("/api/site-assets/park", json={
            "outline": outline, "paths": [[[-20, 0], [0, 2], [22, 0]]], "beds": [[[-5, -8], [5, -8], [5, -4], [-5, -4]]],
            "style": "garden", "path_m": 2.5})
        self.assertEqual(r.status_code, 200, r.text)
        o = r.json()
        self.assertTrue(o["ground"])
        self.assertAlmostEqual(o["width_m"], 45, delta=0.5)
        self.assertEqual(self.client.post("/api/site-assets/park", json={"outline": [[0, 0], [1, 1]]}).status_code, 400)

    def test_park_placement_kept_and_laid_as_drawn(self):
        from app import placements as PL
        server = self.server
        raw = [{"object": "abc", "cx": 50, "cy": 60, "angle": 0, "nx": 1, "ny": 1, "foliage": True,
                "park": {"outline": [[10, 10], [90, 12], [88, 80], [12, 78]], "paths": [[[10, 45], [90, 45]]],
                         "style": "park", "density": 0.7, "seed": 5, "ground": "g0"},
                "items": [{"id": "g1", "object": "ground", "x": 50, "y": 45, "a": 0, "s": 1},
                          {"id": "t1", "object": "abc", "x": 20, "y": 20, "a": 30, "s": 1.1}]}]
        clean = server._placement_list(raw)
        self.assertEqual(len(clean), 1)
        p = clean[0]
        self.assertEqual(p["park"]["style"], "park")
        self.assertEqual(len(p["park"]["outline"]), 4)
        self.assertEqual(len(p["items"]), 2)
        objects = {"abc": {"meta": {"width_m": 4, "depth_m": 4, "height_m": 8}},
                   "ground": {"meta": {"width_m": 80, "depth_m": 70, "height_m": 0.1}}}
        out, _ = PL.copies_of(p, objects, {}, 0.5)
        self.assertEqual([c[0] for c in out], ["ground", "abc"])
        self.assertAlmostEqual(out[1][1][0], 10.0)          # 20 px at 0.5 m a pixel
        self.assertAlmostEqual(out[1][4], 1.1)

    def test_park_export_takes_every_object_it_laid(self):
        # the ground object and every plant kind of a park reach the 3D build, not only its first object
        server = self.server
        ground = self.client.post("/api/site-assets/park", json={"outline": [[-10, -10], [10, -10], [10, 10], [-10, 10]]}).json()
        lot = self.client.post("/api/site-assets/parking", json={"width_m": 20, "depth_m": 20}).json()
        raw = [{"object": lot["id"], "cx": 50, "cy": 50, "angle": 0, "nx": 1, "ny": 1, "foliage": True,
                "park": {"outline": [[0, 0], [100, 0], [100, 100], [0, 100]], "ground": ground["id"]},
                "items": [{"id": "g1", "object": ground["id"], "x": 50, "y": 50, "a": 0, "s": 1},
                          {"id": "t1", "object": lot["id"], "x": 20, "y": 20, "a": 0, "s": 1}]}]
        sc = server._scatter_for_export(raw, parts=False)
        self.assertIn(ground["id"], sc["objects"])
        self.assertIn(lot["id"], sc["objects"])


if __name__ == "__main__":
    unittest.main()
