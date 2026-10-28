"""Restored application baseline; runs only against a disposable workspace.

Run from the repository root:
    python -m pip install -r road_texture/requirements.txt -r tests/requirements.txt
    python tests/phase0_smoke.py

No listening server, downloader, real workspace, or user dataset is used.
"""

import importlib.util
import json
import os
from pathlib import Path
import struct
import sys
import tempfile
from types import SimpleNamespace
import unittest

sys.dont_write_bytecode = True
PROJECT = Path(__file__).resolve().parents[1] / "road_texture"


class RestoredBaseline(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temporary = tempfile.TemporaryDirectory(prefix="road-agent-baseline-")
        cls.previous_workspace = os.environ.get("RTA_WORKSPACE")
        os.environ["RTA_WORKSPACE"] = cls.temporary.name
        sys.path.insert(0, str(PROJECT))
        spec = importlib.util.spec_from_file_location("road_agent_baseline_server", PROJECT / "server.py")
        cls.server = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.server)
        from fastapi.testclient import TestClient
        cls.client = TestClient(cls.server.app, raise_server_exceptions=False)

    @classmethod
    def tearDownClass(cls):
        cls.client.close()
        cls.server.mem.db.close()
        if cls.previous_workspace is None:
            os.environ.pop("RTA_WORKSPACE", None)
        else:
            os.environ["RTA_WORKSPACE"] = cls.previous_workspace
        sys.path.remove(str(PROJECT))
        cls.temporary.cleanup()

    def create_building(self):
        payload = {
            "name": self.id().split(".")[-1],
            "preset": "block",
            "levels": [
                {"kind": "floor", "h": 4, "rect": {"x": 0, "z": 0, "w": 10, "l": 8}},
                {"kind": "roof", "h": 1, "rect": {"x": 0, "z": 0, "w": 10, "l": 8}},
            ],
        }
        response = self.client.post("/api/buildings", json=payload)
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def test_health_and_static_interface(self):
        response = self.client.get("/api/health")
        self.assertEqual(response.status_code, 200, response.text)
        self.assertTrue(response.json()["ok"])
        self.assertEqual(response.json()["version"], "2026.10.18-coords20")
        self.assertEqual(Path(response.json()["workspace"]), Path(self.temporary.name).resolve())
        html = self.client.get("/")
        self.assertEqual(html.status_code, 200)
        self.assertIn('id="bdView"', html.text)
        for filename in ("app.js", "building.js", "building-shell.js", "building-model.js", "room-geometry.js", "opening-model.js", "opening-editor.js", "style-model.js", "style-editor.js", "scene-buildings.js", "plan-model.js", "plan-editor.js", "site-model.js", "site-editor.js", "wall-model.js", "wall-editor.js", "view3d.js"):
            script = self.client.get("/" + filename)
            self.assertEqual(script.status_code, 200, filename)
            self.assertIn("javascript", script.headers["content-type"])
        stylesheet = self.client.get("/building-shell.css")
        self.assertEqual(stylesheet.status_code, 200)
        self.assertIn("text/css", stylesheet.headers["content-type"])
        catalog=self.client.get('/building-catalog.json')
        self.assertEqual(catalog.status_code,200)
        self.assertEqual(len(catalog.json()['styles']),3)
        for material in catalog.json()['materials']:
            texture=self.client.get('/'+material['image'])
            self.assertEqual(texture.status_code,200,material['id'])
            self.assertIn('image/png',texture.headers['content-type'])

    def test_building_save_reload_update(self):
        building = self.create_building()
        bid = building["id"]
        self.assertEqual(self.client.get("/api/buildings/" + bid).json(), building)
        building["storeys"][0]["footprint"]["rect"]["w"] = 12
        saved = self.client.post("/api/buildings", json=building)
        self.assertEqual(saved.status_code, 200, saved.text)
        self.assertEqual(saved.json()["id"], bid)
        on_disk = json.loads((self.server.BUILDINGS / (bid + ".json")).read_text())
        self.assertEqual(on_disk["storeys"][0]["footprint"]["rect"]["w"], 12)
        entries = self.client.get("/api/buildings").json()["buildings"]
        self.assertEqual(sum(entry["id"] == bid for entry in entries), 1)

    def test_object_update_preserves_identity_and_exports_two_instances(self):
        import numpy as np
        from shapely.geometry import box
        from app import model3d, objects

        building = self.create_building()
        endpoint = "/api/buildings/" + building["id"] + "/object"
        first = self.client.post(endpoint)
        self.assertEqual(first.status_code, 200, first.text)
        oid = first.json()["id"]
        self.assertFalse(first.json()["updated"])
        adjusted = self.client.post("/api/objects/" + oid, json={"scale": 1.5, "turn": 1})
        self.assertEqual(adjusted.status_code, 200, adjusted.text)
        building = self.client.get("/api/buildings/" + building["id"]).json()
        building["storeys"][0]["footprint"]["rect"]["w"] = 12
        saved = self.client.post("/api/buildings", json=building)
        self.assertEqual(saved.status_code, 200, saved.text)
        second = self.client.post(endpoint)
        self.assertEqual(second.status_code, 200, second.text)
        meta = second.json()
        self.assertEqual(meta["id"], oid)
        self.assertTrue(meta["updated"])
        self.assertEqual((meta["scale"], meta["turn"], meta["width_m"]), (1.5, 1, 12))
        self.assertEqual(self.client.get("/api/buildings/" + building["id"]).json()["object"], oid)

        parts = objects.load_saved(self.server.OBJECTS / oid)
        all_positions = np.vstack([part["pos"] for part in parts])
        self.assertEqual(float(np.ptp(all_positions[:, 0])), 12)
        items = [
            {"id": "a", "object": oid, "x": 20, "y": 20, "a": 0},
            {"id": "b", "object": oid, "x": 40, "y": 20, "a": 0},
        ]
        scatter = {"objects": {oid: {"meta": meta, "parts": parts}},
                   "placements": [{"auto": {}, "items": items}]}
        images, materials, meshes = [], [], []
        stats = model3d._object_meshes(
            SimpleNamespace(kerb_surface=box(0, 0, 5, 5)), scatter,
            1, 1, 1, 100, 100, 0, images, materials, meshes,
        )
        self.assertEqual(stats["problems"], [])
        self.assertEqual(stats["copies"], 2)
        self.assertEqual(len(meshes), 1)
        self.assertEqual(len(meshes[0]["instances"]), 2)
        self.assertEqual(meshes[0]["instances"][0][0], (-30, 0, -30))
        self.assertEqual(meshes[0]["instances"][1][0], (-10, 0, -30))
        output = Path(self.temporary.name) / "two-buildings.glb"
        model3d.write_glb_scene(output, meshes, materials, images)
        raw = output.read_bytes()
        self.assertEqual(raw[:4], b"glTF")
        self.assertEqual(struct.unpack_from("<I", raw, 8)[0], len(raw))

    def test_delete_source_keeps_reusable_object(self):
        building = self.create_building()
        bid = building["id"]
        made = self.client.post("/api/buildings/" + bid + "/object")
        self.assertEqual(made.status_code, 200, made.text)
        oid = made.json()["id"]
        self.assertEqual(self.client.delete("/api/buildings/" + bid).status_code, 200)
        self.assertEqual(self.client.get("/api/buildings/" + bid).status_code, 404)
        objects = self.client.get("/api/objects").json()["objects"]
        self.assertTrue(any(item["id"] == oid for item in objects))


if __name__ == "__main__":
    unittest.main(verbosity=2)
