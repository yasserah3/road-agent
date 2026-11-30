// Pure math and layer helpers for Individual, Array (count + gap), and Spline asset scattering.
// Used by both the Generate tab (2D map) and the 3D tab (viewport raycast placement).

export const ASSET_KINDS = {
  street_lamp: { label: 'Street lamp', height: 6.5, arm: 1.5, radius: 0.75, double: false, light: true },
  double_lamp: { label: 'Double street lamp', height: 6.5, arm: 1.5, radius: 0.9, double: true, light: true },
  bollard: { label: 'Bollard light', height: 1.1, arm: 0.0, radius: 0.35, double: false, light: true },
};

export function catmullRomPoint(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export function sampleSpline2D(points, stepsPerSpan = 16) {
  if (!Array.isArray(points) || points.length < 2) return [];
  if (points.length === 2) {
    const out = [];
    for (let i = 0; i <= stepsPerSpan; i++) {
      const t = i / stepsPerSpan;
      out.push([points[0][0] + (points[1][0] - points[0][0]) * t, points[0][1] + (points[1][1] - points[0][1]) * t]);
    }
    return out;
  }
  const out = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)], p1 = points[i], p2 = points[i + 1], p3 = Math.min(points.length - 1, i + 2);
    const q3 = points[p3];
    const start = i === 0 ? 0 : 1;
    for (let s = start; s <= stepsPerSpan; s++) out.push(catmullRomPoint(p0, p1, p2, q3, s / stepsPerSpan));
  }
  return out;
}

export function scatterArray(start, dir, { count = 5, gap = 15, kind = 'street_lamp', y = 0 } = {}) {
  const n = Math.max(1, Math.min(500, Math.round(Number(count) || 1)));
  const g = Math.max(0.5, Number(gap) || 15);
  const len = Math.hypot(dir[0], dir[1]) || 1;
  const tx = dir[0] / len, tz = dir[1] / len;
  const dx = -tz, dz = tx;
  const angle = Math.atan2(-dz, dx);
  const items = [];
  for (let i = 0; i < n; i++) {
    items.push({ kind, x: start[0] + tx * i * g, y, z: start[1] + tz * i * g, dx, dz, angle });
  }
  return items;
}

export function scatterAlongSpline(points, { count = 5, kind = 'street_lamp', y = 0 } = {}) {
  const samples = sampleSpline2D(points, 20);
  if (samples.length < 2) return [];
  const cum = [0];
  for (let i = 1; i < samples.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(samples[i][0] - samples[i - 1][0], samples[i][1] - samples[i - 1][1]));
  }
  const total = cum[cum.length - 1];
  if (total < 1e-4) return [];

  // Spline always places `count` objects evenly from start to end of the spline.
  const n = Math.max(1, Math.min(500, Math.round(Number(count) || 5)));
  const distances = n === 1 ? [0] : Array.from({ length: n }, (_, i) => (total * i) / (n - 1));

  const atDist = d => {
    let idx = 1;
    while (idx < cum.length - 1 && cum[idx] < d) idx++;
    const seg = Math.max(1e-6, cum[idx] - cum[idx - 1]);
    const t = Math.max(0, Math.min(1, (d - cum[idx - 1]) / seg));
    const a = samples[idx - 1], b = samples[idx];
    const tx = (b[0] - a[0]) / seg, tz = (b[1] - a[1]) / seg;
    const dx = -tz, dz = tx;
    return {
      kind,
      x: a[0] + (b[0] - a[0]) * t,
      y,
      z: a[1] + (b[1] - a[1]) * t,
      dx,
      dz,
      angle: Math.atan2(-dz, dx),
    };
  };
  return distances.map(atDist);
}

export function recomputeLayerItems(layer) {
  const kind = layer.kind || 'street_lamp';
  const y = Number(layer.y) || 0;
  const ox = Number(layer.offsetX) || 0, oz = Number(layer.offsetZ) || 0;
  const rotRad = (Number(layer.rotationDeg) || 0) * Math.PI / 180;
  let base = [];
  if (layer.mode === 'individual') {
    const p = layer.points?.[0] || [0, 0];
    base = [{ kind, x: p[0], y, z: p[1], dx: 1, dz: 0, angle: 0 }];
  } else if (layer.mode === 'array') {
    const p0 = layer.points?.[0] || [0, 0], p1 = layer.points?.[1] || [p0[0] + 1, p0[1]];
    base = scatterArray(p0, [p1[0] - p0[0], p1[1] - p0[1]], { count: layer.count, gap: layer.gap, kind, y });
  } else if (layer.mode === 'spline') {
    base = scatterAlongSpline(layer.points || [], { count: layer.count, kind, y });
  }
  const cos = Math.cos(rotRad), sin = Math.sin(rotRad);
  layer.items = base.map(it => {
    const dx = it.dx * cos - it.dz * sin;
    const dz = it.dx * sin + it.dz * cos;
    return {
      ...it,
      kind,
      x: it.x + ox,
      y,
      z: it.z + oz,
      autoY: !!layer.autoY,
      dx,
      dz,
      angle: Math.atan2(-dz, dx),
    };
  });
  return layer;
}

