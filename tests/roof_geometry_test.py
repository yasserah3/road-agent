"""Roof shape, canonical persistence, render parity and exported surface checks."""
import json,sys,subprocess,unittest
from pathlib import Path
from copy import deepcopy
import numpy as np
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'road_texture'))
from app.building_model import check
from app.roof_geometry import roof_height,roof_geometry,roof_surfaces
from app import buildings

def sample():return json.loads((ROOT/'tests/fixtures/roof-v2.json').read_text())
def set_type(b,kind,axis='x'):
    s=b['storeys'][1];s['roof'].update(type=kind,axis=axis,pitch_deg=0 if kind=='flat' else 30);s['height_m']=roof_height(s['footprint']['rect'],s['roof']);return s
class RoofGeometryTests(unittest.TestCase):
    def test_canonical_roundtrip_all_types_and_legacy_compatibility(self):
        for kind in ('flat','gable','hip','shed'):
            b=sample();set_type(b,kind);self.assertEqual(check(check(b)),check(b))
        b=sample();del b['storeys'][1]['roof'];b['storeys'][1]['height_m']=1;c=check(b)
        self.assertNotIn('roof',c['storeys'][0]);self.assertNotIn('roof',c['storeys'][1]);self.assertEqual(buildings.boxes(c)[-1][5:7],(3,4))

    def test_schema_rejects_bad_pitch_height_hosts_and_unsupported_records(self):
        for patch in ({'type':'unknown'},{'pitch_deg':90},{'pitch_deg':0},{'eave_height_m':0},{'overhang_m':4},{'axis':'y'}):
            b=sample();b['storeys'][1]['roof'].update(patch)
            with self.subTest(patch=patch),self.assertRaises(ValueError):check(b)
        b=sample();b['storeys'][1]['height_m']=99
        with self.assertRaises(ValueError):check(b)
        b=sample();b['storeys'][0]['roof']=b['storeys'][1]['roof']
        with self.assertRaises(ValueError):check(b)

    def test_closed_manifold_outward_faces_positive_volume_and_physical_pitch(self):
        for kind in ('flat','gable','hip','shed'):
            for axis in ('x','z'):
                b=sample();s=set_type(b,kind,axis);g=roof_geometry(s,3);edges={};volume=0
                for f in roof_surfaces(g):
                    ps=np.asarray(f['points']);normal=np.asarray(f['normal']);self.assertTrue(np.isfinite(normal).all());self.assertAlmostEqual(float(np.linalg.norm(normal)),1)
                    for i,p in enumerate(ps):
                        key=tuple(sorted((tuple(p),tuple(ps[(i+1)%len(ps)]))));edges[key]=edges.get(key,0)+1
                    for i in range(1,len(ps)-1):
                        cross=np.cross(ps[i]-ps[0],ps[i+1]-ps[0]);self.assertGreater(float(cross@normal),0);volume+=float(ps[0]@np.cross(ps[i],ps[i+1]))/6
                    if 0.01<normal[1]<.999:self.assertAlmostEqual(float(np.degrees(np.arccos(normal[1]))),30)
                self.assertTrue(all(n==2 for n in edges.values()));self.assertGreater(volume,0)

    def test_browser_python_geometry_uv_and_bounds_parity_for_all_types(self):
        cases=[]
        for kind in ('flat','gable','hip','shed'):
            for axis in ('x','z'):
                b=sample();s=set_type(b,kind,axis);cases.append(b)
                if kind=='shed':other=deepcopy(b);other['storeys'][1]['roof']['reverse']=True;cases.append(other)
        script="import fs from 'node:fs';import {roofGeometry,roofSurfaces} from './road_texture/ui/roof-model.js';let t='';for await(const c of process.stdin)t+=c;console.log(JSON.stringify(JSON.parse(t).map(b=>{const g=roofGeometry(b.storeys[1],3);return {g,faces:roofSurfaces(g,[.7,.5])};})));"
        js=json.loads(subprocess.check_output(['node','--input-type=module','-e',script],input=json.dumps(cases),cwd=ROOT,text=True))
        for b,out in zip(cases,js):
            g=roof_geometry(b['storeys'][1],3);self.assertEqual(out['g'],g)
            for a,p in zip(out['faces'],roof_surfaces(g,(.7,.5))):
                self.assertEqual(a['id'],p['id']);np.testing.assert_allclose(a['normal'],p['normal'],atol=1e-9);np.testing.assert_allclose(a['uv'],p['uv'],atol=1e-9)

    def test_export_uses_sloped_material_faces_instead_of_a_box(self):
        for kind in ('flat','gable','hip','shed'):
            b=sample();s=set_type(b,kind);parts=[p for p in buildings.parts(b) if p['name'].startswith(s['id']+'_roof_')]
            self.assertTrue(parts);self.assertTrue(all(p['material_id']=='slate' for p in parts));self.assertTrue(all(p['uv'] is not None for p in parts))
            points=np.vstack([p['pos'] for p in parts]);self.assertAlmostEqual(float(points[:,1].min()),3);self.assertAlmostEqual(float(points[:,1].max()),3+s['height_m'])
            if kind!='flat':self.assertTrue(any(.01<abs(float(np.cross(p['pos'][1]-p['pos'][0],p['pos'][2]-p['pos'][0])[1])) and len(set(p['pos'][:,1]))>1 for p in parts))

if __name__=='__main__':unittest.main()
