import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {buildNetwork, createSimulation, signalState, createTraffic, makePath, pointAt, DEFAULTS} from '../road_texture/ui/traffic.js';

// A crossroads: four 60 m streets meeting at the origin, two lanes each way on the main road.
const line = (a, b, n = 31) => Array.from({length: n}, (_, i) => [a[0] + (b[0] - a[0]) * i / (n - 1), 0, a[1] + (b[1] - a[1]) * i / (n - 1)]);
const cross = [
  {id: 'e', pts: line([6, 0], [66, 0]), width_m: 12, lanes: [2, 2]}, {id: 'w', pts: line([-6, 0], [-66, 0]), width_m: 12, lanes: [2, 2]},
  {id: 'n', pts: line([0, 6], [0, 66]), width_m: 8, lanes: [1, 1]}, {id: 's', pts: line([0, -6], [0, -66]), width_m: 8, lanes: [1, 1]},
];

test('lanes are laid right-hand on both sides and joined by turns through the junction', () => {
  const net = buildNetwork(cross);
  assert.equal(net.lanes.length, 12);
  const centre = net.junctions.find(j => j.real);
  assert.ok(centre && centre.approaches.length === 4 && centre.signal, 'a signalled crossroads');
  // Driving east (+X) on street e, the lane is on the right: +Z side.
  const eastbound = net.lanes.find(l => l.id === 'e:f0'), mid = pointAt(eastbound.path, 20).p;
  assert.ok(mid[2] > 0, 'right-hand traffic: eastbound lanes on the +Z side');
  const westbound = net.lanes.find(l => l.id === 'e:b0');
  assert.ok(pointAt(westbound.path, 20).p[2] < 0);
  const turns = new Set(net.connectors.filter(c => c.junction === centre).map(c => c.turn));
  for (const t of ['straight', 'left', 'right']) assert.ok(turns.has(t), t);
  // Left turns only from the inner lane, right turns only from the outer lane.
  for (const c of net.connectors.filter(c => c.junction === centre)) {
    if (c.turn === 'left') assert.equal(c.from.index, 0);
    if (c.turn === 'right') assert.equal(c.from.index, c.from.count - 1);
  }
  assert.ok(net.walks.length === 8 && net.walks.some(w => w.links[0].length || w.links[1].length), 'sidewalks joined at corners');
});

test('signals alternate between the two axes with yellow and all-red between', () => {
  const net = buildNetwork(cross), j = net.junctions.find(x => x.signal), s = {...DEFAULTS, signals: true};
  j.signal.offset = 0;
  const ew = j.approaches.find(a => Math.abs(a.dir[0]) > .9), ns = j.approaches.find(a => Math.abs(a.dir[1]) > .9);
  assert.notEqual(ew.phase, ns.phase);
  const states = t => [signalState(j, ew, t, s), signalState(j, ns, t, s)];
  const first = ew.phase === 0 ? 0 : 1;
  const g = s.green_s, y = s.yellow_s, r = s.allred_s;
  assert.deepEqual(states(1), first === 0 ? ['green', 'red'] : ['red', 'green']);
  assert.deepEqual(states(g + 1), first === 0 ? ['yellow', 'red'] : ['red', 'yellow']);
  assert.deepEqual(states(g + y + .5), ['red', 'red']);
  assert.deepEqual(states(g + y + r + 1), first === 0 ? ['red', 'green'] : ['green', 'red']);
  assert.equal(signalState(j, ew, 3, {...s, signal_modes: {[j.id]: 'red'}}), 'red');
  assert.equal(signalState(j, ew, 3, {...s, signals: false}), 'none');
});

test('cars stop at red, keep their distance, never overlap and keep moving over time', () => {
  const net = buildNetwork(cross), sim = createSimulation(net, {cars: 40, people: 20, seed: 3, speed_kmh: 50});
  sim.populate();
  assert.equal(sim.cars.length, 40); assert.equal(sim.people.length, 20);
  let moved = 0, ranRed = 0;
  const j = net.junctions.find(x => x.signal);
  for (let i = 0; i < 1800; i++) {
    const before = new Map(sim.cars.map(c => [c, c.seg]));
    sim.step(1 / 20);
    for (const c of sim.cars) {
      const was = before.get(c);
      if (was.kind === 'lane' && c.seg.kind === 'connector' && c.seg.junction === j) {
        const state = signalState(j, was.approach, sim.time, sim.settings);
        if (state === 'red') ranRed++;
      }
    }
    for (const seg of [...net.lanes, ...net.connectors]) {
      const cars = seg.cars.slice().sort((a, b) => a.s - b.s);
      for (let k = 1; k < cars.length; k++) assert.ok(cars[k].s - cars[k - 1].s > (cars[k].length + cars[k - 1].length) / 2 - .5, 'no overlap on ' + seg.id);
    }
  }
  for (const c of sim.cars) if (c.v > .5) moved++;
  assert.equal(ranRed, 0, 'nobody enters the junction on red');
  assert.ok(moved > 5, 'traffic keeps flowing');
});

test('placing by hand snaps to the nearest lane or sidewalk, and the scene draws with instancing', () => {
  const scene = new THREE.Scene(), traffic = createTraffic(THREE, {scene, settings: {enabled: true, cars: 10, people: 6, show_lanes: true}});
  traffic.setNetwork(cross);
  const car = traffic.place('car', [30, 0, 3], 'bus'), person = traffic.place('person', [20, 0, 9], 'child');
  assert.ok(car?.placed && car.type === 'bus'); assert.ok(person?.placed);
  assert.equal(traffic.place('car', [500, 0, 500]), null, 'too far from any road');
  for (let i = 0; i < 30; i++) traffic.update(1 / 30);
  const stats = traffic.stats();
  assert.equal(stats.signals, 1); assert.equal(stats.cars, 11); assert.equal(stats.people, 7);
  const instanced = []; traffic.root.traverse(n => { if (n.isInstancedMesh) instanced.push(n); });
  assert.ok(instanced.some(m => m.count > 0)); assert.ok(traffic.root.getObjectByName('Traffic lanes'), 'lane arrows shown');
  traffic.setSettings({show_lanes: false}); assert.ok(!traffic.root.getObjectByName('Traffic lanes'));
  traffic.dispose(); assert.equal(scene.children.length, 0);
});

test('a single street without junctions still works: cars turn round at the ends', () => {
  const sim = createSimulation(buildNetwork([{id: 'a', pts: line([0, 0], [80, 0]), width_m: 7, lanes: [1, 1]}]), {cars: 4, people: 0, seed: 2});
  sim.populate();
  for (let i = 0; i < 2000; i++) sim.step(1 / 20);
  assert.ok(sim.cars.every(c => Number.isFinite(c.s)) && sim.cars.some(c => c.v > 1));
  assert.ok(makePath([[0, 0, 0], [3, 0, 4]]).length === 5);
});
