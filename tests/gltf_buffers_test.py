"""Byte-layout regressions: valid interleaving, invalid spans and GLB chunk parsing."""
import copy
import json
from pathlib import Path
import struct
import sys
import unittest

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'road_texture'))
from app.gltf_buffers import read_glb, validate_buffers


def interleaved_glb(count=29353):
    vertices = np.zeros((count, 6), dtype='<f4')
    vertices[:, 0] = np.arange(count) % 173 * .1
    vertices[:, 1] = 1
    vertices[:, 2] = np.arange(count) // 173 * .1
    positions = vertices.tobytes()[:-12]
    indices = np.arange(count // 3 * 3, dtype='<u2')
    document = {'asset': {'version': '2.0'}, 'scene': 0, 'scenes': [{'nodes': [0]}],
                'nodes': [{'mesh': 0}], 'meshes': [{'primitives': [{'attributes': {'POSITION': 0}, 'indices': 1}]}],
                'buffers': [{'byteLength': len(positions) + indices.nbytes}],
                'bufferViews': [{'buffer': 0, 'byteLength': len(positions), 'byteStride': 24},
                                {'buffer': 0, 'byteOffset': len(positions), 'byteLength': indices.nbytes}],
                'accessors': [{'bufferView': 0, 'componentType': 5126, 'count': count, 'type': 'VEC3',
                               'min': vertices[:, :3].min(0).tolist(), 'max': vertices[:, :3].max(0).tolist()},
                              {'bufferView': 1, 'componentType': 5123, 'count': len(indices), 'type': 'SCALAR'}]}
    return document, positions + indices.tobytes()


def glb_bytes(document, binary, before_bin=b''):
    text = json.dumps(document, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    payload = binary + b'\0' * (-len(binary) % 4)
    return (struct.pack('<III', 0x46546C67, 2, 28 + len(text) + len(before_bin) + len(payload)) +
            struct.pack('<II', len(text), 0x4E4F534A) + text + before_bin +
            struct.pack('<II', len(payload), 0x004E4942) + payload)


class BufferLayoutTests(unittest.TestCase):
    def test_valid_short_stride_is_not_treated_as_truncated_vertex_data(self):
        document, binary = interleaved_glb()
        self.assertEqual(document['accessors'][0]['count'] * 24 // 4, 176118)
        original = copy.deepcopy(document), binary
        validate_buffers(document, binary)
        self.assertEqual((document, binary), original, 'validation leaves all original vertices and indices intact')

    def test_unknown_chunk_is_skipped_and_original_binary_is_preserved(self):
        document, binary = interleaved_glb()
        unknown = struct.pack('<II', 4, 0x12345678) + b'TEST'
        actual, payload = read_glb(glb_bytes(document, binary, unknown))
        self.assertEqual(actual, document)
        self.assertEqual(payload[:len(binary)], binary)
        validate_buffers(actual, payload)

    def test_incomplete_index_and_vertex_accessors_fail_before_loading(self):
        for index, count, expected in [(1, 176118, r'accessor 1 needs 352236 bytes'),
                                       (0, 29354, r'accessor 0 needs 704484 bytes')]:
            with self.subTest(index=index):
                document, binary = interleaved_glb()
                document['accessors'][index]['count'] = count
                with self.assertRaisesRegex(ValueError, expected):
                    validate_buffers(document, binary)

    def test_view_cannot_read_neighboring_data_or_container_padding(self):
        document, binary = interleaved_glb(6)
        document['bufferViews'][0]['byteLength'] -= 4
        with self.assertRaisesRegex(ValueError, 'accessor 0 needs 132 bytes.*contains 128'):
            validate_buffers(document, binary)
        document, binary = interleaved_glb(6)
        document['bufferViews'][1]['byteLength'] += 4
        with self.assertRaisesRegex(ValueError, 'buffer view 1 extends beyond'):
            validate_buffers(document, binary + b'\0' * 4)

    def test_corrupt_container_fails_with_clear_errors(self):
        document, binary = interleaved_glb(6)
        raw = glb_bytes(document, binary)
        for data, message in [(raw[:10], 'header'), (raw[:-4], 'file length'),
                              (b'bad!' + raw[4:], 'glTF 2.0')]:
            with self.subTest(message=message), self.assertRaisesRegex(ValueError, message):
                read_glb(data)
        document['buffers'][0]['byteLength'] = len(binary) + 100
        with self.assertRaisesRegex(ValueError, 'binary buffer is shorter'):
            read_glb(glb_bytes(document, binary))

    def test_sparse_and_matrix_storage_bounds_are_checked(self):
        document = {'buffers': [{'byteLength': 16}],
                    'bufferViews': [{'buffer': 0, 'byteLength': 4}, {'buffer': 0, 'byteOffset': 4, 'byteLength': 12}],
                    'accessors': [{'componentType': 5126, 'type': 'VEC3', 'count': 3,
                                   'sparse': {'count': 1, 'indices': {'bufferView': 0, 'componentType': 5121},
                                              'values': {'bufferView': 1}}}]}
        validate_buffers(document, bytes(16))
        document['bufferViews'][1]['byteLength'] = 8
        with self.assertRaisesRegex(ValueError, 'sparse values needs 12 bytes'):
            validate_buffers(document, bytes(16))
        matrix = {'buffers': [{'byteLength': 23}], 'bufferViews': [{'buffer': 0, 'byteLength': 23}],
                  'accessors': [{'bufferView': 0, 'componentType': 5121, 'type': 'MAT3', 'count': 2}]}
        validate_buffers(matrix, bytes(23))


if __name__ == '__main__':
    unittest.main()
