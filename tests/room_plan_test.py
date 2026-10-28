"""Joined-room graph, solid coverage and browser/export parity."""
import json
from pathlib import Path
import subprocess
import sys
import unittest
from copy import deepcopy
import numpy as np
from shapely.geometry import box
from shapely.ops import unary_union
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'road_texture'))
from app.building_model import check
from app.room_plan import room_plan,wall_bounds,plan_slabs
from app.room_geometry import room_boxes
from app.style_model import surface_faces
from app import buildings

def sample():return json.loads((ROOT/'tests/fixtures/joined-storeys-v2.json').read_text())

class RoomPlanTests(unittest.TestCase):
    def test_shared_partition_and_closed_t_junctions(self):
        b=check(sample());s=b['storeys'][0];p=room_plan(s)
        self.assertEqual(len(p['regions']),2)
        shared=[w for w in s['walls'] if len(p['uses'][w['id']])==2]
        self.assertEqual(len(shared),1);self.assertNotEqual(*[r['reversed'] for r in p['uses'][shared[0]['id']]])
        self.assertGreater(len(s['rooms'][0]['boundary']),4)

    def test_wall_boxes_neither_overlap_nor_leave_junction_gaps(self):
        s=sample()['storeys'][0];p=room_plan(s)
        boxes=[wall_bounds(s,w,0) for w in s['walls']]
        polygons=[box(v[0],v[4],v[1],v[5]) for v in boxes]
        self.assertTrue(all(poly.area>0 for poly in polygons))
        for i,a in enumerate(polygons):
            for b in polygons[:i]:self.assertLess(a.intersection(b).area,1e-8)
        outer=unary_union([box(r['bounds'][0]-.1,r['bounds'][2]-.1,r['bounds'][1]+.1,r['bounds'][3]+.1) for r in p['regions']])
        interiors=unary_union([box(r['bounds'][0]+.1,r['bounds'][2]+.1,r['bounds'][1]-.1,r['bounds'][3]-.1) for r in p['regions']])
        self.assertLess(unary_union(polygons).symmetric_difference(outer.difference(interiors)).area,1e-8)

    def test_slabs_cover_union_once_with_room_owned_finishes(self):
        s=sample()['storeys'][0];slabs=plan_slabs(s,3,.2);polys=[box(v[3],v[7],v[4],v[8]) for v in slabs]
        for i,a in enumerate(polys):
            for b in polys[:i]:self.assertLess(a.intersection(b).area,1e-8)
        self.assertTrue(all(abs(v[5]-2.8)<1e-8 and v[6]==3 for v in slabs))
        for room,mid in zip(s['rooms'],('oak','slate')):
            v=next(v for v in slabs if v[0].startswith(room['id']+'_floor'))
            faces=surface_faces({'id':v[0],'role':v[1],'bounds':v[3:]},s,3)
            self.assertEqual(next(f for f in faces if f['normal']==[0,1,0])['material_id'],mid)

    def test_shared_door_cut_and_material_sides_are_unique(self):
        s=sample()['storeys'][0];door=next(o for o in s['openings'] if o['kind']=='door');wall=next(w for w in s['walls'] if w['id']==door['wall_id'])
        pieces=room_boxes(s,0,.2)
        self.assertEqual(sum(v[0]==door['id']+'_leaf' for v in pieces),1)
        target=next(v for v in pieces if v[0].startswith(wall['id']+'_cut'))
        faces=surface_faces({'id':target[0],'role':target[1],'bounds':target[3:]},s)
        self.assertEqual({f['material_id'] for f in faces if f['surface_id'].endswith(':left')},{'plaster-ivory'})
        self.assertEqual({f['material_id'] for f in faces if f['surface_id'].endswith(':right')},{'paint-sage'})

    def test_duplicate_storey_geometry_and_export_parts_are_independent(self):
        b=check(sample());parts=buildings.parts(b);xyz=np.vstack([p['pos'] for p in parts])
        self.assertAlmostEqual(float(xyz[:,1].min()),-.2,places=5);self.assertAlmostEqual(float(xyz[:,1].max()),6,places=5)
        a,z=b['storeys'];self.assertTrue(set(w['id'] for w in a['walls']).isdisjoint(w['id'] for w in z['walls']))
        self.assertEqual(len(room_boxes(a,0,.2)),len(room_boxes(z,3,.2)))

    def test_invalid_shared_references_and_dangling_rooms_reject(self):
        b=sample();s=b['storeys'][0];p=room_plan(s);wall=next(w for w in s['walls'] if len(p['uses'][w['id']])==2)
        e=next(e for e in s['rooms'][1]['boundary'] if e['wall_id']==wall['id']);e['reversed']=not e['reversed']
        with self.assertRaises(ValueError):check(b)
        b=sample();b['storeys'][0]['rooms'][1]['boundary'].pop()
        with self.assertRaises(ValueError):check(b)

    def test_javascript_python_box_and_face_parity(self):
        script="""import fs from 'node:fs';import {buildingBoxes} from './road_texture/ui/room-geometry.js';import {configureCatalog,surfaceFaces} from './road_texture/ui/style-model.js';const b=JSON.parse(fs.readFileSync('tests/fixtures/joined-storeys-v2.json'));configureCatalog(JSON.parse(fs.readFileSync('road_texture/ui/building-catalog.json')));const s=b.storeys[0];const boxes=buildingBoxes(b).filter(p=>p.storey_id===s.id);console.log(JSON.stringify(boxes.map(p=>({id:p.id,bounds:p.bounds,faces:surfaceFaces(p,s)}))));"""
        actual=json.loads(subprocess.check_output(['node','--input-type=module','-e',script],cwd=ROOT,text=True));s=sample()['storeys'][0]
        from app.room_geometry import storey_room_boxes
        expected=storey_room_boxes(sample(),0,0);self.assertEqual(len(actual),len(expected))
        for js,piece in zip(actual,expected):
            self.assertEqual(js['id'],piece[0]);np.testing.assert_allclose(js['bounds'],piece[3:],atol=1e-8)
            faces=surface_faces({'id':piece[0],'role':piece[1],'bounds':piece[3:],'colour':piece[2]},s)
            self.assertEqual(len(js['faces']),len(faces))
            for a,b in zip(js['faces'],faces):
                self.assertEqual(a['material_id'],b['material_id']);self.assertEqual(a['slot'],b['slot']);np.testing.assert_allclose(a['points'],b['points'],atol=1e-8);np.testing.assert_allclose(a['uv'],b['uv'],atol=1e-8)

if __name__=='__main__':unittest.main()
