"""Unit persistence, imported floor slicing and portable image references in isolated workspaces."""
import io,json,struct
from pathlib import Path
from PIL import Image
from phase0_smoke import RestoredBaseline

class UnitExplorationAPI(RestoredBaseline):
    def apartment(self):
        raw=json.loads((Path(__file__).parent/'fixtures/apartment-building-v2.json').read_text())
        raw['id']=__import__('uuid').uuid4().hex[:12]
        r=self.client.post('/api/buildings',json=raw);self.assertEqual(r.status_code,200,r.text);return r.json()

    def test_apartments_preserve_rooms_availability_and_galleries_through_publication(self):
        b=self.apartment();self.assertEqual(len(b['properties']['units']),6)
        self.assertEqual(sum(u['status']=='available' for u in b['properties']['units']),5)
        picture=io.BytesIO();Image.new('RGB',(30,20),'navy').save(picture,format='PNG')
        r=self.client.post('/api/property-images',files={'file':('shot.png',picture.getvalue(),'image/png')});self.assertEqual(r.status_code,200,r.text);image=r.json()['id']
        b['properties']['units'][0]['gallery']=[image];b['properties']['units'][0]['plan_image']=image
        r=self.client.post('/api/buildings',json=b);self.assertEqual(r.status_code,200,r.text)
        r=self.client.post('/api/buildings/'+b['id']+'/object');self.assertEqual(r.status_code,200,r.text);obj=r.json()
        context=self.client.get('/api/objects/'+obj['id']+'/unit-context');self.assertEqual(context.status_code,200,context.text);self.assertEqual(len(context.json()['storeys']),3);self.assertEqual(len(context.json()['storeys'][0]['rooms']),4)
        self.assertEqual(obj['properties']['units'][0]['gallery'],[image]);self.assertEqual(len(obj['properties']['units'][0]['room_ids']),2)
        floors=self.client.get('/api/objects/'+obj['id']+'/floors').json()['floors'];self.assertEqual(len(floors),3)
        self.assertEqual(len(floors[0]['plan']['rooms']),4);self.assertTrue(floors[0]['plan']['rooms'][0]['wall_ids'])
        self.assertEqual(self.client.get('/api/property-images/'+image).status_code,200)
        # Shared unit metadata changes must invalidate model versions, including dynamic sources.
        props=obj['properties'];props['units'][0]['status']='unavailable'
        r=self.client.post('/api/objects/'+obj['id'],json={'properties':props});self.assertNotEqual(r.json()['content_revision'],obj['content_revision'])

    def test_imported_units_slice_actual_meshes_and_reject_stale_floor_leases(self):
        b=self.apartment();original=self.client.post('/api/buildings/'+b['id']+'/object').json()
        # Import a genuine exported building model as an unstructured GLB.
        preview=self.client.post('/api/buildings/'+b['id']+'/road-preview',json={'count':1,'gap_m':6}).json()
        # The reusable source parts are a real import fixture without road geometry.
        from app import objects as OB,model3d as M3
        from types import SimpleNamespace
        from shapely.geometry import box
        parts=OB.load_saved(self.server.OBJECTS/original['id']);images=[];materials=[];meshes=[]
        M3._object_meshes(SimpleNamespace(kerb_surface=box(0,0,1,1)),{'objects':{'test':{'meta':original,'parts':parts}},'placements':[{'auto':{},'items':[{'id':'test','object':'test','x':0,'y':0,'a':0}]}]},1,1,1,0,0,0,images,materials,meshes)
        path=Path(self.temporary.name)/'import.glb';M3.write_glb_scene(path,meshes,materials,images)
        r=self.client.post('/api/objects/import',files={'file':('apartments.glb',path.read_bytes(),'model/gltf-binary')});self.assertEqual(r.status_code,200,r.text);obj=r.json()
        units=[{'id':'u'+str(i),'number':str(i)+'01','floor':i,'elevation_m':(i-1)*3,'height_m':3,'bounds':[-5,-5,5,5],'room_count':2,'status':'available'} for i in (1,2)]
        r=self.client.post('/api/objects/'+obj['id'],json={'properties':{'units':units}});self.assertEqual(r.status_code,200,r.text);obj=r.json()
        r=self.client.get('/api/objects/'+obj['id']+'/floors');self.assertEqual(r.status_code,200,r.text);doc=r.json();self.assertTrue(doc['available']);self.assertEqual(len(doc['floors']),2)
        for floor in doc['floors']:
            r=self.client.get(floor['url']);self.assertEqual(r.status_code,200,r.text);blob=r.content;self.assertEqual(blob[:4],b'glTF')
            g=json.loads(blob[20:20+struct.unpack_from('<I',blob,12)[0]])
            positions=[g['accessors'][p['attributes']['POSITION']] for m in g['meshes'] for p in m['primitives']]
            self.assertTrue(positions);self.assertGreaterEqual(min(p['min'][1] for p in positions),floor['elevation_m']-.031)
            self.assertLessEqual(max(p['max'][1] for p in positions),floor['elevation_m']+floor['height_m']-.059)
        old=doc['revision'];self.client.post('/api/objects/'+obj['id'],json={'properties':{'units':units}})
        self.assertEqual(self.client.get('/api/objects/'+obj['id']+'/floors',params={'revision':old}).status_code,409)

    def test_unit_cleaner_rejects_nonfinite_positions_private_urls_and_malformed_lists(self):
        from app.property_info import clean
        image='a'*64
        data=clean({'units':[{'id':'safe','floor':1,'room_ids':42,'gallery':42,'bounds':[0,0,float('nan'),2]},{'id':'valid','floor':2,'gallery':[image,'https://private.invalid'],'plan_image':'file:///secret'},{'id':'bad','floor':3,'elevation_m':float('inf')}]})['units']
        self.assertEqual(len(data),2);self.assertNotIn('bounds',data[0]);self.assertEqual(data[0]['room_ids'],[]);self.assertEqual(data[1]['gallery'],[image]);self.assertEqual(data[1]['plan_image'],'')

if __name__=='__main__':
    import unittest
    unittest.main()
