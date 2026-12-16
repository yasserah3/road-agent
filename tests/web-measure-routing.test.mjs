import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

const threeURL = new URL('../road_texture/ui/vendor/three/three.module.min.js', import.meta.url).href;
register(`data:text/javascript,export async function resolve(s,c,n){if(s==='three')return{url:${JSON.stringify(threeURL)},shortCircuit:true};return n(s,c);}`);

const THREE = await import('three');
const {
  isBuildingNode,
  isNonRoadMaterial,
  isPassableStreetOverlay,
  isStreetLayoutMesh,
  findShortestStreetRoute,
} = await import('../road_texture/ui/web-client-editor.js');

function flatPlane(w, d, x, y, z, mat = new THREE.MeshBasicMaterial({ name: 'Asphalt' })) {
  const geo = new THREE.PlaneGeometry(w, d);
  geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  return m;
}

function solidBox(w, h, d, x, y, z, mat = new THREE.MeshBasicMaterial({ name: 'Wall' })) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y + h / 2, z);
  return m;
}

function makeBuilding(name, x, z, w = 16, d = 14, h = 12, rotY = 0) {
  const grp = new THREE.Group();
  grp.name = name;
  grp.userData.road_object = { kind: 'building', scene_role: 'building', object_group: 'surrounding', name };
  const mesh = solidBox(w, h, d, 0, 0, 0);
  mesh.name = name + '_mesh';
  grp.add(mesh);
  grp.position.set(x, 0, z);
  grp.rotation.y = rotY;
  return grp;
}

test('isStreetLayoutMesh & isNonRoadMaterial distinguish road surfaces from paving/objects/markings', () => {
  const roadMat = new THREE.MeshBasicMaterial({ name: 'Road_Surface' });
  roadMat.userData = { part: 'surfaces', surface: 'asphalt' };
  const pavingMat = new THREE.MeshBasicMaterial({ name: 'Material_1' });
  pavingMat.userData = { part: 'paving', surface: 'paving' };
  const markingsMesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
  markingsMesh.name = 'Markings';

  assert.equal(isNonRoadMaterial(roadMat), false);
  assert.equal(isNonRoadMaterial(pavingMat), true);
  assert.equal(isPassableStreetOverlay(markingsMesh), true);
  assert.equal(isStreetLayoutMesh(markingsMesh), 0);
});

test('Combines Layout/Streets (Tier 1) and System Road (Tier 2) so routes never break between them', () => {
  const scene = new THREE.Scene();

  // Tier 1 Layout street south of Building A (Mazzar-like setup)
  const layoutStreetGrp = new THREE.Group();
  layoutStreetGrp.userData.road_object = { scene_role: 'layout', object_group: 'street', kind: 'object' };
  const southStub = flatPlane(60, 10, 0, 0, 30);
  southStub.name = 'Streets_South';
  layoutStreetGrp.add(southStub);
  scene.add(layoutStreetGrp);

  // Tier 2 System road: vertical connector street + northern main avenue reaching Building B
  const sysRoadGrp = new THREE.Group();
  sysRoadGrp.userData.rta_system_road = true;
  const eastConnector = flatPlane(10, 80, 25, 0, -5);
  eastConnector.name = 'Road';
  const mainAvenue = flatPlane(180, 14, 0, 0, -40);
  mainAvenue.name = 'Road';
  // System Sidewalk + Ground below (-0.30m) + Markings (+0.01m)
  const sidewalk = solidBox(40, 0.1, 45, 0, 0, 0, new THREE.MeshBasicMaterial({ name: 'Sidewalk' }));
  sidewalk.name = 'Sidewalk';
  const ground = flatPlane(400, 400, 0, -0.3, 0, new THREE.MeshBasicMaterial({ name: 'ground' }));
  ground.name = 'ground';
  const markings = flatPlane(180, 0.4, 0, 0.01, -40, new THREE.MeshBasicMaterial({ name: 'RoadMarkings' }));
  markings.name = 'Markings';
  sysRoadGrp.add(eastConnector, mainAvenue, sidewalk, ground, markings);
  scene.add(sysRoadGrp);

  const bldgA = makeBuilding('Mazzar', 0, 8, 22, 22);
  const bldgB = makeBuilding('S_Building_062', -70, -56, 14, 14);
  scene.add(bldgA, bldgB);

  const route = findShortestStreetRoute(THREE, scene, bldgA, bldgB);
  assert.equal(route.disconnected, false, `Expected connected street route across Tier 1 + Tier 2, got ${route.mode}`);
  assert.match(route.mode, /Layout \+ System/i);

  // Verify the street path actually reaches the northern avenue right in front of Building B (-70, -40)
  const endPt = route.pts[route.pts.length - 1];
  assert.ok(endPt.z < -30, `Expected route end on north avenue near z=-40, got z=${endPt.z}`);
  assert.ok(endPt.x < -55, `Expected route end near Building B (x=-70), got x=${endPt.x}`);
  assert.ok(route.edgeB.distanceTo(new THREE.Vector3(-70, endPt.y, -49)) < 12, 'edgeB should reach Building B frontage cleanly');

  // Verify no street point enters the central sidewalk/Mazzar block (x in [-18, 18], z in [-20, 20])
  for (const p of route.pts) {
    const insideBlock = p.x > -18 && p.x < 18 && p.z > -20 && p.z < 20;
    assert.equal(insideBlock, false, `GPS street point (${p.x.toFixed(1)}, ${p.z.toFixed(1)}) crossed sidewalk/block!`);
  }
});

