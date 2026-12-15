// Image operations for the Agent (renders, image nodes): every one takes ImageData (sRGB) and returns a new
// ImageData; the light ones work in linear light. Exposure, contrast, saturation, vibrance, temperature and
// tint, levels (auto or given), gamma, curves (S, lift shadows, roll highlights), hue shift, clarity (local
// contrast), sharpen, blur, bloom, vignette, grain, depth haze, AO multiply, split toning, black & white,
// sepia, invert, posterize, blends (normal, multiply, screen, overlay, soft light, add, difference) with an
// optional mask, resize and crop; and stats (mean, luminance spread, clipping, dominant colours).

const LIN = new Float32Array(256).map((_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); });
const SRGB = new Uint8ClampedArray(4097).map((_, i) => { const x = i / 4096; return Math.round(255 * (x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055)); });
const enc = x => SRGB[x <= 0 ? 0 : x >= 1 ? 4096 : (x * 4096) | 0];
const clamp01 = x => x < 0 ? 0 : x > 1 ? 1 : x;
const lumaLin = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const blank = img => new ImageData(new Uint8ClampedArray(img.data.length), img.width, img.height);
export const copy = img => new ImageData(new Uint8ClampedArray(img.data), img.width, img.height);

// per pixel in linear light: fn(r, g, b) -> [r, g, b]
function mapLinear(img, fn) {
  const s = img.data, out = blank(img), d = out.data;
  for (let i = 0; i < s.length; i += 4) {
    const v = fn(LIN[s[i]], LIN[s[i + 1]], LIN[s[i + 2]]);
    d[i] = enc(v[0]); d[i + 1] = enc(v[1]); d[i + 2] = enc(v[2]); d[i + 3] = s[i + 3];
  }
  return out;
}
// per pixel in display values 0..1: fn(r, g, b, i) -> [r, g, b]
function mapDisplay(img, fn) {
  const s = img.data, out = blank(img), d = out.data;
  for (let i = 0; i < s.length; i += 4) {
    const v = fn(s[i] / 255, s[i + 1] / 255, s[i + 2] / 255, i >> 2);
    d[i] = v[0] * 255; d[i + 1] = v[1] * 255; d[i + 2] = v[2] * 255; d[i + 3] = s[i + 3];
  }
  return out;
}

