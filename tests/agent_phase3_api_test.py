import shutil
import struct
import tempfile
import unittest
from pathlib import Path
import sys

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "road_texture"))

from app.agent import AgentStore
from app.agent_training import Trainer
from app import agent_phase3 as P3


class AgentPhase3ApiTests(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="rta_p3_test_"))
        self.work = self.tmp / "work"
        self.data_src = self.tmp / "src_dataset"
        self.work.mkdir(parents=True)
        self.data_src.mkdir(parents=True)

        # Synthetic concrete material with explicit DirectX normal G=64 -> must invert to ~191 in OpenGL
        d_mat = self.data_src / "Materials" / "Concrete" / "Concrete_Day12_Set01"
        d_mat.mkdir(parents=True)
        (d_mat / "00_Prompt.txt").write_text("Description: Architectural grey concrete\n", encoding="utf-8")
        Image.fromarray(np.full((64, 64, 3), 135, np.uint8)).save(d_mat / "01_BaseColor.png")
        nrm = np.zeros((64, 64, 3), np.uint8)
        nrm[..., 0] = 128; nrm[..., 1] = 64; nrm[..., 2] = 240
        Image.fromarray(nrm).save(d_mat / "02_Normal_DirectX.png")
        Image.fromarray(np.full((64, 64), 200, np.uint8)).save(d_mat / "03_Roughness.png")

        # Synthetic 6-view sheet (1600x1200)
        d_mod = self.data_src / "3D Models" / "Tower" / "Tower_Day03_Set01"
        d_mod.mkdir(parents=True)
        (d_mod / "00_Prompt.txt").write_text("Description: Simple stepped tower massing\n", encoding="utf-8")
        panels = {
            "front": (28, 100, 528, 578), "back": (550, 100, 1050, 578),
            "left": (28, 634, 528, 1112), "right": (550, 634, 1050, 1112), "top": (1072, 634, 1572, 1112),
        }
        sheet = Image.new("RGB", (1600, 1200), (240, 240, 240))
        draw = ImageDraw.Draw(sheet)
        for k, (x1, y1, x2, y2) in panels.items():
            cx, cy = (x1 + x2) // 2, (y1 + y2) // 2
            draw.rectangle((cx - 100, cy - 100, cx + 100, cy + 100), fill=(180, 120, 80))
        sheet.save(d_mod / "01_Object_Sheet.png")

        self.store = AgentStore(self.work)
        self.tr = Trainer(self.work)
        self.tr.save_settings({"source": "folder", "folder": str(self.data_src)})
        # Populate sets deterministically using FolderSource + Trainer
        self.tr.start("all", "manual")
        import time
        for _ in range(80):
            st = self.tr.status()
            if st.get("job", {}).get("state") in ("done", "error", "stopped"):
                break
            time.sleep(0.1)
        self.assertEqual(self.tr.status()["job"]["state"], "done")

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_build_material_converts_directx_to_opengl_and_applies_variations(self):
        res = P3.build_material_from_dataset(self.tr, self.work, {"query": "concrete", "day": 12, "roughness_delta": 0.15})
        mid = res["material"]["id"]
        self.assertEqual(res["normal_converted_from"], "directx")
        nrm_g = int(np.asarray(Image.open(self.work / "object-materials" / mid / "normal.png"))[32, 32, 1])
        self.assertGreater(nrm_g, 150)  # inverted from 64 -> 191
        self.assertIn("rougher", res["material"]["name"])

    def test_build_model_from_sheet_produces_valid_glb(self):
        res = P3.build_model_from_sheet(self.tr, self.work, {"query": "tower", "height_m": 6.0})
        glb = self.work / "agent" / "phase3_models" / res["model"]["filename"]
        self.assertTrue(glb.is_file())
        raw = glb.read_bytes()
        magic, version, length = struct.unpack("<III", raw[:12])
        self.assertEqual(magic, 0x46546C67)
        self.assertEqual(version, 2)
        self.assertEqual(length, len(raw))
        self.assertGreater(res["model"]["triangles"], 100)
        self.assertAlmostEqual(res["model"]["size_m"][1], 6.0, places=1)

    def test_export_render_as_set_and_compare(self):
        import io
        b_buf, a_buf = io.BytesIO(), io.BytesIO()
        Image.fromarray(np.full((32, 32, 3), 180, np.uint8)).save(b_buf, format="PNG")
        Image.fromarray(np.full((32, 32, 3), 150, np.uint8)).save(a_buf, format="PNG")
        meta = self.store.save_render({"beauty": b_buf.getvalue(), "albedo": a_buf.getvalue()}, {"scene": "CI", "w": 32, "h": 32})

        exp = P3.export_render_as_set(self.store, self.tr, {"rid": meta["id"], "category": "CI_Renders", "learn": True})
        dest = Path(exp["path"])
        self.assertTrue((dest / "00_Prompt.txt").is_file())
        self.assertTrue((dest / "01_Beauty.png").is_file())
        self.assertTrue((dest / "01_Beauty.txt").is_file())
        self.assertTrue((dest / "02_Albedo.png").is_file())

        cmp_res = P3.compare_with_dataset(self.tr, {"measures": {"roughness.mean": 0.78}, "category": "concrete", "kind": "material"})
        self.assertGreater(cmp_res["sets"], 0)
        self.assertTrue(any("concrete" in m["category"].lower() for m in cmp_res["matches"]))


if __name__ == "__main__":
    unittest.main()
