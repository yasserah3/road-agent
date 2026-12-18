// Colours for the painter: [r, g, b] 0 … 255, mixed, lit, shifted, and read from words.
import { COLORS, COLOR_MODS } from '../lexicon.js';

export const rgb = hex => {
  const s = String(hex || '#000').replace('#', '');
  const f = s.length === 3 ? s.split('').map(c => c + c).join('') : s.padEnd(6, '0');
  return [parseInt(f.slice(0, 2), 16), parseInt(f.slice(2, 4), 16), parseInt(f.slice(4, 6), 16)];
};
const c255 = v => Math.max(0, Math.min(255, Math.round(v)));
export const hex = c => '#' + c.slice(0, 3).map(v => c255(v).toString(16).padStart(2, '0')).join('');
export const css = (c, a = 1) => a >= 1 ? hex(c) : `rgba(${c255(c[0])},${c255(c[1])},${c255(c[2])},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const mul = (a, b) => [a[0] * b[0] / 255, a[1] * b[1] / 255, a[2] * b[2] / 255];
export const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const lum = c => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;

export function toHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
export function fromHsl([h, s, l]) {
  h = ((h % 360) + 360) % 360 / 360;
  if (!s) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = t => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
}
// lightness / saturation moved by dl, ds (−1 … 1), the hue turned by dh degrees
export function shift(c, dl = 0, ds = 0, dh = 0) {
  const [h, s, l] = toHsl(c);
  return fromHsl([h + dh, Math.max(0, Math.min(1, s + ds)), Math.max(0, Math.min(1, l + dl))]);
}

// the colours a text names, in order: “red brick”, “dark green marble”, “#3366aa” → [[r,g,b], …]
const NAMES = Object.keys(COLORS).filter(n => n.length > 2).sort((a, b) => b.length - a.length);
export function coloursIn(text) {
  const t = ' ' + String(text || '').toLowerCase().replace(/[^a-z0-9#\s-]+/g, ' ').replace(/\s+/g, ' ') + ' ';
  const found = [];
  for (const m of t.matchAll(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/g)) found.push({ at: m.index, c: rgb(m[0]) });
  const taken = [];
  for (const n of NAMES) {
    const rx = new RegExp(`(?:\\b(${Object.keys(COLOR_MODS).join('|')})\\s+)?\\b${n.replace(/[-_]/g, '[ _-]?')}\\b`, 'g');
    for (const m of t.matchAll(rx)) {
      const s = m.index, e = s + m[0].length;
      if (taken.some(([a, b]) => s < b && e > a)) continue;
      taken.push([s, e]);
      let c = rgb(COLORS[n]);
      const mod = m[1] && COLOR_MODS[m[1]];
      if (mod) c = shift(c, mod[0], mod[1]);
      found.push({ at: s, c, name: n });
    }
  }
  return found.sort((a, b) => a.at - b.at).map(f => f.c);
}
