"""Geometry invariants for the first hollow room and browser/export parity."""
from copy import deepcopy
import json
from pathlib import Path
import subprocess
import sys
import unittest
import numpy as np

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'road_texture'))
from app import buildings
from app.building_model import check


def sample():
    return json.loads((ROOT/'tests/fixtures/room-v2.json').read_text())


class RoomGeometryTests(unittest.TestCase):
    def test_closed_nonoverlapping_wall_ring_and_floor_volume(self):
        b=sample(); boxes=buildings.boxes(b)
        self.assertEqual(len(boxes),5)
        wall_volume=sum((v[4]-v[3])*(v[6]-v[5])*(v[8]-v[7]) for v in boxes[:4])
        self.assertAlmostEqual(wall_volume,(8*6-7.6*5.6)*3)
        for i,a in enumerate(boxes[:4]):
            for v in boxes[i+1:4]:
                overlap=np.maximum(0,np.minimum([a[4],a[6],a[8]],[v[4],v[6],v[8]])-np.maximum([a[3],a[5],a[7]],[v[3],v[5],v[7]]))
                self.assertAlmostEqual(float(np.prod(overlap)),0)
        floor=boxes[4]
        self.assertEqual(floor[3:],(-2,6,-.2,0,-4,2))
        self.assertEqual({v[0] for v in boxes[:4]},{w['id'] for w in b['storeys'][0]['walls']})

    def test_interior_is_empty_and_corners_have_no_gaps(self):
        boxes=buildings.boxes(sample())[:4]
        def count(x,y,z):
            return sum(v[3]-1e-8<=x<=v[4]+1e-8 and v[5]<=y<=v[6] and v[7]-1e-8<=z<=v[8]+1e-8 for v in boxes)
        self.assertEqual(count(2,1.5,-1),0)
        for x,z in [(-1.9,-3.9),(5.9,-3.9),(5.9,1.9),(-1.9,1.9),(-1.9,-1),(5.9,-1)]:
            self.assertGreaterEqual(count(x,1.5,z),1)

    def test_mesh_faces_point_outwards_and_have_positive_volume(self):
        for part in buildings.parts(sample()):
            pos=part['pos']; center=(pos.min(axis=0)+pos.max(axis=0))/2
            triangles=pos[part['faces']]
            normals=np.cross(triangles[:,1]-triangles[:,0],triangles[:,2]-triangles[:,0])
            self.assertTrue(np.all(np.sum(normals*(triangles.mean(axis=1)-center),axis=1)>0))
            volume=np.sum(np.einsum('ij,ij->i',triangles[:,0],np.cross(triangles[:,1],triangles[:,2])))/6
            self.assertGreater(volume,0)
        self.assertEqual(len(buildings.parts(sample())),5)

    def test_finished_floor_elevations_and_mixed_legacy_levels(self):
        b=sample(); upper=deepcopy(b['storeys'][0]);upper['id']='storey_upper';upper['footprint']['id']='fp_upper'
        for wall in upper['walls']: wall['id']+='upper'
        upper['rooms'][0]['id']='room_upper'
        for edge in upper['rooms'][0]['boundary']: edge['wall_id']+='upper'
        b['storeys'].append(upper)
        boxes=buildings.boxes(b)
        self.assertEqual(boxes[5][5:7],(3,6))
        self.assertEqual(boxes[-1][5:7],(2.8,3))
        legacy=check({'levels':[{'h':2,'rect':{'x':0,'z':0,'w':4,'l':4}}]},'cc0000000002')
        b['storeys'].insert(0,legacy['storeys'][0])
        self.assertEqual(len(buildings.boxes(b)),11)
        self.assertEqual(buildings.boxes(b)[1][5:7],(2,4.8))

    def test_unsupported_topology_does_not_publish_incorrect_geometry(self):
        for change in ('opening','endpoint','thickness','room','interior'):
            b=sample();s=b['storeys'][0]
            if change=='opening':s['openings']=[{'id':'door_test','wall_id':s['walls'][0]['id'],'width_m':1,'height_m':2}]
            if change=='endpoint':s['walls'][0]['end']['x']-=1
            if change=='thickness':s['walls'][0]['thickness_m']=.4
            if change=='room':s['rooms'][0]['boundary'][0]['reversed']=True
            if change=='interior':
                for wall in s['walls']:wall['thickness_m']=4
            with self.subTest(change=change),self.assertRaises(ValueError):buildings.parts(b)

    def test_javascript_python_geometry_parity(self):
        cases=[sample()]
        for thickness in (.02,.45,1):
            b=sample();s=b['storeys'][0];r=s['footprint']['rect'];r.update(x=-10,z=13,w=12,l=7)
            p=[(-16+thickness/2,9.5+thickness/2),(-4-thickness/2,9.5+thickness/2),(-4-thickness/2,16.5-thickness/2),(-16+thickness/2,16.5-thickness/2)]
            for i,w in enumerate(s['walls']):w.update(start=dict(zip(('x','z'),p[i])),end=dict(zip(('x','z'),p[(i+1)%4])),thickness_m=thickness)
            b['defaults']['slab_thickness_m']=.35;s['height_m']=4.5;cases.append(check(b))
        source="import {buildingBoxes} from './road_texture/ui/room-geometry.js';let input='';for await(const c of process.stdin)input+=c;console.log(JSON.stringify(JSON.parse(input).map(buildingBoxes)));"
        js=json.loads(subprocess.check_output(['node','--input-type=module','-e',source],input=json.dumps(cases).encode(),cwd=ROOT))
        for b,preview in zip(cases,js):
            output=buildings.boxes(b)
            self.assertEqual([p['id'] for p in preview],[p[0] for p in output])
            np.testing.assert_allclose([p['bounds'] for p in preview],[p[3:] for p in output],atol=1e-9,rtol=0)


if __name__=='__main__':unittest.main(verbosity=2)
