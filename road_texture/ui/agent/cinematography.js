// Cinematography, Physical Camera Optics, Trajectory Choreography, Color Science & NLE Planner
// Pure math + scene-geometry helpers usable in both live Three.js viewport and headless Node tests.

export const CINEMA_SENSORS = {
  '35mm':    { label: '35mm Full Frame', width: 36.0, height: 24.0, coc: 0.03 },
  'super35': { label: 'Super 35 Cinema', width: 24.89, height: 18.66, coc: 0.021 },
  'apsc':    { label: 'APS-C', width: 23.6, height: 15.6, coc: 0.019 },
  'mft':     { label: 'Micro 4/3', width: 17.3, height: 13.0, coc: 0.015 },
  'medium':  { label: 'Medium Format', width: 43.8, height: 32.9, coc: 0.036 },
  'imax':    { label: 'IMAX 65mm', width: 70.4, height: 52.6, coc: 0.05 },
  'anamorphic': { label: '35mm Anamorphic 2x', width: 36.0, height: 15.1, coc: 0.025 },
};

export const CINEMA_ASPECTS = {
  '16:9': { ratio: 16 / 9, label: '16:9 Widescreen UHD' },
  '21:9': { ratio: 2.39, label: '2.39:1 Cinemascope' },
  '4:3':  { ratio: 4 / 3, label: '4:3 Classic Academy' },
  '1:1':  { ratio: 1, label: '1:1 Square Social' },
  '9:16': { ratio: 9 / 16, label: '9:16 Vertical Reel' },
};

export const CINEMA_RES = {
  '720p':  { w: 1280, h: 720, label: '720p HD' },
  '1080p': { w: 1920, h: 1080, label: '1080p Full HD' },
  '1440p': { w: 2560, h: 1440, label: '1440p QHD' },
  '4k':    { w: 3840, h: 2160, label: '4K UHD' },
};

export const COLOR_GRADE_RECIPES = {
  neutral: {
    label: 'Neutral REC.709', lut: 'neutral',
    exposure: 0, contrast: 1.0, pivot: 0.5, saturation: 1.0, colorBoost: 0,
    temp: 0, tint: 0, highlights: 0, shadows: 0, midtone: 0, vignette: 0, grain: 0,
    liftX: 0, liftY: 0, liftL: 0, gammaX: 0, gammaY: 0, gammaL: 0, gainX: 0, gainY: 0, gainL: 0,
  },
  archviz: {
    label: 'ArchViz Crisp Daylight', lut: 'archviz',
    exposure: 0.08, contrast: 1.08, pivot: 0.52, saturation: 1.12, colorBoost: 0.08,
    temp: 8, tint: 2, highlights: -0.06, shadows: 0.08, midtone: 0.14, vignette: 0.14, grain: 0.02,
    liftX: -0.04, liftY: -0.02, liftL: -0.02, gammaX: 0.02, gammaY: 0.01, gammaL: 0.02, gainX: 0.05, gainY: 0.03, gainL: 0.04,
  },
  tealOrange: {
    label: 'Cinema Teal & Orange', lut: 'tealOrange',
    exposure: 0.04, contrast: 1.2, pivot: 0.48, saturation: 1.2, colorBoost: 0.14,
    temp: 16, tint: -8, highlights: -0.08, shadows: -0.06, midtone: 0.1, vignette: 0.24, grain: 0.08,
    liftX: -0.22, liftY: 0.08, liftL: -0.04, gammaX: 0.14, gammaY: 0.05, gammaL: 0, gainX: 0.18, gainY: 0.08, gainL: 0.05,
  },
  cinemaCold: {
    label: 'Nordic Thriller Cold', lut: 'cinemaCold',
    exposure: -0.04, contrast: 1.16, pivot: 0.46, saturation: 0.85, colorBoost: -0.05,
    temp: -18, tint: 4, highlights: -0.1, shadows: -0.08, midtone: 0.12, vignette: 0.28, grain: 0.1,
    liftX: -0.18, liftY: -0.12, liftL: -0.05, gammaX: -0.1, gammaY: -0.05, gammaL: -0.02, gainX: -0.06, gainY: 0.02, gainL: 0,
  },
  goldenHour: {
    label: 'Golden Hour Sunset', lut: 'goldenHour',
    exposure: 0.1, contrast: 1.12, pivot: 0.52, saturation: 1.26, colorBoost: 0.18,
    temp: 28, tint: 6, highlights: -0.08, shadows: 0.1, midtone: 0.08, vignette: 0.2, grain: 0.06,
    liftX: 0.08, liftY: 0.03, liftL: 0.02, gammaX: 0.18, gammaY: 0.12, gammaL: 0.04, gainX: 0.22, gainY: 0.12, gainL: 0.06,
  },
  noir: {
    label: 'Classic Film Noir B&W', lut: 'noir',
    exposure: 0.02, contrast: 1.38, pivot: 0.45, saturation: 0, colorBoost: 0,
    temp: 0, tint: 0, highlights: 0.12, shadows: -0.18, midtone: 0.2, vignette: 0.38, grain: 0.22,
    liftX: 0, liftY: 0, liftL: -0.08, gammaX: 0, gammaY: 0, gammaL: 0.02, gainX: 0, gainY: 0, gainL: 0.12,
  },
  kodak2383: {
    label: 'Kodak 2383 Print Emulation', lut: 'archviz',
    exposure: 0.05, contrast: 1.22, pivot: 0.49, saturation: 1.15, colorBoost: 0.12,
    temp: 10, tint: -3, highlights: -0.12, shadows: -0.1, midtone: 0.15, vignette: 0.22, grain: 0.14,
    liftX: -0.08, liftY: 0.06, liftL: -0.04, gammaX: 0.08, gammaY: 0.04, gammaL: 0, gainX: 0.14, gainY: 0.09, gainL: 0.04,
  },
  moodyNight: {
    label: 'Moody Night Blue Hour', lut: 'cinemaCold',
    exposure: -0.06, contrast: 1.24, pivot: 0.44, saturation: 1.05, colorBoost: 0.06,
    temp: -22, tint: 8, highlights: 0.1, shadows: -0.12, midtone: 0.1, vignette: 0.32, grain: 0.12,
    liftX: -0.24, liftY: -0.14, liftL: -0.06, gammaX: -0.12, gammaY: -0.04, gammaL: -0.03, gainX: 0.06, gainY: 0.04, gainL: 0.04,
  },
  pastelAiry: {
    label: 'Airy Editorial Soft', lut: 'archviz',
    exposure: 0.16, contrast: 0.92, pivot: 0.56, saturation: 0.95, colorBoost: 0.05,
    temp: 6, tint: 3, highlights: -0.06, shadows: 0.22, midtone: -0.04, vignette: 0.08, grain: 0.02,
    liftX: 0.03, liftY: 0.02, liftL: 0.06, gammaX: 0.02, gammaY: 0.02, gammaL: 0.04, gainX: 0.04, gainY: 0.02, gainL: 0.02,
  },
  vintage70s: {
    label: '70s Vintage Fade', lut: 'goldenHour',
    exposure: 0.04, contrast: 0.96, pivot: 0.54, saturation: 0.9, colorBoost: -0.04,
    temp: 18, tint: -6, highlights: -0.15, shadows: 0.16, midtone: -0.06, vignette: 0.28, grain: 0.24,
    liftX: 0.06, liftY: 0.12, liftL: 0.08, gammaX: 0.12, gammaY: 0.08, gammaL: 0.02, gainX: 0.1, gainY: 0.06, gainL: -0.02,
  },
};