export function createAssetLayer({ id, name, kind = 'street_lamp', mode = 'individual', count = 5, gap = 18, points = [], y = 0, autoY = false, rotationDeg = 0, offsetX = 0, offsetZ = 0 }) {
  const label = (ASSET_KINDS[kind] || ASSET_KINDS.street_lamp).label;
  const layer = {
    id: id || ('asset_' + Math.random().toString(36).slice(2, 9)),
    name: name || (mode === 'individual' ? label : `${label} · ${mode === 'spline' ? 'Spline' : 'Array'} (${count})`),
    kind,
    mode,
    count: Math.max(1, Math.min(500, Math.round(Number(count) || (mode === 'individual' ? 1 : 5)))),
    gap: Math.max(0.5, Number(gap) || 18),
    points: points.map(p => [Number(p[0]) || 0, Number(p[1]) || 0]),
    y: Number(y) || 0,
    autoY: !!autoY,
    rotationDeg: Number(rotationDeg) || 0,
    offsetX: Number(offsetX) || 0,
    offsetZ: Number(offsetZ) || 0,
    items: [],
  };
  return recomputeLayerItems(layer);
}

export function flattenAssetLayers(layers) {
  const out = [];
  for (const l of layers || []) {
    for (const it of l.items || []) out.push({ ...it, autoY: it.autoY ?? !!l.autoY, layerId: l.id });
  }
  return out;
}

export function maskToWorldXZ(mx, my, mask, mppFallback = 1.1, linkedFrame = null) {
  if (mask?.plan) {
    return [mask.plan.x0 + mx * mask.plan.mpp, mask.plan.z0 + my * mask.plan.mpp];
  }
  if (mask) {
    const sc = Number(mppFallback) || 1.1;
    return [(mx - mask.width / 2) * sc, (my - mask.height / 2) * sc];
  }
  if (linkedFrame) {
    return [
      linkedFrame.x + (mx / linkedFrame.pixelsW) * linkedFrame.width,
      linkedFrame.z + (my / linkedFrame.pixelsH) * linkedFrame.depth,
    ];
  }
  return null;
}

export function worldToMaskXZ(wx, wz, mask, mppFallback = 1.1, linkedFrame = null) {
  if (mask?.plan) {
    return [(wx - mask.plan.x0) / mask.plan.mpp, (wz - mask.plan.z0) / mask.plan.mpp];
  }
  if (mask) {
    const sc = Number(mppFallback) || 1.1;
    return [wx / sc + mask.width / 2, wz / sc + mask.height / 2];
  }
  if (linkedFrame) {
    return [
      ((wx - linkedFrame.x) / linkedFrame.width) * linkedFrame.pixelsW,
      ((wz - linkedFrame.z) / linkedFrame.depth) * linkedFrame.pixelsH,
    ];
  }
  return null;
}

export function lampDefinitionsForAssets(items, surfaceAt = null) {
  const out = [];
  for (const it of items || []) {
    const spec = ASSET_KINDS[it.kind] || ASSET_KINDS.street_lamp;
    if (!spec.light) continue;
    const dx = it.dx ?? Math.cos(it.angle || 0), dz = it.dz ?? -Math.sin(it.angle || 0);
    const baseY = it.autoY && typeof surfaceAt === 'function' ? surfaceAt(it.x, it.z) : 0;
    const y = baseY + (it.y || 0);
    out.push([it.x, y, it.z, dx, dz]);
    if (spec.double) out.push([it.x, y, it.z, -dx, -dz]);
  }
  return out;
}

if (typeof window !== 'undefined') {
  window.AssetScatter = { ASSET_KINDS, catmullRomPoint, sampleSpline2D, scatterArray, scatterAlongSpline, createAssetLayer, recomputeLayerItems, flattenAssetLayers, maskToWorldXZ, worldToMaskXZ, lampDefinitionsForAssets };
}
