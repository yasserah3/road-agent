"""Published floor assets, source leases, floor-plan geometry and per-copy scaling."""
import json
from pathlib import Path
import struct
import unittest
import phase0_smoke as baseline


class FloorViewsTests(baseline.RestoredBaseline):
    def publish(self,fixture='joined-storeys-v2.json'):
        source=json.loads((Path(__file__).parent/'fixtures'/fixture).read_text());source.pop('id',None)
        saved=self.client.post('/api/buildings',json=source);self.assertEqual(saved.status_code,200,saved.text)
        building=saved.json();published=self.client.post('/api/buildings/'+building['id']+'/object')
        self.assertEqual(published.status_code,200,published.text)
        return building,published.json()

    def catalog(self,meta):
        response=self.client.get('/api/objects/'+meta['id']+'/floors',params={'revision':meta['content_revision'],'source_revision':meta['source_revision']})
        self.assertEqual(response.status_code,200,response.text)
        return response.json()

    def test_two_real_floors_have_independent_geometry_and_room_plans(self):
        building,meta=self.publish();doc=self.catalog(meta)
        self.assertTrue(doc['available']);self.assertEqual(len(doc['floors']),2)
        self.assertEqual([floor['name'] for floor in doc['floors']],['Ground floor','First floor'])
        self.assertEqual([floor['elevation_m'] for floor in doc['floors']],[0,3])
        self.assertEqual(self.catalog(meta),doc)
        for index,floor in enumerate(doc['floors']):
            self.assertEqual(floor['id'],building['storeys'][index]['id'])
            self.assertEqual(len(floor['plan']['rooms']),2)
            self.assertEqual(len(floor['plan']['walls']),len(building['storeys'][index]['walls']))
            self.assertEqual(len(floor['plan']['openings']),len(building['storeys'][index]['openings']))
            self.assertTrue(all(room['area_m2']>0 for room in floor['plan']['rooms']))
            response=self.client.get(floor['url']);self.assertEqual(response.status_code,200,response.text)
            data=response.content;self.assertEqual(data[:4],b'glTF')
            gltf=json.loads(data[20:20+struct.unpack_from('<I',data,12)[0]])
            positions=[gltf['accessors'][p['attributes']['POSITION']] for mesh in gltf['meshes'] for p in mesh['primitives']]
            self.assertGreaterEqual(min(p['min'][1] for p in positions),index*3-.21)
            self.assertLessEqual(max(p['max'][1] for p in positions),(index+1)*3+.01)
            self.assertTrue(gltf.get('images'))
            self.assertNotIn(str(self.server.WORK),json.dumps(doc))

    def test_unpublished_edits_and_deleted_source_do_not_change_published_floors(self):
        building,meta=self.publish();before=self.catalog(meta)
        building=self.client.get('/api/buildings/'+building['id']).json();building['name']='Changed but not published'
        updated=self.client.post('/api/buildings',json=building);self.assertEqual(updated.status_code,200,updated.text)
        self.assertEqual(self.catalog(meta),before)
        self.assertEqual(self.client.delete('/api/buildings/'+building['id']).status_code,200)
        self.assertEqual(self.catalog(meta),before)

    def test_republishing_invalidates_old_geometry_lease(self):
        building,meta=self.publish();self.catalog(meta)
        fresh=self.client.post('/api/buildings/'+building['id']+'/object').json()
        self.assertNotEqual(fresh['content_revision'],meta['content_revision'])
        response=self.client.get('/api/objects/'+meta['id']+'/floors',params={'revision':meta['content_revision']})
        self.assertEqual(response.status_code,409)
        self.assertEqual(len(self.catalog(fresh)['floors']),2)

    def test_imported_models_and_unknown_floors_are_explicit(self):
        folder=self.server.OBJECTS/'abcdef012345';folder.mkdir(exist_ok=True)
        (folder/'meta.json').write_text(json.dumps({'name':'Imported','format':'glb'}))
        response=self.client.get('/api/objects/abcdef012345/floors');self.assertEqual(response.status_code,200)
        self.assertFalse(response.json()['available']);self.assertIn('imported',response.json()['reason'])
        _,meta=self.publish();self.assertEqual(self.client.get('/api/objects/'+meta['id']+'/floors/no_such_floor').status_code,404)
        self.assertEqual(self.client.get('/api/objects/'+meta['id']+'/floors/bad!').status_code,404)

    def test_road_nodes_have_floor_revision_and_placed_scale(self):
        building,meta=self.publish()
        response=self.client.post('/api/buildings/'+building['id']+'/road-preview',json={'count':1,'gap_m':4})
        self.assertEqual(response.status_code,200,response.text)
        data=self.client.get(response.json()['url']).content
        gltf=json.loads(data[20:20+struct.unpack_from('<I',data,12)[0]])
        tagged=[node['extras']['road_object'] for node in gltf['nodes'] if 'road_object' in node.get('extras',{})]
        self.assertEqual(len(tagged),2)
        self.assertEqual(len(meta['floor_origin']),3)
        self.assertTrue(all(len(info['floor_pose']['position'])==3 and len(info['floor_pose']['quaternion'])==4 and info['floor_origin']==meta['floor_origin'] for info in tagged))
        self.assertTrue(all(info['floor_revision'] and info['floor_scale']==[1,1,1] for info in tagged))

    def test_roof_is_not_offered_as_a_floor(self):
        _,meta=self.publish('roof-v2.json');doc=self.catalog(meta)
        self.assertEqual(len(doc['floors']),1);self.assertEqual(doc['floors'][0]['name'],'Ground floor')

    def test_upper_floor_plan_retains_stair_openings(self):
        from app.stair_geometry import stair_openings
        building,meta=self.publish('stairs-v2.json');doc=self.catalog(meta)
        self.assertGreaterEqual(len(doc['floors']),2)
        self.assertEqual(doc['floors'][1]['plan']['holes'],stair_openings(building,1))
        self.assertTrue(doc['floors'][1]['plan']['holes'])


if __name__=='__main__':unittest.main(verbosity=2)
