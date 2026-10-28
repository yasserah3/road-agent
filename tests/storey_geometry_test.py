"""Regression checks for lower wall caps colliding with upper floor surfaces."""
import json,subprocess,sys,unittest
from pathlib import Path
import numpy as np
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'road_texture'))
from app import buildings
from app.room_geometry import storey_room_boxes
from app.storey_geometry import trim_under_slabs

def sample(name):return json.loads((ROOT/'tests/fixtures'/name).read_text())
class StoreyGeometryTests(unittest.TestCase):
    def test_joined_storeys_have_no_lower_solid_inside_the_upper_floor(self):
        b=sample('joined-storeys-v2.json');before=json.dumps(b);lower=storey_room_boxes(b,0,0);upper=storey_room_boxes(b,1,3)
        slabs=[p for p in upper if p[1] in ('slab','balcony')]
        for p in lower:
            if p[1] in ('slab','balcony'):continue
            for s in slabs:self.assertFalse(all(min(p[k+1],s[k+1])-max(p[k],s[k])>1e-6 for k in (3,5,7)))
        self.assertEqual(json.dumps(b),before)
        self.assertTrue(all(p[6]<=2.8+1e-6 for p in lower if p[1]=='wall'))
        self.assertEqual(max(p[6] for p in upper if p[1]=='wall'),6)

    def test_setback_and_balcony_masks_preserve_exposed_wall_height(self):
        wall=('wall_a','wall',(1,1,1),0,10,0,3,0,.2)
        slabs=[('floor','slab',(1,1,1),0,5,2.8,3,-1,1)]
        pieces=trim_under_slabs([wall],slabs)
        self.assertEqual(len(pieces),2)
        self.assertTrue(any(p[3:]==(5,10,0,3,0,.2) for p in pieces))
        self.assertTrue(any(p[3:]==(0,5,0,2.8,0,.2) for p in pieces))
        self.assertEqual(len({p[0] for p in pieces}),2)

    def test_browser_export_parity_and_clipped_feature_materials(self):
        cases=[sample(n) for n in ['joined-storeys-v2.json','architecture-v2.json','recessed-balcony-v2.json']]
        source="import fs from 'node:fs';import {configureCatalog} from './road_texture/ui/style-model.js';configureCatalog(JSON.parse(fs.readFileSync('road_texture/ui/building-catalog.json')));import {buildingBoxes} from './road_texture/ui/room-geometry.js';let input='';for await(const c of process.stdin)input+=c;console.log(JSON.stringify(JSON.parse(input).map(buildingBoxes)));"
        js=json.loads(subprocess.check_output(['node','--input-type=module','-e',source],input=json.dumps(cases),text=True,cwd=ROOT))
        for b,preview in zip(cases,js):
            actual=buildings.boxes(b);self.assertEqual([p[0] for p in actual],[p['id'] for p in preview]);np.testing.assert_allclose([p[3:] for p in actual],[p['bounds'] for p in preview],atol=1e-8)
        b=cases[1];floor=b['storeys'][0];parts=buildings.parts(b)
        for feature in floor['features']:
            if feature['kind']!='column':continue
            faces=[p for p in parts if p['name'].startswith(feature['id']+'_')];self.assertTrue(faces)
            self.assertTrue(any(p.get('material_id')==feature['material_id'] for p in faces))
            self.assertLessEqual(max(float(p['pos'][:,1].max()) for p in faces),floor['height_m']-b['defaults']['slab_thickness_m']+1e-6)

if __name__=='__main__':unittest.main()