export const SHOT_ARCHETYPES = {
  establishing: { label: 'Establishing Wide', focal: 24, distMul: 2.1, elevDeg: 22, azimDeg: 38, yRatio: 0.35 },
  hero:         { label: 'Hero Three-Quarter', focal: 35, distMul: 1.55, elevDeg: 14, azimDeg: 42, yRatio: 0.28 },
  lowAngle:     { label: 'Dramatic Low Angle', focal: 28, distMul: 1.25, elevDeg: -4, azimDeg: 32, yRatio: 0.14 },
  highAngle:    { label: 'High Architectural', focal: 35, distMul: 1.85, elevDeg: 42, azimDeg: 48, yRatio: 0.45 },
  birdEye:      { label: 'Aerial Bird\'s-Eye', focal: 24, distMul: 2.4, elevDeg: 72, azimDeg: 25, yRatio: 0.5 },
  wormEye:      { label: 'Monumental Worm\'s-Eye', focal: 20, distMul: 1.1, elevDeg: -10, azimDeg: 20, yRatio: 0.08 },
  streetLevel:  { label: 'Human Street-Level', focal: 35, distMul: 1.4, elevDeg: 2, azimDeg: 18, yRatio: 0.12 },
  detail:       { label: 'Portrait / Detail Telephoto', focal: 85, distMul: 1.15, elevDeg: 8, azimDeg: 28, yRatio: 0.45, fstop: 2.0, dof: true },
  profile:      { label: 'Clean Side Profile', focal: 50, distMul: 1.75, elevDeg: 6, azimDeg: 90, yRatio: 0.4 },
  symmetricFront: { label: 'Symmetric Two-Point Front', focal: 35, distMul: 1.65, elevDeg: 4, azimDeg: 0, yRatio: 0.35, autoVerticalTilt: true },
  sunsetSilhouette: { label: 'Rim-Lit Backlight', focal: 50, distMul: 1.6, elevDeg: 10, azimDeg: 145, yRatio: 0.3 },
};

export const MONTAGE_TEMPLATES = {
  commercial15: { label: 'Commercial Highlight (15s)', transition: 'fx_dissolve', paceSec: 3.5, lut: 'archviz', aspect: '16:9', fps: 30 },
  reelVertical: { label: 'Social Vertical Reel (9:16)', transition: 'fx_zoom', paceSec: 2.6, lut: 'tealOrange', aspect: '9:16', fps: 30 },
  architecturalSlow: { label: 'Architectural Elegance (Slow)', transition: 'fx_dissolve', paceSec: 5.5, lut: 'archviz', aspect: '21:9', fps: 24 },
  dynamicTrailer: { label: 'Dynamic Showcase Cut', transition: 'fx_slide', paceSec: 2.2, lut: 'kodak2383', aspect: '16:9', fps: 60 },
  moodyCinema: { label: 'Moody Film Anthology', transition: 'fx_dipblack', paceSec: 4.5, lut: 'moodyNight', aspect: '21:9', fps: 24 },
};

// ---------------- Optical Mathematics ----------------

export function focalToFovDeg(focalMm, sensorWidthMm = 36, aspect = 16 / 9) {
  const sensorH = Math.max(4, sensorWidthMm / Math.max(0.35, aspect));
  return Number((2 * Math.atan(sensorH / (2 * Math.max(6, focalMm))) * 180 / Math.PI).toFixed(2));
}

export function fovToFocalMm(fovDeg, sensorWidthMm = 36, aspect = 16 / 9) {
  const sensorH = Math.max(4, sensorWidthMm / Math.max(0.35, aspect));
  const rad = Math.max(4, Math.min(145, fovDeg)) * Math.PI / 180;
  return Number((sensorH / (2 * Math.tan(rad / 2))).toFixed(2));
}

export function resolutionFor(resKey = '1080p', aspectKey = '16:9') {
  const base = CINEMA_RES[resKey] || CINEMA_RES['1080p'];
  const asp = (CINEMA_ASPECTS[aspectKey] || CINEMA_ASPECTS['16:9']).ratio;
  if (asp >= 1) {
    const w = Math.round(base.w / 2) * 2;
    const h = Math.max(240, Math.round((w / asp) / 2) * 2);
    return { width: w, height: h, aspect: asp };
  }
  const h = Math.round(base.w / 2) * 2;
  const w = Math.max(240, Math.round((h * asp) / 2) * 2);
  return { width: w, height: h, aspect: asp };
}