export const exposure = (img, stops = 0) => { const k = Math.pow(2, stops); return mapLinear(img, (r, g, b) => [r * k, g * k, b * k]); };
export const contrast = (img, amount = 0) => { const k = 1 + amount; return mapDisplay(img, (r, g, b) => [clamp01((r - 0.5) * k + 0.5), clamp01((g - 0.5) * k + 0.5), clamp01((b - 0.5) * k + 0.5)]); };
export const saturation = (img, amount = 0) => { const k = 1 + amount; return mapLinear(img, (r, g, b) => { const l = lumaLin(r, g, b); return [l + (r - l) * k, l + (g - l) * k, l + (b - l) * k]; }); };
export const vibrance = (img, amount = 0) => mapLinear(img, (r, g, b) => {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = mx > 0 ? (mx - mn) / mx : 0, k = 1 + amount * (1 - sat), l = lumaLin(r, g, b);
  return [l + (r - l) * k, l + (g - l) * k, l + (b - l) * k];
});
// temperature: + warmer (more red, less blue), tint: + magenta, − green
export const temperature = (img, amount = 0, tint = 0) => {
  const kr = 1 + amount * 0.35, kb = 1 - amount * 0.35, kg = 1 - tint * 0.2;
  return mapLinear(img, (r, g, b) => { const l0 = lumaLin(r, g, b), R = r * kr, G = g * kg, B = b * kb, l1 = lumaLin(R, G, B) || 1; const k = l0 / l1; return [R * k, G * k, B * k]; });
};
export const gamma = (img, g = 1) => mapDisplay(img, (r, gg, b) => [Math.pow(r, 1 / g), Math.pow(gg, 1 / g), Math.pow(b, 1 / g)]);
export function levels(img, { black = null, white = null, mid = 1, clip = 0.005 } = {}) {
  if (black == null || white == null) {
    const h = histogram(img), n = img.width * img.height;
    let acc = 0, lo = 0, hi = 255;
    for (let i = 0; i < 256; i++) { acc += h[i]; if (acc >= n * clip) { lo = i; break; } }
    acc = 0;
    for (let i = 255; i >= 0; i--) { acc += h[i]; if (acc >= n * clip) { hi = i; break; } }
    black = black ?? lo / 255; white = white ?? hi / 255;
    if (white - black < 0.2) { black = 0; white = 1; }
  }
  const span = Math.max(0.01, white - black);
  return mapDisplay(img, (r, g, b) => [r, g, b].map(v => Math.pow(clamp01((v - black) / span), 1 / mid)));
}
// curves: s (S-curve strength), lift (raise the shadows), roll (soften the highlights)
export const curves = (img, { s = 0, lift = 0, roll = 0 } = {}) => {
  const lut = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    let x = i / 255;
    if (s) { const y = x < 0.5 ? 0.5 * Math.pow(2 * x, 1 + s) : 1 - 0.5 * Math.pow(2 * (1 - x), 1 + s); x = y; }
    if (lift) x = x + lift * (1 - x) * Math.pow(1 - x, 3);
    if (roll) x = x - roll * x * Math.pow(x, 3) * 0.5;
    lut[i] = clamp01(x);
  }
  return mapDisplay(img, (r, g, b) => [lut[(r * 255) | 0], lut[(g * 255) | 0], lut[(b * 255) | 0]]);
};
export function hueShift(img, deg = 0) {
  const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const m = [0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928,
    0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.140, 0.072 - c * 0.072 - s * 0.283,
    0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072];
  return mapDisplay(img, (r, g, b) => [clamp01(m[0] * r + m[1] * g + m[2] * b), clamp01(m[3] * r + m[4] * g + m[5] * b), clamp01(m[6] * r + m[7] * g + m[8] * b)]);
}
export const grayscale = img => mapLinear(img, (r, g, b) => { const l = lumaLin(r, g, b); return [l, l, l]; });
export const sepia = (img, amount = 1) => mapDisplay(img, (r, g, b) => {
  const R = clamp01(r * 0.393 + g * 0.769 + b * 0.189), G = clamp01(r * 0.349 + g * 0.686 + b * 0.168), B = clamp01(r * 0.272 + g * 0.534 + b * 0.131);
  return [r + (R - r) * amount, g + (G - g) * amount, b + (B - b) * amount];
});
export const invert = img => mapDisplay(img, (r, g, b) => [1 - r, 1 - g, 1 - b]);
export const posterize = (img, n = 6) => mapDisplay(img, (r, g, b) => [r, g, b].map(v => Math.round(v * (n - 1)) / (n - 1)));
// split toning: shadows toward one colour, highlights toward another ("cinematic": teal / orange)
export function splitTone(img, { shadows = [0.1, 0.45, 0.55], highlights = [1, 0.62, 0.3], amount = 0.2, balance = 0 } = {}) {
  return mapLinear(img, (r, g, b) => {
    const l = lumaLin(r, g, b), t = clamp01(Math.sqrt(l) + balance * 0.5), sh = (1 - t) * amount, hi = t * amount;
    const R = r * (1 - sh - hi) + l * (shadows[0] * sh + highlights[0] * hi) * 2, G = g * (1 - sh - hi) + l * (shadows[1] * sh + highlights[1] * hi) * 2, B = b * (1 - sh - hi) + l * (shadows[2] * sh + highlights[2] * hi) * 2;
    return [R, G, B];
  });
}

