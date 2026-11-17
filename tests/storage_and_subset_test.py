import errno
import json
import struct
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
import numpy as np
from phase0_smoke import RestoredBaseline


class StorageAndSubsets(RestoredBaseline):
    def fixture(self,path):
        from app import native_glb as NG
        vertices=np.array([[0,0,0],[1,0,0],[0,1,0]],dtype='<f4').tobytes()
        binary=vertices+vertices+b'\0'*(2*1048576)
        doc={'asset':{'version':'2.0'},'scenes':[{'nodes':[0,1]}],'scene':0,
             'nodes':[{'name':'Small building','mesh':0,'translation':[31,2,-47]},{'name':'Other large object','mesh':1}],
             'meshes':[{'primitives':[{'attributes':{'POSITION':0},'material':0}]},{'primitives':[{'attributes':{'POSITION':1},'material':1}]}],
             'materials':[{'name':'House','pbrMetallicRoughness':{'baseColorFactor':[.2,.4,.6,1]}},{'name':'Unused context'}],
             'accessors':[{'bufferView':i,'componentType':5126,'count':3,'type':'VEC3','min':[0,0,0],'max':[1,1,0]} for i in range(2)],
             'bufferViews':[{'buffer':0,'byteOffset':0,'byteLength':len(vertices)},{'buffer':0,'byteOffset':len(vertices),'byteLength':len(binary)-len(vertices)}]}
        NG.write(path,doc,binary)
        return doc,binary

    def test_extracted_building_does_not_copy_other_meshes_and_binary(self):
        from app import native_glb as NG
        from app.gltf_buffers import validate_buffers
        with tempfile.TemporaryDirectory() as folder:
            source=Path(folder)/'city.glb';original,_=self.fixture(source)
            d,b=NG.extract(source,[0]);validate_buffers(d,b)
            self.assertEqual(len(d['meshes']),1);self.assertEqual([m['name'] for m in d['materials']],['House'])
            self.assertEqual(len(b),36);np.testing.assert_allclose(NG.records(d)[0]['world'],NG.records(original)[0]['world'])
            out=Path(folder)/'house.glb';NG.write(out,d,b)
            self.assertLess(out.stat().st_size,2048)
            self.assertGreater(source.stat().st_size,2*1048576)

    def test_scene_merge_prunes_unused_data_from_each_distinct_source(self):
        from app import native_glb as NG
        from app.gltf_buffers import validate_buffers
        with tempfile.TemporaryDirectory() as folder:
            folder=Path(folder);a=folder/'source_a.glb';b=folder/'source_b.glb';self.fixture(a);self.fixture(b)
            out=folder/'scene.glb';NG.merge([(a,[0],np.eye(4),{'name':'A'}),(b,[0],np.eye(4),{'name':'B'})],out)
            d,blob=NG.read(out);validate_buffers(d,blob)
            self.assertEqual(len(NG.records(d)),2);self.assertEqual(len(blob),72)
            self.assertLess(out.stat().st_size,4096)

    def test_compaction_preserves_used_pbr_textures_and_material_extensions(self):
        import io
        from PIL import Image
        from app import native_glb as NG
        from app.gltf_buffers import validate_buffers
        with tempfile.TemporaryDirectory() as folder:
            source=Path(folder)/'city.glb';d,b=self.fixture(source);blob=bytearray(b);images=[];pngs=[]
            for colour in ('red','blue'):
                data=io.BytesIO();Image.new('RGB',(4,4),colour).save(data,'PNG');pngs.append(data.getvalue())
                blob.extend(b'\0'*((-len(blob))%4));images.append({'bufferView':len(d['bufferViews']),'mimeType':'image/png'})
                d['bufferViews'].append({'buffer':0,'byteOffset':len(blob),'byteLength':len(pngs[-1])});blob.extend(pngs[-1])
            d.update(images=images,samplers=[{},{}],textures=[{'source':0,'sampler':0},{'source':1,'sampler':1}],extensionsUsed=['KHR_materials_clearcoat'])
            d['materials'][1]={'name':'Blue house','pbrMetallicRoughness':{'baseColorTexture':{'index':1}},'normalTexture':{'index':1},'extensions':{'KHR_materials_clearcoat':{'clearcoatTexture':{'index':1},'clearcoatFactor':.5}}}
            d['meshes'][0]['primitives'][0]['material']=1;NG.write(source,d,bytes(blob));original=source.read_bytes()
            result,binary=NG.extract(source,[0]);validate_buffers(result,binary)
            self.assertEqual(result['materials'][0]['name'],'Blue house');self.assertEqual(len(result['textures']),1);self.assertEqual(len(result['images']),1)
            self.assertEqual(result['materials'][0]['extensions']['KHR_materials_clearcoat']['clearcoatTexture']['index'],0)
            view=result['bufferViews'][result['images'][0]['bufferView']]
            self.assertEqual(binary[view['byteOffset']:view['byteOffset']+view['byteLength']],pngs[1])
            self.assertEqual(source.read_bytes(),original)

    def test_six_gb_free_is_accepted_when_write_fits_and_reported_when_it_does_not(self):
        from app import storage
        gb=1024**3
        with patch('app.storage.usage',return_value=SimpleNamespace(free=6*gb)):
            storage.require_space(Path(self.temporary.name)/'scene.glb',2*gb)
            with self.assertRaises(storage.StorageFullError) as raised:storage.require_space(Path(self.temporary.name)/'scene.glb',7*gb)
        self.assertIn('6,144.0 MB',str(raised.exception));self.assertIn('7,176.0 MB',str(raised.exception))

    def test_failed_atomic_glb_write_preserves_previous_file_and_removes_partial(self):
        from app import native_glb as NG
        from app.storage import StorageFullError
        with tempfile.TemporaryDirectory() as folder:
            path=Path(folder)/'scene.glb';self.fixture(path);original=path.read_bytes()
            with patch('os.replace',side_effect=OSError(errno.ENOSPC,'No space left on device')):
                with self.assertRaises(StorageFullError):NG.write(path,{'asset':{'version':'2.0'}},b'new model')
            self.assertEqual(path.read_bytes(),original);self.assertEqual(list(Path(folder).glob('*.partial')),[])

    def test_disk_full_midway_through_streaming_does_not_leave_a_truncated_glb(self):
        from app import native_glb as NG
        from app.storage import StorageFullError
        factory=tempfile.NamedTemporaryFile
        def failing_file(**kwargs):
            handle=factory(**kwargs);write=handle.write
            def fail(data):
                if len(data)>64:
                    write(data[:32]);raise OSError(errno.ENOSPC,'No space left on device')
                return write(data)
            handle.write=fail;return handle
        with tempfile.TemporaryDirectory() as folder:
            path=Path(folder)/'scene.glb';d,b=self.fixture(path);original=path.read_bytes()
            with patch('tempfile.NamedTemporaryFile',side_effect=failing_file):
                with self.assertRaises(StorageFullError):NG.write(path,d,b)
            self.assertEqual(path.read_bytes(),original);self.assertTrue(NG.complete(path))
            self.assertEqual(list(Path(folder).glob('*.partial')),[])

    def test_partial_scene_cache_is_rebuilt_from_saved_sources(self):
        from app import imported_scene as ISC,native_glb as NG
        source=Path(self.temporary.name)/'source.glb';self.fixture(source)
        scene=self.client.post('/api/imported-scenes',json={'name':'Recover cache'}).json();sid=scene['id']
        staged=self.client.post('/api/imported-scenes/'+sid+'/imports',files={'file':('source.glb',source.read_bytes(),'model/gltf-binary')}).json()
        done=self.client.post('/api/imported-scenes/'+sid+'/imports/'+staged['id']+'/apply',json={'revision':scene['revision'],'groups':staged['groups']})
        self.assertEqual(done.status_code,200,done.text);doc=done.json();cached=Path(self.temporary.name)/'imported-scenes'/sid/doc['model']
        cached.write_bytes(b'partial GLB')
        reopened=self.client.get('/api/imported-scenes/'+sid);self.assertEqual(reopened.status_code,200,reopened.text)
        self.assertTrue(NG.complete(cached));self.assertEqual(len(reopened.json()['layers']),2)

    def test_no_space_error_returns_507_without_writing_an_error_log(self):
        with patch('app.model3d.write_glb_scene',side_effect=OSError(errno.ENOSPC,'No space left on device')):
            result=self.client.post('/api/imported-scenes',json={'name':'No space'})
        self.assertEqual(result.status_code,507,result.text)
        self.assertIn('workspace write',result.text)
        self.assertFalse((Path(self.temporary.name)/'errors').exists())

    def test_upload_preflight_does_not_start_a_file_on_a_full_volume(self):
        with patch('app.storage.usage',return_value=SimpleNamespace(free=0)):
            result=self.client.post('/api/model-uploads',json={'name':'model.glb','size':10*1048576})
        self.assertEqual(result.status_code,507,result.text);self.assertIn('Available: 0.0 MB',result.text)

