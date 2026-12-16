import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {
  LUMEN_DEFAULTS,
  LUMEN_PRESETS,
  LUMEN_VERT,
  LUMEN_FRAG,
  normalizeLumenSettings,
  applyLumenPreset,
  shadowBiasScaleFor,
  needsDepthBufferForLumen,
  isLumenActiveNow,
  createLumenPass,
} from '../road_texture/ui/lumen-pass.js';
import { shadowBias } from '../road_texture/ui/web-lighting.js';

test('normalizeLumenSettings and applyLumenPreset preserve individual toggles and alwaysLive', () => {
  const def = normalizeLumenSettings(null);
  assert.deepEqual(def, LUMEN_DEFAULTS);

  const off = applyLumenPreset('off', { alwaysLive: true });
  assert.equal(off.preset, 'off');
  assert.equal(off.alwaysLive, true);
  assert.equal(off.deepShadows, false);
  assert.equal(off.contactShadows, false);
  assert.equal(off.contactAO, false);
  assert.equal(off.ssgi, false);
  assert.equal(off.ssr, false);

  const custom = normalizeLumenSettings({
    preset: 'custom',
    deepShadows: true,
    contactShadows: false,
    contactAO: true,
    ssgi: false,
    ssr: true,
    shadowDepth: 2.5,
  });
  assert.equal(custom.shadowDepth, 1);
  assert.equal(custom.contactShadows, false);
  assert.equal(custom.ssr, true);
});

test('shadowBias keeps original defaults at scale=1 and tightens thin-object bias for deepShadows', () => {
  const base = shadowBias(0.01, 100);
  assert.ok(base.normalBias >= 0.02);

  const scale = shadowBiasScaleFor(LUMEN_PRESETS.cinema);
  assert.ok(scale < 0.5 && scale >= 0.25);

  const tight = shadowBias(0.01, 100, scale);
  assert.ok(tight.normalBias < base.normalBias);
  assert.ok(tight.normalBias >= 0.005);

  assert.equal(shadowBiasScaleFor(LUMEN_PRESETS.off), 1.0);
});

test('isLumenActiveNow honors Zero-Lag (converge on pause) vs Always-Live and 0 ms shadow-only mode', () => {
  const shadowsOnly = applyLumenPreset('shadows', { alwaysLive: false });
  assert.equal(needsDepthBufferForLumen(shadowsOnly), false);
  assert.equal(isLumenActiveNow(shadowsOnly, { moving: true }), true);

  const balancedZeroLag = applyLumenPreset('balanced', { alwaysLive: false });
  assert.equal(needsDepthBufferForLumen(balancedZeroLag), true);
  assert.equal(isLumenActiveNow(balancedZeroLag, { moving: true }), false);
  assert.equal(isLumenActiveNow(balancedZeroLag, { moving: false }), true);
  assert.equal(isLumenActiveNow(balancedZeroLag, { moving: true, capture: true }), true);
  assert.equal(isLumenActiveNow(balancedZeroLag, { moving: false, probePostOff: true }), false);

  const balancedLive = applyLumenPreset('balanced', { alwaysLive: true });
  assert.equal(isLumenActiveNow(balancedLive, { moving: true }), true);
});

