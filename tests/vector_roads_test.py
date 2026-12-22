"""Unit and integration tests for Blosm-style fast vector mode vs original mode."""
import json
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "road_texture"))

from fastapi.testclient import TestClient

import server
from app import coords as CO
from app import formats as FM
from app import large_areas as LA
from app import vector_roads as VR
from app.osm import core


class VectorRoadsUnitTests(unittest.TestCase):
    def test_build_vector_mask_from_osm_roads(self):
        bounds = (46.670, 46.674, 24.721, 24.717)
        ex0, ey0, ex1, ey1 = core.extent(bounds)
        cx, cy = (ex0 + ex1) * 0.5, (ey0 + ey1) * 0.5
        roads = [
            {
                "id": 1,
                "highway": "primary",
                "tags": {"highway": "primary", "lanes": "4"},
                "segments": [[(ex0 + 20, cy), (ex1 - 20, cy)]],
            },
            {
                "id": 2,
                "highway": "residential",
                "tags": {"highway": "residential", "width": "8m"},
                "segments": [[(cx, ey0 + 20), (cx, ey1 - 20)]],
            },
        ]
        t0 = time.perf_counter()
        mask = VR.build_vector_mask(roads, bounds, (512, 512))
        dt = time.perf_counter() - t0
        self.assertEqual(mask.shape, (512, 512))
        self.assertEqual(mask.dtype, bool)
        self.assertTrue(mask[256, 256])
        self.assertFalse(mask[10, 10])
        self.assertLess(dt, 1.0)

    def test_build_vector_glb_from_geojson_and_patch_alignment(self):
        with tempfile.TemporaryDirectory() as td:
            td = Path(td)
            bounds = (46.670, 46.674, 24.721, 24.717)
            extent = core.extent(bounds)
            ex0, ey0, ex1, ey1 = extent
            lon0, lat0 = core.unproject(ex0 + (ex1 - ex0) * 0.1, (ey0 + ey1) * 0.5)
            lon1, lat1 = core.unproject(ex0 + (ex1 - ex0) * 0.9, (ey0 + ey1) * 0.5)
            lon2, lat2 = core.unproject((ex0 + ex1) * 0.5, ey0 + (ey1 - ey0) * 0.1)
            lon3, lat3 = core.unproject((ex0 + ex1) * 0.5, ey0 + (ey1 - ey0) * 0.9)
            gj = td / "roads.geojson"
            gj.write_text(
                json.dumps(
                    {
                        "type": "FeatureCollection",
                        "features": [
                            {
                                "type": "Feature",
                                "properties": {"highway": "primary", "width": "12m"},
                                "geometry": {"type": "LineString", "coordinates": [[lon0, lat0], [lon1, lat1]]},
                            },
                            {
                                "type": "Feature",
                                "properties": {"highway": "residential", "lanes": "2"},
                                "geometry": {"type": "LineString", "coordinates": [[lon2, lat2], [lon3, lat3]]},
                            },
                        ],
                    }
                )
            )
            out_center = td / "center.glb"
            t0 = time.perf_counter()
            res = VR.build_vector_glb(out_center, 400.0, 400.0, extent=extent, roads_geojson=gj)
            dt = time.perf_counter() - t0
            self.assertLess(dt, 1.5)
            self.assertEqual(res["mesh"], "vector")
            self.assertEqual(set(res["meshes"]), {"Ground", "VectorRoads", "VectorMarkings"})
            model = FM.read_glb(out_center)
            objs = {o["name"]: o for o in model["objects"]}
            self.assertIn("VectorRoads", objs)
            v = objs["VectorRoads"]["prims"][0]["positions"]
            self.assertGreaterEqual(float(v[:, 0].min()), -200.01)
            self.assertLessEqual(float(v[:, 0].max()), 200.01)

            # Verify sub-patch offset inside a 1000 x 1000 m project
            out_patch = td / "patch.glb"
            VR.build_vector_glb(
                out_patch,
                1000.0,
                1000.0,
                extent=extent,
                roads_geojson=gj,
                patch_rect_m=[600.0, 100.0, 1000.0, 500.0],
            )
            pm = FM.read_glb(out_patch)
            pobjs = {o["name"]: o for o in pm["objects"]}
            pv = pobjs["VectorRoads"]["prims"][0]["positions"]
            # patch_rect_m [600..1000, 100..500] relative to center (500, 500) -> X in [100..500], Z in [-400..0]
            self.assertGreaterEqual(float(pv[:, 0].min()), 99.9)
            self.assertLessEqual(float(pv[:, 0].max()), 500.1)
            self.assertGreaterEqual(float(pv[:, 2].min()), -400.1)
            self.assertLessEqual(float(pv[:, 2].max()), 0.1)

    def test_build_vector_glb_mask_fallback_preserves_holes(self):
        with tempfile.TemporaryDirectory() as td:
            td = Path(td)
            mask_path = td / "alpha.png"
            im = Image.new("L", (256, 256), 0)
            dr = ImageDraw.Draw(im)
            # Outer square road ring with non-road courtyard hole inside
            dr.rectangle([40, 40, 216, 216], fill=255)
            dr.rectangle([90, 90, 166, 166], fill=0)
            im.save(mask_path)

            out = td / "mask_fallback.glb"
            res = VR.build_vector_glb(out, 256.0, 256.0, mask_path=mask_path)
            self.assertEqual(set(res["meshes"]), {"Ground", "VectorRoads"})
            model = FM.read_glb(out)
            objs = {o["name"]: o for o in model["objects"]}
            pos = objs["VectorRoads"]["prims"][0]["positions"]
            idx = objs["VectorRoads"]["prims"][0]["indices"]
            # Check triangle centroids avoid the central courtyard hole near (0, 0)
            tri_xy = pos[idx][:, :, [0, 2]].mean(axis=1)
            in_hole = (np.abs(tri_xy[:, 0]) < 15.0) & (np.abs(tri_xy[:, 1]) < 15.0)
            self.assertFalse(bool(in_hole.any()))


