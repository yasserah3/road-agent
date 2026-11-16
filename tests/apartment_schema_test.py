"""Apartment-preset storeys: the server keeps how each storey was generated, and room checks
ignore floating-point noise at wall junctions, as the editor does."""
from pathlib import Path
import copy
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'road_texture'))
from app import building_model as BM, room_plan as RP


def building(generator):
    t = .2
    pts = [(-4.9, -2.9), (4.9, -2.9), (4.9, 2.9), (-4.9, 2.9)]
    walls = [{'id': f'wall_{i}', 'start': {'x': a[0], 'z': a[1]}, 'end': {'x': b[0], 'z': b[1]}, 'thickness_m': t, 'height_m': None, 'materials': {'left': None, 'right': None}}
             for i, (a, b) in enumerate(zip(pts, pts[1:] + pts[:1]))]
    storey = {'id': 'sty_a', 'kind': 'floor', 'height_m': 3.0, 'footprint': {'id': 'fp_a', 'kind': 'rectangle', 'rect': {'x': 0, 'z': 0, 'w': 10, 'l': 6}},
              'walls': walls, 'rooms': [{'id': 'room_a', 'name': 'Shop 1', 'boundary': [{'wall_id': w['id'], 'reversed': False} for w in walls], 'materials': {'floor': None, 'ceiling': None}, 'style_id': None}],
              'openings': [], 'generator': generator}
    return {'schema_version': 2, 'id': 'abcdefabcdef', 'revision': 0, 'name': 'Apartments', 'preset': 'apartments', 'units': 'm',
            'axes': {'up': 'Y', 'front': '-Z'}, 'defaults': {'wall_thickness_m': .2, 'slab_thickness_m': .2}, 'storeys': [storey]}


class ApartmentSchemaTest(unittest.TestCase):
    def test_generator_record_is_kept_and_validated(self):
        generator = {'kind': 'ground', 'seed': 12345, 'outline': [[-5, -3], [5, -3], [5, 3], [-5, 3]], 'core': {'x0': -1.5, 'x1': 1.5}}
        checked = BM.check(building(generator))
        self.assertEqual(checked['storeys'][0]['generator']['seed'], 12345)
        self.assertEqual(checked['storeys'][0]['generator']['core'], {'x0': -1.5, 'x1': 1.5})
        self.assertIsNone(BM.check(building(None))['storeys'][0].get('generator'))
        for bad in ({**generator, 'kind': 'tower'}, {**generator, 'outline': [[0, 0], [1, 0], [1, 1]]}, {**generator, 'seed': -1}, {**generator, 'extra': 1}):
            with self.assertRaises(Exception):
                BM.check(building(bad))

    def test_clear_width_ignores_floating_point_noise(self):
        noisy = [(-7.09, -2.6100000000000008), (-4.6, -2.6099999999999994), (-4.6, 6.9), (-7.090000000000001, 6.899999999999999)]
        self.assertTrue(RP.clear_width(noisy, .7))
        self.assertFalse(RP.clear_width([(0, 0), (.6, 0), (.6, 5), (0, 5)], .7))


if __name__ == '__main__':
    unittest.main()
