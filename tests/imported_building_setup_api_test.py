"""Geometry suggestions and polygon assignments on a real normalized imported model."""
import json
from pathlib import Path
import numpy as np
from phase0_smoke import RestoredBaseline


class ImportedSetupAPI(RestoredBaseline):
    def import_building(self):
        import trimesh
        scene=trimesh.Scene()
        for floor in range(3):
            group=f'Floor_{floor+1}';scene.graph.update(frame_to=group,frame_from=scene.graph.base_frame,matrix=np.eye(4))
            slab=trimesh.creation.box(extents=[12,.2,10]);slab.apply_translation([0,floor*3,0])
            scene.add_geometry(slab,node_name=f'slab_{floor}',parent_node_name=group)
            for unit,x in [('A',-3),('B',3)]:
                wall=trimesh.creation.box(extents=[.15,2.8,10]);wall.apply_translation([x,floor*3+1.5,0])
                unit_group=f'Unit_{floor+1}{unit}';scene.graph.update(frame_to=unit_group,frame_from=group,matrix=np.eye(4));scene.add_geometry(wall,node_name=f'wall_{floor}_{unit}',parent_node_name=unit_group)
        roof=trimesh.creation.box(extents=[12,.2,10]);roof.apply_translation([0,9,0]);scene.add_geometry(roof,node_name='roof')
        result=self.client.post('/api/objects/import',files={'file':('named-building.glb',scene.export(file_type='glb'),'model/gltf-binary')})
        self.assertEqual(result.status_code,200,result.text);return result.json()

    def test_surfaces_suggest_three_floors_not_the_roof_and_keep_named_units(self):
        obj=self.import_building();path=f"/api/objects/{obj['id']}/imported-setup"
        result=self.client.get(path);self.assertEqual(result.status_code,200,result.text);doc=result.json()
        self.assertEqual(len(doc['floors']),3);self.assertAlmostEqual(doc['floors'][1]['elevation_m']-doc['floors'][0]['elevation_m'],3,places=2)
        self.assertEqual(len(doc['named_units']),6);self.assertTrue(any('Floor_1' in p['name'] for p in doc['parts']))
        self.assertIn('review',doc['notice'].lower());self.assertNotIn('units',self.client.get('/api/objects').json()['objects'][-1].get('properties',{}))
        self.assertEqual(self.client.get(path).json(),doc)
        preview=self.client.get(doc['model_url']);self.assertEqual(preview.status_code,200);self.assertEqual(preview.content[:4],b'glTF')
        # The setup preview preserves a selectable mesh for each normalized source part.
        import struct
        gltf=json.loads(preview.content[20:20+struct.unpack_from('<I',preview.content,12)[0]])
        self.assertEqual(len(gltf['meshes']),len(doc['parts']));self.assertEqual(gltf['nodes'][0]['name'],'part_0')

    def test_concave_units_survive_properties_and_export_plans_without_bbox_overlap_rejection(self):
        obj=self.import_building();polygon=[[-6,-5],[0,-5],[0,0],[6,0],[6,5],[-6,5]]
        units=[{'id':'l_shape','number':'101','floor':1,'height_m':3,'elevation_m':.2,'polygon':polygon,'part_ids':['part_1','bad/path'],'room_count':3},
               {'id':'corner','number':'102','floor':1,'height_m':3,'elevation_m':.2,'polygon':[[0,-5],[6,-5],[6,0],[0,0]]}]
        result=self.client.post('/api/objects/'+obj['id'],json={'properties':{'units':units}});self.assertEqual(result.status_code,200,result.text)
        stored=result.json()['properties']['units'];self.assertEqual(stored[0]['polygon'],polygon);self.assertEqual(stored[0]['part_ids'],['part_1'])
        result=self.client.get('/api/objects/'+obj['id']+'/floors');self.assertEqual(result.status_code,200,result.text)
        rooms=result.json()['floors'][0]['plan']['rooms'];self.assertEqual(len(rooms[0]['points']),6);self.assertAlmostEqual(rooms[0]['area_m2'],90)
        from shapely.geometry import Point,Polygon
        self.assertTrue(Polygon(polygon).contains(Point(rooms[0]['label'])))
        units[1]['polygon']=[[-2,-2],[2,-2],[2,2],[-2,2]]
        self.assertEqual(self.client.post('/api/objects/'+obj['id'],json={'properties':{'units':units}}).status_code,400)

    def test_no_slabs_returns_explicit_fallback_not_invented_rooms(self):
        from app.imported_building import analyze
        from app.objects import _part
        # One vertical facade: it provides no evidence of floor divisions.
        part=_part([[0,0,0],[0,10,0],[5,10,0]],[[0,1,2]],name='facade')
        result=analyze([part],{'width_m':5,'depth_m':1,'height_m':10})
        self.assertEqual(len(result['floors']),1);self.assertEqual(result['floors'][0]['source'],'manual fallback');self.assertEqual(result['named_units'],[])

    def test_floors_export_without_any_units_and_keep_building_identity(self):
        obj=self.import_building();root='/api/objects/'+obj['id']
        suggestions=self.client.get(root+'/imported-setup').json()['floors']
        result=self.client.post(root,json={'properties':{'floors':suggestions,'units':[]}})
        self.assertEqual(result.status_code,200,result.text);meta=result.json()
        self.assertEqual(len(meta['properties']['floors']),3);self.assertEqual(meta['properties']['units'],[])
        catalog=self.client.get(root+'/floors').json();self.assertTrue(catalog['available']);self.assertEqual(len(catalog['floors']),3)
        for floor in catalog['floors']:
            self.assertFalse(floor['plan']['units_defined']);self.assertEqual(floor['plan']['rooms'],[])
            self.assertTrue(floor['plan']['outlines']);self.assertEqual(self.client.get(floor['url']).content[:4],b'glTF')
        from app import objects as OB,model3d as M3
        from types import SimpleNamespace
        from shapely.geometry import box
        meshes=[]
        M3._object_meshes(SimpleNamespace(kerb_surface=box(0,0,1,1)),{'objects':{'o':{'meta':meta,'parts':OB.load_saved(self.server.OBJECTS/obj['id'])}},'placements':[{'auto':{},'items':[{'id':'o','object':'o','x':0,'y':0,'a':0}]}]},1,1,1,0,0,0,[],[],meshes)
        info=meshes[0]['instance_info'][0];self.assertEqual(info['kind'],'building');self.assertEqual(len(info['properties']['floors']),3);self.assertIn('floor_pose',info)
        self.assertEqual(self.client.get(root+'/floors',params={'revision':'stale'}).status_code,409)

    def test_invalid_polygons_are_not_persisted_as_walkable_boundaries(self):
        from app.property_info import clean
        invalid=[{'id':'crossed','polygon':[[0,0],[2,2],[0,2],[2,0]]},{'id':'nan','polygon':[[0,0],[2,0],[float('nan'),2]]}]
        self.assertEqual(clean({'units':invalid})['units'],[])


if __name__=='__main__':
    import unittest
    unittest.main()
