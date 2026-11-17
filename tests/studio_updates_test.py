"""Integrated acceptance of materials, linked HTML/UI and geometry-to-surface APIs."""
import importlib.util
import io
import json
import os
from pathlib import Path
import sys
import tempfile
import time
import unittest
import numpy as np
from PIL import Image

ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'road_texture'))
from app import model3d as M3,native_glb as NG,object_materials as OM

def png(colour):
    b=io.BytesIO();Image.new('RGB',(16,16),colour).save(b,'PNG');return b.getvalue()

def fixture_glb(path):
    # L-shaped top with a courtyard gap and two independent slots.
    meshes=[]
    for i,(x,z,w,d) in enumerate([(0,0,8,3),(0,3,3,5)]):
        pos=np.array([[x,0,z],[x+w,0,z],[x+w,0,z+d],[x,0,z+d]],dtype=float)
        meshes.append({'name':'Villa_'+str(i),'primitives':[{'positions':pos,'indices':np.array([[0,2,1],[0,3,2]],dtype=np.uint32),'normals':np.tile([0,1,0],(4,1)), 'uv0':np.array([[0,0],[1,0],[1,1],[0,1]],dtype=float),'material':i}]})
    M3.write_glb_scene(path,meshes,[{'name':'Brick','pbrMetallicRoughness':{'baseColorFactor':[.9,.2,.1,1]}},{'name':'Render','pbrMetallicRoughness':{'baseColorFactor':[.2,.8,.4,1]}}],[])

def html_fixture():
    state={'format':'road-agent-web','version':1,'scene':{'metadata':{'version':4.6,'type':'Object'},'object':{'uuid':'scene','type':'Scene','children':[]}},'camera':{'position':[1,2,3],'target':[0,0,0],'fov':45,'near':.1,'far':1000},'exposure':1,'skies':[{'id':'one','name':'One'},{'id':'two','name':'Two'}]}
    return '<!doctype html><html><head></head><body><header><nav id="tabs"><button id="first">First</button></nav></header><aside id="info"><label>Width<input id="width"></label></aside><footer id="footer">Footer</footer><script id="road-scene" type="application/json">'+json.dumps(state)+'</script><script id="road-libraries" type="application/json">{}</script></body></html>'

