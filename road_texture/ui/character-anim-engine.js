// Character & Animation Engine for Road Agent.
// Pure core math/config/key-map/curve evaluation works in Node tests with zero DOM,
// while 3D rig builders & GLTF extractors accept `THREE` explicitly.

export const DEFAULT_MOVEMENT_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'];

export const BONE_CHANNEL_PRESETS = [
  { key: 'pelvis.py', label: 'Pelvis Height (Y)', color: '#34f5c5', unit: 'm' },
  { key: 'pelvis.ry', label: 'Pelvis Twist (Y)', color: '#22d3ee', unit: 'rad' },
  { key: 'spine.rx', label: 'Spine Lean (X)', color: '#60a5fa', unit: 'rad' },
  { key: 'head.rx', label: 'Head Pitch (X)', color: '#a78bfa', unit: 'rad' },
  { key: 'armL.rx', label: 'Left Arm Swing', color: '#f472b6', unit: 'rad' },
  { key: 'armR.rx', label: 'Right Arm Swing', color: '#fb7185', unit: 'rad' },
  { key: 'forearmL.rx', label: 'Left Elbow Bend', color: '#fbbf24', unit: 'rad' },
  { key: 'forearmR.rx', label: 'Right Elbow Bend', color: '#f59e0b', unit: 'rad' },
  { key: 'thighL.rx', label: 'Left Hip Swing', color: '#4ade80', unit: 'rad' },
  { key: 'thighR.rx', label: 'Right Hip Swing', color: '#10b981', unit: 'rad' },
  { key: 'shinL.rx', label: 'Left Knee Bend', color: '#38bdf8', unit: 'rad' },
  { key: 'shinR.rx', label: 'Right Knee Bend', color: '#818cf8', unit: 'rad' },
];

export function defaultAnimationTypes() {
  return [
    { id: 'idle', label: 'Idle', mode: 'auto', keys: [], clipId: 'clip_idle', speedMul: 0, eyeOffset: 0, builtin: true },
    { id: 'walk', label: 'Walk (WASD)', mode: 'hold', keys: [...DEFAULT_MOVEMENT_KEYS], clipId: 'clip_walk', speedMul: 1.0, eyeOffset: 0, builtin: true },
    { id: 'run', label: 'Run', mode: 'hold', keys: ['ShiftLeft', 'ShiftRight'], clipId: 'clip_run', speedMul: 2.35, eyeOffset: 0, requiresMove: true, builtin: true },
    { id: 'crouch', label: 'Crouch', mode: 'hold', keys: ['ControlLeft', 'ControlRight', 'KeyC'], clipId: 'clip_crouch', speedMul: 0.55, eyeOffset: -0.58, builtin: true },
    { id: 'slow_walk', label: 'Slow Walk', mode: 'hold', keys: ['AltLeft', 'AltRight'], clipId: 'clip_slow_walk', speedMul: 0.45, eyeOffset: 0, requiresMove: true, builtin: true },
    { id: 'jump', label: 'Jump', mode: 'click', keys: ['Space'], clipId: 'clip_jump', speedMul: 1.0, eyeOffset: 0.35, builtin: true },
  ];
}

function makeSineTrack(bone, prop, duration, amp, phase = 0, offset = 0, steps = 8, tangent = 'bezier') {
  const kfs = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const t = Math.round(u * duration * 1000) / 1000;
    const v = Math.round((offset + amp * Math.sin(u * Math.PI * 2 + phase)) * 10000) / 10000;
    kfs.push({ t, v, tangent });
  }
  return { id: `${bone}.${prop}`, bone, prop, keyframes: kfs };
}

