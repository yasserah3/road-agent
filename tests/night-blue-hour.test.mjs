import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
registerHooks({resolve(specifier, context, next) { if (specifier === 'three') return {url: new URL('../road_texture/ui/vendor/three/three.module.min.js', import.meta.url).href, shortCircuit: true}; return next(specifier, context); }});
const THREE = await import('../road_texture/ui/vendor/three/three.module.min.js');
const {isGlass, setWindowGlow, INTERIOR, NIGHT, hasInterior} = await import('../road_texture/ui/web-lighting.js');

test('glass is found by what it is or by its name; walls and water are not', () => {
  const m = props => Object.assign(new THREE.MeshStandardMaterial(), props);
  assert.ok(isGlass(m({name: 'Glass'})));
  assert.ok(isGlass(m({name: 'window_frame_glazing'})));
  assert.ok(isGlass(m({transparent: true, opacity: 0.4})));
  assert.ok(!isGlass(m({name: 'Brick'})));
  assert.ok(!isGlass(m({name: 'Pool', transparent: true, opacity: 0.6, userData: {water_surface: true}})));
});

test('glass gets rooms behind it, lit for the time of day; walls are left alone', () => {
  const glass = Object.assign(new THREE.MeshStandardMaterial({emissive: 0x112233, emissiveIntensity: 0.5}), {name: 'Glass'}), wall = new THREE.MeshStandardMaterial({name: 'Brick'});
  const root = new THREE.Group(); root.add(new THREE.Mesh(new THREE.BoxGeometry(), glass), new THREE.Mesh(new THREE.BoxGeometry(), wall));
  assert.equal(setWindowGlow(THREE, root, 1), 1);
  assert.equal(INTERIOR.light.value, 1, 'night: the rooms lit');
  assert.ok(hasInterior(glass) && !glass.userData.rtaInterior && glass.customProgramCacheKey().includes('rta-interior'), 'the glass draws its rooms (marked in memory, not in what is exported)');
  assert.ok(!hasInterior(wall), 'walls are left alone');
  assert.equal(glass.emissive.getHex(), 0x112233, 'the glass keeps its own emissive');
  setWindowGlow(THREE, root, 0); assert.equal(INTERIOR.light.value, 0, 'day: the rooms dim');
  // the shader: a room box traced behind the glass, nothing on flat roof glass
  const shader = {uniforms: {}, vertexShader: '#include <project_vertex>', fragmentShader: 'void main(){\n#include <opaque_fragment>\n}'};
  glass.onBeforeCompile(shader);
  assert.match(shader.fragmentShader, /vec3 size = vec3\(4\.00, 3\.00, 4\.00\)/);
  assert.match(shader.fragmentShader, /abs\(N\.y\) > 0\.6\) return vec3\(0\.0\)/);
  assert.match(shader.vertexShader, /vRtaWorld = \(modelMatrix \* rtaW\)\.xyz;/);
});

test('the blue hour is bright enough to read the buildings', () => {
  assert.ok(NIGHT.env >= 5 && NIGHT.moon <= 1, 'a strong soft sky fill and a weak moon (no hard night shadows)');
});
