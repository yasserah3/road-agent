"""Per-room floors, partition solids and export parity for a drawn T plan."""
import json
from pathlib import Path
import subprocess
import sys
import unittest
import numpy as np
from shapely.geometry import box
from shapely.ops import unary_union
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'road_texture'))
from app.building_model import check
from app.room_plan import room_plan,room_region
from app.room_geometry import room_boxes
from app.style_model import surface_faces
from app import buildings
def sample():return json.loads((ROOT/'tests/fixtures/partitioned-rooms-v2.json').read_text())
class PartitionGeometryTests(unittest.TestCase):
    def test_closed_three_room_plan_on_each_independent_storey(self):
        b=check(sample())
        for s in b['storeys']:
            p=room_plan(s);self.assertEqual(len(p['regions']),3);self.assertEqual(sum(len(refs)==2 for refs in p['uses'].values()),3)
        self.assertTrue(set(r['id'] for r in b['storeys'][0]['rooms']).isdisjoint(r['id'] for r in b['storeys'][1]['rooms']))
    def test_floor_tiles_cover_the_old_footprint_once(self):
        b=sample();s=b['storeys'][0];parts=[p for p in room_boxes(s,.6,.2) if p[1]=='slab'];polys=[box(p[3],p[7],p[4],p[8]) for p in parts]
        for i,a in enumerate(polys):
            for c in polys[:i]:self.assertLess(a.intersection(c).area,1e-8)
        self.assertAlmostEqual(unary_union(polys).area,80);self.assertAlmostEqual(sum(p.area for p in polys),80)
        for p in parts:self.assertAlmostEqual(p[5],.4);self.assertAlmostEqual(p[6],.6)
    def test_every_clear_room_floor_has_its_own_finish_with_no_bleed(self):
        b=sample();s=b['storeys'][0];parts=[p for p in room_boxes(s,.6,.2) if p[1]=='slab']
        for room in s['rooms']:
            region=room_region(s,room);x0,x1,z0,z1=region['bounds'];clear=box(x0+.1,z0+.1,x1-.1,z1-.1);own=[]
            for p in parts:
                poly=box(p[3],p[7],p[4],p[8]);face=next(f for f in surface_faces({'id':p[0],'role':p[1],'bounds':p[3:]},s,.6) if f['normal']==[0,1,0])
                if poly.intersection(clear).area>1e-8:self.assertTrue(p[0].startswith(room['id']+'_floor'));self.assertEqual(face['material_id'],room['materials']['floor']);own.append(poly)
            self.assertAlmostEqual(unary_union(own).intersection(clear).area,clear.area)
    def test_partition_solids_do_not_overlap_and_doors_cut_once(self):
        s=sample()['storeys'][0];pieces=room_boxes(s,.6,.2);walls=[p for p in pieces if p[1]=='wall']
        for i,a in enumerate(walls):
            for b in walls[:i]:
                intersection=box(a[3],a[7],a[4],a[8]).intersection(box(b[3],b[7],b[4],b[8])).area*max(0,min(a[6],b[6])-max(a[5],b[5]));self.assertLess(intersection,1e-8)
        door=next(o for o in s['openings'] if o['kind']=='door');self.assertEqual(sum(p[0]==door['id']+'_leaf' for p in pieces),1)
    def test_browser_python_floor_and_wall_box_parity(self):
        script="import fs from 'node:fs';import {buildingBoxes} from './road_texture/ui/room-geometry.js';import {configureCatalog} from './road_texture/ui/style-model.js';configureCatalog(JSON.parse(fs.readFileSync('road_texture/ui/building-catalog.json')));console.log(JSON.stringify(buildingBoxes(JSON.parse(fs.readFileSync('tests/fixtures/partitioned-rooms-v2.json')))));"
        js=json.loads(subprocess.check_output(['node','--input-type=module','-e',script],cwd=ROOT,text=True));py=buildings.boxes(sample());self.assertEqual([p['id'] for p in js],[p[0] for p in py]);np.testing.assert_allclose([p['bounds'] for p in js],[p[3:] for p in py],atol=1e-8)
    def test_export_preserves_different_floor_materials_and_sites(self):
        b=sample();parts=buildings.parts(b)
        for room in b['storeys'][0]['rooms']:
            self.assertTrue(any(p['name'].startswith(room['id']+'_floor') and p.get('material_id')==room['materials']['floor'] for p in parts))
        self.assertTrue(any(p['name'].startswith('site_foundation_') for p in parts));self.assertTrue(any(p['name'].startswith('site_deck_') for p in parts))
if __name__=='__main__':unittest.main()
