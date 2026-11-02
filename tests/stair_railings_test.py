import json,subprocess,sys,unittest
from pathlib import Path
from copy import deepcopy
import numpy as np
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'road_texture'))
from app.building_model import check
from app.stair_geometry import stair_layout
from app.style_model import surface_faces
from app import buildings

class StairRailingsTests(unittest.TestCase):
    def sample(self):return json.loads((ROOT/'tests/fixtures/stairs-v2.json').read_text(encoding='utf-8'))
    def railing(self):return dict(style='horizontal',sides='both',height_m=1.1,material_id='charcoal',infill_material_id='oak')
    def test_railing_schema_and_old_design_compatibility(self):
        b=self.sample();self.assertNotIn('railing',check(b)['storeys'][0]['stairs'][0]);s=b['storeys'][0]['stairs'][0];s['railing']=self.railing();self.assertEqual(check(check(b)),check(b))
        for patch in ({'height_m':0},{'height_m':True},{'style':'cable'},{'sides':'outside'},{'unexpected':1}):
            bad=deepcopy(b);bad['storeys'][0]['stairs'][0]['railing'].update(patch)
            with self.assertRaises(ValueError):check(bad)
    def test_sloping_rail_faces_match_browser_for_all_types_directions_and_turns(self):
        cases=[]
        for kind in ('straight','l','u'):
            for angle in (0,90,180,270):
                for turn in ('left','right'):
                    for style in ('pickets','horizontal','panel'):
                        s=deepcopy(self.sample()['storeys'][0]['stairs'][0]);s.update(type=kind,rotation_deg=angle,turn=turn,railing={**self.railing(),'style':style});cases.append(s)
        script="import fs from 'node:fs';import {stairLayout} from './road_texture/ui/stair-model.js';import {surfaceFaces,configureCatalog} from './road_texture/ui/style-model.js';configureCatalog(JSON.parse(fs.readFileSync('road_texture/ui/building-catalog.json')));let t='';for await(const c of process.stdin)t+=c;const storey={rooms:[],walls:[],openings:[]};console.log(JSON.stringify(JSON.parse(t).map(s=>stairLayout(s,3,.7).pieces.filter(p=>p.rail_faces).map(p=>({bounds:p.bounds,faces:surfaceFaces(p,storey,.7)})))));"
        js=json.loads(subprocess.check_output(['node','--input-type=module','-e',script],input=json.dumps(cases),text=True,cwd=ROOT))
        for s,preview in zip(cases,js):
            ps=[p for p in stair_layout(s,3,.7)['pieces'] if p.get('rail_faces')];self.assertEqual(len(ps),len(preview))
            for p,q in zip(ps,preview):
                np.testing.assert_allclose(p['bounds'],q['bounds'],atol=1e-8)
                faces=surface_faces(p,dict(rooms=[],walls=[],openings=[]),.7)
                for a,c in zip(faces,q['faces']):
                    for key in ('points','normal','uv'):np.testing.assert_allclose(a[key],c[key],atol=1e-8)
    def test_export_uses_real_sloping_rail_faces_and_separate_materials(self):
        b=self.sample();s=b['storeys'][0]['stairs'][0];s['railing']=self.railing();parts=buildings.parts(check(b));rails=[p for p in parts if '_railing_' in p['name']];self.assertTrue(rails);self.assertEqual({p['material_id'] for p in rails},{'charcoal','oak'})
        points=np.vstack([p['pos'] for p in rails]);self.assertAlmostEqual(float(points[:,1].max()),4.1,places=5)
        self.assertTrue(any(len(set(np.round(p['pos'][:,1],5)))>2 for p in rails))

if __name__=='__main__':unittest.main()
