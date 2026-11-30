// Pure math and 3D helpers for Individual, Array (count + gap), and Spline asset scattering.
// Used by both the Generate tab (2D map) and the 3D tab (viewport raycast placement).

export const ASSET_KINDS = {
  street_lamp: { label: 'Street lamp', height: 6.5, arm: 1.5, double: false, light: true },
  double_lamp: { label: 'Double street lamp', height: 6.5, arm: 1.5, double: true, light: true },
  bollard: { label: 'Bollard light', height: 1.1, arm: 0.0, double: false, light: true },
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
    const p0 = points[Math.max(0, i - 1)], p1 = points[i], p2 = points[i + 1], p3 = points[Math.min(points.length - 1, i + 2)];
    const start = i === 0 ? 0 : 1;
    for (let s = start; s <= stepsPerSpan; s++) out.push(catmullRomPoint(p0, p1, p2, p3, s / stepsPerSpan));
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

export function scatterAlongSpline(points, { count = 0, gap = 15, kind = 'street_lamp', y = 0 } = {}) {
  const samples = sampleSpline2D(points, 20);
  if (samples.length < 2) return [];
  const cum = [0];
  for (let i = 1; i < samples.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(samples[i][0] - samples[i - 1][0], samples[i][1] - samples[i - 1][1]));
  }
  const total = cum[cum.length - 1];
  if (total < 1e-4) return [];

  const nReq = Math.round(Number(count) || 0);
  const g = Math.max(0.5, Number(gap) || 15);
  const distances = [];
  if (nReq > 0) {
    if (nReq === 1) distances.push(0);
    else if (Number(gap) > 0 && (nReq - 1) * g <= total + 1e-3) {
      for (let i = 0; i < nReq; i++) distances.push(i * g);
    } else {
      for (let i = 0; i < nReq; i++) distances.push((total * i) / (nReq - 1));
    }
  } else {
    for (let d = 0; d <= total + 1e-3; d += g) distances.push(Math.min(total, d));
  }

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

export function lampDefinitionsForAssets(items) {
  const out = [];
  for (const it of items || []) {
    const spec = ASSET_KINDS[it.kind] || ASSET_KINDS.street_lamp;
    if (!spec.light) continue;
    const dx = it.dx ?? Math.cos(it.angle || 0), dz = it.dz ?? -Math.sin(it.angle || 0);
    out.push([it.x, it.y || 0, it.z, dx, dz]);
    if (spec.double) out.push([it.x, it.y || 0, it.z, -dx, -dz]);
  }
  return out;
}

if (typeof window !== 'undefined') {
  window.AssetScatter = { ASSET_KINDS, catmullRomPoint, sampleSpline2D, scatterArray, scatterAlongSpline, lampDefinitionsForAssets };
}
