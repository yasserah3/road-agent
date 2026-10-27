import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createBuilding, createStorey, setFootprint, rectOf, elevation, readBuilding, serializeBuilding, snapshot, restore, takeHistory, createSaveQueue } from '../road_texture/ui/building-model.js';

const tests = [];
test('undo skips focus-only snapshots and persistence revisions', () => {
  const b = sample(), before = snapshot(b, 0);
  b.storeys[0].footprint.rect.w = 18;
  const focusOnly = snapshot(b, 1);
  b.revision = 5;
  const history = [before, focusOnly];
  assert.deepEqual(takeHistory(history, b), before);
  assert.equal(takeHistory(history, b), null);
});
function test(name, run) { tests.push({ name, run }); }
function sample() {
  const building = createBuilding('Test block');
  building.storeys.push(createStorey('floor', 4), createStorey('floor', 3));
  setFootprint(building.storeys[0], { x: 0, z: 0, w: 16, l: 12 });
  return building;
}

test('identity is stable through footprint edits and distinct on copied footprints', () => {
  const b = sample(), original = b.storeys[0].footprint.id;
  setFootprint(b.storeys[0], { ...rectOf(b.storeys[0]), w: 18 });
  assert.equal(b.storeys[0].footprint.id, original);
  setFootprint(b.storeys[1], rectOf(b.storeys[0]));
  assert.notEqual(b.storeys[1].footprint.id, original);
  assert.notEqual(b.storeys[0].id, b.storeys[1].id);
  assert.equal(elevation(b.storeys, 1), 4);
});

test('whole-design history restores IDs, metadata and selection without reverting persistence revision', () => {
  const b = sample(); b.storeys[0].walls.push({ id: 'wall_test', start: { x: 0, z: 0 }, end: { x: 5, z: 0 } });
  const saved = snapshot(b, 0), id = b.storeys[0].id;
  b.name = 'Changed'; b.storeys.reverse(); b.revision = 7; b.object = '111111111111';
  const selected = restore(b, saved);
  assert.equal(b.name, 'Test block'); assert.equal(b.storeys[selected].id, id);
  assert.equal(b.storeys[0].walls[0].id, 'wall_test');
  assert.equal(b.revision, 7); assert.equal(b.object, '111111111111');
  assert.throws(() => restore(createBuilding(), saved), /another building/);
});

test('serialization is detached and contains only design data', () => {
  const b = sample(); b.migration_required = true; b.export_revision = 2;
  const saved = serializeBuilding(b); b.storeys[0].height_m = 9;
  assert.equal(saved.storeys[0].height_m, 4);
  assert.equal('levels' in saved, false);
  assert.equal('migration_required' in saved, false); assert.equal('export_revision' in saved, false);
});

test('future schemas and duplicate identities fail before editor use', () => {
  const b = sample(); assert.throws(() => readBuilding({ ...b, schema_version: 3 }), /Unsupported/);
  b.storeys[1].id = b.storeys[0].id; assert.throws(() => readBuilding(b), /duplicate/);
});

test('queued saves freeze design intent and advance revisions without replacing newer local edits', async () => {
  const b = sample(), requests = [];
  let release;
  const hold = new Promise(resolve => { release = resolve; });
  const queue = createSaveQueue(async payload => {
    requests.push(structuredClone(payload));
    if (requests.length === 1) await hold;
    return { ...payload, revision: payload.revision + 1 };
  });
  const first = queue.save(b); b.name = 'Second'; const second = queue.save(b); b.name = 'Latest unsent';
  release(); await Promise.all([first, second]);
  assert.deepEqual(requests.map(r => [r.id, r.revision, r.name]), [[b.id, 0, 'Test block'], [b.id, 1, 'Second']]);
  assert.equal(b.name, 'Latest unsent'); assert.equal(b.revision, 2);
});

test('conflicts preserve local intent and block further overwrites until reload', async () => {
  const b = sample(); let calls = 0;
  const queue = createSaveQueue(async () => { calls++; const e = new Error('conflict'); e.status = 409; throw e; });
  await assert.rejects(queue.save(b), /conflict/); await assert.rejects(queue.drain(), /conflict/);
  b.name = 'Still here'; await assert.rejects(queue.save(b), /Reload/);
  assert.equal(calls, 1); assert.equal(b.name, 'Still here'); assert.equal(b.revision, 0);
});

test('Python canonical fixtures round-trip in JavaScript without losing structural records', async () => {
  const fixture = JSON.parse(await readFile(new URL('./fixtures/building-v2.json', import.meta.url), 'utf8'));
  assert.deepEqual(serializeBuilding(readBuilding(fixture)), fixture);
});

for (const { name, run } of tests) { await run(); console.log('PASS', name); }
console.log(`${tests.length} model tests passed`);
