"""Cuts, frames, transparent glazing, model rules and browser/export parity."""
from copy import deepcopy
import json
from pathlib import Path
import subprocess
import sys
import unittest
import numpy as np
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'road_texture'))
from app import buildings
from app.building_model import check
from app.opening_geometry import wall_box


def sample():return json.loads((ROOT/'tests/fixtures/openings-v2.json').read_text())


class OpeningGeometryTests(unittest.TestCase):
    def test_each_opening_is_a_real_void_through_its_host_wall(self):
        b=sample();s=b['storeys'][0];walls={w['id']:w for w in s['walls']}
        solids=[v for v in buildings.boxes(b) if v[1]=='wall']
        for o in s['openings']:
            w=walls[o['wall_id']];p=wall_box(w,o['offset_m']+o['width_m']/2,o['offset_m']+o['width_m']/2,o['sill_m']+o['height_m']/2,o['sill_m']+o['height_m']/2,depth=0)
            x,y,z=p[0],p[2],p[4]
            self.assertFalse(any(v[3]<x<v[4] and v[5]<y<v[6] and v[7]<z<v[8] for v in solids),o['id'])
        self.assertEqual(sum(v[1]=='door-leaf' for v in buildings.boxes(b)),2)
        self.assertEqual(sum(v[1]=='glass' for v in buildings.boxes(b)),3)

    def test_wall_volume_removes_exactly_the_opening_volume(self):
        b=sample();s=b['storeys'][0];baseline=deepcopy(b);baseline['storeys'][0]['openings']=[]
        volume=lambda pieces:sum((v[4]-v[3])*(v[6]-v[5])*(v[8]-v[7]) for v in pieces if v[1]=='wall')
        removed=sum(o['width_m']*o['height_m']*.2 for o in s['openings'])
        self.assertAlmostEqual(volume(buildings.boxes(baseline))-volume(buildings.boxes(b)),removed)

    def test_all_generated_parts_have_outward_faces_and_positive_thickness(self):
        for part in buildings.parts(sample()):
            p=part['pos'];t=p[part['faces']];center=(p.min(axis=0)+p.max(axis=0))/2
            normals=np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0])
            self.assertTrue(np.all(np.sum(normals*(t.mean(axis=1)-center),axis=1)>0),part['name'])
            self.assertEqual(len(part['colour']),4)
            self.assertTrue(np.all(p.max(axis=0)-p.min(axis=0)>0))
        glass=[p for p in buildings.parts(sample()) if p['name'].endswith('_glass')]
        self.assertTrue(all(p['colour'][3]==.3 for p in glass))

    def test_corner_head_sill_and_overlap_validation(self):
        for mutation in ('corner','end','head','floating-door','window-sill','overlap','stacked'):
            b=sample();s=b['storeys'][0];o=s['openings'][0]
            if mutation=='corner':o['offset_m']=.1
            if mutation=='end':o['offset_m']=7
            if mutation=='head':o['height_m']=2.95
            if mutation=='floating-door':o['sill_m']=.2
            if mutation=='window-sill':s['openings'][1]['sill_m']=0
            if mutation in ('overlap','stacked'):
                s['openings'][1]['offset_m']=o['offset_m']+.5
                if mutation=='stacked':o['height_m']=.5;s['openings'][1]['sill_m']=1.5
            with self.subTest(mutation=mutation),self.assertRaises(ValueError):check(b)

    def test_deleting_openings_restores_original_wall_geometry(self):
        b=sample();b['storeys'][0]['openings']=[]
        self.assertEqual(len(buildings.boxes(b)),5)
        self.assertEqual([p[0] for p in buildings.boxes(b)[:4]],['wall_0','wall_1','wall_2','wall_3'])

    def test_flipping_changes_asset_side_but_not_the_wall_cut(self):
        a=sample();b=deepcopy(a)
        for o in b['storeys'][0]['openings']:o['facing']='left' if o['facing']=='right' else 'right'
        self.assertEqual([p for p in buildings.boxes(a) if p[1]=='wall'],[p for p in buildings.boxes(b) if p[1]=='wall'])
        self.assertNotEqual([p for p in buildings.boxes(a) if p[1]=='door-leaf'],[p for p in buildings.boxes(b) if p[1]=='door-leaf'])

    def test_javascript_python_parity_for_all_wall_directions_and_facing(self):
        cases=[sample()]
        for facing in ('left','right'):
            b=sample()
            for o in b['storeys'][0]['openings']:o['facing']=facing
            # Include an undrawn lower floor to test translated Y elevation.
            lower=check({'levels':[{'h':4}]},'cc0000000099')['storeys'][0]
            b['storeys'].insert(0,lower);cases.append(check(b))
        source="import {buildingBoxes} from './road_texture/ui/room-geometry.js';let input='';for await(const c of process.stdin)input+=c;console.log(JSON.stringify(JSON.parse(input).map(buildingBoxes)));"
        js=json.loads(subprocess.check_output(['node','--input-type=module','-e',source],input=json.dumps(cases).encode(),cwd=ROOT))
        for b,preview in zip(cases,js):
            parts=buildings.boxes(b)
            self.assertEqual([p['id'] for p in preview],[p[0] for p in parts])
            self.assertEqual([p['role'] for p in preview],[p[1] for p in parts])
            np.testing.assert_allclose([p['bounds'] for p in preview],[p[3:] for p in parts],atol=1e-9,rtol=0)
            for p,v in zip(preview,parts):
                if 'colour' in p:np.testing.assert_allclose(p['colour'],v[2])


if __name__=='__main__':unittest.main(verbosity=2)
