import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
registerHooks({resolve(specifier, context, next) { if (specifier === 'three') return {url: new URL('../road_texture/ui/vendor/three/three.module.min.js', import.meta.url).href, shortCircuit: true}; return next(specifier, context); }});
const THREE = await import('../road_texture/ui/vendor/three/three.module.min.js');
const {isGlass, setWindowGlow, WINDOW_GLOW, NIGHT} = await import('../road_texture/ui/web-lighting.js');

test('glass is found by what it is or by its name; walls and water are not', () => {
  const m = props => Object.assign(new THREE.MeshStandardMaterial(), props);
  assert.ok(isGlass(m({name: 'Glass'})));
  assert.ok(isGlass(m({name: 'window_frame_glazing'})));
  assert.ok(isGlass(m({transparent: true, opacity: 0.4})));
  assert.ok(!isGlass(m({name: 'Brick'})));
  assert.ok(!isGlass(m({name: 'Pool', transparent: true, opacity: 0.6, userData: {water_surface: true}})));
});

test('at night the glass glows warm, and by day it is exactly as it was', () => {
  const glass = Object.assign(new THREE.MeshStandardMaterial({emissive: 0x112233, emissiveIntensity: 0.5}), {name: 'Glass'}), wall = new THREE.MeshStandardMaterial({name: 'Brick'});
  const root = new THREE.Group(); root.add(new THREE.Mesh(new THREE.BoxGeometry(), glass), new THREE.Mesh(new THREE.BoxGeometry(), wall));
  assert.equal(setWindowGlow(THREE, root, 1), 1);
  assert.equal(glass.emissive.getHex(), WINDOW_GLOW.color); assert.equal(glass.emissiveIntensity, WINDOW_GLOW.intensity);
  assert.equal(wall.emissive.getHex(), 0, 'walls never glow');
  setWindowGlow(THREE, root, 0);
  assert.equal(glass.emissive.getHex(), 0x112233); assert.equal(glass.emissiveIntensity, 0.5);
});

test('the blue hour is bright enough to read the buildings', () => {
  assert.ok(NIGHT.env >= 5 && NIGHT.moon <= 1, 'a strong soft sky fill and a weak moon (no hard night shadows)');
});
