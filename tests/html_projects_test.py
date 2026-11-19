"""Linked HTML projects: linking speed, reuse instead of duplicates, project list, live editing."""
import importlib.util
import json
import os
from pathlib import Path
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'road_texture'))
from app import html_projects as HP


def export_html(marker='scene', elements=40):
    """A minimal Road Agent web export: scene and library blocks, and a page of controls."""
    state = {'format': 'road-agent-web', 'version': 1, 'marker': marker,
             'scene': {'metadata': {'version': 4.6, 'type': 'Object'}, 'object': {'uuid': 'scene', 'type': 'Scene', 'children': []}}}
    controls = ''.join(f'<button>Control {i}</button>' for i in range(elements))
    return ('<!doctype html><html><head><title>Road Agent · Web scene</title></head><body>'
            '<header><div class="brand glass">Road Agent<small>Interactive web scene</small></div><nav>' + controls + '</nav></header>'
            '<aside id="info"><h2>Info</h2></aside><footer>Footer</footer>'
            '<script id="road-scene" type="application/json">' + HP.script_json(state) + '</script>'
            '<script id="road-libraries" type="application/json">{}</script></body></html>')


class InventoryTests(unittest.TestCase):
    def test_attribute_insertion_matches_and_scales_linearly(self):
        html = export_html(elements=60)
        result, inventory = HP.Inventory(html).result()
        self.assertEqual(len(inventory), result.count('data-rta-ui='))
        self.assertIn('<div class="brand glass" data-rta-ui="ui_2">', result)
        # A large document with many controls must not be copied once per inserted attribute.
        big = export_html(elements=400).replace('"marker":"scene"', '"marker":"' + 'x' * 30_000_000 + '"')
        started = time.perf_counter()
        HP.Inventory(big).result()
        self.assertLess(time.perf_counter() - started, 5.0)

    def test_new_identities_never_collide_with_ones_from_an_earlier_link(self):
        html, _ = HP.Inventory(export_html(elements=3)).result()
        # A later export adds an element ahead of the already-identified ones.
        html = html.replace('<header>', '<header><section>New</section>', 1)
        _, inventory = HP.Inventory(html).result()
        ids = [e['id'] for e in inventory]
        self.assertEqual(len(ids), len(set(ids)))


class ProjectApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory(prefix='road-html-projects-')
        cls.previous = os.environ.get('RTA_WORKSPACE')
        os.environ['RTA_WORKSPACE'] = cls.temp.name
        spec = importlib.util.spec_from_file_location('html_projects_test_server', ROOT / 'road_texture/server.py')
        cls.server = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.server)
        from fastapi.testclient import TestClient
        cls.client = TestClient(cls.server.app, raise_server_exceptions=False)
        cls.store = cls.server.app.state.html_projects

    @classmethod
    def tearDownClass(cls):
        cls.client.close()
        cls.server.mem.db.close()
        if cls.previous is None:
            os.environ.pop('RTA_WORKSPACE', None)
        else:
            os.environ['RTA_WORKSPACE'] = cls.previous
        cls.temp.cleanup()

    def ok(self, response):
        self.assertEqual(response.status_code, 200, response.text[:1500])
        return response.json()

    def link(self, html, name, kind='original'):
        return self.ok(self.client.post('/api/html-projects', json={'html': html, 'name': name, 'kind': kind, 'summary': True}))

    def document(self, project_id):
        return self.client.get('/api/html-projects/' + project_id + '/document').text

    def test_relinking_a_written_back_file_reopens_its_project(self):
        first = self.link(export_html('relink'), 'road-scene (8).html')
        self.assertFalse(first['reused'])
        written = self.document(first['id'])          # what the browser writes back to the original
        again = self.link(written, 'road-scene (8).html')
        self.assertTrue(again['reused'])
        self.assertEqual(again['id'], first['id'])
        names = [p['name'] for p in self.ok(self.client.get('/api/html-projects'))['projects']]
        self.assertEqual(names.count('road-scene (8).html'), 1)

    def test_relinking_keeps_newer_ui_from_the_file_and_newer_scene(self):
        p = self.link(export_html('versions'), 'versions.html')
        full = self.ok(self.client.get('/api/html-projects/' + p['id']))
        saved = self.ok(self.client.post('/api/html-projects/' + p['id'], json={'revision': full['revision'], 'ui': {'info': {'id': 'info', 'kind': 'panel', 'style': 'ocean'}}}))
        written = self.document(p['id'])
        changed = written.replace('"marker":"versions"', '"marker":"edited elsewhere"')
        # The file was saved by this project, so its scene revision is current: its new scene is taken.
        again = self.link(changed, 'versions.html')
        reopened = self.ok(self.client.get('/api/html-projects/' + again['id']))
        self.assertEqual(reopened['state']['marker'], 'edited elsewhere')
        self.assertEqual(reopened['ui']['info']['style'], 'ocean')
        self.assertGreater(reopened['scene_revision'], saved['scene_revision'])

    def test_unchanged_relink_does_not_rewrite_the_scene_file(self):
        p = self.link(export_html('quiet'), 'quiet.html')
        state = Path(self.temp.name) / 'html-projects' / p['id'] / 'state.json'
        before = state.stat().st_mtime_ns
        time.sleep(0.02)
        self.link(self.document(p['id']), 'quiet.html')
        self.assertEqual(state.stat().st_mtime_ns, before)

    def test_working_copies_of_the_same_file_are_reused_but_separate_from_originals(self):
        html = export_html('copies')
        original = self.link(html, 'copies.html')
        copy_a = self.link(html, 'copies.html', kind='copy')
        copy_b = self.link(html, 'copies.html', kind='copy')
        self.assertNotEqual(copy_a['id'], original['id'])
        self.assertEqual(copy_a['id'], copy_b['id'])
        other = self.link(export_html('different scene'), 'copies.html', kind='copy')
        self.assertNotEqual(other['id'], copy_a['id'])

    def test_listing_is_newest_first_with_kind_size_and_dates(self):
        a = self.link(export_html('list a'), 'list.html')
        time.sleep(0.02)
        b = self.link(export_html('list b'), 'list-b.html', kind='copy')
        projects = self.ok(self.client.get('/api/html-projects'))['projects']
        self.assertEqual(projects[0]['id'], b['id'])
        entry = next(p for p in projects if p['id'] == a['id'])
        self.assertEqual(entry['kind'], 'original')
        self.assertGreater(entry['bytes'], 0)
        self.assertGreater(entry['updated'], 0)
        self.assertNotIn('token', entry)
        self.assertNotIn('original_path', entry)

    def test_remove_and_duplicate_cleanup_keep_the_newest_and_never_touch_files_on_disk(self):
        html = export_html('duplicates')
        ids = []
        for _ in range(3):
            # Projects linked before reuse existed: same file, separate projects.
            with patch.object(HP.ProjectStore, '_find_reusable', return_value=None):
                ids.append(self.link(html, 'dup.html')['id'])
            time.sleep(0.02)
        different = self.link(export_html('same name, other scene'), 'dup.html', kind='copy')
        plan = self.ok(self.client.post('/api/html-projects/cleanup', json={'dry_run': True}))
        doomed = {p['id'] for p in plan['would_remove']}
        self.assertEqual(doomed & set(ids), set(ids[:2]))
        self.assertNotIn(different['id'], doomed)
        self.assertTrue(all((Path(self.temp.name) / 'html-projects' / i).exists() for i in ids), 'a dry run removes nothing')
        done = self.ok(self.client.post('/api/html-projects/cleanup', json={}))
        self.assertTrue(set(ids[:2]) <= {p['id'] for p in done['removed']})
        remaining = {p['id'] for p in self.ok(self.client.get('/api/html-projects'))['projects']}
        self.assertIn(ids[2], remaining)
        self.assertFalse(set(ids[:2]) & remaining)
        self.ok(self.client.delete('/api/html-projects/' + ids[2]))
        self.assertEqual(self.client.get('/api/html-projects/' + ids[2]).status_code, 400)
        self.assertEqual(self.client.delete('/api/html-projects/' + ids[2]).status_code, 400)

    def test_desktop_original_link_reuses_only_the_same_file(self):
        html = export_html('desktop')
        files = []
        for name in ('a', 'b'):
            path = Path(self.temp.name) / ('desktop-' + name + '.html')
            path.write_text(html, encoding='utf-8')
            files.append(path)
        projects = []
        for path in files + files[:1]:
            with patch('app.native_dialogs.choose_html_file', return_value=str(path)):
                selected = self.ok(self.client.post('/api/html-projects/pick-original'))
            projects.append(self.ok(self.client.post('/api/html-projects', json={**selected, 'kind': 'original', 'summary': True})))
        self.assertNotEqual(projects[0]['id'], projects[1]['id'], 'identical content in another file is another link')
        self.assertEqual(projects[0]['id'], projects[2]['id'])
        for path in files:
            self.assertTrue(path.with_name(path.stem + '.before-link.html').exists(), 'every linked original gets its own backup')

    def test_the_desktop_window_is_offered_only_to_a_browser_on_this_computer(self):
        with patch('app.native_dialogs.available', return_value=True):
            self.assertFalse(self.ok(self.client.get('/api/html-projects/native-picker'))['available'], 'a browser elsewhere could not see the window')
            from fastapi.testclient import TestClient
            local = TestClient(self.client.app, client=('127.0.0.1', 50123))
            self.assertTrue(self.ok(local.get('/api/html-projects/native-picker'))['available'])
        with patch('app.native_dialogs.available', return_value=False):
            local = TestClient(self.client.app, client=('127.0.0.1', 50123))
            self.assertFalse(self.ok(local.get('/api/html-projects/native-picker'))['available'])

    def test_one_desktop_pick_links_and_updates_the_original_file(self):
        path = Path(self.temp.name) / 'one-pick.html'
        path.write_text(export_html('one'), encoding='utf-8')
        with patch('app.native_dialogs.choose_html_file', return_value=str(path)):
            selected = self.ok(self.client.post('/api/html-projects/pick-original'))
        p = self.ok(self.client.post('/api/html-projects', json={**selected, 'kind': 'original', 'summary': True}))
        full = self.ok(self.client.get('/api/html-projects/' + p['id']))
        value = {'id': 'info', 'kind': 'panel', 'style': 'glass', 'css': {'left': '12px', 'top': '34px'}}
        self.ok(self.client.post('/api/html-projects/' + p['id'], json={'revision': full['revision'], 'ui': {'info': value}}))
        self.assertIn('12px', path.read_text(encoding='utf-8'), 'the server wrote the edit into the file it was given by the one pick')

    def test_live_editing_is_never_saved_into_the_file(self):
        p = self.link(export_html('live'), 'live.html')
        full = self.ok(self.client.get('/api/html-projects/' + p['id']))
        value = {'id': 'info', 'kind': 'panel', 'style': 'glass', 'live': True, 'css': {'left': '40px', 'top': '90px'}}
        saved = self.ok(self.client.post('/api/html-projects/' + p['id'], json={'revision': full['revision'], 'ui': {'info': value}}))
        self.assertNotIn('live', saved['ui']['info'])
        self.assertEqual(saved['ui']['info']['css']['left'], '40px')
        _, embedded = HP.block(self.document(p['id']), 'road-project-data')
        self.assertNotIn('live', embedded['ui']['info'])
        self.assertEqual(embedded['ui']['info']['style'], 'glass')

    def test_drafts_reach_viewers_only_while_the_toolkit_is_open(self):
        p = self.link(export_html('drafts'), 'drafts.html')
        token = self.store.load(p['id'], state=False)['token']
        draft = {'id': 'info', 'kind': 'panel', 'live': True, 'css': {'left': '10px'}}
        self.ok(self.client.post('/api/html-projects/' + p['id'] + '/preview', json={'ui': {'info': draft}}))
        live = lambda: self.ok(self.client.get('/api/html-projects/' + p['id'] + '/live', params={'token': token, 'scene_since': 1, 'ui_since': 1}))
        self.assertTrue(live()['drafts']['info']['live'])
        # The Toolkit window closes without saving: its drafts stop reaching saved pages.
        self.store.editors[p['id']] -= HP.EDITOR_TIMEOUT_S + 1
        self.assertEqual(live()['drafts'], {})
        self.ok(self.client.get('/api/html-projects/' + p['id'] + '/drafts'))    # the Toolkit polls again
        self.assertIn('info', live()['drafts'])

    def test_projects_saved_with_the_scene_inside_project_json_still_open_and_split_on_save(self):
        p = self.link(export_html('legacy'), 'legacy.html')
        folder = Path(self.temp.name) / 'html-projects' / p['id']
        meta = json.loads((folder / 'project.json').read_text())
        meta['state'] = json.loads((folder / 'state.json').read_text())
        meta['ui'] = {'info': {'id': 'info', 'kind': 'panel', 'live': True, 'css': {}}}
        for key in ('kind', 'created', 'updated', 'source_sha1', 'scene_sha1'):
            meta.pop(key, None)
        (folder / 'state.json').unlink()
        (folder / 'project.json').write_text(json.dumps(meta))
        (folder / 'project-info.json').write_text(json.dumps({'id': p['id'], 'name': 'legacy.html'}))
        self.store.meta_cache.clear()
        self.store.state_cache.clear()
        listed = next(x for x in self.ok(self.client.get('/api/html-projects'))['projects'] if x['id'] == p['id'])
        self.assertEqual(listed['kind'], 'unknown')
        self.assertGreater(listed['updated'], 0)
        opened = self.ok(self.client.get('/api/html-projects/' + p['id']))
        self.assertEqual(opened['state']['marker'], 'legacy')
        self.assertNotIn('live', opened['ui']['info'])
        self.ok(self.client.post('/api/html-projects/' + p['id'], json={'revision': opened['revision'], 'ui': {}}))
        self.assertTrue((folder / 'state.json').exists())
        self.assertNotIn('state', json.loads((folder / 'project.json').read_text()))
        self.assertEqual(self.ok(self.client.get('/api/html-projects/' + p['id']))['state']['marker'], 'legacy')

    def test_toolkit_full_save_removes_reset_entries_while_partial_saves_merge(self):
        p = self.link(export_html('reset'), 'reset.html')
        full = self.ok(self.client.get('/api/html-projects/' + p['id']))
        ui = {'info': {'id': 'info', 'kind': 'panel', 'style': 'ocean'}, 'custom_a1': {'id': 'custom_a1', 'kind': 'button', 'created': True, 'text': 'youtube'}}
        saved = self.ok(self.client.post('/api/html-projects/' + p['id'], json={'revision': full['revision'], 'ui': ui}))
        merged = self.ok(self.client.post('/api/html-projects/' + p['id'], json={'revision': saved['revision'], 'ui': {'info': {'id': 'info', 'kind': 'panel', 'style': 'forest'}}}))
        self.assertIn('custom_a1', merged['ui'], 'a partial save keeps other entries')
        reset = self.ok(self.client.post('/api/html-projects/' + p['id'], json={'revision': merged['revision'], 'ui': {}, 'replace_ui': True}))
        self.assertEqual(reset['ui'], {})
        _, embedded = HP.block(self.document(p['id']), 'road-project-data')
        self.assertEqual(embedded['ui'], {}, 'Reset UI reaches the saved file')

    def test_scene_drafts_do_not_write_the_document_and_commit_uses_small_live_delta(self):
        html = export_html('scene-draft')
        _, state = HP.block(html, 'road-scene')
        state['scene']['object']['children'] = [{'uuid': 'villa', 'type': 'Mesh', 'matrix': [1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]}]
        state['scene']['materials'] = [{'uuid': 'paint', 'type': 'MeshStandardMaterial', 'roughness': .8}]
        html = HP.replace_block(html, 'road-scene', HP.script_json(state))
        original_file = Path(self.temp.name) / 'scene-draft.html'
        original_file.write_text(html, encoding='utf-8')
        self.store.selections['scene-edit-original'] = original_file
        p = self.ok(self.client.post('/api/html-projects', json={'html': html, 'name': original_file.name, 'selection': 'scene-edit-original', 'kind': 'original', 'summary': True}))
        p = self.ok(self.client.get('/api/html-projects/'+p['id']+'?summary=true'))
        _, conf = HP.block(self.document(p['id']), 'road-project-data')
        original = self.document(p['id'])
        original_bytes = original_file.read_bytes()
        patch = {'objects': {'villa': {'position': [7,8,9], 'rotation': [0,.5,0], 'scale': [2,2,2]}}, 'materials': {'paint': {'values': {'roughness': .1}}}}
        draft = self.ok(self.client.post('/api/html-projects/'+p['id']+'/scene-preview', json={'base_scene_revision': p['scene_revision'], 'edits': patch}))
        self.assertEqual(self.document(p['id']), original)
        self.assertEqual(original_file.read_bytes(), original_bytes)
        url = '/api/html-projects/'+p['id']+'/live'
        query = {'token': conf['token'], 'scene_since': p['scene_revision'], 'ui_since': p['ui_revision']}
        live = self.ok(self.client.get(url, params=query))
        self.assertEqual(live['scene_preview']['edits'], patch)
        self.assertNotIn('state', live)
        self.assertNotIn('scene_preview', self.ok(self.client.get(url, params={**query, 'edit_since': draft['version']})))
        saved = self.ok(self.client.post('/api/html-projects/'+p['id'], json={'revision': p['revision'], 'base_scene_revision': p['scene_revision'], 'scene_edits': patch, 'summary': True}))
        live = self.ok(self.client.get(url, params={**query, 'edit_since': draft['version']}))
        self.assertEqual(live['scene_commit']['edits'], patch)
        self.assertEqual(live['scene_preview']['edits'], {'objects': {}, 'materials': {}})
        self.assertNotIn('state', live)
        _, committed = HP.block(self.document(p['id']), 'road-scene')
        self.assertEqual(committed['scene']['object']['children'][0]['matrix'][12:15], [7,8,9])
        self.assertEqual(committed['scene']['materials'][0]['roughness'], .1)
        _, disk = HP.block(original_file.read_text(encoding='utf-8'), 'road-scene')
        self.assertEqual(disk['scene']['object']['children'][0]['matrix'][12:15], [7,8,9])
        stale = self.client.post('/api/html-projects/'+p['id']+'/scene-preview', json={'base_scene_revision': p['scene_revision'], 'edits': patch})
        self.assertEqual(stale.status_code, 400)

    def test_folder_export_links_edits_and_commits_back_as_a_folder(self):
        from app import html_package as PK
        folder = Path(self.temp.name) / 'folder-export'
        FolderExportTests().make_package(folder)
        shell = folder / 'road-scene.html'
        before = {f.name for f in (folder / 'objects').glob('*.js')}
        self.store.selections['folder-original'] = shell
        p = self.ok(self.client.post('/api/html-projects', json={'name': 'road-scene.html', 'selection': 'folder-original', 'kind': 'original', 'summary': True}))
        p = self.ok(self.client.get('/api/html-projects/' + p['id'] + '?summary=true'))
        # The toolkit gets the whole scene, as for a single-file export.
        _, linked = HP.block(self.document(p['id']), 'road-scene')
        self.assertEqual([c['uuid'] for c in linked['scene']['object']['children'][0]['children']], ['villa0', 'villa1', 'villa2'])
        self.assertTrue(PK.is_package(shell.read_text(encoding='utf-8')), 'linking keeps it a folder export')
        patch = {'objects': {'villa1': {'position': [7, 8, 9], 'rotation': [0, 0, 0], 'scale': [1, 1, 1]}}, 'materials': {'paint': {'values': {'roughness': .2}}}}
        self.ok(self.client.post('/api/html-projects/' + p['id'], json={'revision': p['revision'], 'base_scene_revision': p['scene_revision'], 'scene_edits': patch, 'summary': True}))
        # Committed as a folder: the start file still loads ui/ and objects/, now with the edit.
        text = shell.read_text(encoding='utf-8')
        self.assertTrue(PK.is_package(text)); self.assertIn('road-project-data', text)
        _, after = HP.block(PK.read_package(shell)[0], 'road-scene')
        villa = next(c for c in after['scene']['object']['children'][0]['children'] if c['uuid'] == 'villa1')
        self.assertEqual(villa['matrix'][12:15], [7, 8, 9])
        self.assertEqual(after['scene']['materials'][0]['roughness'], .2)
        self.assertEqual(after['propertyImages'], {'villa0': 'data:image/jpeg;base64,AAAA'})
        # The original package is kept as a backup that still works.
        self.assertTrue((folder / 'ui/package.before-link.js').exists()); self.assertTrue((folder / 'road-scene.before-link.html').exists())
        now = {f.name for f in (folder / 'objects').glob('*.js')}
        self.assertTrue(before <= now, 'the backup package keeps its object files')
        # A second commit replaces the first commit's files, not the backup's.
        p = self.ok(self.client.get('/api/html-projects/' + p['id'] + '?summary=true'))
        self.ok(self.client.post('/api/html-projects/' + p['id'], json={'revision': p['revision'], 'base_scene_revision': p['scene_revision'], 'scene_edits': {'objects': {'villa2': {'position': [1, 2, 3], 'rotation': [0, 0, 0], 'scale': [1, 1, 1]}}, 'materials': {}}, 'summary': True}))
        latest = {f.name for f in (folder / 'objects').glob('*.js')}
        self.assertTrue(before <= latest); self.assertFalse((now - before) & latest, 'files of the first commit are removed')
        _, again = HP.block(PK.read_package(shell)[0], 'road-scene')
        self.assertEqual(next(c for c in again['scene']['object']['children'][0]['children'] if c['uuid'] == 'villa1')['matrix'][12:15], [7, 8, 9])

    def test_compressed_snapshot_always_receives_a_portable_offline_decoder(self):
        html = export_html('compressed')
        _, state = HP.block(html, 'road-scene')
        state['scene']['images'] = [{'uuid': 'compressed-image', 'url': 'data:image/ktx2;base64,AAAA'}]
        html = HP.replace_block(html, 'road-scene', HP.script_json(state))
        project = self.link(html, 'compressed.html')
        _, libraries = HP.block(self.document(project['id']), 'road-libraries')
        self.assertGreater(len(libraries['textureTranscoderJS']), 100000)
        self.assertGreater(len(libraries['textureTranscoderWASM']), 500000)
        self.assertIn('Apache License', libraries['textureCodecLicense'])

    def test_layout_enhancement_values_are_accepted(self):
        p = self.link(export_html('enhance'), 'enhance.html')
        full = self.ok(self.client.get('/api/html-projects/' + p['id']))
        value = {'id': 'info', 'kind': 'panel', 'style': 'ivory', 'enter': 'right', 'anchor': 'top-right',
                 'css': {'padding': '0px 14px', 'whiteSpace': 'nowrap', 'alignItems': 'flex-start', 'lineHeight': '1.25', 'maxHeight': '72.5vh'}}
        saved = self.ok(self.client.post('/api/html-projects/' + p['id'], json={'revision': full['revision'], 'ui': {'info': value}}))
        self.assertEqual(saved['ui']['info']['enter'], 'right')
        bad = self.client.post('/api/html-projects/' + p['id'], json={'revision': saved['revision'], 'ui': {'info': {**value, 'enter': 'spin'}}})
        self.assertEqual(bad.status_code, 400)
        bad = self.client.post('/api/html-projects/' + p['id'], json={'revision': saved['revision'], 'ui': {'info': {**value, 'css': {'padding': '0 14px; color:red'}}}})
        self.assertEqual(bad.status_code, 400)


