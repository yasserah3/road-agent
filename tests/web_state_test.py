import json
import re
import sys
import tempfile
import unittest
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'road_texture'))
from app import web_state as WS,html_projects as HP


class WebStateTests(unittest.TestCase):
    def state(self):
        image='data:image/png;base64,'+'ABCD'*30000
        return {'format':'road-agent-web','version':1,'scene':{'object':{'children':[]}},'values':list(range(15000)),
                'floorImages':{'first':image,'second':image},'floorCatalog':{'villa':{'floors':[{'id':'one','name':'أرضي 😀'}]}}}

    def html(self,state):
        header,blocks=WS.pack(state)
        return '<html><body><button>Test</button><script id="road-scene" type="application/json">'+header+'</script>'+blocks+'<script id="road-libraries">{}</script></body></html>'

    def test_python_roundtrip_and_stripped_payload_on_replacement(self):
        state=self.state();html=self.html(state)
        self.assertEqual(HP.block(html,'road-scene')[1],state)
        cleared=HP.replace_block(html,'road-scene','{}')
        self.assertNotIn('road-payload-',cleared)
        self.assertEqual(HP.block(cleared,'road-scene')[1],{})
        self.assertLess(len(html),100000)

    def test_missing_and_corrupt_payload_are_rejected(self):
        html=self.html(self.state())
        with self.assertRaisesRegex(ValueError,'incomplete'):HP.block(WS.PAYLOAD_PATTERN.sub('',html),'road-scene')
        broken=WS.PAYLOAD_PATTERN.sub(lambda m:m[0].replace(m[2],'broken'),html,count=1)
        with self.assertRaises(ValueError):HP.block(broken,'road-scene')

    def test_project_link_edit_and_relink_keep_compressed_format_and_floor_assets(self):
        with tempfile.TemporaryDirectory() as folder:
            store=HP.ProjectStore(Path(folder),ROOT/'road_texture/ui')
            state=self.state();p=store.create(self.html(state),'Compressed scene','http://localhost',kind='copy')
            self.assertTrue(p['packed_state']);self.assertEqual(p['state'],state)
            document=store.document(p);self.assertIn('road-payload-',document)
            self.assertEqual(HP.block(document,'road-scene')[1],state)
            self.assertNotIn('road-payload-',(store.path(p)/'template.html').read_text())
            again=store.create(document,'Compressed scene','http://localhost',kind='copy')
            self.assertEqual(again['id'],p['id']);self.assertTrue(again['reused'])
            state['floorCatalog']['villa']['floors'][0]['name']='Renamed floor'
            p['state']=state;updated=store.document(p)
            self.assertEqual(HP.block(updated,'road-scene')[1]['floorCatalog']['villa']['floors'][0]['name'],'Renamed floor')

    def test_javascript_payload_matches_expected_state(self):
        fixture=ROOT/'.dev-workspace/web-state/records.html'
        if not fixture.exists():self.skipTest('Run node --test tests/web-state.test.mjs for the cross-language fixture.')
        expected=json.loads(fixture.with_name('expected.json').read_text())
        self.assertEqual(HP.block(fixture.read_text(),'road-scene')[1],expected)
