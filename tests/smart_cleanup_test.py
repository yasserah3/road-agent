import json,os,time,unittest,tempfile
from pathlib import Path
from phase0_smoke import RestoredBaseline

OLD=time.time()-30*86400


def write(path,data=b'x'*100,age=OLD,text=None):
    path=Path(path);path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(text) if text is not None else path.write_bytes(data)
    os.utime(path,(age,age));return path


class CleanupPlan(unittest.TestCase):
    """app/cleanup.py on a hand-made workspace: what goes, and everything that must stay."""
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.work=Path(self.tmp.name);self.objects=self.work/'objects'
        w=self.work;sc=w/'imported-scenes'
        # a live scene: three model versions (newest kept), one applied import linked by an object,
        # one abandoned import, one fresh import in progress
        live=sc/'aaaaaaaaaaaa';write(live/'scene.json',text=json.dumps({'id':'aaaaaaaaaaaa','name':'Live','revision':3}))
        write(live/'scene_111111111111.glb',age=OLD-100);write(live/'scene_111111111111.json',text='{}',age=OLD-100)
        write(live/'scene_222222222222.glb',age=OLD-50)
        self.newest=write(live/'scene_333333333333.glb',age=OLD)
        applied=live/'imports'/'bbbbbbbbbbbb'
        write(applied/'review.json',text=json.dumps({'applied':True}));self.linked=write(applied/'source.glb');write(applied/'preview.glb');write(applied/'datasmith-package'/'a.png')
        write(live/'imports'/'cccccccccccc'/'review.json',text='{}');write(live/'imports'/'cccccccccccc'/'preview.glb')
        self.fresh_import=write(live/'imports'/'dddddddddddd'/'preview.glb',age=time.time())
        # an object linked to the applied import's source, an orphan scene-only object, a library object
        write(self.objects/'eeeeeeeeeeee'/'meta.json',text=json.dumps({'scene_only':'aaaaaaaaaaaa'}))
        write(self.objects/'eeeeeeeeeeee'/'native-ref.json',text=json.dumps({'source':'../../imported-scenes/aaaaaaaaaaaa/imports/bbbbbbbbbbbb/source.glb'}))
        write(self.objects/'ffffffffffff'/'meta.json',text=json.dumps({'scene_only':'999999999999'}))
        self.library=write(self.objects/'abcabcabcabc'/'meta.json',text=json.dumps({'name':'Library tree'}))
        self.plant=write(self.objects/'cdecdecdecde'/'meta.json',text=json.dumps({'foliage':True,'from_scene':'999999999999'}))
        # a scene deleted (recoverably) yesterday and one deleted long ago
        write(sc/'121212121212'/'scene.json',text=json.dumps({'deleted':True,'deleted_at':time.time()-86400}))
        write(sc/'343434343434'/'scene.json',text=json.dumps({'deleted':True,'deleted_at':OLD}))
        # an upload that never finished and one in progress
        write(w/'model-uploads'/'u1'/'data');self.upload=write(w/'model-uploads'/'u2'/'data',age=time.time())
        # generated road models: five old ones, three newest kept
        for i in range(5):write(w/'artifacts'/f'gen_{i:012x}.glb',age=OLD+i)
        self.memory=write(w/'artifacts'/'scatter_000000000001.json')
        write(w/'html-projects'/'p'/'index.html')
        for d in sorted((p for p in w.rglob('*') if p.is_dir()),key=lambda p:-len(p.parts)):
            if not any(c.stat().st_mtime>time.time()-60 for c in d.iterdir()):os.utime(d,(OLD,OLD))

    def tearDown(self):self.tmp.cleanup()

    def names(self,mode):
        from app import cleanup
        return {(i['category'],str(i['path'].relative_to(self.work))) for i in cleanup.plan(self.work,self.objects,mode)}

    def test_auto_plan_removes_only_unused_files(self):
        got=self.names('auto')
        expect={('scene_versions','imported-scenes/aaaaaaaaaaaa/scene_111111111111.glb'),('scene_versions','imported-scenes/aaaaaaaaaaaa/scene_111111111111.json'),
                ('scene_versions','imported-scenes/aaaaaaaaaaaa/scene_222222222222.glb'),
                ('imports','imported-scenes/aaaaaaaaaaaa/imports/bbbbbbbbbbbb/preview.glb'),('imports','imported-scenes/aaaaaaaaaaaa/imports/bbbbbbbbbbbb/datasmith-package'),
                ('imports','imported-scenes/aaaaaaaaaaaa/imports/cccccccccccc'),
                ('uploads','model-uploads/u1'),('orphans','objects/ffffffffffff'),
                ('deleted_scenes','imported-scenes/343434343434'),
                ('road_models','artifacts/gen_000000000000.glb'),('road_models','artifacts/gen_000000000001.glb')}
        self.assertEqual(got,expect)

    def test_manual_plan_also_removes_recently_deleted_scenes(self):
        self.assertIn(('deleted_scenes','imported-scenes/121212121212'),self.names('manual'))
        self.assertNotIn(('deleted_scenes','imported-scenes/121212121212'),self.names('auto'))

    def test_run_keeps_everything_in_use(self):
        from app import cleanup
        out=cleanup.run(self.work,self.objects,'manual',purge_scene=lambda sid:__import__('shutil').rmtree(self.work/'imported-scenes'/sid))
        self.assertGreater(out['bytes'],0);self.assertEqual(out['errors'],[])
        for kept in [self.plant,self.newest,self.linked,self.fresh_import,self.library,self.upload,self.memory,self.work/'html-projects'/'p'/'index.html',
                     self.work/'imported-scenes'/'aaaaaaaaaaaa'/'imports'/'bbbbbbbbbbbb'/'review.json',self.objects/'eeeeeeeeeeee'/'native-ref.json',
                     self.work/'artifacts'/'gen_000000000004.glb']:
            self.assertTrue(Path(kept).exists(),kept)
        self.assertFalse((self.work/'imported-scenes'/'121212121212').exists())
        self.assertEqual(cleanup.plan(self.work,self.objects,'manual'),[])

    def test_dry_run_removes_nothing(self):
        from app import cleanup
        before=sorted(p for p in self.work.rglob('*'))
        out=cleanup.run(self.work,self.objects,'manual',dry_run=True)
        self.assertGreater(out['bytes'],0);self.assertEqual(before,sorted(p for p in self.work.rglob('*')))


