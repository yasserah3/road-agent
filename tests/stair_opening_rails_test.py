import json,subprocess,sys,unittest
from pathlib import Path
from copy import deepcopy
import numpy as np
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'road_texture'))
from app.building_model import check
from app.stair_geometry import stair_layout,stairs_for_storey
from app.style_model import surface_faces
from app import buildings

class OpeningGuardTests(unittest.TestCase):
    def sample(self):return json.loads((ROOT/'tests/fixtures/stairs-v2.json').read_text(encoding='utf-8'))
    def settings(self):return dict(style='horizontal',sides='both',height_m=1.1,material_id='charcoal',infill_material_id='oak')
    def test_guard_schema_old_design_compatibility_and_real_export_materials(self):
        b=self.sample();s=b['storeys'][0]['stairs'][0];self.assertNotIn('opening_railing',check(b)['storeys'][0]['stairs'][0]);s['opening_railing']=self.settings();b=check(b);self.assertEqual(check(b),b)
        parts=[p for p in buildings.parts(b) if '_opening_guard_' in p['name']];self.assertTrue(parts);self.assertEqual({p['material_id'] for p in parts},{'charcoal','oak'});ps=np.vstack([p['pos'] for p in parts]);self.assertAlmostEqual(float(ps[:,1].min()),3,places=5);self.assertAlmostEqual(float(ps[:,1].max()),4.1,places=5)
        for patch in ({'height_m':0},{'style':'unknown'},{'height_m':False}):
            bad=deepcopy(b);bad['storeys'][0]['stairs'][0]['opening_railing'].update(patch)
            with self.assertRaises(ValueError):check(bad)
    def test_upper_storey_ownership_healing_and_none(self):
        b=self.sample();s=b['storeys'][0]['stairs'][0];s['opening_railing']=self.settings();self.assertFalse(any(p.get('opening_guard') for p in stairs_for_storey(b,0)));self.assertTrue(stairs_for_storey(b,1,3));s['opening_railing']['style']='none';self.assertFalse(stairs_for_storey(b,1,3));s['opening_railing']['style']='panel';b['storeys'][0]['stairs']=[];self.assertFalse(stairs_for_storey(b,1,3))
    def test_browser_python_upper_guard_geometry_parity_all_types_turns_and_directions(self):
        cases=[]
        for kind in ('straight','l','u'):
            for angle in (0,90,180,270):
                for turn in ('left','right'):
                    for style in ('pickets','horizontal','panel'):
                        b=self.sample();s=b['storeys'][0]['stairs'][0];s.update(type=kind,rotation_deg=angle,turn=turn,run_m=3.2,opening_railing={**self.settings(),'style':style});cases.append(b)
        script="import fs from 'node:fs';import {stairsForStorey} from './road_texture/ui/stair-model.js';import {surfaceFaces,configureCatalog} from './road_texture/ui/style-model.js';configureCatalog(JSON.parse(fs.readFileSync('road_texture/ui/building-catalog.json')));let t='';for await(const c of process.stdin)t+=c;console.log(JSON.stringify(JSON.parse(t).map(b=>stairsForStorey(b,1,3).map(p=>({id:p.id,bounds:p.bounds,faces:surfaceFaces(p,b.storeys[1],3)})))));"
        preview=json.loads(subprocess.check_output(['node','--input-type=module','-e',script],input=json.dumps(cases),text=True,cwd=ROOT))
        for b,js in zip(cases,preview):
            ps=stairs_for_storey(b,1,3);self.assertEqual([p['id'] for p in ps],[p['id'] for p in js])
            for p,q in zip(ps,js):
                np.testing.assert_allclose(p['bounds'],q['bounds'],atol=1e-8)
                for a,c in zip(surface_faces(p,b['storeys'][1],3),q['faces']):
                    for key in ('points','normal','uv'):np.testing.assert_allclose(a[key],c[key],atol=1e-8)

if __name__=='__main__':unittest.main()
