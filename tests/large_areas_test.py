"""Bounded area planning and serial progressive generation; no network or real workspace."""
import json
import sys
import tempfile
import threading
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'road_texture'))
import numpy as np
from PIL import Image
from app import large_areas as LA, coords as CO, formats as FM


class Planning(unittest.TestCase):
    def test_city_exceeds_limit_but_every_patch_is_safe_and_ordered(self):
        d=LA.plan_coords([31.0,31.6,30.3,29.8],18)
        self.assertTrue(d['forced']);self.assertTrue(d['active_enabled'])
        ps=d['patches'];self.assertGreater(len(ps),1)
        self.assertEqual([(p['row'],p['col']) for p in ps],sorted((p['row'],p['col']) for p in ps))
        self.assertEqual(sum((p['rect'][2]-p['rect'][0])*(p['rect'][3]-p['rect'][1]) for p in ps),d['width_px']*d['height_px'])
        for p in ps:self.assertTrue(CO.estimate(p['bounds'],18)['ok'])
        for a,b in zip(ps,ps[1:]):
            if a['row']==b['row']:self.assertEqual(a['m'][2],b['m'][0])
        self.assertEqual(LA.selected(d,[ps[-1]['id'],ps[0]['id']]),[ps[0],ps[-1]])

    def test_balanced_grid_limits_and_rejection(self):
        ps=LA.pixel_grid(8943,100)
        self.assertEqual(len(ps),2);self.assertGreater(ps[-1]['rect'][2]-ps[-1]['rect'][0],4000)
        with self.assertRaises(ValueError):LA.pixel_grid(10**9,10**9)
        with self.assertRaises(ValueError):LA.plan_alpha({'id':'a','width':100,'height':100},float('nan'))

    def test_active_union_is_disjoint_and_exact(self):
        areas=LA.clean_active([{'x':4,'y':5,'width':6,'height':6},{'x':6,'y':5,'width':6,'height':6}],10,10)
        cells=LA.sections([0,0,10,10],areas,True)
        area=lambda r:(r[2]-r[0])*(r[3]-r[1])
        self.assertEqual(sum(area(c['rect']) for c in cells),100)
        self.assertEqual(sum(area(c['rect']) for c in cells if c['detail']=='full'),48)
        self.assertEqual(LA.sections([0,0,10,10],[],True)[0]['detail'],'context')
        self.assertEqual(LA.sections([0,0,10,10],[],False)[0]['detail'],'full')
        with self.assertRaises(ValueError):LA.clean_active([{'x':float('inf'),'y':0,'width':2,'height':2}],10,10)
        with self.assertRaises(ValueError):LA.selected({'patches':[{'id':'a'}]},['a','a'])

    def test_spatial_edits_are_local_and_unrelated_patch_edits_are_ignored(self):
        payload={'scope':{'patch':'P001-002','origin_m':[100,0],'mpp':2},'texture':{'lane_picks':[{'pt':[10,20],'sides':[1,1]}],'mark_area':{'cx':10,'cy':20,'w':30,'h':40}},'model':{'scatter':[{'object':'o','cx':10,'cy':20,'gap_x':4,'items':[{'x':20,'y':30}]}],'bridges':[{'cx':10,'cy':20,'w':30,'h':40}]}}
        t,m=LA.chunk_settings(payload,{'id':'P001-002'},[110,20],1)
        self.assertEqual(t['lane_picks'][0]['pt'],[10,20]);self.assertEqual(t['mark_area']['w'],60)
        self.assertEqual(m['scatter'][0]['items'][0]['x'],30);self.assertEqual(m['scatter'][0]['gap_x'],4)
        self.assertEqual(m['bridges'][0]['cx'],10)
        t,m=LA.chunk_settings(payload,{'id':'P001-001'},[0,0],1)
        self.assertEqual(t['lane_picks'],[]);self.assertEqual(m['scatter'],[])
        self.assertEqual(payload['model']['scatter'][0]['cx'],10)


    def test_glb_context_and_merged_world_positions(self):
        with tempfile.TemporaryDirectory() as td:
            a=Path(td)/'a.glb';b=Path(td)/'b.glb';out=Path(td)/'merged.glb'
            LA.write_context(a,Image.new('RGB',(2000,1000),'red'),[0,0,10,10],(10,10))
            model=FM.read_glb(a)
            self.assertEqual(sum(len(p['indices']) for o in model['objects'] for p in o['prims']),2)
            self.assertLessEqual(Image.open(__import__('io').BytesIO(model['images'][0][0])).width,512)
            LA.place_glb(a,b,[100,0,200]);FM.merge_glbs([a,b],out)
            import struct
            blob=out.read_bytes();g=json.loads(blob[20:20+struct.unpack_from('<I',blob,12)[0]])
            # The streaming merger must retain the moved tile, not stack it at origin.
            positions=[n.get('translation',[0,0,0]) for n in g['nodes']]
            merged=FM.read_glb(out)
            points=[]
            for o in merged['objects']:
                for p in o['prims']:
                    if o['places']:
                        for tr,_,sc in o['places']:points.extend((p['positions']*sc+tr).tolist())
                    else:points.extend(p['positions'].tolist())
            self.assertAlmostEqual(max(p[0] for p in points),105)
            self.assertAlmostEqual(max(p[2] for p in points),205)


