import test from 'node:test';
import assert from 'node:assert/strict';
import {parkPlan, parkLayout, inPoly, distLine, area, inset, parkingPlan} from '../road_texture/ui/site-layouts.js';

const outline = [[0, 0], [80, 4], [76, 60], [4, 56]];
const plants = [{id: 'oak', w: 6, d: 6, h: 10}, {id: 'birch', w: 4, d: 4, h: 8}, {id: 'bush', w: 1.6, d: 1.6, h: 1.4}];
const tooClose = items => items.some((a, i) => items.slice(i + 1).some(b => Math.hypot(a.x - b.x, a.y - b.y) < 0.5));

for (const style of ['park', 'garden', 'woodland']) {
  test(`${style}: plants inside the outline, off the paths, not on top of each other`, () => {
    const plan = parkPlan(outline, {style, path: 2.5, seed: 3});
    assert.ok(plan.paths.length >= 1);
    const items = parkLayout(outline, plants, {style, density: 0.6, seed: 3, path: 2.5, ...plan});
    assert.ok(items.length > 10, `${items.length} plants`);
    for (const it of items) {
      assert.ok(inPoly([it.x, it.y], outline), 'inside');
      for (const l of plan.paths) assert.ok(distLine([it.x, it.y], l) >= 1.25, 'off the path');
      assert.ok(plants.some(p => p.id === it.object));
    }
    assert.ok(!tooClose(items));
  });
}

test('the same seed gives the same layout; density adds plants', () => {
  const plan = parkPlan(outline, {style: 'park', seed: 1});
  const a = parkLayout(outline, plants, {style: 'park', density: 0.3, seed: 9, ...plan});
  const b = parkLayout(outline, plants, {style: 'park', density: 0.3, seed: 9, ...plan});
  assert.deepEqual(a, b);
  const more = parkLayout(outline, plants, {style: 'park', density: 0.9, seed: 9, ...plan});
  assert.ok(more.length > a.length, `${more.length} > ${a.length}`);
});

test('a garden is formal: trees and hedges square to the plan, beds in its quarters', () => {
  const plan = parkPlan(outline, {style: 'garden', seed: 2});
  assert.equal(plan.beds.length, 4);
  for (const b of plan.beds) assert.ok(b.every(p => inPoly(p, outline)));
  const items = parkLayout(outline, plants, {style: 'garden', density: 0.5, seed: 2, ...plan});
  assert.ok(items.every(it => it.a === 0 && it.s === 1));
  assert.ok(items.some(it => plan.beds.some(b => inPoly([it.x, it.y], b))), 'plants in the beds');
});

test('one plant only: still a layout', () => {
  const plan = parkPlan(outline, {style: 'park', seed: 4});
  const items = parkLayout(outline, [{id: 'tree', w: 5, d: 5, h: 9}], {style: 'park', seed: 4, ...plan});
  assert.ok(items.length > 5 && items.every(it => it.object === 'tree'));
});

test('inset keeps a shape inside and smaller', () => {
  const r = inset(outline, 5);
  assert.ok(r.every(p => inPoly(p, outline)));
  assert.ok(Math.abs(area(r)) < Math.abs(area(outline)));
});

test("the map's parking plan matches the server's (app/site_assets.py parking_plan)", () => {
  // the same bay counts as tests/site_assets_test.py and the server's plan
  assert.equal(parkingPlan(40, 30).bays, 39);
  assert.equal(parkingPlan(20, 60).bays, 40);
  assert.equal(parkingPlan(100, 94).bays, 385);
  assert.equal(parkingPlan(12, 10).bays, 0);
  const tall = parkingPlan(20, 60);
  assert.ok(tall.lines.every(r => r[1] - r[0] > r[3] - r[2]), 'a tall lot: rows along its length, the lines between bays across it');
});
