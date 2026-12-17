import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { register } from 'node:module';

const threeURL = new URL('../road_texture/ui/vendor/three/three.module.min.js', import.meta.url).href;
register(`data:text/javascript,export async function resolve(s,c,n){if(s==='three')return{url:${JSON.stringify(threeURL)},shortCircuit:true};return n(s,c);}`);

const { filterMaterialsForObject } = await import('../road_texture/ui/web-client-editor.js');

test('strict object scoping: object-linked materials only appear for their linked object', () => {
  const categories = [
    {
      category: 'Wood (Global)',
      variants: [
        { id: 'w1', name: 'Natural Oak', color: '#a87645' },
        { id: 'w2', name: 'Tower Exclusive Walnut', color: '#4d3221', linkedObjectIds: ['obj_tower'], linkedObjectNames: ['Tower A'] },
      ],
    },
    {
      category: 'Villa Marble (Linked Cat)',
      linkedObjectIds: ['obj_villa'],
      linkedObjectNames: ['Villa 1'],
      variants: [
        { id: 'm1', name: 'Calacatta Gold', color: '#f8fafc' },
      ],
    },
  ];

  // Selecting Tower A -> sees Global Oak + Tower Exclusive Walnut; does NOT see Villa Marble
  const towerMats = filterMaterialsForObject(categories, { objectId: 'obj_tower', copyId: 'c1', name: 'Tower A' });
  assert.equal(towerMats.length, 1);
  assert.equal(towerMats[0].variants.length, 2);
  assert.ok(towerMats[0].variants.some(v => v.name === 'Tower Exclusive Walnut'));

  // Selecting Villa 1 -> sees Global Oak + Villa Marble; does NOT see Tower Exclusive Walnut
  const villaMats = filterMaterialsForObject(categories, { objectId: 'obj_villa', copyId: 'c2', name: 'Villa 1' });
  assert.equal(villaMats.length, 2);
  assert.equal(villaMats[0].variants.length, 1);
  assert.equal(villaMats[0].variants[0].name, 'Natural Oak');
  assert.equal(villaMats[1].category, 'Villa Marble (Linked Cat)');

  // Selecting unrelated Bench -> sees ONLY Natural Oak
  const benchMats = filterMaterialsForObject(categories, { objectId: 'obj_bench', copyId: 'c3', name: 'Park Bench' });
  assert.equal(benchMats.length, 1);
  assert.equal(benchMats[0].variants.length, 1);
  assert.equal(benchMats[0].variants[0].name, 'Natural Oak');

  // With no object selected -> object-linked categories & variants stay hidden
  const noneMats = filterMaterialsForObject(categories, null);
  assert.equal(noneMats.length, 1);
  assert.equal(noneMats[0].variants.length, 1);
});

test('HTML export markup exposes Normal View Edit Objects Apply/Cancel and Play Simulation Left Panel', () => {
  const htmlSrc = fs.readFileSync(new URL('../road_texture/ui/web-export.js', import.meta.url), 'utf8');
  assert.match(htmlSrc, /id="ceEditMatMode">\s*Edit Objects/);
  assert.match(htmlSrc, /id="ceMatApplyBtn"/);
  assert.match(htmlSrc, /id="ceMatCancelBtn"/);
  assert.match(htmlSrc, /id="simMaterialPanel"/);
  assert.match(htmlSrc, /id="simMatApplyBtn"/);
  assert.match(htmlSrc, /id="simMatCancelBtn"/);
  assert.match(htmlSrc, /id="simCrosshair"/);
  assert.match(htmlSrc, /#simMaterialPanel\.open/);
});
