"""Publishing the mobile page to the network folder: names, paths, links and the endpoints."""
import sys, tempfile, unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'road_texture'))
from app import web_publish as WP


class NameTests(unittest.TestCase):
    def test_project_names(self):
        self.assertEqual(WP.safe_name('  Building  A '), 'Building A')
        self.assertEqual(WP.safe_name('building.html'), 'building')
        self.assertEqual(WP.safe_name('Villa (2)'), 'Villa (2)')
        for bad in ['', 'a/b', '..\\x', '../x', 'CON', 'x' * 81, 'a:b', '.hidden']:
            with self.assertRaises(ValueError, msg=bad):
                WP.safe_name(bad)


class LinkTests(unittest.TestCase):
    mapped = staticmethod(lambda drive: {'S:': r'\\fileserver\projects'}.get(drive.upper()))

    def test_a_mapped_drive_becomes_its_network_path(self):
        self.assertEqual(WP.unc_of(r'S:\network\file\building.html', self.mapped), r'\\fileserver\projects\network\file\building.html')
        self.assertEqual(WP.unc_of(r'C:\local\building.html', self.mapped), r'C:\local\building.html')
        self.assertEqual(WP.unc_of(r'\\server\share\a.html', self.mapped), r'\\server\share\a.html')

    def test_file_links_every_computer_on_the_network_can_open(self):
        self.assertEqual(WP.file_url(r'S:\network\file\building.html', windows=True, resolver=self.mapped),
                         'file://fileserver/projects/network/file/building.html')
        self.assertEqual(WP.file_url(r'\\server\share\My Projects\villa (2).html', windows=True, resolver=self.mapped),
                         'file://server/share/My%20Projects/villa%20%282%29.html')
        self.assertEqual(WP.file_url(r'D:\exports\building.html', windows=True, resolver=lambda d: None),
                         'file:///D:/exports/building.html')
        self.assertEqual(WP.file_url('/mnt/share/building.html', windows=False), 'file:///mnt/share/building.html')

    def test_a_url_base_gives_web_links(self):
        self.assertEqual(WP.link_for(r'S:\x\building.html', 'building.html', 'http://192.168.1.20/file/'), 'http://192.168.1.20/file/building.html')
        self.assertEqual(WP.link_for(r'S:\x\my villa.html', 'my villa.html', 'http://h/f'), 'http://h/f/my%20villa.html')

    def test_the_path_is_written_the_way_the_folder_was_given(self):
        self.assertEqual(WP.target_path(r'S:\network\file', 'building.html', windows=False), r'S:\network\file\building.html')
        self.assertEqual(WP.target_path('/mnt/share', 'building.html', windows=False), '/mnt/share/building.html')


class EndpointTests(unittest.TestCase):
    def client(self, work, host='127.0.0.1'):
        from fastapi import FastAPI
        from fastapi.testclient import TestClient
        app = FastAPI()
        WP.register(app, work)
        return TestClient(app, client=(host, 50000))

    def test_save_the_folder_then_publish_a_page_into_it(self):
        with tempfile.TemporaryDirectory() as work, tempfile.TemporaryDirectory() as share:
            c = self.client(work)
            self.assertEqual(c.get('/api/web-publish/settings').json()['folder'], '')
            r = c.post('/api/web-publish', params={'name': 'building'}, content=b'<html>1</html>')
            self.assertEqual(r.status_code, 400)
            self.assertIn('network folder', r.json()['detail'])
            r = c.put('/api/web-publish/settings', json={'folder': share, 'url_base': ''})
            self.assertTrue(r.json()['exists'])
            r = c.post('/api/web-publish', params={'name': 'building'}, content=b'<html>1</html>')
            self.assertEqual(r.status_code, 200, r.text)
            info = r.json()
            self.assertEqual(Path(info['path']), Path(share) / 'building.html')
            self.assertEqual((Path(share) / 'building.html').read_bytes(), b'<html>1</html>')
            self.assertTrue(info['url'].startswith('file://') and info['url'].endswith('/building.html'))
            # the same name again replaces the page; nothing is left half written
            c.post('/api/web-publish', params={'name': 'building'}, content=b'<html>2</html>')
            self.assertEqual((Path(share) / 'building.html').read_bytes(), b'<html>2</html>')
            self.assertEqual(sorted(p.name for p in Path(share).iterdir()), ['building.html'])
            # a URL base: web links
            c.put('/api/web-publish/settings', json={'folder': share, 'url_base': 'http://192.168.1.20/file'})
            self.assertEqual(c.post('/api/web-publish', params={'name': 'villa'}, content=b'x').json()['url'], 'http://192.168.1.20/file/villa.html')

    def test_bad_names_missing_folders_and_other_computers_are_refused(self):
        with tempfile.TemporaryDirectory() as work, tempfile.TemporaryDirectory() as share:
            c = self.client(work)
            c.put('/api/web-publish/settings', json={'folder': share})
            self.assertEqual(c.post('/api/web-publish', params={'name': '../evil'}, content=b'x').status_code, 400)
            self.assertEqual(c.put('/api/web-publish/settings', json={'folder': share, 'url_base': 'ftp://x'}).status_code, 400)
            c.put('/api/web-publish/settings', json={'folder': str(Path(share) / 'missing')})
            r = c.post('/api/web-publish', params={'name': 'building'}, content=b'x')
            self.assertEqual(r.status_code, 400)
            self.assertIn('cannot be reached', r.json()['detail'])
            other = self.client(work, host='192.168.1.50')
            self.assertEqual(other.post('/api/web-publish', params={'name': 'building'}, content=b'x').status_code, 403)
            self.assertEqual(other.put('/api/web-publish/settings', json={'folder': share}).status_code, 403)
            self.assertEqual(list(Path(share).iterdir()), [])


if __name__ == '__main__':
    unittest.main()