export function defaultAnimationClips() {
  return [
    {
      id: 'clip_idle',
      name: 'Idle Breathing',
      type: 'idle',
      duration: 2.4,
      loop: true,
      speed: 1.0,
      amplitude: 1.0,
      source: 'builtin',
      tracks: [
        makeSineTrack('pelvis', 'py', 2.4, 0.014, 0, 0, 6),
        makeSineTrack('spine', 'rx', 2.4, 0.028, 0, 0.02, 6),
        makeSineTrack('armL', 'rx', 2.4, 0.035, Math.PI, 0.06, 6),
        makeSineTrack('armR', 'rx', 2.4, 0.035, 0, 0.06, 6),
      ],
    },
    {
      id: 'clip_walk',
      name: 'Standard Walk',
      type: 'walk',
      duration: 1.0,
      loop: true,
      speed: 1.0,
      amplitude: 1.0,
      source: 'builtin',
      tracks: [
        makeSineTrack('thighL', 'rx', 1.0, 0.48, 0, 0, 8),
        makeSineTrack('thighR', 'rx', 1.0, 0.48, Math.PI, 0, 8),
        makeSineTrack('shinL', 'rx', 1.0, 0.32, -Math.PI * 0.45, -0.32, 8),
        makeSineTrack('shinR', 'rx', 1.0, 0.32, Math.PI * 0.55, -0.32, 8),
        makeSineTrack('armL', 'rx', 1.0, 0.36, Math.PI, 0, 8),
        makeSineTrack('armR', 'rx', 1.0, 0.36, 0, 0, 8),
        makeSineTrack('forearmL', 'rx', 1.0, 0.14, Math.PI, 0.28, 8),
        makeSineTrack('forearmR', 'rx', 1.0, 0.14, 0, 0.28, 8),
        makeSineTrack('pelvis', 'py', 1.0, 0.028, Math.PI * 0.5, 0, 8),
        makeSineTrack('pelvis', 'ry', 1.0, 0.08, 0, 0, 8),
        makeSineTrack('spine', 'rx', 1.0, 0.02, 0, -0.05, 8),
      ],
    },
    {
      id: 'clip_run',
      name: 'Athletic Run',
      type: 'run',
      duration: 0.62,
      loop: true,
      speed: 1.0,
      amplitude: 1.0,
      source: 'builtin',
      tracks: [
        makeSineTrack('thighL', 'rx', 0.62, 0.85, 0, 0.12, 8),
        makeSineTrack('thighR', 'rx', 0.62, 0.85, Math.PI, 0.12, 8),
        makeSineTrack('shinL', 'rx', 0.62, 0.62, -Math.PI * 0.5, -0.65, 8),
        makeSineTrack('shinR', 'rx', 0.62, 0.62, Math.PI * 0.5, -0.65, 8),
        makeSineTrack('armL', 'rx', 0.62, 0.78, Math.PI, 0.1, 8),
        makeSineTrack('armR', 'rx', 0.62, 0.78, 0, 0.1, 8),
        makeSineTrack('forearmL', 'rx', 0.62, 0.22, Math.PI, 0.95, 8),
        makeSineTrack('forearmR', 'rx', 0.62, 0.22, 0, 0.95, 8),
        makeSineTrack('pelvis', 'py', 0.62, 0.06, Math.PI * 0.5, 0.02, 8),
        makeSineTrack('pelvis', 'ry', 0.62, 0.14, 0, 0, 8),
        makeSineTrack('spine', 'rx', 0.62, 0.03, 0, -0.22, 8),
      ],
    },
    {
      id: 'clip_crouch',
      name: 'Stealth Crouch',
      type: 'crouch',
      duration: 1.15,
      loop: true,
      speed: 1.0,
      amplitude: 1.0,
      source: 'builtin',
      tracks: [
        makeSineTrack('pelvis', 'py', 1.15, 0.022, Math.PI * 0.5, -0.38, 8),
        makeSineTrack('spine', 'rx', 1.15, 0.03, 0, -0.34, 8),
        makeSineTrack('head', 'rx', 1.15, 0.02, 0, 0.26, 8),
        makeSineTrack('thighL', 'rx', 1.15, 0.36, 0, 0.68, 8),
        makeSineTrack('thighR', 'rx', 1.15, 0.36, Math.PI, 0.68, 8),
        makeSineTrack('shinL', 'rx', 1.15, 0.24, -Math.PI * 0.5, -1.15, 8),
        makeSineTrack('shinR', 'rx', 1.15, 0.24, Math.PI * 0.5, -1.15, 8),
        makeSineTrack('armL', 'rx', 1.15, 0.22, Math.PI, 0.15, 8),
        makeSineTrack('armR', 'rx', 1.15, 0.22, 0, 0.15, 8),
        makeSineTrack('forearmL', 'rx', 1.15, 0.08, Math.PI, 0.65, 8),
        makeSineTrack('forearmR', 'rx', 1.15, 0.08, 0, 0.65, 8),
      ],
    },
    {
      id: 'clip_slow_walk',
      name: 'Slow Stroll',
      type: 'slow_walk',
      duration: 1.55,
      loop: true,
      speed: 1.0,
      amplitude: 1.0,
      source: 'builtin',
      tracks: [
        makeSineTrack('thighL', 'rx', 1.55, 0.28, 0, 0, 8),
        makeSineTrack('thighR', 'rx', 1.55, 0.28, Math.PI, 0, 8),
        makeSineTrack('shinL', 'rx', 1.55, 0.18, -Math.PI * 0.45, -0.18, 8),
        makeSineTrack('shinR', 'rx', 1.55, 0.18, Math.PI * 0.55, -0.18, 8),
        makeSineTrack('armL', 'rx', 1.55, 0.20, Math.PI, 0, 8),
        makeSineTrack('armR', 'rx', 1.55, 0.20, 0, 0, 8),
        makeSineTrack('pelvis', 'py', 1.55, 0.015, Math.PI * 0.5, 0, 8),
        makeSineTrack('pelvis', 'ry', 1.55, 0.04, 0, 0, 8),
      ],
    },
    {
      id: 'clip_jump',
      name: 'Dynamic Jump',
      type: 'jump',
      duration: 0.78,
      loop: false,
      speed: 1.0,
      amplitude: 1.0,
      source: 'builtin',
      tracks: [
        {
          id: 'pelvis.py', bone: 'pelvis', prop: 'py',
          keyframes: [
            { t: 0.0, v: 0, tangent: 'bezier' },
            { t: 0.12, v: -0.14, tangent: 'bezier' },
            { t: 0.38, v: 0.52, tangent: 'bezier' },
            { t: 0.65, v: -0.09, tangent: 'bezier' },
            { t: 0.78, v: 0, tangent: 'bezier' },
          ],
        },
        {
          id: 'thighL.rx', bone: 'thighL', prop: 'rx',
          keyframes: [
            { t: 0.0, v: 0, tangent: 'bezier' },
            { t: 0.12, v: 0.42, tangent: 'bezier' },
            { t: 0.38, v: 0.65, tangent: 'bezier' },
            { t: 0.65, v: 0.28, tangent: 'bezier' },
            { t: 0.78, v: 0, tangent: 'bezier' },
          ],
        },
        {
          id: 'thighR.rx', bone: 'thighR', prop: 'rx',
          keyframes: [
            { t: 0.0, v: 0, tangent: 'bezier' },
            { t: 0.12, v: 0.38, tangent: 'bezier' },
            { t: 0.38, v: 0.45, tangent: 'bezier' },
            { t: 0.65, v: 0.22, tangent: 'bezier' },
            { t: 0.78, v: 0, tangent: 'bezier' },
          ],
        },
        {
          id: 'armL.rx', bone: 'armL', prop: 'rx',
          keyframes: [
            { t: 0.0, v: 0, tangent: 'bezier' },
            { t: 0.12, v: -0.45, tangent: 'bezier' },
            { t: 0.38, v: 1.1, tangent: 'bezier' },
            { t: 0.78, v: 0, tangent: 'bezier' },
          ],
        },
        {
          id: 'armR.rx', bone: 'armR', prop: 'rx',
          keyframes: [
            { t: 0.0, v: 0, tangent: 'bezier' },
            { t: 0.12, v: -0.45, tangent: 'bezier' },
            { t: 0.38, v: 1.1, tangent: 'bezier' },
            { t: 0.78, v: 0, tangent: 'bezier' },
          ],
        },
      ],
    },
  ];
}

