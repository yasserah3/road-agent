import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
registerHooks({resolve(specifier, context, next) { if (specifier === 'three') return {url: new URL('../road_texture/ui/vendor/three/three.module.min.js', import.meta.url).href, shortCircuit: true}; return next(specifier, context); }});
const THREE = await import('../road_texture/ui/vendor/three/three.module.min.js');
const {isGlass, setWindowGlow, INTERIOR, NIGHT, hasInterior, setRoomLibrary, roomsOfMaterial, pauseRooms} = await import('../road_texture/ui/web-lighting.js');
const {parsePackageName, depthOfSize} = await import('../road_texture/ui/parallax-maps.js');

test('glass is found by what it is or by its name; walls and water are not', () => {
  const m = props => Object.assign(new THREE.MeshStandardMaterial(), props);
  assert.ok(isGlass(m({name: 'Glass'})));
  assert.ok(isGlass(m({name: 'window_frame_glazing'})));
  assert.ok(isGlass(m({transparent: true, opacity: 0.4})));
  assert.ok(!isGlass(m({name: 'Brick'})));
  assert.ok(!isGlass(m({name: 'Pool', transparent: true, opacity: 0.6, userData: {water_surface: true}})));
});

const tex = () => Object.assign(new THREE.Texture(), {image: {width: 1536, height: 1536}});
const shaderOf = material => { const shader = {uniforms: {}, vertexShader: '#include <project_vertex>', fragmentShader: 'void main(){\n#include <opaque_fragment>\n}'}; material.onBeforeCompile(shader); return shader; };

test('glass gets the rooms assigned to it, lit for the time of day; walls are left alone', () => {
  const glass = Object.assign(new THREE.MeshStandardMaterial({emissive: 0x112233, emissiveIntensity: 0.5}), {name: 'Glass'}), wall = new THREE.MeshStandardMaterial({name: 'Brick'});
  const pane = new THREE.Mesh(new THREE.BoxGeometry(), glass), root = new THREE.Group(); root.add(pane, new THREE.Mesh(new THREE.BoxGeometry(), wall));
  const day = tex(), night = tex();
  setRoomLibrary([{id: 'rooms_r00_s_3k', day, night, depth: 1}]);
  assert.equal(setWindowGlow(THREE, root, 1), 1);
  assert.ok(hasInterior(glass) && !glass.userData.rtaInterior && glass.customProgramCacheKey().includes('rta-interior'), 'the glass is ready for rooms (marked in memory, not in what is exported)');
  assert.ok(!hasInterior(wall), 'walls are left alone');
  assert.equal(glass.emissive.getHex(), 0x112233, 'the glass keeps its own emissive');
  assert.doesNotMatch(shaderOf(glass).fragmentShader, /rtaInterior/, 'no map assigned: plain glass, no room');
  pane.userData.rta_rooms = ['rooms_r00_s_3k'];
  setWindowGlow(THREE, root, 1);
  assert.equal(INTERIOR.light.value, 1, 'night: the rooms lit');
  assert.deepEqual(roomsOfMaterial(glass), ['rooms_r00_s_3k']);
  const shader = shaderOf(glass);
  assert.equal(shader.uniforms.rtaMap0.value, night, 'night: the night version');
  setWindowGlow(THREE, root, 0); assert.equal(INTERIOR.light.value, 0); assert.equal(shader.uniforms.rtaMap0.value, day, 'day: the day version');
  // the shader: a room box traced behind the glass, nothing on flat roof glass
  assert.match(shader.fragmentShader, /vec3 size = vec3\(4\.00, 3\.00, 4\.00\)/);
  assert.match(shader.fragmentShader, /abs\(N\.y\) > 0\.6\) return vec3\(0\.0\)/);
  assert.match(shader.vertexShader, /vRtaWorld = \(modelMatrix \* rtaW\)\.xyz;/);
});

test('walking inside a unit takes the rooms off the glass, and puts them back after', () => {
  const glass = Object.assign(new THREE.MeshStandardMaterial(), {name: 'Glass'}), pane = new THREE.Mesh(new THREE.BoxGeometry(), glass), root = new THREE.Group(); root.add(pane);
  setRoomLibrary([{id: 'w', day: tex(), depth: 1}]); pane.userData.rta_rooms = ['w']; setWindowGlow(THREE, root, 0);
  const shader = shaderOf(glass); assert.equal(shader.uniforms.rtaRoomOn.value, 1);
  pauseRooms(true); assert.equal(shader.uniforms.rtaRoomOn.value, 0, 'plain glass while walking');
  setWindowGlow(THREE, root, 0); assert.equal(shader.uniforms.rtaRoomOn.value, 0, 'the light changing keeps it off');
  pauseRooms(false); assert.equal(shader.uniforms.rtaRoomOn.value, 1, 'the rooms are back');
});

