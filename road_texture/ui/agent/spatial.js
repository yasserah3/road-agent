// Pure 3D spatial geometry & layout solver for the Agent:
//   - Sun direction vector from preset or (elev, azim)
//   - Exact slab ray-box intersection & sightline occlusion checks
//   - Best unobstructed camera vantage finder around any target
//   - Overlap / collision & floating-object diagnostics
//   - Clear-spot placement solver with clearance margin & sun/shade preference
//
// Zero DOM dependencies so it runs identically in both the browser 3D view and Node CI tests.

const SUN_PRESETS = {
  dawn: { elev: 4, azim: 100 },
  golden: { elev: 10, azim: 255 },
  day: { elev: 52, azim: 215 },
  night: { elev: 38, azim: 300 },
};

const toVec = v => (Array.isArray(v) ? { x: +v[0] || 0, y: +v[1] || 0, z: +v[2] || 0 } : { x: +v?.x || 0, y: +v?.y || 0, z: +v?.z || 0 });
const boxCenter = b => ({ x: (b.min.x + b.max.x) * 0.5, y: (b.min.y + b.max.y) * 0.5, z: (b.min.z + b.max.z) * 0.5 });
const boxSize = b => ({ x: b.max.x - b.min.x, y: b.max.y - b.min.y, z: b.max.z - b.min.z });

export function makeBox(min, max) {
  return { min: toVec(min), max: toVec(max) };
}

export function cloneBox(b) {
  return { min: { ...b.min }, max: { ...b.max } };
}

export function shiftBox(b, dx, dy, dz) {
  return {
    min: { x: b.min.x + dx, y: b.min.y + dy, z: b.min.z + dz },
    max: { x: b.max.x + dx, y: b.max.y + dy, z: b.max.z + dz },
  };
}

// ------------------------------------------------------------------ sun vector
// azimuth: 0 = North (-Z), 90 = East (+X), 180 = South (+Z), 270 = West (-X)
export function sunDirection(preset = 'day', custom = null) {
  const base = SUN_PRESETS[preset] || SUN_PRESETS.day;
  const elevDeg = custom?.elev != null ? +custom.elev : base.elev;
  const azimDeg = custom?.azim != null ? +custom.azim : base.azim;
  const elev = (elevDeg * Math.PI) / 180;
  const azim = (azimDeg * Math.PI) / 180;
  const ce = Math.cos(elev);
  const x = ce * Math.sin(azim);
  const y = Math.sin(elev);
  const z = -ce * Math.cos(azim);
  const len = Math.hypot(x, y, z) || 1;
  return { x: x / len, y: y / len, z: z / len, elevDeg, azimDeg };
}

// ------------------------------------------------------------------ gaps & collisions
export function boxGapXZ(a, b) {
  const gx = Math.max(0, a.min.x - b.max.x, b.min.x - a.max.x);
  const gz = Math.max(0, a.min.z - b.max.z, b.min.z - a.max.z);
  return Math.hypot(gx, gz);
}

export function boxGap3D(a, b) {
  const gx = Math.max(0, a.min.x - b.max.x, b.min.x - a.max.x);
  const gy = Math.max(0, a.min.y - b.max.y, b.min.y - a.max.y);
  const gz = Math.max(0, a.min.z - b.max.z, b.min.z - a.max.z);
  return Math.hypot(gx, gy, gz);
}

// Horizontal penetration depth when two boxes overlap on X, Y, and Z
export function boxOverlapDepth(a, b, margin = 0) {
  const ox = Math.min(a.max.x, b.max.x) - Math.max(a.min.x, b.min.x) + margin;
  const oy = Math.min(a.max.y, b.max.y) - Math.max(a.min.y, b.min.y) + margin;
  const oz = Math.min(a.max.z, b.max.z) - Math.max(a.min.z, b.min.z) + margin;
  if (ox <= 0 || oy <= 0 || oz <= 0) return 0;
  return Math.min(ox, oy, oz);
}

export function findOverlaps(items, { minClearance = 0.0, ignoreVerticalStackTol = 0.06 } = {}) {
  const out = [];
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i], b = items[j];
      if (!a?.box || !b?.box) continue;
      // Ignore objects stacked cleanly one atop another (e.g., building on ground slab)
      if (a.box.min.y >= b.box.max.y - ignoreVerticalStackTol || b.box.min.y >= a.box.max.y - ignoreVerticalStackTol) continue;
      const depth = boxOverlapDepth(a.box, b.box, minClearance);
      if (depth > 0) {
        out.push({ a, b, penetration: +depth.toFixed(3), gapXZ: +boxGapXZ(a.box, b.box).toFixed(3) });
      }
    }
  }
  return out.sort((u, v) => v.penetration - u.penetration);
}

