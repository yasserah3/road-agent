"""A placement with a set number of copies: saved as laid, and laid out in 3D where the map shows them."""
import math, sys, unittest
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'road_texture'))
from app import placements as PL

OBJECTS = {'tree': {'meta': {'width_m': 2.0, 'depth_m': 2.0, 'height_m': 5.0, 'scale': 1.0, 'turn': 0}},
           'bench': {'meta': {'width_m': 2.0, 'depth_m': 0.6, 'height_m': 1.0, 'scale': 1.0, 'turn': 0}}}


class CopiesTests(unittest.TestCase):
    def test_each_copy_where_it_was_laid_in_the_placements_frame(self):
        p = {'object': 'tree', 'cx': 100, 'cy': 50, 'angle': 90, 'nx': 3, 'ny': 2, 'gap_x': 1, 'gap_y': 1,
             'free': {'count': 2, 'items': [{'id': 'f1', 'x': 2.0, 'y': 0.0, 'a': 0, 's': 1.0}, {'id': 'f2', 'x': -1.0, 'y': 3.0, 'a': 30, 's': 1.3}]}}
        out, layout = PL.copies_of(p, OBJECTS, {}, 0.5)
        self.assertEqual([c[3] for c in out], ['f1', 'f2'])
        self.assertEqual(layout['ids'], ['f1', 'f2'])
        c = np.array([50.0, 25.0])                                         # the centre in metres
        # turned 90°: the placement's X points down the image (+y), its Y to the left (-x)
        np.testing.assert_allclose(out[0][1], c + [0, 2.0], atol=1e-9)
        np.testing.assert_allclose(out[1][1], c + [-3.0, -1.0], atol=1e-9)
        self.assertAlmostEqual(out[0][2], math.radians(90))
        self.assertAlmostEqual(out[1][2], math.radians(120))
        self.assertEqual(out[1][4], 1.3)

    def test_a_package_copy_keeps_its_own_object_and_missing_ones_are_left_out(self):
        p = {'package': 'pk', 'seed': 1, 'length': 10, 'cx': 0, 'cy': 0, 'angle': 0, 'nx': 1, 'ny': 1, 'gap_x': 0, 'gap_y': 0,
             'free': {'items': [{'id': 'f1', 'x': 0, 'y': 0, 'object': 'bench'}, {'id': 'f2', 'x': 3, 'y': 0, 'object': 'gone'},
                                {'id': 'f3', 'x': 6, 'y': 0, 'object': 'tree'}]}}
        out, _ = PL.copies_of(p, OBJECTS, {'pk': {'slots': []}}, 1.0)
        self.assertEqual([(c[0], c[3]) for c in out], [('bench', 'f1'), ('tree', 'f3')])

    def test_without_a_number_the_grid_is_unchanged(self):
        p = {'object': 'bench', 'cx': 10, 'cy': 10, 'angle': 0, 'nx': 3, 'ny': 2, 'gap_x': 1, 'gap_y': 1}
        out, _ = PL.copies_of(p, OBJECTS, {}, 1.0)
        self.assertEqual(len(out), 6)
        self.assertTrue(all('-' in c[3] for c in out))


class SaveTests(unittest.TestCase):
    def test_saved_as_laid_and_bad_values_dropped(self):
        import importlib, os, tempfile
        os.environ.setdefault('RTA_WORKSPACE', tempfile.mkdtemp())
        server = importlib.import_module('server')
        raw = [{'object': 'tree', 'cx': 1, 'cy': 2, 'angle': 0, 'free': {'count': 3, 'seed': 9, 'next': 5, 'bounds': [-5, -5, 5, 5], 'items': [
            {'id': 'f1', 'x': 1, 'y': 2, 'a': 370, 's': 1.2}, {'id': 'f2', 'x': 'nan', 'y': 0}, {'id': '../x', 'x': 0, 'y': 0},
            {'id': 'f4', 'x': 0, 'y': 0, 's': 500, 'object': 'bench'}]}, 'turns': {'f1': 45}}]
        q = server._placement_list(raw)[0]
        self.assertEqual([i['id'] for i in q['free']['items']], ['f1', 'f4'])
        self.assertAlmostEqual(q['free']['items'][0]['a'], 10.0)
        self.assertEqual(q['free']['items'][1]['s'], 100.0)
        self.assertEqual(q['free']['items'][1]['object'], 'bench')
        self.assertEqual((q['free']['seed'], q['free']['next'], q['free']['bounds']), (9, 5, [-5.0, -5.0, 5.0, 5.0]))
        self.assertEqual(q['turns'], {'f1': 45.0})                         # free copy ids are copy ids
        curved = server._placement_list([{**raw[0], 'path': [[0, 0], [5, 5]]}])[0]
        self.assertNotIn('free', curved)                                   # a curve keeps its rows


if __name__ == '__main__':
    unittest.main()
