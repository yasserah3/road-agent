import test from 'node:test';
import assert from 'node:assert/strict';
const {walkStart, unitBoxColour, unitBoxLook, UNIT_BOX} = await import('../road_texture/ui/web-floors.js');
const {sanitizeProperties} = await import('../road_texture/ui/web-selection.js');

const square = {id: 'u1', rooms: [{points: [[0, 0], [4, 0], [4, 4], [0, 4]]}], bounds: [0, 0, 4, 4]};

test('a walkthrough starts at the pin, looking towards the middle of the unit', () => {
  const s = walkStart({...square, pins: [[1, 2]]});
  assert.deepEqual(s.point, [1, 2]); assert.deepEqual(s.look.map(v => Math.round(v * 1000) / 1000), [1, 0]);
  assert.deepEqual(walkStart(square, [3, 3]).point, [3, 3], 'the pin that was clicked');
  assert.deepEqual(walkStart({...square, pins: [[2, 2]]}).look, [0, -1], 'a pin in the middle looks ahead');
  assert.equal(walkStart(square), null, 'no pins: no pin start');
});

test('unit boxes are white when available and red when not, and glow when lit', () => {
  assert.equal(unitBoxColour({status: 'available'}), UNIT_BOX.available); assert.equal(UNIT_BOX.available, 0xffffff);
  assert.equal(unitBoxColour({status: 'unavailable'}), UNIT_BOX.unavailable); assert.equal(unitBoxColour({}), 0xffffff);
  const rest = unitBoxLook(0), lit = unitBoxLook(1);
  assert.ok(lit.fill > rest.fill * 2 && lit.edge > rest.edge, 'the box pointed at is brighter');
  assert.equal(unitBoxLook(0, 1234).fill, rest.fill, 'a resting box does not breathe');
});

test('the HTML export keeps the walkthrough pins of a unit', () => {
  const out = sanitizeProperties({units: [{id: 'a', floor: 1, pins: [[1, 2], [3, 'x'], [NaN, 1], [5, 6]]}]});
  assert.deepEqual(out.units[0].pins, [[1, 2], [5, 6]]);
  assert.equal(sanitizeProperties({units: [{id: 'b', floor: 1}]}).units[0].pins, undefined);
});