export function normalizeCharacterConfig(raw) {
  const clamp = (v, lo, hi, def) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n * 1000) / 1000)) : def;
  };
  const hex = (v, def) => (/^#[0-9a-fA-F]{6}$/.test(String(v || '').trim()) ? String(v).trim() : def);
  const src = raw && typeof raw === 'object' ? raw : {};

  const defTypes = defaultAnimationTypes();
  const typesRaw = Array.isArray(src.animationTypes) && src.animationTypes.length ? src.animationTypes : defTypes;
  const animationTypes = [];
  const seenTypeIds = new Set();
  for (const t of typesRaw) {
    if (!t || typeof t !== 'object') continue;
    const id = String(t.id || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_');
    if (!id || seenTypeIds.has(id)) continue;
    seenTypeIds.add(id);
    const mode = ['click', 'hold', 'auto'].includes(t.mode) ? t.mode : 'hold';
    animationTypes.push({
      id,
      label: String(t.label || id).slice(0, 48),
      mode,
      keys: Array.isArray(t.keys) ? [...new Set(t.keys.map(k => String(k).trim()).filter(Boolean))].slice(0, 16) : [],
      clipId: String(t.clipId || '').slice(0, 80),
      speedMul: clamp(t.speedMul, 0, 10, 1.0),
      eyeOffset: clamp(t.eyeOffset, -1.5, 2.0, 0),
      requiresMove: !!t.requiresMove,
      builtin: !!t.builtin,
    });
  }
  for (const dt of defTypes) {
    if (!seenTypeIds.has(dt.id)) animationTypes.push(dt);
  }

  const defClips = defaultAnimationClips();
  const clipsRaw = Array.isArray(src.animations) && src.animations.length ? src.animations : defClips;
  const animations = [];
  const seenClipIds = new Set();
  for (const c of clipsRaw) {
    if (!c || typeof c !== 'object') continue;
    const id = String(c.id || '').trim().slice(0, 80);
    if (!id || seenClipIds.has(id)) continue;
    seenClipIds.add(id);
    const tracks = Array.isArray(c.tracks) ? c.tracks.map(tr => ({
      id: String(tr.id || `${tr.bone}.${tr.prop}`),
      bone: String(tr.bone || 'pelvis'),
      prop: String(tr.prop || 'py'),
      keyframes: (Array.isArray(tr.keyframes) ? tr.keyframes : [])
        .filter(k => k && Number.isFinite(Number(k.t)) && Number.isFinite(Number(k.v)))
        .map(k => ({
          t: Math.max(0, Math.round(Number(k.t) * 10000) / 10000),
          v: Math.round(Number(k.v) * 10000) / 10000,
          tangent: ['bezier', 'linear', 'step'].includes(k.tangent) ? k.tangent : 'bezier',
        }))
        .sort((a, b) => a.t - b.t),
    })) : [];
    animations.push({
      id,
      name: String(c.name || id).slice(0, 64),
      type: String(c.type || 'walk').slice(0, 48),
      duration: clamp(c.duration, 0.1, 60, 1.0),
      loop: c.loop !== false,
      speed: clamp(c.speed, 0.1, 5.0, 1.0),
      amplitude: clamp(c.amplitude, 0.0, 3.0, 1.0),
      source: String(c.source || 'builtin').slice(0, 24),
      tracks,
    });
  }

  return {
    name: String(src.name || 'Character').slice(0, 64),
    height: clamp(src.height, 0.8, 3.2, 1.75),
    scale: clamp(src.scale, 0.3, 3.0, 1.0),
    build: clamp(src.build, 0.6, 1.6, 1.0),
    shoulderWidth: clamp(src.shoulderWidth, 0.6, 1.6, 1.0),
    headScale: clamp(src.headScale, 0.6, 1.6, 1.0),
    primaryColor: hex(src.primaryColor, '#0ea5e9'),
    secondaryColor: hex(src.secondaryColor, '#1e293b'),
    accentColor: hex(src.accentColor, '#34f5c5'),
    skinColor: hex(src.skinColor, '#e2b595'),
    walkSpeed: clamp(src.walkSpeed, 0.3, 12, 1.8),
    runSpeed: clamp(src.runSpeed, 0.5, 25, 4.4),
    crouchSpeed: clamp(src.crouchSpeed, 0.2, 8, 0.95),
    slowWalkSpeed: clamp(src.slowWalkSpeed, 0.2, 6, 0.75),
    colliderEnabled: src.colliderEnabled !== false,
    colliderRadius: clamp(src.colliderRadius, 0.1, 1.5, 0.28),
    customModelDataUrl: typeof src.customModelDataUrl === 'string' && src.customModelDataUrl.startsWith('data:') && src.customModelDataUrl.length < 8_000_000 ? src.customModelDataUrl : '',
    customModelName: String(src.customModelName || '').slice(0, 80),
    visibleInScene: src.visibleInScene !== false,
    animationTypes,
    animations,
  };
}

export function defaultCharacterConfig(overrides = {}) {
  return normalizeCharacterConfig(overrides);
}

/**
 * Evaluates a single keyframe track using Step, Linear, or Smooth Catmull-Rom/Hermite Bezier tangents.
 */
export function evaluateCurveKeyframes(keyframes, time, duration = 1.0, loop = true) {
  if (!Array.isArray(keyframes) || !keyframes.length) return 0;
  if (keyframes.length === 1) return keyframes[0].v;
  const dur = Math.max(1e-4, Number(duration) || keyframes[keyframes.length - 1].t || 1);
  let t = Number(time) || 0;
  if (loop) {
    t = ((t % dur) + dur) % dur;
  } else {
    t = Math.max(0, Math.min(dur, t));
  }

  if (t <= keyframes[0].t) return keyframes[0].v;
  const last = keyframes[keyframes.length - 1];
  if (t >= last.t) return last.v;

  let i1 = 1;
  while (i1 < keyframes.length && keyframes[i1].t < t) i1++;
  const k0 = keyframes[i1 - 1];
  const k1 = keyframes[i1];
  if (k0.tangent === 'step') return k0.v;

  const span = Math.max(1e-5, k1.t - k0.t);
  const u = (t - k0.t) / span;
  if (k0.tangent === 'linear') {
    return k0.v + (k1.v - k0.v) * u;
  }

  // Smooth Hermite / Bezier interpolation using finite-difference slopes
  const prev = keyframes[Math.max(0, i1 - 2)];
  const next = keyframes[Math.min(keyframes.length - 1, i1 + 1)];
  const m0 = (i1 - 1 === 0)
    ? (k1.v - k0.v)
    : ((k1.v - prev.v) / Math.max(1e-5, k1.t - prev.t)) * span * 0.85;
  const m1 = (i1 === keyframes.length - 1)
    ? (k1.v - k0.v)
    : ((next.v - k0.v) / Math.max(1e-5, next.t - k0.t)) * span * 0.85;

  const u2 = u * u, u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1;
  const h10 = u3 - 2 * u2 + u;
  const h01 = -2 * u3 + 3 * u2;
  const h11 = u3 - u2;
  return h00 * k0.v + h10 * m0 + h01 * k1.v + h11 * m1;
}

export function evaluateClipPose(clip, elapsedSec) {
  const pose = {};
  if (!clip || !Array.isArray(clip.tracks)) return pose;
  const speed = Number(clip.speed) || 1;
  const amp = Number.isFinite(Number(clip.amplitude)) ? Number(clip.amplitude) : 1;
  const t = elapsedSec * speed;
  for (const tr of clip.tracks) {
    const val = evaluateCurveKeyframes(tr.keyframes, t, clip.duration, clip.loop !== false);
    if (!pose[tr.bone]) pose[tr.bone] = {};
    pose[tr.bone][tr.prop] = val * amp;
  }
  return pose;
}

// Clip editing operations (Maya/Blender timeline tools)
export function scaleClipSpeed(clip, factor) {
  const f = Math.max(0.1, Math.min(5, Number(factor) || 1));
  return {
    ...clip,
    duration: Math.max(0.1, Math.round((clip.duration / f) * 1000) / 1000),
    tracks: (clip.tracks || []).map(tr => ({
      ...tr,
      keyframes: tr.keyframes.map(k => ({ ...k, t: Math.round((k.t / f) * 10000) / 10000 })),
    })),
  };
}

export function scaleClipAmplitude(clip, factor) {
  const f = Math.max(0, Math.min(3, Number(factor) || 1));
  return {
    ...clip,
    tracks: (clip.tracks || []).map(tr => {
      const avg = tr.keyframes.length ? tr.keyframes.reduce((s, k) => s + k.v, 0) / tr.keyframes.length : 0;
      return {
        ...tr,
        keyframes: tr.keyframes.map(k => ({ ...k, v: Math.round((avg + (k.v - avg) * f) * 10000) / 10000 })),
      };
    }),
  };
}

export function trimClip(clip, startT, endT) {
  const s = Math.max(0, Number(startT) || 0);
  const e = Math.max(s + 0.1, Math.min(clip.duration, Number(endT) || clip.duration));
  const nextDur = Math.round((e - s) * 1000) / 1000;
  return {
    ...clip,
    duration: nextDur,
    tracks: (clip.tracks || []).map(tr => {
      const v0 = evaluateCurveKeyframes(tr.keyframes, s, clip.duration, false);
      const v1 = evaluateCurveKeyframes(tr.keyframes, e, clip.duration, false);
      const inner = tr.keyframes
        .filter(k => k.t > s + 1e-4 && k.t < e - 1e-4)
        .map(k => ({ ...k, t: Math.round((k.t - s) * 10000) / 10000 }));
      return {
        ...tr,
        keyframes: [
          { t: 0, v: Math.round(v0 * 10000) / 10000, tangent: tr.keyframes[0]?.tangent || 'bezier' },
          ...inner,
          { t: nextDur, v: Math.round(v1 * 10000) / 10000, tangent: tr.keyframes[tr.keyframes.length - 1]?.tangent || 'bezier' },
        ],
      };
    }),
  };
}

export function mirrorClipLR(clip) {
  const swapBone = b => {
    if (b.endsWith('L')) return b.slice(0, -1) + 'R';
    if (b.endsWith('R')) return b.slice(0, -1) + 'L';
    return b;
  };
  return {
    ...clip,
    tracks: (clip.tracks || []).map(tr => {
      const nb = swapBone(tr.bone);
      const flipSign = tr.prop === 'ry' || tr.prop === 'rz' ? -1 : 1;
      return {
        ...tr,
        bone: nb,
        id: `${nb}.${tr.prop}`,
        keyframes: tr.keyframes.map(k => ({ ...k, v: k.v * flipSign })),
      };
    }),
  };
}

export function smoothClipTracks(clip, factor = 0.45) {
  const w = Math.max(0.05, Math.min(0.95, Number(factor) || 0.45));
  return {
    ...clip,
    tracks: (clip.tracks || []).map(tr => ({
      ...tr,
      keyframes: tr.keyframes.map((k, idx, arr) => {
        if (idx === 0 || idx === arr.length - 1) return { ...k };
        const neighborAvg = 0.5 * (arr[idx - 1].v + arr[idx + 1].v);
        return { ...k, v: Math.round((k.v * (1 - w) + neighborAvg * w) * 10000) / 10000 };
      }),
    })),
  };
}

export function formatKeyLabel(code) {
  if (!code) return '';
  const map = {
    ShiftLeft: 'L-Shift', ShiftRight: 'R-Shift', Shift: 'Shift',
    ControlLeft: 'L-Ctrl', ControlRight: 'R-Ctrl', Control: 'Ctrl',
    AltLeft: 'L-Alt', AltRight: 'R-Alt', Alt: 'Alt',
    Space: 'Space', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  };
  if (map[code]) return map[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return code;
}

/**
 * Resolves which animation type should play based on currently held keys, toggled click-mode types,
 * and movement input state. Custom non-builtin types take priority when triggered, followed by jump/crouch/run/slow_walk/walk/idle.
 */
export function resolveActiveAnimationType(animationTypes, { pressedKeys = new Set(), toggledTypes = new Set(), isMoving = false } = {}) {
  const matchKeys = keys => Array.isArray(keys) && keys.some(k => pressedKeys.has(k) || pressedKeys.has(k.toLowerCase()));
  const byId = new Map((animationTypes || []).map(t => [t.id, t]));

  const isTypeActive = t => {
    if (!t || t.mode === 'auto') return false;
    if (t.id === 'walk') return isMoving || matchKeys(t.keys);
    const keyMatched = t.mode === 'click' ? toggledTypes.has(t.id) : matchKeys(t.keys);
    if (!keyMatched) return false;
    if (t.requiresMove && !isMoving && !matchKeys(DEFAULT_MOVEMENT_KEYS)) return false;
    return true;
  };

  // Custom user-defined types first
  for (const t of animationTypes || []) {
    if (!t.builtin && isTypeActive(t)) return t;
  }
  for (const id of ['jump', 'crouch', 'run', 'slow_walk', 'walk']) {
    const t = byId.get(id);
    if (t && isTypeActive(t)) return t;
  }
  return byId.get('idle') || (animationTypes && animationTypes[0]) || null;
}

export function buildParametricCharacter(THREE, config = {}) {
  const cfg = normalizeCharacterConfig(config);
  const root = new THREE.Group();
  root.name = '__rta_character_rig__';
  root.userData.rta_character = true;

  const hScale = (cfg.height / 1.75) * cfg.scale;
  const bScale = cfg.build * cfg.scale;
  const sScale = cfg.shoulderWidth;
  const headS = cfg.headScale;

  const mPrimary = new THREE.MeshStandardMaterial({ color: cfg.primaryColor, roughness: 0.48, metalness: 0.12 });
  const mSecondary = new THREE.MeshStandardMaterial({ color: cfg.secondaryColor, roughness: 0.62, metalness: 0.1 });
  const mAccent = new THREE.MeshStandardMaterial({ color: cfg.accentColor, roughness: 0.3, metalness: 0.35, emissive: cfg.accentColor, emissiveIntensity: 0.25 });
  const mSkin = new THREE.MeshStandardMaterial({ color: cfg.skinColor, roughness: 0.58, metalness: 0.02 });

  const bones = { root };
  const pelvis = new THREE.Group();
  pelvis.name = 'pelvis';
  const hipY = 0.88 * hScale;
  pelvis.position.set(0, hipY, 0);
  root.add(pelvis);
  bones.pelvis = pelvis;

  const pelvisMesh = new THREE.Mesh(new THREE.BoxGeometry(0.28 * bScale, 0.14 * hScale, 0.18 * bScale), mSecondary);
  pelvisMesh.castShadow = true;
  pelvis.add(pelvisMesh);

  const spine = new THREE.Group();
  spine.name = 'spine';
  spine.position.set(0, 0.08 * hScale, 0);
  pelvis.add(spine);
  bones.spine = spine;

  const torsoMesh = new THREE.Mesh(new THREE.BoxGeometry(0.32 * bScale * sScale, 0.44 * hScale, 0.2 * bScale), mPrimary);
  torsoMesh.position.set(0, 0.22 * hScale, 0);
  torsoMesh.castShadow = true;
  spine.add(torsoMesh);

  const chestBadge = new THREE.Mesh(new THREE.BoxGeometry(0.14 * bScale, 0.05 * hScale, 0.02 * bScale), mAccent);
  chestBadge.position.set(0, 0.30 * hScale, 0.105 * bScale);
  spine.add(chestBadge);

  const head = new THREE.Group();
  head.name = 'head';
  head.position.set(0, 0.48 * hScale, 0);
  spine.add(head);
  bones.head = head;

  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.12 * headS * cfg.scale, 18, 14), mSkin);
  headMesh.position.set(0, 0.12 * headS * cfg.scale, 0);
  headMesh.castShadow = true;
  head.add(headMesh);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.17 * headS * cfg.scale, 0.045 * headS * cfg.scale, 0.08 * headS * cfg.scale), mAccent);
  visor.position.set(0, 0.13 * headS * cfg.scale, 0.095 * headS * cfg.scale);
  head.add(visor);

  const buildArm = (side, name) => {
    const sign = side === 'L' ? -1 : 1;
    const arm = new THREE.Group();
    arm.name = name;
    arm.position.set(sign * 0.21 * bScale * sScale, 0.41 * hScale, 0);
    spine.add(arm);
    bones[name] = arm;

    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.048 * bScale, 0.22 * hScale, 4, 10), mPrimary);
    upper.position.set(0, -0.14 * hScale, 0);
    upper.castShadow = true;
    arm.add(upper);

    const forearm = new THREE.Group();
    forearm.name = `forearm${side}`;
    forearm.position.set(0, -0.28 * hScale, 0);
    arm.add(forearm);
    bones[`forearm${side}`] = forearm;

    const lower = new THREE.Mesh(new THREE.CapsuleGeometry(0.042 * bScale, 0.20 * hScale, 4, 10), mSkin);
    lower.position.set(0, -0.13 * hScale, 0);
    lower.castShadow = true;
    forearm.add(lower);
  };
  buildArm('L', 'armL');
  buildArm('R', 'armR');

  const buildLeg = (side, name) => {
    const sign = side === 'L' ? -1 : 1;
    const thigh = new THREE.Group();
    thigh.name = name;
    thigh.position.set(sign * 0.095 * bScale, -0.05 * hScale, 0);
    pelvis.add(thigh);
    bones[name] = thigh;

    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.064 * bScale, 0.30 * hScale, 4, 10), mSecondary);
    upper.position.set(0, -0.19 * hScale, 0);
    upper.castShadow = true;
    thigh.add(upper);

    const shin = new THREE.Group();
    shin.name = `shin${side}`;
    shin.position.set(0, -0.40 * hScale, 0);
    thigh.add(shin);
    bones[`shin${side}`] = shin;

    const lower = new THREE.Mesh(new THREE.CapsuleGeometry(0.052 * bScale, 0.29 * hScale, 4, 10), mSecondary);
    lower.position.set(0, -0.18 * hScale, 0);
    lower.castShadow = true;
    shin.add(lower);

    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.095 * bScale, 0.06 * hScale, 0.20 * cfg.scale), mAccent);
    shoe.position.set(0, -0.37 * hScale, 0.045 * cfg.scale);
    shoe.castShadow = true;
    shin.add(shoe);
  };
  buildLeg('L', 'thighL');
  buildLeg('R', 'thighR');

  root.userData.bones = bones;
  root.userData.basePelvisY = hipY;
  return root;
}

