"""Uploads, truncation protection, bulk imports and multi-map material requests."""
import io
import json
import struct
import time
from pathlib import Path
from unittest.mock import patch
import numpy as np
from PIL import Image
from phase0_smoke import RestoredBaseline


class ModelUploads(RestoredBaseline):
    def ok(self, response):
        self.assertEqual(response.status_code, 200, response.text[:1000])
        return response.json()

    def upload(self, data, name='model.glb'):
        upload = self.ok(self.client.post('/api/model-uploads', json={'name': name, 'size': len(data)}))
        for offset in range(0, len(data), upload['chunk_bytes']):
            self.ok(self.client.put('/api/model-uploads/' + upload['id'], params={'offset': offset},
                                    content=data[offset:offset + upload['chunk_bytes']]))
        return upload['id']

    def model(self, count=3):
        import trimesh
        scene = trimesh.Scene()
        for i in range(count):
            matrix = trimesh.transformations.rotation_matrix(.37 + i * .2, [0, 1, 0])
            matrix[:3, 3] = [31 + i * 12, 5 + i, -47 + i * 7]
            scene.add_geometry(trimesh.creation.box([2, 4, 6]), node_name=f'Villa_{i}', transform=matrix)
        return scene.export(file_type='glb')

    def test_upload_offsets_incomplete_files_and_limits(self):
        upload = self.ok(self.client.post('/api/model-uploads', json={'name': '../villa.glb', 'size': 20}))
        self.assertEqual(upload['name'], 'villa.glb')
        url = '/api/model-uploads/' + upload['id']
        self.ok(self.client.put(url + '?offset=0', content=b'abcd'))
        self.assertEqual(self.client.put(url + '?offset=0', content=b'abcd').status_code, 409)
        self.assertEqual(self.ok(self.client.get(url))['offset'], 4)
        failed = self.client.post('/api/layout-geometry', data={'upload_id': upload['id'], 'mode': 'geometry'})
        self.assertEqual(failed.status_code, 400)
        self.assertIn('received 4 of 20 bytes', failed.text)
        self.ok(self.client.delete(url))
        self.assertEqual(self.client.get(url).status_code, 404)
        self.assertEqual(self.client.delete('/api/model-uploads/not-an-id').status_code, 400)
        import os
        with patch.dict(os.environ, {'RTA_MAX_IMPORT_MB': '300'}):
            settings = self.ok(self.client.get('/api/model-uploads/settings'))
            self.assertEqual(settings['max_bytes'], 300 * 1048576)
            self.assertEqual(self.client.post('/api/model-uploads', json={'name': 'large.glb', 'size': 301 * 1048576}).status_code, 413)
            accepted = self.ok(self.client.post('/api/model-uploads', json={'name': 'large.glb', 'size': 280 * 1048576}))
            self.ok(self.client.delete('/api/model-uploads/' + accepted['id']))

    def test_chunk_import_and_bulk_apply_preserve_world_matrices(self):
        from app import native_glb as NG
        from app.gltf_buffers import read_glb
        original = self.model(120)
        upload = self.upload(original)
        scene = self.ok(self.client.post('/api/imported-scenes', json={'name': 'Coordinates'}))
        base = '/api/imported-scenes/' + scene['id']
        staged = self.ok(self.client.post(base + '/imports', data={'upload_id': upload}))
        self.assertEqual(staged['origin'], [0, 0, 0])
        self.assertEqual(self.client.get('/api/model-uploads/' + upload).status_code, 404)
        done = self.ok(self.client.post(base + '/imports/' + staged['id'] + '/apply', json={'revision': scene['revision'], 'groups': staged['groups']}))
        self.assertEqual(len(done['layers']), 120)
        output, _ = read_glb(self.client.get(done['url']).content)
        expected, _ = read_glb(original)
        for actual, source in zip(NG.records(output), NG.records(expected)):
            np.testing.assert_allclose(actual['world'], source['world'], atol=1e-6)
        again = self.client.post(base + '/imports/' + staged['id'] + '/apply', json={'revision': done['revision'], 'groups': staged['groups']})
        self.assertEqual(again.status_code, 400)
        self.assertEqual(len(self.ok(self.client.get(base))['layers']), 120)

    def test_truncated_glb_reports_actual_and_expected_bytes_and_never_adds_objects(self):
        raw = self.model()
        upload = self.upload(raw[:-4])
        scene = self.ok(self.client.post('/api/imported-scenes', json={}))
        base = '/api/imported-scenes/' + scene['id']
        response = self.client.post(base + '/imports', data={'upload_id': upload})
        self.assertEqual(response.status_code, 400)
        self.assertIn(f'{len(raw):,} bytes', response.text)
        self.assertIn(f'{len(raw)-4:,} bytes', response.text)
        self.assertEqual(self.ok(self.client.get(base))['items'], [])

    def test_fbx_conversion_failures_are_distinct_from_glb_header_errors(self):
        upload = self.upload(b'not actually an FBX', 'bad.fbx')
        scene = self.ok(self.client.post('/api/imported-scenes', json={}))
        with patch('app.layout_geometry.convert', side_effect=ValueError('Blender could not convert this FBX. See conversion.log.')):
            result = self.client.post('/api/imported-scenes/' + scene['id'] + '/imports', data={'upload_id': upload})
        self.assertEqual(result.status_code, 400)
        self.assertIn('Blender could not convert', result.text)
        self.assertNotIn('GLB header', result.text)

    def test_background_import_returns_before_conversion_and_health_stays_responsive(self):
        import threading
        entered, release = threading.Event(), threading.Event()
        data = self.model(1)
        upload = self.upload(data, 'test.fbx')
        scene = self.ok(self.client.post('/api/imported-scenes', json={}))
        base = '/api/imported-scenes/' + scene['id'] + '/imports'
        def convert(source):
            entered.set()
            if not release.wait(10):raise ValueError('Test conversion was not released.')
            target=source.with_suffix('.glb');target.write_bytes(data);return target
        with patch('app.layout_geometry.convert', side_effect=convert):
            try:
                job = self.ok(self.client.post(base + '/start', data={'upload_id': upload}))
                self.assertEqual(job['state'], 'running')
                self.assertTrue(entered.wait(3))
                self.ok(self.client.get('/api/health'))
            finally:release.set()
            deadline=time.monotonic()+10
            while job['state']=='running' and time.monotonic()<deadline:
                time.sleep(.02);job=self.ok(self.client.get(base+'/jobs/'+job['id']))
            self.assertEqual(job['state'], 'ready', job)
        self.assertEqual(job['result']['origin'], [0,0,0])

    def test_fifty_six_maps_upload_without_multipart_file_spooling(self):
        tiles = [1001, 1002, 1003, 1011, 1012, 1013, 1021]
        channels = ['base_color', 'roughness', 'metallic', 'specular', 'normal', 'ambient_occlusion', 'opacity', 'height']
        ids, assignments = [], []
        png = io.BytesIO();Image.new('RGB', (16, 16), (128, 128, 255)).save(png, 'PNG')
        for tile in tiles:
            for channel in channels:
                ids.append(self.upload(png.getvalue(), f'floors_{channel}.{tile}.png'))
                assignments.append({'channel': channel, 'tile': tile, 'normal_convention': 'opengl'})
        result = self.ok(self.client.post('/api/object-materials', data={'upload_ids': json.dumps(ids), 'assignments': json.dumps(assignments), 'kind': 'udim', 'name': '56-map floors'}))
        self.assertEqual(result['name'], '56-map floors')
        self.assertEqual(sorted(result['input_channels']), sorted(channels))
        self.assertFalse((Path(self.temporary.name) / 'object-materials' / result['id'] / 'pending').exists())
        self.assertEqual(list((Path(self.temporary.name) / 'model-uploads').iterdir()), [])

    def test_valid_glb_above_old_limit_imports_through_layout(self):
        # Legal, ignored extension chunk makes this 272 MB without changing geometry.
        raw = self.model(1)
        padding = 272 * 1048576
        identity = self.ok(self.client.post('/api/model-uploads', json={'name': 'large.glb', 'size': len(raw) + 8 + padding}))['id']
        header = struct.pack('<III', 0x46546c67, 2, len(raw) + 8 + padding)
        prefix = header + raw[12:] + struct.pack('<II', padding, 0x54534554)
        offset = 0
        chunk_size = 8 * 1048576
        chunk = prefix + b'\0' * (chunk_size - len(prefix))
        size = len(raw) + 8 + padding
        while offset < size:
            take = min(chunk_size, size - offset)
            response = self.ok(self.client.put('/api/model-uploads/' + identity, params={'offset': offset}, content=chunk[:take]))
            offset = response['offset']
            chunk = b'\0' * chunk_size
        job = self.ok(self.client.post('/api/layout-geometry', data={'upload_id': identity, 'mode': 'geometry'}))
        deadline = time.monotonic() + 30
        while job['state'] == 'running' and time.monotonic() < deadline:
            time.sleep(.05);job = self.ok(self.client.get('/api/layout-geometry/' + job['id']))
        self.assertEqual(job['state'], 'ready', job)
        source = Path(self.temporary.name) / 'layout-geometry' / job['id'] / 'source.glb'
        self.assertEqual(source.stat().st_size, size)
