import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {buildNetwork, prepareStreets, createSimulation, createController, clearance, createTraffic, makePath, pointAt, DEFAULTS, normaliseSettings} from '../road_texture/ui/traffic.js';

const line = (a, b, step = 2) => { const n = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step) + 1); return Array.from({length: n}, (_, i) => [a[0] + (b[0] - a[0]) * i / (n - 1), 0, a[1] + (b[1] - a[1]) * i / (n - 1)]); };
// Like the Generate tab: a highway drawn as ONE centreline straight through the junction, side
// streets ending at its edge.
const highwayCross = [
  {id: 'hw', pts: line([-120, 0], [120, 0]), width_m: 24, lanes: [3, 3]},
  {id: 'n', pts: line([0, 14], [0, 120]), width_m: 10, lanes: [1, 1]},
  {id: 's', pts: line([0, -14], [0, -120]), width_m: 10, lanes: [1, 1]},
];
const cross = [
  {id: 'e', pts: line([8, 0], [90, 0]), width_m: 14, lanes: [2, 2]}, {id: 'w', pts: line([-8, 0], [-90, 0]), width_m: 14, lanes: [2, 2]},
  {id: 'n', pts: line([0, 8], [0, 90]), width_m: 8, lanes: [1, 1]}, {id: 's', pts: line([0, -8], [0, -90]), width_m: 8, lanes: [1, 1]},
];

test('a road running through a junction is split there, so side roads meet it instead of dead-ending', () => {
  const prepared = prepareStreets(highwayCross);
  assert.equal(prepared.filter(s => s.id.startsWith('hw')).length, 2, 'the highway is cut at the junction');
  const net = buildNetwork(highwayCross), j = net.junctions.find(x => x.real);
  assert.ok(j && j.approaches.length === 4, 'one 4-way junction');
  assert.ok(!net.connectors.some(c => c.junction === j && c.turn === 'uturn'), 'no U-turns at a junction');
  for (const l of net.lanes.filter(l => l.to === j)) assert.ok(l.next.length, 'every lane has a way on: ' + l.id);
});

test('a road drawn whole and in pieces is kept once (the pieces that end at junctions)', () => {
  const pieces = [{id: 'p1', pts: line([-100, 0], [-10, 0]), width_m: 20, lanes: [3, 3]}, {id: 'p2', pts: line([10, 0], [100, 0]), width_m: 20, lanes: [3, 3]}];
  const prepared = prepareStreets([{id: 'whole', pts: line([-100, 0], [100, 0]), width_m: 20, lanes: [3, 3]}, ...pieces, {id: 'side', pts: line([0, 12], [0, 80]), width_m: 8, lanes: [1, 1]}]);
  assert.ok(!prepared.some(s => s.id === 'whole'), 'the duplicate whole road is dropped');
  assert.deepEqual(prepared.filter(s => s.id.startsWith('p')).map(s => s.id).sort(), ['p1', 'p2']);
  // The shape the Generate tab gives: highway pieces ending at the junction's edge, the same
  // highway again as one whole centreline, and side streets ending at the highway's edge.
  const generated = [{id: '900001', pts: line([-150, 0], [150, 0]), width_m: 24, lanes: [4, 4]},
    {id: '1', pts: line([-150, 0], [-6, 0]), width_m: 24, lanes: [4, 4]}, {id: '2', pts: line([6, 0], [150, 0]), width_m: 24, lanes: [4, 4]},
    {id: '3', pts: line([0, 13], [0, 120]), width_m: 10, lanes: [1, 1]}, {id: '4', pts: line([0, -13], [0, -120]), width_m: 10, lanes: [1, 1]}];
  const net = buildNetwork(generated), real = net.junctions.filter(j => j.real);
  assert.equal(real.length, 1); assert.equal(real[0].approaches.length, 4); assert.equal(net.lanes.length, 20, '8 + 8 highway lanes and 2 + 2 side-street lanes, none doubled');
  const sim = createSimulation(net, {cars: 40, people: 0, seed: 9}); sim.populate();
  let through = 0;
  for (let i = 0; i < 180 * 20; i++) { const before = new Map(sim.cars.map(c => [c, c.seg])); sim.step(1 / 20); for (const c of sim.cars) if (before.get(c)?.kind === 'connector' && c.seg.kind === 'lane') through++; }
  assert.ok(through > 40, 'cars get past the junction: ' + through);
  // A bridge crosses without a junction.
  const bridge = buildNetwork([{id: 'low', pts: line([-80, 0], [80, 0]), width_m: 10, lanes: [1, 1]}, {id: 'high', pts: line([0, -80], [0, 80]).map(p => [p[0], 6, p[2]]), width_m: 10, lanes: [1, 1]}]);
  assert.equal(bridge.junctions.filter(j => j.real).length, 0);
});