export function applyPoseToRig(rig, pose) {
  const bones = rig?.userData?.bones;
  if (!bones || !pose) return;
  const baseY = rig.userData.basePelvisY ?? 0.88;
  for (const [boneName, bone] of Object.entries(bones)) {
    if (!bone || boneName === 'root') continue;
    const p = pose[boneName] || {};
    bone.rotation.set(Number(p.rx) || 0, Number(p.ry) || 0, Number(p.rz) || 0);
    if (boneName === 'pelvis') {
      bone.position.y = baseY + (Number(p.py) || 0);
    }
  }
}

export function extractClipsFromGLTF(gltf, typeFallback = 'walk') {
  const clips = [];
  for (let i = 0; i < (gltf?.animations?.length || 0); i++) {
    const src = gltf.animations[i];
    const dur = Math.max(0.1, Number(src.duration) || 1.0);
    const tracks = [];
    for (const tr of (src.tracks || []).slice(0, 12)) {
      const nameLow = String(tr.name || '').toLowerCase();
      let bone = 'spine', prop = 'rx';
      if (/left.*arm|arm.*l|shoulder.*l/.test(nameLow)) bone = 'armL';
      else if (/right.*arm|arm.*r|shoulder.*r/.test(nameLow)) bone = 'armR';
      else if (/left.*leg|thigh.*l|upleg.*l/.test(nameLow)) bone = 'thighL';
      else if (/right.*leg|thigh.*r|upleg.*r/.test(nameLow)) bone = 'thighR';
      else if (/hips|pelvis|root/.test(nameLow)) { bone = 'pelvis'; prop = tr.name.endsWith('.position') ? 'py' : 'ry'; }
      const times = tr.times || [];
      const vals = tr.values || [];
      const stride = Math.max(1, Math.round(vals.length / Math.max(1, times.length)));
      const step = Math.max(1, Math.floor(times.length / 16));
      const kfs = [];
      for (let j = 0; j < times.length; j += step) {
        kfs.push({ t: Math.round(times[j] * 1000) / 1000, v: Math.round((vals[j * stride] || 0) * 1000) / 1000, tangent: 'bezier' });
      }
      if (kfs.length >= 2) tracks.push({ id: `${bone}.${prop}`, bone, prop, keyframes: kfs });
    }
    clips.push({
      id: `imp_${Date.now()}_${i}`,
      name: src.name || `Imported Anim ${i + 1}`,
      type: typeFallback,
      duration: Math.round(dur * 1000) / 1000,
      loop: true,
      speed: 1.0,
      amplitude: 1.0,
      source: 'imported',
      tracks: tracks.length ? tracks : defaultAnimationClips()[1].tracks,
    });
  }
  return clips;
}