export function computeDofMetrics({ focalMm = 35, fstop = 4, focusDistM = 15, sensorKey = '35mm' } = {}) {
  const sensor = CINEMA_SENSORS[sensorKey] || CINEMA_SENSORS['35mm'];
  const f = Math.max(8, focalMm) / 1000;
  const N = Math.max(1.0, fstop);
  const c = sensor.coc / 1000;
  const s = Math.max(0.3, focusDistM);
  const H = (f * f) / (N * c) + f;
  const nearM = (H * s) / (H + (s - f));
  const farM = s < H ? (H * s) / Math.max(1e-4, H - (s - f)) : Infinity;
  return {
    hyperfocalM: Number(H.toFixed(2)),
    nearM: Number(Math.max(0.05, nearM).toFixed(2)),
    farM: Number.isFinite(farM) ? Number(farM.toFixed(2)) : Infinity,
    blurStrength: Number(((focalMm / 50) * (2.8 / N)).toFixed(2)),
  };
}

// ---------------- Vector & Geometry Utilities ----------------

export function v3(x = 0, y = 0, z = 0) {
  return Array.isArray(x) ? [Number(x[0]) || 0, Number(x[1]) || 0, Number(x[2]) || 0] : [Number(x) || 0, Number(y) || 0, Number(z) || 0];
}
export const vAdd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const vSub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const vScale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const vLen = (a) => Math.hypot(a[0], a[1], a[2]);
export const vNorm = (a) => { const l = vLen(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const vDot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const vLerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export const EASINGS = {
  linear: t => t,
  smoothstep: t => t * t * (3 - 2 * t),
  easeInOutSine: t => -(Math.cos(Math.PI * t) - 1) / 2,
  easeInOutCubic: t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,
  easeInOutQuint: t => t < 0.5 ? 16 * t * t * t * t * t : 1 - Math.pow(-2 * t + 2, 5) / 2,
  easeOutQuart: t => 1 - Math.pow(1 - t, 4),
  easeInQuart: t => t * t * t * t,
  dramatic: t => {
    const s = Math.sin(Math.PI * clamp(t, 0, 1) * 0.5);
    return 0.65 * (t * t * (3 - 2 * t)) + 0.35 * (s * s);
  },
};

export function easeValue(t, name = 'easeInOutCubic') {
  const u = clamp(t, 0, 1);
  return (EASINGS[name] || EASINGS.easeInOutCubic)(u);
}

// Compute safe position above ground & outside obstructing bounding boxes
export function enforceSightlineSafety(pos, target, obstacles = [], { minGroundY = 0.7, clearance = 1.6 } = {}) {
  const p = [...pos];
  if (p[1] < minGroundY) p[1] = minGroundY;
  for (const box of obstacles) {
    if (!box?.min || !box?.max) continue;
    const expanded = {
      min: [box.min[0] - clearance, box.min[1] - clearance, box.min[2] - clearance],
      max: [box.max[0] + clearance, box.max[1] + clearance, box.max[2] + clearance],
    };
    const inside = p[0] >= expanded.min[0] && p[0] <= expanded.max[0]
      && p[1] >= expanded.min[1] && p[1] <= expanded.max[1]
      && p[2] >= expanded.min[2] && p[2] <= expanded.max[2];
    if (inside) {
      const topClear = expanded.max[1] + 0.5;
      const radialOut = vNorm([p[0] - target[0], 0, p[2] - target[2]]);
      if (topClear - p[1] < 4.5) {
        p[1] = topClear;
      } else {
        p[0] += radialOut[0] * (clearance + 1.2);
        p[2] += radialOut[2] * (clearance + 1.2);
      }
    }
  }
  return p.map(n => Number(n.toFixed(3)));
}

export function extractSceneMetrics(THREE, root, targetObjects = []) {
  const box = new THREE.Box3();
  const obstacles = [];
  if (targetObjects.length) {
    for (const o of targetObjects) {
      if (!o) continue;
      const b = new THREE.Box3().setFromObject(o);
      if (!b.isEmpty()) box.union(b);
    }
  }
  if (box.isEmpty() && root) box.setFromObject(root);
  if (box.isEmpty()) {
    return {
      empty: true,
      center: [0, 2, 0],
      size: [20, 6, 20],
      radius: 14,
      minY: 0,
      maxY: 6,
      obstacles: [],
    };
  }
  if (root && typeof root.traverse === 'function') {
    root.children?.forEach(ch => {
      if (!ch.visible) return;
      const b = new THREE.Box3().setFromObject(ch);
      if (!b.isEmpty()) {
        const s = b.getSize(new THREE.Vector3());
        if (s.y > 1.5 && s.x < 120 && s.z < 120) {
          obstacles.push({ min: b.min.toArray(), max: b.max.toArray(), name: ch.name || '' });
        }
      }
    });
  }
  const c = box.getCenter(new THREE.Vector3());
  const sz = box.getSize(new THREE.Vector3());
  const r = Math.max(2.5, sz.length() / 2);
  return {
    empty: false,
    center: c.toArray(),
    size: sz.toArray(),
    radius: r,
    minY: box.min.y,
    maxY: box.max.y,
    obstacles: obstacles.slice(0, 64),
  };
}

// ---------------- Framing & Placement Solvers ----------------

export function computeFramingPose({
  center = [0, 2, 0],
  size = [20, 8, 20],
  radius = 14,
  minY = 0,
  archetype = 'hero',
  focal = null,
  fov = null,
  aspect = 16 / 9,
  sensorWidth = 36,
  azimuthDeg = null,
  elevDeg = null,
  distance = null,
  ruleOfThirds = 0, // -1 left third, 0 center, +1 right third
  obstacles = [],
} = {}) {
  const arch = SHOT_ARCHETYPES[archetype] || SHOT_ARCHETYPES.hero;
  const effFocal = focal || arch.focal || 35;
  const effFov = fov || focalToFovDeg(effFocal, sensorWidth, aspect);
  const halfFovRad = (effFov * Math.PI / 180) * 0.5;
  const fitDist = (radius / Math.max(0.1, Math.sin(halfFovRad))) * (arch.distMul || 1.45);
  const dist = Math.max(2.5, distance != null ? distance : fitDist);
  const az = ((azimuthDeg != null ? azimuthDeg : arch.azimDeg) * Math.PI) / 180;
  const el = ((elevDeg != null ? elevDeg : arch.elevDeg) * Math.PI) / 180;

  const focusY = minY + Math.max(0.8, size[1] * (arch.yRatio ?? 0.35));
  const target = [center[0], focusY, center[2]];

  const cosEl = Math.cos(el);
  const dir = [Math.sin(az) * cosEl, Math.sin(el), Math.cos(az) * cosEl];
  let pos = vAdd(target, vScale(dir, dist));

  if (archetype === 'streetLevel') {
    pos[1] = Math.max(minY + 1.65, pos[1]);
  }
  pos = enforceSightlineSafety(pos, target, obstacles, { minGroundY: minY + 0.65 });

  if (ruleOfThirds !== 0) {
    const right = vNorm([Math.cos(az), 0, -Math.sin(az)]);
    const shift = dist * Math.tan(halfFovRad) * 0.22 * ruleOfThirds;
    target[0] += right[0] * shift;
    target[2] += right[2] * shift;
  }

  return {
    archetype,
    label: arch.label,
    pos: pos.map(n => Number(n.toFixed(3))),
    target: target.map(n => Number(n.toFixed(3))),
    focal: effFocal,
    fov: effFov,
    focusDist: Number(vLen(vSub(pos, target)).toFixed(2)),
    fstop: arch.fstop || 4.0,
    dof: !!arch.dof,
    autoVerticalTilt: !!arch.autoVerticalTilt,
  };
}

// ---------------- Choreographed Camera Trajectory Generators ----------------

export function planOrbitPath({
  center = [0, 2, 0],
  radius = 18,
  minY = 0,
  height = null,
  startAzimDeg = 25,
  sweepDeg = 360,
  elevationDeg = 18,
  fov = 42,
  tiltRise = 0,
  duration = 8,
  samples = 24,
  easing = 'easeInOutSine',
  obstacles = [],
} = {}) {
  const n = Math.max(4, samples);
  const elRad = (elevationDeg * Math.PI) / 180;
  const dist = Math.max(3, radius);
  const shots = [];
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const e = easeValue(u, easing);
    const az = ((startAzimDeg + sweepDeg * e) * Math.PI) / 180;
    const baseY = height != null ? height : center[1] + Math.sin(elRad) * dist;
    const y = Math.max(minY + 1.0, baseY + tiltRise * Math.sin(Math.PI * u));
    const horiz = Math.cos(elRad) * dist;
    const rawPos = [center[0] + Math.sin(az) * horiz, y, center[2] + Math.cos(az) * horiz];
    const safePos = enforceSightlineSafety(rawPos, center, obstacles, { minGroundY: minY + 0.8 });
    shots.push({
      position: safePos,
      target: [...center],
      fov,
      rollDeg: 0,
      t: Number((u * duration).toFixed(3)),
    });
  }
  return { kind: 'orbit', duration, fov, sweepDeg, shots };
}

export function planDollyPath({
  startPos,
  target,
  center = [0, 2, 0],
  radius = 18,
  minY = 0,
  move = 'pushIn', // 'pushIn' | 'pullOut' | 'truckLeft' | 'truckRight' | 'pedestalUp' | 'pedestalDown'
  azimuthDeg = 35,
  elevationDeg = 14,
  startDistMul = 1.8,
  endDistMul = 0.8,
  lateralSpanMul = 0.9,
  fov = 40,
  duration = 6,
  samples = 16,
  easing = 'easeInOutCubic',
  obstacles = [],
} = {}) {
  const tgt = target ? [...target] : [...center];
  const az = (azimuthDeg * Math.PI) / 180;
  const el = (elevationDeg * Math.PI) / 180;
  const fwdOut = vNorm([Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)]);
  const right = vNorm([Math.cos(az), 0, -Math.sin(az)]);

  let p0 = startPos ? [...startPos] : vAdd(tgt, vScale(fwdOut, radius * 1.4));
  let p1 = [...p0];

  if (move === 'pushIn') {
    p0 = vAdd(tgt, vScale(fwdOut, Math.max(4, radius * startDistMul)));
    p1 = vAdd(tgt, vScale(fwdOut, Math.max(2.5, radius * endDistMul)));
  } else if (move === 'pullOut') {
    p0 = vAdd(tgt, vScale(fwdOut, Math.max(2.5, radius * endDistMul)));
    p1 = vAdd(tgt, vScale(fwdOut, Math.max(4, radius * startDistMul)));
  } else if (move === 'truckLeft' || move === 'truckRight') {
    const sign = move === 'truckLeft' ? -1 : 1;
    const mid = startPos ? [...startPos] : vAdd(tgt, vScale(fwdOut, radius * 1.35));
    const span = radius * lateralSpanMul * 0.5;
    p0 = vAdd(mid, vScale(right, -sign * span));
    p1 = vAdd(mid, vScale(right, sign * span));
  } else if (move === 'pedestalUp' || move === 'pedestalDown') {
    const lo = Math.max(minY + 1.4, tgt[1] - radius * 0.1);
    const hi = Math.max(lo + 4, tgt[1] + radius * 0.65);
    const base = startPos ? [...startPos] : vAdd(tgt, vScale(fwdOut, radius * 1.35));
    p0 = [base[0], move === 'pedestalUp' ? lo : hi, base[2]];
    p1 = [base[0], move === 'pedestalUp' ? hi : lo, base[2]];
  }

  const n = Math.max(4, samples);
  const shots = [];
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const e = easeValue(u, easing);
    const pos = enforceSightlineSafety(vLerp(p0, p1, e), tgt, obstacles, { minGroundY: minY + 0.7 });
    shots.push({ position: pos, target: tgt, fov, rollDeg: 0, t: Number((u * duration).toFixed(3)) });
  }
  return { kind: 'dolly', move, duration, fov, shots };
}

