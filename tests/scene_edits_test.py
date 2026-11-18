import math
import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'road_texture'))
from app import scene_edits as SE


class SceneEditsTests(unittest.TestCase):
    def state(self):
        return {'format': 'road-agent-web', 'scene': {'object': {'type': 'Scene', 'children': [{'uuid': 'villa', 'type': 'Mesh', 'matrix': [1]*16}]}, 'materials': [{'uuid': 'm', 'map': 't', 'roughness': .8}], 'textures': [{'uuid': 't', 'image': 'image'}], 'images': [{'uuid': 'image', 'url': 'data:image/png;base64,AAAA'}], 'geometries': [{'uuid': 'geometry', 'data': {'huge': 'unchanged'}}]}}

    def test_commit_preserves_geometry_and_maps_and_composes_xyz_matrix(self):
        source = self.state()
        patch = {'objects': {'villa': {'position': [5,6,7], 'rotation': [0,math.pi/2,0], 'scale': [2,3,4]}}, 'materials': {'m': {'values': {'roughness': .1}, 'maps': {'map': {'uuid': 'tile', 'source': 't', 'repeat': [3,4]}}}}}
        result = SE.apply(source, patch)
        self.assertIs(result['scene']['geometries'], source['scene']['geometries'])
        matrix = result['scene']['object']['children'][0]['matrix']
        self.assertEqual(matrix[12:15], [5,6,7])
        self.assertAlmostEqual(matrix[2], -2)
        self.assertAlmostEqual(matrix[8], 4)
        self.assertEqual(source['scene']['materials'][0]['roughness'], .8)
        self.assertEqual(result['scene']['materials'][0]['roughness'], .1)
        self.assertEqual(result['scene']['textures'][-1]['image'], 'image')
        self.assertEqual(len(result['scene']['images']), 1)

    def test_invalid_coordinates_and_unknown_targets_cannot_commit(self):
        for patch in [{'objects': {'villa': {'position': [float('nan'),0,0]}}}, {'objects': {'missing': {'visible': False}}}, {'materials': {'missing': {'values': {'roughness': .1}}}}, {'materials': {'m': {'values': {'roughness': 2}}}}]:
            with self.assertRaises(ValueError):
                SE.apply(self.state(), patch)

    def test_replacing_a_compressed_map_restores_ordinary_texture_format_and_mipmaps(self):
        state = self.state()
        state['scene']['textures'][0].update(format=36492, generateMipmaps=False, userData={'rtaKTX2': True})
        result = SE.apply(state, {'materials': {'m': {'maps': {'map': {'uuid': 'replacement', 'source': 't', 'url': 'data:image/png;base64,AAAA'}}}}})
        texture = next(t for t in result['scene']['textures'] if t['uuid'] == 'replacement')
        self.assertEqual(texture['format'], 1023)
        self.assertTrue(texture['generateMipmaps'])
        self.assertNotIn('rtaKTX2', texture['userData'])


if __name__ == '__main__':
    unittest.main()
