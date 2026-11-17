"""Foundation/deck/fence coverage, schema invariants and browser/export parity."""
from copy import deepcopy
import json
from pathlib import Path
import subprocess
import sys
import unittest
import numpy as np
from shapely.geometry import box
from shapely.ops import unary_union
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'road_texture'))
from app.building_model import check,elevation
from app.site_geometry import site_boxes,ground_rects
from app.style_model import surface_faces
from app import buildings
def sample():return json.loads((ROOT/'tests/fixtures/site-v2.json').read_text())

class SiteGeometryTests(unittest.TestCase):
    def test_plot_boundary_roundtrip_does_not_change_export_geometry(self):
        b=sample();before=site_boxes(b);b['site']['plot']={'x':0,'z':0,'w':40,'l':30}
        saved=check(b);self.assertEqual(saved['site']['plot'],b['site']['plot']);self.assertEqual(site_boxes(saved),before)
        for plot in ({'x':0,'z':0,'w':0,'l':30},{'x':4999,'z':0,'w':40,'l':30}):
            bad=deepcopy(b);bad['site']['plot']=plot
            with self.assertRaises(ValueError):check(bad)

    def test_schema_roundtrip_and_site_identity_relationships(self):
        b=sample();self.assertEqual(check(b),b);self.assertEqual(elevation(b,0),.8);self.assertEqual(elevation(b,1),3.8)
        broken=deepcopy(b);broken['site']['decks'][0]['id']=b['storeys'][0]['id']
        with self.assertRaises(ValueError):check(broken)
        for value in (-1,float('nan'),11):
            broken=deepcopy(b);broken['site']['foundation_height_m']=value
            with self.assertRaises(ValueError):check(broken)

    def test_foundation_and_decks_cover_their_unions_without_duplicate_volume(self):
        b=sample();pieces=site_boxes(b)
        for role in ('deck','foundation'):
            polygons=[box(p['bounds'][0],p['bounds'][4],p['bounds'][1],p['bounds'][5]) for p in pieces if p['role']==role]
            self.assertTrue(polygons)
            for i,a in enumerate(polygons):
                for c in polygons[:i]:self.assertLess(a.intersection(c).area,1e-8)
            self.assertLess(abs(sum(p.area for p in polygons)-unary_union(polygons).area),1e-8)
            if role=='deck':self.assertLess(unary_union(polygons).intersection(unary_union([box(r[0],r[2],r[1],r[3]) for r in ground_rects(b)])).area,1e-8)
        self.assertTrue(all(p['bounds'][2]==-.2 and abs(p['bounds'][3]-.6)<1e-8 for p in pieces if p['role']=='foundation'))

    def test_posts_are_shared_and_rails_remain_fitted_between_them(self):
        b=sample();pieces=site_boxes(b);posts=[p for p in pieces if p['role']=='fence-post']
        keys=[tuple(round(v,6) for v in [p['bounds'][0],p['bounds'][4],p['bounds'][2],p['bounds'][3]]) for p in posts]
        self.assertEqual(len(keys),len(set(keys)))
        self.assertTrue(any(p['role']=='deck-support' for p in pieces))
        for p in pieces:
            if p['role']=='fence-rail':self.assertLessEqual(max(p['bounds'][1]-p['bounds'][0],p['bounds'][5]-p['bounds'][4]),1.8+.001)

    def test_deck_edit_validation_rejects_buried_and_contained_geometry(self):
        b=sample();b['site']['deck_elevation_m']=-2
        with self.assertRaisesRegex(ValueError,'below ground'):check(b)
        b=sample();b['site']['decks'][0]['rect']={'x':0,'z':0,'w':1,'l':1}
        with self.assertRaisesRegex(ValueError,'extend beyond'):check(b)
        b=sample();b['site']['fences'][0]['points']=[{'x':0,'z':0},{'x':2,'z':2}]
        with self.assertRaises(ValueError):check(b)

    def test_export_contains_materials_uvs_and_raised_building_geometry(self):
        b=sample();parts=buildings.parts(b);self.assertTrue(parts)
        for material in ('oak','sandstone','charcoal'):self.assertTrue(any(p.get('material_id')==material for p in parts))
        for p in parts:self.assertTrue(np.isfinite(p['pos']).all())
        wall=b['storeys'][0]['walls'][0]['id'];positions=np.vstack([p['pos'] for p in parts if p['name'].startswith(wall)])
        self.assertAlmostEqual(float(positions[:,1].min()),.8,places=5)

    def test_javascript_python_geometry_and_material_uv_parity(self):
        script="""import fs from 'node:fs';import {siteBoxes} from './road_texture/ui/site-model.js';import {configureCatalog,surfaceFaces} from './road_texture/ui/style-model.js';configureCatalog(JSON.parse(fs.readFileSync('road_texture/ui/building-catalog.json')));const b=JSON.parse(fs.readFileSync('tests/fixtures/site-v2.json'));console.log(JSON.stringify(siteBoxes(b).map(p=>({...p,faces:surfaceFaces(p,{rooms:[],walls:[],openings:[]})}))));"""
        js=json.loads(subprocess.check_output(['node','--input-type=module','-e',script],cwd=ROOT,text=True));py=site_boxes(sample());self.assertEqual(len(js),len(py))
        for a,b in zip(js,py):
            self.assertEqual(a['id'],b['id']);self.assertEqual(a['role'],b['role']);self.assertEqual(a['material_id'],b['material_id']);np.testing.assert_allclose(a['bounds'],b['bounds'],atol=1e-8)
            for x,y in zip(a['faces'],surface_faces(b,{'rooms':[],'walls':[],'openings':[]})):
                self.assertEqual(x['material_id'],y['material_id']);np.testing.assert_allclose(x['uv'],y['uv'],atol=1e-8);np.testing.assert_allclose(x['points'],y['points'],atol=1e-8)

if __name__=='__main__':unittest.main()