class StudioUpdates(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp=tempfile.TemporaryDirectory(prefix='road-studio-test-');cls.previous=os.environ.get('RTA_WORKSPACE');os.environ['RTA_WORKSPACE']=cls.temp.name
        spec=importlib.util.spec_from_file_location('studio_test_server',ROOT/'road_texture/server.py');cls.server=importlib.util.module_from_spec(spec);spec.loader.exec_module(cls.server)
        from fastapi.testclient import TestClient
        cls.client=TestClient(cls.server.app,raise_server_exceptions=False)
    @classmethod
    def tearDownClass(cls):
        cls.client.close();cls.server.mem.db.close()
        if cls.previous is None:os.environ.pop('RTA_WORKSPACE',None)
        else:os.environ['RTA_WORKSPACE']=cls.previous
        cls.temp.cleanup()
    def ok(self,response):
        self.assertEqual(response.status_code,200,response.text[:1500]);return response.json()
    def imported(self):
        path=Path(self.temp.name)/('input_'+os.urandom(4).hex()+'.glb');fixture_glb(path)
        scene=self.ok(self.client.post('/api/imported-scenes',json={'name':'Materials test'}))
        staged=self.ok(self.client.post('/api/imported-scenes/'+scene['id']+'/imports',files={'file':('villas.glb',path.read_bytes(),'model/gltf-binary')},data={'role':'building'}))
        # Keep both primitive/material slots in a single selected object.
        group={**staged['groups'][0],'part_ids':[p['id'] for p in staged['parts']]}
        self.ok(self.client.post('/api/imported-scenes/'+scene['id']+'/imports/'+staged['id']+'/apply-one',json={'revision':scene['revision'],'groups':[group],'index':0}))
        doc=self.ok(self.client.get('/api/imported-scenes/'+scene['id']));return doc,doc['layers'][0]['object_id'],path
    def material(self,kind='standard'):
        assignments=[{'channel':'base_color','tile':1001},{'channel':'normal','tile':1001,'normal_convention':'directx'},{'channel':'glossiness','tile':1001},{'channel':'opacity','tile':1001},{'channel':'specular','tile':1001},{'channel':'ambient_occlusion','tile':1001}]
        colours=[(220,70,40),(128,30,255),(200,200,200),(180,180,180),(90,100,110),(160,160,160)]
        if kind=='udim':assignments=[{'channel':'base_color','tile':1001},{'channel':'base_color','tile':1002}];colours=[(255,0,0),(0,255,0)]
        return self.ok(self.client.post('/api/object-materials',data={'name':'Imported '+kind,'kind':kind,'assignments':json.dumps(assignments)},files=[('files',(f'map{i}.png',png(c),'image/png')) for i,c in enumerate(colours)]))
    def project(self,native=False):
        selected=None;original=None
        if native:
            original=Path(self.temp.name)/('original_'+os.urandom(4).hex()+'.html');original.write_text(html_fixture(),encoding='utf-8');selected='selected_'+os.urandom(4).hex();self.server.app.state.html_projects.selections[selected]=original
        p=self.ok(self.client.post('/api/html-projects',json={'html':html_fixture(),'name':'Linked test','selection':selected}));return p,original
    def test_apply_original_material_updates_matching_sources_only_and_is_atomic(self):
        import shutil
        from unittest.mock import patch
        _,oid,_=self.imported();_,unrelated,_=self.imported()
        folder=Path(self.temp.name)/'objects'/oid;copy_id=os.urandom(6).hex();other=folder.parent/copy_id
        shutil.copytree(folder,other)
        meta=json.loads((other/'meta.json').read_text());meta['id']=copy_id;OM.save_json(other/'meta.json',meta)
        material=self.material();catalog=self.ok(self.client.get(f'/api/objects/{oid}/materials'))
        assigned=self.ok(self.client.post(f'/api/objects/{oid}/materials/0',json={'revision':catalog['revision'],'material_id':material['id']}))
        self.assertIsNone(self.ok(self.client.get(f'/api/objects/{copy_id}/materials'))['slots'][0]['replacement'])
        before={f: {name:(f/name).read_bytes() if (f/name).exists() else None for name in ('meta.json','material-overrides.json','material-derived.glb')} for f in (folder,other)}
        original=OM.rebuild;calls=[]
        def fail_second(*args):
            calls.append(args)
            if len(calls)==2:raise OSError('Synthetic disk failure')
            return original(*args)
        def apply():
            import time
            started=self.ok(self.client.post(f'/api/objects/{oid}/materials/0/apply-original',json={'revision':assigned['revision']}))
            self.assertEqual(started['total'],2)
            for _ in range(600):
                job=self.ok(self.client.get('/api/object-material-jobs/'+started['job']))
                if job['state']!='running':return job
                time.sleep(.05)
            self.fail('The material job did not finish.')
        with patch.object(OM,'rebuild',side_effect=fail_second):job=apply()
        self.assertEqual(job['state'],'failed');self.assertIn('Nothing was changed',job['error'])
        for f,files in before.items():
            for name,value in files.items():self.assertEqual((f/name).read_bytes() if (f/name).exists() else None,value)
        def disk_full(*args):
            import errno
            if len(calls)>=1:raise OSError(errno.ENOSPC,'No space left on device')
            calls.append(args);return original(*args)
        calls.clear()
        with patch.object(OM,'rebuild',side_effect=disk_full):job=apply()
        self.assertEqual(job['state'],'failed');self.assertIn('disk space',job['error'])
        for f,files in before.items():
            for name,value in files.items():self.assertEqual((f/name).read_bytes() if (f/name).exists() else None,value)
        job=apply();self.assertEqual(job['state'],'done');result=job['result']
        self.assertEqual(set(result['object_ids']),{oid,copy_id})
        self.assertEqual(self.ok(self.client.get(f'/api/objects/{copy_id}/materials'))['slots'][0]['replacement'],material['id'])
        self.assertIsNone(self.ok(self.client.get(f'/api/objects/{unrelated}/materials'))['slots'][0]['replacement'])
        preview=Path(self.temp.name)/'origin-preview.glb';preview.write_bytes(self.client.get(f'/api/objects/{copy_id}/materials/model').content)
        doc,_=NG.read(preview);key=result['slots'][0]['original_key']
        self.assertTrue(any(m.get('extras',{}).get('original_material',{}).get('key')==key for m in doc['materials']))

    def test_material_slots_highlight_identity_and_assignment_persist_to_scene(self):
        scene,oid,_=self.imported();folder=Path(self.temp.name)/'objects'/oid;ref=json.loads((folder/'native-ref.json').read_text());source=(folder/ref['source']).resolve();raw=source.read_bytes();slots=self.ok(self.client.get('/api/objects/'+oid+'/materials'));self.assertEqual([s['name'] for s in slots['slots']],['Brick','Render'])
        material=self.material();new=self.ok(self.client.post(f'/api/objects/{oid}/materials/0',json={'revision':slots['revision'],'material_id':material['id']}));self.assertEqual(new['slots'][0]['replacement'],material['id']);self.assertIsNone(new['slots'][1]['replacement']);self.assertEqual(source.read_bytes(),raw)
        response=self.client.get(new['url']);self.assertEqual(response.status_code,200);path=Path(self.temp.name)/'preview.glb';path.write_bytes(response.content);doc,_=NG.read(path);self.assertEqual(doc['meshes'][doc['nodes'][0]['mesh']]['primitives'][0]['extras']['material_slot'],0)
        refreshed=self.ok(self.client.get('/api/imported-scenes/'+scene['id']));self.assertNotEqual(scene['content_revision'],refreshed['content_revision']);model=Path(self.temp.name)/'scene.glb';model.write_bytes(self.client.get(refreshed['url']).content);d,_=NG.read(model);self.assertTrue(any(m['name']=='Imported standard' for m in d['materials']))
    def test_standard_pbr_maps_dx_gloss_opacity_specular_ao(self):
        m=self.material();folder=Path(self.temp.name)/'object-materials'/m['id']
        with Image.open(folder/'normal.png') as im:self.assertEqual(im.getpixel((0,0))[1],225)
        with Image.open(folder/'metallic_roughness.png') as im:self.assertEqual(im.getpixel((0,0)),(255,55,0))
        with Image.open(folder/'base_color.png') as im:self.assertEqual(im.getpixel((0,0))[3],180)
        self.assertIn('specular',m['channels']);self.assertIn('ambient_occlusion',m['channels'])
    def test_udim_atlas_and_uvs_and_restore_original(self):
        scene,oid,_=self.imported();m=self.material('udim');self.assertEqual((m['columns'],m['rows']),(2,1));slots=self.ok(self.client.get(f'/api/objects/{oid}/materials'))
        changed=self.ok(self.client.post(f'/api/objects/{oid}/materials/0',json={'revision':slots['revision'],'material_id':m['id']}));folder=Path(self.temp.name)/'objects'/oid;d,b=NG.read(folder/'material-derived.glb');node=d['nodes'][0];primitive=d['meshes'][node['mesh']]['primitives'][0];a=d['accessors'][primitive['attributes']['TEXCOORD_0']];v=d['bufferViews'][a['bufferView']];uv=np.frombuffer(b,dtype='<f4',count=a['count']*2,offset=v['byteOffset']).reshape(-1,2);self.assertAlmostEqual(uv[:,0].max(),.5)
        # Assigning the same UDIM again must not remap the already remapped UVs.
        for _ in range(3):changed=self.ok(self.client.post(f'/api/objects/{oid}/materials/0',json={'revision':changed['revision'],'material_id':m['id']}))
        d,b=NG.read(folder/'material-derived.glb');primitive=d['meshes'][d['nodes'][0]['mesh']]['primitives'][0];a=d['accessors'][primitive['attributes']['TEXCOORD_0']];v=d['bufferViews'][a['bufferView']];again=np.frombuffer(b,dtype='<f4',count=a['count']*2,offset=v['byteOffset']+a.get('byteOffset',0)).reshape(-1,2);np.testing.assert_allclose(again,uv)
        restored=self.ok(self.client.post(f'/api/objects/{oid}/materials/0',json={'revision':changed['revision'],'material_id':None}));self.assertIsNone(restored['slots'][0]['replacement'])
        stale=self.client.post(f'/api/objects/{oid}/materials/0',json={'revision':slots['revision'],'material_id':m['id']});self.assertEqual(stale.status_code,409)
    def test_udim_vertical_rows_keep_blender_tile_orientation(self):
        assignments=[{'channel':'base_color','tile':1001},{'channel':'base_color','tile':1011}]
        m=self.ok(self.client.post('/api/object-materials',data={'name':'Vertical tiles','kind':'udim','assignments':json.dumps(assignments)},files=[('files',('base.1001.png',png((255,0,0)),'image/png')),('files',('base.1011.png',png((0,255,0)),'image/png'))]));self.assertEqual((m['columns'],m['rows']),(1,2))
        with Image.open(Path(self.temp.name)/'object-materials'/m['id']/'base_color.png') as im:self.assertEqual(im.getpixel((8,8))[:3],(0,255,0));self.assertEqual(im.getpixel((8,24))[:3],(255,0,0))
    def test_native_floor_cuts_preserve_all_assigned_pbr_maps_and_alpha(self):
        from app import floor_views as FV
        _,oid,_=self.imported();m=self.material();slots=self.ok(self.client.get(f'/api/objects/{oid}/materials'));self.ok(self.client.post(f'/api/objects/{oid}/materials/0',json={'revision':slots['revision'],'material_id':m['id']}))
        folder=Path(self.temp.name)/'objects'/oid;meta=json.loads((folder/'meta.json').read_text());meta['properties']['floors']=[{'number':1,'name':'Ground','kind':'floor','elevation_m':0,'height_m':3}];target,catalog=FV.build_imported(folder,meta);self.assertTrue(catalog['available']);doc,b=NG.read(target/(catalog['floors'][0]['id']+'.glb'));material=next(v for v in doc['materials'] if v.get('name')=='Imported standard');self.assertEqual(material['alphaMode'],'BLEND');self.assertIn('normalTexture',material);self.assertIn('occlusionTexture',material);self.assertIn('KHR_materials_specular',doc['extensionsUsed']);self.assertIn('specularColorTexture',material['extensions']['KHR_materials_specular']);texture=doc['textures'][material['pbrMetallicRoughness']['baseColorTexture']['index']];im=doc['images'][texture['source']];view=doc['bufferViews'][im['bufferView']]
        with Image.open(io.BytesIO(b[view['byteOffset']:view['byteOffset']+view['byteLength']])) as image:self.assertEqual(image.getpixel((0,0))[3],180)
    def test_metallic_and_height_maps_travel_into_the_object_and_materials_can_be_removed(self):
        scene,oid,_=self.imported()
        assignments=[{'channel':'base_color','tile':1001},{'channel':'metallic','tile':1001},{'channel':'height','tile':1001}]
        m=self.ok(self.client.post('/api/object-materials',data={'name':'Brushed steel','kind':'standard','assignments':json.dumps(assignments)},files=[('files',(f'map{i}.png',png(c),'image/png')) for i,c in enumerate([(180,180,190),(230,230,230),(90,90,90)])]))
        self.assertTrue(m['metallic']);self.assertIn('height',m['channels'])
        packed=np.asarray(Image.open(io.BytesIO(self.client.get('/api/object-materials/'+m['id']+'/metallic_roughness').content)))
        self.assertEqual(int(packed[...,2].mean()),230,'metallic is packed into blue')
        self.assertEqual(self.client.get('/api/object-materials/'+m['id']+'/height').status_code,200)
        slots=self.ok(self.client.get(f'/api/objects/{oid}/materials'))
        self.ok(self.client.post(f'/api/objects/{oid}/materials/0',json={'revision':slots['revision'],'material_id':m['id']}))
        folder=Path(self.temp.name)/'objects'/oid;d,_=NG.read(folder/'material-derived.glb');material=next(x for x in d['materials'] if x.get('name')=='Brushed steel')
        self.assertEqual(material['pbrMetallicRoughness']['metallicFactor'],1);self.assertIn('height',material['extras'])
        # In use: removal asks first, then restores the slot.
        refused=self.client.delete('/api/object-materials/'+m['id']);self.assertEqual(refused.status_code,409);self.assertEqual(refused.json()['detail']['objects'][0]['id'],oid)
        removed=self.ok(self.client.delete('/api/object-materials/'+m['id']+'?force=true'));self.assertEqual(removed['restored'][0]['id'],oid)
        self.assertFalse((folder/'material-overrides.json').exists() and json.loads((folder/'material-overrides.json').read_text()).get('0'))
        self.assertNotIn(m['id'],{x['id'] for x in self.ok(self.client.get('/api/object-materials'))['materials']})
        self.assertIsNone(self.ok(self.client.get(f'/api/objects/{oid}/materials'))['slots'][0]['replacement'])
        self.assertEqual(self.client.delete('/api/object-materials/'+m['id']).status_code,404)

    def test_plain_white_clears_a_slot_and_restore_brings_the_original_back(self):
        scene,oid,_=self.imported()
        folder=Path(self.temp.name)/'objects'/oid
        slots=self.ok(self.client.get(f'/api/objects/{oid}/materials'));original=slots['slots'][0]['name']
        slots=self.ok(self.client.post(f'/api/objects/{oid}/materials/0',json={'revision':slots['revision'],'material_id':'plain'}))
        self.assertEqual(slots['slots'][0]['replacement'],'plain')
        d,_=NG.read(folder/'material-derived.glb');ref=json.loads((folder/'native-ref.json').read_text())
        used=[d['materials'][p['material']] for n in ref['nodes'] for p in d['meshes'][d['nodes'][n]['mesh']]['primitives'] if p.get('material',-1)>=0]
        plain=[m for m in used if m.get('name')=='Plain white'];self.assertTrue(plain)
        self.assertEqual(plain[0]['pbrMetallicRoughness'],{'baseColorFactor':[1,1,1,1],'metallicFactor':0,'roughnessFactor':.8},'no images')
        self.assertNotIn('normalTexture',plain[0])
        slots=self.ok(self.client.post(f'/api/objects/{oid}/materials/0',json={'revision':slots['revision'],'material_id':None}))
        self.assertIsNone(slots['slots'][0]['replacement']);self.assertEqual(slots['slots'][0]['name'],original)
        self.assertEqual(self.client.post(f'/api/objects/{oid}/materials/0',json={'revision':slots['revision'],'material_id':'Plain'}).status_code,400)

    def test_node_edits_replace_delete_and_disconnect_maps_everywhere_and_unique_copies_stay_separate(self):
        scene,oid,_=self.imported()
        assignments=[{'channel':'base_color','tile':1001},{'channel':'roughness','tile':1001},{'channel':'height','tile':1001}]
        m=self.ok(self.client.post('/api/object-materials',data={'name':'Plaster','kind':'standard','assignments':json.dumps(assignments)},files=[('files',(f'm{i}.png',png(c),'image/png')) for i,c in enumerate([(200,40,40),(60,60,60),(90,90,90)])]))
        slots=self.ok(self.client.get(f'/api/objects/{oid}/materials'))
        self.ok(self.client.post(f'/api/objects/{oid}/materials/0',json={'revision':slots['revision'],'material_id':m['id']}))
        folder=Path(self.temp.name)/'objects'/oid;lib=Path(self.temp.name)/'object-materials'/m['id']
        # Older materials split into per-channel sources on first view.
        rough=np.asarray(Image.open(io.BytesIO(self.client.get(f"/api/object-materials/{m['id']}/source/roughness").content)))
        self.assertEqual(int(rough.mean()),60)
        self.assertEqual(self.client.get(f"/api/object-materials/{m['id']}/source/metallic").status_code,404)
        ops=[{'op':'replace','channel':'normal','file':0,'normal_convention':'opengl'},{'op':'unlink','channel':'roughness'},{'op':'remove','channel':'height'},{'op':'replace','channel':'base_color','file':1}]
        result=self.ok(self.client.post(f"/api/object-materials/{m['id']}/edit",data={'ops':json.dumps(ops)},files=[('files',('n.png',png((128,128,255)),'image/png')),('files',('b.png',png((10,200,10)),'image/png'))]))
        meta=result['material'];self.assertEqual(result['objects'],[oid])
        self.assertIn('normal',meta['channels']);self.assertNotIn('height',meta['channels']);self.assertNotIn('height',meta['sources'])
        self.assertEqual(meta['unlinked'],['roughness']);self.assertIn('roughness',meta['sources'],'a disconnected map is kept')
        packed=np.asarray(Image.open(lib/'metallic_roughness.png'));self.assertEqual(int(packed[...,1].mean()),128,'disconnected roughness renders at 0.5')
        self.assertEqual(tuple(np.asarray(Image.open(lib/'base_color.png'))[0,0][:3]),(10,200,10))
        self.assertFalse((lib/'height.png').exists())
        d,b=NG.read(folder/'material-derived.glb');mat=next(x for x in d['materials'] if x.get('name')=='Plaster')
        self.assertIn('normalTexture',mat);self.assertNotIn('relief',mat.get('extras',{}),'deleted height is gone from the object');self.assertIn('original_material',mat['extras'])
        # Connect roughness again.
        meta=self.ok(self.client.post(f"/api/object-materials/{m['id']}/edit",data={'ops':json.dumps([{'op':'link','channel':'roughness'}])}))['material']
        self.assertEqual(meta['unlinked'],[]);self.assertEqual(int(np.asarray(Image.open(lib/'metallic_roughness.png'))[...,1].mean()),60)
        # The Alpha wire: deleting it makes the material opaque and keeps the base colour.
        buf=io.BytesIO();Image.new('RGBA',(16,16),(200,40,40,90)).save(buf,'PNG')
        meta=self.ok(self.client.post(f"/api/object-materials/{m['id']}/edit",data={'ops':json.dumps([{'op':'replace','channel':'base_color','file':0}])},files=[('files',('a.png',buf.getvalue(),'image/png'))]))['material']
        self.assertTrue(meta['has_alpha']);self.assertTrue(meta['source_alpha'])
        meta=self.ok(self.client.post(f"/api/object-materials/{m['id']}/edit",data={'ops':json.dumps([{'op':'unlink','channel':'alpha'}])}))['material']
        self.assertEqual(meta['unlinked'],['alpha']);self.assertFalse(meta['has_alpha']);self.assertTrue(meta['source_alpha'],'the image keeps its alpha')
        pixel=np.asarray(Image.open(lib/'base_color.png'))[0,0];self.assertEqual(tuple(pixel[:3]),(200,40,40));self.assertEqual(int(pixel[3]),255)
        d,b=NG.read(folder/'material-derived.glb');mat=next(x for x in d['materials'] if x.get('name')=='Plaster');self.assertNotEqual(mat.get('alphaMode'),'BLEND')
        meta=self.ok(self.client.post(f"/api/object-materials/{m['id']}/edit",data={'ops':json.dumps([{'op':'link','channel':'alpha'}])}))['material']
        self.assertEqual(meta['unlinked'],[]);self.assertTrue(meta['has_alpha']);self.assertEqual(int(np.asarray(Image.open(lib/'base_color.png'))[0,0][3]),90)
        self.assertEqual(self.client.post(f"/api/object-materials/{m['id']}/edit",data={'ops':json.dumps([{'op':'remove','channel':'alpha'}])}).status_code,400)
        # Bad edits change nothing.
        before=(lib/'material.json').read_text()
        self.assertEqual(self.client.post(f"/api/object-materials/{m['id']}/edit",data={'ops':json.dumps([{'op':'link','channel':'height'}])}).status_code,400)
        self.assertEqual(self.client.post(f"/api/object-materials/{m['id']}/edit",data={'ops':json.dumps([{'op':'replace','channel':'normal','file':0}])},files=[('files',('n.png',png((1,2,3)),'image/png'))]).status_code,400)
        self.assertEqual((lib/'material.json').read_text(),before)
        # A unique copy for this object: editing it leaves the original alone.
        copy=self.ok(self.client.post(f"/api/object-materials/{m['id']}/duplicate",json={}))
        self.assertNotEqual(copy['id'],m['id']);self.assertTrue(copy['name'].endswith('(unique)'))
        slots=self.ok(self.client.get(f'/api/objects/{oid}/materials'))
        self.ok(self.client.post(f'/api/objects/{oid}/materials/0',json={'revision':slots['revision'],'material_id':copy['id']}))
        self.ok(self.client.post(f"/api/object-materials/{copy['id']}/edit",data={'ops':json.dumps([{'op':'remove','channel':'normal'}])}))
        self.assertIn('normal',json.loads((lib/'material.json').read_text())['channels'])

    def test_traffic_settings_are_kept_per_scene_and_validated(self):
        self.assertEqual(self.ok(self.client.get('/api/traffic/generated')),{})
        data={'settings':{'enabled':True,'cars':40},'drawn':[{'id':'d1','pts':[[0,0,0],[10,0,0]],'width_m':7,'lanes':[1,1]}],'placed':[]}
        self.ok(self.client.post('/api/traffic/imported_abc',json=data))
        self.assertEqual(self.ok(self.client.get('/api/traffic/imported_abc')),data)
        self.ok(self.client.post('/api/traffic/fleet',json={'cars':['sedan','bus'],'people':['casual']}))
        self.assertEqual(self.ok(self.client.get('/api/traffic/fleet'))['cars'],['sedan','bus'])
        for key,body in [('../x',{}),('imported_abc',{'evil':1}),('imported_abc',{'drawn':'nope'}),('imported_abc',{'settings':[1]})]:
            self.assertIn(self.client.post('/api/traffic/'+key,json=body).status_code,(400,404,405))

    def test_material_ambiguous_duplicate_and_invalid_images_are_rejected(self):
        self.assertEqual(self.client.post('/api/object-materials/recognize',json={'filenames':['a_BaseColor.1001.png','b_BaseColor.1001.png'],'kind':'udim'}).status_code,400)
        r=self.client.post('/api/object-materials',data={'assignments':json.dumps([{'channel':'normal'}])},files={'files':('bad.png',b'not an image','image/png')});self.assertEqual(r.status_code,400)
    def test_button_actions_persist_and_incomplete_or_unsafe_actions_do_not_save(self):
        p,original=self.project(True)
        button={'id':'linkButton','kind':'button','created':True,'text':'Website','action':{'type':'open_link','url':'https://example.com'},'css':{}}
        result=self.ok(self.client.post('/api/html-projects/'+p['id'],json={'revision':p['revision'],'ui':{'linkButton':button}}))
        self.assertEqual(result['ui']['linkButton']['action']['url'],'https://example.com')
        self.assertIn('async function runButtonAction',original.read_text(encoding='utf-8'));before=original.read_bytes()
        for action in [{'type':'open_link'},{'type':'open_link','url':'javascript:alert(1)'},{'type':'execute','script':'alert(1)'}]:
            button['action']=action
            self.assertEqual(self.client.post('/api/html-projects/'+p['id'],json={'revision':result['revision'],'ui':{'linkButton':button}}).status_code,400)
            self.assertEqual(original.read_bytes(),before)

    def test_native_link_stays_server_side_and_summary_omits_scene_payload(self):
        from unittest.mock import patch
        path=Path(self.temp.name)/'large-scene.html'
        path.write_text(html_fixture().replace('</body>','<script>(async function viewerRuntime(){old()})();</script></body>'),encoding='utf-8')
        with patch('app.native_dialogs.choose_html_file',return_value=str(path)):
            selected=self.ok(self.client.post('/api/html-projects/pick-original'))
        self.assertNotIn('html',selected);self.assertGreater(selected['bytes'],0)
        payload={**selected,'summary':True,'upgrade':{'runtime':'<script>(async function viewerRuntime(){updated()})();</script>','libraries':'<script id="road-libraries" type="application/json">{}</script>'}}
        p=self.ok(self.client.post('/api/html-projects',json=payload));self.assertNotIn('state',p)
        summary=self.ok(self.client.get('/api/html-projects/'+p['id']+'?summary=true'));self.assertNotIn('state',summary);self.assertIn('inventory',summary)
        text=path.read_text(encoding='utf-8');self.assertIn('updated()',text);self.assertNotIn('old()',text)
        updated=self.ok(self.client.post('/api/html-projects/'+p['id'],json={'revision':p['revision'],'summary':True,'ui':{'first':{'id':'first','kind':'button','style':'aurora','motion':'lift','replace_motion':True,'css':{'minHeight':'40px','display':'flex','alignItems':'center'}}}}))
        self.assertNotIn('state',updated);self.assertEqual(updated['ui']['first']['motion'],'lift')
        self.assertIn('UI_THEMES',path.read_text(encoding='utf-8'))
        self.ok(self.client.post('/api/html-projects/'+p['id']+'/preview',json={'ui':{'first':updated['ui']['first']},'replace':True}))
        self.ok(self.client.post('/api/html-projects/'+p['id']+'/preview',json={'ui':{},'replace':True}))
        self.assertEqual(self.ok(self.client.get('/api/html-projects/'+p['id']+'/drafts'))['drafts'],{})
        self.assertEqual(self.client.post('/api/html-projects/'+p['id'],json={'revision':updated['revision'],'ui':{'first':{'id':'first','motion':'unknown'}}}).status_code,400)

    def test_slider_settings_survive_html_save_and_reject_invalid_range(self):
        p,original=self.project(True)
        value={'id':'speedSlider','kind':'slider','created':True,'text':'Speed','slider':{'min':0,'max':50,'step':0.5,'value':12,'target':'walkSpeed'},'css':{'width':'260px','height':'90px'}}
        saved=self.ok(self.client.post('/api/html-projects/'+p['id'],json={'revision':p['revision'],'ui':{'speedSlider':value}}))
        self.assertEqual(saved['ui']['speedSlider']['slider']['value'],12)
        self.assertIn('speedSlider',original.read_text(encoding='utf-8'))
        value['slider']['max']=-1
        self.assertEqual(self.client.post('/api/html-projects/'+p['id'],json={'revision':saved['revision'],'ui':{'speedSlider':value}}).status_code,400)

    def test_saved_document_streams_cached_file_and_original_reopens_with_saved_ui(self):
        from unittest.mock import patch
        from app.html_projects import block
        p,original=self.project(True)
        value={'id':'first','kind':'button','text':'Saved to disk','css':{'width':'240px','left':'35px','top':'42px'}}
        saved=self.ok(self.client.post('/api/html-projects/'+p['id'],json={'revision':p['revision'],'summary':True,'ui':{'first':value}}))
        disk=original.read_text(encoding='utf-8');_,embedded=block(disk,'road-project-data')
        self.assertEqual(embedded['ui']['first']['css']['left'],'35px');self.assertEqual(embedded['ui']['first']['text'],'Saved to disk')
        with patch.object(self.server.app.state.html_projects,'document',side_effect=AssertionError('GET must stream the saved file without rebuilding the scene')):
            response=self.client.get('/api/html-projects/'+p['id']+'/document')
        self.assertEqual(response.status_code,200);self.assertEqual(response.content,original.read_bytes());self.assertEqual(int(response.headers['content-length']),len(original.read_bytes()));self.assertEqual(response.headers['cache-control'],'no-store')

    def test_live_preview_reaches_viewers_without_saving_original(self):
        p,original=self.project(True);before=original.read_bytes()
        value={'id':'first','kind':'button','live':True,'css':{'right':'120px','top':'35px'},'anchor':'top-right'}
        self.ok(self.client.post('/api/html-projects/'+p['id']+'/preview',json={'ui':{'first':value}}))
        private=self.server.app.state.html_projects.load(p['id'])
        result=self.ok(self.client.get('/api/html-projects/'+p['id']+'/live',params={'token':private['token'],'ui_since':p['ui_revision'],'scene_since':p['scene_revision']}))
        self.assertEqual(result['drafts']['first']['css']['right'],'120px')
        self.assertNotIn('state',result);self.assertNotIn('ui',result)
        self.assertEqual(result['revision'],p['revision']);self.assertEqual(original.read_bytes(),before)
        self.assertEqual(self.client.post('/api/html-projects/'+p['id']+'/preview',json={'ui':{'bad id':value}}).status_code,400)

    def test_desktop_file_selection_links_original_and_handles_cancellation(self):
        from unittest.mock import patch
        original=Path(self.temp.name)/'desktop-selected.html'
        original.write_text(html_fixture(),encoding='utf-8')
        with patch('app.native_dialogs.choose_html_file',return_value=str(original)):
            selected=self.ok(self.client.post('/api/html-projects/pick-original'))
        self.assertEqual(selected['name'],original.name)
        project=self.ok(self.client.post('/api/html-projects',json=selected))
        self.assertTrue(project['original_linked'])
        self.assertIn('road-project-client',original.read_text(encoding='utf-8'))
        with patch('app.native_dialogs.choose_html_file',return_value=''):
            self.assertEqual(self.ok(self.client.post('/api/html-projects/pick-original')),{'cancelled':True})
        with patch('app.native_dialogs.choose_html_file',side_effect=OSError('Windows dialog unavailable')):
            response=self.client.post('/api/html-projects/pick-original')
            self.assertEqual(response.status_code,400)
            self.assertIn('Windows dialog unavailable',response.json()['detail'])

    def test_linked_original_file_updates_and_backup_and_live_revisions(self):
        p,original=self.project(True);self.assertIn('road-project-client',original.read_text());self.assertTrue(original.with_name(original.stem+'.before-link.html').exists())
        private=self.server.app.state.html_projects.load(p['id']);url=f"/api/html-projects/{p['id']}/live?token={private['token']}&scene_since=1&ui_since=1"
        initial=self.ok(self.client.get(url));self.assertNotIn('state',initial);self.assertNotIn('ui',initial)
        state=p['state'];state['exposure']=1.6;state['skies']=state['skies'][:1]
        changed=self.ok(self.client.post('/api/html-projects/'+p['id'],json={'revision':p['revision'],'state':state}));self.assertEqual(changed['scene_revision'],2)
        live=self.ok(self.client.get(url));self.assertEqual(live['state']['exposure'],1.6);self.assertEqual(len(live['state']['skies']),1);self.assertIn('1.6',original.read_text());self.assertNotIn('token',p)
        self.assertEqual(self.client.get(url.replace(private['token'],'wrong')).status_code,403)
    def test_ui_inventory_individual_styles_and_file_embedding(self):
        p,original=self.project(True);self.assertTrue({'Header','Tabs','Panels','Footer'}.issubset({e['section'] for e in p['inventory']}))
        next=self.ok(self.client.post('/api/html-projects/'+p['id'],json={'revision':p['revision'],'ui':{'first':{'id':'first','kind':'button','style':'gradient','css':{'width':'180px','height':'45px'},'live':True}}}));self.assertEqual(next['ui']['first']['style'],'gradient');self.assertIn('180px',original.read_text());self.assertIn('data-rta-ui="first"',original.read_text())
    def test_ui_engine_prompts_values_and_reuses_style_and_appearance_only(self):
        p,_=self.project();url='/api/html-projects/'+p['id']+'/command';command='create in the bottom right corner a tab with glossy style the same style the other tabs have'
        planned=self.ok(self.client.post(url,json={'command':command}));self.assertEqual(planned['status'],'needs_values');self.assertEqual(planned['style_source'],'tabs')
        partial=self.ok(self.client.post(url,json={'command':command,'answers':{'width':240}}));self.assertEqual(partial['fields'][0]['key'],'height')
        ready=self.ok(self.client.post(url,json={'command':command,'answers':{'width':240,'height':70}}));self.assertEqual(ready['status'],'ready');self.assertTrue(ready['appearance_only'])
    def test_ui_commands_can_edit_unsaved_new_elements_and_use_current_selection(self):
        p,_=self.project();url='/api/html-projects/'+p['id']+'/command';elements=[{'id':'custom_tab','kind':'tab','label':'Amenities'}]
        plan=self.ok(self.client.post(url,json={'command':'make it glossy','selected':'custom_tab','elements':elements}));self.assertEqual(plan['target']['ids'],['custom_tab']);self.assertEqual(plan['style'],'glossy')
        renamed=self.ok(self.client.post(url,json={'command':'rename "custom_tab" to "Community"','elements':elements}));self.assertEqual(renamed['text'],'Community')
    def test_runtime_ui_inventory_can_style_newly_generated_floor_controls(self):
        p,_=self.project();element={'id':'floorUnitList:button_0','tag':'button','kind':'button','label':'Unit 101','section':'Panels'}
        saved=self.ok(self.client.post('/api/html-projects/'+p['id'],json={'revision':p['revision'],'inventory':[element],'ui':{element['id']:{**element,'style':'glass','live':True,'css':{'width':'230px'}}}}));self.assertEqual(saved['ui'][element['id']]['css']['width'],'230px');self.assertIn(element['id'],{e['id'] for e in saved['inventory']})
    def test_browser_live_edit_drafts_are_committed_only_on_update_ui(self):
        p,original=self.project(True);private=self.server.app.state.html_projects.load(p['id']);before=original.read_bytes();draft={'id':'first','kind':'button','css':{'left':'77px','top':'88px','width':'240px','height':'60px'}}
        r=self.client.post('/api/html-projects/'+p['id']+'/draft?token='+private['token'],content=json.dumps(draft),headers={'Content-Type':'text/plain'});self.assertEqual(r.status_code,200);self.assertEqual(original.read_bytes(),before)
        pending=self.ok(self.client.get('/api/html-projects/'+p['id']+'/drafts'));self.assertIn('first',pending['drafts'])
        saved=self.ok(self.client.post('/api/html-projects/'+p['id'],json={'revision':p['revision'],'ui':pending['drafts']}));self.assertEqual(saved['ui']['first']['css']['left'],'77px');self.assertNotIn('drafts',saved)
    def test_invalid_ui_and_stale_revisions_are_rejected(self):
        p,_=self.project();url='/api/html-projects/'+p['id'];r=self.client.post(url,json={'revision':p['revision'],'ui':{'first':{'css':{'background':'url(javascript:bad)'}}}});self.assertEqual(r.status_code,400)
        self.ok(self.client.post(url,json={'revision':p['revision'],'ui':{'first':{'style':'flat'}}}));self.assertEqual(self.client.post(url,json={'revision':p['revision'],'ui':{}}).status_code,409)
    def test_geometry_generates_concave_flat_low_poly_shape_and_material_maps_then_surface(self):
        path=Path(self.temp.name)/'layout.glb';fixture_glb(path)
        job=self.ok(self.client.post('/api/layout-geometry',files={'file':('layout.glb',path.read_bytes(),'model/gltf-binary')},data={'resolution':512,'tolerance_m':.04}))
        deadline=time.monotonic()+45
        while job['state']=='running' and time.monotonic()<deadline:
            time.sleep(.05);job=self.ok(self.client.get('/api/layout-geometry/'+job['id']))
        self.assertEqual(job['state'],'ready',job);result=job['result'];self.assertLess(result['output_triangles'],40);self.assertEqual(result['height_m'],0)
        out=Path(self.temp.name)/'flat.glb';out.write_bytes(self.client.get(result['url']).content);doc,_=NG.read(out);record=NG.records(doc)[0];self.assertEqual(record['lo'][1],record['hi'][1]);self.assertGreater(np.ptp(np.asarray(Image.open(io.BytesIO(self.client.get(result['colour_url']).content)))[:,:,:3]),100)
        # The re-entrant corner must remain empty rather than becoming a rectangle/convex hull.
        from shapely.geometry import Point,Polygon
        from shapely.ops import unary_union
        d,b=NG.read(out);primitive=d['meshes'][0]['primitives'][0]
        def array(ai,dimensions):
            a=d['accessors'][ai];v=d['bufferViews'][a['bufferView']];dtype={5126:'<f4',5125:'<u4',5123:'<u2'}[a['componentType']];return np.frombuffer(b,dtype=dtype,count=a['count']*dimensions,offset=v.get('byteOffset',0)+a.get('byteOffset',0)).reshape(-1,dimensions)
        vertices=array(primitive['attributes']['POSITION'],3);faces=array(primitive['indices'],1).reshape(-1,3);silhouette=unary_union([Polygon(vertices[f][:,[0,2]]) for f in faces]);self.assertFalse(silhouette.contains(Point(2,2)));self.assertTrue(silhouette.contains(Point(-3,2)));self.assertAlmostEqual(silhouette.area,39,delta=.5);self.assertTrue((np.cross(vertices[faces[:,1]]-vertices[faces[:,0]],vertices[faces[:,2]]-vertices[faces[:,0]])[:,1]>0).all())
        surface=self.ok(self.client.post('/api/layout-surfaces',data={'name':'Generated surface','shape_id':result['id'],'map_id':result['id'],'depth_m':.03}));self.assertEqual(self.client.get(surface['url']).status_code,200)
        actual=Path(self.temp.name)/'surface.glb';actual.write_bytes(self.client.get(surface['url']).content);d,_=NG.read(actual);self.assertAlmostEqual(d['materials'][0]['extras']['relief']['depth_m'],.03)
    def test_surface_build_keeps_cpu_geometry_work_off_the_event_loop(self):
        import asyncio,threading
        from unittest.mock import patch
        from starlette.datastructures import UploadFile
        from app import objects as OB
        path=Path(self.temp.name)/'threaded-plane.glb';fixture_glb(path)
        endpoint=next(r.endpoint for r in self.server.app.routes if getattr(r,'path','')=='/api/layout-surfaces' and 'POST' in getattr(r,'methods',set()))
        original=OB._from_trimesh;threads=[]
        def load(*args,**kwargs):threads.append(threading.get_ident());return original(*args,**kwargs)
        async def build():return await endpoint(image=UploadFile(filename='map.png',file=io.BytesIO(png((60,100,140)))),plane=UploadFile(filename='plane.glb',file=io.BytesIO(path.read_bytes())),name='Threaded surface',depth_m=.02,shape_id='',map_id='')
        with patch('app.objects._from_trimesh',side_effect=load):result=asyncio.run(build())
        self.assertTrue(threads);self.assertNotEqual(threads[0],threading.get_ident());self.assertEqual(self.client.get(result['url']).status_code,200)

    def test_layout_supports_generated_shape_with_uploaded_image_and_reverse(self):
        from app.layout_geometry import bake
        identity='abcdef123456';folder=Path(self.temp.name)/'layout-geometry'/identity;folder.mkdir(exist_ok=True);path=folder/'source.glb';fixture_glb(path);bake(path,folder,512,.05)
        a=self.ok(self.client.post('/api/layout-surfaces',data={'shape_id':identity},files={'image':('map.png',png((50,70,90)),'image/png')}));self.assertIn('object_id',a)
        b=self.ok(self.client.post('/api/layout-surfaces',data={'map_id':identity},files={'plane':('shape.glb',(folder/'shape.glb').read_bytes(),'model/gltf-binary')}));self.assertIn('object_id',b)
    def test_geometry_preserves_courtyard_holes_and_separate_islands_and_bakes_height(self):
        from app.layout_geometry import bake
        import trimesh
        from shapely.geometry import Point,Polygon
        from shapely.ops import unary_union
        folder=Path(self.temp.name)/'courtyard';folder.mkdir();source=folder/'source.glb';meshes=[]
        for i,(x,z,w,d) in enumerate([(0,0,10,2),(0,8,10,2),(0,2,2,6),(8,2,2,6),(14,0,2,2)]):
            pos=np.array([[x,i*.25,z],[x+w,i*.25,z],[x+w,i*.25,z+d],[x,i*.25,z+d]])
            meshes.append({'name':'Surface '+str(i),'primitives':[{'positions':pos,'indices':np.array([[0,2,1],[0,3,2]],dtype=np.uint32),'normals':np.tile([0,1,0],(4,1)),'material':0}]})
        M3.write_glb_scene(source,meshes,[{'pbrMetallicRoughness':{'baseColorFactor':[.5,.8,.2,1]}}],[]);result=bake(source,folder,512,0,holes=True)
        scene=trimesh.load(folder/'shape.glb',force='scene',process=False);mesh=next(iter(scene.geometry.values()));silhouette=unary_union([Polygon(mesh.vertices[f][:,[0,2]]) for f in mesh.faces]);self.assertFalse(silhouette.contains(Point(-3,0)));self.assertTrue(silhouette.contains(Point(-7,0)));self.assertTrue(silhouette.contains(Point(7,-4)));self.assertAlmostEqual(silhouette.area,68,delta=1);self.assertLess(result['output_triangles'],80)
        with Image.open(folder/'height.png') as im:self.assertEqual(im.getextrema(),(0,255))
    def test_geometry_outline_is_exact_and_filled_by_default_without_decimation(self):
        from app.layout_geometry import bake
        import trimesh
        from shapely.geometry import Point,Polygon
        from shapely.ops import unary_union
        folder=Path(self.temp.name)/'outline-only';folder.mkdir();source=folder/'source.glb';meshes=[]
        for i,(x,z,w,d) in enumerate([(0,0,10,2),(0,8,10,2),(0,2,2,6),(8,2,2,6),(14,0,2,2)]):
            pos=np.array([[x,0,z],[x+w,0,z],[x+w,0,z+d],[x,0,z+d]],float)
            meshes.append({'name':'Surface '+str(i),'primitives':[{'positions':pos,'indices':np.array([[0,2,1],[0,3,2]],dtype=np.uint32),'normals':np.tile([0,1,0],(4,1)),'material':0}]})
        # A 400-point curved edge must survive as it is: no vertex budget simplifies it away.
        angles=np.linspace(0,np.pi,400);arc=np.column_stack([8+3*np.cos(angles),np.zeros(400),-3*np.sin(angles)]);fan=np.vstack([[8,0,0],arc])
        meshes.append({'name':'Curved apron','primitives':[{'positions':fan,'indices':np.array([[0,i+1,i+2] for i in range(399)],dtype=np.uint32),'normals':np.tile([0,1,0],(400+1,1)),'material':0}]})
        M3.write_glb_scene(source,meshes,[{'pbrMetallicRoughness':{'baseColorFactor':[.5,.8,.2,1]}}],[]);result=bake(source,folder,512)
        scene=trimesh.load(folder/'shape.glb',force='scene',process=False);mesh=next(iter(scene.geometry.values()))
        # The plane is centred on the source bounds (x 0..16, z -3..10); compare in source coordinates.
        silhouette=unary_union([Polygon(mesh.vertices[f][:,[0,2]]+[8,3.5]) for f in mesh.faces])
        self.assertTrue(silhouette.contains(Point(5,5)),'interior courtyards are filled: only the outline is kept')
        self.assertTrue(silhouette.contains(Point(15,1)),'a separate island keeps its own outline');self.assertFalse(silhouette.contains(Point(12,1)),'the gap between islands is not bridged')
        self.assertTrue(silhouette.contains(Point(8,-2.9)),'the curved edge is kept to its full extent')
        self.assertEqual(result['outline'],'exact');self.assertGreater(result['outline_vertices'],300,'no vertex budget decimates the curve')
        truth=unary_union([Polygon([(0,0),(10,0),(10,10),(0,10)]),Polygon([(14,0),(16,0),(16,2),(14,2)]),Polygon(np.vstack([[8,0],arc[:,[0,2]]]))])
        self.assertAlmostEqual(silhouette.area,truth.area,delta=1e-3);self.assertLess(silhouette.symmetric_difference(truth).area,1e-3)
    def test_geometry_material_bake_does_not_flip_uvs_or_darken_default_white_factor(self):
        from app.layout_geometry import bake
        folder=Path(self.temp.name)/'uv-bake';folder.mkdir();source=folder/'source.glb';image=Image.new('RGB',(2,2));image.putdata([(255,0,0),(0,255,0),(0,0,255),(255,255,0)]);raw=io.BytesIO();image.save(raw,'PNG');uv=np.array([[0,0],[1,0],[1,1],[0,1]],float)
        M3.write_glb_scene(source,[{'name':'UV test','primitives':[{'positions':np.array([[0,0,0],[2,0,0],[2,0,2],[0,0,2]],float),'indices':np.array([[0,2,1],[0,3,2]],np.uint32),'normals':np.tile([0,1,0],(4,1)),'uv0':uv,'material':0}]}],[{'pbrMetallicRoughness':{'baseColorTexture':{'index':0}}}],[(raw.getvalue(),'image/png')]);bake(source,folder,512,.01)
        with Image.open(folder/'colour.png') as im:self.assertEqual(im.getpixel((128,128))[:3],(255,0,0));self.assertEqual(im.getpixel((384,128))[:3],(0,255,0));self.assertEqual(im.getpixel((128,384))[:3],(0,0,255))
    def test_all_new_interfaces_and_scripts_are_served(self):
        for name in ('/ui-toolkit.html','/ui-toolkit.js','/object-materials.js','/html-studio.js','/html-live-client.js','/studio.css'):
            response=self.client.get(name);self.assertEqual(response.status_code,200,name)
        html=self.client.get('/').text;self.assertIn('id="btnUIToolkit"',html);self.assertIn('id="importLayoutGeometry"',html)

if __name__=='__main__':unittest.main(verbosity=2)