if __name__ == '__main__':
    unittest.main(verbosity=2)


class FolderExportTests(unittest.TestCase):
    """Folder exports (road-scene.html + ui/ + objects/) link, edit and commit as folders."""

    def make_package(self, folder):
        from app import html_package as PK
        state = {'format': 'road-agent-web', 'version': 1, 'exposure': 1,
                 'camera': {'position': [10, 10, 10], 'target': [0, 0, 0], 'fov': 45, 'near': .1, 'far': 1000},
                 'scene': {'metadata': {'version': 4.6, 'type': 'Object'},
                           'object': {'uuid': 'scene', 'type': 'Scene', 'children': [
                               {'uuid': 'world', 'type': 'Group', 'children': [
                                   {'uuid': f'villa{i}', 'type': 'Mesh', 'geometry': f'geo{i}', 'material': 'paint', 'matrix': [1,0,0,0,0,1,0,0,0,0,1,0,i*10,0,0,1]} for i in range(3)]}]},
                           'geometries': [{'uuid': f'geo{i}', 'type': 'BufferGeometry', 'data': {'attributes': {'position': {'itemSize': 3, 'type': 'Float32Array', 'array': [0,0,0, 1,0,0, 0,1,0], 'normalized': False}}}} for i in range(3)],
                           'materials': [{'uuid': 'paint', 'type': 'MeshStandardMaterial', 'roughness': .8}], 'textures': [], 'images': []},
                 'propertyImages': {'villa0': 'data:image/jpeg;base64,AAAA'}}
        runtime = '(async function viewerRuntime() {\n  const status = 1;\n})();'
        shell = ('<!doctype html><html><head><title>Road Agent · Web scene</title><link rel="stylesheet" href="ui/styles.css"></head><body>'
                 '<aside id="info"><h2>Info</h2></aside><footer>Footer</footer>'
                 '<script id="road-scene" type="application/json">{"format":"road-agent-web","scene":{"object":{"children":[]}}}</script>'
                 '<script id="road-libraries" type="application/json"></script>'
                 '<script src="ui/libraries.js"></script><script src="ui/package.js"></script></body></html>')
        (folder / 'ui').mkdir(parents=True)
        (folder / 'road-scene.html').write_text(shell, encoding='utf-8')
        (folder / 'ui/styles.css').write_text('body{margin:0}', encoding='utf-8')
        (folder / 'ui/libraries.js').write_text('window.__roadLibraries={"core":"// three"};', encoding='utf-8')
        (folder / 'ui/viewer.js').write_text(PK.VIEWER_PREFIX + runtime, encoding='utf-8')
        (folder / 'ui/package.js').write_text('window.__roadPackage={"selectableObjects":3};(function load(){})();', encoding='utf-8')
        template = shell.replace('<link rel="stylesheet" href="ui/styles.css">', '<style>body{margin:0}</style>').replace(
            '<script src="ui/libraries.js"></script><script src="ui/package.js"></script>', '<script>' + runtime + '</script>').replace(
            '<script id="road-libraries" type="application/json"></script>', '<script id="road-libraries" type="application/json">{"core":"// three"}</script>')
        PK.write_package(folder / 'road-scene.html', state, template, shell, backup=False)
        return state

    def test_folder_export_reads_back_whole_scene(self):
        from app import html_package as PK
        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp) / 'export'
            state = self.make_package(folder)
            self.assertTrue(PK.is_package((folder / 'road-scene.html').read_text(encoding='utf-8')))
            self.assertGreater(len(list((folder / 'objects').glob('*.js'))), 4, 'one file per resource, patch and detail')
            single, info = PK.read_package(folder / 'road-scene.html')
            _, read = HP.block(single, 'road-scene')
            world = read['scene']['object']['children'][0]
            self.assertEqual([c['uuid'] for c in world['children']], ['villa0', 'villa1', 'villa2'])
            self.assertEqual(sorted(g['uuid'] for g in read['scene']['geometries']), ['geo0', 'geo1', 'geo2'])
            self.assertEqual(read['propertyImages'], state['propertyImages'])
            self.assertNotIn('progressivePackage', read)
            self.assertIn('viewerRuntime', single); self.assertIn('<style>body{margin:0}</style>', single)
            self.assertEqual(HP.block(single, 'road-libraries')[1], {'core': '// three'})
            self.assertEqual(info['selectableObjects'], 3)