class SerialWorker(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.root=Path(self.tmp.name);self.records={};self.events=[]
        self.enter=threading.Event();self.release=threading.Event();self.finished=threading.Event();self.block=False
        src=self.root/'source.png';Image.new('L',(120,80),0).save(src)
        self.records['source']={'id':'source','width':120,'height':80,'path':str(src)}
        def register(path,mpp,pid,identity):
            key=Path(path).stem
            with Image.open(path) as im:w,h=im.size
            rec={'id':key,'width':w,'height':h,'path':str(path),'url':'/fake/'+key};self.records[key]=rec;return rec
        def forbidden(*args):raise AssertionError('Empty/context tiles must not call expensive generation')
        self.service=LA.Service(self.root/'projects',self.records.get,register,self.root/'coords',None,forbidden,forbidden,None)
        self.doc=self.service.create({'mask':'source','mpp':1,'active_enabled':True})
        # Small fixture with four patch rectangles; production limits remain unchanged.
        d=self.doc;d['patches']=LA.pixel_grid(120,80,60)
        for p in d['patches']:
            x,y,r,b=p['rect'];p.update(m=[x,y,r,b],size_m=[r-x,b-y],width_px=r-x,height_px=b-y,tiles=0)
        self.service.save(d)
        original=self.service.download
        def download(pid,p,d,stop):
            self.events.append(('download',p['id']))
            if self.block and not self.enter.is_set():
                self.enter.set();self.release.wait(5)
            return original(pid,p,d,stop)
        self.service.download=download
        original_build=self.service.build
        def build(pid,p,d,payload,stop):
            self.events.append(('model',p['id']));return original_build(pid,p,d,payload,stop)
        self.service.build=build

    def tearDown(self):
        self.release.set()
        for j in list(self.service.jobs.values()):j['stop'].set()
        self.wait_done();self.tmp.cleanup()

    def wait_done(self):
        import time
        deadline=time.monotonic()+8
        while self.service.jobs and time.monotonic()<deadline:threading.Event().wait(.01)
        self.assertFalse(self.service.jobs)
        return self.service.get(self.doc['id'])

    def test_row_major_models_progress_and_selected_zip(self):
        ids=[p['id'] for p in self.doc['patches']]
        self.service.start(self.doc['id'],{'action':'model','patches':list(reversed(ids))})
        d=self.wait_done();self.assertEqual(d['stage'],'Finished',d)
        self.assertEqual(self.events,[(kind,identity) for identity in ids for kind in ('download','model')])
        self.assertTrue(all(p['model_state']=='ready' for p in d['patches']))
        out=self.service.export(d['id'],[ids[2],ids[0]])
        with zipfile.ZipFile(out) as z:
            self.assertEqual(set(z.namelist()),{ids[0]+'.glb',ids[2]+'.glb','patches.json'})
            self.assertEqual([p['id'] for p in json.loads(z.read('patches.json'))['patches']],[ids[0],ids[2]])
        self.service.update(d['id'],{'active_enabled':False})
        with self.assertRaises(ValueError):self.service.export(d['id'],[ids[0]])

    def test_model_request_is_serial_and_preempts_between_downloads(self):
        ids=[p['id'] for p in self.doc['patches']];self.block=True
        self.service.start(self.doc['id'],{'action':'download','patches':ids})
        self.assertTrue(self.enter.wait(3))
        self.service.start(self.doc['id'],{'action':'model','patches':[ids[0]]})
        self.assertEqual(self.events,[('download',ids[0])])
        self.release.set();d=self.wait_done();self.assertEqual(d['stage'],'Finished',d)
        self.assertEqual(self.events[:3],[('download',ids[0]),('download',ids[0]),('model',ids[0])])
        self.assertTrue(d['patches'][0]['model_state']=='ready')
        self.assertFalse(d['patches'][1].get('model'))

    def test_first_completed_patch_is_available_before_second_finishes(self):
        ids=[p['id'] for p in self.doc['patches']];waiting=threading.Event();proceed=threading.Event();original=self.service.build
        def build(pid,p,d,payload,stop):
            if p['id']==ids[1]:waiting.set();proceed.wait(4)
            return original(pid,p,d,payload,stop)
        self.service.build=build
        self.service.start(self.doc['id'],{'action':'model','patches':ids})
        try:
            self.assertTrue(waiting.wait(3));d=self.service.get(self.doc['id'])
            self.assertTrue(d['running']);self.assertEqual(d['patches'][0]['model_state'],'ready');self.assertFalse(d['patches'][1].get('model'))
            self.assertTrue(self.service.export(d['id'],[ids[0]]).is_file())
        finally:proceed.set()
        self.assertEqual(self.wait_done()['stage'],'Finished')


    def test_detailed_chunk_calls_pipeline_and_preserves_world_lamps(self):
        source=self.records['source'];im=Image.new('L',(120,80),0)
        from PIL import ImageDraw
        ImageDraw.Draw(im).rectangle([0,15,119,25],fill=255);im.save(source['path'])
        seen=[]
        def generate(payload):seen.append(payload);return {'id':'testgen'}
        def model(payload):
            out=self.root/'generated.glb'
            LA.write_context(out,Image.new('RGB',(10,10),'gray'),[-30,-20,30,20],(0,0))
            return {'url':str(out),'lamps':[[1,2,3,0.5]]}
        self.service.generate=generate;self.service.model=model;self.service.artifact=lambda url:url
        self.service.update(self.doc['id'],{'active_enabled':False})
        self.service.start(self.doc['id'],{'action':'model','patches':['P001-001'],'scope':{'origin_m':[0,0],'mpp':1},'texture':{'lane_picks':[{'pt':[10,20],'sides':[1,2]}]}})
        d=self.wait_done();self.assertEqual(d['stage'],'Finished',d)
        self.assertEqual(len(seen),1);self.assertEqual(seen[0]['lane_picks'][0]['pt'],[10,20])
        p=d['patches'][0];report=json.loads((self.service.path(d['id'])/p['id']/Path(p['model']).name).with_suffix('.json').read_text())
        self.assertEqual(report['lamps'],[[-29,2,-17,0.5]])


    def test_stop_and_restart_recovery(self):
        self.block=True;ids=[p['id'] for p in self.doc['patches']]
        self.service.start(self.doc['id'],{'patches':ids});self.assertTrue(self.enter.wait(3));self.service.stop(self.doc['id']);self.release.set()
        d=self.wait_done();self.assertEqual(d['stage'],'Stopped');self.assertEqual(len(self.events),1)
        d.update(running=True,download_running=True,model_running=True);self.service.save(d)
        recovered=self.service.get(d['id']);self.assertFalse(recovered['running']);self.assertFalse(recovered['download_running']);self.assertFalse(recovered['model_running'])

if __name__=='__main__':unittest.main()