// ------------------------------------------------------------------ blur and what is built on it
// a box blur of a float channel array, run three times ≈ a Gaussian
function boxBlur(src, w, h, r) {
  if (r < 1) return src.slice();
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length), d = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    let acc = 0; const row = y * w;
    for (let x = -r - 1; x < r; x++) acc += src[row + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) { acc += src[row + Math.min(w - 1, x + r)] - src[row + Math.max(0, x - r - 1)]; tmp[row + x] = acc / d; }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let y = -r - 1; y < r; y++) acc += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) { acc += tmp[Math.min(h - 1, y + r) * w + x] - tmp[Math.max(0, y - r - 1) * w + x]; out[y * w + x] = acc / d; }
  }
  return out;
}
const gauss = (src, w, h, sigma) => { const r = Math.max(1, Math.round(sigma * 0.85)); return boxBlur(boxBlur(boxBlur(src, w, h, r), w, h, r), w, h, r); };
function channels(img, linear = false) {
  const n = img.width * img.height, s = img.data, ch = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) ch[c][i] = linear ? LIN[s[i * 4 + c]] : s[i * 4 + c] / 255;
  return ch;
}
function fromChannels(img, ch, linear = false) {
  const out = blank(img), d = out.data, n = img.width * img.height;
  for (let i = 0; i < n; i++) { for (let c = 0; c < 3; c++) d[i * 4 + c] = linear ? enc(ch[c][i]) : ch[c][i] * 255; d[i * 4 + 3] = img.data[i * 4 + 3]; }
  return out;
}
export function blur(img, radius = 4) { const { width: w, height: h } = img; return fromChannels(img, channels(img, true).map(c => gauss(c, w, h, radius)), true); }
// unsharp mask on luminance (no colour fringes)
export function sharpen(img, amount = 0.5, radius = 1.2) {
  const { width: w, height: h } = img, s = img.data, n = w * h, L = new Float32Array(n);
  for (let i = 0; i < n; i++) L[i] = (0.299 * s[i * 4] + 0.587 * s[i * 4 + 1] + 0.114 * s[i * 4 + 2]) / 255;
  const B = gauss(L, w, h, radius), out = blank(img), d = out.data;
  for (let i = 0; i < n; i++) { const diff = (L[i] - B[i]) * amount * 255; d[i * 4] = s[i * 4] + diff; d[i * 4 + 1] = s[i * 4 + 1] + diff; d[i * 4 + 2] = s[i * 4 + 2] + diff; d[i * 4 + 3] = s[i * 4 + 3]; }
  return out;
}
// clarity: local contrast at a large radius, mid tones only
export function clarity(img, amount = 0.3, radius = null) {
  const { width: w, height: h } = img, s = img.data, n = w * h, L = new Float32Array(n);
  radius = radius || Math.max(4, Math.round(Math.max(w, h) / 70));
  for (let i = 0; i < n; i++) L[i] = (0.299 * s[i * 4] + 0.587 * s[i * 4 + 1] + 0.114 * s[i * 4 + 2]) / 255;
  const B = gauss(L, w, h, radius), out = blank(img), d = out.data;
  for (let i = 0; i < n; i++) { const mid = 1 - Math.pow(2 * L[i] - 1, 2), diff = (L[i] - B[i]) * amount * mid * 255; d[i * 4] = s[i * 4] + diff; d[i * 4 + 1] = s[i * 4 + 1] + diff; d[i * 4 + 2] = s[i * 4 + 2] + diff; d[i * 4 + 3] = s[i * 4 + 3]; }
  return out;
}
// bloom: the bright parts blurred and added back (in linear light)
export function bloom(img, amount = 0.2, threshold = 0.8, radius = null) {
  const { width: w, height: h } = img, ch = channels(img, true), n = w * h;
  radius = radius || Math.max(4, Math.round(Math.max(w, h) / 60));
  const bright = ch.map(() => new Float32Array(n));
  for (let i = 0; i < n; i++) { const l = lumaLin(ch[0][i], ch[1][i], ch[2][i]), k = Math.max(0, l - threshold) / Math.max(1e-4, l); for (let c = 0; c < 3; c++) bright[c][i] = ch[c][i] * k; }
  const b1 = bright.map(c => gauss(c, w, h, radius)), b2 = bright.map(c => gauss(c, w, h, radius * 3));
  for (let c = 0; c < 3; c++) for (let i = 0; i < n; i++) ch[c][i] += (b1[c][i] * 0.6 + b2[c][i] * 0.4) * amount * 4;
  return fromChannels(img, ch, true);
}
export function vignette(img, amount = 0.25, softness = 0.6) {
  const { width: w, height: h } = img;
  return mapLinear(img, (() => { let i = -1; return (r, g, b) => { i++; const x = (i % w) / w - 0.5, y = ((i / w) | 0) / h - 0.5, d = Math.sqrt(x * x + y * y) / 0.7071, k = 1 - amount * Math.pow(clamp01((d - (1 - softness)) / softness), 2); return [r * k, g * k, b * k]; }; })());
}
export function grain(img, amount = 0.04, seed = 7) {
  let st = seed >>> 0 || 7; const rnd = () => { st ^= st << 13; st ^= st >>> 17; st ^= st << 5; return ((st >>> 0) / 4294967296) - 0.5; };
  return mapDisplay(img, (r, g, b) => { const n = rnd() * amount * 2, k = 4 * (r * 0.3 + g * 0.6 + b * 0.1) * (1 - (r * 0.3 + g * 0.6 + b * 0.1)); return [clamp01(r + n * k), clamp01(g + n * k), clamp01(b + n * k)]; });
}
// depth haze (fog / mist / atmosphere): far pixels toward a colour; depth = the depth pass (near = white)
export function depthHaze(img, depth, { amount = 0.4, color = [0.75, 0.8, 0.86], start = 0.1 } = {}) {
  const dz = depth.data, cl = color.map(c => LIN[Math.round(clamp01(c) * 255)]);
  return mapLinear(img, (() => { let i = -1; return (r, g, b) => { i++; const far = dz[i * 4] ? 1 - dz[i * 4] / 255 : 1, k = clamp01((far - start) / (1 - start)) * amount; return [r + (cl[0] - r) * k, g + (cl[1] - g) * k, b + (cl[2] - b) * k]; }; })());
}
// darken the contact shadows by the AO pass
export function aoMultiply(img, ao, amount = 0.4) {
  const a = ao.data;
  return mapLinear(img, (() => { let i = -1; return (r, g, b) => { i++; const k = 1 - amount * (1 - a[i * 4] / 255); return [r * k, g * k, b * k]; }; })());
}
// relight: the lighting pass coloured and stronger or weaker, times the albedo, mixed into the picture
export function relight(img, albedo, lighting, { gain = 1, color = [1, 1, 1], amount = 0.6 } = {}) {
  const s = img.data, al = albedo.data, li = lighting.data, out = blank(img), d = out.data;
  for (let i = 0; i < s.length; i += 4) {
    for (let c = 0; c < 3; c++) { const base = LIN[s[i + c]], L = LIN[li[i + c]] * 2 * gain * color[c], v = LIN[al[i + c]] * L; d[i + c] = enc(base + (v - base) * amount); }
    d[i + 3] = s[i + 3];
  }
  return out;
}

