"""Regression tests for bounded patch workers and preview point-cloud budgets."""
import io
import json
import os
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "road_texture"))
from app import patches as PT
from app import pointcloud as PC


class PatchWorkerBudget(unittest.TestCase):
    @patch.object(PT.os, "cpu_count", return_value=32)
    @patch.object(PT, "free_gb", return_value=64.0)
    def test_worker_count_has_a_hard_ceiling(self, _free, _cpu):
        self.assertEqual(PT.workers(), PT.MAX_PATCH_WORKERS)
        self.assertEqual(PT.MAX_PATCH_WORKERS, 3)

    @patch.object(PT.os, "cpu_count", return_value=32)
    @patch.object(PT, "free_gb", return_value=4.0)
    def test_low_free_memory_reduces_workers_to_one(self, _free, _cpu):
        self.assertEqual(PT.workers(), 1)

    @patch.object(PT.os, "cpu_count", return_value=32)
    @patch.object(PT, "free_gb", return_value=None)
    def test_unknown_memory_uses_conservative_fallback(self, _free, _cpu):
        self.assertEqual(PT.workers(), 2)

    @patch.object(PT.os, "cpu_count", return_value=32)
    @patch.object(PT, "free_gb", return_value=64.0)
    def test_environment_setting_can_reduce_but_not_exceed_hard_cap(self, _free, _cpu):
        with patch.dict(os.environ, {"ROAD_AGENT_PATCH_WORKERS": "1"}):
            self.assertEqual(PT.workers(), 1)
        with patch.dict(os.environ, {"ROAD_AGENT_PATCH_WORKERS": "99"}):
            self.assertEqual(PT.workers(), PT.MAX_PATCH_WORKERS)

    def test_texture_pool_is_the_same_global_pool_as_3d_patch_generation(self):
        from app import tiled as TL
        shared_pool = object()
        with patch.object(PT, "shared_pool", return_value=shared_pool) as shared:
            self.assertIs(TL.pool(), shared_pool)
            shared.assert_called_once_with()

    def test_satellite_analysis_uses_the_same_global_pool(self):
        from app import sat_analysis as SA
        shared_pool = object()
        with patch.object(PT, "shared_pool", return_value=shared_pool) as shared:
            self.assertIs(SA.pool(), shared_pool)
            shared.assert_called_once_with()

    def test_worker_kinds_map_to_independent_processing_stages(self):
        self.assertEqual(PT.worker_stage({"kind": "sat_prepare"}), "satellite_prepare")
        self.assertEqual(PT.worker_stage({"kind": "tile"}), "satellite_analysis")
        self.assertEqual(PT.worker_stage({"kind": "texture_tile"}), "texture_synthesis")
        self.assertEqual(PT.worker_stage({"kind": "finish_tile"}), "texture_finishing")
        self.assertEqual(PT.worker_stage({"kind": "patch"}), "geometry")
        self.assertEqual(PT.worker_stage({"stage": "decals"}), "decals")

    def test_specialized_stage_caps_stay_inside_the_single_pool(self):
        self.assertEqual(PT.SPECIALIZED_STAGE_LIMITS["satellite_prepare"], 1)
        self.assertEqual(PT.SPECIALIZED_STAGE_LIMITS["satellite_analysis"], 2)
        self.assertEqual(PT.SPECIALIZED_STAGE_LIMITS["texture_synthesis"], 2)
        self.assertEqual(PT.SPECIALIZED_STAGE_LIMITS["geometry"], 1)
        self.assertEqual(PT.SPECIALIZED_STAGE_LIMITS["texture_finishing"], 1)
        self.assertLessEqual(max(PT.SPECIALIZED_STAGE_LIMITS.values()), PT.MAX_PATCH_WORKERS)

    def test_exclusive_decal_stage_is_recorded_by_master_scheduler(self):
        pool = PT.Pool(n=1)
        try:
            result = pool.run_exclusive("decals", lambda: "completed")
            self.assertEqual(result, "completed")
            state = pool.status()
            self.assertFalse(state["exclusive_active"])
            self.assertEqual(state["stages"]["decals"]["completed"], 1)
            self.assertIn("peak_worker_gb", state["stages"]["decals"])
            with self.assertRaisesRegex(RuntimeError, "decal failure"):
                pool.run_exclusive("decals", lambda: (_ for _ in ()).throw(RuntimeError("decal failure")))
            self.assertEqual(pool.status()["stages"]["decals"]["failed"], 1)
        finally:
            for proc in pool.procs:
                if proc is not None:
                    proc.kill()

    def test_texture_worker_recycles_after_a_larger_batch(self):
        tasks = "".join(json.dumps({"kind": "texture_tile", "id": str(i)}) + "\n"
                        for i in range(PT.TEXTURE_WORKER_MAX_JOBS))
        output = io.StringIO()
        from app import tiled as TL
        with (
            patch("sys.stdin", io.StringIO(tasks)),
            patch("sys.stdout", output),
            patch("sys.stderr", io.StringIO()),
            patch.dict(TL.TASKS, {"texture_tile": lambda task: {"id": task["id"]}}),
        ):
            PT._worker()
        rows = [json.loads(line) for line in output.getvalue().splitlines()]
        self.assertEqual(len(rows), PT.TEXTURE_WORKER_MAX_JOBS)
        self.assertTrue(rows[-1].get("_recycle_worker"))

    def test_worker_recycles_after_bounded_number_of_jobs(self):
        tasks = "".join(json.dumps({
            "kind": "prepare", "store": "s", "mask": "m", "base": None,
            "output_scale": 1, "mpp": 1, "result": "r", "markings": None,
            "variation": "v"
        }) + "\n" for _ in range(PT.WORKER_MAX_JOBS))
        output = io.StringIO()
        with patch("sys.stdin", io.StringIO(tasks)), patch("sys.stdout", output), patch("sys.stderr", io.StringIO()), patch.object(PT, "prepare"):
            PT._worker()
        rows = [json.loads(line) for line in output.getvalue().splitlines()]
        self.assertEqual(len(rows), PT.WORKER_MAX_JOBS)
        self.assertTrue(rows[-1].get("_recycle_worker"))
        self.assertFalse(any(row.get("_recycle_worker") for row in rows[:-1]))


class PointCloudBudget(unittest.TestCase):
    def test_preview_budgets_are_bounded(self):
        self.assertEqual(PC.MAX_POINTS, 1_200_000)
        self.assertEqual(PC.OBJECT_POINTS, 150_000)
        self.assertEqual(PC.MAX_AREA_M2, 36_000_000)
        self.assertLessEqual(PC.OBJECT_INSTANCES_MAX * 8, PC.OBJECT_POINTS)

    def test_build_respects_total_terrain_and_object_point_budgets(self):
        import numpy as np
        road = np.ones((24, 24), dtype=bool)
        colours = np.full((24, 24, 3), 120, dtype=np.uint8)
        obj = (12.0, 0.0, 0.0, 0.2, 0.2, 0.2, 0.0)
        objects = [obj] * (PC.OBJECT_INSTANCES_MAX + 50)
        data = PC.build(road, colours, 1.0, 10.0, objects=objects)
        head, positions, _ = PC.read(data)
        self.assertEqual(head["count"], len(positions))
        self.assertLessEqual(head["count"], PC.MAX_POINTS + PC.OBJECT_INSTANCES_MAX * 8)


if __name__ == "__main__":
    unittest.main()