class CleanupAPI(RestoredBaseline):
    def test_delete_forever_with_a_scene_plan_removes_the_plan(self):
        work=Path(self.temporary.name)
        sid=self.client.post('/api/imported-scenes',json={'name':'Planned'}).json()['id']
        plans=work/'scene-plans';plans.mkdir(exist_ok=True)
        (plans/(sid+'.json')).write_text(json.dumps({'mask':'0123456789ab'}));(plans/'0123456789ab-mask.png').write_bytes(b'png')
        doc=self.client.get('/api/imported-scenes/'+sid).json()
        deleted=self.client.post('/api/imported-scenes/'+sid+'/delete',json={'revision':doc['revision'],'delete_files':True})
        self.assertEqual(deleted.status_code,200,deleted.text)
        self.assertFalse((work/'imported-scenes'/sid).exists());self.assertFalse((plans/(sid+'.json')).exists());self.assertFalse((plans/'0123456789ab-mask.png').exists())

    def test_recoverable_delete_records_when_and_header_cleanup_purges_it(self):
        work=Path(self.temporary.name)
        keep=self.client.post('/api/imported-scenes',json={'name':'Kept'}).json()['id']
        sid=self.client.post('/api/imported-scenes',json={'name':'Gone'}).json()['id']
        doc=self.client.get('/api/imported-scenes/'+sid).json()
        self.client.post('/api/imported-scenes/'+sid+'/delete',json={'revision':doc['revision']})
        stored=json.loads((work/'imported-scenes'/sid/'scene.json').read_text());self.assertAlmostEqual(stored['deleted_at'],time.time(),delta=60)
        dry=self.client.post('/api/cleanup',json={'mode':'manual','dry_run':True}).json()
        self.assertIn('deleted_scenes',dry['categories']);self.assertTrue((work/'imported-scenes'/sid).exists())
        out=self.client.post('/api/cleanup',json={'mode':'manual'});self.assertEqual(out.status_code,200,out.text)
        self.assertEqual(out.json()['categories']['deleted_scenes']['count'],1)
        self.assertFalse((work/'imported-scenes'/sid).exists());self.assertTrue((work/'imported-scenes'/keep/'scene.json').exists())

    def test_auto_cleanup_answers_at_once_and_throttles(self):
        self.server._cleanup_state['last_auto']=0;real=self.server._run_cleanup;calls=[]
        self.server._run_cleanup=lambda *a:calls.append(a)            # the background run itself is tested above
        self.addCleanup(setattr,self.server,'_run_cleanup',real)
        first=self.client.post('/api/cleanup',content='{"mode":"auto"}',headers={'content-type':'text/plain;charset=UTF-8'}).json()   # a page beacon;self.assertTrue(first.get('started'))
        second=self.client.post('/api/cleanup',json={'mode':'auto'}).json();self.assertTrue(second.get('skipped'))
        import time as t;t.sleep(.2);self.assertEqual(calls,[('auto',)])

    def test_removed_road_model_forgets_its_record(self):
        work=Path(self.temporary.name);mem=self.server.mem;arts=work/'artifacts';arts.mkdir(exist_ok=True)
        for i in range(5):
            path=write(arts/f'gen_{i:012x}.glb',age=OLD+i);mem.add_artifact(f'{i:012x}_glb','model_glb',path,{'generation':f'{i:012x}'})
        os.utime(arts,(OLD,OLD))
        out=self.client.post('/api/cleanup',json={'mode':'manual'}).json();self.assertEqual(out['categories']['road_models']['count'],2)
        self.assertIsNone(mem.artifact('000000000000_glb'));self.assertIsNotNone(mem.artifact('000000000004_glb'))
        self.assertEqual(self.client.get('/api/artifact/000000000004_glb').status_code,200)

if __name__=='__main__':unittest.main()