export function planCranePath({
  center = [0, 2, 0],
  radius = 18,
  minY = 0,
  azimuthDeg = 35,
  direction = 'up', // 'up' | 'down'
  startDistMul = 1.05,
  endDistMul = 1.9,
  startHeight = 1.8,
  endHeightMul = 0.85,
  sweepDeg = 28,
  fov = 38,
  duration = 7,
  samples = 18,
  easing = 'dramatic',
  obstacles = [],
} = {}) {
  const n = Math.max(5, samples);
  const loH = Math.max(minY + 1.3, startHeight);
  const hiH = Math.max(loH + 6, center[1] + radius * endHeightMul);
  const shots = [];
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const p = direction === 'down' ? 1 - easeValue(u, easing) : easeValue(u, easing);
    const az = ((azimuthDeg + sweepDeg * (p - 0.5)) * Math.PI) / 180;
    const dist = radius * (startDistMul + (endDistMul - startDistMul) * p);
    const y = loH + (hiH - loH) * Math.pow(p, 1.15);
    const pos = enforceSightlineSafety(
      [center[0] + Math.sin(az) * dist, y, center[2] + Math.cos(az) * dist],
      center, obstacles, { minGroundY: minY + 0.7 },
    );
    shots.push({ position: pos, target: [...center], fov, rollDeg: 0, t: Number((u * duration).toFixed(3)) });
  }
  return { kind: 'crane', direction, duration, fov, shots };
}

