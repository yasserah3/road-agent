"""Building persistence contracts, isolated from the user's workspace."""
from copy import deepcopy
import json
from pathlib import Path
import unittest
from phase0_smoke import RestoredBaseline


class BuildingApiTests(RestoredBaseline):
    def test_styled_room_materials_textures_and_glb_survive_save_and_export(self):
        from app import objects,model3d
        from types import SimpleNamespace
        from shapely.geometry import box
        raw=json.loads((Path(__file__).parent/'fixtures/styled-room-v2.json').read_text());raw['id']='ff0000000001'
        response=self.client.post('/api/buildings',json=raw);self.assertEqual(response.status_code,200,response.text)
        endpoint='/api/buildings/'+raw['id'];loaded=self.client.get(endpoint).json();self.assertEqual(loaded['storeys'],raw['storeys'])
        exported=self.client.post(endpoint+'/object');self.assertEqual(exported.status_code,200,exported.text)
        meta=exported.json();parts=objects.load_saved(self.server.OBJECTS/meta['id'])
        self.assertTrue(any(p.get('material_id')=='brick-warm' and p['image'] is not None for p in parts))
        self.assertTrue(any(p.get('material_id')=='plaster-ivory' for p in parts))
        self.assertTrue(any(p.get('style_slot')=='corner' for p in parts))
        scatter={'objects':{meta['id']:{'meta':meta,'parts':parts}},'placements':[{'auto':{},'items':[{'id':'style-test','object':meta['id'],'x':20,'y':20,'a':0}]}]}
        images,materials,meshes=[],[],[]
        stats=model3d._object_meshes(SimpleNamespace(kerb_surface=box(0,0,5,5)),scatter,1,1,1,100,100,0,images,materials,meshes)
        self.assertEqual(stats['problems'],[]);self.assertEqual(stats['copies'],1)
        self.assertLessEqual(len(images),8)
        self.assertTrue(any(m.get('extras',{}).get('building_material')=='brick-warm' for m in materials))
        self.assertTrue(any(m.get('alphaMode')=='BLEND' for m in materials))
        output=Path(self.temporary.name)/'styled.glb';model3d.write_glb_scene(output,meshes,materials,images);self.assertEqual(output.read_bytes()[:4],b'glTF')

    def test_style_and_finish_updates_keep_reusable_object_identity(self):
        from app import objects
        raw=json.loads((Path(__file__).parent/'fixtures/styled-room-v2.json').read_text());raw['id']='ff0000000002'
        self.assertEqual(self.client.post('/api/buildings',json=raw).status_code,200)
        endpoint='/api/buildings/'+raw['id'];first=self.client.post(endpoint+'/object').json()
        loaded=self.client.get(endpoint).json();before=[w['id'] for w in loaded['storeys'][0]['walls']]
        loaded['storeys'][0]['walls'][0]['materials']['left']='paint-sage'
        loaded['storeys'][0]['rooms'][0]['style_id']='stone-studio'
        self.assertEqual(self.client.post('/api/buildings',json=loaded).status_code,200)
        second=self.client.post(endpoint+'/object').json();self.assertEqual(second['id'],first['id'])
        self.assertEqual([w['id'] for w in self.client.get(endpoint).json()['storeys'][0]['walls']],before)
        self.assertTrue(any(p.get('material_id')=='paint-sage' for p in objects.load_saved(self.server.OBJECTS/second['id'])))

    def test_openings_save_reload_export_glass_and_invalid_save(self):
        import numpy as np
        from types import SimpleNamespace
        from shapely.geometry import box
        from app import objects,model3d
        raw=json.loads((Path(__file__).parent/'fixtures/openings-v2.json').read_text());raw['id']='ee0000000001'
        response=self.client.post('/api/buildings',json=raw)
        self.assertEqual(response.status_code,200,response.text)
        endpoint='/api/buildings/'+raw['id'];loaded=self.client.get(endpoint).json()
        self.assertEqual(loaded['storeys'][0]['openings'],raw['storeys'][0]['openings'])
        response=self.client.post(endpoint+'/object');self.assertEqual(response.status_code,200,response.text)
        meta=response.json();parts=objects.load_saved(self.server.OBJECTS/meta['id'])
        self.assertGreater(len(parts),5)
        self.assertEqual(sum(p['colour'][3]<1 for p in parts),3)
        scatter={'objects':{meta['id']:{'meta':meta,'parts':parts}},'placements':[{'auto':{},'items':[{'id':'test','object':meta['id'],'x':20,'y':20,'a':0}]}]}
        images,materials,meshes=[],[],[]
        stats=model3d._object_meshes(SimpleNamespace(kerb_surface=box(0,0,5,5)),scatter,1,1,1,100,100,0,images,materials,meshes)
        self.assertEqual(stats['problems'],[]);self.assertEqual(stats['copies'],1)
        self.assertEqual(sum(m.get('alphaMode')=='BLEND' for m in materials),3)
        output=Path(self.temporary.name)/'openings.glb';model3d.write_glb_scene(output,meshes,materials,images)
        self.assertEqual(output.read_bytes()[:4],b'glTF')
        loaded=self.client.get(endpoint).json();target=self.server.BUILDINGS/(raw['id']+'.json');before=target.read_bytes()
        loaded['storeys'][0]['openings'][0]['offset_m']=0
        self.assertEqual(self.client.post('/api/buildings',json=loaded).status_code,400)
        self.assertEqual(target.read_bytes(),before)

    def test_exterior_door_flip_does_not_shift_source_building_pivot(self):
        import numpy as np
        from app import objects
        raw=json.loads((Path(__file__).parent/'fixtures/openings-v2.json').read_text());raw['id']='ee0000000002'
        raw['storeys'][0]['openings']=raw['storeys'][0]['openings'][:1]
        self.assertEqual(self.client.post('/api/buildings',json=raw).status_code,200)
        endpoint='/api/buildings/'+raw['id'];first=self.client.post(endpoint+'/object').json()
        before=next(p['pos'] for p in objects.load_saved(self.server.OBJECTS/first['id']) if p['name'].endswith('_floor')).copy()
        loaded=self.client.get(endpoint).json();loaded['storeys'][0]['openings'][0]['facing']='right'
        self.assertEqual(self.client.post('/api/buildings',json=loaded).status_code,200)
        second=self.client.post(endpoint+'/object').json()
        self.assertEqual(first['id'],second['id'])
        after=next(p['pos'] for p in objects.load_saved(self.server.OBJECTS/second['id']) if p['name'].endswith('_floor'))
        np.testing.assert_allclose(before,after,atol=0,rtol=0)

    def test_hollow_room_save_export_resize_keeps_object_and_entity_identity(self):
        import numpy as np
        from app import objects
        raw=json.loads((Path(__file__).parent/'fixtures/room-v2.json').read_text())
        raw['id']='dd0000000001'
        saved=self.client.post('/api/buildings',json=raw)
        self.assertEqual(saved.status_code,200,saved.text)
        bid=raw['id']; endpoint='/api/buildings/'+bid
        self.assertEqual(self.client.get(endpoint).json()['storeys'],raw['storeys'])
        first=self.client.post(endpoint+'/object')
        self.assertEqual(first.status_code,200,first.text)
        meta=first.json();self.assertEqual(meta['parts'],5)
        self.assertEqual((meta['width_m'],meta['depth_m'],meta['height_m']),(8,6,3.2))
        parts=objects.load_saved(self.server.OBJECTS/meta['id'])
        self.assertEqual(len(parts),5)
        # Export centers X/Z and grounds the slab's underside, retaining an empty interior.
        for part in parts:
            lo=part['pos'].min(axis=0);hi=part['pos'].max(axis=0)
            self.assertFalse(np.all(lo < [0,1.5,0]) and np.all(hi > [0,1.5,0]))
        loaded=self.client.get(endpoint).json();ids=[w['id'] for w in loaded['storeys'][0]['walls']]
        loaded['storeys'][0]['height_m']=4
        self.assertEqual(self.client.post('/api/buildings',json=loaded).status_code,200)
        second=self.client.post(endpoint+'/object').json()
        self.assertEqual(second['id'],meta['id']);self.assertTrue(second['updated'])
        self.assertEqual(second['height_m'],4.2)
        self.assertEqual([w['id'] for w in self.client.get(endpoint).json()['storeys'][0]['walls']],ids)

    def test_unsupported_room_export_preserves_previous_object(self):
        raw=json.loads((Path(__file__).parent/'fixtures/room-v2.json').read_text());raw['id']='dd0000000002'
        self.assertEqual(self.client.post('/api/buildings',json=raw).status_code,200)
        endpoint='/api/buildings/'+raw['id'];meta=self.client.post(endpoint+'/object').json()
        folder=self.server.OBJECTS/meta['id'];original={p.name:p.read_bytes() for p in folder.iterdir() if p.is_file()}
        loaded=self.client.get(endpoint).json();loaded['storeys'][0]['walls'][0]['end']['x']-=1
        self.assertEqual(self.client.post('/api/buildings',json=loaded).status_code,200)
        response=self.client.post(endpoint+'/object')
        self.assertEqual(response.status_code,409,response.text)
        self.assertEqual({p.name:p.read_bytes() for p in folder.iterdir() if p.is_file()},original)

    def test_legacy_read_is_non_destructive_and_first_save_backs_up_exact_bytes(self):
        bid = 'aa0000000001'
        raw = json.loads((Path(__file__).parent / 'fixtures/building-v1.json').read_text())
        raw.pop('object', None)
        original = json.dumps(raw, indent=4).encode() + b'\n'
        target = self.server.BUILDINGS / (bid + '.json')
        target.write_bytes(original)
        first = self.client.get('/api/buildings/' + bid).json()
        self.assertTrue(first['migration_required'])
        self.assertEqual(first, self.client.get('/api/buildings/' + bid).json())
        self.assertEqual(target.read_bytes(), original)
        saved = self.client.post('/api/buildings', json=first)
        self.assertEqual(saved.status_code, 200, saved.text)
        self.assertEqual(saved.json()['revision'], 1)
        self.assertEqual((self.server.BUILDINGS / '_legacy' / (bid + '.v1.json')).read_bytes(), original)
        self.assertEqual(saved.json()['storeys'], first['storeys'])
        self.assertNotIn('migration_required', self.client.get('/api/buildings/' + bid).json())

    def test_revision_conflict_noop_and_deleted_design(self):
        building = self.create_building()
        stale = deepcopy(building)
        building['name'] += ' changed'
        updated = self.client.post('/api/buildings', json=building).json()
        self.assertEqual(updated['revision'], building['revision'] + 1)
        self.assertEqual(self.client.post('/api/buildings', json=building).json(), updated)
        stale['name'] = 'conflicting change'
        conflict = self.client.post('/api/buildings', json=stale)
        self.assertEqual(conflict.status_code, 409, conflict.text)
        self.assertEqual(self.client.get('/api/buildings/' + building['id']).json(), updated)
        self.assertEqual(self.client.delete('/api/buildings/' + building['id']).status_code, 200)
        self.assertEqual(self.client.post('/api/buildings', json=updated).status_code, 404)

    def test_first_save_retry_has_one_identity(self):
        from app.building_model import check
        original = check({'name': 'Retry', 'levels': []}, building_id='aa0000000002')
        a = self.client.post('/api/buildings', json=original)
        b = self.client.post('/api/buildings', json=original)
        self.assertEqual(a.status_code, 200, a.text)
        self.assertEqual(a.json(), b.json())
        self.assertEqual(a.json()['revision'], 1)
        entries = self.client.get('/api/buildings').json()['buildings']
        self.assertEqual(sum(x['id'] == original['id'] for x in entries), 1)

    def test_structural_records_round_trip_and_export_is_explicitly_unavailable(self):
        raw = json.loads((Path(__file__).parent / 'fixtures/building-v2.json').read_text())
        raw.update(id='aa0000000003', revision=0, object=None)
        saved = self.client.post('/api/buildings', json=raw)
        self.assertEqual(saved.status_code, 200, saved.text)
        loaded = self.client.get('/api/buildings/' + raw['id']).json()
        self.assertEqual(loaded['storeys'], raw['storeys'])
        exported = self.client.post('/api/buildings/' + raw['id'] + '/object')
        self.assertEqual(exported.status_code, 409, exported.text)
        self.assertIsNone(self.client.get('/api/buildings/' + raw['id']).json()['object'])

    def test_future_schema_and_invalid_changes_preserve_saved_file(self):
        building = self.create_building()
        target = self.server.BUILDINGS / (building['id'] + '.json')
        original = target.read_bytes()
        for mutation in ({'schema_version': 99}, {'storeys': [{'id': 'invalid', 'height_m': -1}]}):
            bad = {**building, **mutation}
            response = self.client.post('/api/buildings', json=bad)
            self.assertEqual(response.status_code, 400, response.text)
            self.assertEqual(target.read_bytes(), original)
        self.assertEqual(self.client.post('/api/buildings', json={'id': building['id'], 'levels': []}).status_code, 409)
        self.assertEqual(target.read_bytes(), original)

    def test_object_link_is_server_managed_and_export_tracks_revision(self):
        building = self.create_building()
        bid = building['id']
        exported = self.client.post('/api/buildings/' + bid + '/object').json()
        loaded = self.client.get('/api/buildings/' + bid).json()
        self.assertEqual(loaded['revision'], building['revision'] + 1)
        self.assertEqual(loaded['export_revision'], loaded['revision'])
        self.assertEqual(loaded['object'], exported['id'])
        loaded['object'] = 'aa0000000004'
        self.assertEqual(self.client.post('/api/buildings', json=loaded).status_code, 409)
        loaded['object'] = None
        loaded['name'] = 'Changed linked source'
        saved = self.client.post('/api/buildings', json=loaded).json()
        self.assertEqual(saved['object'], exported['id'])
        loaded = self.client.get('/api/buildings/' + bid).json()
        self.assertLess(loaded['export_revision'], loaded['revision'])


if __name__ == '__main__':
    # Run inherited baseline checks once, alongside the persistence contracts.
    unittest.main(defaultTest='BuildingApiTests', verbosity=2)