class FastModeIntegrationTests(unittest.TestCase):
    def test_coords_settings_persists_method(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            s = CO.load_settings(root)
            self.assertEqual(s["method"], "original")
            s["method"] = "fast"
            CO.save_settings(root, s)
            self.assertEqual(CO.load_settings(root)["method"], "fast")

    def test_large_areas_fast_mode_skips_heavy_pipeline_and_builds_fast_glb(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            src_mask = root / "source.png"
            im = Image.new("L", (160, 120), 0)
            ImageDraw.Draw(im).rectangle([0, 45, 159, 65], fill=255)
            im.save(src_mask)
            records = {
                "source": {
                    "id": "source",
                    "path": str(src_mask),
                    "url": "/api/image/source",
                    "width": 160,
                    "height": 120,
                }
            }

            def register(path, mpp, pid=None, patch_id=None):
                img = Image.open(path)
                rec = {
                    "id": f"r{len(records)}",
                    "path": str(path),
                    "url": f"/api/image/r{len(records)}",
                    "width": img.width,
                    "height": img.height,
                }
                records[rec["id"]] = rec
                return rec

            def fail_if_called(*_a, **_kw):
                raise AssertionError("generate/model should not run in fast vector mode")

            svc = LA.Service(
                root / "large",
                lambda mid: records[mid],
                register,
                root / "coords",
                lambda *_a, **_kw: {},
                fail_if_called,
                fail_if_called,
                lambda u: Path(u),
            )
            doc = svc.create({"kind": "alpha", "mask": "source", "mpp": 1.0, "method": "fast"})
            self.assertEqual(doc["method"], "fast")
            pid = doc["patches"][0]["id"]
            t0 = time.perf_counter()
            svc.start(doc["id"], {"action": "model", "method": "fast", "patches": [pid]})
            deadline = time.time() + 10
            while time.time() < deadline:
                cur = svc.get(doc["id"])
                if not cur["running"]:
                    break
                time.sleep(0.05)
            dt = time.perf_counter() - t0
            self.assertEqual(cur["stage"], "Finished", cur)
            self.assertLess(dt, 3.0)
            p = cur["patches"][0]
            self.assertEqual(p["model_state"], "ready")
            glb_path = svc.path(doc["id"]) / p["id"] / Path(p["model"]).name
            self.assertTrue(glb_path.is_file())
            report = json.loads(glb_path.with_suffix(".json").read_text())
            self.assertEqual(report["method"], "fast")
            loaded = FM.read_glb(glb_path)
            self.assertIn("VectorRoads", {o["name"] for o in loaded["objects"]})

    def test_api_coords_settings_and_start_method(self):
        with tempfile.TemporaryDirectory() as td:
            coords_dir = Path(td) / "coords"
            coords_dir.mkdir(parents=True)
            with patch.object(server, "COORDS", coords_dir):
                client = TestClient(server.app)
                r0 = client.get("/api/coords/settings")
                self.assertEqual(r0.status_code, 200)
                self.assertEqual(r0.json()["method"], "original")

                r1 = client.post("/api/coords/settings", json={"method": "fast"})
                self.assertEqual(r1.status_code, 200)
                self.assertEqual(r1.json()["method"], "fast")

                captured = {}

                def fake_start(bounds, zoom, s, root, register, jid=None, specialized_workers=False):
                    captured["method"] = s.get("method")
                    return "job123"

                with patch.object(CO, "start", side_effect=fake_start):
                    r2 = client.post(
                        "/api/coords/start",
                        json={"bounds": {"left": 46.67, "right": 46.671, "top": 24.719, "bottom": 24.718}, "zoom": 20, "method": "original"},
                    )
                self.assertEqual(r2.status_code, 200)
                self.assertEqual(r2.json()["job"], "job123")
                self.assertEqual(captured["method"], "original")


class ReloadAndStopTests(unittest.TestCase):
    def test_interrupted_osm_or_download_state_is_reconciled_on_startup_and_get(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            proj_dir = root / "large" / "abcdef123456"
            proj_dir.mkdir(parents=True)
            stale_doc = {
                "id": "abcdef123456",
                "kind": "coords",
                "running": True,
                "download_running": True,
                "model_running": False,
                "stage": "P001-001: loading and rendering OSM road ways from PBF",
                "eta_s": 42.0,
                "patches": [
                    {"id": "P001-001", "state": "downloading", "model_state": "building"},
                    {"id": "P001-002", "state": "downloading", "mask": {"id": "m1"}, "model_state": "building", "model": "/x.glb"},
                ],
            }
            (proj_dir / "project.json").write_text(json.dumps(stale_doc), encoding="utf-8")

            svc = LA.Service(
                root / "large",
                lambda mid: None,
                lambda *a: {},
                root / "coords",
                lambda *a: {},
                lambda *a: {},
                lambda *a: {},
                lambda u: Path(u),
            )
            doc = svc.get("abcdef123456")
            self.assertFalse(doc["running"])
            self.assertFalse(doc["download_running"])
            self.assertIsNone(doc["eta_s"])
            self.assertEqual(doc["stage"], "Interrupted. Resume selected patches.")
            self.assertEqual(doc["patches"][0]["state"], "pending")
            self.assertEqual(doc["patches"][0]["model_state"], "pending")
            self.assertEqual(doc["patches"][1]["state"], "ready")
            self.assertEqual(doc["patches"][1]["model_state"], "ready")

    def test_stop_all_and_coords_cancel_all(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            svc = LA.Service(
                root / "large",
                lambda mid: None,
                lambda *a: {},
                root / "coords",
                lambda *a: {},
                lambda *a: {},
                lambda *a: {},
                lambda u: Path(u),
            )
            stop_ev = threading.Event()
            svc.jobs["abcdef123456:work"] = {"stop": stop_ev, "child": "cjob1", "queue": [{"ids": ["P001-001"]}]}
            CO._jobs["cjob1"] = {"id": "cjob1", "state": "running", "cancel": False}
            try:
                stopped = svc.stop_all()
                self.assertEqual(stopped, 1)
                self.assertTrue(stop_ev.is_set())
                self.assertTrue(CO._jobs["cjob1"]["cancel"])
                self.assertEqual(svc.jobs["abcdef123456:work"]["queue"], [])
            finally:
                CO._jobs.pop("cjob1", None)

            client = TestClient(server.app)
            r = client.post("/api/large-areas/stop-active")
            self.assertEqual(r.status_code, 200)
            self.assertIn("stopped", r.json())


if __name__ == "__main__":
    unittest.main()
