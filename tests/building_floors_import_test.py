"""Building import with Auto / Manual floors (the building import window) and the floor assets."""
import unittest
import numpy as np
from phase0_smoke import RestoredBaseline


def tower(groups=True):
    """A three-storey tower: Tower > Level_1..3 > slab, wall (groups of objects), plus a facade frame
    that belongs to no floor; or the same objects loose at the file's top when groups is False."""
    import trimesh
    scene = trimesh.Scene()
    if groups:
        scene.graph.update(frame_from='world', frame_to='Tower', matrix=np.eye(4))
    for k in range(3):
        level = f'Level_{k + 1}'
        if groups:
            scene.graph.update(frame_from='Tower', frame_to=level, matrix=np.eye(4))
        slab = trimesh.creation.box([10, .2, 8]); slab.apply_translation([0, k * 3 + .1, 0])
        wall = trimesh.creation.box([10, 2.8, .2]); wall.apply_translation([0, k * 3 + 1.6, 3.9])
        scene.add_geometry(slab, node_name=f'{level}_slab', geom_name=f'{level}_slab', parent_node_name=level if groups else None)
        scene.add_geometry(wall, node_name=f'{level}_wall', geom_name=f'{level}_wall', parent_node_name=level if groups else None)
    frame = trimesh.creation.box([.3, 9, .3]); frame.apply_translation([-5.2, 4.5, -4])
    scene.add_geometry(frame, node_name='Facade_frame', geom_name='Facade_frame', parent_node_name='Tower' if groups else None)
    return scene.export(file_type='glb')


class BuildingFloorsModel(unittest.TestCase):
    def setUp(self):
        self.parts = {f'part_{i}': {'node': 10 + i, 'base': b, 'top': t} for i, (b, t) in enumerate([(0, .2), (.2, 3), (3, 3.2), (3.2, 6), (0, 9)])}

    def floors(self, spec, height=9.0):
        from app.imported_building import building_floors
        return building_floors(spec, self.parts, set(self.parts), 0.0, height)

    def test_manual_slices_even_heights_top_floor_reaches_the_top(self):
        mode, floors, slices = self.floors({'mode': 'manual', 'count': 3, 'height_m': 3, 'rows': [{'name': 'Lobby', 'color': '#FF0000'}]})
        self.assertEqual(mode, 'manual')
        self.assertEqual([(f['elevation_m'], f['height_m']) for f in floors], [(0, 3), (3, 3), (6, 3)])
        self.assertEqual(floors[0]['name'], 'Lobby'); self.assertEqual(floors[0]['color'], '#FF0000'); self.assertEqual(floors[1]['name'], 'Floor 2')
        self.assertEqual(slices['count'], 3)

    def test_manual_roof_slice_sets_the_last_floor_and_a_roof_band(self):
        mode, floors, _ = self.floors({'mode': 'manual', 'count': 2, 'height_m': 3, 'roof': True, 'roof_height_m': 4}, height=9)
        self.assertEqual([(f['kind'], f['elevation_m'], f['height_m']) for f in floors], [('floor', 0, 3), ('floor', 3, 4), ('roof', 7, 2)])

    def test_manual_zero_floors_is_a_building_without_floors(self):
        self.assertEqual(self.floors({'mode': 'manual', 'count': 0, 'height_m': 3}), ('none', [], None))

    def test_manual_slices_that_do_not_fit_are_refused(self):
        with self.assertRaises(ValueError): self.floors({'mode': 'manual', 'count': 4, 'height_m': 3}, height=9)
        with self.assertRaises(ValueError): self.floors({'mode': 'manual', 'count': 2, 'height_m': 3, 'roof': True, 'roof_height_m': 7}, height=9)

    def test_auto_rows_take_the_objects_heights_and_nodes(self):
        mode, floors, _ = self.floors({'mode': 'auto', 'rows': [{'type': 'group', 'label': 'Level_1', 'part_ids': ['part_0', 'part_1']}, {'type': 'object', 'label': 'slab', 'part_ids': ['part_2']}]})
        self.assertEqual(mode, 'auto')
        self.assertEqual(floors[0]['nodes'], [10, 11]); self.assertEqual((floors[0]['elevation_m'], floors[0]['height_m']), (0, 3)); self.assertEqual(floors[0]['source'], 'group')
        self.assertEqual(floors[1]['source_name'], 'slab')

    def test_auto_rows_cannot_share_an_object(self):
        with self.assertRaises(ValueError): self.floors({'mode': 'auto', 'rows': [{'part_ids': ['part_0']}, {'part_ids': ['part_0', 'part_1']}]})
        with self.assertRaises(ValueError): self.floors({'mode': 'auto', 'rows': [{'part_ids': []}]})


