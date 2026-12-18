// The painter: a scene description (describe.js) → a picture drawn with shapes on a canvas, in layers from the
// back to the front: sky (by the hour), stars / aurora / rainbow, sun or moon, clouds, mountains, city skyline,
// hills, desert dunes, water (sea, lake, river) with reflections, beach, ground, road, trees, houses and other
// things, weather (rain, snow, fog, storm), then the mood (warm, pastel, neon …) and the style (painted,
// watercolour, flat, retro). Far things take the colour of the air (aerial haze), lit faces turn to the sun.
//
//   paintScene(desc, {width, height, t})  → canvas;  t = seconds into an animation (clouds drift, waves move,
//   rain falls, windmills turn, birds fly); an animation of the light changes desc.hour between frames.
// The same description and size always give the same picture (everything random comes from desc.seed).
import { rng, noise1, fbm1, noise2 } from './noise.js';
import { rgb, css, mix, mul, scale, shift, lum } from './colour.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function canvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }

// ------------------------------------------------------------------ light by the hour
const SKY = [ // hour, top, middle, horizon
  [0, '#03060f', '#0a1430', '#16284d'], [5, '#0b1330', '#2a2f5e', '#5a4a72'], [6.3, '#2b3a6e', '#c8708a', '#f8c58e'],
  [8, '#4f86d0', '#9cc2ea', '#f1e2c8'], [12, '#2f6fd0', '#76aeea', '#cfe6fa'], [16, '#3f78cc', '#8fbbe6', '#efe2c6'],
  [18.2, '#3d5596', '#e4935a', '#ffd08a'], [19, '#2a2d68', '#cf5a5e', '#ffad5c'], [19.7, '#1a2150', '#56467f', '#d9887a'],
  [21, '#070d22', '#122046', '#26345c'], [24, '#03060f', '#0a1430', '#16284d'],
];
const LIGHT = [ // hour, sunlight colour, how bright the land is
  [0, '#6f86c9', 0.24], [5.5, '#7d84b8', 0.3], [6.3, '#ffb27a', 0.56], [8, '#fff0dc', 0.86], [12, '#fffaf0', 1],
  [16, '#fff0d8', 0.95], [18.2, '#ffb560', 0.8], [19, '#ff8a55', 0.62], [19.7, '#a88ab8', 0.45], [21, '#6f86c9', 0.27], [24, '#6f86c9', 0.24],
];
function at(table, h) {
  h = ((h % 24) + 24) % 24;
  let i = 0; while (i < table.length - 2 && table[i + 1][0] <= h) i++;
  const a = table[i], b = table[i + 1], k = (h - a[0]) / (b[0] - a[0] || 1);
  return a.slice(1).map((v, j) => typeof v === 'number' ? v + (b[j + 1] - v) * k : mix(rgb(v), rgb(b[j + 1]), k));
}
// how high the sun is: 1 at noon, 0 at the horizon, below 0 at night
export const sunHeight = h => Math.sin(Math.PI * (h - 6.2) / 13);

function lightFor(desc) {
  let [top, mid, low] = at(SKY, desc.hour);
  let [sun, amb] = at(LIGHT, desc.hour);
  const w = desc.weather, grey = rgb('#8a9099');
  const dull = w === 'overcast' ? 0.55 : w === 'rain' ? 0.6 : w === 'storm' ? 0.72 : w === 'snow' ? 0.45 : w === 'fog' ? 0.35 : w === 'cloudy' ? 0.12 : 0;
  if (dull) {
    const g = scale(grey, w === 'storm' ? 0.55 : 0.6 + amb * 0.45);
    top = mix(top, g, dull); mid = mix(mid, g, dull); low = mix(low, w === 'fog' || w === 'snow' ? scale(rgb('#e6e8ea'), 0.4 + amb * 0.6) : g, dull);
    sun = mix(sun, rgb('#dde3ea'), dull * 0.7); amb *= 1 - dull * 0.25;
  }
  const neon = desc.moods.includes('neon') || desc.style === 'retro';
  if (neon) { top = rgb('#12062b'); mid = rgb('#5a1670'); low = rgb('#ff5f8f'); sun = rgb('#ff7ab8'); amb = Math.min(amb, 0.55); }
  const haze = mix(low, mid, 0.25);
  return { top, mid, low, sun, amb, haze, neon, night: sunHeight(desc.hour) < -0.12 };
}
// a land colour lit by the light and faded into the air with distance (0 near … 1 at the horizon)
function lit(L, base, far = 0, hazeK = 1) {
  const c = mix(scale(mul(base, L.sun), L.amb), scale(base, L.amb * 0.55), 0.35);
  return mix(c, L.haze, clamp(far * hazeK, 0, 1));
}

// ridged noise: sharp tops, wide valleys (mountain peaks), 0 … 1
function peaks(x, seed) {
  let s = 0, amp = 1, f = 1, norm = 0;
  for (let o = 0; o < 6; o++) { const n = 1 - Math.abs(noise1(x * f, seed + o * 17)); s += n * n * amp; norm += amp; amp *= 0.48; f *= 2.05; }
  return Math.pow(s / norm, 1.35);
}

// ------------------------------------------------------------------ cached textures (grain, paper, grass)
const cache = new Map();
function cached(key, make) { if (!cache.has(key)) { if (cache.size > 24) cache.delete(cache.keys().next().value); cache.set(key, make()); } return cache.get(key); }
function grainTile(seed) {
  return cached('grain' + seed, () => {
    const c = canvas(256, 256), g = c.getContext('2d'), d = g.createImageData(256, 256), r = rng(seed);
    for (let i = 0; i < d.data.length; i += 4) { const v = 128 + (r() - 0.5) * 120; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
    g.putImageData(d, 0, 0); return c;
  });
}
function paperTile(seed) {
  return cached('paper' + seed, () => {
    const s = 384, c = canvas(s, s), g = c.getContext('2d'), d = g.createImageData(s, s);
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const v = 200 + 40 * noise2(x / 9, y / 9, seed, s / 9) + 15 * noise2(x / 2.5, y / 2.5, seed + 3, Math.round(s / 2.5));
      const i = (y * s + x) * 4; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255;
    }
    g.putImageData(d, 0, 0); return c;
  });
}
function tiled(g, tile, W, H, op, alpha) {
  g.save(); g.globalCompositeOperation = op; g.globalAlpha = alpha;
  g.fillStyle = g.createPattern(tile, 'repeat'); g.fillRect(0, 0, W, H); g.restore();
}

