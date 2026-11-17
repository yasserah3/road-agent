import test from 'node:test';
import assert from 'node:assert/strict';
import {addRun, addRoomRect, eraseAlong, eraseInside, eraseSpan, snapRun, isRun} from '../road_texture/ui/wall-graph.js';
import {createStorey, entityId} from '../road_texture/ui/building-model.js';
import {roomPlan} from '../road_texture/ui/plan-model.js';

const o = {thickness: .2};
const runs = s => (s.workshop || []).filter(isRun);

test('runs snap to eight directions and land on the grid', () => {
  assert.deepEqual(snapRun({x: 0, z: 0}, {x: 3.1, z: .4}).end, {x: 3, z: 0});
  const d = snapRun({x: 0, z: 0}, {x: 3.1, z: 2.7});
  assert.deepEqual(d.end, {x: 3, z: 3}); assert.equal(d.angle, 45);
});

test('runs that close a loop become a room; open runs stay runs', () => {
  let s = createStorey('floor', 3);
  for (const [a, b] of [[[0, 0], [4, 0]], [[4, 0], [4, 3]], [[4, 3], [0, 3]]]) s = addRun(s, {x: a[0], z: a[1]}, {x: b[0], z: b[1]}, o).storey;
  assert.equal(s.rooms.length, 0); assert.equal(runs(s).length, 3);
  const r = addRun(s, {x: 0, z: 3}, {x: 0, z: 0}, o);
  assert.equal(r.storey.rooms.length, 1); assert.equal(r.storey.walls.length, 4); assert.equal(runs(r.storey).length, 0);
  roomPlan(r.storey);
});

test('a wall across a room splits it, keeping the old room, its doors and its wall ids', () => {
  const s = addRoomRect(createStorey('floor', 3), {x0: 0, x1: 8, z0: 0, z1: 5}, o).storey, room = s.rooms[0].id;
  const front = s.walls.find(w => Math.abs(w.start.z) < 1e-6 && Math.abs(w.end.z) < 1e-6);
  const door = {id: entityId('op'), wall_id: front.id, kind: 'door', offset_m: 1, width_m: 1, height_m: 2.1, sill_m: 0, facing: 'left', asset_id: null};
  s.openings.push(door);
  const r = addRun(s, {x: 4, z: 0}, {x: 4, z: 5}, o);
  assert.equal(r.storey.rooms.length, 2); assert.ok(r.storey.rooms.some(x => x.id === room), 'the old room keeps its identity');
  assert.equal(r.storey.openings.length, 1, 'the door rides its wall'); assert.equal(r.removed.openings, 0);
  // Joining them again: Ctrl + drag across the dividing wall.
  const j = eraseAlong(r.storey, {x: 3, z: 2}, {x: 5, z: 2}, o);
  assert.equal(j.storey.rooms.length, 1); assert.equal(j.storey.openings.length, 1);
});

test('separate buildings, diagonal runs, erasing a stretch and a rectangle', () => {
  let s = addRoomRect(createStorey('floor', 3), {x0: 0, x1: 4, z0: 0, z1: 4}, o).storey;
  s = addRoomRect(s, {x0: 10, x1: 14, z0: 0, z1: 4}, o).storey;
  assert.equal(s.rooms.length, 2, 'two detached rooms on one floor'); roomPlan(s);
  s = addRun(s, {x: 4, z: 4}, {x: 6, z: 6}, o).storey;
  assert.equal(runs(s).length, 1, 'a 45° run');
  const span = eraseSpan(s, {x: 1, z: 0}, {x: 3, z: 0}, o);
  assert.equal(span.storey.rooms.length, 1, 'opening a wall opens the room');
  assert.ok(runs(span.storey).some(w => Math.abs(w.points[0].z) < 1e-6 && Math.abs(w.points[1].z) < 1e-6 && Math.abs(Math.abs(w.points[1].x - w.points[0].x) - 1) < 1e-6), 'the rest of the wall stays');
  const box = eraseInside(span.storey, {x0: 9, x1: 15, z0: -1, z1: 5}, o);
  assert.equal(box.storey.rooms.length, 0);
  assert.throws(() => eraseInside(box.storey, {x0: 50, x1: 60, z0: 50, z1: 60}, o), /No walls/);
});

test('rooms move, turn, copy and delete as whole things, with their doors', async () => {
  const {transformRoom, copyRoom, deleteRoomWalls} = await import('../road_texture/ui/wall-graph.js');
  let s = addRoomRect(createStorey('floor', 3), {x0: 0, x1: 4, z0: 0, z1: 3}, o).storey;
  s = addRoomRect(s, {x0: 4, x1: 8, z0: 0, z1: 3}, o).storey;
  const [left] = s.rooms.filter(r => r.name === 'Room 1'), front = s.walls.find(w => Math.abs(w.start.z) < 1e-6 && Math.abs(w.end.z) < 1e-6 && Math.max(w.start.x, w.end.x) <= 4 + 1e-6);
  s.openings.push({id: entityId('op'), wall_id: front.id, kind: 'door', offset_m: 1, width_m: 1, height_m: 2.1, sill_m: 0, facing: 'left', asset_id: null});
  s.rooms.find(r => r.id === left.id).materials = {floor: 'oak', ceiling: null};
  const moved = transformRoom(s, left.id, {dx: -6, dz: 0}, o).storey;
  const m = moved.rooms.find(r => r.id === left.id);
  assert.ok(m && m.materials.floor === 'oak', 'the moved room keeps its id and floor finish');
  assert.equal(moved.rooms.length, 2); assert.equal(moved.openings.length, 1, 'its door goes with it');
  const door = moved.openings[0], host = moved.walls.find(w => w.id === door.wall_id);
  assert.ok(Math.max(host.start.x, host.end.x) <= -2 + 1e-6, 'the door sits on the moved wall');
  const turned = transformRoom(moved, left.id, {turn: 1}, o).storey;
  assert.equal(turned.rooms.length, 2); assert.equal(turned.openings.length, 1);
  const copied = copyRoom(turned, left.id, {dx: 0, dz: 8}, o);
  assert.equal(copied.storey.rooms.length, 3); assert.equal(copied.storey.openings.length, 2, 'the copy gets its own door');
  assert.ok(copied.room_id && copied.storey.rooms.find(r => r.id === copied.room_id).materials.floor === 'oak');
  const gone = deleteRoomWalls(copied.storey, copied.room_id, o).storey;
  assert.equal(gone.rooms.length, 2); assert.equal(gone.openings.length, 1);
  roomPlan(gone);
});
