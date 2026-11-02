"""Building persistence contracts, isolated from the user's workspace."""
from copy import deepcopy
import json
from pathlib import Path
import unittest
from phase0_smoke import RestoredBaseline


class BuildingApiTests(RestoredBaseline):
    def test_spiral_stairs_save_export_resize_refresh_and_delete(self):
        from app import objects as OB
        import numpy as np
        raw=json.loads((Path(__file__).parent/'fixtures/stairs-v2.json').read_text(encoding='utf-8'));raw['id']='cc9900000016';bid=raw['id'];stair=raw['storeys'][0]['stairs'][0];stair.update(type='spiral',spiral_radius_m=1.5,x=2,z=-1,rotation_deg=0)
        response=self.client.post('/api/buildings',json=raw);self.assertEqual(response.status_code,200,response.text);self.assertEqual(self.client.get('/api/buildings/'+bid).json()['storeys'][0]['stairs'][0]['type'],'spiral')
        response=self.client.post('/api/buildings/'+bid+'/road-preview',json={'count':2,'gap_m':5});self.assertEqual(response.status_code,200,response.text);scene=response.json();glb=self.glb_document(self.client.get(scene['url']).content);self.assertTrue({'sandstone','oak','slate'}<={m.get('extras',{}).get('building_material') for m in glb['materials']});self.assertTrue(any('_sector_' in p['name'] for p in OB.load_saved(self.server.OBJECTS/scene['object'])))
        wall=raw['storeys'][0]['walls'][0]['id']
        def wall_points():return np.vstack([p['pos'] for p in OB.load_saved(self.server.OBJECTS/scene['object']) if p['name'].startswith(wall)])
        before=wall_points().copy();loaded=self.client.get('/api/buildings/'+bid).json();loaded['storeys'][0]['stairs'][0].update(spiral_radius_m=1.7,steps=20)
        response=self.client.post('/api/buildings',json=loaded);self.assertEqual(response.status_code,200,response.text);response=self.client.post('/api/building-scenes/'+scene['scene_id']+'/refresh');self.assertEqual(response.status_code,200,response.text);self.assertEqual(response.json()['placements'],scene['placements']);np.testing.assert_allclose(wall_points(),before,atol=1e-6)
        loaded=self.client.get('/api/buildings/'+bid).json();bad=deepcopy(loaded);bad['storeys'][0]['stairs'][0]['spiral_radius_m']=.5;self.assertEqual(self.client.post('/api/buildings',json=bad).status_code,400);self.assertEqual(self.client.get('/api/buildings/'+bid).json(),loaded)
        loaded['storeys'][0]['stairs']=[];self.assertEqual(self.client.post('/api/buildings',json=loaded).status_code,200);self.assertEqual(self.client.post('/api/building-scenes/'+scene['scene_id']+'/refresh').status_code,200);self.assertFalse(any(p['name'].startswith(stair['id']+'_') for p in OB.load_saved(self.server.OBJECTS/scene['object'])))

    def test_stairs_save_cut_upper_floor_export_move_delete_and_refresh(self):
        from app import objects as OB
        import numpy as np
        raw=json.loads((Path(__file__).parent/'fixtures/stairs-v2.json').read_text());bid=raw['id']
        raw['storeys'][0]['stairs'][0]['railing']={'style':'horizontal','sides':'both','height_m':1.1,'material_id':'charcoal','infill_material_id':'paint-sage'}
        raw['storeys'][0]['stairs'][0]['opening_railing']={'style':'pickets','sides':'both','height_m':1.1,'material_id':'charcoal','infill_material_id':'paint-sage'}
        saved=self.client.post('/api/buildings',json=raw);self.assertEqual(saved.status_code,200,saved.text)
        loaded=self.client.get('/api/buildings/'+bid).json();self.assertEqual(loaded['storeys'][0]['stairs'],raw['storeys'][0]['stairs'])
        result=self.client.post('/api/buildings/'+bid+'/road-preview',json={'count':2,'gap_m':5});self.assertEqual(result.status_code,200,result.text);scene=result.json()
        glb=self.glb_document(self.client.get(scene['url']).content);self.assertTrue({'sandstone','oak','slate','charcoal','paint-sage'}<={m.get('extras',{}).get('building_material') for m in glb['materials']})
        wall=raw['storeys'][0]['walls'][0]['id']
        def wall_points():return np.vstack([p['pos'] for p in OB.load_saved(self.server.OBJECTS/scene['object']) if p['name'].startswith(wall)])
        original=wall_points().copy();before=self.client.get('/api/buildings/'+bid).json();bad=deepcopy(before);bad['storeys'][0]['stairs'][0]['x']=999
        self.assertEqual(self.client.post('/api/buildings',json=bad).status_code,400);self.assertEqual(self.client.get('/api/buildings/'+bid).json(),before)
        bad_rail=deepcopy(before);bad_rail['storeys'][0]['stairs'][0]['railing']['height_m']=0;self.assertEqual(self.client.post('/api/buildings',json=bad_rail).status_code,400);self.assertEqual(self.client.get('/api/buildings/'+bid).json(),before)
        moved=deepcopy(before);moved['storeys'][0]['stairs'][0]['railing'].update(style='panel',height_m=1.4);moved['storeys'][0]['stairs'][0]['opening_railing'].update(style='panel',height_m=1.3);moved['storeys'][0]['stairs'][0]['z']+=.2;self.assertEqual(self.client.post('/api/buildings',json=moved).status_code,200)
        refreshed=self.client.post('/api/building-scenes/'+scene['scene_id']+'/refresh');self.assertEqual(refreshed.status_code,200,refreshed.text);self.assertEqual(refreshed.json()['placements'],scene['placements']);np.testing.assert_allclose(wall_points(),original,atol=1e-6)
        deleted=self.client.get('/api/buildings/'+bid).json();deleted['storeys'][0]['stairs']=[];self.assertEqual(self.client.post('/api/buildings',json=deleted).status_code,200)
        self.assertEqual(self.client.post('/api/building-scenes/'+scene['scene_id']+'/refresh').status_code,200)
        parts=OB.load_saved(self.server.OBJECTS/scene['object']);self.assertFalse(any(p['name'].startswith(raw['storeys'][0]['stairs'][0]['id']+'_') for p in parts))

    def test_real_roofs_save_export_and_refresh_without_moving_road_placements(self):
        from app.roof_geometry import roof_height
        from app import objects as OB
        import numpy as np
        raw=json.loads((Path(__file__).parent/'fixtures/roof-v2.json').read_text());bid=raw['id']
        saved=self.client.post('/api/buildings',json=raw);self.assertEqual(saved.status_code,200,saved.text)
        loaded=self.client.get('/api/buildings/'+bid).json();self.assertEqual(loaded['storeys'][1]['roof'],raw['storeys'][1]['roof'])
        response=self.client.post('/api/buildings/'+bid+'/road-preview',json={'count':2,'gap_m':5});self.assertEqual(response.status_code,200,response.text);scene=response.json()
        glb=self.glb_document(self.client.get(scene['url']).content);self.assertTrue(any(m.get('extras',{}).get('building_material')=='slate' for m in glb['materials']))
        wall=raw['storeys'][0]['walls'][0]['id']
        def wall_points():return np.vstack([p['pos'] for p in OB.load_saved(self.server.OBJECTS/scene['object']) if p['name'].startswith(wall)])
        original_wall=wall_points().copy()
        for kind in ('hip','shed','flat'):
            loaded=self.client.get('/api/buildings/'+bid).json();roof=loaded['storeys'][1];roof['roof'].update(type=kind,pitch_deg=0 if kind=='flat' else 35);roof['footprint']['rect']['x']+=.7;roof['height_m']=roof_height(roof['footprint']['rect'],roof['roof'])
            saved=self.client.post('/api/buildings',json=loaded);self.assertEqual(saved.status_code,200,saved.text)
            refreshed=self.client.post('/api/building-scenes/'+scene['scene_id']+'/refresh');self.assertEqual(refreshed.status_code,200,refreshed.text);self.assertEqual(refreshed.json()['placements'],scene['placements']);self.assertEqual(refreshed.json()['object'],scene['object']);np.testing.assert_allclose(wall_points(),original_wall,atol=1e-6)
        before=self.client.get('/api/buildings/'+bid).json();invalid=deepcopy(before);invalid['storeys'][1]['roof']['pitch_deg']=90
        self.assertEqual(self.client.post('/api/buildings',json=invalid).status_code,400);self.assertEqual(self.client.get('/api/buildings/'+bid).json(),before)

    def test_recessed_balcony_roundtrip_glb_and_geometry_update(self):
        import subprocess
        raw=json.loads((Path(__file__).parent/'fixtures/recessed-balcony-v2.json').read_text());response=self.client.post('/api/buildings',json=raw);self.assertEqual(response.status_code,200,response.text);loaded=self.client.get('/api/buildings/'+raw['id']).json();self.assertEqual(loaded['storeys'],raw['storeys'])
        scene=self.client.post('/api/buildings/'+raw['id']+'/road-preview',json={'count':2,'gap_m':5});self.assertEqual(scene.status_code,200,scene.text);scene=scene.json();glb=self.glb_document(self.client.get(scene['url']).content);self.assertTrue(any(m.get('extras',{}).get('building_material')=='slate' for m in glb['materials']))
        loaded=self.client.get('/api/buildings/'+raw['id']).json();bad=deepcopy(loaded);bad['storeys'][0]['features'][0]['depth_m']=3;self.assertEqual(self.client.post('/api/buildings',json=bad).status_code,400);self.assertEqual(self.client.get('/api/buildings/'+raw['id']).json()['storeys'],loaded['storeys'])
        script="import fs from 'node:fs';import {setBalcony} from './road_texture/ui/balcony-model.js';const b=JSON.parse(fs.readFileSync(0,'utf8'));const s=b.storeys[0];setBalcony(s,{...s.features[0],depth_m:2.5});console.log(JSON.stringify(b));"
        updated=json.loads(subprocess.check_output(['node','--input-type=module','-e',script],cwd=Path(__file__).parent.parent,input=json.dumps(loaded),text=True));saved=self.client.post('/api/buildings',json=updated);self.assertEqual(saved.status_code,200,saved.text);refresh=self.client.post('/api/building-scenes/'+scene['scene_id']+'/refresh');self.assertEqual(refresh.status_code,200,refresh.text);self.assertEqual(refresh.json()['placements'],scene['placements']);self.assertEqual(refresh.json()['object'],scene['object'])

    def test_drawn_architecture_partial_cladding_roundtrip_and_export(self):
        raw=json.loads((Path(__file__).parent/'fixtures/drawn-architecture-v2.json').read_text());response=self.client.post('/api/buildings',json=raw);self.assertEqual(response.status_code,200,response.text);saved=response.json()
        loaded=self.client.get('/api/buildings/'+saved['id']).json();self.assertEqual(loaded['storeys'],raw['storeys']);self.assertEqual(loaded['storeys'][0]['features'][-1]['base_m'],.5)
        obj=self.client.post('/api/buildings/'+saved['id']+'/object');self.assertEqual(obj.status_code,200,obj.text)

    def test_architecture_additions_save_publish_glb_refresh_and_stable_pivot(self):
        import numpy as np
        from app import objects as OB
        raw=json.loads((Path(__file__).parent/'fixtures/architecture-v2.json').read_text());plain=deepcopy(raw)
        for s in plain['storeys']:s.pop('features',None)
        self.assertEqual(self.client.post('/api/buildings',json=plain).status_code,200);first=self.client.post('/api/buildings/'+raw['id']+'/object').json();oid=first['id'];wall=raw['storeys'][0]['walls'][1]['id']
        def positions():return np.vstack([p['pos'] for p in OB.load_saved(self.server.OBJECTS/oid) if p['name'].startswith(wall)])
        before=positions();loaded=self.client.get('/api/buildings/'+raw['id']).json()
        for a,b in zip(loaded['storeys'],raw['storeys']):a['features']=b['features']
        saved=self.client.post('/api/buildings',json=loaded);self.assertEqual(saved.status_code,200,saved.text)
        scene=self.client.post('/api/buildings/'+raw['id']+'/road-preview',json={'count':2,'gap_m':5});self.assertEqual(scene.status_code,200,scene.text);scene=scene.json();np.testing.assert_allclose(positions(),before,atol=1e-6)
        glb=self.glb_document(self.client.get(scene['url']).content);materials={m.get('extras',{}).get('building_material') for m in glb['materials']};self.assertTrue({'brick-warm','sandstone','slate','charcoal'}<=materials)
        loaded=self.client.get('/api/buildings/'+raw['id']).json();self.assertEqual(loaded['storeys'][1]['features'],raw['storeys'][1]['features']);loaded['storeys'][1]['features'][-1]['depth_m']=2.5
        self.assertEqual(self.client.post('/api/buildings',json=loaded).status_code,200);refreshed=self.client.post('/api/building-scenes/'+scene['scene_id']+'/refresh');self.assertEqual(refreshed.status_code,200,refreshed.text);self.assertEqual(refreshed.json()['placements'],scene['placements']);self.assertEqual(refreshed.json()['object'],oid)

    def test_corner_wall_drag_floors_roundtrip_glb_and_road_refresh(self):
        raw=json.loads((Path(__file__).parent/'fixtures/room-drag-v2.json').read_text());saved=self.client.post('/api/buildings',json=raw)
        self.assertEqual(saved.status_code,200,saved.text);bid=saved.json()['id'];loaded=self.client.get('/api/buildings/'+bid).json();self.assertEqual(loaded['storeys'],raw['storeys'])
        response=self.client.post('/api/buildings/'+bid+'/road-preview',json={'count':2,'gap_m':5});self.assertEqual(response.status_code,200,response.text);scene=response.json()
        glb=self.glb_document(self.client.get(scene['url']).content);materials={m.get('extras',{}).get('building_material') for m in glb['materials']};self.assertTrue({'oak','slate','sandstone'}<=materials)
        loaded=self.client.get('/api/buildings/'+bid).json();old=deepcopy(loaded);loaded['storeys'][0]['rooms'][1]['materials']['floor']='paint-sage';self.assertEqual(self.client.post('/api/buildings',json=loaded).status_code,200)
        refreshed=self.client.post('/api/building-scenes/'+scene['scene_id']+'/refresh');self.assertEqual(refreshed.status_code,200,refreshed.text);self.assertEqual(refreshed.json()['placements'],scene['placements']);self.assertEqual(refreshed.json()['object'],scene['object'])
        after=self.client.get('/api/buildings/'+bid).json();self.assertEqual(after['storeys'][0]['rooms'][0]['materials'],old['storeys'][0]['rooms'][0]['materials']);self.assertEqual(after['storeys'][1],old['storeys'][1])

    def test_partitioned_room_floors_roundtrip_export_and_update(self):
        raw=json.loads((Path(__file__).parent/'fixtures/partitioned-rooms-v2.json').read_text());saved=self.client.post('/api/buildings',json=raw)
        self.assertEqual(saved.status_code,200,saved.text);bid=saved.json()['id'];scene=self.client.post('/api/buildings/'+bid+'/road-preview',json={'count':2,'gap_m':5})
        self.assertEqual(scene.status_code,200,scene.text);scene=scene.json();self.assertEqual(scene['scatter']['copies'],4)
        glb=self.glb_document(self.client.get(scene['url']).content);materials={m.get('extras',{}).get('building_material') for m in glb['materials']};self.assertTrue({'oak','slate','sandstone'}<=materials)
        loaded=self.client.get('/api/buildings/'+bid).json();self.assertEqual(loaded['storeys'],raw['storeys']);room=loaded['storeys'][0]['rooms'][1];old_floor=loaded['storeys'][0]['rooms'][0]['materials']['floor'];room['materials']['floor']='paint-sage'
        self.assertEqual(self.client.post('/api/buildings',json=loaded).status_code,200)
        refreshed=self.client.post('/api/building-scenes/'+scene['scene_id']+'/refresh');self.assertEqual(refreshed.status_code,200,refreshed.text);self.assertEqual(refreshed.json()['placements'],scene['placements']);self.assertEqual(refreshed.json()['object'],scene['object'])
        after=self.client.get('/api/buildings/'+bid).json();self.assertEqual(after['storeys'][0]['rooms'][0]['materials']['floor'],old_floor);self.assertEqual(after['storeys'][1]['rooms'][1]['materials']['floor'],raw['storeys'][1]['rooms'][1]['materials']['floor'])

    def test_invalid_partition_boundary_does_not_replace_saved_room_floors(self):
        raw=json.loads((Path(__file__).parent/'fixtures/partitioned-rooms-v2.json').read_text());raw['id']='aa9900000002';saved=self.client.post('/api/buildings',json=raw).json();bad=deepcopy(saved);bad['storeys'][0]['rooms'][1]['boundary'][0]['reversed']=not bad['storeys'][0]['rooms'][1]['boundary'][0]['reversed']
        response=self.client.post('/api/buildings',json=bad);self.assertEqual(response.status_code,400,response.text);self.assertEqual(self.client.get('/api/buildings/'+saved['id']).json()['storeys'],saved['storeys'])

    def test_site_roundtrip_publish_and_road_refresh_preserve_source_pivot(self):
        import numpy as np
        from app import objects as OB
        raw=json.loads((Path(__file__).parent/'fixtures/site-v2.json').read_text());raw['id']='aa8800000002';site=raw.pop('site')
        response=self.client.post('/api/buildings',json=raw);self.assertEqual(response.status_code,200,response.text);saved=response.json();bid=saved['id']
        first=self.client.post('/api/buildings/'+bid+'/object').json();oid=first['id'];wall=raw['storeys'][0]['walls'][0]['id']
        def wall_positions():return np.vstack([p['pos'] for p in OB.load_saved(self.server.OBJECTS/oid) if p['name'].startswith(wall)])
        before=wall_positions();saved=self.client.get('/api/buildings/'+bid).json();saved['site']=site
        response=self.client.post('/api/buildings',json=saved);self.assertEqual(response.status_code,200,response.text)
        scene=self.client.post('/api/buildings/'+bid+'/road-preview',json={'count':2,'gap_m':6});self.assertEqual(scene.status_code,200,scene.text);scene=scene.json()
        self.assertEqual(scene['object'],oid);self.assertEqual(scene['scatter']['copies'],4)
        after=wall_positions();np.testing.assert_allclose(after[:,[0,2]],before[:,[0,2]],atol=1e-6);np.testing.assert_allclose(after[:,1],before[:,1]+.8,atol=1e-6)
        glb=self.glb_document(self.client.get(scene['url']).content)
        self.assertTrue(any(m.get('extras',{}).get('building_material')=='sandstone' for m in glb['materials']))
        loaded=self.client.get('/api/buildings/'+bid).json();self.assertEqual(loaded['site'],site);loaded['site']['foundation_height_m']=1.2
        self.assertEqual(self.client.post('/api/buildings',json=loaded).status_code,200)
        refreshed=self.client.post('/api/building-scenes/'+scene['scene_id']+'/refresh');self.assertEqual(refreshed.status_code,200,refreshed.text);self.assertEqual(refreshed.json()['placements'],scene['placements'])

    def test_invalid_site_edit_does_not_overwrite_saved_design(self):
        raw=json.loads((Path(__file__).parent/'fixtures/site-v2.json').read_text());saved=self.client.post('/api/buildings',json=raw).json();broken=deepcopy(saved)
        broken['site']['decks'][0]['rect']['w']=-2
        response=self.client.post('/api/buildings',json=broken);self.assertEqual(response.status_code,400,response.text)
        self.assertEqual(self.client.get('/api/buildings/'+saved['id']).json()['site'],saved['site'])

    def test_joined_storeys_save_reload_publish_and_road_export(self):
        raw=json.loads((Path(__file__).parent/'fixtures/joined-storeys-v2.json').read_text())
        saved=self.client.post('/api/buildings',json=raw)
        self.assertEqual(saved.status_code,200,saved.text);b=saved.json()
        loaded=self.client.get('/api/buildings/'+b['id']).json();self.assertEqual(loaded['storeys'],b['storeys'])
        preview=self.client.post('/api/buildings/'+b['id']+'/road-preview',json={'count':2,'gap_m':4})
        self.assertEqual(preview.status_code,200,preview.text);scene=preview.json();self.assertEqual(scene['scatter']['copies'],4)
        glb=self.glb_document(self.client.get(scene['url']).content)
        self.assertTrue(any(m.get('extras',{}).get('building_material')=='slate' for m in glb['materials']))
        source=self.client.get('/api/buildings/'+b['id']).json();source['storeys'][1]['rooms'][1]['name']='Upper kitchen'
        self.assertEqual(self.client.post('/api/buildings',json=source).status_code,200)
        refreshed=self.client.post('/api/building-scenes/'+scene['scene_id']+'/refresh')
        self.assertEqual(refreshed.status_code,200,refreshed.text);self.assertEqual(refreshed.json()['object'],scene['object']);self.assertEqual(refreshed.json()['placements'],scene['placements'])
        loaded=self.client.get('/api/buildings/'+b['id']).json();self.assertEqual(loaded['storeys'][0]['rooms'][1]['name'],'Kitchen')

    def test_broken_joined_topology_rejected_without_overwriting_source(self):
        raw=json.loads((Path(__file__).parent/'fixtures/joined-storeys-v2.json').read_text())
        saved=self.client.post('/api/buildings',json=raw).json();broken=deepcopy(saved)
        broken['storeys'][0]['rooms'][1]['boundary'].pop()
        response=self.client.post('/api/buildings',json=broken)
        self.assertEqual(response.status_code,400,response.text)
        self.assertEqual(self.client.get('/api/buildings/'+saved['id']).json()['storeys'],saved['storeys'])

    def road_source(self,bid):
        raw=json.loads((Path(__file__).parent/'fixtures/styled-room-v2.json').read_text());raw['id']=bid
        response=self.client.post('/api/buildings',json=raw);self.assertEqual(response.status_code,200,response.text)
        return response.json()

    @staticmethod
    def glb_document(raw):
        import struct
        size=struct.unpack_from('<I',raw,12)[0]
        return json.loads(raw[20:20+size].decode())

    def test_road_preview_has_multiple_textured_instances_and_download(self):
        b=self.road_source('aa6600000001')
        response=self.client.post('/api/buildings/'+b['id']+'/road-preview',json={'count':3,'gap_m':5})
        self.assertEqual(response.status_code,200,response.text);scene=response.json()
        self.assertEqual(scene['scatter']['copies'],6);self.assertEqual(scene['scatter']['skipped_on_road'],0)
        self.assertEqual(scene['scatter']['problems'],[])
        download=self.client.get(scene['url']);self.assertEqual(download.status_code,200)
        doc=self.glb_document(download.content)
        self.assertTrue(any(m.get('alphaMode')=='BLEND' for m in doc['materials']))
        self.assertTrue(any(m.get('extras',{}).get('building_material')=='brick-warm' for m in doc['materials']))
        indices=[i for i,m in enumerate(doc['meshes']) if m.get('name')==b['name']]
        nodes=[n for n in doc['nodes'] if n.get('mesh') in indices]
        self.assertEqual(len(nodes),6)
        self.assertEqual(self.client.get('/api/building-scenes/'+scene['scene_id']).json()['placements'],scene['placements'])

    def test_road_refresh_changes_geometry_and_materials_without_moving_copies(self):
        import numpy as np
        b=self.road_source('aa6600000002');endpoint='/api/buildings/'+b['id']
        first=self.client.post(endpoint+'/road-preview',json={'count':2,'gap_m':4}).json()
        original_download=self.client.get(first['url']).content;before=self.glb_document(original_download)
        loaded=self.client.get(endpoint).json();s=loaded['storeys'][0];r=s['footprint']['rect'];r['w']=12
        t=s['walls'][0]['thickness_m'];x0=r['x']-r['w']/2+t/2;x1=r['x']+r['w']/2-t/2;z0=r['z']-r['l']/2+t/2;z1=r['z']+r['l']/2-t/2
        points=[(x0,z0),(x1,z0),(x1,z1),(x0,z1)]
        for i,w in enumerate(s['walls']):w['start']=dict(zip(('x','z'),points[i]));w['end']=dict(zip(('x','z'),points[(i+1)%4]));w['materials']['left']='paint-sage'
        s['height_m']=4
        saved=self.client.post('/api/buildings',json=loaded);self.assertEqual(saved.status_code,200,saved.text)
        response=self.client.post('/api/building-scenes/'+first['scene_id']+'/refresh');self.assertEqual(response.status_code,200,response.text)
        second=response.json();after=self.glb_document(self.client.get(second['url']).content)
        def transforms(doc):
            ids=[i for i,m in enumerate(doc['meshes']) if m.get('name')==b['name']]
            return [(n['translation'],n['rotation'],n['scale']) for n in doc['nodes'] if n.get('mesh') in ids]
        self.assertEqual(transforms(before),transforms(after));self.assertEqual(second['placements'],first['placements'])
        self.assertEqual(second['object'],first['object']);self.assertNotEqual(second['content_revision'],first['content_revision'])
        self.assertTrue(any(m.get('extras',{}).get('building_material')=='paint-sage' for m in after['materials']))
        self.assertNotEqual(self.client.get(second['url']).content,original_download)
        self.assertEqual(second['scatter']['copies'],4)

    def test_road_model_cache_depends_on_real_object_version_not_client_stamps(self):
        b=self.road_source('aa6600000003');meta=self.client.post('/api/buildings/'+b['id']+'/object').json()
        placement={'object':meta['id'],'cx':30,'cy':30,'angle':0,'nx':2,'ny':1,'gap_x':4,'gap_y':0}
        payload={'scatter':[placement],'object_versions':['untrusted-client-value']}
        key,parts=self.server._model_keys('abcdef112233',payload,None,[])
        payload['object_versions']=['another-client-value']
        same_key,same_parts=self.server._model_keys('abcdef112233',payload,None,[])
        self.assertEqual(key,same_key);self.assertEqual(parts,same_parts)
        loaded=self.client.get('/api/buildings/'+b['id']).json();loaded['storeys'][0]['walls'][0]['materials']['left']='paint-sage'
        self.assertEqual(self.client.post('/api/buildings',json=loaded).status_code,200)
        self.assertEqual(self.client.post('/api/buildings/'+b['id']+'/object').status_code,200)
        new_key,new_parts=self.server._model_keys('abcdef112233',payload,None,[])
        self.assertEqual(new_key,key);self.assertNotEqual(parts['objects'],new_parts['objects'])
        self.assertEqual(parts['surfaces'],new_parts['surfaces'])

    def test_road_spacing_is_saved_and_source_status_tracks_publish(self):
        import numpy as np
        from PIL import Image
        from app import placements as PL
        b=self.road_source('aa6600000004');meta=self.client.post('/api/buildings/'+b['id']+'/object').json()
        path=self.server.UPLOADS/'road-scene-mask.png';Image.new('RGB',(100,100),'black').save(path)
        self.server.mem.add_image('road-scene-mask','mask','Road test',path,100,100,'road-test')
        p={'object':meta['id'],'cx':40,'cy':40,'angle':23,'nx':3,'ny':2,'gap_x':5,'gap_y':4,'turns':{'1-2':90},'empty':['2-2']}
        saved=self.client.post('/api/scatter',json={'mask':'road-scene-mask','placements':[p]});self.assertEqual(saved.status_code,200,saved.text)
        placements=self.client.get('/api/scatter',params={'mask':'road-scene-mask'}).json()['placements']
        self.assertIn(meta['id'],placements[0]['spacing'])
        before=PL.copies_of(placements[0],self.server._scatter_for_export(placements)['objects'],{},1)[0]
        loaded=self.client.get('/api/buildings/'+b['id']).json();loaded['name']='Updated source name'
        self.assertEqual(self.client.post('/api/buildings',json=loaded).status_code,200)
        status=next(o for o in self.client.get('/api/objects').json()['objects'] if o['id']==meta['id']);self.assertTrue(status['source_stale'])
        self.assertEqual(self.client.post('/api/buildings/'+b['id']+'/object').status_code,200)
        status=next(o for o in self.client.get('/api/objects').json()['objects'] if o['id']==meta['id']);self.assertFalse(status['source_stale'])
        after=PL.copies_of(placements[0],self.server._scatter_for_export(placements)['objects'],{},1)[0]
        self.assertEqual([(o[0],o[2],o[3],o[4]) for o in before],[(o[0],o[2],o[3],o[4]) for o in after]);np.testing.assert_allclose([o[1] for o in before],[o[1] for o in after])

    def test_road_preview_invalid_options_and_missing_source_preserve_artifacts(self):
        b=self.road_source('aa6600000005');endpoint='/api/buildings/'+b['id']
        for count in (0,9,'3',True):
            response=self.client.post(endpoint+'/road-preview',json={'count':count});self.assertEqual(response.status_code,400,response.text)
        self.assertIsNone(self.client.get(endpoint).json()['object'])
        first=self.client.post(endpoint+'/road-preview',json={'count':1}).json();original=self.client.get(first['url']).content
        self.assertEqual(self.client.delete(endpoint).status_code,200)
        self.assertEqual(self.client.post('/api/building-scenes/'+first['scene_id']+'/refresh').status_code,404)
        self.assertEqual(self.client.get(first['url']).content,original)

    def test_styled_room_materials_textures_and_glb_survive_save_and_export(self):
        from app import objects,model3d
        from types import SimpleNamespace
        from shapely.geometry import box
        raw=json.loads((Path(__file__).parent/'fixtures/styled-room-v2.json').read_text());raw['id']='ff0000000001'
        response=self.client.post('/api/buildings',json=raw);self.assertEqual(response.status_code,200,response.text)
        endpoint='/api/buildings/'+raw['id'];loaded=self.client.get(endpoint).json();self.assertEqual(loaded['storeys'],raw['storeys'])
        exported=self.client.post(endpoint+'/object');self.assertEqual(exported.status_code,200,exported.text)
        meta=exported.json();parts=objects.load_saved(self.server.OBJECTS/meta['id'])
        self.assertTrue(any(p.get('material_id')=='brick-warm' and p['image'] is not None for p in parts))
        self.assertTrue(any(p.get('material_id')=='plaster-ivory' for p in parts))
        self.assertTrue(any(p.get('style_slot')=='corner' for p in parts))
        scatter={'objects':{meta['id']:{'meta':meta,'parts':parts}},'placements':[{'auto':{},'items':[{'id':'style-test','object':meta['id'],'x':20,'y':20,'a':0}]}]}
        images,materials,meshes=[],[],[]
        stats=model3d._object_meshes(SimpleNamespace(kerb_surface=box(0,0,5,5)),scatter,1,1,1,100,100,0,images,materials,meshes)
        self.assertEqual(stats['problems'],[]);self.assertEqual(stats['copies'],1)
        self.assertLessEqual(len(images),8)
        self.assertTrue(any(m.get('extras',{}).get('building_material')=='brick-warm' for m in materials))
        self.assertTrue(any(m.get('alphaMode')=='BLEND' for m in materials))
        output=Path(self.temporary.name)/'styled.glb';model3d.write_glb_scene(output,meshes,materials,images);self.assertEqual(output.read_bytes()[:4],b'glTF')

    def test_style_and_finish_updates_keep_reusable_object_identity(self):
        from app import objects
        raw=json.loads((Path(__file__).parent/'fixtures/styled-room-v2.json').read_text());raw['id']='ff0000000002'
        self.assertEqual(self.client.post('/api/buildings',json=raw).status_code,200)
        endpoint='/api/buildings/'+raw['id'];first=self.client.post(endpoint+'/object').json()
        loaded=self.client.get(endpoint).json();before=[w['id'] for w in loaded['storeys'][0]['walls']]
        loaded['storeys'][0]['walls'][0]['materials']['left']='paint-sage'
        loaded['storeys'][0]['rooms'][0]['style_id']='stone-studio'
        self.assertEqual(self.client.post('/api/buildings',json=loaded).status_code,200)
        second=self.client.post(endpoint+'/object').json();self.assertEqual(second['id'],first['id'])
        self.assertEqual([w['id'] for w in self.client.get(endpoint).json()['storeys'][0]['walls']],before)
        self.assertTrue(any(p.get('material_id')=='paint-sage' for p in objects.load_saved(self.server.OBJECTS/second['id'])))

    def test_openings_save_reload_export_glass_and_invalid_save(self):
        import numpy as np
        from types import SimpleNamespace
        from shapely.geometry import box
        from app import objects,model3d
        raw=json.loads((Path(__file__).parent/'fixtures/openings-v2.json').read_text());raw['id']='ee0000000001'
        response=self.client.post('/api/buildings',json=raw)
        self.assertEqual(response.status_code,200,response.text)
        endpoint='/api/buildings/'+raw['id'];loaded=self.client.get(endpoint).json()
        self.assertEqual(loaded['storeys'][0]['openings'],raw['storeys'][0]['openings'])
        response=self.client.post(endpoint+'/object');self.assertEqual(response.status_code,200,response.text)
        meta=response.json();parts=objects.load_saved(self.server.OBJECTS/meta['id'])
        self.assertGreater(len(parts),5)
        self.assertEqual(sum(p['colour'][3]<1 for p in parts),3)
        scatter={'objects':{meta['id']:{'meta':meta,'parts':parts}},'placements':[{'auto':{},'items':[{'id':'test','object':meta['id'],'x':20,'y':20,'a':0}]}]}
        images,materials,meshes=[],[],[]
        stats=model3d._object_meshes(SimpleNamespace(kerb_surface=box(0,0,5,5)),scatter,1,1,1,100,100,0,images,materials,meshes)
        self.assertEqual(stats['problems'],[]);self.assertEqual(stats['copies'],1)
        self.assertEqual(sum(m.get('alphaMode')=='BLEND' for m in materials),3)
        output=Path(self.temporary.name)/'openings.glb';model3d.write_glb_scene(output,meshes,materials,images)
        self.assertEqual(output.read_bytes()[:4],b'glTF')
        loaded=self.client.get(endpoint).json();target=self.server.BUILDINGS/(raw['id']+'.json');before=target.read_bytes()
        loaded['storeys'][0]['openings'][0]['offset_m']=0
        self.assertEqual(self.client.post('/api/buildings',json=loaded).status_code,400)
        self.assertEqual(target.read_bytes(),before)

    def test_exterior_door_flip_does_not_shift_source_building_pivot(self):
        import numpy as np
        from app import objects
        raw=json.loads((Path(__file__).parent/'fixtures/openings-v2.json').read_text());raw['id']='ee0000000002'
        raw['storeys'][0]['openings']=raw['storeys'][0]['openings'][:1]
        self.assertEqual(self.client.post('/api/buildings',json=raw).status_code,200)
        endpoint='/api/buildings/'+raw['id'];first=self.client.post(endpoint+'/object').json()
        before=next(p['pos'] for p in objects.load_saved(self.server.OBJECTS/first['id']) if p['name'].endswith('_floor')).copy()
        loaded=self.client.get(endpoint).json();loaded['storeys'][0]['openings'][0]['facing']='right'
        self.assertEqual(self.client.post('/api/buildings',json=loaded).status_code,200)
        second=self.client.post(endpoint+'/object').json()
        self.assertEqual(first['id'],second['id'])
        after=next(p['pos'] for p in objects.load_saved(self.server.OBJECTS/second['id']) if p['name'].endswith('_floor'))
        np.testing.assert_allclose(before,after,atol=0,rtol=0)

    def test_hollow_room_save_export_resize_keeps_object_and_entity_identity(self):
        import numpy as np
        from app import objects
        raw=json.loads((Path(__file__).parent/'fixtures/room-v2.json').read_text())
        raw['id']='dd0000000001'
        saved=self.client.post('/api/buildings',json=raw)
        self.assertEqual(saved.status_code,200,saved.text)
        bid=raw['id']; endpoint='/api/buildings/'+bid
        self.assertEqual(self.client.get(endpoint).json()['storeys'],raw['storeys'])
        first=self.client.post(endpoint+'/object')
        self.assertEqual(first.status_code,200,first.text)
        meta=first.json();self.assertEqual(meta['parts'],5)
        self.assertEqual((meta['width_m'],meta['depth_m'],meta['height_m']),(8,6,3.2))
        parts=objects.load_saved(self.server.OBJECTS/meta['id'])
        self.assertEqual(len(parts),5)
        # Export centers X/Z and grounds the slab's underside, retaining an empty interior.
        for part in parts:
            lo=part['pos'].min(axis=0);hi=part['pos'].max(axis=0)
            self.assertFalse(np.all(lo < [0,1.5,0]) and np.all(hi > [0,1.5,0]))
        loaded=self.client.get(endpoint).json();ids=[w['id'] for w in loaded['storeys'][0]['walls']]
        loaded['storeys'][0]['height_m']=4
        self.assertEqual(self.client.post('/api/buildings',json=loaded).status_code,200)
        second=self.client.post(endpoint+'/object').json()
        self.assertEqual(second['id'],meta['id']);self.assertTrue(second['updated'])
        self.assertEqual(second['height_m'],4.2)
        self.assertEqual([w['id'] for w in self.client.get(endpoint).json()['storeys'][0]['walls']],ids)

    def test_unsupported_room_export_preserves_previous_object(self):
        raw=json.loads((Path(__file__).parent/'fixtures/room-v2.json').read_text());raw['id']='dd0000000002'
        self.assertEqual(self.client.post('/api/buildings',json=raw).status_code,200)
        endpoint='/api/buildings/'+raw['id'];meta=self.client.post(endpoint+'/object').json()
        folder=self.server.OBJECTS/meta['id'];original={p.name:p.read_bytes() for p in folder.iterdir() if p.is_file()}
        loaded=self.client.get(endpoint).json();loaded['storeys'][0]['walls'][0]['end']['x']-=1
        self.assertEqual(self.client.post('/api/buildings',json=loaded).status_code,200)
        response=self.client.post(endpoint+'/object')
        self.assertEqual(response.status_code,409,response.text)
        self.assertEqual({p.name:p.read_bytes() for p in folder.iterdir() if p.is_file()},original)

    def test_legacy_read_is_non_destructive_and_first_save_backs_up_exact_bytes(self):
        bid = 'aa0000000001'
        raw = json.loads((Path(__file__).parent / 'fixtures/building-v1.json').read_text())
        raw.pop('object', None)
        original = json.dumps(raw, indent=4).encode() + b'\n'
        target = self.server.BUILDINGS / (bid + '.json')
        target.write_bytes(original)
        first = self.client.get('/api/buildings/' + bid).json()
        self.assertTrue(first['migration_required'])
        self.assertEqual(first, self.client.get('/api/buildings/' + bid).json())
        self.assertEqual(target.read_bytes(), original)
        saved = self.client.post('/api/buildings', json=first)
        self.assertEqual(saved.status_code, 200, saved.text)
        self.assertEqual(saved.json()['revision'], 1)
        self.assertEqual((self.server.BUILDINGS / '_legacy' / (bid + '.v1.json')).read_bytes(), original)
        self.assertEqual(saved.json()['storeys'], first['storeys'])
        self.assertNotIn('migration_required', self.client.get('/api/buildings/' + bid).json())

    def test_revision_conflict_noop_and_deleted_design(self):
        building = self.create_building()
        stale = deepcopy(building)
        building['name'] += ' changed'
        updated = self.client.post('/api/buildings', json=building).json()
        self.assertEqual(updated['revision'], building['revision'] + 1)
        self.assertEqual(self.client.post('/api/buildings', json=building).json(), updated)
        stale['name'] = 'conflicting change'
        conflict = self.client.post('/api/buildings', json=stale)
        self.assertEqual(conflict.status_code, 409, conflict.text)
        self.assertEqual(self.client.get('/api/buildings/' + building['id']).json(), updated)
        self.assertEqual(self.client.delete('/api/buildings/' + building['id']).status_code, 200)
        self.assertEqual(self.client.post('/api/buildings', json=updated).status_code, 404)

    def test_first_save_retry_has_one_identity(self):
        from app.building_model import check
        original = check({'name': 'Retry', 'levels': []}, building_id='aa0000000002')
        a = self.client.post('/api/buildings', json=original)
        b = self.client.post('/api/buildings', json=original)
        self.assertEqual(a.status_code, 200, a.text)
        self.assertEqual(a.json(), b.json())
        self.assertEqual(a.json()['revision'], 1)
        entries = self.client.get('/api/buildings').json()['buildings']
        self.assertEqual(sum(x['id'] == original['id'] for x in entries), 1)

    def test_structural_records_round_trip_and_export_is_explicitly_unavailable(self):
        raw = json.loads((Path(__file__).parent / 'fixtures/building-v2.json').read_text())
        raw.update(id='aa0000000003', revision=0, object=None)
        saved = self.client.post('/api/buildings', json=raw)
        self.assertEqual(saved.status_code, 200, saved.text)
        loaded = self.client.get('/api/buildings/' + raw['id']).json()
        self.assertEqual(loaded['storeys'], raw['storeys'])
        exported = self.client.post('/api/buildings/' + raw['id'] + '/object')
        self.assertEqual(exported.status_code, 409, exported.text)
        self.assertIsNone(self.client.get('/api/buildings/' + raw['id']).json()['object'])

    def test_future_schema_and_invalid_changes_preserve_saved_file(self):
        building = self.create_building()
        target = self.server.BUILDINGS / (building['id'] + '.json')
        original = target.read_bytes()
        for mutation in ({'schema_version': 99}, {'storeys': [{'id': 'invalid', 'height_m': -1}]}):
            bad = {**building, **mutation}
            response = self.client.post('/api/buildings', json=bad)
            self.assertEqual(response.status_code, 400, response.text)
            self.assertEqual(target.read_bytes(), original)
        self.assertEqual(self.client.post('/api/buildings', json={'id': building['id'], 'levels': []}).status_code, 409)
        self.assertEqual(target.read_bytes(), original)

    def test_object_link_is_server_managed_and_export_tracks_revision(self):
        building = self.create_building()
        bid = building['id']
        exported = self.client.post('/api/buildings/' + bid + '/object').json()
        loaded = self.client.get('/api/buildings/' + bid).json()
        self.assertEqual(loaded['revision'], building['revision'] + 1)
        self.assertEqual(loaded['export_revision'], loaded['revision'])
        self.assertEqual(loaded['object'], exported['id'])
        loaded['object'] = 'aa0000000004'
        self.assertEqual(self.client.post('/api/buildings', json=loaded).status_code, 409)
        loaded['object'] = None
        loaded['name'] = 'Changed linked source'
        saved = self.client.post('/api/buildings', json=loaded).json()
        self.assertEqual(saved['object'], exported['id'])
        loaded = self.client.get('/api/buildings/' + bid).json()
        self.assertLess(loaded['export_revision'], loaded['revision'])


if __name__ == '__main__':
    # Run inherited baseline checks once, alongside the persistence contracts.
    unittest.main(defaultTest='BuildingApiTests', verbosity=2)