// ------------------------------------------------------------------ the picture
export function paintScene(desc, { width = 1600, height = 900, t = 0 } = {}) {
  const W = Math.round(width), H = Math.round(height), S = Math.min(W, H);
  const out = canvas(W, H), g = out.getContext('2d');
  const R = rng(desc.seed), L = lightFor(desc), flat = desc.style === 'flat', retro = desc.style === 'retro';
  const land = new Set(desc.land), water = land.has('sea') ? 'sea' : land.has('lake') ? 'lake' : null;
  const hy = Math.round(H * (W < H ? 0.6 : water && !land.has('mountains') ? 0.58 : land.has('city') ? 0.63 : 0.6));
  const sunH = sunHeight(desc.hour), sunLeft = desc.hour < 12.5;
  // a vertical fill (one colour in the flat style)
  const fillV = (y0, y1, c0, c1, a = 1) => {
    if (flat) return css(mix(c0, c1, 0.5), a);
    const gr = g.createLinearGradient(0, y0, 0, y1); gr.addColorStop(0, css(c0, a)); gr.addColorStop(1, css(c1, a)); return gr;
  };
  const rnd = (a, b) => a + (b - a) * R();

  // ---- sky
  g.fillStyle = fillV(0, hy, L.top, L.low);
  if (!flat) { const gr = g.createLinearGradient(0, 0, 0, hy); gr.addColorStop(0, css(L.top)); gr.addColorStop(0.62, css(L.mid)); gr.addColorStop(1, css(L.low)); g.fillStyle = gr; }
  g.fillRect(0, 0, W, hy + 2);

  // ---- stars, aurora, rainbow
  if (desc.items.stars) {
    const r = rng(desc.seed + 5), n = Math.round(W * H / 5200);
    for (let i = 0; i < n; i++) {
      const x = r() * W, y = r() * hy * 0.95, s = 0.4 + r() * r() * 1.8, tw = 0.55 + 0.45 * Math.sin(t * (1 + r() * 3) + r() * 6.3);
      g.fillStyle = css([255, 248, 235], (0.25 + 0.75 * r()) * tw * smooth(hy * 0.98, hy * 0.45, y)); g.fillRect(x, y, s * S / 900, s * S / 900);
    }
  }
  if (desc.items.aurora && L.night) {
    g.save(); g.globalCompositeOperation = 'lighter';
    for (let band = 0; band < 3; band++) {
      const base = hy * (0.18 + band * 0.12), len = hy * (0.28 + band * 0.08), step = Math.max(2, Math.round(W / 480));
      for (let x = 0; x < W; x += step) {
        const u = x / W, y0 = base + hy * 0.12 * fbm1(u * 2.2 + band * 7 + t * 0.05, { seed: desc.seed + band, octaves: 3 }), k = 0.5 + 0.5 * noise1(u * 9 + t * 0.4 + band * 3, desc.seed);
        const gr = g.createLinearGradient(0, y0, 0, y0 + len);
        gr.addColorStop(0, css(band === 1 ? [190, 90, 255] : [90, 255, 170], 0)); gr.addColorStop(0.35, css(band === 1 ? [170, 80, 255] : [70, 255, 160], 0.11 * k));
        gr.addColorStop(1, css([40, 200, 140], 0));
        g.fillStyle = gr; g.fillRect(x, y0, step, len);
      }
    }
    g.restore();
  }
  if (desc.items.rainbow && sunH > 0) {
    const cx = W * (sunLeft ? 0.68 : 0.32), cy = hy * 1.05, r0 = Math.min(W * 0.42, hy * 0.95), bw = S * 0.012;
    ['#ff3b30', '#ff9500', '#ffcc00', '#34c759', '#32ade6', '#5856d6', '#af52de'].forEach((c, i) => { g.strokeStyle = css(rgb(c), 0.16); g.lineWidth = bw; g.beginPath(); g.arc(cx, cy, r0 - i * bw, Math.PI, 2 * Math.PI); g.stroke(); });
  }

  // ---- sun or moon
  const sunX = W * clamp(0.25 + 0.5 * (desc.hour - 6) / 13.5, 0.2, 0.8), sunY = hy - sunH * hy * 0.9 + (sunH < 0.05 ? (0.05 - sunH) * hy * 0.3 : 0);
  const showSun = sunH > -0.08 && !['overcast', 'rain', 'storm'].includes(desc.weather), sunR = S * (retro ? 0.13 : 0.034);
  let moon = null;
  if (showSun) {
    const glowR = S * (0.32 + (1 - clamp(sunH, 0, 1)) * 0.3), k = desc.weather === 'fog' ? 0.5 : 1;
    if (!flat) { const gr = g.createRadialGradient(sunX, sunY, 0, sunX, sunY, glowR); gr.addColorStop(0, css(mix(L.sun, [255, 255, 255], 0.5), 0.55 * k)); gr.addColorStop(0.25, css(L.sun, 0.22 * k)); gr.addColorStop(1, css(L.sun, 0)); g.fillStyle = gr; g.fillRect(0, 0, W, hy + 2); }
    g.save(); g.beginPath(); g.rect(0, 0, W, hy); g.clip();
    if (retro) {
      const gr = g.createLinearGradient(0, sunY - sunR, 0, sunY + sunR); gr.addColorStop(0, '#ffe66d'); gr.addColorStop(1, '#ff3f8e'); g.fillStyle = gr;
      g.beginPath(); g.arc(sunX, sunY, sunR, 0, 2 * Math.PI); g.fill();
      g.fillStyle = css(L.mid); for (let i = 0; i < 7; i++) { const y = sunY + sunR * (0.1 + i * 0.13), hgt = sunR * (0.02 + i * 0.012); g.fillRect(sunX - sunR, y, sunR * 2, hgt); }
    } else { g.fillStyle = css(mix(L.sun, [255, 255, 240], sunH > 0.3 ? 0.75 : 0.35), desc.weather === 'fog' ? 0.6 : 1); g.beginPath(); g.arc(sunX, sunY, sunR, 0, 2 * Math.PI); g.fill(); }
    g.restore();
  } else if (desc.items.moon) {
    const mx = W * (0.6 + 0.25 * R()), my = hy * (0.22 + 0.15 * R()), mr = S * 0.03;
    moon = { x: mx, y: my };
    if (!flat) { const gr = g.createRadialGradient(mx, my, 0, mx, my, mr * 9); gr.addColorStop(0, 'rgba(220,230,255,0.28)'); gr.addColorStop(1, 'rgba(220,230,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, W, hy); }
    g.fillStyle = '#f1f3ff'; g.beginPath(); g.arc(mx, my, mr, 0, 2 * Math.PI); g.fill();
    if (/crescent/.test(desc.text.toLowerCase())) { g.fillStyle = css(mix(L.top, L.mid, 0.3)); g.beginPath(); g.arc(mx + mr * 0.45, my - mr * 0.15, mr * 0.9, 0, 2 * Math.PI); g.fill(); }
    else { g.fillStyle = 'rgba(160,170,200,0.25)'; [[-0.3, -0.2, 0.22], [0.25, 0.3, 0.16], [0.1, -0.35, 0.1]].forEach(([dx, dy, r]) => { g.beginPath(); g.arc(mx + dx * mr, my + dy * mr, r * mr, 0, 2 * Math.PI); g.fill(); }); }
  }

  // ---- clouds (they drift with t): each one a group of puffs with a flat base, lit from above, drawn on their
  // own layer and softened a little
  const nClouds = Math.round(desc.clouds * (W > H ? 14 : 10));
  if (nClouds) {
    const r = rng(desc.seed + 11), lay = canvas(W, hy + 4), cg = lay.getContext('2d');
    const kLit = L.night ? 0.32 : 1;
    const litC = scale(mix(mix([255, 255, 255], L.sun, 0.45), L.low, 0.12), kLit), darkC = mix(L.mid, [92, 98, 112], desc.weather === 'storm' ? 0.8 : 0.5);
    for (let i = 0; i < nClouds; i++) {
      const cw = W * (0.1 + r() * 0.24), ch = cw * (0.2 + r() * 0.12), speed = (6 + r() * 14) * S / 900;
      const cx = ((r() * (W + cw * 2) + t * speed) % (W + cw * 2)) - cw, base = hy * (0.12 + r() * (desc.clouds >= 1 ? 0.72 : 0.5));
      const puffs = 7 + Math.floor(r() * 8), list = [];
      for (let p = 0; p < puffs; p++) {
        const u = (p + 0.5) / puffs - 0.5, pr = ch * (0.35 + 0.55 * (1 - Math.abs(u) * 1.6) * (0.6 + r() * 0.5));
        list.push([cx + u * cw + (r() - 0.5) * cw * 0.12, base - pr * (0.4 + r() * 0.5), Math.max(ch * 0.15, pr)]);
      }
      cg.save(); cg.beginPath(); cg.rect(cx - cw, base - ch * 3, cw * 2, ch * 3 + ch * 0.12); cg.clip();
      const gr = flat ? css(mix(litC, darkC, 0.3), 0.95) : cg.createLinearGradient(0, base - ch * 1.6, 0, base + ch * 0.1);
      if (!flat) { gr.addColorStop(0, css(litC, 0.95)); gr.addColorStop(0.55, css(mix(litC, darkC, 0.45), 0.92)); gr.addColorStop(1, css(darkC, 0.9)); }
      cg.fillStyle = gr; cg.beginPath(); for (const [px, py, pr] of list) { cg.moveTo(px + pr, py); cg.arc(px, py, pr, 0, 2 * Math.PI); } cg.fill();
      if (!flat) { cg.fillStyle = css(mix(litC, [255, 255, 255], 0.3), 0.35); cg.beginPath(); for (const [px, py, pr] of list) { const hx = px + (sunLeft ? -1 : 1) * pr * 0.25, hy2 = py - pr * 0.3; cg.moveTo(hx + pr * 0.6, hy2); cg.arc(hx, hy2, pr * 0.6, 0, 2 * Math.PI); } cg.fill(); }
      cg.restore();
    }
    g.save(); if (!flat) g.filter = `blur(${Math.max(0.8, S / 420)}px)`; g.globalAlpha = L.night ? 0.8 : 0.95; g.drawImage(lay, 0, 0); g.restore();
    if (desc.clouds >= 1 && !flat) { g.fillStyle = fillV(0, hy, mix(darkC, [40, 44, 52], 0.3), mix(L.low, darkC, 0.3), 0.45); g.fillRect(0, 0, W, hy); }
  }
  // the sky as it is now: water mirrors it
  const skyShot = water || land.has('river') ? (() => { const c = canvas(W, hy); c.getContext('2d').drawImage(out, 0, 0, W, hy, 0, 0, W, hy); return c; })() : null;

  // ---- a ridge layer drawn on its own canvas, lit on the sun's side (the ridge pushed toward the sun)
  const ridge = (fy, colLit, colDark, { snow = 0, glowEdge = null } = {}) => {
    const lay = canvas(W, H), lg = lay.getContext('2d'), step = Math.max(2, Math.round(W / 600));
    const poly = (dx, dy) => { lg.beginPath(); lg.moveTo(-10, H); for (let x = -10; x <= W + 10; x += step) lg.lineTo(x, fy(x + dx) + dy); lg.lineTo(W + 10, H); lg.closePath(); };
    poly(0, 0); lg.fillStyle = css(colDark); lg.fill();
    if (!flat) { lg.globalCompositeOperation = 'source-atop'; poly(sunLeft ? -W * 0.012 : W * 0.012, S * 0.004); lg.fillStyle = css(colLit); lg.fill(); }
    else { lg.globalCompositeOperation = 'source-atop'; poly(sunLeft ? -W * 0.01 : W * 0.01, 0); lg.fillStyle = css(mix(colLit, colDark, 0.35)); lg.fill(); }
    if (snow > 0) {
      lg.globalCompositeOperation = 'source-atop'; lg.beginPath();
      for (let x = -10; x <= W + 10; x += step) lg.lineTo(x, fy(x) - 2);
      for (let x = W + 10; x >= -10; x -= step) lg.lineTo(x, fy(x) + snow * (0.6 + 0.8 * Math.abs(noise1(x / W * 40, desc.seed + 9))));
      lg.closePath(); lg.fillStyle = css(lit(L, [240, 244, 250], 0.2), 0.92); lg.fill();
    }
    if (glowEdge) { lg.globalCompositeOperation = 'source-over'; lg.strokeStyle = glowEdge; lg.lineWidth = Math.max(1.5, S / 500); lg.beginPath(); for (let x = -10; x <= W + 10; x += step) lg.lineTo(x, fy(x)); lg.stroke(); }
    g.drawImage(lay, 0, 0);
  };

  // ---- mountains: far to near, hazier far
  if (land.has('mountains')) {
    const rock = land.has('desert') ? rgb('#a86f48') : rgb('#5e6672'), snowy = !land.has('desert') && desc.season !== 'summer' || /\b(snow|alp|glacier|peak)/.test(desc.text.toLowerCase());
    [[0.55, 2.2, 0.5], [0.4, 3, 0.32], [0.22, 4, 0.15]].forEach(([amp, freq, far], i) => {
      const off = rnd(0, 50), base = hy + (i === 2 ? H * 0.012 : 0);
      const fy = x => base - hy * amp * (0.18 + 0.82 * peaks(x / W * freq + off, desc.seed + i));
      ridge(fy, lit(L, shift(rock, 0.08), far, 1.1), lit(L, shift(rock, -0.08), far * 0.95, 1.1), { snow: snowy && i < 2 ? H * (0.025 - i * 0.008) : 0, glowEdge: L.neon ? css([255, 90, 200], 0.8 - i * 0.2) : null });
    });
  }
  // ---- city skyline (windows light up at night)
  if (land.has('city')) {
    const night = sunH < 0.05, r = rng(desc.seed + 21);
    [[0.12, 0.3, 0.55, 0.025], [0.2, 0.48, 0.18, 0.04]].forEach(([hMin, hMax, far, wMul], layer) => {
      let x = -r() * 30;
      const body = lit(L, layer ? rgb('#3c4350') : rgb('#596170'), far, 1.2), edge = L.neon ? css([layer ? 60 : 255, layer ? 230 : 70, 255], 0.75) : null;
      while (x < W) {
        const bw = W * (wMul + r() * wMul * 1.6), bh = hy * (hMin + r() * (hMax - hMin)) * (0.6 + 0.4 * Math.sin((x / W) * Math.PI)), top = hy - bh + (layer ? H * 0.01 : 0);
        g.fillStyle = css(layer ? shift(body, (r() - 0.5) * 0.06) : body); g.fillRect(x, top, bw, hy - top + 2);
        if (r() < 0.25) { g.fillRect(x + bw * 0.45, top - bh * 0.12, Math.max(1, bw * 0.05), bh * 0.12); }
        if (edge) { g.strokeStyle = edge; g.lineWidth = Math.max(1, S / 700); g.strokeRect(x + 0.5, top + 0.5, bw - 1, hy - top); }
        // windows
        const ww = Math.max(1.5, bw / 9), wh = Math.max(1.5, ww * 1.3), lights = night ? 0.42 : sunH < 0.3 ? 0.15 : 0;
        for (let wy = top + wh; wy < hy - wh; wy += wh * 2) for (let wx = x + ww; wx < x + bw - ww; wx += ww * 2) {
          const on = r() < lights;
          if (on) g.fillStyle = css(r() < 0.8 ? [255, 214, 140] : [170, 210, 255], 0.75 + 0.25 * r());
          else if (!night) g.fillStyle = css(mix(body, L.mid, 0.5), 0.5); else continue;
          g.fillRect(wx, wy, ww, wh);
        }
        x += bw + W * 0.002;
      }
    });
    if (sunH < 0.05 && !flat) { const gr = g.createLinearGradient(0, hy - hy * 0.4, 0, hy); gr.addColorStop(0, 'rgba(255,170,90,0)'); gr.addColorStop(1, css(L.neon ? [255, 60, 160] : [255, 170, 90], 0.22)); g.fillStyle = gr; g.fillRect(0, hy - hy * 0.4, W, hy * 0.4); }
  }
  // the land behind the water: what the water reflects
  const behind = (water || desc.weather === 'rain' || desc.weather === 'storm') ? (() => { const c = canvas(W, hy); c.getContext('2d').drawImage(out, 0, 0, W, hy, 0, 0, W, hy); return c; })() : skyShot;

  // ---- ground (below the horizon)
  const seasonGreen = desc.season === 'autumn' ? '#8f7a3c' : desc.season === 'spring' ? '#76a84c' : desc.season === 'winter' || desc.weather === 'snow' ? '#e6ecf2' : '#5d8a3c';
  const groundBase = rgb(retro ? '#1a0b2e' : land.has('desert') ? '#d9ad72' : land.has('snowfield') ? '#e9eef4' : seasonGreen);
  g.fillStyle = fillV(hy, H, lit(L, groundBase, 0.8), lit(L, shift(groundBase, -0.06), 0));
  g.fillRect(0, hy, W, H - hy);
  // hills: rolling layers below the horizon
  if (land.has('hills') || land.has('field') || land.has('forest')) {
    [[0.05, 1.3, 0.7], [0.11, 2, 0.42], [0.2, 2.6, 0.18]].forEach(([dy, freq, far], i) => {
      if (!land.has('hills') && i === 0) return;
      const off = rnd(0, 50), base = hy + (H - hy) * dy, amp = (H - hy) * (land.has('hills') ? 0.16 : 0.05) + hy * (land.has('hills') ? 0.04 : 0);
      const fy = x => base - amp * (0.5 + 0.5 * fbm1(x / W * freq + off, { seed: desc.seed + 30 + i, octaves: 3 }));
      const c = shift(groundBase, (i - 1) * 0.04, i * 0.03);
      ridge(fy, lit(L, shift(c, 0.06), far), lit(L, shift(c, -0.05), far));
    });
  }
  // desert dunes
  if (land.has('desert')) {
    [[0.06, 1.2, 0.55], [0.18, 1.7, 0.3], [0.38, 2.2, 0.1]].forEach(([dy, freq, far], i) => {
      const off = rnd(0, 50), base = hy + (H - hy) * dy, amp = (H - hy) * (0.1 + i * 0.06);
      const fy = x => base - amp * Math.pow(0.5 + 0.5 * Math.sin((x / W) * freq * 6.28 + off + 0.6 * fbm1(x / W * 3 + off, { seed: desc.seed + 40 + i, octaves: 2 })), 1.6);
      const c = shift(groundBase, 0.04 - i * 0.03);
      ridge(fy, lit(L, shift(c, 0.1, 0.05), far), lit(L, shift(c, -0.12), far));
    });
  }
  // retro grid floor
  if (retro) {
    g.save(); g.strokeStyle = 'rgba(255,60,200,0.85)'; g.lineWidth = Math.max(1, S / 600);
    const vx = W / 2;
    for (let i = -24; i <= 24; i++) { g.beginPath(); g.moveTo(vx + i * W * 0.006, hy); g.lineTo(vx + i * W * 0.12, H); g.stroke(); }
    for (let k = 0; k < 26; k++) { const z = ((k + (t * 1.2) % 1) / 26), y = hy + (H - hy) * Math.pow(z, 2.2); g.globalAlpha = 0.3 + 0.7 * z; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    g.restore();
  }

  // ---- water: sea (to the bottom, or to the beach), a lake (a band), or a river (winding)
  const beachTop = land.has('beach') ? hy + (H - hy) * (0.5 + 0.1 * R()) : null;
  const waterBottom = water === 'sea' ? (beachTop ?? H) : water === 'lake' ? hy + (H - hy) * (land.has('field') || land.has('forest') ? 0.42 : 0.55) : null;
  const drawWater = (clipPath, calm) => {
    g.save(); clipPath(); g.clip();
    const deep = mix(scale(L.top, 0.75), rgb('#10324a'), 0.45), near = mix(L.low, L.mid, 0.4);
    g.fillStyle = fillV(hy, H, mix(near, L.haze, 0.3), deep); g.fillRect(0, hy, W, H - hy);
    if (behind && !flat) { g.save(); g.globalAlpha = calm ? 0.5 : 0.22; g.translate(0, hy * 2); g.scale(1, -1); g.filter = calm ? 'blur(1px)' : `blur(${Math.max(2, S / 260)}px)`; g.drawImage(behind, 0, 0); g.restore(); }
    // waves and the glitter path under the sun or the moon
    const rows = Math.round((H - hy) / Math.max(2, S / 260)), wr = rng(desc.seed + 51);
    for (let k = 1; k < rows; k++) {
      const d = k / rows, y = hy + (H - hy) * Math.pow(d, 2.1), len = W * (0.004 + 0.05 * d), n = Math.round(10 + 50 * (1 - d));
      for (let j = 0; j < n; j++) {
        const x = ((wr() * W + t * (8 + 30 * d) * (wr() < 0.5 ? 1 : -1) * S / 900) % W + W) % W;
        g.fillStyle = css(wr() < 0.5 ? [255, 255, 255] : deep, calm ? 0.06 : 0.12 + 0.1 * d); g.fillRect(x, y, len * (0.4 + wr()), Math.max(1, S / 900 * (0.6 + 2 * d)));
      }
    }
    const src = showSun && sunH < 0.6 ? { x: sunX, c: mix(L.sun, [255, 250, 230], 0.5), a: 0.7 } : moon ? { x: moon.x, c: [225, 232, 255], a: 0.45 } : null;
    if (src) {
      for (let k = 0; k < rows * 1.5; k++) {
        const d = wr(), y = hy + (H - hy) * Math.pow(d, 2), spread = W * (0.01 + 0.09 * d) * (calm ? 0.6 : 1);
        const x = src.x + (noise1(k * 0.7 + t * 1.5, desc.seed) * 0.5 + (wr() - 0.5)) * spread * 2;
        g.fillStyle = css(src.c, src.a * (1 - d * 0.6) * (0.4 + 0.6 * wr())); g.fillRect(x, y, W * (0.004 + 0.02 * d) * wr(), Math.max(1, S / 700 * (0.5 + 2 * d)));
      }
    }
    g.restore();
  };
  if (water) drawWater(() => { g.beginPath(); g.rect(0, hy, W, waterBottom - hy); }, water === 'lake');
  // river: from a point on the horizon to the bottom, winding
  const riverAt = land.has('river') && !water ? (y => { const d = (y - hy) / (H - hy); return { x: W * (0.5 + 0.12 * Math.sin(d * 5 + desc.seed % 7) * (0.3 + d)), hw: W * (0.006 + 0.28 * Math.pow(d, 1.4)) }; }) : null;
  if (riverAt) drawWater(() => { g.beginPath(); for (let y = hy; y <= H; y += 4) { const r = riverAt(y); g.lineTo(r.x - r.hw, y); } for (let y = H; y >= hy; y -= 4) { const r = riverAt(y); g.lineTo(r.x + r.hw, y); } g.closePath(); }, true);
  // beach with a line of foam moving in and out
  if (beachTop) {
    const sand = rgb('#e8cf9c'), fy = x => beachTop + (H - hy) * 0.05 * fbm1(x / W * 2.5, { seed: desc.seed + 60, octaves: 3 });
    g.fillStyle = fillV(beachTop - (H - hy) * 0.05, H, lit(L, shift(sand, 0.04), 0.1), lit(L, shift(sand, -0.08), 0));
    g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= W; x += 4) g.lineTo(x, fy(x)); g.lineTo(W, H); g.closePath(); g.fill();
    const swash = (0.5 + 0.5 * Math.sin(t * 0.9)) * (H - hy) * 0.012;
    g.strokeStyle = css([255, 255, 255], 0.55 * L.amb + 0.15); g.lineWidth = Math.max(1.5, S / 400); g.beginPath();
    for (let x = 0; x <= W; x += 4) g.lineTo(x, fy(x) - swash + S * 0.002 * noise1(x / 20 + t, desc.seed)); g.stroke();
  }
  // wet ground in the rain mirrors what stands on it
  if (!water && (desc.weather === 'rain' || desc.weather === 'storm') && behind && !flat) {
    g.save(); g.beginPath(); g.rect(0, hy, W, H - hy); g.clip(); g.globalAlpha = land.has('city') || land.has('road') ? 0.32 : 0.16;
    g.translate(0, hy * 2); g.scale(1, -1); g.filter = `blur(${Math.max(1.5, S / 300)}px)`; g.drawImage(behind, 0, 0); g.restore();
  }
  // grass / sand / snow strokes on the near ground
  const ground = (y) => !(water === 'sea' && (!beachTop || y < beachTop)) && !(water === 'lake' && y < waterBottom);
  if (!flat && !retro) {
    const r = rng(desc.seed + 70), n = Math.round(W * (H - hy) / 900), grassy = !land.has('desert') && !land.has('snowfield') && desc.weather !== 'snow' && desc.season !== 'winter';
    for (let i = 0; i < n; i++) {
      const d = Math.pow(r(), 0.6), y = hy + (H - hy) * d, x = r() * W;
      if (!ground(y) || (riverAt && Math.abs(x - riverAt(y).x) < riverAt(y).hw * 1.05)) continue;
      const c = lit(L, shift(groundBase, (r() - 0.5) * 0.14, 0.05), (1 - d) * 0.7);
      g.strokeStyle = css(c, 0.5); g.lineWidth = Math.max(1, S / 900 * (0.5 + 2 * d));
      const len = (grassy ? 0.004 + 0.02 * d : 0.002 + 0.006 * d) * H;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (grassy ? (r() - 0.5) * len * 0.6 : len * 2), y - (grassy ? len : 0)); g.stroke();
    }
  }
  // road: to a point on the horizon, the middle line moving toward the viewer
  const roadAt = land.has('road') ? (y => { const d = (y - hy) / (H - hy), vx = W * (0.5 + (desc.seed % 11 - 5) * 0.012); return { x: vx + (W * 0.5 - vx) * d, hw: W * (0.004 + 0.4 * d) }; }) : null;
  if (roadAt) {
    const asphalt = lit(L, rgb('#3b3e44'), 0);
    g.fillStyle = fillV(hy, H, lit(L, rgb('#4a4e55'), 0.8), asphalt);
    g.beginPath(); for (let y = hy; y <= H; y += 4) { const r = roadAt(y); g.lineTo(r.x - r.hw, y); } for (let y = H; y >= hy; y -= 4) { const r = roadAt(y); g.lineTo(r.x + r.hw, y); } g.closePath(); g.fill();
    const lineC = css(L.night ? [255, 220, 150] : [240, 240, 230], L.night ? 0.8 : 0.85);
    g.fillStyle = lineC;
    for (let y = hy + 1; y < H; y += 2) {
      const r = roadAt(y), d = Math.max(0.001, (y - hy) / (H - hy)), z = 1 / d, lw = Math.max(0.6, W * 0.004 * d);
      g.fillRect(r.x - r.hw * 0.94 - lw / 2, y, lw, 2); g.fillRect(r.x + r.hw * 0.94 - lw / 2, y, lw, 2);
      if (((z * 0.6 - t * 4) % 2 + 2) % 2 < 0.9) g.fillRect(r.x - lw / 2, y, lw, 2);
    }
  }

  // ---- things standing on the ground, far to near
  const things = [];
  const free = (x, y, wide) => ground(y) && !(roadAt && Math.abs(x - roadAt(y).x) < roadAt(y).hw * 1.15 + wide) && !(riverAt && Math.abs(x - riverAt(y).x) < riverAt(y).hw * 1.1 + wide);
  if (desc.trees) {
    const base = desc.trees === 'palm' ? 6 : desc.trees === 'cactus' ? 9 : land.has('forest') ? 150 : land.has('mountains') ? (water ? 18 : 34) : land.has('city') ? 10 : 26;
    const n = Math.round(base * desc.many), r = rng(desc.seed + 80);
    for (let i = 0, tries = 0; i < n && tries < n * 8; tries++) {
      let d = desc.trees === 'palm' ? 0.55 + r() * 0.45 : Math.pow(r(), land.has('forest') ? 0.9 : 0.7) * 0.97 + 0.03;
      let y = hy + (H - hy) * d;
      if (beachTop && desc.trees === 'palm') { d = clamp((beachTop - hy) / (H - hy) + r() * (1 - (beachTop - hy) / (H - hy)), 0, 1); y = hy + (H - hy) * d; }
      const x = desc.trees === 'palm' ? (r() < 0.5 ? r() * W * 0.3 : W - r() * W * 0.3) : r() * W, size = H * (desc.trees === 'palm' ? 0.03 + 0.42 * Math.pow(d, 1.3) : 0.02 + (land.has('forest') ? 0.34 : 0.27) * Math.pow(d, 1.5)) * (0.75 + r() * 0.5);
      if (!free(x, y, size * 0.2)) continue;
      things.push({ y, kind: desc.trees, x, size, d, r: r() }); i++;
    }
  }
  const r2 = rng(desc.seed + 90);
  if (desc.items.house) for (let i = 0, n = 1 + Math.floor(r2() * 3); i < n; i++) { const d = 0.2 + r2() * 0.35, y = hy + (H - hy) * d, x = W * (0.15 + r2() * 0.7); if (free(x, y, H * 0.05)) things.push({ y, kind: land.has('forest') || land.has('mountains') ? 'cabin' : 'house', x, size: H * (0.04 + 0.14 * d), d, r: r2() }); }
  if (desc.items.windmill) { const d = 0.16 + r2() * 0.14, y = hy + (H - hy) * d, x = W * (r2() < 0.5 ? 0.28 : 0.7); things.push({ y, kind: 'windmill', x, size: H * (0.3 + 0.3 * d), d, r: r2() }); }
  if (desc.items.people) for (let i = 0; i < 3; i++) { const d = 0.55 + r2() * 0.3, y = hy + (H - hy) * d, x = W * (0.2 + r2() * 0.6); if (free(x, y, 0)) things.push({ y, kind: 'person', x, size: H * 0.05 * d * 1.6, d, r: r2() }); }
  if (desc.items.lighthouse && water === 'sea') things.push({ y: hy + (H - hy) * 0.12, kind: 'lighthouse', x: W * (sunLeft ? 0.84 : 0.16), size: H * 0.2, d: 0.12, r: r2() });
  if (desc.items.boats && water) for (let i = 0, n = 2 + Math.floor(r2() * 3); i < n; i++) { const d = 0.08 + r2() * 0.4, y = hy + (waterBottom - hy) * d; things.push({ y, kind: 'boat', x: W * (0.1 + r2() * 0.8), size: H * (0.03 + 0.12 * d), d, r: r2() }); }
  things.sort((a, b) => a.y - b.y);
  for (const o of things) drawThing(g, o, { L, flat, sunLeft, t, desc, S, W, H, hy });

  // ---- in the sky, in front of the land: birds, balloons
  if (desc.items.birds) { const r = rng(desc.seed + 95); for (let i = 0; i < 7; i++) { const x = ((r() * W + t * 26 * S / 900) % (W * 1.1)) - W * 0.05, y = hy * (0.2 + r() * 0.45) + Math.sin(t * 2 + i) * 3, s = S * (0.008 + r() * 0.01), f = Math.sin(t * 7 + i * 1.7) * 0.4; g.strokeStyle = css(L.night ? [200, 205, 220] : [40, 42, 50], 0.85); g.lineWidth = Math.max(1, s * 0.18); g.beginPath(); g.moveTo(x - s, y - s * (0.3 + f)); g.quadraticCurveTo(x - s * 0.4, y - s * 0.5, x, y); g.quadraticCurveTo(x + s * 0.4, y - s * 0.5, x + s, y - s * (0.3 + f)); g.stroke(); } }
  if (desc.items.balloons) { const r = rng(desc.seed + 97); for (let i = 0; i < 3; i++) { const x = W * (0.15 + r() * 0.7), y = hy * (0.25 + r() * 0.4) - t * 6 * S / 900, s = S * (0.025 + r() * 0.03), c = rgb(['#e74c3c', '#f39c12', '#3498db', '#9b59b6'][i % 4]); g.fillStyle = css(lit(L, c, 0.2)); g.beginPath(); g.ellipse(x, y, s, s * 1.15, 0, 0, 2 * Math.PI); g.fill(); g.fillStyle = css(lit(L, shift(c, 0.2), 0.2)); g.beginPath(); g.ellipse(x, y, s * 0.35, s * 1.15, 0, 0, 2 * Math.PI); g.fill(); g.strokeStyle = 'rgba(40,30,20,0.7)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x - s * 0.5, y + s); g.lineTo(x - s * 0.2, y + s * 1.6); g.moveTo(x + s * 0.5, y + s); g.lineTo(x + s * 0.2, y + s * 1.6); g.stroke(); g.fillStyle = '#5a3d22'; g.fillRect(x - s * 0.22, y + s * 1.6, s * 0.44, s * 0.3); } }

  // ---- weather in front of everything
  if (desc.weather === 'fog') {
    for (let i = 0; i < 4; i++) { const yc = hy + (i - 1.3) * H * 0.08, gr = g.createLinearGradient(0, yc - H * 0.12, 0, yc + H * 0.12); const fc = mix([235, 238, 240], L.low, 0.4); gr.addColorStop(0, css(fc, 0)); gr.addColorStop(0.5, css(fc, 0.4)); gr.addColorStop(1, css(fc, 0)); g.fillStyle = gr; g.fillRect(0, yc - H * 0.12, W, H * 0.24); }
    g.fillStyle = css(mix([230, 233, 236], L.low, 0.4), 0.18); g.fillRect(0, 0, W, H);
  }
  if (desc.weather === 'rain' || desc.weather === 'storm') {
    g.fillStyle = 'rgba(20,24,32,0.14)'; g.fillRect(0, 0, W, H);
    const r = rng(desc.seed + 100), n = Math.round(W * H / (desc.weather === 'storm' ? 1500 : 2600));
    g.strokeStyle = css(mix([200, 210, 225], L.sun, 0.2), 0.3); g.lineWidth = Math.max(1, S / 1100);
    g.beginPath();
    for (let i = 0; i < n; i++) { const len = H * (0.015 + r() * 0.035), x = r() * W, y = ((r() * H + t * H * 1.6) % (H + len)) - len; g.moveTo(x, y); g.lineTo(x - len * 0.25, y + len); }
    g.stroke();
  }
  if (desc.weather === 'storm') {
    const flash = t ? Math.max(0, 1 - ((t % 4.3) / 0.18)) : 0.0;
    if (!t || flash > 0) {
      const r = rng(desc.seed + 110 + Math.floor(t / 4.3)), bx = W * (0.25 + r() * 0.5);
      g.strokeStyle = 'rgba(235,240,255,0.9)'; g.lineWidth = Math.max(1.5, S / 450); g.beginPath(); let x = bx, y = 0; g.moveTo(x, y);
      while (y < hy * 0.95) { x += (r() - 0.5) * W * 0.05; y += hy * (0.05 + r() * 0.08); g.lineTo(x, y); } g.stroke();
      if (flash > 0) { g.fillStyle = css([230, 235, 255], 0.35 * flash); g.fillRect(0, 0, W, H); }
    }
  }
  if (desc.weather === 'snow' || (desc.season === 'winter' && /\bsnow(ing|fall)?\b/.test(desc.text.toLowerCase()))) {
    const r = rng(desc.seed + 120), n = Math.round(W * H / 3200);
    g.fillStyle = 'rgba(255,255,255,0.85)';
    for (let i = 0; i < n; i++) { const s = (0.6 + r() * r() * 2.6) * S / 900, x = (r() * W + Math.sin(t * 0.8 + i) * 10 * s) % W, y = (r() * H + t * (20 + 30 * s) * S / 900) % H; g.beginPath(); g.arc(x, y, s, 0, 2 * Math.PI); g.fill(); }
  }

  return finish(out, desc, { W, H, S, flat, L });
}

// ------------------------------------------------------------------ the things
function drawThing(g, o, { L, flat, sunLeft, t, desc, S, W, H, hy }) {
  const far = Math.pow(1 - o.d, 2) * 0.7, side = sunLeft ? -1 : 1;
  const leaf = desc.season === 'autumn' ? (o.r < 0.5 ? '#c8662a' : '#d9a33a') : desc.season === 'spring' && o.r < 0.35 ? '#f2a7c3' : desc.season === 'winter' ? '#3f5a48' : '#3f7a35';
  const { x, y, size: s } = o;
  const C = (hex, dl = 0, k = 1) => css(lit(L, shift(rgb(hex), dl), far * k));
  if (o.kind === 'pine') {
    g.fillStyle = C('#4a3424', -0.05); g.fillRect(x - s * 0.03, y - s * 0.14, s * 0.06, s * 0.14);
    for (let i = 0; i < 4; i++) {
      const w = s * 0.24 * (1 - i * 0.18), yb = y - s * (0.1 + i * 0.2), yt = yb - s * 0.34;
      g.fillStyle = C(desc.season === 'winter' ? '#2f4a3a' : '#2e5a33', -0.03 - i * 0.01);
      g.beginPath(); g.moveTo(x - w, yb); g.quadraticCurveTo(x, yb + s * 0.04, x + w, yb); g.lineTo(x, yt); g.closePath(); g.fill();
      if (!flat) { g.fillStyle = C('#4f8a4f', 0.02); g.beginPath(); g.moveTo(x, yt); g.lineTo(x + side * w * 0.9, yb); g.quadraticCurveTo(x + side * w * 0.4, yb + s * 0.02, x, yb + s * 0.02); g.closePath(); g.globalAlpha = 0.45; g.fill(); g.globalAlpha = 1; }
      if (desc.season === 'winter' || desc.weather === 'snow') { g.fillStyle = css([245, 248, 255], 0.85 * L.amb + 0.1); g.beginPath(); g.moveTo(x, yt); g.lineTo(x - w * 0.35, yt + s * 0.12); g.lineTo(x + w * 0.35, yt + s * 0.12); g.closePath(); g.fill(); }
    }
  } else if (o.kind === 'round') {
    g.fillStyle = C('#5a3e28', -0.05); g.beginPath(); g.moveTo(x - s * 0.035, y); g.lineTo(x - s * 0.02, y - s * 0.45); g.lineTo(x + s * 0.02, y - s * 0.45); g.lineTo(x + s * 0.035, y); g.closePath(); g.fill();
    const r = rng((o.r * 1e9) | 0), cy = y - s * 0.62;
    const blobs = Array.from({ length: 7 }, () => [x + (r() - 0.5) * s * 0.36, cy + (r() - 0.5) * s * 0.3, s * (0.14 + r() * 0.1)]);
    g.fillStyle = C(leaf, -0.08); for (const [bx, by, br] of blobs) { g.beginPath(); g.arc(bx, by, br, 0, 2 * Math.PI); g.fill(); }
    if (!flat) { g.fillStyle = C(leaf, 0.06); for (const [bx, by, br] of blobs) { g.beginPath(); g.arc(bx + side * br * 0.3, by - br * 0.3, br * 0.62, 0, 2 * Math.PI); g.fill(); } }
  } else if (o.kind === 'cactus') {
    const w = s * 0.09, col = C('#4f7a3a', -0.04), lite = C('#6f9a4f', 0.02);
    const limb = (x0, y0, x1, y1) => { g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
    g.strokeStyle = col; limb(x, y, x, y - s * 0.72);
    const ay = y - s * (0.3 + o.r * 0.15), by = y - s * (0.38 + (1 - o.r) * 0.12);
    g.lineWidth = w * 0.8; g.beginPath(); g.moveTo(x, ay); g.lineTo(x - s * 0.16, ay); g.lineTo(x - s * 0.16, ay - s * 0.22); g.stroke();
    g.beginPath(); g.moveTo(x, by); g.lineTo(x + s * 0.15, by); g.lineTo(x + s * 0.15, by - s * 0.18); g.stroke();
    if (!flat) { g.strokeStyle = lite; g.lineWidth = w * 0.25; g.beginPath(); g.moveTo(x + (sunLeft ? -1 : 1) * w * 0.2, y); g.lineTo(x + (sunLeft ? -1 : 1) * w * 0.2, y - s * 0.7); g.stroke(); }
    g.lineCap = 'butt';
  } else if (o.kind === 'palm') {
    const lean = (o.r - 0.5) * s * 0.5, topX = x + lean, topY = y - s;
    g.strokeStyle = C('#7a5a3a'); g.lineWidth = s * 0.045; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + lean * 0.2, y - s * 0.5, topX, topY); g.stroke();
    g.strokeStyle = C('#2f6a3a', -0.02); g.lineWidth = s * 0.03;
    for (let i = 0; i < 8; i++) {
      const a = -Math.PI / 2 + (i - 3.5) * 0.42 + Math.sin(t * 1.3 + i) * 0.04, len = s * (0.36 + 0.06 * Math.sin(i * 3));
      const ex = topX + Math.cos(a) * len, ey = topY + Math.sin(a) * len * 0.5 + len * 0.35;
      g.beginPath(); g.moveTo(topX, topY); g.quadraticCurveTo(topX + Math.cos(a) * len * 0.6, topY + Math.sin(a) * len * 0.6 - s * 0.05, ex, ey); g.stroke();
    }
    g.lineCap = 'butt'; g.fillStyle = C('#5a3a1a'); [[-1, 0], [1, 0.3], [0, 0.8]].forEach(([dx, dy]) => { g.beginPath(); g.arc(topX + dx * s * 0.025, topY + s * 0.03 + dy * s * 0.02, s * 0.022, 0, 2 * Math.PI); g.fill(); });
  } else if (o.kind === 'house' || o.kind === 'cabin') {
    const w = s * 1.1, h = s * 0.62, wall = o.kind === 'cabin' ? '#7a4f30' : ['#efe6d6', '#d8b48a', '#c96a4a', '#e9e2cf'][Math.floor(o.r * 4)], roof = o.kind === 'cabin' ? '#3e2c22' : '#7c3b2a';
    g.fillStyle = C(wall, -0.05); g.fillRect(x - w / 2, y - h, w, h);
    if (!flat) { g.fillStyle = C(wall, 0.06); g.fillRect(sunLeft ? x - w / 2 : x, y - h, w / 2, h); }
    g.fillStyle = C(roof); g.beginPath(); g.moveTo(x - w * 0.6, y - h); g.lineTo(x, y - h - s * 0.5); g.lineTo(x + w * 0.6, y - h); g.closePath(); g.fill();
    const win = sunHeight(desc.hour) < 0.08 ? css([255, 205, 120], 0.95) : C('#3a4a5a');
    g.fillStyle = win; g.fillRect(x - w * 0.32, y - h * 0.7, w * 0.18, h * 0.28); g.fillRect(x + w * 0.14, y - h * 0.7, w * 0.18, h * 0.28);
    if (sunHeight(desc.hour) < 0.08 && !flat) { const gr = g.createRadialGradient(x, y - h * 0.55, 0, x, y - h * 0.55, s * 1.4); gr.addColorStop(0, 'rgba(255,200,120,0.28)'); gr.addColorStop(1, 'rgba(255,200,120,0)'); g.fillStyle = gr; g.fillRect(x - s * 1.4, y - h - s * 1.4, s * 2.8, s * 2.8); }
  } else if (o.kind === 'windmill') {
    g.fillStyle = C('#e8e2d6', -0.04); g.beginPath(); g.moveTo(x - s * 0.08, y); g.lineTo(x - s * 0.045, y - s * 0.62); g.lineTo(x + s * 0.045, y - s * 0.62); g.lineTo(x + s * 0.08, y); g.closePath(); g.fill();
    const hx = x, hyb = y - s * 0.64, a0 = t * 0.9 + o.r * 6;
    g.fillStyle = C('#f4f1ea'); for (let i = 0; i < 4; i++) { const a = a0 + i * Math.PI / 2; g.save(); g.translate(hx, hyb); g.rotate(a); g.fillRect(-s * 0.02, 0, s * 0.04, s * 0.42); g.restore(); }
    g.fillStyle = C('#555'); g.beginPath(); g.arc(hx, hyb, s * 0.03, 0, 2 * Math.PI); g.fill();
  } else if (o.kind === 'lighthouse') {
    g.fillStyle = C('#3a3a40'); g.beginPath(); g.ellipse(x, y, s * 0.5, s * 0.12, 0, Math.PI, 2 * Math.PI); g.fill();
    const bw = s * 0.12, tw = s * 0.08, top = y - s;
    for (let i = 0; i < 5; i++) { const y0 = y - s * 0.02 - i * s * 0.17, y1 = y0 - s * 0.17, w0 = bw - (bw - tw) * (i / 5), w1 = bw - (bw - tw) * ((i + 1) / 5); g.fillStyle = C(i % 2 ? '#c0392b' : '#f2efe8'); g.beginPath(); g.moveTo(x - w0, y0); g.lineTo(x - w1, y1); g.lineTo(x + w1, y1); g.lineTo(x + w0, y0); g.closePath(); g.fill(); }
    g.fillStyle = sunHeight(desc.hour) < 0.1 ? '#fff3c4' : C('#ffe9a8'); g.fillRect(x - tw * 0.9, top - s * 0.08, tw * 1.8, s * 0.08);
    g.fillStyle = C('#2c2c2c'); g.beginPath(); g.moveTo(x - tw * 1.1, top - s * 0.08); g.lineTo(x, top - s * 0.16); g.lineTo(x + tw * 1.1, top - s * 0.08); g.closePath(); g.fill();
    if (sunHeight(desc.hour) < 0.1 && !flat) {
      const a = t * 0.8 + o.r * 6, dir = Math.cos(a), len = W * 0.6;
      g.save(); g.globalCompositeOperation = 'lighter'; const gr = g.createLinearGradient(x, 0, x + dir * len, 0); gr.addColorStop(0, 'rgba(255,240,190,0.5)'); gr.addColorStop(1, 'rgba(255,240,190,0)');
      g.fillStyle = gr; g.beginPath(); g.moveTo(x, top - s * 0.04); g.lineTo(x + dir * len, top - s * 0.04 - S * 0.06); g.lineTo(x + dir * len, top - s * 0.04 + S * 0.06); g.closePath(); g.fill(); g.restore();
    }
  } else if (o.kind === 'boat') {
    const bob = Math.sin(t * 1.6 + o.r * 9) * s * 0.03, yy = y + bob;
    g.fillStyle = C('#3b2b22'); g.beginPath(); g.moveTo(x - s * 0.5, yy - s * 0.08); g.lineTo(x + s * 0.5, yy - s * 0.08); g.lineTo(x + s * 0.35, yy); g.lineTo(x - s * 0.35, yy); g.closePath(); g.fill();
    g.fillStyle = C('#f3efe6', 0.02, 0.8); g.beginPath(); g.moveTo(x, yy - s * 0.1); g.lineTo(x, yy - s * 0.9); g.lineTo(x + s * 0.38, yy - s * 0.12); g.closePath(); g.fill();
    g.fillStyle = C('#e8e1d2', -0.05, 0.8); g.beginPath(); g.moveTo(x - s * 0.04, yy - s * 0.12); g.lineTo(x - s * 0.04, yy - s * 0.7); g.lineTo(x - s * 0.3, yy - s * 0.12); g.closePath(); g.fill();
  } else if (o.kind === 'person') {
    g.fillStyle = C('#2a2a30', 0, 0.6); g.beginPath(); g.arc(x, y - s * 0.86, s * 0.09, 0, 2 * Math.PI); g.fill();
    g.fillRect(x - s * 0.1, y - s * 0.76, s * 0.2, s * 0.42); g.fillRect(x - s * 0.08, y - s * 0.36, s * 0.06, s * 0.36); g.fillRect(x + s * 0.02, y - s * 0.36, s * 0.06, s * 0.36);
  }
}

// ------------------------------------------------------------------ the mood and the style
function finish(src, desc, { W, H, S, flat, L }) {
  const filters = [], over = [];
  for (const m of desc.moods) {
    if (m === 'warm') { filters.push('sepia(0.12) saturate(1.08)'); over.push(['soft-light', 'rgba(255,150,60,0.18)']); }
    if (m === 'cool') { filters.push('hue-rotate(-6deg)'); over.push(['soft-light', 'rgba(60,120,255,0.18)']); }
    if (m === 'vibrant' || m === 'neon') filters.push('saturate(1.35) contrast(1.06)');
    if (m === 'muted') filters.push('saturate(0.65) contrast(0.95)');
    if (m === 'pastel') { filters.push('saturate(0.62) brightness(1.08)'); over.push(['screen', 'rgba(255,240,245,0.16)']); }
    if (m === 'moody') filters.push('contrast(1.14) brightness(0.86) saturate(0.85)');
    if (m === 'mono') filters.push('grayscale(1) contrast(1.1)');
    if (m === 'sepia') filters.push('sepia(0.8) contrast(0.95)');
  }
  if (desc.style === 'watercolor') filters.push(`blur(${Math.max(0.6, S / 1400)}px) saturate(0.88)`);
  const out = canvas(W, H), g = out.getContext('2d');
  g.filter = filters.join(' ') || 'none'; g.drawImage(src, 0, 0); g.filter = 'none';
  for (const [op, c] of over) { g.save(); g.globalCompositeOperation = op; g.fillStyle = c; g.fillRect(0, 0, W, H); g.restore(); }
  if (desc.moods.includes('dreamy') || desc.moods.includes('neon')) { g.save(); g.globalCompositeOperation = 'screen'; g.globalAlpha = 0.32; g.filter = `blur(${Math.round(S / 70)}px)`; g.drawImage(out, 0, 0); g.restore(); }
  if (!flat) {
    if (desc.style === 'watercolor') { tiled(g, paperTile(desc.seed % 97), W, H, 'soft-light', 0.35); }
    else tiled(g, grainTile(desc.seed % 89), W, H, 'overlay', desc.style === 'painted' ? 0.09 : 0.06);
    const v = g.createRadialGradient(W / 2, H / 2, S * 0.35, W / 2, H / 2, Math.hypot(W, H) * 0.6);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, `rgba(0,0,0,${desc.moods.includes('moody') ? 0.5 : 0.22})`); g.fillStyle = v; g.fillRect(0, 0, W, H);
  }
  return out;
}

// what the picture holds, in words (for the answer)
export function sayScene(desc) {
  const hours = desc.hour; const tw = hours < 5.5 || hours >= 20.2 ? 'at night' : hours < 7.5 ? 'at sunrise' : hours < 11 ? 'in the morning' : hours < 15 ? 'by day' : hours < 17.8 ? 'in the afternoon' : hours < 19.5 ? 'at sunset' : 'at dusk';
  const parts = desc.land.filter(l => l !== 'field' || desc.land.length === 1).map(l => ({ sea: 'the sea', beach: 'a beach', lake: 'a lake', river: 'a river', mountains: 'mountains', hills: 'hills', desert: 'a desert', city: 'a city skyline', forest: 'a forest', field: 'fields', road: 'a road', snowfield: 'snow fields' })[l] || l);
  if (desc.trees && !desc.land.includes('forest')) parts.push(desc.trees === 'palm' ? 'palm trees' : desc.trees === 'pine' ? 'pine trees' : 'trees');
  for (const [k, v] of Object.entries({ house: 'houses', lighthouse: 'a lighthouse', windmill: 'a windmill', boats: 'boats', birds: 'birds', aurora: 'the northern lights', rainbow: 'a rainbow', balloons: 'hot-air balloons', people: 'people' })) if (desc.items[k]) parts.push(v);
  const w = desc.weather === 'clear' ? '' : { cloudy: ', with clouds', overcast: ', overcast', rain: ', in the rain', storm: ', in a storm', snow: ', in the snow', fog: ', in fog' }[desc.weather] || '';
  const list = parts.length > 1 ? parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1] : parts[0] || 'a landscape';
  return `${list} ${tw}${w}`;
}