export class CharacterRuntimeController {
  constructor(rig, config) {
    this.rig = rig;
    this.config = normalizeCharacterConfig(config);
    this.pressedKeys = new Set();
    this.toggledTypes = new Set();
    this.time = 0;
    this.activeTypeId = 'idle';
    this.currentPose = {};
  }
  onKeyDown(code) {
    if (!code) return;
    this.pressedKeys.add(code);
    for (const t of this.config.animationTypes) {
      if (t.mode === 'click' && t.keys.includes(code)) {
        if (this.toggledTypes.has(t.id)) this.toggledTypes.delete(t.id);
        else this.toggledTypes.add(t.id);
      }
    }
  }
  onKeyUp(code) {
    this.pressedKeys.delete(code);
  }
  update(dt, { isMoving = false } = {}) {
    const activeType = resolveActiveAnimationType(this.config.animationTypes, {
      pressedKeys: this.pressedKeys,
      toggledTypes: this.toggledTypes,
      isMoving,
    });
    this.activeTypeId = activeType?.id || 'idle';
    const clip = this.config.animations.find(c => c.id === activeType?.clipId)
      || this.config.animations.find(c => c.type === this.activeTypeId)
      || this.config.animations[0];
    this.time += Math.max(0, dt || 0);
    if (activeType?.mode === 'click' && clip && !clip.loop && this.time > clip.duration) {
      this.toggledTypes.delete(activeType.id);
    }
    const targetPose = evaluateClipPose(clip, this.time);
    const blend = Math.min(1, (dt || 0.016) * 14);
    for (const bone of new Set([...Object.keys(this.currentPose), ...Object.keys(targetPose)])) {
      const dst = this.currentPose[bone] || (this.currentPose[bone] = {});
      const src = targetPose[bone] || {};
      for (const prop of new Set([...Object.keys(dst), ...Object.keys(src)])) {
        dst[prop] = (dst[prop] || 0) + ((src[prop] || 0) - (dst[prop] || 0)) * blend;
      }
    }
    if (this.rig) applyPoseToRig(this.rig, this.currentPose);
    return { activeType, clip, pose: this.currentPose };
  }
}