export function planSpiralRevealPath({
  center = [0, 2, 0],
  radius = 18,
  minY = 0,
  turns = 0.75,
  startAzimDeg = 15,
  startDistMul = 0.9,
  endDistMul = 2.0,
  startHeight = 2.0,
  endHeightMul = 0.95,
  fov = 36,
  duration = 9,
  samples = 28,
  obstacles = [],
} = {}) {
  const n = Math.max(8, samples);
  const shots = [];
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const e = easeValue(u, 'easeInOutSine');
    const az = ((startAzimDeg + turns * 360 * e) * Math.PI) / 180;
    const dist = radius * (startDistMul + (endDistMul - startDistMul) * e);
    const y = Math.max(minY + 1.2, startHeight + (radius * endHeightMul) * Math.pow(e, 1.1));
    const pos = enforceSightlineSafety(
      [center[0] + Math.sin(az) * dist, y, center[2] + Math.cos(az) * dist],
      center, obstacles, { minGroundY: minY + 0.7 },
    );
    shots.push({ position: pos, target: [...center], fov, rollDeg: 0, t: Number((u * duration).toFixed(3)) });
  }
  return { kind: 'spiral', duration, fov, shots };
}

// Hitchcock Dolly Zoom (Vertigo Effect): maintains apparent height of subject while shifting distance & focal length inversely
export function planVertigoPath({
  center = [0, 2, 0],
  radius = 18,
  minY = 0,
  azimuthDeg = 30,
  elevationDeg = 8,
  direction = 'pullOutFocalZoom', // 'pullOutFocalZoom' (background rushes closer) | 'pushInFocalWide'
  referenceFov = 45,
  minFov = 22,
  maxFov = 82,
  duration = 5,
  samples = 20,
  easing = 'easeInOutCubic',
  obstacles = [],
} = {}) {
  const az = (azimuthDeg * Math.PI) / 180;
  const el = (elevationDeg * Math.PI) / 180;
  const dir = vNorm([Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)]);
  const refDist = Math.max(5, radius * 1.35);
  const halfHeightAtRef = refDist * Math.tan((referenceFov * Math.PI / 180) * 0.5);

  const fovA = direction === 'pushInFocalWide' ? minFov : maxFov;
  const fovB = direction === 'pushInFocalWide' ? maxFov : minFov;
  const distA = halfHeightAtRef / Math.tan((fovA * Math.PI / 180) * 0.5);
  const distB = halfHeightAtRef / Math.tan((fovB * Math.PI / 180) * 0.5);

  const n = Math.max(6, samples);
  const shots = [];
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const e = easeValue(u, easing);
    const dist = distA + (distB - distA) * e;
    const compFov = Number((2 * Math.atan(halfHeightAtRef / Math.max(1.5, dist)) * 180 / Math.PI).toFixed(2));
    const pos = enforceSightlineSafety(vAdd(center, vScale(dir, dist)), center, obstacles, { minGroundY: minY + 1.0 });
    shots.push({ position: pos, target: [...center], fov: compFov, rollDeg: 0, t: Number((u * duration).toFixed(3)) });
  }
  return { kind: 'vertigo', direction, duration, fovStart: fovA, fovEnd: fovB, shots };
}

export function planFlyoverPath({
  center = [0, 2, 0],
  radius = 20,
  minY = 0,
  maxY = 12,
  azimuthDeg = 45,
  altitudeMul = 0.85,
  bankDeg = 4,
  fov = 34,
  duration = 8,
  samples = 20,
  obstacles = [],
} = {}) {
  const az = (azimuthDeg * Math.PI) / 180;
  const along = [Math.sin(az), 0, Math.cos(az)];
  const side = [Math.cos(az), 0, -Math.sin(az)];
  const alt = Math.max(maxY + 3, center[1] + radius * altitudeMul);
  const span = radius * 2.1;
  const n = Math.max(6, samples);
  const shots = [];
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const e = easeValue(u, 'easeInOutSine');
    const s = -1 + 2 * e;
    const arcSide = Math.sin(Math.PI * u) * radius * 0.45;
    const rawPos = [
      center[0] + along[0] * span * s + side[0] * arcSide,
      alt + Math.sin(Math.PI * u) * (radius * 0.18),
      center[2] + along[2] * span * s + side[2] * arcSide,
    ];
    const pos = enforceSightlineSafety(rawPos, center, obstacles, { minGroundY: minY + 3 });
    const lookTgt = [center[0] + along[0] * span * s * 0.25, center[1], center[2] + along[2] * span * s * 0.25];
    const rollDeg = Number((Math.sin(Math.PI * 2 * u) * bankDeg).toFixed(2));
    shots.push({ position: pos, target: lookTgt, fov, rollDeg, t: Number((u * duration).toFixed(3)) });
  }
  return { kind: 'flyover', duration, fov, shots };
}

export function planWalkthroughPath({
  center = [0, 2, 0],
  radius = 18,
  minY = 0,
  eyeHeight = 1.72,
  azimuthDeg = 20,
  fov = 42,
  duration = 8,
  samples = 20,
  obstacles = [],
} = {}) {
  const az = (azimuthDeg * Math.PI) / 180;
  const along = [Math.sin(az), 0, Math.cos(az)];
  const side = [Math.cos(az), 0, -Math.sin(az)];
  const y = minY + eyeHeight;
  const n = Math.max(6, samples);
  const shots = [];
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const e = easeValue(u, 'easeInOutSine');
    const forwardDist = radius * (1.85 - 1.35 * e);
    const curveSide = Math.sin(u * Math.PI * 1.2) * radius * 0.22;
    const rawPos = [
      center[0] + along[0] * forwardDist + side[0] * curveSide,
      y + Math.sin(u * Math.PI * 6) * 0.04,
      center[2] + along[2] * forwardDist + side[2] * curveSide,
    ];
    const pos = enforceSightlineSafety(rawPos, center, obstacles, { minGroundY: minY + 1.2 });
    const tgt = [center[0] - along[0] * 0.2 * radius, Math.max(y, center[1] * 0.85), center[2] - along[2] * 0.2 * radius];
    shots.push({ position: pos, target: tgt, fov, rollDeg: 0, t: Number((u * duration).toFixed(3)) });
  }
  return { kind: 'walkthrough', duration, fov, shots };
}

