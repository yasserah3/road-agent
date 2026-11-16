"""Architectural additions through canonical validation and exported material faces."""
import json,subprocess,sys,unittest
from pathlib import Path
from copy import deepcopy
import numpy as np
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'road_texture'))
from app.building_model import check
from app.feature_geometry import feature_boxes
from app import buildings
def sample():return json.loads((ROOT/'tests/fixtures/architecture-v2.json').read_text())
class FeatureGeometryTests(unittest.TestCase):
    def test_drawn_partial_cladding_and_columns_match_browser_geometry(self):
        path=ROOT/'tests/fixtures/drawn-architecture-v2.json';b=check(json.loads(path.read_text()));s=b['storeys'][0]
        script="import fs from 'node:fs';import {featureBoxes} from './road_texture/ui/feature-model.js';const b=JSON.parse(fs.readFileSync('tests/fixtures/drawn-architecture-v2.json'));console.log(JSON.stringify(featureBoxes(b.storeys[0],3)));"
        js=json.loads(subprocess.check_output(['node','--input-type=module','-e',script],cwd=ROOT,text=True));py=feature_boxes(s,3);self.assertEqual([p['id'] for p in js],[p['id'] for p in py]);np.testing.assert_allclose([p['bounds'] for p in js],[p['bounds'] for p in py],atol=1e-8)
        clad=[p for p in py if p['role']=='cladding'];self.assertTrue(clad);self.assertTrue(all(3.5<=p['bounds'][2]<p['bounds'][3]<=5.5 for p in clad))
    def test_columns_inherit_height_and_invalid_partial_cladding_rejects(self):
        b=sample();s=b['storeys'][0];s['features'][0]['height_m']=1;s['height_m']=4;canonical=check(b);self.assertIsNone(canonical['storeys'][0]['features'][0]['height_m']);column=next(p for p in feature_boxes(canonical['storeys'][0]) if p['feature_id']==s['features'][0]['id']);self.assertEqual(column['bounds'][3],4)
        # An interior column marked own_height (a counter, shelves, rooftop units) keeps its own height.
        own=next((f for f in s['features'] if f['kind']=='column'),None)
        if own:
            own.update(height_m=1.0,own_height=True);kept=next(f for f in check(b)['storeys'][0]['features'] if f['id']==own['id'])
            self.assertEqual((kept['height_m'],kept['own_height']),(1.0,True));box=next(p for p in feature_boxes(check(b)['storeys'][0]) if p['feature_id']==own['id']);self.assertEqual(box['bounds'][3],1.0)
            own.update(height_m=None,own_height=False)
        s['features'][2]['base_m']=3.5;s['features'][2]['height_m']=1
        with self.assertRaises(ValueError):check(b)
    def test_roundtrip_and_independent_storey_hosts(self):
        b=check(sample());self.assertEqual(check(b),b)
        for s in b['storeys']:
            self.assertTrue(all(not f['wall_id'] or f['wall_id'] in {w['id'] for w in s['walls']} for f in s['features']))
        self.assertTrue({f['id'] for f in b['storeys'][0]['features']}.isdisjoint(f['id'] for f in b['storeys'][1]['features']))
    def test_browser_python_all_addition_solids_match(self):
        script="import fs from 'node:fs';import {featureBoxes} from './road_texture/ui/feature-model.js';const b=JSON.parse(fs.readFileSync('tests/fixtures/architecture-v2.json'));console.log(JSON.stringify(b.storeys.flatMap((s,i)=>featureBoxes(s,i*3))));"
        js=json.loads(subprocess.check_output(['node','--input-type=module','-e',script],cwd=ROOT,text=True));b=sample();py=[p for i,s in enumerate(b['storeys']) for p in feature_boxes(s,i*3)]
        self.assertEqual([p['id'] for p in js],[p['id'] for p in py]);self.assertEqual([p['material_id'] for p in js],[p['material_id'] for p in py]);np.testing.assert_allclose([p['bounds'] for p in js],[p['bounds'] for p in py],atol=1e-8)
    def test_columns_cladding_and_balcony_export_their_selected_materials(self):
        b=check(sample());parts=buildings.parts(b)
        for s in b['storeys']:
            for f in s['features']:
                faces=[p for p in parts if p['name'].startswith(f['id']+'_')];self.assertTrue(faces)
                self.assertTrue(any(p.get('material_id')==f['material_id'] for p in faces))
                if f['kind']=='balcony':self.assertTrue(any(p.get('material_id')==f['railing_material_id'] for p in faces))
    def test_cladding_respects_window_and_door_clear_openings(self):
        s=sample()['storeys'][0];ps=[p for p in feature_boxes(s) if p['role']=='cladding'];w=s['walls'][0]
        for o in s['openings']:
            x=w['start']['x']+o['offset_m']
            self.assertFalse(any(min(p['bounds'][1],x+o['width_m'])-max(p['bounds'][0],x)>1e-6 and min(p['bounds'][3],o['sill_m']+o['height_m'])-max(p['bounds'][2],o['sill_m'])>1e-6 for p in ps))
    def test_invalid_hosts_sizes_columns_and_duplicate_ids_reject(self):
        for change in [lambda s:s['features'][0].update(x=100),lambda s:s['features'][1].update(wall_id='wall_missing'),lambda s:s['features'][0].update(width_m=float('nan')),lambda s:s['features'].append(deepcopy(s['features'][0])),lambda s:s['features'][1].update(offset_m=3.5)]:
            b=sample();change(b['storeys'][0])
            with self.assertRaises(ValueError):check(b)
    def test_balcony_finished_floor_and_three_sided_rail_elevations(self):
        b=sample();ps=feature_boxes(b['storeys'][1],3.6);slab=next(p for p in ps if p['role']=='balcony');self.assertAlmostEqual(slab['bounds'][3],3.6);self.assertAlmostEqual(slab['bounds'][2],3.42)
        rails=[p for p in ps if p['role']=='balcony-rail'];self.assertEqual(len(rails),6);self.assertAlmostEqual(max(p['bounds'][3] for p in rails),4.7)
if __name__=='__main__':unittest.main()