test('createLumenPass updates individual uniforms and sun view direction cleanly for perspective and ortho', () => {
  class StubPass {
    constructor() { this.enabled = true; this.needsSwap = true; this.renderToScreen = false; this.clear = true; }
  }
  class StubQuad {
    constructor(mat) { this.material = mat; this.renders = 0; }
    render() { this.renders++; }
    dispose() {}
  }

  const cam = new THREE.PerspectiveCamera(45, 16 / 9, 0.5, 500);
  cam.position.set(10, 10, 10);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();

  const sun = new THREE.DirectionalLight(0xffffff, 2.5);
  sun.position.set(30, 50, 20);
  sun.target.position.set(0, 0, 0);

  const pass = createLumenPass(THREE, StubPass, StubQuad, { camera: cam, sun });
  pass.setSettings({
    deepShadows: true, shadowDepth: 0.8,
    contactShadows: false, contactShadowStrength: 0.9,
    contactAO: true, aoStrength: 0.7,
    ssgi: false, giStrength: 0.6,
    ssr: true, ssrStrength: 0.5,
  });

  assert.equal(pass.uniforms.uShadowDepth.value, 0.8);
  assert.equal(pass.uniforms.uContactStrength.value, 0);
  assert.equal(pass.uniforms.uAOStrength.value, 0.7);
  assert.equal(pass.uniforms.uGIStrength.value, 0);
  assert.equal(pass.uniforms.uSSRStrength.value, 0.5);

  const fakeRenderer = {
    toneMappingExposure: 0.42,
    setRenderTarget() {},
    clear() {},
  };
  const depthTex = new THREE.Texture();
  const normalTex = new THREE.Texture();
  const aoTex = new THREE.Texture();
  pass.setInputs({ depthTexture: depthTex, normalTexture: normalTex, aoTexture: aoTex, activeCamera: cam, sunLight: sun });
  pass.render(fakeRenderer, { id: 'w' }, { texture: new THREE.Texture(), width: 1280, height: 720 });

  assert.equal(pass.uniforms.uHasGBuffer.value, 1);
  assert.equal(pass.uniforms.uSunActive.value, 1);
  assert.equal(pass.uniforms.uIsOrtho.value, 0);
  assert.ok(Math.abs(pass.uniforms.uSunViewDir.value.length() - 1) < 1e-5);
  assert.equal(pass.quad.renders, 1);

  cam.isOrthographicCamera = true;
  pass.render(fakeRenderer, { id: 'w' }, { texture: new THREE.Texture(), width: 1280, height: 720 });
  assert.equal(pass.uniforms.uIsOrtho.value, 1);

  assert.match(LUMEN_VERT, /vUv/);
  assert.match(LUMEN_FRAG, /uContactStrength/);
  assert.match(LUMEN_FRAG, /uGIStrength/);
  assert.match(LUMEN_FRAG, /uSSRStrength/);
});

test('index.html exposes every individual Lumen toggle and slider cleanly', async () => {
  const html = await fs.readFile(new URL('../road_texture/ui/index.html', import.meta.url), 'utf8');
  for (const id of [
    'lumenPreset', 'lumenAlwaysLive',
    'lumenDeepShadows', 'lumenShadowDepth',
    'lumenContactShadows', 'lumenContactStrength',
    'lumenContactAO', 'lumenAOStrength',
    'lumenSSGI', 'lumenGIStrength',
    'lumenSSR', 'lumenSSRStrength',
  ]) {
    assert.ok(html.includes(`id="${id}"`), `missing UI control #${id}`);
  }
});

test('HTML export packages Lumen pass, syncs shadowQuality, and forwards data.lumen + biasScale into viewer', async () => {
  const { buildWebHTML } = await import('../road_texture/ui/web-export.js');
  const html = buildWebHTML(
    {
      version: 1,
      scene: { object: {} },
      camera: { fov: 50, near: 0.1, far: 1000, position: [0, 10, 10], target: [0, 0, 0], navigation: {} },
      shadowQuality: 'ultra',
      lumen: { ...LUMEN_PRESETS.cinema, alwaysLive: true },
    },
    { lumen: 'export const X = 1;', look: "import { LUMEN_FRAG } from './lumen-pass.js'; export const createWebLook = () => null;" },
  );
  assert.ok(html.includes('"shadowQuality":"ultra"'), 'expected shadowQuality in exported state');
  assert.ok(html.includes('"preset":"cinema"'), 'expected Lumen settings in exported state');
  assert.ok(html.includes('"giStrength":0.85'), 'expected Lumen strengths in exported state');
  assert.ok(html.includes('lumenBiasScale'), 'expected lumenBiasScale shadow tightening in exported viewer');
  assert.ok(html.includes('biasScale: lumenBiasScale'), 'expected biasScale forwarded to createWebShadowController');
  assert.ok(html.includes('lumen: data.lumen || null'), 'expected data.lumen passed to createWebLook');

  const viewSrc = await fs.readFile(new URL('../road_texture/ui/view3d.js', import.meta.url), 'utf8');
  assert.match(viewSrc, /state\.lumen\s*=\s*normalizeLumenSettings\(LUMEN\)/);
  assert.match(viewSrc, /LIGHT\.shadowQ/);
});
