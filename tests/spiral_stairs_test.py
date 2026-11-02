import json,subprocess,sys,unittest
from pathlib import Path
from copy import deepcopy
import numpy as np
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'road_texture'))
from app.building_model import check
from app.stair_geometry import stair_layout
from app.style_model import surface_faces
from app import buildings

class SpiralStairTests(unittest.TestCase):
    def sample(self):
        b=json.loads((ROOT/'tests/fixtures/stairs-v2.json').read_text(encoding='utf-8'));b['storeys'][0]['stairs'][0].update(type='spiral',spiral_radius_m=1.5,x=2,z=-1,rotation_deg=0);return b
    def test_spiral_schema_persistence_and_invalid_dimensions(self):
        b=self.sample();self.assertEqual(check(check(b)),check(b))
        for patch in ({'spiral_radius_m':False},{'spiral_radius_m':.7},{'spiral_radius_m':1},{'width_m':1.45},{'steps':4},{'steps':128}):
            bad=deepcopy(b);bad['storeys'][0]['stairs'][0].update(patch)
            with self.assertRaises(ValueError):check(bad)
        b['defaults']['slab_thickness_m']=.5;b['storeys'][0]['stairs'][0]['railing']=dict(style='pickets',sides='both',height_m=2,material_id='oak',infill_material_id='oak')
        with self.assertRaisesRegex(ValueError,'landing'):check(b)
    def test_source_clearance_checks_low_treads_beneath_the_upper_landing(self):
        b=self.sample();b['storeys'][0]['features']=[dict(id='spiral_column',name='Column',kind='column',x=2.8,z=-1.8,width_m=.15,depth_m=.15,height_m=None,base_m=0,thickness_m=.06,offset_m=0,railing=False,railing_height_m=1,material_id='oak')]
        with self.assertRaisesRegex(ValueError,'column'):check(b)
    def test_javascript_python_spiral_faces_normals_uv_and_bounds_match(self):
        cases=[]
        for angle in (0,90,180,270):
            for turn in ('left','right'):
                for steps in (12,19):
                    s=self.sample()['storeys'][0]['stairs'][0];s.update(rotation_deg=angle,turn=turn,steps=steps,railing=dict(style='horizontal',sides='both',height_m=1.1,material_id='charcoal',infill_material_id='oak'));cases.append(s)
        script="import fs from 'node:fs';import {stairLayout} from './road_texture/ui/stair-model.js';import {surfaceFaces,configureCatalog} from './road_texture/ui/style-model.js';configureCatalog(JSON.parse(fs.readFileSync('road_texture/ui/building-catalog.json')));let t='';for await(const c of process.stdin)t+=c;console.log(JSON.stringify(JSON.parse(t).map(s=>stairLayout(s,3,.7).pieces.map(p=>({id:p.id,bounds:p.bounds,faces:surfaceFaces(p,{rooms:[],walls:[],openings:[]},.7)})))));"
        js=json.loads(subprocess.check_output(['node','--input-type=module','-e',script],input=json.dumps(cases),text=True,cwd=ROOT))
        for s,preview in zip(cases,js):
            ps=stair_layout(s,3,.7)['pieces'];self.assertEqual([p['id'] for p in ps],[p['id'] for p in preview])
            for p,q in zip(ps,preview):
                np.testing.assert_allclose(p['bounds'],q['bounds'],atol=1e-8)
                for a,c in zip(surface_faces(p,dict(rooms=[],walls=[],openings=[]),.7),q['faces']):
                    for key in ('points','normal','uv'):np.testing.assert_allclose(a[key],c[key],atol=1e-8)
    def test_export_includes_wedge_treads_and_full_centre_column_caps(self):
        b=check(self.sample());s=b['storeys'][0]['stairs'][0];parts=buildings.parts(b);core=[p for p in parts if p['name'].startswith(s['id']+'_core_')];self.assertEqual(len(core),74);self.assertTrue(any(len(p['pos'])==72 for p in core));treads=[p for p in parts if '_sector_' in p['name']];self.assertTrue(treads);self.assertTrue(all(p['material_id']=='sandstone' for p in treads));self.assertAlmostEqual(max(float(p['pos'][:,1].max()) for p in treads),3)

if __name__=='__main__':unittest.main()