test('glass surfaces sharing a material keep their own maps', () => {
  const glass = Object.assign(new THREE.MeshStandardMaterial(), {name: 'Glass'}), root = new THREE.Group();
  const panes = [0, 1, 2, 3].map(() => root.add(new THREE.Mesh(new THREE.BoxGeometry(), glass)).children.at(-1));
  setRoomLibrary([{id: 'a', day: tex(), depth: 1}, {id: 'b', day: tex(), depth: 1.75}]);
  panes[0].userData.rta_rooms = ['a'];
  setWindowGlow(THREE, root, 0);
  assert.equal(panes[1].material, glass, 'the surfaces most users share keep the material');
  assert.notEqual(panes[0].material, glass, 'the one with a map gets its own copy');
  assert.deepEqual(roomsOfMaterial(panes[0].material), ['a']); assert.deepEqual(roomsOfMaterial(glass), []);
  assert.ok(hasInterior(panes[0].material) && panes[0].material.name === 'Glass');
  const copy = panes[0].material; setWindowGlow(THREE, root, 0);
  assert.equal(panes[0].material, copy, 'applied again: no new copies');
  panes[2].userData.rta_rooms = ['a', 'b']; setWindowGlow(THREE, root, 0);
  assert.deepEqual(roomsOfMaterial(panes[2].material), ['a', 'b']);
  assert.match(shaderOf(panes[2].material).fragmentShader, /uniform sampler2D rtaMap1;/, 'two maps: each room takes one of them');
  panes[3].userData.rta_rooms = ['missing']; setWindowGlow(THREE, root, 0);
  assert.doesNotMatch(shaderOf(panes[3].material).fragmentShader, /rtaInterior/, 'a map not in the library: no room');
});

test('a patch that replaces the glass shader later keeps the rooms (wrapped again)', () => {
  const glass = Object.assign(new THREE.MeshStandardMaterial(), {name: 'Glass'}), pane = new THREE.Mesh(new THREE.BoxGeometry(), glass), root = new THREE.Group(); root.add(pane);
  setRoomLibrary([{id: 'a', day: tex(), depth: 1}]); pane.userData.rta_rooms = ['a'];
  setWindowGlow(THREE, root, 0);
  // like the bake step: its own shader step and cache key, the earlier ones dropped
  glass.onBeforeCompile = sh => { sh.fragmentShader = '// bake\n' + sh.fragmentShader; }; glass.customProgramCacheKey = () => 'bakeable';
  assert.ok(!hasInterior(glass));
  setWindowGlow(THREE, root, 0);
  const sh = shaderOf(glass);
  assert.ok(hasInterior(glass)); assert.match(sh.fragmentShader, /\/\/ bake/); assert.match(sh.fragmentShader, /rtaInterior\(/);
  assert.match(glass.customProgramCacheKey(), /^bakeable\|rta-interior/);
});

test('day and night files of one wParallax map make one package', () => {
  const a = parsePackageName('wP_Rooms_v1_R00_S_night_3k.exr'), b = parsePackageName('wP_Rooms_v1_R00_S_day_3k.exr');
  assert.equal(a.id, b.id); assert.equal(a.time, 'night'); assert.equal(b.time, 'day');
  assert.deepEqual([a.title, a.room, a.size, a.res], ['Rooms', 'R00', 'S', '3k']);
  const r0 = parsePackageName('wP_Retail_v1_R00_S_day_3k.exr'), r1 = parsePackageName('wP_Retail_v1_R01_S_night_3k.exr');
  assert.notEqual(r0.id, a.id, 'another collection: another package'); assert.notEqual(r0.id, r1.id, 'another room: another package');
  assert.equal(r1.title, 'Retail'); assert.equal(parsePackageName('wP_Retail_v1_R01_S_day_3k.exr').id, r1.id);
  assert.equal(parsePackageName('loft_L_day.png').size, 'L'); assert.equal(depthOfSize('L'), 3.25); assert.equal(depthOfSize(null), 1);
});

test('the blue hour is bright enough to read the buildings', () => {
  assert.ok(NIGHT.env >= 5 && NIGHT.moon <= 1, 'a strong soft sky fill and a weak moon (no hard night shadows)');
});