export function findFloatingObjects(items, { groundY = 0, minFloat = 0.15 } = {}) {
  const floating = [];
  for (const it of items) {
    if (!it?.box || it.box.min.y <= groundY + minFloat) continue;
    // Check if another object in the scene sits directly underneath in XZ
    const supported = items.some(other => {
      if (!other?.box || other.id === it.id) return false;
      const ovX = Math.min(it.box.max.x, other.box.max.x) - Math.max(it.box.min.x, other.box.min.x);
      const ovZ = Math.min(it.box.max.z, other.box.max.z) - Math.max(it.box.min.z, other.box.min.z);
      if (ovX <= 0.05 || ovZ <= 0.05) return false;
      return Math.abs(other.box.max.y - it.box.min.y) <= 0.18;
    });
    if (!supported) {
      floating.push({ id: it.id, name: it.name, heightAboveGround: +(it.box.min.y - groundY).toFixed(3) });
    }
  }
  return floating.sort((a, b) => b.heightAboveGround - a.heightAboveGround);
}

// ------------------------------------------------------------------ ray-box & sightlines
export function rayHitsBox(origin, dir, box, maxDist = Infinity) {
  const o = toVec(origin), d = toVec(dir);
  let tmin = 0, tmax = maxDist;
  for (const ax of ['x', 'y', 'z']) {
    if (Math.abs(d[ax]) < 1e-9) {
      if (o[ax] < box.min[ax] || o[ax] > box.max[ax]) return null;
    } else {
      const inv = 1 / d[ax];
      let t1 = (box.min[ax] - o[ax]) * inv;
      let t2 = (box.max[ax] - o[ax]) * inv;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return null;
    }
  }
  return tmin >= 0 && tmin <= maxDist ? tmin : null;
}

export function checkSightline(origin, target, obstacles = []) {
  const o = toVec(origin), t = toVec(target);
  const dx = t.x - o.x, dy = t.y - o.y, dz = t.z - o.z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 1e-6) return { clear: true, distance: 0, blockers: [] };
  const dir = { x: dx / dist, y: dy / dist, z: dz / dist };
  const blockers = [];
  for (const ob of obstacles) {
    if (!ob?.box) continue;
    // Stop slightly before target point so target's immediate base isn't flagged unless enclosed
    const hit = rayHitsBox(o, dir, ob.box, dist - 0.05);
    if (hit != null) blockers.push({ id: ob.id, name: ob.name, dist: +hit.toFixed(2) });
  }
  blockers.sort((a, b) => a.dist - b.dist);
  return { clear: blockers.length === 0, distance: +dist.toFixed(2), blockers };
}

export function bestCameraVantage(targetBox, obstacles = [], { fovDeg = 50, preferredPos = null, elevAngles = [18, 30, 44], steps = 16 } = {}) {
  const c = boxCenter(targetBox);
  const sz = boxSize(targetBox);
  const radius = Math.max(0.6, Math.hypot(sz.x, sz.y, sz.z) * 0.5);
  const dist = (radius / Math.sin(((fovDeg || 50) * Math.PI) / 360)) * 1.18;
  const pref = preferredPos ? toVec(preferredPos) : { x: c.x + dist, y: c.y + dist * 0.45, z: c.z + dist };

  let best = null;
  for (const elDeg of elevAngles) {
    const el = (elDeg * Math.PI) / 180;
    const ce = Math.cos(el), sy = Math.sin(el);
    for (let k = 0; k < steps; k++) {
      const azDeg = (k * 360) / steps;
      const az = (azDeg * Math.PI) / 180;
      const pos = {
        x: c.x + dist * ce * Math.sin(az),
        y: Math.max(c.y + dist * sy, targetBox.min.y + 1.2),
        z: c.z + dist * ce * Math.cos(az),
      };
      // Skip positions inside any obstacle
      const inside = obstacles.some(ob => ob?.box && pos.x >= ob.box.min.x - 0.3 && pos.x <= ob.box.max.x + 0.3 && pos.y >= ob.box.min.y - 0.3 && pos.y <= ob.box.max.y + 0.3 && pos.z >= ob.box.min.z - 0.3 && pos.z <= ob.box.max.z + 0.3);
      if (inside) continue;
      const sight = checkSightline(pos, c, obstacles);
      const dPref = Math.hypot(pos.x - pref.x, pos.y - pref.y, pos.z - pref.z) / Math.max(1, dist);
      // Prefer clear sightlines strongly, then gentle elevation (~18-30°) closest to current angle
      const score = (sight.clear ? 100 : -sight.blockers.length * 10) - dPref * 2.0 - Math.abs(elDeg - 24) * 0.08;
      if (!best || score > best.score) {
        best = {
          score,
          pos: [+pos.x.toFixed(3), +pos.y.toFixed(3), +pos.z.toFixed(3)],
          target: [+c.x.toFixed(3), +c.y.toFixed(3), +c.z.toFixed(3)],
          clear: sight.clear,
          blockers: sight.blockers,
          azimDeg: Math.round(azDeg),
          elevDeg: elDeg,
        };
      }
    }
  }
  return best;
}

