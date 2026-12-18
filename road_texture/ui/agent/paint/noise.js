// Random numbers and noise for the painter: the same sentence (or seed) always gives the same picture.
//   hash(text)            a 32-bit number from text
//   rng(seed)             a function giving numbers 0 … 1 (mulberry32)
//   noise1(x, seed)       smooth noise along a line, −1 … 1
//   noise2(x, y, seed, period)   smooth value noise on a plane, 0 … 1; with a period (a number, or [x, y])
//                         it repeats every `period` units in x and y, so a texture made of it tiles without a seam
//   fbm2(x, y, {seed, octaves, period, gain, lacunarity})   noise of several sizes added, 0 … 1
//   cells2(x, y, seed, period)    Worley (cell) noise: {f1, f2, id} distances to the nearest two points

export function hash(text) {
  let h = 2166136261 >>> 0;
  const s = String(text ?? '');
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}
export function rng(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// a number 0 … 1 for an integer lattice point (and a seed)
function lattice(ix, iy, seed) {
  let h = (Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263) + Math.imul(seed | 0, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
const wrap = (i, p) => p ? ((i % p) + p) % p : i;

export function noise1(x, seed = 0) {
  const i = Math.floor(x), f = x - i, u = fade(f);
  const a = lattice(i, 0, seed) * 2 - 1, b = lattice(i + 1, 0, seed) * 2 - 1;
  return a + (b - a) * u;
}
export function noise2(x, y, seed = 0, period = 0) {
  const px = Array.isArray(period) ? period[0] : period, py = Array.isArray(period) ? period[1] : period;
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, u = fade(fx), v = fade(fy);
  const x0 = wrap(ix, px), x1 = wrap(ix + 1, px), y0 = wrap(iy, py), y1 = wrap(iy + 1, py);
  const a = lattice(x0, y0, seed), b = lattice(x1, y0, seed), c = lattice(x0, y1, seed), d = lattice(x1, y1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm1(x, { seed = 0, octaves = 5, gain = 0.5, lacunarity = 2 } = {}) {
  let s = 0, amp = 1, f = 1, norm = 0;
  for (let o = 0; o < octaves; o++) { s += noise1(x * f, seed + o * 101) * amp; norm += amp; amp *= gain; f *= lacunarity; }
  return s / norm;
}
export function fbm2(x, y, { seed = 0, octaves = 5, period = 0, gain = 0.5, lacunarity = 2 } = {}) {
  let s = 0, amp = 1, f = 1, norm = 0;
  for (let o = 0; o < octaves; o++) {
    const p = Array.isArray(period) ? period.map(v => Math.round(v * f)) : period ? Math.round(period * f) : 0;
    s += noise2(x * f, y * f, seed + o * 131, p) * amp;
    norm += amp; amp *= gain; f *= lacunarity;
  }
  return s / norm;
}
export function cells2(x, y, seed = 0, period = 0) {
  const ix = Math.floor(x), iy = Math.floor(y);
  let f1 = 9, f2 = 9, id = 0;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const cx = ix + dx, cy = iy + dy, wx = wrap(cx, period), wy = wrap(cy, period);
    const px = cx + lattice(wx, wy, seed), py = cy + lattice(wx, wy, seed + 7);
    const d = Math.hypot(px - x, py - y);
    if (d < f1) { f2 = f1; f1 = d; id = lattice(wx, wy, seed + 13); } else if (d < f2) f2 = d;
  }
  return { f1, f2, id };
}
