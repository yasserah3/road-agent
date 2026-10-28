import json,subprocess,sys,unittest
from pathlib import Path
import numpy as np
from shapely.geometry import box
from shapely.ops import unary_union
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'road_texture'))
from app.building_model import check
from app.room_geometry import room_boxes
from app.feature_geometry import feature_boxes
from app.style_model import surface_faces
from app import buildings
def sample():return json.loads((ROOT/'tests/fixtures/recessed-balcony-v2.json').read_text())
class RecessedBalconyTests(unittest.TestCase):
    def test_recesses_have_back_and_side_walls_but_no_front_wall(self):
        b=check(sample())
        for s in b['storeys']:
            f=s['features'][0];pieces=room_boxes(s,0,.2);self.assertEqual(len(s['rooms']),2);self.assertFalse(any(p[1]=='wall' and p[0]==f['wall_id'] for p in pieces));self.assertEqual(sum(p[1]=='balcony-rail' for p in pieces),2)
            o=s['openings'][0];host=next(w for w in s['walls'] if w['id']==o['wall_id']);self.assertAlmostEqual(host['start']['z'],-2.9)
    def test_recess_floor_and_room_floor_cover_once_without_material_bleed(self):
        s=sample()['storeys'][0];parts=[p for p in room_boxes(s,3,.2) if p[1] in ('slab','balcony')];polys=[box(p[3],p[7],p[4],p[8]) for p in parts];self.assertAlmostEqual(sum(p.area for p in polys),120);self.assertAlmostEqual(unary_union(polys).area,120)
        self.assertTrue(any(p[1]=='balcony' for p in parts));self.assertTrue(all(p[6]==3 for p in parts));self.assertTrue(all(p['material_id']=='slate' for p in feature_boxes(s,3) if p['role']=='balcony'))
    def test_browser_python_export_geometry_parity_and_materials(self):
        script="import fs from 'node:fs';import {buildingBoxes} from './road_texture/ui/room-geometry.js';console.log(JSON.stringify(buildingBoxes(JSON.parse(fs.readFileSync('tests/fixtures/recessed-balcony-v2.json')))));"
        js=json.loads(subprocess.check_output(['node','--input-type=module','-e',script],cwd=ROOT,text=True));py=buildings.boxes(sample());self.assertEqual([p['id'] for p in js],[p[0] for p in py]);np.testing.assert_allclose([p['bounds'] for p in js],[p[3:] for p in py],atol=1e-8);self.assertTrue(any(p.get('material_id')=='slate' for p in buildings.parts(sample())))
    def test_recessed_walls_have_an_exterior_finish_on_the_balcony_side(self):
        b=sample();s=b['storeys'][0]
        for r in s['rooms']:r['style_id']='brick-townhouse'
        w=next(w for w in s['walls'] if abs(w['start']['z']+2.9)<1e-6 and abs(w['end']['z']+2.9)<1e-6);piece=next(p for p in room_boxes(s,0,.2) if p[1]=='wall' and p[0].startswith(w['id']));faces=surface_faces({'id':piece[0],'wall_id':w['id'],'role':piece[1],'bounds':piece[3:]},s)
        self.assertEqual({f['material_id'] for f in faces if f['normal']==[0,0,-1]},{'brick-warm'});self.assertEqual({f['material_id'] for f in faces if f['normal']==[0,0,1]},{'plaster-ivory'})
if __name__=='__main__':unittest.main()
