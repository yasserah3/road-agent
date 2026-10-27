"""Face materials, module fitting, textures and Python/browser parity."""
from copy import deepcopy
import json
from pathlib import Path
import subprocess
import sys
import unittest
import numpy as np
from PIL import Image
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'road_texture'))
from app import buildings
from app.building_model import check
from app.room_geometry import room_boxes
from app.style_model import get_catalog,get_style,surface_faces


def sample():return json.loads((ROOT/'tests/fixtures/styled-room-v2.json').read_text())
def pieces(b):
    s=b['storeys'][0]
    return [{'id':p[0],'role':p[1],'colour':p[2],'bounds':p[3:]} for p in room_boxes(s,0,b['defaults']['slab_thickness_m'])]


class StyleGeometryTests(unittest.TestCase):
    def test_original_catalog_assets_and_semantic_fit_slots(self):
        c=get_catalog();self.assertEqual(len(c['styles']),3);self.assertEqual(len(c['materials']),8)
        for m in c['materials']:
            with Image.open(ROOT/'road_texture/ui'/m['image']) as image:self.assertEqual(image.size,(192,192));self.assertEqual(image.mode,'RGB')
            self.assertTrue(all(v>0 for v in m['tile_m']))
        for s in c['styles']:
            self.assertEqual(set(s['slots']),{'wall_short','wall_long','corner','door_frame','window_frame'})
            self.assertLessEqual(s['slots']['corner']['width_m'],.1)
            self.assertTrue(s['slots']['wall_long']['fit']['cut_length'])
            self.assertFalse(s['slots']['wall_long']['fit']['stretch_texture'])

    def test_all_four_wall_directions_have_distinct_inside_outside_bindings(self):
        b=sample();s=b['storeys'][0];found=set()
        for piece in pieces(b):
            for face in surface_faces(piece,s):
                if piece['role']=='wall' and face['surface_id'].endswith(':left'):
                    self.assertEqual(face['material_id'],'plaster-ivory');found.add(face['surface_id'])
                if piece['role']=='wall' and face['surface_id'].endswith(':right'):
                    self.assertEqual(face['material_id'],'brick-warm');found.add(face['surface_id'])
        self.assertEqual(len(found),8)

    def test_modules_cover_every_face_exactly_and_uvs_are_not_degenerate(self):
        b=sample();s=b['storeys'][0];slots=set()
        for piece in pieces(b):
            bounds=piece['bounds'];dx=bounds[1]-bounds[0];dy=bounds[3]-bounds[2];dz=bounds[5]-bounds[4]
            area=0
            for face in surface_faces(piece,s):
                p=np.array(face['points']);normal=np.cross(p[1]-p[0],p[2]-p[0]);area+=np.linalg.norm(normal)
                self.assertGreater(float(np.dot(normal,face['normal'])),0)
                uv=np.array(face['uv']);self.assertGreater(abs(float(np.linalg.det(np.stack([uv[1]-uv[0],uv[2]-uv[0]])))),0)
                if face['slot']:slots.add(face['slot'])
                if face['slot'] in ('wall_short','wall_long'):
                    length=np.ptp(p[:,0])+np.ptp(p[:,2]);self.assertLessEqual(length,2+1e-8)
                    m=next(m for m in get_catalog()['materials'] if m['id']==face['material_id'])
                    self.assertAlmostEqual(float(np.ptp(uv[:,0])),float(length/m['tile_m'][0]))
            self.assertAlmostEqual(area,2*(dx*dy+dx*dz+dy*dz))
        self.assertTrue({'wall_short','wall_long','corner','door_frame','window_frame'}.issubset(slots))

    def test_style_trim_and_frames_keep_wall_cuts_clear(self):
        b=sample();s=b['storeys'][0];base=deepcopy(b);base['storeys'][0]['rooms'][0]['style_id']=None
        volume=lambda v:sum((p[4]-p[3])*(p[6]-p[5])*(p[8]-p[7]) for p in buildings.boxes(v) if p[1]=='wall')
        self.assertAlmostEqual(volume(b),volume(base))
        self.assertEqual(sum(p[1]=='corner-trim' for p in buildings.boxes(b)),8)
        self.assertEqual(s['openings'],base['storeys'][0]['openings'])

    def test_material_references_and_style_survive_roundtrip(self):
        b=sample();b['storeys'][0]['walls'][0]['materials']['left']='paint-sage'
        result=check(json.loads(json.dumps(b)));self.assertEqual(result,b)
        parts=buildings.parts(result)
        self.assertTrue(any(p.get('material_id')=='paint-sage' for p in parts))
        self.assertTrue(any(p.get('style_slot')=='wall_long' for p in parts))
        self.assertTrue(all(p['uv'] is not None for p in parts if p['image'] is not None))

    def test_unavailable_references_are_preserved_with_fallback(self):
        b=sample();s=b['storeys'][0];s['rooms'][0]['style_id']='future-style';s['walls'][0]['materials']['left']='future-finish'
        self.assertEqual(check(b),b)
        faces=[f for p in pieces(b) for f in surface_faces(p,s)]
        missing=[f for f in faces if f['material_id']=='future-finish'];self.assertTrue(missing);self.assertTrue(all(f['image'] is None for f in missing))
        self.assertTrue(buildings.parts(b))

    def test_javascript_python_surfaces_geometry_uv_and_catalog_parity(self):
        cases=[]
        for style in get_catalog()['styles']:
            b=sample();s=b['storeys'][0];s['rooms'][0]['style_id']=style['id'];s['rooms'][0]['materials']['floor']=style['materials']['floor']
            for w in s['walls']:w['materials']={'left':style['materials']['interior'],'right':style['materials']['exterior']}
            s['walls'][1]['materials']['left']='paint-sage';cases.append(b)
        source="import fs from 'node:fs';import {configureCatalog,surfaceFaces} from './road_texture/ui/style-model.js';import {buildingBoxes} from './road_texture/ui/room-geometry.js';configureCatalog(JSON.parse(fs.readFileSync('road_texture/ui/building-catalog.json','utf8')));let input='';for await(const c of process.stdin)input+=c;console.log(JSON.stringify(JSON.parse(input).map(b=>buildingBoxes(b).flatMap(p=>surfaceFaces(p,b.storeys[0],0)))));"
        js=json.loads(subprocess.check_output(['node','--input-type=module','-e',source],input=json.dumps(cases).encode(),cwd=ROOT))
        for b,actual in zip(cases,js):
            expected=[f for p in pieces(b) for f in surface_faces(p,b['storeys'][0])]
            self.assertEqual(len(actual),len(expected))
            for a,e in zip(actual,expected):
                for key in ('id','surface_id','slot','material_id','image'):self.assertEqual(a[key],e[key])
                for key in ('points','normal','uv','colour','roughness'):np.testing.assert_allclose(a[key],e[key],atol=1e-8,rtol=0)


if __name__=='__main__':unittest.main(verbosity=2)
