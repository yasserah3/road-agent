"""Traffic streets exported with the 3D model: world metres, widths and lanes each way."""
from pathlib import Path
from types import SimpleNamespace
import sys
import unittest
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'road_texture'))
from app import model3d as M3


def mesh():
    # texture pixels; 0.5 m per pixel; a 100 x 100 px picture centred on the origin
    pts = np.array([[10.0, 50.0], [90.0, 50.0]])
    v = [(x, y) for x in range(0, 101, 10) for y in (40, 50, 60)]
    return SimpleNamespace(v=v, streets={
        1: {'pts': pts, 'hw': np.array([10.0, 10.0]), 'dash': {'street_m': 12.0, 'sides': None}},
        2: {'pts': np.array([[50.0, 50.0], [50.0, 95.0]]), 'hw': np.array([4.0, 4.0]), 'dash': {'street_m': 4.0, 'sides': [1, 0]}, 'inner': True},
    })


class TrafficStreetsTest(unittest.TestCase):
    def test_streets_in_world_metres_with_lanes(self):
        m = mesh(); world = np.column_stack([np.zeros(len(m.v)), np.full(len(m.v), .3), np.zeros(len(m.v))])
        out = M3._traffic(m, world, .5, 100, 100)
        main = next(s for s in out if s['id'] == '1')
        self.assertEqual(main['pts'][0], [-20.0, .3, 0.0]); self.assertEqual(main['pts'][-1], [20.0, .3, 0.0])
        self.assertEqual(len(main['pts']), 21, 'a point every 2 m')
        self.assertEqual(main['width_m'], 12.0); self.assertEqual(main['lanes'], [2, 2])
        one_way = next(s for s in out if s['id'] == '2')
        self.assertEqual(one_way['lanes'], [1, 0]); self.assertTrue(one_way['inner'])

    def test_a_patch_keeps_its_own_runs_with_one_point_past_each_cut(self):
        m = mesh(); world = np.zeros((len(m.v), 3))
        out = M3._traffic(m, world, .5, 100, 100, keep_world=(-25, -25, 0, 25))
        main = next(s for s in out if s['id'].startswith('1'))
        xs = [p[0] for p in main['pts']]
        self.assertLessEqual(min(xs), -20); self.assertGreaterEqual(max(xs), 0); self.assertLessEqual(max(xs), 2)

    def test_empty_mesh(self):
        self.assertEqual(M3._traffic(SimpleNamespace(v=[], streets={}), np.zeros((0, 3)), .5, 10, 10), [])


if __name__ == '__main__':
    unittest.main()