class BuildingFloorsImport(RestoredBaseline):
    def stage(self, data):
        sid = self.client.post('/api/imported-scenes', json={'name': 'Towers'}).json()['id']
        stage = self.client.post(f'/api/imported-scenes/{sid}/imports', data={'role': 'building'}, files={'file': ('tower.glb', data, 'model/gltf-binary')})
        self.assertEqual(stage.status_code, 200, stage.text)
        return sid, stage.json()

    def test_review_lists_the_file_tree_with_groups_and_objects(self):
        _, st = self.stage(tower())
        self.assertEqual(len(st['tree']), 1)
        top = st['tree'][0]; self.assertEqual(top['name'], 'Tower')
        self.assertEqual(sorted(c['name'] for c in top['children']), ['Facade_frame', 'Level_1', 'Level_2', 'Level_3'])
        self.assertEqual(len(top['parts']), 7)
        level = next(c for c in top['children'] if c['name'] == 'Level_2'); self.assertEqual(len(level['parts']), 2)

    def test_loose_objects_are_listed_under_the_file(self):
        _, st = self.stage(tower(groups=False))
        self.assertEqual(len(st['tree']), 1); self.assertEqual(st['tree'][0]['name'], 'tower'); self.assertEqual(len(st['tree'][0]['children']), 7)

    def test_auto_floors_from_groups_export_floor_assets(self):
        sid, st = self.stage(tower())
        top = st['tree'][0]; levels = sorted((c for c in top['children'] if c['name'].startswith('Level')), key=lambda c: c['name'])
        spec = {'mode': 'auto', 'rows': [{'type': 'group', 'label': c['name'], 'part_ids': c['parts']} for c in levels]}
        r = self.client.post(f"/api/imported-scenes/{sid}/imports/{st['id']}/apply-buildings", json={'revision': st['revision'], 'buildings': [{'name': 'Tower', 'part_ids': top['parts'], 'floors': spec, 'parallax': True}]})
        self.assertEqual(r.status_code, 200, r.text)
        layer = r.json()['layers'][0]; props = layer['object']['properties']
        self.assertEqual(props['floors_mode'], 'auto'); self.assertTrue(props['parallax'])
        self.assertEqual([f['elevation_m'] for f in props['floors']], [0, 3, 6])
        views = self.client.get(f"/api/objects/{layer['object_id']}/floors"); self.assertEqual(views.status_code, 200, views.text)
        floors = views.json()['floors']; self.assertEqual(len(floors), 3)
        model = self.client.get(floors[1]['url']); self.assertEqual(model.status_code, 200)
        # the floor's own slab and wall, and the facade frame cut at its height
        import trimesh, io
        mesh = trimesh.load(io.BytesIO(model.content), file_type='glb', force='scene')
        lo, hi = mesh.bounds
        self.assertGreaterEqual(lo[1], 2.9); self.assertLessEqual(hi[1], 6.01)
        self.assertLess(lo[0], -5.0, 'the shell (facade frame) is part of the floor at its height')

    def test_manual_slices_and_buildings_without_floors(self):
        sid, st = self.stage(tower())
        top = st['tree'][0]
        r = self.client.post(f"/api/imported-scenes/{sid}/imports/{st['id']}/apply-buildings", json={'revision': st['revision'], 'buildings': [{'name': 'Tower', 'part_ids': top['parts'], 'floors': {'mode': 'manual', 'count': 3, 'height_m': 3}, 'parallax': False}]})
        self.assertEqual(r.status_code, 200, r.text)
        props = r.json()['layers'][0]['object']['properties']
        self.assertEqual(props['floors_mode'], 'manual'); self.assertEqual(len(props['floors']), 3); self.assertFalse(props['parallax'])
        self.assertEqual(props['floor_slices'], {'count': 3, 'height_m': 3.0, 'roof': False, 'roof_height_m': 3.0, 'start_m': 0.0, 'end_m': 9.0})
        sid2, st2 = self.stage(tower())
        level_parts = [c['parts'] for c in st2['tree'][0]['children']]
        r = self.client.post(f"/api/imported-scenes/{sid2}/imports/{st2['id']}/apply-buildings", json={'revision': st2['revision'], 'buildings': [{'name': f'B{i}', 'part_ids': p, 'floors': {'mode': 'none'}} for i, p in enumerate(level_parts)]})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(len(r.json()['layers']), 4); self.assertTrue(all(l['object']['properties']['floors'] == [] for l in r.json()['layers']))

    def auto_tower_with_units(self):
        sid, st = self.stage(tower())
        top = st['tree'][0]; levels = sorted((c for c in top['children'] if c['name'].startswith('Level')), key=lambda c: c['name'])
        spec = {'mode': 'auto', 'rows': [{'type': 'group', 'label': c['name'], 'part_ids': c['parts']} for c in levels]}
        units = {'on': True, 'rows': [{'floor': k + 1, 'part_ids': [p], 'name': f'{c["name"]} unit {i + 1}', 'color': '#123456'} for k, c in enumerate(levels) for i, p in enumerate(c['parts'])]}
        r = self.client.post(f"/api/imported-scenes/{sid}/imports/{st['id']}/apply-buildings", json={'revision': st['revision'], 'buildings': [{'name': 'Tower', 'part_ids': top['parts'], 'floors': spec, 'units': units, 'parallax': False}]})
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()['layers'][0]

    def test_auto_units_are_the_objects_inside_floor_groups(self):
        layer = self.auto_tower_with_units(); units = layer['object']['properties']['units']
        self.assertEqual(len(units), 6); self.assertEqual(units[0]['name'], 'Level_1 unit 1'); self.assertEqual(units[0]['color'], '#123456')
        self.assertTrue(all(u['nodes'] and len(u['polygon']) >= 3 for u in units))
        self.assertEqual({u['floor'] for u in units}, {1, 2, 3})
        floors = self.client.get(f"/api/objects/{layer['object_id']}/floors").json()['floors']
        self.assertEqual(len(floors[0]['plan']['rooms']), 2); self.assertEqual(floors[0]['plan']['rooms'][0]['color'], '#123456')
        import trimesh, io
        model = trimesh.load(io.BytesIO(self.client.get(floors[0]['url']).content), file_type='glb', force='scene')
        self.assertEqual(sum(1 for n in model.graph.nodes_geometry if n.startswith('rtaunit-')), 2, 'the units are their own objects, named for the viewer')

    def test_reopen_reads_the_building_and_saves_manual_floors_with_drawn_units(self):
        layer = self.auto_tower_with_units(); oid = layer['object_id']
        setup = self.client.get(f'/api/objects/{oid}/floors-setup'); self.assertEqual(setup.status_code, 200, setup.text); setup = setup.json()
        self.assertEqual(setup['tree'][0]['name'], 'Tower'); self.assertEqual(len(setup['parts']), 7)
        self.assertAlmostEqual(min(p['base'] for p in setup['parts']), 0, places=3)
        self.assertEqual(setup['properties']['floors_mode'], 'auto')
        self.assertEqual(self.client.get(setup['model_url']).status_code, 200)
        square = [[-2, -2], [2, -2], [2, 2], [-2, 2]]
        r = self.client.post(f'/api/objects/{oid}/floors-setup', json={'floors': {'mode': 'manual', 'count': 3, 'height_m': 3}, 'parallax': True,
                             'units': {'on': True, 'rows': [{'floor': 2, 'name': 'Flat A', 'color': '#ff0000', 'polygon': square}]}})
        self.assertEqual(r.status_code, 200, r.text); props = r.json()['properties']
        self.assertEqual(props['floors_mode'], 'manual'); self.assertTrue(props['parallax'])
        self.assertEqual([(u['name'], u['floor'], u['elevation_m']) for u in props['units']], [('Flat A', 2, 3)])
        overlap = self.client.post(f'/api/objects/{oid}/floors-setup', json={'floors': {'mode': 'manual', 'count': 3, 'height_m': 3},
                                   'units': {'on': True, 'rows': [{'floor': 2, 'polygon': square}, {'floor': 2, 'polygon': [[0, 0], [3, 0], [3, 3], [0, 3]]}]}})
        self.assertEqual(overlap.status_code, 400)
        # saved again through Building properties: the units and floors survive the clean-up
        saved = self.client.post(f'/api/objects/{oid}', json={'properties': props}); self.assertEqual(saved.status_code, 200, saved.text)
        self.assertEqual(saved.json()['properties']['units'][0]['color'], '#ff0000')

    def test_walkthrough_pins_are_kept_inside_their_unit(self):
        layer = self.auto_tower_with_units(); oid = layer['object_id']
        square = [[-2, -2], [2, -2], [2, 2], [-2, 2]]
        r = self.client.post(f'/api/objects/{oid}/floors-setup', json={'floors': {'mode': 'manual', 'count': 3, 'height_m': 3},
                             'units': {'on': True, 'rows': [{'floor': 2, 'name': 'Flat A', 'polygon': square, 'pins': [[0, 0], [1.5, -1], [9, 9], ['x', 1]]}]}})
        self.assertEqual(r.status_code, 200, r.text); unit = r.json()['properties']['units'][0]
        self.assertEqual(unit['pins'], [[0, 0], [1.5, -1]], 'a pin outside the unit, or not a point, is left out')
        saved = self.client.post(f'/api/objects/{oid}', json={'properties': r.json()['properties']}).json()['properties']
        self.assertEqual(saved['units'][0]['pins'], [[0, 0], [1.5, -1]], 'the pins survive Building properties')
        # Auto units keep theirs too (inside the object's outline)
        setup = self.client.get(f'/api/objects/{oid}/floors-setup').json()
        from app import imported_building as IB
        from shapely.geometry import Polygon
        self.assertEqual(IB.unit_pins([[1, 1], [50, 50]], Polygon(square), (1, 1)), [[0, 0]], 'the window coordinates are moved to the building')
        self.assertEqual(len(IB.unit_pins([[0, 0]] * 20, Polygon(square))), IB.PINS_MAX)
        self.assertTrue(setup['properties']['units'])

    def test_building_and_unit_survey_are_saved(self):
        sid, st = self.stage(tower())
        top = st['tree'][0]; levels = sorted((c for c in top['children'] if c['name'].startswith('Level')), key=lambda c: c['name'])
        info = {'name': 'Nile Tower', 'location': '12 Corniche St, Cairo', 'location_url': 'https://maps.google.com/?q=30.04,31.23', 'floors_count': 3, 'area_m2': 1250.5, 'currency': 'EGP', 'units_count': 2}
        units = {'on': True, 'rows': [{'floor': 1, 'part_ids': [levels[0]['parts'][0]], 'name': 'A1', 'status': 'unavailable', 'price': 2500000, 'room_count': 3, 'gallery': ['a' * 64]},
                                      {'floor': 1, 'part_ids': [levels[0]['parts'][1]], 'name': 'A2'}]}
        r = self.client.post(f"/api/imported-scenes/{sid}/imports/{st['id']}/apply-buildings", json={'revision': st['revision'], 'buildings': [{'name': 'Tower', 'part_ids': top['parts'], 'info': info,
            'floors': {'mode': 'auto', 'rows': [{'type': 'group', 'label': c['name'], 'part_ids': c['parts']} for c in levels]}, 'units': units}]})
        self.assertEqual(r.status_code, 200, r.text)
        layer = r.json()['layers'][0]; props = layer['object']['properties']
        self.assertEqual(layer['name'], 'Nile Tower')
        for key in ('location', 'location_url', 'floors_count', 'area_m2', 'currency', 'units_count'): self.assertEqual(props[key], info[key])
        a1, a2 = props['units']
        self.assertEqual((a1['status'], a1['price'], a1['room_count'], a1['gallery']), ('unavailable', 2500000, 3, ['a' * 64]))
        self.assertEqual(a2['status'], 'available'); self.assertGreater(a2['area_m2'], 0, 'the area comes from the outline when not given')
        # saved again through Building properties, and refused bad values
        again = self.client.post(f"/api/objects/{layer['object_id']}", json={'properties': {**props, 'location_url': 'javascript:alert(1)', 'currency': 'XXX'}}).json()['properties']
        self.assertNotIn('location_url', again); self.assertNotIn('currency', again); self.assertEqual(again['units'][0]['price'], 2500000)

    def test_objects_cannot_be_in_two_buildings(self):
        sid, st = self.stage(tower())
        parts = st['tree'][0]['parts']
        r = self.client.post(f"/api/imported-scenes/{sid}/imports/{st['id']}/apply-buildings", json={'revision': st['revision'], 'buildings': [{'name': 'A', 'part_ids': parts}, {'name': 'B', 'part_ids': parts[:1]}]})
        self.assertEqual(r.status_code, 400)


if __name__ == '__main__':
    unittest.main()