// Signature 3-beat Hero Building Cinematic Showcase:
//   Beat 1: dramatic low approach push-in onto facade
//   Beat 2: smooth ~110° sculpted hero arc locked onto hero center
//   Beat 3: graceful ascending crane departure revealing skyline/context
export function planHeroShowcasePath({
  center = [0, 3, 0],
  size = [20, 12, 20],
  radius = 16,
  minY = 0,
  startAzimDeg = 18,
  arcDeg = 115,
  fov = 36,
  duration = 9,
  samples = 28,
  obstacles = [],
} = {}) {
  const n = Math.max(9, samples);
  const r = Math.max(5, radius);
  const shots = [];
  const heroTarget = [center[0], minY + Math.max(1.5, size[1] * 0.42), center[2]];

  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const e = easeValue(u, 'easeInOutSine');
    const az = ((startAzimDeg + arcDeg * e) * Math.PI) / 180;
    // Distance pulls closer slightly in middle beat, widens gently for crane reveal end
    const distMul = u < 0.35
      ? 1.95 - (u / 0.35) * 0.55
      : u < 0.72
        ? 1.4 - ((u - 0.35) / 0.37) * 0.1
        : 1.3 + ((u - 0.72) / 0.28) * 0.65;
    const dist = r * distMul;
    // Height begins at dramatic low angle, settles near hero mid-elevation, climbs to crane vista
    const y = minY + Math.max(1.6,
      u < 0.3
        ? size[1] * (0.14 + 0.18 * (u / 0.3))
        : u < 0.7
          ? size[1] * (0.32 + 0.16 * ((u - 0.3) / 0.4))
          : size[1] * 0.48 + r * 0.55 * Math.pow((u - 0.7) / 0.3, 1.15)
    );
    const rawPos = [
      heroTarget[0] + Math.sin(az) * dist,
      y,
      heroTarget[2] + Math.cos(az) * dist,
    ];
    const safePos = enforceSightlineSafety(rawPos, heroTarget, obstacles, { minGroundY: minY + 1.2 });
    const blendFov = Number((fov + (u < 0.5 ? -3 * (u / 0.5) : -3 + 5 * ((u - 0.5) / 0.5))).toFixed(2));
    shots.push({
      position: safePos,
      target: heroTarget,
      fov: blendFov,
      rollDeg: 0,
      t: Number((u * duration).toFixed(3)),
    });
  }
  return { kind: 'hero', duration, fov, arcDeg, shots };
}

export function planStoryboardRigs(metrics, style = 'architectural') {
  const base = {
    center: metrics?.center || [0, 2, 0],
    size: metrics?.size || [20, 8, 20],
    radius: metrics?.radius || 16,
    minY: metrics?.minY || 0,
    obstacles: metrics?.obstacles || [],
  };
  const rigsByStyle = {
    architectural: [
      { name: 'Cam 01 · Establishing 24mm', archetype: 'establishing', aspect: '16:9' },
      { name: 'Cam 02 · Hero 35mm', archetype: 'hero', aspect: '16:9' },
      { name: 'Cam 03 · Dramatic Low 28mm', archetype: 'lowAngle', aspect: '21:9' },
      { name: 'Cam 04 · Detail 85mm Bokeh', archetype: 'detail', aspect: '16:9' },
      { name: 'Cam 05 · Aerial Overview', archetype: 'highAngle', aspect: '16:9' },
    ],
    commercial: [
      { name: 'Cam 01 · Wide Reveal 24mm', archetype: 'establishing', aspect: '16:9' },
      { name: 'Cam 02 · Street Entry 35mm', archetype: 'streetLevel', aspect: '16:9' },
      { name: 'Cam 03 · Facade Hero 50mm', archetype: 'hero', aspect: '16:9' },
      { name: 'Cam 04 · Telephoto Detail 85mm', archetype: 'detail', aspect: '16:9' },
    ],
    social: [
      { name: 'Cam 01 · Reel Hero 9:16', archetype: 'hero', aspect: '9:16' },
      { name: 'Cam 02 · Low Monument 9:16', archetype: 'lowAngle', aspect: '9:16' },
      { name: 'Cam 03 · Top Plan 9:16', archetype: 'birdEye', aspect: '9:16' },
    ],
  };
  const specs = rigsByStyle[style] || rigsByStyle.architectural;
  return specs.map(sp => {
    const ratio = (CINEMA_ASPECTS[sp.aspect] || CINEMA_ASPECTS['16:9']).ratio;
    const pose = computeFramingPose({ ...base, archetype: sp.archetype, aspect: ratio });
    return {
      name: sp.name,
      aspect: sp.aspect,
      pos: pose.pos,
      target: pose.target,
      focal: pose.focal,
      fov: pose.fov,
      focusDist: pose.focusDist,
      fstop: pose.fstop,
      dof: pose.dof,
      autoVerticalTilt: pose.autoVerticalTilt,
    };
  });
}

// Compute roll / speed curve value per frame
export function rollAtProgress(u, moveSpec = {}) {
  const { dutchStartDeg = 0, dutchEndDeg = 0, bankDeg = 0 } = moveSpec;
  const e = easeValue(u, 'easeInOutSine');
  return dutchStartDeg + (dutchEndDeg - dutchStartDeg) * e + Math.sin(Math.PI * 2 * u) * bankDeg;
}