test('lane rules: left turns from the left lane, right turns from the right lane, straight keeps the lane, T-junctions use every lane', () => {
  const net = buildNetwork(cross), j = net.junctions.find(x => x.real);
  for (const c of net.connectors.filter(c => c.junction === j)) {
    if (c.turn === 'left') { assert.equal(c.from.index, 0); assert.equal(c.to.index, 0); }
    if (c.turn === 'right') { assert.equal(c.from.index, c.from.count - 1); assert.equal(c.to.index, c.to.count - 1); }
    if (c.turn === 'straight') assert.equal(c.to.index, Math.min(c.from.index, c.to.count - 1));
  }
  // Right-hand traffic: driving east, the lanes are on the +Z side.
  assert.ok(pointAt(net.lanes.find(l => l.id === 'e:f0').path, 20).p[2] > 0);
  const tee = buildNetwork([cross[0], cross[1], cross[2]]), tj = tee.junctions.find(x => x.real);
  for (const l of tee.lanes.filter(l => l.to === tj)) assert.ok(l.next.length, 'no lane is left without a turn at a T: ' + l.id);
  // No U-turns anywhere: at an open road end cars drive out and new ones drive in.
  const road = buildNetwork([{id: 'a', pts: line([0, 0], [80, 0]), width_m: 7, lanes: [1, 1]}]);
  assert.equal(road.connectors.length, 0);
  const sim = createSimulation(road, {cars: 4, people: 0, seed: 2}); sim.populate();
  for (let i = 0; i < 1200; i++) sim.step(1 / 20);
  assert.equal(sim.cars.length, 4); assert.ok(sim.cars.every(c => Number.isFinite(c.s) && c.s <= c.seg.path.length) && sim.cars.some(c => c.v > 3), 'cars keep arriving and driving');
});

test('lights go green, yellow, all red, then the next road, with ITE yellow and all-red times', () => {
  const net = buildNetwork(cross), j = net.junctions.find(x => x.signal), settings = normaliseSettings({timing: 'fixed', green_s: 10, plan: 'split'});
  const c = createController(j, settings), {yellow, allred} = clearance(j, settings);
  assert.ok(yellow >= 3 && yellow <= 6 && allred >= 1 && allred <= 4);
  const v = 50 / 3.6; assert.equal(yellow, Math.round((1 + v / 6.1) * 10) / 10);
  const seen = [], greenFor = () => j.approaches.filter(ap => c.state(ap) === 'green').map(ap => ap.key).join();
  let last = '';
  for (let t = 0; t < 4 * (10 + yellow + allred) + 1; t += .1) { c.step(.1); const now = c.stage + ':' + c.phase; if (now !== last) { seen.push(c.stage); last = now; } }
  assert.deepEqual(seen.slice(0, 7), ['green', 'yellow', 'allred', 'green', 'yellow', 'allred', 'green']);
  assert.ok(seen.filter(s => s === 'green').length >= 4, 'every road gets its green');
  assert.ok(greenFor().split(',').length <= 1, 'each road in turn: one road green at a time');
  // Opposite roads together: the east and west roads are green at once.
  const paired = createController(j, normaliseSettings({plan: 'paired', timing: 'fixed'}));
  const ew = j.approaches.filter(ap => Math.abs(ap.dir[0]) > .9);
  for (let i = 0; i < 400 && !ew.every(ap => paired.state(ap) === 'green'); i++) paired.step(.1);
  assert.ok(ew.every(ap => paired.state(ap) === 'green'));
});

