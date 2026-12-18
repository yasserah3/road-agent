// Cards drawn from words or from the scene:
//   paletteFrom(words) / paletteOfImage(img, n)   a colour palette (named moods, or the main colours of a picture)
//   paletteCard(colours, {title, width, height})  the swatches with their hex codes
//   titleCard(title, {subtitle, colours, width, height, style})   a title on a background (gradient, dark, light)
//   planCard(items, {title, width, height})       a plan of the scene from above: each object's footprint with
//                                                 its name, a north arrow and a scale bar
//   titleFrame(g, W, H, {title, subtitle, t, colours, bg})   one frame of an animated title (letters rise in)
//   countFrame(g, W, H, {from, to, t, seconds, colours, label})  one frame of a counter / countdown
import { rgb, hex, css, mix, shift, lum, toHsl } from './colour.js';
import { coloursIn } from './colour.js';

const FONT = '"Inter", "Segoe UI", system-ui, -apple-system, sans-serif';
function canvas(w, h) { const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); return c; }

// ------------------------------------------------------------------ palettes
const NAMED = {
  sunset: ['#2a2d68', '#7b3f7a', '#cf5a5e', '#f08a4b', '#ffcf7a'], sunrise: ['#2b3a6e', '#8a5a9a', '#e98a8a', '#f8c58e', '#fff1d0'],
  ocean: ['#03256c', '#2541b2', '#1768ac', '#06bee1', '#c5f4ff'], sea: ['#03256c', '#2541b2', '#1768ac', '#06bee1', '#c5f4ff'],
  forest: ['#1b3022', '#2f5233', '#4f7942', '#8aa66a', '#d4c99e'], desert: ['#5a3a22', '#a8683c', '#d9a066', '#edc98f', '#f7ead0'],
  autumn: ['#5b2a12', '#9c3d12', '#d4691e', '#e8a33d', '#f2d38a'], spring: ['#f7b2c4', '#f7d6e0', '#b8e0a8', '#7cc47a', '#fdf6c3'],
  winter: ['#1c2b3a', '#3e5871', '#8fb3cf', '#d6e6f2', '#ffffff'], summer: ['#ff6b35', '#f7c548', '#2ec4b6', '#0081a7', '#fdfcdc'],
  pastel: ['#ffd1dc', '#ffe5b4', '#fdfd96', '#b5e7a0', '#aec6cf'], neon: ['#12062b', '#ff2a6d', '#ff7ab8', '#05d9e8', '#d1f7ff'],
  earth: ['#3d2b1f', '#6b4f3a', '#a67b5b', '#c8b08a', '#e8dcc4'], earthy: ['#3d2b1f', '#6b4f3a', '#a67b5b', '#c8b08a', '#e8dcc4'],
  scandinavian: ['#f4f1ea', '#d9d4c7', '#a7a39a', '#5f6b6d', '#2e3436'], nordic: ['#f4f1ea', '#d9d4c7', '#a7a39a', '#5f6b6d', '#2e3436'],
  industrial: ['#2b2d2f', '#4a4e52', '#7a7f84', '#b0703c', '#d8d6d0'], luxury: ['#0f0f10', '#2a2522', '#7a5c3a', '#c9a24d', '#f3e9d2'],
  modern: ['#111418', '#3a3f45', '#9aa1a8', '#e6e8ea', '#d1492e'], minimal: ['#ffffff', '#eeeeee', '#bdbdbd', '#616161', '#212121'],
  tropical: ['#004e64', '#00a5cf', '#9fffcb', '#25a18e', '#ffb627'], mediterranean: ['#1d3557', '#457b9d', '#a8dadc', '#f1faee', '#e9c46a'],
  vintage: ['#5d4037', '#8d6e63', '#d7ccc8', '#a1887f', '#ffcc80'], warm: ['#6b2d1a', '#b5522b', '#e08a3c', '#f2c46d', '#fbe7c6'],
  cool: ['#0b1f3a', '#1f4e79', '#3a7ca5', '#81c3d7', '#d9f0f7'], night: ['#03060f', '#0a1430', '#16284d', '#3c5a8c', '#ffd68a'],
  calm: ['#e8eef1', '#bcd4de', '#7fa9bc', '#4f7c8f', '#2c4a59'], moody: ['#15171c', '#2c2f36', '#4b4f58', '#8a7360', '#c9b79c'],
};
export const PALETTE_NAMES = Object.keys(NAMED);
export function paletteFrom(text, n = 5) {
  const t = String(text || '').toLowerCase();
  const name = PALETTE_NAMES.find(k => new RegExp(`\\b${k}\\b`).test(t));
  if (name) return { name, colours: NAMED[name].map(rgb) };
  const cs = coloursIn(t);
  if (cs.length) {
    // the colours said, and shades between them
    const out = [];
    if (cs.length === 1) { const c = cs[0]; return { name: 'shades', colours: [shift(c, -0.3), shift(c, -0.15), c, shift(c, 0.15), shift(c, 0.3, -0.1)] }; }
    for (let i = 0; i < n; i++) { const u = i / (n - 1) * (cs.length - 1), a = Math.floor(u), b = Math.min(cs.length - 1, a + 1); out.push(mix(cs[a], cs[b], u - a)); }
    return { name: 'blend', colours: out };
  }
  return null;
}
// the main colours of a picture: k-means on a small copy, the biggest groups first
export function paletteOfImage(img, n = 6) {
  const s = 96, c = canvas(s, s * (img.height || 1) / (img.width || 1) || s), g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, c.width, c.height);
  const d = g.getImageData(0, 0, c.width, c.height).data, px = [];
  for (let i = 0; i < d.length; i += 4) px.push([d[i], d[i + 1], d[i + 2]]);
  let cent = Array.from({ length: n }, (_, i) => px[Math.floor((i + 0.5) / n * px.length)].slice());
  let count = new Array(n).fill(0);
  for (let it = 0; it < 10; it++) {
    const sum = cent.map(() => [0, 0, 0]); count = new Array(n).fill(0);
    for (const p of px) { let bi = 0, bd = 1e9; for (let k = 0; k < n; k++) { const q = cent[k], dd = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2; if (dd < bd) { bd = dd; bi = k; } } sum[bi][0] += p[0]; sum[bi][1] += p[1]; sum[bi][2] += p[2]; count[bi]++; }
    cent = cent.map((q, k) => count[k] ? sum[k].map(v => v / count[k]) : q);
  }
  return cent.map((c, k) => ({ c, n: count[k] })).filter(x => x.n).sort((a, b) => b.n - a.n).map(x => x.c);
}
export function paletteCard(colours, { title = '', width = 1600, height = 900 } = {}) {
  const c = canvas(width, height), g = c.getContext('2d'), n = colours.length, pad = Math.round(width * 0.04);
  g.fillStyle = '#f5f4f0'; g.fillRect(0, 0, width, height);
  const top = title ? Math.round(height * 0.16) : pad, sw = (width - pad * 2) / n, sh = height - top - pad - height * 0.16;
  if (title) { g.fillStyle = '#1c1d20'; g.font = `700 ${Math.round(height * 0.065)}px ${FONT}`; g.textBaseline = 'middle'; g.fillText(title, pad, top / 2 + pad * 0.3); }
  colours.forEach((col, i) => {
    const x = pad + i * sw;
    g.fillStyle = css(col); g.fillRect(x, top, sw - 1, sh);
    const [h, s, l] = toHsl(col);
    g.fillStyle = '#1c1d20'; g.font = `600 ${Math.round(height * 0.036)}px ${FONT}`; g.textBaseline = 'top';
    g.fillText(hex(col).toUpperCase(), x + sw * 0.06, top + sh + height * 0.03);
    g.fillStyle = '#6b6d72'; g.font = `400 ${Math.round(height * 0.026)}px ${FONT}`;
    g.fillText(`rgb ${col.map(v => Math.round(v)).join(' ')}`, x + sw * 0.06, top + sh + height * 0.085);
  });
  return c;
}

