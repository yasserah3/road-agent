import test from 'node:test';
import assert from 'node:assert/strict';
import * as SP from '../road_texture/ui/agent/spatial.js';
import { matchGoal, planGoal } from '../road_texture/ui/agent/goals.js';

test('sunDirection produces normalized vectors matching azimuth convention (0=N, 90=E, 180=S)', () => {
  const south = SP.sunDirection('day', { elev: 0, azim: 180 });
  assert.ok(Math.abs(south.x) < 1e-6);
  assert.ok(Math.abs(south.y) < 1e-6);
  assert.ok(Math.abs(south.z - 1) < 1e-6);

  const east = SP.sunDirection('day', { elev: 45, azim: 90 });
  assert.ok(east.x > 0.6);
  assert.ok(east.y > 0.6);
  assert.ok(Math.abs(Math.hypot(east.x, east.y, east.z) - 1) < 1e-6);
});

test('findOverlaps detects horizontal collisions while ignoring vertical stacking on a ground slab', () => {
  const slab = { id: 'slab', name: 'Ground slab', box: SP.makeBox([-20, -1, -20], [20, 0, 20]) };
  const house = { id: 'house', name: 'House', box: SP.makeBox([0, 0, 0], [8, 6, 10]) };
  const garage = { id: 'garage', name: 'Garage', box: SP.makeBox([7.2, 0, 2], [13, 3.5, 8]) };
  const tower = { id: 'tower', name: 'Tower', box: SP.makeBox([-12, 0, -12], [-6, 18, -6]) };

  const overlaps = SP.findOverlaps([slab, house, garage, tower]);
  assert.equal(overlaps.length, 1);
  assert.deepEqual([overlaps[0].a.id, overlaps[0].b.id].sort(), ['garage', 'house']);
});

test('findFloatingObjects flags airborne objects and allows stacked ones', () => {
  const table = { id: 'table', name: 'Table', box: SP.makeBox([0, 0, 0], [2, 1, 2]) };
  const lamp = { id: 'lamp', name: 'Lamp', box: SP.makeBox([0.5, 1, 0.5], [1, 1.8, 1]) };
  const orb = { id: 'orb', name: 'Orb', box: SP.makeBox([10, 4.5, 10], [11, 5.5, 11]) };

  const floating = SP.findFloatingObjects([table, lamp, orb], { groundY: 0 });
  assert.equal(floating.length, 1);
  assert.equal(floating[0].id, 'orb');
  assert.ok(floating[0].heightAboveGround > 4);
});

test('checkSightline and bestCameraVantage avoid blocking obstacles', () => {
  const towerBox = SP.makeBox([-2, 0, -2], [2, 18, 2]);
  const wall = { id: 'wall', name: 'Wall', box: SP.makeBox([-4, 0, 8], [4, 14, 9]) };

  // Directly behind the wall (+Z) is blocked
  const blocked = SP.checkSightline([0, 6, 20], [0, 9, 0], [wall]);
  assert.equal(blocked.clear, false);
  assert.equal(blocked.blockers[0].id, 'wall');

  // bestCameraVantage finds an unblocked camera position
  const vantage = SP.bestCameraVantage(towerBox, [wall], { preferredPos: [0, 6, 20] });
  assert.equal(vantage.clear, true);
  assert.equal(vantage.blockers.length, 0);
});

test('findClearSpot respects clearance and chooses shade when requested', () => {
  const bench = SP.makeBox([0, 0, 0], [2, 1, 1]);
  const tower = { id: 'tower', name: 'Tower', box: SP.makeBox([10, 0, 10], [16, 20, 16]) };
  const house = { id: 'house', name: 'House', box: SP.makeBox([-10, 0, -10], [0, 6, 0]) };
  const obstacles = [tower, house];
  const sun = SP.sunDirection('day', { elev: 35, azim: 180 }); // sun from +Z (south), shadow falls toward -Z (north)

  const clear = SP.findClearSpot(bench, tower.box, obstacles, { clearance: 1.5, preferSun: false, sunDir: sun });
  assert.equal(clear.found, true);
  assert.ok(clear.minClearance >= 1.5 - 1e-3);
  assert.equal(clear.shaded, true);
  assert.equal(clear.caster, 'Tower');
});

test('matchGoal and planGoal build tailored multi-step plans based on scene state', () => {
  const g1 = matchGoal('optimize the scene for 60 fps');
  assert.equal(g1.id, 'optimize_fps');
  const pLight = planGoal(g1.id, 'optimize the scene for 60 fps', { triCount: 1200, speedFlags: { meshlets: false } });
  assert.equal(pLight.steps.some(s => s.skill === 'view.speed'), true);
  assert.equal(pLight.steps.some(s => s.skill === 'view.meshlets'), false);

  const pHeavy = planGoal(g1.id, 'optimize the scene for 60 fps', { triCount: 45000, speedFlags: { meshlets: false } });
  assert.equal(pHeavy.steps.some(s => s.skill === 'view.meshlets'), true);

  const g2 = matchGoal('stage a twilight hero shot');
  assert.equal(g2.id, 'stage_hero_shot');
  const pHero = planGoal(g2.id, 'stage a twilight hero shot', { timeNow: 'day', heroIds: ['b1'] });
  assert.deepEqual(
    pHero.steps.map(s => s.skill),
    ['light.time', 'spatial.sightline', 'render.passes', 'render.enhance']
  );

  const g3 = matchGoal('audit the scene');
  assert.equal(g3.id, 'audit_scene');
  assert.equal(planGoal(g3.id).steps.length, 3);
});
