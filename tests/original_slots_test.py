"""Exercise the staged module with installed GLB assembly, without editing installed code."""
import copy
import hashlib
import importlib.util
import inspect
import io
import json
from pathlib import Path
import struct
import sys
import tempfile
import threading
import unittest

from PIL import Image

import os
ROOT=Path(__file__).resolve().parents[1]
APP=Path(os.environ.get('RTA_TEST_APP',ROOT/'road_texture'))
sys.path.insert(0,str(APP))
from app import original_slots as OS,native_glb as NG,object_materials as OM
from fastapi import FastAPI
from fastapi.testclient import TestClient


def image_bytes(rgb):
    stream = io.BytesIO(); Image.new('RGB', (2, 2), rgb).save(stream, format='PNG'); return stream.getvalue()


def fixture():
    blob = bytearray(struct.pack('<9f', 0, 0, 0, 1, 0, 0, 0, 1, 0))
    uv = len(blob); blob.extend(struct.pack('<6f', 0, 0, 1, 0, 0, 1))
    start = len(blob); raw = image_bytes((125, 150, 190)); blob.extend(raw)
    info = {'index': 0, 'texCoord': 1, 'extensions': {'KHR_texture_transform': {'offset': [.125, .25], 'scale': [2, 3]}}}
    material = {'name': 'Original concrete', 'pbrMetallicRoughness': {'baseColorFactor': [.123456, .4, .6, 1], 'roughnessFactor': .73, 'metallicFactor': .12, 'baseColorTexture': copy.deepcopy(info)},
                'normalTexture': {**copy.deepcopy(info), 'scale': .65}, 'extras': {'source_marker': 'keep'},
                'extensions': {'KHR_materials_clearcoat': {'clearcoatFactor': .17}}}
    doc = {'asset': {'version': '2.0'}, 'buffers': [{'byteLength': len(blob)}],
           'bufferViews': [{'buffer': 0, 'byteOffset': 0, 'byteLength': 36}, {'buffer': 0, 'byteOffset': uv, 'byteLength': 24}, {'buffer': 0, 'byteOffset': start, 'byteLength': len(raw)}],
           'accessors': [{'bufferView': 0, 'componentType': 5126, 'count': 3, 'type': 'VEC3', 'min': [0, 0, 0], 'max': [1, 1, 0]}, {'bufferView': 1, 'componentType': 5126, 'count': 3, 'type': 'VEC2'}],
           'images': [{'bufferView': 2, 'mimeType': 'image/png'}], 'samplers': [{'wrapS': 33071, 'wrapT': 33648}], 'textures': [{'source': 0, 'sampler': 0}],
           'materials': [material, {'name': 'Untouched neighbor', 'pbrMetallicRoughness': {'roughnessFactor': .91}}],
           'meshes': [{'primitives': [{'attributes': {'POSITION': 0, 'TEXCOORD_0': 1, 'TEXCOORD_1': 1}, 'material': 0}]}],
           'nodes': [{'mesh': 0, 'name': 'Villa A'}, {'mesh': 0, 'name': 'Villa B', 'translation': [3, 0, 0]}],
           'scenes': [{'nodes': [0, 1]}], 'scene': 0, 'extensionsUsed': ['KHR_texture_transform', 'KHR_materials_clearcoat']}
    return doc, bytes(blob)


class OriginalSlotTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(); self.work = Path(self.temp.name); self.objects = self.work / 'objects'; self.objects.mkdir()
        self.oid = 'abc123abc123'; self.folder = self.objects / self.oid; self.folder.mkdir()
        self.source = self.work / 'shared.glb'; self.doc, self.binary = fixture(); NG.write(self.source, self.doc, self.binary)
        OM.save_json(self.folder / 'native-ref.json', {'source': '../../shared.glb', 'nodes': [0], 'transform': [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]})
        OM.save_json(self.folder / 'meta.json', {'id': self.oid, 'content_revision': 'revision1'})
        self.hash = hashlib.sha256(self.source.read_bytes()).hexdigest()
        self.app = FastAPI(); lock=threading.RLock()
        meta_for=lambda oid: json.loads((self.objects / oid / 'meta.json').read_text()) if (self.objects / oid / 'meta.json').exists() else None
        OM.register(self.app,self.work,self.objects,lock,meta_for)
        from app import model_uploads
        model_uploads.register(self.app,self.work)
        OS.register(self.app,self.work,self.objects,lock,meta_for)
        self.client = TestClient(self.app); self.url = f'/api/objects/{self.oid}/materials/0/original'

    def tearDown(self): self.client.close(); self.temp.cleanup()

    def save(self, payload, files=None):
        return self.client.post(self.url, data={'payload': json.dumps(payload)}, files=files or [])

    def test_original_reads_without_any_library_material(self):
        data = self.client.get(self.url).json(); self.assertEqual(data['values']['base_color'][0], .123456); self.assertTrue(data['maps']['base_color']['present'])
        self.assertEqual(self.client.get(data['maps']['base_color']['url']).status_code, 200)

    def test_factor_roundtrip_preserves_source_uv_extensions_and_other_objects(self):
        response = self.save({'revision': 'revision1', 'values': {'roughness': .22, 'double_sided': True}})
        self.assertEqual(response.status_code, 200, response.text)
        derived, binary = NG.read(self.folder / 'material-derived.glb'); edited = derived['materials'][0]
        self.assertEqual(edited['pbrMetallicRoughness']['roughnessFactor'], .22)
        self.assertEqual(edited['pbrMetallicRoughness']['baseColorFactor'][0], .123456)
        self.assertEqual(edited['pbrMetallicRoughness']['baseColorTexture']['texCoord'], 1)
        self.assertEqual(edited['pbrMetallicRoughness']['baseColorTexture']['extensions'], self.doc['materials'][0]['pbrMetallicRoughness']['baseColorTexture']['extensions'])
        self.assertEqual(edited['extensions']['KHR_materials_clearcoat']['clearcoatFactor'], .17)
        self.assertEqual(hashlib.sha256(self.source.read_bytes()).hexdigest(), self.hash)
        self.assertEqual(NG.read(self.source)[0]['materials'][0]['pbrMetallicRoughness']['roughnessFactor'], .73)
        self.assertEqual(self.client.get(self.url).json()['values']['roughness'], .22)

    def test_stale_revision_rejected_and_does_not_change_saved_material(self):
        self.assertEqual(self.save({'revision': 'revision1', 'values': {'metallic': .4}}).status_code, 200)
        stale = self.save({'revision': 'revision1', 'values': {'metallic': .9}})
        self.assertEqual(stale.status_code, 409); self.assertEqual(self.client.get(self.url).json()['values']['metallic'], .4)

    def test_map_replace_keeps_sampler_uv_and_directx_conversion(self):
        response = self.save({'revision': 'revision1', 'values': {'normal_scale': .9}, 'maps': {'normal': {'file': 0, 'convention': 'directx'}}}, [('files', ('normal.png', image_bytes((128, 23, 255)), 'image/png'))])
        self.assertEqual(response.status_code, 200, response.text)
        derived, binary = NG.read(self.folder / 'material-derived.glb'); normal = derived['materials'][0]['normalTexture']
        self.assertEqual(normal['texCoord'], 1); self.assertEqual(normal['scale'], .9); self.assertEqual(normal['extensions'], self.doc['materials'][0]['normalTexture']['extensions'])
        texture = derived['textures'][normal['index']]; self.assertEqual(derived['samplers'][texture['sampler']]['wrapT'], 33648)
        raw = self.client.get(response.json()['maps']['normal']['url']).content
        self.assertEqual(Image.open(io.BytesIO(raw)).getpixel((0, 0))[1], 232)
        self.assertEqual(hashlib.sha256(self.source.read_bytes()).hexdigest(), self.hash)

    def test_reset_restores_all_original_inputs_and_removes_unused_map_file(self):
        response = self.save({'revision': 'revision1', 'values': {'roughness': .2}, 'maps': {'base_color': None, 'normal': {'file': 0}}}, [('files', ('normal.png', image_bytes((128, 128, 255)), 'image/png'))])
        self.assertEqual(response.status_code, 200, response.text); self.assertFalse(response.json()['maps']['base_color']['present'])
        self.assertTrue(list((self.folder / 'original-material-maps').glob('*.png')))
        reset = self.client.post(self.url + '/reset', json={'revision': response.json()['revision']})
        self.assertEqual(reset.status_code, 200, reset.text); self.assertEqual(reset.json()['values']['roughness'], .73); self.assertTrue(reset.json()['maps']['base_color']['present'])
        self.assertEqual(json.loads((self.folder / 'original-material-edits.json').read_text()), {})
        self.assertEqual(list((self.folder / 'original-material-maps').glob('*.png')), [])
        self.assertEqual(hashlib.sha256(self.source.read_bytes()).hexdigest(), self.hash)

    def test_new_specular_map_registers_gltf_extension(self):
        response = self.save({'revision': 'revision1', 'maps': {'specular': {'file': 0}}}, [('files', ('spec.png', image_bytes((180, 180, 180)), 'image/png'))])
        self.assertEqual(response.status_code, 200, response.text); doc, _ = NG.read(self.folder / 'material-derived.glb')
        self.assertIn('KHR_materials_specular', doc['extensionsUsed']); self.assertIn('specularColorTexture', doc['materials'][0]['extensions']['KHR_materials_specular'])

    def test_reset_also_clears_library_replacement_for_selected_slot_only(self):
        response = self.save({'revision': 'revision1', 'values': {'roughness': .2}})
        OM.save_json(self.folder / 'material-overrides.json', {'0': 'plain', '1': 'plain'})
        reset = self.client.post(self.url + '/reset', json={'revision': response.json()['revision']})
        self.assertEqual(reset.status_code, 200, reset.text)
        self.assertEqual(json.loads((self.folder / 'material-overrides.json').read_text()), {'1': 'plain'})
        derived, _ = NG.read(self.folder / 'material-derived.glb'); self.assertEqual(derived['materials'][0]['pbrMetallicRoughness']['roughnessFactor'], .73)

    def test_reset_failure_rolls_back_original_and_replacement_edits(self):
        response = self.save({'revision': 'revision1', 'values': {'roughness': .2}})
        OM.save_json(self.folder / 'material-overrides.json', {'0': 'plain'})
        original_sidecar = (self.folder / 'original-material-edits.json').read_bytes()
        replacements = (self.folder / 'material-overrides.json').read_bytes(); derived = (self.folder / 'material-derived.glb').read_bytes()
        real_rebuild = OM.rebuild
        def failing(*args, **kwargs): raise ValueError('Simulated model assembly failure')
        try:
            OM.rebuild = failing
            reset = self.client.post(self.url + '/reset', json={'revision': response.json()['revision']})
        finally: OM.rebuild = real_rebuild
        self.assertEqual(reset.status_code, 400)
        self.assertEqual((self.folder / 'original-material-edits.json').read_bytes(), original_sidecar)
        self.assertEqual((self.folder / 'material-overrides.json').read_bytes(), replacements)
        self.assertEqual((self.folder / 'material-derived.glb').read_bytes(), derived)

    def test_invalid_values_and_unknown_slot_rejected(self):
        self.assertEqual(self.save({'revision': 'revision1', 'values': {'roughness': 7}}).status_code, 400)
        self.assertEqual(self.client.get(self.url.replace('/0/', '/1/')).status_code, 400)

    def test_chunked_base_normal_and_specular_save_together(self):
        ids=[]
        for name,rgb in [('base',(220,120,70)),('normal',(128,23,255)),('specular',(90,100,110))]:
            raw=image_bytes(rgb)
            upload=self.client.post('/api/model-uploads',json={'name':name+'.png','size':len(raw)}).json()
            response=self.client.put('/api/model-uploads/'+upload['id']+'?offset=0',content=raw)
            self.assertEqual(response.status_code,200,response.text);ids.append(upload['id'])
        payload={'revision':'revision1','maps':{'base_color':{'file':0},'normal':{'file':1,'convention':'directx'},'specular':{'file':2}}}
        response=self.client.post(self.url,data={'payload':json.dumps(payload),'upload_ids':json.dumps(ids)})
        self.assertEqual(response.status_code,200,response.text)
        for channel in ['base_color','normal','specular']:self.assertTrue(response.json()['maps'][channel]['present'])
        normal=self.client.get(response.json()['maps']['normal']['url']).content
        self.assertEqual(Image.open(io.BytesIO(normal)).getpixel((0,0))[1],232)
        self.assertEqual(hashlib.sha256(self.source.read_bytes()).hexdigest(),self.hash)

    def test_incomplete_chunked_map_does_not_change_material(self):
        upload=self.client.post('/api/model-uploads',json={'name':'map.png','size':100}).json()
        response=self.client.post(self.url,data={'payload':json.dumps({'revision':'revision1','maps':{'base_color':{'file':0}}}),'upload_ids':json.dumps([upload['id']])})
        self.assertEqual(response.status_code,400,response.text)
        self.assertIn('incomplete',response.text)
        self.assertEqual(self.client.get(self.url).json()['revision'],'revision1')

    def test_source_map_above_32mb_is_accepted_and_stored_as_compact_image(self):
        raw=image_bytes((210,180,120))+bytes(33*1048576)
        response=self.save({'revision':'revision1','maps':{'base_color':{'file':0}}},[('files',('large.png',raw,'image/png'))])
        self.assertEqual(response.status_code,200,response.text)
        saved=list((self.folder/'original-material-maps').glob('*.png'))
        self.assertEqual(len(saved),1);self.assertLess(saved[0].stat().st_size,1024)

    def test_tiling_scales_existing_uv_transform_and_survives_reopen_without_compounding(self):
        response=self.save({'revision':'revision1','values':{'tile_x':8,'tile_y':4}})
        self.assertEqual(response.status_code,200,response.text)
        for _ in range(2):
            doc,_=NG.read(self.folder/'material-derived.glb')
            for info in [doc['materials'][0]['pbrMetallicRoughness']['baseColorTexture'],doc['materials'][0]['normalTexture']]:
                self.assertEqual(info['extensions']['KHR_texture_transform']['scale'],[16,12])
                self.assertEqual(info['extensions']['KHR_texture_transform']['offset'],[.125,.25])
                self.assertEqual(info['texCoord'],1)
                sampler=doc['samplers'][doc['textures'][info['index']]['sampler']]
                self.assertEqual((sampler['wrapS'],sampler['wrapT']),(10497,10497))
            data=self.client.get(self.url).json();self.assertEqual(data['values']['tile_x'],8)
            response=self.save({'revision':data['revision'],'values':data['values']})
        self.assertEqual(hashlib.sha256(self.source.read_bytes()).hexdigest(),self.hash)

    def test_opening_slot_does_not_read_geometry_or_rebuild_image_buffers(self):
        from unittest.mock import patch
        with patch.object(NG,'read',side_effect=AssertionError('Must not load full GLB for slot inspection')):
            response=self.client.get(self.url)
            catalog=self.client.get(f'/api/objects/{self.oid}/materials')
        self.assertEqual(response.status_code,200,response.text)
        self.assertEqual(catalog.status_code,200,catalog.text)
        self.assertEqual(response.json()['values']['tile_x'],1)
        changed=self.save({'revision':'revision1','values':{'tile_x':6,'normal_scale':.8},'maps':{'normal':{'file':0}}},[('files',('normal.png',image_bytes((128,128,255)),'image/png'))])
        self.assertEqual(changed.status_code,200,changed.text)
        with patch.object(NG,'read',side_effect=AssertionError('Must not load full GLB for edited slot inspection')):
            response=self.client.get(self.url)
        self.assertEqual(response.status_code,200,response.text)
        self.assertEqual(response.json()['values']['tile_x'],6)
        self.assertTrue(response.json()['maps']['normal']['present'])

    def test_fast_value_save_writes_settings_without_geometry_rebuild_and_export_materializes_later(self):
        from unittest.mock import patch
        with patch.object(OM,'rebuild',side_effect=AssertionError('Tiling save must not rebuild geometry')):
            response=self.save({'revision':'revision1','values_only':True,'values':{'tile_x':4,'tile_y':2}})
        self.assertEqual(response.status_code,200,response.text);self.assertTrue(response.json()['values_only'])
        self.assertTrue((self.folder/'original-material-pending.json').exists());self.assertFalse((self.folder/'material-derived.glb').exists())
        source=OM.derived_source(self.folder,self.source);self.assertEqual(source,self.folder/'material-derived.glb');self.assertFalse((self.folder/'original-material-pending.json').exists())
        doc,_=NG.read(source);self.assertEqual(doc['materials'][0]['pbrMetallicRoughness']['baseColorTexture']['extensions']['KHR_texture_transform']['scale'],[8,6])

    def test_visible_preview_and_last_library_removal_keep_original_edits(self):
        response=self.save({'revision':'revision1','values':{'roughness':.21}})
        self.assertEqual(response.status_code,200,response.text)
        mid='111111111111';library=self.work/'object-materials'/mid;library.mkdir()
        OM.save_json(library/'material.json',{'id':mid,'name':'Temporary material'})
        OM.save_json(self.folder/'material-overrides.json',{'0':mid})
        response=self.client.delete('/api/object-materials/'+mid+'?force=true')
        if response.status_code in (404,405):
            self.skipTest('Older app has no library deletion endpoint')
        self.assertEqual(response.status_code,200,response.text)
        self.assertTrue((self.folder/'material-derived.glb').exists())
        doc,_=NG.read(self.folder/'material-derived.glb')
        self.assertEqual(doc['materials'][0]['pbrMetallicRoughness']['roughnessFactor'],.21)
        catalog=self.client.get(f'/api/objects/{self.oid}/materials').json()
        self.assertIsNone(catalog['slots'][0]['replacement'])
        preview=self.client.get(catalog['url']);self.assertEqual(preview.status_code,200,preview.text[:100] if preview.status_code!=200 else '')
        path=self.work/'preview.glb';path.write_bytes(preview.content);visible,_=NG.read(path)
        self.assertEqual(visible['materials'][0]['pbrMetallicRoughness']['roughnessFactor'],.21)


if __name__ == '__main__':
    unittest.main(verbosity=2)