// ------------------------------------------------------------------ blends, masks, sizes
const MODES = {
  normal: (a, b) => b, multiply: (a, b) => a * b, screen: (a, b) => 1 - (1 - a) * (1 - b), add: (a, b) => Math.min(1, a + b),
  overlay: (a, b) => a < 0.5 ? 2 * a * b : 1 - 2 * (1 - a) * (1 - b), softlight: (a, b) => b < 0.5 ? a - (1 - 2 * b) * a * (1 - a) : a + (2 * b - 1) * ((a < 0.25 ? ((16 * a - 12) * a + 4) * a : Math.sqrt(a)) - a),
  difference: (a, b) => Math.abs(a - b), darken: Math.min, lighten: Math.max,
};
export const BLEND_MODES = Object.keys(MODES);
export function blend(base, top, mode = 'normal', opacity = 1, mask = null) {
  const t = top.width === base.width && top.height === base.height ? top : resize(top, base.width, base.height);
  const m = mask && (mask.width === base.width ? mask : resize(mask, base.width, base.height));
  const f = MODES[mode] || MODES.normal, s = base.data, o = t.data, out = blank(base), d = out.data;
  for (let i = 0; i < s.length; i += 4) {
    const k = opacity * (m ? m.data[i] / 255 : 1);
    for (let c = 0; c < 3; c++) { const a = s[i + c] / 255, b = o[i + c] / 255; d[i + c] = (a + (f(a, b) - a) * k) * 255; }
    d[i + 3] = s[i + 3];
  }
  return out;
}
export function mix(a, b, t = 0.5) { return blend(a, b, 'normal', t); }
export function resize(img, w, h) {
  const c = new OffscreenCanvas(img.width, img.height); c.getContext('2d').putImageData(img, 0, 0);
  const o = new OffscreenCanvas(w, h), g = o.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, w, h);
  return g.getImageData(0, 0, w, h);
}
export function crop(img, x, y, w, h) {
  const c = new OffscreenCanvas(img.width, img.height); c.getContext('2d').putImageData(img, 0, 0);
  return c.getContext('2d').getImageData(Math.max(0, x | 0), Math.max(0, y | 0), Math.max(1, w | 0), Math.max(1, h | 0));
}
export function solid(w, h, rgb = [0, 0, 0]) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < d.length; i += 4) { d[i] = rgb[0] * 255; d[i + 1] = rgb[1] * 255; d[i + 2] = rgb[2] * 255; d[i + 3] = 255; }
  return new ImageData(d, w, h);
}
// a mask of the pixels whose id colour is one of the given colours (from the ids pass)
export function idMask(ids, hexes) {
  const want = new Set(hexes.map(h => parseInt(String(h).replace('#', ''), 16))), s = ids.data, d = new Uint8ClampedArray(s.length);
  for (let i = 0; i < s.length; i += 4) { const v = want.has((s[i] << 16) | (s[i + 1] << 8) | s[i + 2]) ? 255 : 0; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
  return new ImageData(d, ids.width, ids.height);
}

// ------------------------------------------------------------------ looking at a picture
export function histogram(img) {
  const h = new Uint32Array(256), s = img.data;
  for (let i = 0; i < s.length; i += 4) h[(0.299 * s[i] + 0.587 * s[i + 1] + 0.114 * s[i + 2]) | 0]++;
  return h;
}
export function stats(img) {
  const s = img.data, n = img.width * img.height, h = histogram(img);
  let r = 0, g = 0, b = 0, sat = 0, dark = 0, bright = 0;
  for (let i = 0; i < s.length; i += 4) {
    r += s[i]; g += s[i + 1]; b += s[i + 2];
    const mx = Math.max(s[i], s[i + 1], s[i + 2]), mn = Math.min(s[i], s[i + 1], s[i + 2]);
    sat += mx ? (mx - mn) / mx : 0;
    if (mx <= 6) dark++; if (mn >= 250) bright++;
  }
  const pct = p => { let acc = 0; for (let i = 0; i < 256; i++) { acc += h[i]; if (acc >= n * p) return i; } return 255; };
  const p5 = pct(0.05), p50 = pct(0.5), p95 = pct(0.95);
  const mean = [r / n, g / n, b / n];
  return {
    width: img.width, height: img.height, mean: mean.map(v => Math.round(v)), brightness: +(p50 / 255).toFixed(3), contrast: +((p95 - p5) / 255).toFixed(3),
    saturation: +(sat / n).toFixed(3), warmth: +((mean[0] - mean[2]) / 255).toFixed(3), clippedDark: +(dark / n).toFixed(4), clippedBright: +(bright / n).toFixed(4),
    colors: dominant(img, 5),
  };
}
// the main colours (a few rounds of k-means on a sample)
export function dominant(img, k = 5) {
  const s = img.data, n = img.width * img.height, step = Math.max(1, Math.floor(n / 6000)), pts = [];
  for (let i = 0; i < n; i += step) pts.push([s[i * 4], s[i * 4 + 1], s[i * 4 + 2]]);
  if (!pts.length) return [];
  let cs = Array.from({ length: k }, (_, j) => pts[Math.floor((j + 0.5) * pts.length / k)].slice());
  const lab = new Array(pts.length).fill(0);
  for (let it = 0; it < 8; it++) {
    for (let p = 0; p < pts.length; p++) { let best = 0, bd = 1e9; for (let j = 0; j < k; j++) { const dr = pts[p][0] - cs[j][0], dg = pts[p][1] - cs[j][1], db = pts[p][2] - cs[j][2], dd = dr * dr + dg * dg + db * db; if (dd < bd) { bd = dd; best = j; } } lab[p] = best; }
    const acc = cs.map(() => [0, 0, 0, 0]);
    for (let p = 0; p < pts.length; p++) { const a = acc[lab[p]]; a[0] += pts[p][0]; a[1] += pts[p][1]; a[2] += pts[p][2]; a[3]++; }
    cs = acc.map((a, j) => a[3] ? [a[0] / a[3], a[1] / a[3], a[2] / a[3]] : cs[j]);
  }
  const counts = new Array(k).fill(0); for (const l of lab) counts[l]++;
  return cs.map((c, j) => ({ hex: '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join(''), share: +(counts[j] / pts.length).toFixed(3) })).sort((a, b) => b.share - a.share);
}

// ------------------------------------------------------------------ looks: named recipes made of the operations
// each step: [operation, ...arguments]; the passes (depth, ao, albedo, lighting) are used when there
export const LOOKS = {
  enhance: { label: 'Enhance', steps: [['levels', { clip: 0.004 }], ['curves', { s: 0.18, lift: 0.04 }], ['vibrance', 0.18], ['clarity', 0.28], ['ao', 0.3], ['sharpen', 0.35], ['bloom', 0.12, 0.85], ['vignette', 0.12]] },
  photoreal: { label: 'Photoreal', steps: [['levels', { clip: 0.003 }], ['curves', { s: 0.22, roll: 0.15 }], ['ao', 0.4], ['haze', 0.12], ['vibrance', 0.12], ['clarity', 0.22], ['bloom', 0.16, 0.8], ['sharpen', 0.3], ['vignette', 0.15], ['grain', 0.02]] },
  cinematic: { label: 'Cinematic', steps: [['curves', { s: 0.3, roll: 0.2 }], ['split', { amount: 0.22 }], ['saturation', -0.08], ['vignette', 0.28], ['bloom', 0.14, 0.8], ['grain', 0.03]] },
  warm: { label: 'Warm', steps: [['temperature', 0.45, 0.05], ['curves', { s: 0.1 }]] },
  cool: { label: 'Cool', steps: [['temperature', -0.45, -0.03], ['curves', { s: 0.08 }]] },
  golden: { label: 'Golden hour', steps: [['temperature', 0.7, 0.08], ['exposure', 0.1], ['curves', { s: 0.2, roll: 0.2 }], ['bloom', 0.28, 0.7], ['haze', 0.12, [1, 0.78, 0.55]], ['vignette', 0.18]] },
  moody: { label: 'Moody', steps: [['exposure', -0.4], ['curves', { s: 0.35 }], ['saturation', -0.2], ['temperature', -0.2], ['vignette', 0.35]] },
  airy: { label: 'Bright & airy', steps: [['exposure', 0.35], ['curves', { s: -0.08, lift: 0.12 }], ['saturation', -0.1], ['temperature', 0.08], ['bloom', 0.1, 0.85]] },
  dramatic: { label: 'Dramatic', steps: [['curves', { s: 0.45 }], ['clarity', 0.45], ['vibrance', 0.1], ['vignette', 0.3]] },
  foggy: { label: 'Foggy', steps: [['haze', 0.65], ['contrast', -0.12], ['saturation', -0.15], ['bloom', 0.1, 0.8]] },
  night: { label: 'Night', steps: [['exposure', -1.2], ['temperature', -0.55], ['saturation', -0.25], ['bloom', 0.35, 0.55], ['vignette', 0.3]] },
  bw: { label: 'Black & white', steps: [['gray'], ['curves', { s: 0.25 }], ['clarity', 0.2]] },
  vintage: { label: 'Vintage', steps: [['sepia', 0.4], ['curves', { s: 0.1, lift: 0.15, roll: 0.25 }], ['vignette', 0.3], ['grain', 0.05]] },
  soft: { label: 'Soft', steps: [['bloom', 0.22, 0.6], ['contrast', -0.1], ['clarity', -0.2]] },
  crisp: { label: 'Crisp', steps: [['clarity', 0.35], ['sharpen', 0.55], ['vibrance', 0.12]] },
};
export const LOOK_WORDS = {
  enhance: ['enhance', 'improve', 'better', 'nicer', 'polish', 'beautify', 'fix', 'upgrade', 'pretty'], photoreal: ['photoreal', 'photorealistic', 'realistic', 'real', 'photo', 'realism', 'lifelike'],
  cinematic: ['cinematic', 'film', 'movie', 'filmic', 'teal', 'orange'], warm: ['warm', 'warmer', 'cozy', 'cosy'], cool: ['cool', 'cooler', 'cold', 'colder', 'blue', 'bluish'],
  golden: ['golden', 'sunset', 'sunrise', 'golden hour'], moody: ['moody', 'dark', 'darker', 'gloomy', 'mysterious'], airy: ['airy', 'bright', 'brighter', 'light', 'fresh', 'clean'],
  dramatic: ['dramatic', 'punchy', 'intense', 'contrasty', 'bold'], foggy: ['fog', 'foggy', 'mist', 'misty', 'haze', 'hazy', 'atmospheric'], night: ['night', 'nighttime', 'evening'],
  bw: ['black and white', 'monochrome', 'grayscale', 'greyscale', 'gray', 'grey', 'mono'], vintage: ['vintage', 'retro', 'old', 'aged', 'sepia'], soft: ['soft', 'softer', 'dreamy', 'gentle', 'glow'], crisp: ['crisp', 'sharp', 'sharper', 'detailed', 'clear', 'clearer'],
};

// run steps on a picture with its passes; returns {img, log: [text]}
export function applySteps(img, steps, passes = {}, strength = 1) {
  let out = img; const log = [];
  const k = strength;
  for (const [op, ...a] of steps) {
    switch (op) {
      case 'levels': out = levels(out, a[0] || {}); log.push('levels (auto)'); break;
      case 'curves': { const c = a[0] || {}; out = curves(out, { s: (c.s || 0) * k, lift: (c.lift || 0) * k, roll: (c.roll || 0) * k }); log.push(['curves', c.s ? `S ${+((c.s || 0) * k).toFixed(3)}` : '', c.lift ? `shadows ${c.lift * k > 0 ? '+' : ''}${+(c.lift * k).toFixed(3)}` : '', c.roll ? `highlights ${c.roll * k > 0 ? '−' : '+'}${+Math.abs(c.roll * k).toFixed(3)}` : ''].filter(Boolean).join(' ')); break; }
      case 'exposure': out = exposure(out, a[0] * k); log.push(`exposure ${a[0] * k > 0 ? '+' : ''}${(a[0] * k).toFixed(2)} EV`); break;
      case 'contrast': out = contrast(out, a[0] * k); log.push(`contrast ${(a[0] * k).toFixed(2)}`); break;
      case 'saturation': out = saturation(out, a[0] * k); log.push(`saturation ${(a[0] * k).toFixed(2)}`); break;
      case 'vibrance': out = vibrance(out, a[0] * k); log.push(`vibrance ${(a[0] * k).toFixed(2)}`); break;
      case 'temperature': out = temperature(out, a[0] * k, (a[1] || 0) * k); log.push(`temperature ${(a[0] * k).toFixed(2)}`); break;
      case 'clarity': out = clarity(out, a[0] * k); log.push(`clarity ${(a[0] * k).toFixed(2)}`); break;
      case 'sharpen': out = sharpen(out, a[0] * k, a[1]); log.push(`sharpen ${(a[0] * k).toFixed(2)}`); break;
      case 'blur': out = blur(out, a[0] * k); log.push(`blur ${a[0] * k}px`); break;
      case 'bloom': out = bloom(out, a[0] * k, a[1]); log.push(`bloom ${(a[0] * k).toFixed(2)}`); break;
      case 'vignette': out = vignette(out, a[0] * k); log.push(`vignette ${(a[0] * k).toFixed(2)}`); break;
      case 'grain': out = grain(out, a[0] * k); log.push(`grain ${(a[0] * k).toFixed(3)}`); break;
      case 'split': out = splitTone(out, { ...(a[0] || {}), amount: (a[0]?.amount || 0.2) * k }); log.push('split toning'); break;
      case 'gray': out = grayscale(out); log.push('black & white'); break;
      case 'sepia': out = sepia(out, a[0] * k); log.push('sepia'); break;
      case 'hue': out = hueShift(out, a[0] * k); log.push(`hue ${a[0] * k}°`); break;
      case 'gamma': out = gamma(out, a[0]); log.push(`gamma ${a[0]}`); break;
      case 'ao': if (passes.ao) { out = aoMultiply(out, passes.ao, a[0] * k); log.push(`AO × ${(a[0] * k).toFixed(2)}`); } break;
      case 'haze': if (passes.depth) { out = depthHaze(out, passes.depth, { amount: a[0] * k, color: a[1] || [0.75, 0.8, 0.86] }); log.push(`depth haze ${(a[0] * k).toFixed(2)}`); } break;
      case 'relight': if (passes.albedo && passes.lighting) { out = relight(out, passes.albedo, passes.lighting, a[0] || {}); log.push('relight'); } break;
    }
  }
  return { img: out, log };
}
