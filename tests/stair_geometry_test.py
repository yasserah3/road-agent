"""Stair connections, automatic openings, export parity and persistence."""
import json,subprocess,sys,unittest
from pathlib import Path
from copy import deepcopy
import numpy as np
from shapely.geometry import box
from shapely.ops import unary_union
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'road_texture'))
from app.building_model import check
from app.stair_geometry import stair_layout,stair_openings,validate_stairs
from app.room_geometry import storey_room_boxes
from app import buildings

def sample():return json.loads((ROOT/'tests/fixtures/stairs-v2.json').read_text())
def placed(kind='straight',angle=0,turn='right'):
    b=sample();s=b['storeys'][0];stair=s['stairs'][0];stair.update(type=kind,rotation_deg=angle,turn=turn,x=0,z=0,run_m=3.2)
    l=stair_layout(stair,s['height_m']);rs=[*l['holes'],l['entry'],l['exit']];r=s['footprint']['rect'];stair['x']+=r['x']-(min(p[0] for p in rs)+max(p[1] for p in rs))/2;stair['z']+=r['z']-(min(p[2] for p in rs)+max(p[3] for p in rs))/2
    return check(b)
class StairGeometryTests(unittest.TestCase):
    def test_all_types_rotations_and_turns_reach_next_floor_with_no_intersecting_treads(self):
        for kind in ('straight','l','u'):
            for angle in (0,90,180,270):
                for turn in ('left','right'):
                    b=placed(kind,angle,turn);s=b['storeys'][0];l=stair_layout(s['stairs'][0],s['height_m'],.6);ps=l['pieces'];self.assertEqual(sum(p['role']=='stair-step' for p in ps),18);self.assertAlmostEqual(max(p['bounds'][3] for p in ps),3.6)
                    for i,p in enumerate(ps):
                        a=p['bounds'];self.assertTrue(all(a[k+1]>a[k] for k in (0,2,4)))
                        for q in ps[:i]:self.assertFalse(all(min(a[k+1],q['bounds'][k+1])-max(a[k],q['bounds'][k])>1e-6 for k in (0,2,4)))

    def test_upper_floor_hole_area_is_exact_and_heals_on_removal(self):
        for kind in ('straight','l','u'):
            b=placed(kind);upper=storey_room_boxes(b,1,3);slabs=[p for p in upper if p[1]=='slab'];floor=unary_union([box(p[3],p[7],p[4],p[8]) for p in slabs]);holes=unary_union([box(r[0],r[2],r[1],r[3]) for r in stair_openings(b,1)])
            self.assertAlmostEqual(floor.intersection(holes).area,0);self.assertAlmostEqual(floor.area+holes.area,48)
            del b['storeys'][0]['stairs'];full=storey_room_boxes(b,1,3);self.assertAlmostEqual(sum((p[4]-p[3])*(p[8]-p[7]) for p in full if p[1]=='slab'),48)

    def test_invalid_connections_dimensions_and_duplicate_stairs_reject(self):
        for mutation in (lambda b:b['storeys'].pop(),lambda b:b['storeys'][0]['stairs'][0].update(x=100),lambda b:b['storeys'][0]['stairs'][0].update(steps=3),lambda b:b['storeys'][0]['stairs'][0].update(rotation_deg=45),lambda b:b['storeys'][0]['stairs'].append(deepcopy(b['storeys'][0]['stairs'][0]))):
            b=sample();mutation(b)
            with self.assertRaises(ValueError):check(b)
        b=sample();b['storeys'][0]['stairs'][0]['rotation_deg']=False
        with self.assertRaises(ValueError):check(b)
        plain=sample();plain['storeys'][1]['stairs']=plain['storeys'][0].pop('stairs')
        with self.assertRaises(ValueError):check(plain)

    def test_browser_python_solids_and_openings_match_every_stair_orientation(self):
        cases=[placed(k,a,t) for k in ('straight','l','u') for a in (0,90,180,270) for t in ('left','right')]
        script="import fs from 'node:fs';import {configureCatalog} from './road_texture/ui/style-model.js';import {buildingBoxes} from './road_texture/ui/room-geometry.js';configureCatalog(JSON.parse(fs.readFileSync('road_texture/ui/building-catalog.json')));let t='';for await(const c of process.stdin)t+=c;console.log(JSON.stringify(JSON.parse(t).map(buildingBoxes)));"
        js=json.loads(subprocess.check_output(['node','--input-type=module','-e',script],input=json.dumps(cases),cwd=ROOT,text=True))
        for b,preview in zip(cases,js):
            py=buildings.boxes(b);self.assertEqual([p[0] for p in py],[p['id'] for p in preview]);np.testing.assert_allclose([p[3:] for p in py],[p['bounds'] for p in preview],atol=1e-8)

    def test_canonical_roundtrip_and_export_keep_stair_and_room_materials(self):
        b=placed('l');self.assertEqual(check(check(b)),b);parts=buildings.parts(b);stair=b['storeys'][0]['stairs'][0];treads=[p for p in parts if p['name'].startswith(stair['id']+'_')];self.assertTrue(treads);self.assertTrue(all(p['material_id']=='sandstone' for p in treads));upper=b['storeys'][1]['rooms'][0]['id'];floors=[p for p in parts if p['name'].startswith(upper+'_floor') and p.get('material_id')=='slate'];self.assertTrue(floors)
        b['storeys'][0]['height_m']=3.6;b['site']={'foundation_height_m':.7};b=check(b);parts=buildings.parts(b);ps=np.vstack([p['pos'] for p in parts if p['name'].startswith(stair['id']+'_')]);self.assertAlmostEqual(float(ps[:,1].min()),.7);self.assertAlmostEqual(float(ps[:,1].max()),4.3)

if __name__=='__main__':unittest.main()
