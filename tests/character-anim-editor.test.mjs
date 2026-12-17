import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

const threeURL = new URL('../road_texture/ui/vendor/three/three.module.min.js', import.meta.url).href;
register(`data:text/javascript,export async function resolve(s,c,n){if(s==='three')return{url:${JSON.stringify(threeURL)},shortCircuit:true};return n(s,c);}`);

const THREE = await import('three');
const {
  defaultCharacterConfig,
  normalizeCharacterConfig,
  evaluateCurveKeyframes,
  evaluateClipPose,
  scaleClipSpeed,
  scaleClipAmplitude,
  trimClip,
  mirrorClipLR,
  smoothClipTracks,
  resolveActiveAnimationType,
  buildParametricCharacter,
  CharacterRuntimeController,
} = await import('../road_texture/ui/character-anim-engine.js');

test('default character config has built-in locomotion types & key maps', () => {
  const cfg = defaultCharacterConfig({ height: 1.85, walkSpeed: 2.2 });
  assert.equal(cfg.height, 1.85);
  assert.equal(cfg.walkSpeed, 2.2);
  const byId = new Map(cfg.animationTypes.map(t => [t.id, t]));
  assert.ok(byId.get('walk').keys.includes('KeyW'));
  assert.equal(byId.get('run').mode, 'hold');
  assert.ok(byId.get('run').keys.includes('ShiftLeft'));
  assert.equal(byId.get('crouch').mode, 'hold');
  assert.ok(byId.get('crouch').keys.includes('ControlLeft'));
  assert.equal(byId.get('slow_walk').mode, 'hold');
  assert.ok(byId.get('slow_walk').keys.includes('AltLeft'));
  assert.equal(byId.get('jump').mode, 'click');
  assert.ok(byId.get('jump').keys.includes('Space'));
});

test('curve evaluation supports bezier, linear, and step tangents & timeline tools', () => {
  const linearKfs = [
    { t: 0, v: 0, tangent: 'linear' },
    { t: 1, v: 1, tangent: 'linear' },
  ];
  assert.ok(Math.abs(evaluateCurveKeyframes(linearKfs, 0.5, 1, false) - 0.5) < 1e-4);

  const stepKfs = [
    { t: 0, v: 0.25, tangent: 'step' },
    { t: 1, v: 0.9, tangent: 'step' },
  ];
  assert.equal(evaluateCurveKeyframes(stepKfs, 0.8, 1, false), 0.25);

  const walkClip = defaultCharacterConfig().animations.find(c => c.id === 'clip_walk');
  const faster = scaleClipSpeed(walkClip, 2.0);
  assert.ok(Math.abs(faster.duration - walkClip.duration * 0.5) < 1e-3);

  const amplified = scaleClipAmplitude(walkClip, 1.5);
  assert.equal(amplified.tracks.length, walkClip.tracks.length);

  const trimmed = trimClip(walkClip, 0.1, 0.6);
  assert.ok(Math.abs(trimmed.duration - 0.5) < 1e-3);

  const mirrored = mirrorClipLR({
    id: 'm', name: 'M', type: 'walk', duration: 1,
    tracks: [{ id: 'armL.rx', bone: 'armL', prop: 'rx', keyframes: [{ t: 0, v: 0.4, tangent: 'bezier' }] }],
  });
  assert.equal(mirrored.tracks[0].bone, 'armR');

  const smoothed = smoothClipTracks(walkClip, 0.5);
  assert.equal(smoothed.tracks.length, walkClip.tracks.length);
  const pose = evaluateClipPose(smoothed, 0.25);
  assert.ok(pose.thighL && Number.isFinite(pose.thighL.rx));
});

test('key mapping & CharacterRuntimeController resolve Hold Shift, Hold Ctrl, Hold Alt, and custom Click/Hold keys', () => {
  const cfg = normalizeCharacterConfig();
  cfg.animationTypes.push({
    id: 'custom_wave',
    label: 'Wave Greeting',
    mode: 'click',
    keys: ['KeyF', 'KeyG'],
    clipId: 'clip_idle',
    speedMul: 1.0,
    eyeOffset: 0,
    builtin: false,
  });

  const rig = buildParametricCharacter(THREE, cfg);
  const ctrl = new CharacterRuntimeController(rig, cfg);

  // Idle initially
  assert.equal(resolveActiveAnimationType(cfg.animationTypes, { pressedKeys: new Set(), isMoving: false }).id, 'idle');

  // Walk with WASD
  assert.equal(resolveActiveAnimationType(cfg.animationTypes, { pressedKeys: new Set(['KeyW']), isMoving: true }).id, 'walk');

  // Run with Hold Shift + movement
  assert.equal(resolveActiveAnimationType(cfg.animationTypes, { pressedKeys: new Set(['KeyW', 'ShiftLeft']), isMoving: true }).id, 'run');

  // Crouch with Hold Ctrl
  assert.equal(resolveActiveAnimationType(cfg.animationTypes, { pressedKeys: new Set(['ControlLeft']), isMoving: false }).id, 'crouch');

  // Slow walk with Hold Alt + movement
  assert.equal(resolveActiveAnimationType(cfg.animationTypes, { pressedKeys: new Set(['KeyW', 'AltLeft']), isMoving: true }).id, 'slow_walk');

  // Custom Click toggle via alternate key KeyG
  ctrl.onKeyDown('KeyG');
  const step1 = ctrl.update(0.05, { isMoving: false });
  assert.equal(step1.activeType.id, 'custom_wave');
  // Pressing KeyG again toggles it off
  ctrl.onKeyDown('KeyG');
  const step2 = ctrl.update(0.05, { isMoving: false });
  assert.equal(step2.activeType.id, 'idle');
});
