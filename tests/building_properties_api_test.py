"""Persistence, image handling, cache invalidation and production GLB properties."""
import io
import json
from pathlib import Path
import struct
from types import SimpleNamespace
import unittest
from PIL import Image
import phase0_smoke as baseline


class BuildingPropertiesTests(baseline.RestoredBaseline):
    def publish(self):
        building = self.create_building()
        result = self.client.post('/api/buildings/' + building['id'] + '/object')
        self.assertEqual(result.status_code, 200, result.text)
        return building, result.json()

    def test_shared_properties_survive_republishing_and_invalidate_cache(self):
        building, obj = self.publish()
        p = {'object': obj['id'], 'cx': 40, 'cy': 40, 'nx': 1, 'ny': 1}
        signature = self.server._object_dependencies([p])
        properties = {'name': 'Villa 01', 'description': '<script>literal text</script>',
                      'category': 'Villa', 'status': 'Available',
                      'custom': [{'label': 'Bedrooms', 'value': '4'}], 'private_path': 'excluded'}
        response = self.client.post('/api/objects/' + obj['id'], json={'properties': properties})
        self.assertEqual(response.status_code, 200, response.text)
        saved = response.json()['properties']
        self.assertNotIn('private_path', saved)
        self.assertNotEqual(signature, self.server._object_dependencies([p]))
        updated = self.client.post('/api/buildings/' + building['id'] + '/object').json()
        self.assertEqual(updated['id'], obj['id'])
        self.assertEqual(updated['properties'], saved)
        listed = next(o for o in self.client.get('/api/objects').json()['objects'] if o['id'] == obj['id'])
        self.assertEqual(listed['properties'], saved)

    def test_copy_overrides_save_reload_export_and_reset_independently(self):
        from app import model3d as M3
        from shapely.geometry import box
        _, obj = self.publish()
        self.client.post('/api/objects/' + obj['id'], json={'properties': {'name': 'Shared villa', 'status': 'Available'}})
        mask = self.server.UPLOADS / 'properties-mask.png'
        Image.new('L', (100, 100), 0).save(mask)
        self.server.mem.add_image('properties-mask', 'mask', 'Properties test', mask, 100, 100, 'properties-test')
        p = {'object': obj['id'], 'cx': 40, 'cy': 40, 'nx': 2, 'ny': 1, 'gap_x': 5,
             'copy_properties': {'1-1': {'name': 'Villa A', 'description': 'Garden home', 'status': 'Reserved',
                                         'custom': [{'label': 'Price', 'value': '2M'}]},
                                 '../invalid': {'name': 'Rejected'}}}
        response = self.client.post('/api/scatter', json={'mask': 'properties-mask', 'placements': [p]})
        self.assertEqual(response.status_code, 200, response.text)
        loaded = self.client.get('/api/scatter?mask=properties-mask').json()['placements']
        self.assertEqual(list(loaded[0]['copy_properties']), ['1-1'])
        def exported(placements):
            images, materials, meshes = [], [], []
            stats = M3._object_meshes(SimpleNamespace(kerb_surface=box(0, 0, 1, 1)),
                                     self.server._scatter_for_export(placements), 1, 1, 1, 100, 100, 0, images, materials, meshes)
            self.assertEqual(stats['problems'], [])
            output = Path(self.temporary.name) / 'properties.glb'
            M3.write_glb_scene(output, meshes, materials, images)
            data = output.read_bytes()
            gltf = json.loads(data[20:20 + struct.unpack_from('<I', data, 12)[0]])
            return {n['extras']['road_object']['copy_id']: n['extras']['road_object'] for n in gltf['nodes'] if 'road_object' in n.get('extras', {})}
        info = exported(loaded)
        self.assertEqual(info['1-1']['name'], 'Villa A')
        self.assertEqual(info['1-1']['properties']['custom'], [{'label': 'Price', 'value': '2M'}])
        self.assertEqual(info['1-2']['name'], 'Shared villa')
        self.assertEqual(info['1-2']['properties']['status'], 'Available')
        del loaded[0]['copy_properties']['1-1']
        self.assertEqual(exported(loaded)['1-1']['name'], 'Shared villa')

    def test_workspace_object_type_library_and_typed_object_properties(self):
        from app import property_info as PI
        library = self.client.get('/api/object-types')
        self.assertEqual(library.status_code, 200)
        defaults = library.json()
        buildings = next(c for c in defaults['categories'] if c['id'] == 'buildings')
        self.assertTrue(any(t['id'] == 'hospital' for t in buildings['types']))
        self.assertTrue(any(t['id'] == 'coffee_shop' for t in buildings['types']))
        custom = {'categories': defaults['categories'] + [
            {'id': 'civic', 'name': 'Civic', 'types': [
                {'id': 'community_center', 'name': 'Community Center', 'icon': '🏛️', 'color': '#123456',
                 'fields': [{'id': 'capacity', 'label': 'Capacity', 'kind': 'number'},
                            {'id': 'open_weekends', 'label': 'Open weekends', 'kind': 'boolean'}]}]}]}
        saved = self.client.post('/api/object-types', json=custom)
        self.assertEqual(saved.status_code, 200, saved.text)
        self.assertTrue(any(c['id'] == 'civic' for c in self.client.get('/api/object-types').json()['categories']))
        clean = PI.clean({'category': 'Civic', 'category_id': 'civic', 'type_id': 'community_center',
                          'type_name': 'Community Center', 'type_icon': '🏛️', 'type_color': '#123456',
                          'tags': ['public', 'heritage', 'public'], 'importance': 'high',
                          'public_access': True, 'typed_properties': {'capacity': 250, 'open_weekends': True,
                                                                       'bad key!': 'ignored'}})
        self.assertEqual(clean['tags'], ['public', 'heritage'])
        self.assertEqual(clean['typed_properties'], {'capacity': 250.0, 'open_weekends': True})
        self.assertEqual(clean['importance'], 'high')
        self.assertTrue(clean['public_access'])
        _, obj = self.publish()
        response = self.client.post('/api/objects/' + obj['id'], json={'properties': clean})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()['properties']['type_id'], 'community_center')
        self.assertEqual(response.json()['properties']['typed_properties']['capacity'], 250.0)

    def test_uploaded_image_is_normalized_deduplicated_and_served(self):
        data = io.BytesIO()
        Image.new('RGBA', (1800, 1200), (10, 80, 150, 128)).save(data, format='PNG')
        def upload():
            r = self.client.post('/api/property-images', files={'file': ('villa.png', data.getvalue(), 'image/png')})
            self.assertEqual(r.status_code, 200, r.text)
            return r.json()
        first, second = upload(), upload()
        self.assertEqual(first['id'], second['id'])
        response = self.client.get(first['url'])
        self.assertEqual(response.headers['content-type'], 'image/jpeg')
        image = Image.open(io.BytesIO(response.content))
        self.assertEqual(image.size, (1024, 683))
        self.assertFalse(image.getexif())
        self.assertEqual(self.client.get('/api/property-images/' + 'a' * 64).status_code, 404)
        self.assertEqual(self.client.post('/api/property-images', files={'file': ('fake.png', b'not an image')}).status_code, 400)
        self.assertEqual(self.client.post('/api/property-images', files={'file': ('oversize.png', b'x' * (5 * 1048576 + 1))}).status_code, 400)

    def test_property_schema_rejects_urls_and_limits_custom_fields(self):
        from app import property_info as PI
        result = PI.clean({'name': 'x' * 300, 'image': 'https://example.com/image.svg',
                           'custom': [{'label': 'a', 'value': 'v' * 3000}] * 40})
        self.assertEqual(len(result['name']), 160)
        self.assertEqual(result['image'], '')
        self.assertEqual(len(result['custom']), 30)
        self.assertEqual(len(result['custom'][0]['value']), 2000)


if __name__ == '__main__':
    unittest.main(verbosity=2)
