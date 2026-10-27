"""Schema and migration invariants, independent of any running server."""
from copy import deepcopy
import json
from pathlib import Path
import sys
import unittest

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "road_texture"))
from app import building_model as model, buildings


def legacy():
    return json.loads((ROOT / "tests/fixtures/building-v1.json").read_text())


def structural():
    result = model.check({"name": "Room design", "levels": [{"h": 4}]}, "222222222222")
    result["storeys"][0].update({
        "walls": [
            {"id": "wall_ab", "start": {"x": 0, "z": 0}, "end": {"x": 10, "z": 0}, "materials": {"left": "plaster"}},
            {"id": "wall_bc", "start": {"x": 10, "z": 0}, "end": {"x": 5, "z": 10}},
            {"id": "wall_ca", "start": {"x": 5, "z": 10}, "end": {"x": 0, "z": 0}},
        ],
        "rooms": [{"id": "room_one", "name": "Studio", "boundary": [
            {"wall_id": "wall_ab"}, {"wall_id": "wall_bc"}, {"wall_id": "wall_ca"}], "materials": {"floor": "concrete"}}],
        "openings": [{"id": "op_front", "wall_id": "wall_ab", "offset_m": 2, "width_m": 1.2, "height_m": 2.1}],
    })
    return model.check(result)


class BuildingModelTests(unittest.TestCase):
    def test_legacy_migration_is_stable_non_mutating_and_idempotent(self):
        raw = legacy(); original = deepcopy(raw)
        first = model.check(raw, "aaaaaaaaaaaa")
        self.assertEqual(first, model.check(raw, "aaaaaaaaaaaa"))
        self.assertEqual(first, model.check(first))
        self.assertEqual(raw, original)
        self.assertEqual(first["object"], raw["object"])
        self.assertNotEqual(first["storeys"][0]["id"], model.check(raw, "bbbbbbbbbbbb")["storeys"][0]["id"])

    def test_legacy_shape_elevation_and_mesh_are_preserved(self):
        result = model.check(legacy(), "aaaaaaaaaaaa")
        self.assertEqual([model.elevation(result, i) for i in range(4)], [0, 4, 7, 10])
        boxes = buildings.boxes(result)
        self.assertEqual(len(boxes), 3)
        self.assertEqual(boxes[0][3:], (-6, 10, 0, 4, -7, 5))
        self.assertEqual(boxes[-1][5:7], (10, 10.6))
        self.assertEqual(len(buildings.parts(result)), 3)

    def test_legacy_roof_normalization_keeps_original_identity(self):
        raw = {"levels": [{"kind": "roof", "h": 1}, {"h": 4}, {"kind": "roof", "h": 2}]}
        result = model.check(raw, "aaaaaaaaaaaa")
        self.assertEqual([s["kind"] for s in result["storeys"]], ["floor", "roof"])
        self.assertEqual(result["storeys"][-1]["id"], model.legacy_id("aaaaaaaaaaaa", "levels/2", "sty"))

    def test_reordering_preserves_storey_and_footprint_ids(self):
        result = model.check(legacy(), "aaaaaaaaaaaa")
        before = {s["id"]: deepcopy(s["footprint"]) for s in result["storeys"]}
        result["storeys"][0], result["storeys"][1] = result["storeys"][1], result["storeys"][0]
        saved = model.check(result)
        self.assertEqual(before, {s["id"]: s["footprint"] for s in saved["storeys"]})

    def test_structural_records_and_material_references_round_trip(self):
        result = structural()
        self.assertEqual(result, model.check(json.loads(json.dumps(result))))
        self.assertTrue(model.has_structure(result))
        self.assertEqual(result["storeys"][0]["walls"][0]["materials"]["left"], "plaster")

    def test_structural_design_does_not_silently_export_boxes(self):
        with self.assertRaisesRegex(ValueError, "Structural"):
            buildings.parts(structural())

    def test_invalid_and_future_inputs_are_rejected(self):
        base = model.check(legacy(), "aaaaaaaaaaaa")
        cases = []
        for key, value in [("schema_version", 99), ("units", "cm"), ("revision", -1), ("positions", [])]:
            changed = deepcopy(base); changed[key] = value; cases.append(changed)
        changed = deepcopy(base); changed["storeys"][0]["height_m"] = float("inf"); cases.append(changed)
        changed = deepcopy(base); changed["storeys"][1]["id"] = changed["storeys"][0]["id"]; cases.append(changed)
        changed = deepcopy(base); changed["storeys"][0]["footprint"]["id"] = changed["storeys"][0]["id"]; cases.append(changed)
        changed = deepcopy(base); changed["storeys"] = list(reversed(changed["storeys"])); cases.append(changed)
        cases += [{"levels": {"unexpected": True}}, {"storeys": []}, {"schema_version": True}]
        for case in cases:
            with self.subTest(case=case), self.assertRaises(ValueError): model.check(case)

    def test_cross_storey_missing_and_duplicate_references_are_rejected(self):
        base = structural()
        cases = []
        changed = deepcopy(base); changed["storeys"][0]["rooms"][0]["boundary"][0]["wall_id"] = "wall_missing"; cases.append(changed)
        changed = deepcopy(base); changed["storeys"][0]["openings"][0]["wall_id"] = "wall_missing"; cases.append(changed)
        changed = deepcopy(base); changed["storeys"][0]["walls"][1]["id"] = "wall_ab"; cases.append(changed)
        changed = deepcopy(base); changed["storeys"][0]["openings"][0]["offset_m"] = 9.5; cases.append(changed)
        changed = deepcopy(base); changed["storeys"][0]["openings"][0]["sill_m"] = 3; cases.append(changed)
        changed = deepcopy(base); changed["storeys"][0]["walls"][0]["end"] = {"x": 0, "z": 0}; cases.append(changed)
        for case in cases:
            with self.subTest(case=case), self.assertRaises(ValueError): model.check(case)


if __name__ == "__main__": unittest.main(verbosity=2)
