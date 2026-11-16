import assert from 'node:assert/strict';
import test from 'node:test';
import {uploadModel} from '../road_texture/ui/model-upload.js';
import {filterSceneLayers} from '../road_texture/ui/scene-layer-window.js';

test('chunk uploader resumes a committed chunk after a lost response', async () => {
 const file = new Blob(['abcdefghijkl']);file.name = 'scene.glb';
 let offset = 0, lost = false;const progress = [], writes = [];
 const request = async (url, options) => {
  if (url === '/api/model-uploads') return {id: 'upload', chunk_bytes: 4};
  if (!options) return {offset};
  const start = Number(new URL(url, 'http://localhost').searchParams.get('offset'));
  assert.equal(start, offset);writes.push(await options.body.text());offset += options.body.size;
  if (!lost) {lost = true;throw new Error('lost response');}
  return {offset};
 };
 assert.equal(await uploadModel(file, p => progress.push(p), request), 'upload');
 assert.deepEqual(writes, ['abcd', 'efgh', 'ijkl']);assert.equal(progress.at(-1), 1);
});

test('layer search combines words and type filter without mutating scene order', () => {
 const layers = [{id: '1', name: 'Villa North', role: 'building'}, {id: '2', name: 'North road', role: 'street'}, {id: '3', name: 'Villa South', role: 'building'}];
 assert.deepEqual(filterSceneLayers(layers, 'NORTH building').map(l => l.id), ['1']);
 assert.deepEqual(filterSceneLayers(layers, 'north', 'street').map(l => l.id), ['2']);
 assert.deepEqual(filterSceneLayers(layers, '', 'building').map(l => l.id), ['1', '3']);
 assert.deepEqual(layers.map(l => l.id), ['1', '2', '3']);
});
