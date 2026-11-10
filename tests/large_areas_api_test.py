"""API wiring, source isolation and selected model downloads in a disposable workspace."""
import json
from pathlib import Path
import threading
from PIL import Image
from phase0_smoke import RestoredBaseline

class LargeAreaAPI(RestoredBaseline):
    def test_plan_routes_precede_static_catchall(self):
        r=self.client.post('/api/large-areas/plan',json={'kind':'coords','bounds':[31,31.2,30.1,30],'zoom':18})
        self.assertEqual(r.status_code,200,r.text);d=r.json();self.assertGreater(len(d['patches']),1);self.assertTrue(d['forced'])
        self.assertEqual(self.client.get('/api/large-areas/'+d['id']).json()['patches'],d['patches'])
        self.assertEqual(self.client.get('/large-areas.js').status_code,200)
        r=self.client.post('/api/large-areas/'+d['id']+'/settings',json={'active_enabled':False})
        self.assertTrue(r.json()['active_enabled'])
        self.assertEqual(self.client.post('/api/large-areas/'+d['id']+'/start',json={'patches':['missing']}).status_code,400)
        self.assertEqual(self.client.get('/api/large-areas/'+d['id']+'/model/P001-001/project.json').status_code,404)

    def test_alpha_context_pipeline_and_selected_export(self):
        path=Path(self.temporary.name)/'mask.png';Image.new('L',(80,80),0).save(path)
        mask=self.server._large_mask_record(path,1,'fixture','fixture')
        r=self.client.post('/api/large-areas/plan',json={'kind':'alpha','mask':mask['id'],'mpp':1,'active_enabled':True})
        self.assertEqual(r.status_code,200,r.text);d=r.json();pid=d['id'];ids=[p['id'] for p in d['patches']]
        r=self.client.post('/api/large-areas/'+pid+'/start',json={'patches':ids,'action':'model'})
        self.assertEqual(r.status_code,200,r.text)
        import time
        deadline=time.monotonic()+6
        while time.monotonic()<deadline:
            d=self.client.get('/api/large-areas/'+pid).json()
            if not d['running']:break
            threading.Event().wait(.02)
        self.assertEqual(d['stage'],'Finished',d);model=d['patches'][0]['model']
        self.assertEqual(self.client.get(model).content[:4],b'glTF')
        export=self.client.post('/api/large-areas/'+pid+'/export',json={'patches':ids})
        self.assertEqual(export.status_code,200,export.text)
        self.assertEqual(self.client.get(export.json()['url']).content[:2],b'PK')
        self.assertEqual(self.client.post('/api/large-areas/'+pid+'/export',json={'patches':[]}).status_code,400)

if __name__=='__main__':
    import unittest
    unittest.main()
