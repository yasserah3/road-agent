"""Scene assembly stores an image shared by many objects once."""
import sys, tempfile, unittest
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'road_texture'))
from app import native_glb as NG


class MergeImages(unittest.TestCase):
    def test_identical_images_from_different_object_files_are_stored_once(self):
        import trimesh
        from PIL import Image
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            picture = Image.fromarray((np.random.default_rng(1).random((64, 64, 3)) * 255).astype('uint8'))
            other = Image.fromarray((np.random.default_rng(2).random((64, 64, 3)) * 255).astype('uint8'))
            paths = []
            for i, image in enumerate([picture, picture, other]):
                m = trimesh.creation.box(extents=[2, 2, 2]); m.apply_translation([i * 5, 0, 0])
                m.visual = trimesh.visual.TextureVisuals(uv=np.random.rand(len(m.vertices), 2), image=image)
                path = tmp / f'object{i}.glb'; trimesh.Scene(m).export(path); paths.append(path)
            entries = []
            for path in paths:
                doc, _ = NG.read(path)
                nodes = [r['node'] for r in NG.records(doc)]
                entries.append((path, set(nodes), np.eye(4), {'id': path.stem}))
            out = tmp / 'scene.glb'
            NG.merge(entries, out)
            doc, binary = NG.read(out)
            self.assertEqual(len(doc['images']), 2, 'the shared picture is stored once, the other one too')
            self.assertEqual(len(doc['textures']), 3, 'each object keeps its own texture record')
            self.assertEqual({t['source'] for t in doc['textures']}, {0, 1})
            for image in doc['images']:
                view = doc['bufferViews'][image['bufferView']]
                self.assertEqual(binary[view.get('byteOffset', 0):view.get('byteOffset', 0) + 8], b'\x89PNG\r\n\x1a\n')


if __name__ == '__main__':
    unittest.main()
