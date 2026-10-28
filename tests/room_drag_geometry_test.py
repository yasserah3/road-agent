"""Corner/wall drags preserve polygon floors through validation, meshes and GLB parts."""
import json
from pathlib import Path
import subprocess
import sys
import unittest
from copy import deepcopy
import numpy as np
from shapely.geometry import Polygon,box
from shapely.ops import unary_union
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'road_texture'))
from app.building_model import check
from app.room_plan import room_plan,room_region
from app.room_geometry import room_boxes
from app.style_model import surface_faces
from app import buildings

def sample():return json.loads((ROOT/'tests/fixtures/room-drag-v2.json').read_text())
class RoomDragGeometryTests(unittest.TestCase):
    def test_three_actual_rooms_include_one_shaped_remainder_on_each_storey(self):
        b=check(sample())
        for s in b['storeys']:
            p=room_plan(s);self.assertEqual(len(p['regions']),3);self.assertEqual(sum(not r['rectangular'] for r in p['regions']),1)
            self.assertAlmostEqual(sum(Polygon(r['points']).area for r in p['regions']),11.8*9.8)
    def test_floor_slabs_cover_original_footprint_once(self):
        s=sample()['storeys'][0];parts=[p for p in room_boxes(s,.6,.2) if p[1]=='slab'];polys=[box(p[3],p[7],p[4],p[8]) for p in parts]
        self.assertAlmostEqual(unary_union(polys).area,120);self.assertAlmostEqual(sum(p.area for p in polys),120)
    def test_each_clear_polygon_floor_has_its_own_finish_with_no_bleed(self):
        s=sample()['storeys'][0];parts=[p for p in room_boxes(s,.6,.2) if p[1]=='slab']
        for room in s['rooms']:
            clear=Polygon(room_region(s,room)['points']).buffer(-.1,join_style=2);owned=[]
            for p in parts:
                poly=box(p[3],p[7],p[4],p[8])
                if poly.intersection(clear).area>1e-8:
                    self.assertTrue(p[0].startswith(room['id']+'_floor'));face=next(f for f in surface_faces({'id':p[0],'role':p[1],'bounds':p[3:]},s,.6) if f['normal']==[0,1,0]);self.assertEqual(face['material_id'],room['materials']['floor'] or 'oak');owned.append(poly)
            self.assertAlmostEqual(unary_union(owned).intersection(clear).area,clear.area)
    def test_wall_solids_cover_boundaries_without_doubled_shared_walls(self):
        s=sample()['storeys'][0];walls=[p for p in room_boxes(s,.6,.2) if p[1]=='wall']
        for i,a in enumerate(walls):
            for b in walls[:i]:self.assertLess(box(a[3],a[7],a[4],a[8]).intersection(box(b[3],b[7],b[4],b[8])).area*max(0,min(a[6],b[6])-max(a[5],b[5])),1e-8)
    def test_browser_python_all_box_ids_and_geometry_match(self):
        script="import fs from 'node:fs';import {buildingBoxes} from './road_texture/ui/room-geometry.js';import {configureCatalog} from './road_texture/ui/style-model.js';configureCatalog(JSON.parse(fs.readFileSync('road_texture/ui/building-catalog.json')));console.log(JSON.stringify(buildingBoxes(JSON.parse(fs.readFileSync('tests/fixtures/room-drag-v2.json')))));"
        js=json.loads(subprocess.check_output(['node','--input-type=module','-e',script],cwd=ROOT,text=True));py=buildings.boxes(sample());self.assertEqual([p['id'] for p in js],[p[0] for p in py]);np.testing.assert_allclose([p['bounds'] for p in js],[p[3:] for p in py],atol=1e-8)
    def test_roundtrip_and_export_preserve_floor_materials_and_sites(self):
        b=check(json.loads(json.dumps(check(sample()))));parts=buildings.parts(b)
        for s in b['storeys']:
            for r in s['rooms']:self.assertTrue(any(p['name'].startswith(r['id']+'_floor') and p.get('material_id')==(r['materials']['floor'] or 'oak') for p in parts))
        self.assertTrue(any(p['name'].startswith('site_foundation_') for p in parts))
    def test_invalid_nonorthogonal_or_overlapping_room_rejects(self):
        b=sample();b['storeys'][0]['walls'][0]['start']['x']+=.2
        with self.assertRaises(ValueError):check(b)
    def test_single_shaped_room_validates_and_floor_notch_stays_empty(self):
        script="import fs from 'node:fs';import {deleteRoom} from './road_texture/ui/plan-model.js';const b=JSON.parse(fs.readFileSync('tests/fixtures/room-drag-v2.json'));const s=b.storeys[0];deleteRoom(s,s.rooms[1].id);deleteRoom(s,s.rooms[1].id);console.log(JSON.stringify(b));"
        b=check(json.loads(subprocess.check_output(['node','--input-type=module','-e',script],cwd=ROOT,text=True)));s=b['storeys'][0];self.assertEqual(len(s['rooms']),1);self.assertFalse(room_plan(s)['regions'][0]['rectangular'])
        floors=[box(p[3],p[7],p[4],p[8]) for p in room_boxes(s,0,.2) if p[1]=='slab'];self.assertLess(unary_union(floors).intersection(box(-5,-4,-3,-2)).area,1e-8)
if __name__=='__main__':unittest.main()