// Smooth speed-ramp time remapping (maps linear normalized progress u in [0,1] -> warped source progress in [0,1])
export function speedRampProgress(u, curve = 'constant') {
  const x = clamp(u, 0, 1);
  if (curve === 'heroSlowMo') {
    // Fast approach (0..0.28), dreamy half-speed middle showcase (0.28..0.72), crisp exit (0.72..1)
    if (x < 0.28) return 0.38 * (x / 0.28);
    if (x < 0.72) return 0.38 + 0.24 * ((x - 0.28) / 0.44);
    return 0.62 + 0.38 * ((x - 0.72) / 0.28);
  }
  if (curve === 'easeApproach') {
    return 0.55 * x + 0.45 * easeValue(x, 'easeInOutCubic');
  }
  return x;
}

function defaultThreeRaycaster(THREE, world, heroIds = []) {
  if (!THREE || !world) return null;
  const heroSet = new Set((heroIds || []).map(String));
  const candidates = [];
  const belongsToHero = (obj) => {
    let cur = obj;
    while (cur) {
      const cid = cur.userData?.road_object?.copy_id ?? cur.userData?.layerId;
      if (cid != null && heroSet.has(String(cid))) return true;
      cur = cur.parent;
    }
    return false;
  };
  world.traverse(n => {
    if (!n.isMesh || !n.visible) return;
    if (heroSet.size && belongsToHero(n)) return;
    if (n.userData?.isCameraRig || n.userData?.isHelper || n.userData?.isGround) return;
    candidates.push(n);
  });
  if (!candidates.length) return null;
  const rc = new THREE.Raycaster();
  return (origin, dir, maxDist) => {
    rc.set(new THREE.Vector3(...origin), new THREE.Vector3(...dir));
    rc.near = 0.2;
    rc.far = Math.max(1, maxDist);
    const hits = rc.intersectObjects(candidates, false);
    if (!hits.length) return null;
    return { distance: hits[0].distance, point: hits[0].point.toArray() };
  };
}

// Ray-traced occlusion avoidance: ensures no non-hero building blocks the camera's sightline to the hero target,
// then smooths adjusted interior waypoints so motion stays silky-smooth.
export function resolveOccludedWaypoints(shots, {
  THREE = null,
  world = null,
  heroIds = [],
  raycastFn = null,
  minGroundY = 1.0,
  clearanceMargin = 1.8,
} = {}) {
  if (!Array.isArray(shots) || !shots.length) return { shots, adjustedCount: 0 };
  const cast = raycastFn || defaultThreeRaycaster(THREE, world, heroIds);
  if (!cast) return { shots, adjustedCount: 0 };

  const out = shots.map(s => ({ ...s, position: [...s.position], target: [...s.target] }));
  let adjustedCount = 0;

  for (let i = 0; i < out.length; i++) {
    const s = out[i];
    const toTgt = vSub(s.target, s.position);
    const dist = vLen(toTgt);
    if (dist < 1.5) continue;
    const dir = vScale(toTgt, 1 / dist);
    const hit = cast(s.position, dir, dist - clearanceMargin);
    if (!hit) continue;

    // Candidate escape offsets: prefer gentle lift first, then lateral tangent arcs around obstruction
    const up = [0, 1, 0];
    const rightRaw = [dir[2], 0, -dir[0]];
    const right = vLen(rightRaw) > 0.05 ? vNorm(rightRaw) : [1, 0, 0];
    const probes = [
      [0, 4, 0], [0, 8, 0], [0, 14, 0], [0, 22, 0],
      vAdd(vScale(right, 5), [0, 3, 0]),
      vAdd(vScale(right, -5), [0, 3, 0]),
      vAdd(vScale(right, 10), [0, 6, 0]),
      vAdd(vScale(right, -10), [0, 6, 0]),
      vScale(up, 30),
    ];

    let chosen = null;
    for (const off of probes) {
      const cand = [s.position[0] + off[0], Math.max(minGroundY, s.position[1] + off[1]), s.position[2] + off[2]];
      const cVec = vSub(s.target, cand);
      const cDist = vLen(cVec);
      if (cDist < 1.5) continue;
      const cHit = cast(cand, vScale(cVec, 1 / cDist), cDist - clearanceMargin);
      if (!cHit) {
        chosen = cand;
        break;
      }
    }
    if (chosen) {
      s.position = chosen.map(n => Number(n.toFixed(3)));
      adjustedCount++;
    }
  }

  // Smooth perturbed trajectories over 2 passes to avoid sharp kinks while preserving unobstructed sightlines
  if (adjustedCount > 0 && out.length >= 3) {
    for (let pass = 0; pass < 2; pass++) {
      const copy = out.map(s => [...s.position]);
      for (let i = 1; i < out.length - 1; i++) {
        const sm = [0, 1, 2].map(k => 0.25 * copy[i - 1][k] + 0.5 * copy[i][k] + 0.25 * copy[i + 1][k]);
        const dVec = vSub(out[i].target, sm);
        const dLen = vLen(dVec);
        if (dLen > 1.5 && !cast(sm, vScale(dVec, 1 / dLen), dLen - clearanceMargin)) {
          out[i].position = sm.map(n => Number(n.toFixed(3)));
        }
      }
    }
  }
  return { shots: out, adjustedCount };
}

// Extracts approximate road centerline waypoints near center from Three.js road meshes when available
export function extractRoadSamplePoints(THREE, world, center = [0, 0, 0], maxRadius = 120) {
  if (!THREE || !world) return [];
  const pts = [];
  const cx = center[0], cz = center[2];
  world.traverse(n => {
    if (!n.isMesh || !n.visible) return;
    const role = n.userData?.road_object?.role || n.userData?.role || '';
    const name = String(n.name || '').toLowerCase();
    if (role !== 'road' && !/\b(road|street|asphalt|lane|boulevard|highway)\b/.test(name)) return;
    const b = new THREE.Box3().setFromObject(n);
    if (b.isEmpty()) return;
    const c = b.getCenter(new THREE.Vector3());
    if (Math.hypot(c.x - cx, c.z - cz) <= maxRadius) {
      pts.push({ p: c.toArray(), min: b.min.toArray(), max: b.max.toArray() });
    }
  });
  return pts.slice(0, 16);
}