// ------------------------------------------------------------------ shade & clear placement solver
export function isInShade(point, sunDir, shadowCasters = []) {
  const p = toVec(point);
  const origin = { x: p.x, y: p.y + 0.05, z: p.z };
  for (const ob of shadowCasters) {
    if (!ob?.box) continue;
    const hit = rayHitsBox(origin, sunDir, ob.box, 500);
    if (hit != null) return { shaded: true, caster: ob.name || ob.id, hitDist: +hit.toFixed(2) };
  }
  return { shaded: false, caster: null, hitDist: null };
}

export function findClearSpot(subjectBox, anchorBox, obstacles = [], {
  clearance = 0.5,
  targetGap = null,
  groundY = null,
  preferSun = null,   // true = sunlit, false = in shade, null = closest clear spot
  sunDir = null,
  rings = 6,
  angles = 20,
} = {}) {
  const subC = boxCenter(subjectBox);
  const subS = boxSize(subjectBox);
  const anc = anchorBox || subjectBox;
  const ancC = boxCenter(anc);
  const ancS = boxSize(anc);
  const floorY = groundY != null ? groundY : anc.min.y;
  const dyBase = floorY - subjectBox.min.y;

  const halfSub = Math.hypot(subS.x, subS.z) * 0.5;
  const halfAnc = Math.hypot(ancS.x, ancS.z) * 0.5;
  const baseRadius = anchorBox ? (Math.max(subS.x, subS.z) * 0.5 + Math.max(ancS.x, ancS.z) * 0.5 + (targetGap ?? clearance)) : 0;
  const stepR = Math.max(clearance + 0.5, Math.max(subS.x, subS.z) * 0.65);

  const sDir = sunDir || sunDirection('day');
  let best = null;

  for (let r = 0; r < rings; r++) {
    const rad = anchorBox ? (baseRadius + r * stepR) : (r * stepR);
    const nAng = rad < 1e-4 ? 1 : angles;
    for (let k = 0; k < nAng; k++) {
      const a = (k * 2 * Math.PI) / nAng;
      const cx = ancC.x + rad * Math.cos(a);
      const cz = ancC.z + rad * Math.sin(a);
      const dx = cx - subC.x;
      const dz = cz - subC.z;
      const candBox = shiftBox(subjectBox, dx, dyBase, dz);

      // Compute minimum clearance against all obstacles
      let minClear = Infinity;
      let collided = false;
      for (const ob of obstacles) {
        if (!ob?.box) continue;
        // Skip purely floor-underneath obstacles
        if (candBox.min.y >= ob.box.max.y - 0.05 || ob.box.min.y >= candBox.max.y - 0.05) continue;
        if (boxOverlapDepth(candBox, ob.box, clearance) > 0) {
          collided = true;
          break;
        }
        minClear = Math.min(minClear, boxGapXZ(candBox, ob.box));
      }
      if (collided) continue;

      const mid = { x: cx, y: candBox.min.y + subS.y * 0.35, z: cz };
      const shadeInfo = preferSun != null ? isInShade(mid, sDir, obstacles) : { shaded: false, caster: null };
      const sunScore = preferSun == null ? 0 : (preferSun ? (!shadeInfo.shaded ? 50 : -50) : (shadeInfo.shaded ? 50 : -50));
      const gapDiff = targetGap != null && anchorBox ? Math.abs(boxGapXZ(candBox, anc) - targetGap) * 2.0 : 0;
      const moveDist = Math.hypot(dx, dz) * 0.25;
      const score = sunScore - gapDiff - moveDist + Math.min(3, minClear) * 0.1;

      if (!best || score > best.score) {
        best = {
          found: true,
          score,
          delta: [+dx.toFixed(4), +dyBase.toFixed(4), +dz.toFixed(4)],
          center: [+cx.toFixed(3), +floorY.toFixed(3), +cz.toFixed(3)],
          minClearance: Number.isFinite(minClear) ? +minClear.toFixed(3) : clearance,
          shaded: shadeInfo.shaded,
          caster: shadeInfo.caster,
          box: candBox,
        };
      }
    }
  }
  if (!best) return { found: false, reason: 'No collision-free spot found nearby with that clearance.' };
  return best;
}

export function sceneDiagnostics(items, { groundY = 0 } = {}) {
  const overlaps = findOverlaps(items, { minClearance: 0.0 });
  const floating = findFloatingObjects(items, { groundY });
  return {
    total: items.length,
    overlaps,
    floating,
    healthy: overlaps.length === 0 && floating.length === 0,
  };
}