test('Strictly avoids ANY overlapping object on the street and takes alternate clear loop route', () => {
  const scene = new THREE.Scene();

  // Two parallel east-west streets connected at both ends by north-south avenues:
  // Direct north road (z = -20) vs detour south road (z = +20)
  const sysRoad = new THREE.Group();
  sysRoad.userData.rta_system_road = true;
  const northRoad = flatPlane(120, 10, 0, 0, -20); northRoad.name = 'Road';
  const southRoad = flatPlane(120, 10, 0, 0, 20);  southRoad.name = 'Road';
  const westRoad  = flatPlane(10, 50, -55, 0, 0); westRoad.name = 'Road';
  const eastRoad  = flatPlane(10, 50, 55, 0, 0);  eastRoad.name = 'Road';
  sysRoad.add(northRoad, southRoad, westRoad, eastRoad);
  scene.add(sysRoad);

  const bldgA = makeBuilding('StartA', -45, -32, 12, 12);
  const bldgB = makeBuilding('DestB', 45, -32, 12, 12);
  scene.add(bldgA, bldgB);

  // First, without obstruction: route goes straight across northRoad (z ≈ -20)
  const clearRoute = findShortestStreetRoute(THREE, scene, bldgA, bldgB);
  assert.equal(clearRoute.disconnected, false);
  assert.ok(clearRoute.pts.every(p => p.z < 0), 'Without obstacle, shortest route should use north road');

  // Now place an overlapping generic object RIGHT across northRoad at (0, 0, -20) — e.g. a static prop / coplanar blocker / wall
  const blockerObj = solidBox(14, 2.0, 14, 0, 0, -20, new THREE.MeshBasicMaterial({ name: 'StreetBarrier' }));
  blockerObj.name = 'BlockedSection';
  scene.add(blockerObj);

  const detourRoute = findShortestStreetRoute(THREE, scene, bldgA, bldgB);
  assert.equal(detourRoute.disconnected, false, 'Should find alternate clear street route via south road');
  assert.ok(detourRoute.pts.some(p => p.z > 10), 'Detour must divert onto unblocked south road (z ≈ +20)');
  for (const p of detourRoute.pts) {
    const hitsBlocker = Math.abs(p.x - 0) < 7 && Math.abs(p.z - (-20)) < 7;
    assert.equal(hitsBlocker, false, `Route crossed overlapped street object at (${p.x}, ${p.z})!`);
  }
  assert.ok(detourRoute.dist > clearRoute.dist + 50, 'Detour distance should be strictly longer than blocked direct street');
});

test('Also avoids flush coplanar objects (0mm thickness) overlapped on streets while reporting truly blocked roads honestly', () => {
  const scene = new THREE.Scene();
  const road = flatPlane(100, 10, 0, 0, 0);
  road.name = 'Road';
  scene.add(road);

  const bldgA = makeBuilding('A', -40, 12, 10, 10);
  const bldgB = makeBuilding('B', 40, 12, 10, 10);
  scene.add(bldgA, bldgB);

  // Place a completely flat (0m tall) paving/barrier plate directly coplanar at y=0 spanning entire street width at x=0
  const flushPlate = flatPlane(12, 14, 0, 0, 0, new THREE.MeshBasicMaterial({ name: 'PlazaPlate' }));
  flushPlate.name = 'OverlappingPlaza';
  scene.add(flushPlate);

  const res = findShortestStreetRoute(THREE, scene, bldgA, bldgB);
  assert.equal(res.disconnected, true, 'Single road sealed by an overlapping object must report disconnected rather than crossing through the object');
});

test('Respects divided avenue median islands and snaps to rotated 45-deg building perimeter without crossing obstacles', () => {
  const scene = new THREE.Scene();

  const sysRoad = new THREE.Group();
  sysRoad.userData.rta_system_road = true;
  // Wide boulevard at z in [-14, +14] divided down the middle by Median islands at z in [-2, +2],
  // with crosswalk openings at x = -50 and x = +50
  const boulevard = flatPlane(120, 28, 0, 0, 0);
  boulevard.name = 'Road';
  const median = solidBox(84, 0.18, 4, 0, 0, 0, new THREE.MeshBasicMaterial({ name: 'Median islands' }));
  median.name = 'Median islands';
  sysRoad.add(boulevard, median);
  scene.add(sysRoad);

  // Building A on south lane (-35, +24), rotated 45 deg Building B on north lane (+35, -26)
  const bldgA = makeBuilding('SouthStart', -35, 24, 14, 14);
  const bldgB = makeBuilding('RotatedDest', 35, -26, 20, 12, 12, Math.PI / 4);
  scene.add(bldgA, bldgB);

  const route = findShortestStreetRoute(THREE, scene, bldgA, bldgB);
  assert.equal(route.disconnected, false);
  // Street exit near B must sit on the NORTH carriageway (z < -2), NOT south lane crossing the median!
  const exitPt = route.pts[route.pts.length - 1];
  assert.ok(exitPt.z < -2, `Exit should arrive on north carriageway next to B, got z=${exitPt.z}`);
  // None of the street points may lie inside the median island (x in [-41, 41], z in [-1.8, 1.8])
  for (const p of route.pts) {
    assert.equal(Math.abs(p.x) < 40 && Math.abs(p.z) < 1.5, false, `Point (${p.x.toFixed(1)}, ${p.z.toFixed(1)}) crossed the median island!`);
  }
  // Rotated wall edgeB should snap closely to the rotated mesh boundary near x~35, z~-15..-20
  assert.ok(Math.hypot(route.edgeB.x - 35, route.edgeB.z - (-18)) < 12, `edgeB should reach rotated building wall (${route.edgeB.x.toFixed(1)}, ${route.edgeB.z.toFixed(1)})`);
});