// Smooth street-level drive-by / road chase path keeping camera aimed at the hero building
export function planStreetDrivePath({
  roadPoints = [],
  center = [0, 3, 0],
  size = [20, 10, 20],
  radius = 18,
  minY = 0,
  azimuthDeg = 15,
  eyeHeight = 1.9,
  fov = 38,
  duration = 8,
  samples = 22,
  obstacles = [],
} = {}) {
  const heroTarget = [center[0], minY + Math.max(1.5, size[1] * 0.36), center[2]];
  const n = Math.max(6, samples);
  const shots = [];

  if (roadPoints.length >= 2) {
    // Sort closest road points along primary road tangent around hero
    const sorted = [...roadPoints]
      .sort((a, b) => a.p[0] - b.p[0] || a.p[2] - b.p[2]);
    const pA = sorted[0].p;
    const pB = sorted[sorted.length - 1].p;
    const roadY = Math.max(minY + eyeHeight, sorted[0].max?.[1] ? sorted[0].max[1] + eyeHeight : minY + eyeHeight);
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const e = easeValue(u, 'easeInOutSine');
      const rawPos = [pA[0] + (pB[0] - pA[0]) * e, roadY, pA[2] + (pB[2] - pA[2]) * e];
      const pos = enforceSightlineSafety(rawPos, heroTarget, obstacles, { minGroundY: minY + 1.2 });
      shots.push({ position: pos, target: heroTarget, fov, rollDeg: 0, t: Number((u * duration).toFixed(3)) });
    }
    return { kind: 'streetDrive', duration, fov, shots };
  }

  // Fallback synthetic boulevard glide past the hero facade
  const az = (azimuthDeg * Math.PI) / 180;
  const along = [Math.cos(az), 0, -Math.sin(az)];
  const offset = [Math.sin(az), 0, Math.cos(az)];
  const standOff = Math.max(8, radius * 1.45);
  const runSpan = Math.max(14, radius * 2.2);
  const y = minY + eyeHeight;
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const e = easeValue(u, 'easeInOutSine');
    const s = -1 + 2 * e;
    const rawPos = [
      heroTarget[0] + offset[0] * standOff + along[0] * runSpan * s,
      y,
      heroTarget[2] + offset[2] * standOff + along[2] * runSpan * s,
    ];
    const pos = enforceSightlineSafety(rawPos, heroTarget, obstacles, { minGroundY: minY + 1.2 });
    shots.push({ position: pos, target: heroTarget, fov, rollDeg: 0, t: Number((u * duration).toFixed(3)) });
  }
  return { kind: 'streetDrive', duration, fov, shots };
}

// Multi-cut 4-beat commercial trailer blueprint around a hero building:
//   1. Wide 24mm Establishing Aerial Orbit + Lower-Third Title
//   2. Low-Angle 35mm Dramatic Push-In
//   3. Telephoto 85mm Shallow DoF Bokeh & Rack Focus Pull
//   4. Ascending 28mm Crane Finale Reveal
export function planTrailerShots(metrics = {}, {
  totalDuration = 12,
  azimuthDeg = 20,
  aspect = 16 / 9,
  sensorWidth = 36,
  fstop = 1.8,
  heroLabel = '',
} = {}) {
  const center = metrics.center || [0, 3, 0];
  const size = metrics.size || [20, 10, 20];
  const radius = Math.max(6, metrics.radius || 18);
  const minY = metrics.minY ?? 0;
  const obstacles = metrics.obstacles || [];
  const beatDur = Math.max(2.0, Number(totalDuration) / 4);
  const teleDist = Math.max(8, radius * 1.55);

  return [
    {
      name: 'Establishing Wide Aerial (24mm)',
      focal: 24,
      duration: beatDur,
      dof: false,
      transitionIn: 'fx_dipblack',
      transitionOut: 'fx_dissolve',
      titleText: heroLabel || 'Architectural Showcase',
      subtitle: 'Cinematic Commercial Trailer',
      pathPlan: planOrbitPath({
        center,
        radius: radius * 1.95,
        minY,
        startAzimDeg: azimuthDeg - 38,
        sweepDeg: 52,
        elevationDeg: 26,
        fov: focalToFovDeg(24, sensorWidth, aspect),
        duration: beatDur,
        samples: 14,
        obstacles,
      }),
    },
    {
      name: 'Low Hero Push-In (35mm)',
      focal: 35,
      duration: beatDur,
      dof: false,
      transitionIn: 'fx_dissolve',
      transitionOut: 'fx_dissolve',
      pathPlan: planDollyPath({
        center: [center[0], minY + Math.max(2, size[1] * 0.42), center[2]],
        radius,
        minY,
        move: 'pushIn',
        azimuthDeg: azimuthDeg + 12,
        elevationDeg: 8,
        startDistMul: 1.55,
        endDistMul: 0.92,
        fov: focalToFovDeg(35, sensorWidth, aspect),
        duration: beatDur,
        samples: 14,
        obstacles,
      }),
    },
    {
      name: 'Telephoto Bokeh Rack Focus (85mm f/1.8)',
      focal: 85,
      duration: beatDur,
      dof: true,
      fstop,
      focusDistStart: Number((teleDist * 0.48).toFixed(2)),
      focusDistEnd: Number(teleDist.toFixed(2)),
      transitionIn: 'fx_dissolve',
      transitionOut: 'fx_dipblack',
      pathPlan: planDollyPath({
        center: [center[0], minY + Math.max(2.5, size[1] * 0.55), center[2]],
        radius: teleDist / 1.35,
        minY,
        move: 'truckRight',
        azimuthDeg: azimuthDeg - 18,
        elevationDeg: 11,
        lateralSpanMul: 0.42,
        fov: focalToFovDeg(85, sensorWidth, aspect),
        duration: beatDur,
        samples: 14,
        obstacles,
      }),
    },
    {
      name: 'Ascending Crane Finale (28mm)',
      focal: 28,
      duration: beatDur,
      dof: false,
      transitionIn: 'fx_dipblack',
      transitionOut: 'fx_dipblack',
      pathPlan: planCranePath({
        center,
        radius,
        minY,
        azimuthDeg: azimuthDeg + 35,
        direction: 'up',
        startDistMul: 1.15,
        endDistMul: 2.15,
        startHeight: minY + Math.max(2.2, size[1] * 0.25),
        endHeightMul: 0.92,
        sweepDeg: 32,
        fov: focalToFovDeg(28, sensorWidth, aspect),
        duration: beatDur,
        samples: 14,
        obstacles,
      }),
    },
  ];
}