// ------------------------------------------------------------------ title cards
export function titleCard(title, { subtitle = '', colours = null, width = 1920, height = 1080, style = 'gradient' } = {}) {
  const c = canvas(width, height), g = c.getContext('2d');
  titleFrame(g, width, height, { title, subtitle, t: 99, colours, bg: style });
  return c;
}
function background(g, W, H, colours, bg) {
  const cs = colours?.length ? colours : bg === 'light' ? [rgb('#f6f4ef'), rgb('#e7e2d8')] : bg === 'dark' ? [rgb('#0d1017'), rgb('#1d2330')] : [rgb('#1d2b64'), rgb('#f8cdda')];
  const gr = g.createLinearGradient(0, 0, W, H); cs.forEach((col, i) => gr.addColorStop(i / Math.max(1, cs.length - 1), css(col)));
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  return cs;
}
// letters rise and fade in one after another; the line under it follows; t in seconds
export function titleFrame(g, W, H, { title = '', subtitle = '', t = 0, colours = null, bg = 'gradient', image = null } = {}) {
  let cs;
  if (image) { const k = Math.max(W / image.width, H / image.height) * (1.06 - Math.min(1, t / 6) * 0.05); g.drawImage(image, (W - image.width * k) / 2, (H - image.height * k) / 2, image.width * k, image.height * k); g.fillStyle = 'rgba(0,0,0,0.38)'; g.fillRect(0, 0, W, H); cs = [rgb('#000000')]; }
  else cs = background(g, W, H, colours, bg);
  const avg = cs.reduce((a, b) => mix(a, b, 0.5)), ink = lum(avg) > 0.6 ? '#15171c' : '#ffffff';
  let size = Math.round(Math.min(W, H) * 0.12);
  g.font = `800 ${size}px ${FONT}`;
  while (g.measureText(title).width > W * 0.86 && size > 12) { size -= 2; g.font = `800 ${size}px ${FONT}`; }
  const total = g.measureText(title).width, y = H / 2 - (subtitle ? size * 0.25 : 0);
  let x = (W - total) / 2;
  g.textBaseline = 'middle';
  [...title].forEach((ch, i) => {
    const w = g.measureText(ch).width, k = Math.max(0, Math.min(1, (t - i * 0.045) / 0.45)), e = 1 - Math.pow(1 - k, 3);
    g.globalAlpha = e; g.fillStyle = ink; g.fillText(ch, x, y + (1 - e) * size * 0.5); x += w;
  });
  g.globalAlpha = 1;
  if (subtitle) {
    const k = Math.max(0, Math.min(1, (t - title.length * 0.045 - 0.25) / 0.6));
    g.globalAlpha = k; g.fillStyle = ink; g.font = `400 ${Math.round(size * 0.34)}px ${FONT}`; g.textAlign = 'center';
    g.fillText(subtitle, W / 2, y + size * 0.85); g.textAlign = 'start'; g.globalAlpha = 1;
    const lw = Math.min(W * 0.3, total * 0.6) * k; g.fillStyle = ink; g.globalAlpha = 0.6; g.fillRect(W / 2 - lw / 2, y + size * 0.55, lw, Math.max(2, size * 0.03)); g.globalAlpha = 1;
  }
}
// a number counting from `from` to `to` over the seconds (a countdown when from > to)
export function countFrame(g, W, H, { from = 10, to = 0, t = 0, seconds = 10, colours = null, label = '' } = {}) {
  const cs = background(g, W, H, colours, 'dark'), ink = '#ffffff';
  const u = Math.max(0, Math.min(1, t / seconds)), down = from > to, steps = Math.abs(to - from);
  const whole = steps <= 60, v = whole ? from + Math.sign(to - from) * Math.min(steps, Math.floor(u * steps + (down ? 0 : 1e-9))) : from + (to - from) * (1 - Math.pow(1 - u, 3));
  const tick = whole ? (u * steps) % 1 : 0, pop = whole ? 1 + 0.12 * Math.max(0, 1 - tick * 4) : 1;
  const text = whole ? String(v) : Math.round(v).toLocaleString('en');
  const size = Math.round(Math.min(W, H) * 0.32 * pop);
  g.fillStyle = ink; g.font = `800 ${size}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, W / 2, H / 2);
  if (whole) { g.strokeStyle = css(cs[cs.length - 1] ? shift(cs[cs.length - 1], 0.4) : [255, 255, 255], 0.8); g.lineWidth = Math.max(3, Math.min(W, H) * 0.012); g.beginPath(); g.arc(W / 2, H / 2, Math.min(W, H) * 0.36, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * (1 - tick)); g.stroke(); }
  if (label) { g.font = `500 ${Math.round(Math.min(W, H) * 0.05)}px ${FONT}`; g.globalAlpha = 0.8; g.fillText(label, W / 2, H * 0.86); g.globalAlpha = 1; }
  g.textAlign = 'start';
}

// ------------------------------------------------------------------ a plan of the scene from above
// items: [{name, minX, maxX, minZ, maxZ, height}] in metres (x east, z south)
export function planCard(items, { title = 'Plan', width = 1600, height = 1600 } = {}) {
  const c = canvas(width, height), g = c.getContext('2d');
  g.fillStyle = '#f7f6f2'; g.fillRect(0, 0, width, height);
  if (!items.length) return c;
  const pad = width * 0.08, head = height * 0.08;
  let x0 = Math.min(...items.map(i => i.minX)), x1 = Math.max(...items.map(i => i.maxX)), z0 = Math.min(...items.map(i => i.minZ)), z1 = Math.max(...items.map(i => i.maxZ));
  const span = Math.max(x1 - x0, z1 - z0, 1), k = Math.min((width - pad * 2) / (x1 - x0 || 1), (height - pad * 2 - head) / (z1 - z0 || 1));
  const ox = (width - (x1 - x0) * k) / 2, oz = head + (height - head - (z1 - z0) * k) / 2;
  const X = x => ox + (x - x0) * k, Z = z => oz + (z - z0) * k;
  // a grid every round number of metres
  const step = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].find(s => span / s <= 14) || 1000;
  g.strokeStyle = 'rgba(0,0,0,0.06)'; g.lineWidth = 1;
  for (let x = Math.ceil(x0 / step) * step; x <= x1; x += step) { g.beginPath(); g.moveTo(X(x), Z(z0)); g.lineTo(X(x), Z(z1)); g.stroke(); }
  for (let z = Math.ceil(z0 / step) * step; z <= z1; z += step) { g.beginPath(); g.moveTo(X(x0), Z(z)); g.lineTo(X(x1), Z(z)); g.stroke(); }
  const maxH = Math.max(...items.map(i => i.height || 0), 1);
  const sorted = [...items].sort((a, b) => (b.maxX - b.minX) * (b.maxZ - b.minZ) - (a.maxX - a.minX) * (a.maxZ - a.minZ));
  for (const it of sorted) {
    const tone = 0.35 + 0.5 * (1 - (it.height || 0) / maxH), big = (it.maxX - it.minX) * (it.maxZ - it.minZ) > span * span * 0.5;
    g.fillStyle = big ? 'rgba(160,170,150,0.25)' : css(mix(rgb('#2f3b4c'), rgb('#dfe3e8'), tone), 0.92);
    g.strokeStyle = '#2b2f36'; g.lineWidth = Math.max(1, width / 800);
    g.fillRect(X(it.minX), Z(it.minZ), (it.maxX - it.minX) * k, (it.maxZ - it.minZ) * k); g.strokeRect(X(it.minX), Z(it.minZ), (it.maxX - it.minX) * k, (it.maxZ - it.minZ) * k);
  }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const it of sorted) {
    const w = (it.maxX - it.minX) * k, h = (it.maxZ - it.minZ) * k, fs = Math.max(11, Math.min(width * 0.022, w / Math.max(4, it.name.length) * 1.6));
    g.font = `600 ${fs}px ${FONT}`; const big = (it.maxX - it.minX) * (it.maxZ - it.minZ) > span * span * 0.5;
    const tx = X((it.minX + it.maxX) / 2), tz = big ? Z(it.maxZ) - fs : Z((it.minZ + it.maxZ) / 2);
    g.fillStyle = big ? '#4a5160' : (w > fs * 2 && h > fs * 1.4 ? '#ffffff' : '#1c1d20');
    g.fillText(it.name, tx, tz + (w > fs * 2 && h > fs * 1.4 || big ? 0 : -h / 2 - fs * 0.8));
    if (it.height && !big && w > fs * 3 && h > fs * 2.6) { g.font = `400 ${fs * 0.75}px ${FONT}`; g.fillText(`${it.height.toFixed(1)} m high`, tx, tz + fs); }
  }
  g.textAlign = 'start';
  // title, north arrow, scale bar
  g.fillStyle = '#1c1d20'; g.font = `700 ${Math.round(head * 0.45)}px ${FONT}`; g.textBaseline = 'middle'; g.fillText(title, pad * 0.6, head * 0.6);
  const ax = width - pad * 0.7, ay = head * 0.65, ar = head * 0.3;
  g.beginPath(); g.moveTo(ax, ay - ar); g.lineTo(ax + ar * 0.45, ay + ar * 0.6); g.lineTo(ax, ay + ar * 0.25); g.lineTo(ax - ar * 0.45, ay + ar * 0.6); g.closePath(); g.fill();
  g.font = `700 ${Math.round(ar * 0.8)}px ${FONT}`; g.textAlign = 'center'; g.fillText('N', ax, ay - ar * 1.5); g.textAlign = 'start';
  const bar = step * k, bx = pad * 0.6, by = height - pad * 0.45;
  g.fillRect(bx, by, bar, Math.max(3, height / 400)); g.fillRect(bx, by - 6, 2, 12); g.fillRect(bx + bar - 2, by - 6, 2, 12);
  g.font = `500 ${Math.round(height * 0.018)}px ${FONT}`; g.textBaseline = 'bottom'; g.fillText(`${step} m`, bx, by - 8);
  return c;
}