test('five minutes of traffic: nobody enters on red, cars keep getting through, nobody stays stuck', () => {
  for (const plan of ['split', 'paired']) {
    const net = buildNetwork(highwayCross), sim = createSimulation(net, {cars: 45, people: 10, seed: 4, plan, speed_kmh: 50}), j = net.junctions.find(x => x.signal);
    sim.populate();
    let entered = 0, onRed = 0, rightOnRed = 0, maxWait = 0;
    const waits = new Map(), crossedOn = new Map(), front = car => car.seg.path.length - car.s - car.length / 2;
    for (let i = 0; i < 300 * 20; i++) {
      const before = new Map(sim.cars.map(c => [c, {seg: c.seg, front: c.seg.kind === 'lane' ? front(c) : 0, light: c.seg.kind === 'lane' && c.seg.to === j ? sim.light(j, c.seg.approach) : null}]));
      sim.step(1 / 20);
      for (const car of sim.cars) {
        const b = before.get(car), was = b?.seg;
        // The light a car had when its front bumper crossed the stop line (its way into the junction).
        if (was === car.seg && b.light && b.front > 0 && front(car) <= 0) crossedOn.set(car, b.light);
        if (was?.kind === 'lane' && car.seg.kind === 'connector' && car.seg.junction === j) {
          entered++;
          const light = crossedOn.get(car) || b.light; crossedOn.delete(car);
          if (light === 'red') { if (car.seg.turn === 'right') rightOnRed++; else onRed++; }
        }
        const w = car.v < .2 ? (waits.get(car) || 0) + 1 / 20 : 0; waits.set(car, w); maxWait = Math.max(maxWait, w);
      }
      for (const seg of net.lanes) { const cs = seg.cars.slice().sort((a, b) => a.s - b.s); for (let k = 1; k < cs.length; k++) assert.ok(cs[k].s - cs[k - 1].s > (cs[k].length + cs[k - 1].length) / 2 - .5, 'no overlap on ' + seg.id); }
    }
    assert.equal(onRed, 0, plan + ': nobody enters on red (except turning right after stopping)');
    assert.ok(entered > 60, plan + ': traffic flows through the junction (' + entered + ' cars)');
    // At worst a car waits about one full cycle (every other road's maximum green, yellow and all red).
    const {yellow, allred} = clearance(j, sim.settings), phases = j.phases[plan].length, cycle = phases * (sim.settings.max_green_s + yellow + allred);
    assert.ok(maxWait < cycle + 15, plan + ': nobody waits longer than a cycle (' + maxWait.toFixed(0) + ' s of ' + cycle.toFixed(0) + ' s)');
    assert.ok(!net.connectors.some(c => c.turn === 'uturn'));
  }
});

test('placing by hand, instanced drawing, lane arrows, and older saved options', () => {
  assert.equal(normaliseSettings({signals: false}).lights, 'none');
  const scene = new THREE.Scene(), traffic = createTraffic(THREE, {scene, settings: {enabled: true, cars: 10, people: 6, show_lanes: true}});
  traffic.setNetwork(cross);
  const car = traffic.place('car', [30, 0, 3], 'bus'), person = traffic.place('person', [20, 0, 9], 'child');
  assert.ok(car?.placed && car.type === 'bus'); assert.ok(person?.placed);
  assert.equal(traffic.place('car', [500, 0, 500]), null);
  for (let i = 0; i < 30; i++) traffic.update(1 / 30);
  const [info] = traffic.signals();
  assert.equal(info.approaches.length, 4); assert.ok(info.approaches.every(a => /^from the /.test(a.name))); assert.match(info.now, /Green|Yellow|All red/);
  traffic.setSettings({lights: 'none'}); assert.equal(traffic.stats().signals, 0); assert.match(traffic.signals()[0].now, /give way/);
  assert.ok(traffic.root.getObjectByName('Traffic lanes'));
  traffic.dispose(); assert.equal(scene.children.length, 0);
  assert.ok(makePath([[0, 0, 0], [3, 0, 4]]).length === 5); assert.equal(DEFAULTS.plan, 'paired');
});

test('short drawn roads still make a proper junction with cars on every road', () => {
  // A short main road with a side road meeting its middle: three approaches, never both ends of one road in a junction.
  const net = buildNetwork([{id: 'main', pts: line([-30, 0], [30, 0]), width_m: 14, lanes: [2, 2]}, {id: 'side', pts: line([0, 6], [0, 30]), width_m: 8, lanes: [1, 1]}]);
  const real = net.junctions.filter(j => j.real);
  assert.equal(real.length, 1); assert.equal(real[0].approaches.length, 3);
  for (const j of net.junctions) { const roads = j.members.map(e => e.street); assert.equal(new Set(roads).size, roads.length, 'one end per road: ' + j.id); }
  const sim = createSimulation(net, {cars: 12, people: 0, seed: 3}); sim.populate();
  assert.ok(sim.cars.length >= 6, 'cars fit on short roads: ' + sim.cars.length);
  let through = 0;
  for (let i = 0; i < 120 * 20; i++) { const before = new Map(sim.cars.map(c => [c, c.seg])); sim.step(1 / 20); for (const c of sim.cars) if (before.get(c)?.kind === 'connector' && c.seg.kind === 'lane') through++; }
  assert.ok(through > 10, 'cars cross the junction: ' + through);
});
