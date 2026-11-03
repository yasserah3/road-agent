"""Selection metadata travels through the production placement and GLB writer."""
import json
import struct
from pathlib import Path
import unittest
import phase0_smoke as baseline


class WebSelectionApiTests(baseline.RestoredBaseline):
    def test_road_preview_has_distinct_safe_metadata_per_copy(self):
        raw=json.loads((Path(__file__).parent/'fixtures/roof-v2.json').read_text())
        response=self.client.post('/api/buildings',json=raw)
        self.assertEqual(response.status_code,200,response.text)
        bid=response.json()['id']
        response=self.client.post('/api/buildings/'+bid+'/road-preview',json={'count':2,'gap_m':4})
        self.assertEqual(response.status_code,200,response.text)
        result=response.json();data=self.client.get(result['url']).content
        gltf=json.loads(data[20:20+struct.unpack_from('<I',data,12)[0]])
        tagged=[node['extras']['road_object'] for node in gltf['nodes'] if 'road_object' in node.get('extras',{})]
        self.assertEqual(len(tagged),4)
        self.assertEqual(len({info['id'] for info in tagged}),4)
        self.assertTrue(all(info['kind']=='building' and info['building']==bid for info in tagged))
        self.assertTrue(all(info['storeys']==1 and info['rooms']==1 for info in tagged))
        self.assertTrue(all(len(info['size_m'])==3 and min(info['size_m'])>0 for info in tagged))
        self.assertTrue(all('private_path' not in info for info in tagged))
        # No road, kerb or plot gets an object identity by guessing its material/name.
        self.assertGreater(len(gltf['nodes']),len(tagged))


if __name__=='__main__':unittest.main(verbosity=2)
