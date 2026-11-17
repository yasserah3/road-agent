import test from 'node:test';
import assert from 'node:assert/strict';
import {generateStorey, rectOutline, cleanOutline, insetOutline, unitList} from '../road_texture/ui/apartment-generator.js';
import {createBuilding} from '../road_texture/ui/building-model.js';
import {rectangleRoom, buildingBoxes} from '../road_texture/ui/room-geometry.js';
import {roomPlan} from '../road_texture/ui/plan-model.js';
import {featureBoxes} from '../road_texture/ui/feature-model.js';

const SHAPES = {
  rectangle: rectOutline({x: 0, z: 0, w: 24, l: 14}),
  L: [[0, 0], [30, 0], [30, 12], [14, 12], [14, 26], [0, 26]],
  U: [[0, 0], [36, 0], [36, 24], [26, 24], [26, 10], [10, 10], [10, 24], [0, 24]],
  narrow: rectOutline({x: 0, z: 0, w: 9, l: 20}),
};

test('every storey of rectangles, L and U shapes is a valid, editable plan for many seeds', () => {
  for (const [name, outline] of Object.entries(SHAPES)) for (let seed = 1; seed <= 12; seed++) {
    const ground = generateStorey('ground', outline, {seed}), core = ground.storey.generator.core;
    for (const {storey} of [ground, generateStorey('apartments', outline, {seed, core, number: 1}), generateStorey('roof', outline, {seed, core})]) {
      assert.doesNotThrow(() => { rectangleRoom(storey); featureBoxes(storey); }, `${name} ${seed} ${storey.generator.kind}`);
      assert.deepEqual(storey.generator.outline, cleanOutline(outline));
    }
  }
});

test('the same seed gives the same layout, and shops open to the front', () => {
  const a = generateStorey('ground', SHAPES.rectangle, {seed: 42}).storey, b = generateStorey('ground', SHAPES.rectangle, {seed: 42}).storey;
  assert.deepEqual(a.rooms.map(r => r.name), b.rooms.map(r => r.name));
  assert.deepEqual(a.openings.map(o => [o.kind, o.width_m, o.offset_m]), b.openings.map(o => [o.kind, o.width_m, o.offset_m]));
  const plan = roomPlan(a), front = Math.min(...a.walls.flatMap(w => [w.start.z, w.end.z]));
  const shops = plan.regions.filter(r => /^Shop \d+$/.test(r.room.name));
  assert.ok(shops.length >= 2);
  for (const shop of shops) {
    const frontWalls = shop.walls.filter(w => Math.abs(w.start.z - front) < 1e-6 && Math.abs(w.end.z - front) < 1e-6);
    const openings = a.openings.filter(o => frontWalls.some(w => w.id === o.wall_id));
    assert.ok(openings.some(o => o.kind === 'door'), shop.room.name + ' has a front door');
    assert.ok(openings.some(o => o.kind === 'window' && o.sill_m < .5), shop.room.name + ' has a shopfront');
  }
  assert.ok(a.rooms.some(r => /lobby/i.test(r.name)));
});

test('apartment floors have units with interior doors, windows and a stair hall above the lobby', () => {
  const ground = generateStorey('ground', SHAPES.L, {seed: 3}).storey, core = ground.generator.core;
  const {storey, units} = generateStorey('apartments', SHAPES.L, {seed: 3, core, number: 2});
  assert.ok(units.length >= 3); assert.ok(units.every(u => /^2\d\d$/.test(u.number)));
  const hall = roomPlan(storey).regions.find(r => r.room.name === 'Stair hall');
  assert.ok(hall); assert.ok(Math.abs(hall.bounds[0] - core.x0) < 1e-6 && Math.abs(hall.bounds[1] - core.x1) < 1e-6);
  assert.ok(storey.openings.filter(o => o.kind === 'window').length >= units.length * 2);
  assert.ok(storey.openings.filter(o => o.kind === 'door').length >= units.length);
  const model = createBuilding('Apartments', 'apartments'); model.storeys = [ground, storey];
  const list = unitList(model);
  assert.equal(list.length, units.length); assert.ok(list.every(u => u.floor === 1 && u.room_ids.length >= 1 && u.status === 'available'));
  assert.ok(buildingBoxes(model).length > 100);
});

test('the roof terrace has a parapet and rooftop items, and outlines must keep right angles', () => {
  const {storey} = generateStorey('roof', SHAPES.U, {seed: 9, core: {x0: 16, x1: 20}});
  assert.equal(storey.height_m, 1.2); assert.equal(storey.rooms.length, 1);
  assert.ok(storey.features.length >= 3 && storey.features.every(f => f.kind === 'column'));
  assert.throws(() => cleanOutline([[0, 0], [10, 0], [12, 8], [0, 8]]), /right angles/);
  assert.deepEqual(insetOutline(rectOutline({x: 0, z: 0, w: 10, l: 6}), .1), [[-4.9, -2.9], [4.9, -2.9], [4.9, 2.9], [-4.9, 2.9]]);
});
