// Textures and patterns drawn from words: “a seamless red brick texture”, “white marble with grey veins”,
// “oak planks 2048”, “blue and white checker”, “cobblestones”, “brushed metal”, “camo in greens”.
// Each one is a colour picture, a height map, a normal map (OpenGL: green up) and a roughness map, so it can
// be saved as a material of the library and put on objects. Seamless (the default): it repeats without a
// visible join, because every noise and every grid in it repeats exactly at the picture's edges.
//
//   describeTexture(text) → {kind, label, colours, size, seamless, scale, seed}
//   makeTexture(spec)     → {color, normal, rough, height: canvases, kind, label}
import { hash, noise2, fbm2, cells2 } from './noise.js';
import { rgb, mix, shift, coloursIn } from './colour.js';

const lower = s => String(s || '').toLowerCase();
const frac = v => v - Math.floor(v);
const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const lat = (i, j, s) => { const h = Math.imul((i | 0) * 73856093 ^ (j | 0) * 19349663 ^ (s | 0) * 83492791, 2654435761) >>> 0; return h / 4294967296; };

// kind: words, default colours, roughness, how strong its relief is
export const KINDS = {
  marble:  { rx: /\bmarble\b/, cols: ['#ece9e3', '#9a9690', '#c9c4bb'], rough: 0.18, bump: 0.6, label: 'Marble' },
  wood:    { rx: /\b(wood(en)?|timber|oak|walnut|pine|teak|mahogany|maple|cherry|ash|birch|wood grain)\b/, cols: ['#b8874f', '#7a5230', '#9b6b3e'], rough: 0.55, bump: 1.2, label: 'Wood' },
  planks:  { rx: /\b(planks?|floorboards?|parquet|wood(en)? floor|decking|boards)\b/, cols: ['#b8874f', '#7a5230', '#9b6b3e'], rough: 0.5, bump: 2, label: 'Wooden planks' },
  brick:   { rx: /\bbricks?\b|\bbrick ?work\b/, cols: ['#9c4a32', '#d8d0c2', '#7a3424'], rough: 0.85, bump: 3, label: 'Brick' },
  tiles:   { rx: /\b(tiles?|tiled|ceramic|mosaic)\b/, cols: ['#e8e4dc', '#b5aea2', '#d6d0c6'], rough: 0.3, bump: 2.5, label: 'Tiles' },
  cobble:  { rx: /\b(cobble ?stones?|cobbles?|pavers?|paving( stones?)?|flagstones?|stone (wall|path|floor)|stones?|rocks?|pebbles?)\b/, cols: ['#8d8a84', '#4c4a47', '#a49f96'], rough: 0.8, bump: 3.5, label: 'Cobblestones' },
  terrazzo:{ rx: /\bterrazzo\b/, cols: ['#e9e4da', '#c0492f', '#2f4f6a', '#d7a13a'], rough: 0.35, bump: 0.4, label: 'Terrazzo' },
  asphalt: { rx: /\b(asphalt|tarmac|bitumen|road surface)\b/, cols: ['#3a3b3e', '#5a5b5e', '#2a2b2d'], rough: 0.9, bump: 1, label: 'Asphalt' },
  concrete:{ rx: /\b(concrete|cement|plaster|stucco|render)\b/, cols: ['#a3a29d', '#8a8984', '#b9b8b2'], rough: 0.9, bump: 0.8, label: 'Concrete' },
  fabric:  { rx: /\b(fabric|cloth|linen|cotton|weave|woven|canvas|denim|tweed|textile|carpet|rug)\b/, cols: ['#6f7f99', '#56647c', '#8899b3'], rough: 0.95, bump: 1.2, label: 'Fabric' },
  leather: { rx: /\bleather\b/, cols: ['#6b3e26', '#3e2316', '#8a5236'], rough: 0.6, bump: 1.4, label: 'Leather' },
  grass:   { rx: /\b(grass|lawn|turf|moss)\b/, cols: ['#5d8a3c', '#3e6a28', '#86b04f'], rough: 0.95, bump: 1.4, label: 'Grass' },
  sand:    { rx: /\b(sand|beach sand|dunes?)\b/, cols: ['#e0c490', '#c8a46a', '#efdcae'], rough: 0.95, bump: 1, label: 'Sand' },
  rust:    { rx: /\b(rust(y|ed)?|corroded|corten|weathered (steel|metal))\b/, cols: ['#8e4a26', '#5a2e18', '#9aa0a6'], rough: 0.8, bump: 1, label: 'Rusty metal' },
  metal:   { rx: /\b(brushed (metal|steel|aluminium|aluminum)|metal|steel|aluminium|aluminum|chrome|iron)\b/, cols: ['#a9adb2', '#82868b', '#c4c8cc'], rough: 0.32, bump: 0.3, label: 'Brushed metal', metal: 1 },
  camo:    { rx: /\b(camo(uflage)?)\b/, cols: ['#4b5320', '#78866b', '#2f3a1f', '#a39b6b'], rough: 0.8, bump: 0.3, label: 'Camouflage' },
  water:   { rx: /\b(water|caustics?|pool|ripples?)\b/, cols: ['#1f6f8b', '#3fb0cf', '#bdf0ff'], rough: 0.05, bump: 0.5, label: 'Water' },
  checker: { rx: /\b(checker(ed|board)?|chequer(ed)?|chess ?board|checks?)\b/, cols: ['#f2f2f2', '#222222'], rough: 0.4, bump: 0.1, label: 'Checker' },
  stripes: { rx: /\b(stripes?|striped|pinstripes?|lines pattern)\b/, cols: ['#f2f2f2', '#2b4c7e'], rough: 0.5, bump: 0.1, label: 'Stripes' },
  dots:    { rx: /\b(dots?|dotted|polka|spots?|spotty)\b/, cols: ['#f6efe3', '#d0473b'], rough: 0.5, bump: 0.3, label: 'Dots' },
  gradient:{ rx: /\b(gradients?|fade|ombre)\b/, cols: ['#ff7e5f', '#2b5876'], rough: 0.5, bump: 0, label: 'Gradient' },
  clouds:  { rx: /\b(clouds?|smoke|fog)\b/, cols: ['#ffffff', '#6f8fbf'], rough: 0.5, bump: 0.2, label: 'Clouds' },
  noise:   { rx: /\b(noise|perlin|grunge|dirt|dirty|speckled|random)\b/, cols: ['#2a2a2a', '#d8d8d8'], rough: 0.7, bump: 0.8, label: 'Noise' },
};
const ORDER = ['planks', 'terrazzo', 'cobble', 'brick', 'tiles', 'marble', 'rust', 'metal', 'asphalt', 'concrete', 'leather', 'fabric', 'camo', 'checker', 'stripes', 'dots', 'gradient', 'wood', 'grass', 'sand', 'water', 'clouds', 'noise'];
export const TEXTURE_WORDS = /\b(textures?|patterns?|seamless|tileable|tiling|tiled pattern|repeating|swatch|material maps?|pbr|surface)\b/;

export function kindIn(text) {
  const t = lower(text);
  return ORDER.find(k => KINDS[k].rx.test(t)) || null;
}
export function describeTexture(text, { seed } = {}) {
  const t = lower(text), kind = kindIn(t) || 'noise', K = KINDS[kind];
  const named = coloursIn(t.replace(KINDS[kind].rx, ' '));
  // a colour that is also the material's name (“marble”, “brick”, “oak”) does not count as a colour asked for
  const cols = K.cols.map(rgb);
  if (named.length) {
    if (['checker', 'stripes', 'dots', 'gradient', 'camo', 'terrazzo'].includes(kind)) named.forEach((c, i) => { if (i < cols.length) cols[i] = c; });
    else {
      // a natural material keeps some of its own colour: “red brick” is a brick red, not a paint red
      const base = shift(mix(named[0], cols[0], 0.3), 0, -0.18);
      cols[0] = base; cols[2] = named[2] || shift(base, 0.07);
      if (kind !== 'brick') cols[1] = named[1] || shift(base, -0.18);   // (a brick's second colour is the mortar)
    }
  }
  const m = /\b(\d{3,4})\s*(px|pixels)?\b/.exec(t), size = /\b4k\b/.test(t) ? 2048 : /\b2k\b/.test(t) ? 2048 : m ? +m[1] : 1024;
  const scale = /\b(small|fine|tiny|dense)\b/.test(t) ? 1.6 : /\b(large|big|huge|wide|coarse)\b/.test(t) ? 0.6 : 1;
  return { kind, label: K.label, colours: cols, size: Math.max(128, Math.min(2048, Math.round(size / 64) * 64 || 1024)), seamless: !/\bnot? seamless|non[- ]seamless\b/.test(t), scale, seed: seed ?? hash(t), diagonal: /\bdiagonal\b/.test(t) };
}

// one point of the texture (u, v in 0 … 1): {h: height 0 … 1, c: colour, r: roughness 0 … 1}
function sampler(spec) {
  const [c0, c1, c2 = c1, c3 = c0] = spec.colours, K = KINDS[spec.kind], sd = spec.seed, sc = spec.scale;
  const P = n => spec.seamless ? Math.max(1, Math.round(n * sc)) : n * sc;           // a whole number of repeats
  const f = (u, v, n, o = {}) => fbm2(u * P(n), v * P(n), { seed: sd + (o.s || 0), octaves: o.oct || 5, period: spec.seamless ? P(n) : 0, gain: o.gain || 0.5 });
  switch (spec.kind) {
    case 'marble': return (u, v) => {
      const n = f(u, v, 2, { oct: 7, gain: 0.58 }), vein = Math.pow(1 - Math.abs(Math.sin((u * P(2) + v * P(1) + n * 4.5) * Math.PI)), 7);
      const fine = Math.pow(1 - Math.abs(Math.sin((u * P(5) - v * P(3) + f(u, v, 6, { s: 9 }) * 4) * Math.PI)), 26) * 0.5;
      const c = mix(mix(c0, c2, f(u, v, 2, { s: 3 }) * 0.6), c1, Math.min(1, vein + fine));
      return { h: 0.5 - vein * 0.1, c, r: K.rough + vein * 0.1 };
    };
    case 'wood': return (u, v) => {
      const n = fbm2(u * P(4), v * P(1), { seed: sd, octaves: 4, period: spec.seamless ? [P(4), P(1)] : 0 }), ring = frac(v * P(6) + n * 2.2 + Math.sin(u * Math.PI * 2 * P(1)) * 0.15);
      const grain = noise2(u * P(64), v * P(4), sd + 5, spec.seamless ? [P(64), P(4)] : 0) * 0.25;
      const k = smooth(0.15, 0.6, ring) * 0.75 + grain;
      return { h: 0.5 - k * 0.3, c: mix(c0, c1, Math.min(1, k)), r: K.rough + k * 0.15 };
    };
    case 'planks': { const rows = P(6), cols = 2; return (u, v) => {
      const row = Math.floor(v * rows), off = lat(row, 0, sd), uu = frac(u * cols + off), col = Math.floor(u * cols + off) % cols, id = lat(col, row, sd + 1);
      const ring = frac((v * rows - row) * 3 + noise2(uu * 3, (v * rows - row) * 2, sd + row * 7 + col, 0) * 2 + id * 5), grain = noise2(uu * 80, v * rows * 3, sd + row, 0) * 0.3;
      const k = smooth(0.2, 0.7, ring) * 0.6 + grain, gap = Math.min(frac(v * rows), 1 - frac(v * rows)) < 0.03 || Math.min(uu, 1 - uu) < 0.006;
      const base = mix(c0, c2, id * 0.7);
      return gap ? { h: 0, c: mix(c1, [20, 14, 10], 0.6), r: 0.9 } : { h: 0.7 - k * 0.15, c: mix(base, c1, Math.min(1, k)), r: K.rough + k * 0.1 };
    }; }
    case 'brick': { const rows = P(8), per = P(4), mortar = 0.07; return (u, v) => {
      const row = Math.floor(v * rows), x = u * per + (row % 2) * 0.5, col = Math.floor(x), bu = frac(x), bv = frac(v * rows);
      const edge = Math.min(bu * 2.2, (1 - bu) * 2.2, bv, 1 - bv), id = lat(((col % per) + per) % per, row, sd);
      const n = f(u, v, 12, { oct: 4, s: 2 }), m = smooth(mortar * 0.6, mortar, edge);
      const brick = shift(mix(c0, c2, id * 0.8), (n - 0.5) * 0.12 + (id - 0.5) * 0.08);
      return { h: m * (0.75 + n * 0.15), c: mix(mix(c1, [90, 88, 84], n * 0.3), brick, m), r: m ? K.rough : 0.95 };
    }; }
    case 'tiles': { const n0 = P(6), grout = 0.035; return (u, v) => {
      const x = u * n0, y = v * n0, ix = Math.floor(x), iy = Math.floor(y), e = Math.min(frac(x), 1 - frac(x), frac(y), 1 - frac(y));
      const id = lat(((ix % n0) + n0) % n0, ((iy % n0) + n0) % n0, sd), m = smooth(grout * 0.5, grout, e);
      const n = f(u, v, 16, { oct: 3, s: 4 });
      return { h: m * (0.8 + n * 0.05), c: mix(c1, shift(mix(c0, c2, id), (n - 0.5) * 0.05), m), r: m ? K.rough : 0.85 };
    }; }
    case 'cobble': { const n0 = P(7); return (u, v) => {
      const w = cells2(u * n0, v * n0, sd, spec.seamless ? n0 : 0), edge = w.f2 - w.f1, m = smooth(0.04, 0.16, edge);
      const n = f(u, v, 14, { oct: 4, s: 6 }), dome = Math.min(1, edge * 2.2);
      return { h: m * (0.4 + dome * 0.5 + n * 0.1), c: mix(mix(c1, [60, 55, 48], 0.3), shift(mix(c0, c2, w.id), (n - 0.5) * 0.16 + (w.id - 0.5) * 0.12), m), r: m ? K.rough : 1 };
    }; }
    case 'terrazzo': { const n0 = P(14); return (u, v) => {
      const w = cells2(u * n0, v * n0, sd, spec.seamless ? n0 : 0), chip = w.f1 < 0.18 + 0.12 * lat(Math.floor(w.id * 1e6), 0, sd);
      const palette = [c1, c2, c3, [230, 230, 225]], col = palette[Math.floor(w.id * 4) % 4], n = f(u, v, 20, { oct: 3 });
      return { h: 0.5, c: chip ? shift(col, (n - 0.5) * 0.1) : shift(c0, (n - 0.5) * 0.05), r: K.rough };
    }; }
    case 'asphalt': return (u, v) => {
      const n = f(u, v, 24, { oct: 3 }), sp = noise2(u * P(400), v * P(400), sd + 2, spec.seamless ? P(400) : 0);
      const c = sp > 0.82 ? c1 : sp < 0.12 ? c2 : mix(c0, c1, n * 0.3);
      return { h: 0.45 + (sp - 0.5) * 0.3, c, r: K.rough };
    };
    case 'concrete': return (u, v) => {
      const n = f(u, v, 4, { oct: 6 }), pore = noise2(u * P(220), v * P(220), sd + 3, spec.seamless ? P(220) : 0) < 0.07;
      return { h: pore ? 0.2 : 0.5 + (n - 0.5) * 0.2, c: pore ? shift(c1, -0.15) : mix(c1, c2, n), r: K.rough };
    };
    case 'fabric': { const n0 = P(40); return (u, v) => {
      const x = u * n0, y = v * n0, over = (Math.floor(x) + Math.floor(y)) % 2 === 0;
      const tx = Math.sin(frac(x) * Math.PI), ty = Math.sin(frac(y) * Math.PI), h = over ? tx * 0.6 + 0.3 : ty * 0.6 + 0.3;
      const n = f(u, v, 6, { oct: 3, s: 5 });
      return { h, c: shift(mix(over ? c0 : c2, c1, 1 - h), (n - 0.5) * 0.06), r: K.rough };
    }; }
    case 'leather': { const n0 = P(26); return (u, v) => {
      const w = cells2(u * n0, v * n0, sd, spec.seamless ? n0 : 0), crease = smooth(0.0, 0.12, w.f2 - w.f1), n = f(u, v, 5, { oct: 5 });
      return { h: crease * 0.6 + n * 0.3, c: mix(c1, mix(c0, c2, n), crease * 0.8 + 0.2), r: K.rough - crease * 0.1 };
    }; }
    case 'grass': return (u, v) => {
      const b = fbm2(u * P(90), v * P(18), { seed: sd, octaves: 3, period: spec.seamless ? [P(90), P(18)] : 0 }), n = f(u, v, 5, { oct: 4, s: 3 });
      return { h: b, c: mix(mix(c1, c0, b), c2, Math.max(0, n - 0.6) * 0.8), r: K.rough };
    };
    case 'sand': return (u, v) => {
      const rip = Math.sin((v * P(18) + f(u, v, 3, { oct: 3 }) * 2.5) * Math.PI * 2) * 0.5 + 0.5, grain = noise2(u * P(300), v * P(300), sd + 1, spec.seamless ? P(300) : 0);
      return { h: rip * 0.6 + grain * 0.2, c: mix(mix(c1, c0, rip * 0.7 + 0.2), c2, Math.max(0, grain - 0.7) * 2), r: K.rough };
    };
    case 'rust': return (u, v) => {
      const n = f(u, v, 4, { oct: 6 }), spot = smooth(0.42, 0.58, n + (f(u, v, 16, { oct: 3, s: 7 }) - 0.5) * 0.3);
      return { h: 0.5 + spot * 0.2, c: mix(shift(c2, (n - 0.5) * 0.1), mix(c0, c1, f(u, v, 10, { s: 2 })), spot), r: 0.4 + spot * 0.5 };
    };
    case 'metal': return (u, v) => {
      const s = noise2(u * P(600), v * P(3), sd, spec.seamless ? [P(600), P(3)] : 0) * 0.6 + noise2(u * P(150), v * P(2), sd + 1, spec.seamless ? [P(150), P(2)] : 0) * 0.4;
      return { h: 0.5 + (s - 0.5) * 0.1, c: mix(c1, c2, s), r: K.rough + (s - 0.5) * 0.1 };
    };
    case 'camo': return (u, v) => {
      const n = f(u, v, 3, { oct: 4 }), m = f(u, v, 5, { oct: 3, s: 11 });
      const c = n < 0.42 ? c0 : n < 0.52 ? c1 : m < 0.5 ? c2 : c3;
      return { h: 0.5, c, r: K.rough };
    };
    case 'water': { const n0 = P(6); return (u, v) => {
      const w = cells2(u * n0 + f(u, v, 3) * 0.6, v * n0 + f(u, v, 3, { s: 2 }) * 0.6, sd, spec.seamless ? n0 : 0), l = Math.pow(1 - Math.min(1, (w.f2 - w.f1) * 6), 3);
      return { h: 0.5 + l * 0.2, c: mix(mix(c0, c1, f(u, v, 2)), c2, l), r: K.rough };
    }; }
    case 'checker': { const n0 = P(8); return (u, v) => { const on = (Math.floor(u * n0) + Math.floor(v * n0)) % 2 === 0; return { h: 0.5, c: on ? c0 : c1, r: K.rough }; }; }
    case 'stripes': { const n0 = P(10); return (u, v) => { const x = spec.diagonal ? u + v : u, on = frac(x * n0) < 0.5; return { h: 0.5, c: on ? c0 : c1, r: K.rough }; }; }
    case 'dots': { const n0 = P(10); return (u, v) => { const x = frac(u * n0) - 0.5, y = frac(v * n0) - 0.5, d = Math.hypot(x, y), m = 1 - smooth(0.26, 0.3, d); return { h: 0.5 + m * 0.1, c: mix(c0, c1, m), r: K.rough }; }; }
    case 'gradient': return (u, v) => ({ h: 0.5, c: mix(c0, c1, spec.diagonal ? (u + v) / 2 : v), r: K.rough });
    case 'clouds': return (u, v) => { const n = f(u, v, 3, { oct: 7, gain: 0.55 }); return { h: n, c: mix(c1, c0, smooth(0.35, 0.75, n)), r: K.rough }; };
    default: return (u, v) => { const n = f(u, v, 6, { oct: 6 }); return { h: n, c: mix(c0, c1, n), r: K.rough + (n - 0.5) * 0.3 }; };
  }
}

export function makeTexture(spec, { progress } = {}) {
  const N = spec.size, sample = sampler(spec), K = KINDS[spec.kind] || KINDS.noise;
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = N; return c; };
  const color = mk(), rough = mk(), normal = mk(), height = mk();
  const cd = new ImageData(N, N), rd = new ImageData(N, N), nd = new ImageData(N, N), hd = new ImageData(N, N), H = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    const v = (y + 0.5) / N;
    for (let x = 0; x < N; x++) {
      const s = sample((x + 0.5) / N, v), i = y * N + x, o = i * 4;
      H[i] = s.h; cd.data[o] = s.c[0]; cd.data[o + 1] = s.c[1]; cd.data[o + 2] = s.c[2]; cd.data[o + 3] = 255;
      const r = Math.max(0, Math.min(1, s.r)) * 255; rd.data[o] = rd.data[o + 1] = rd.data[o + 2] = r; rd.data[o + 3] = 255;
      const hv = Math.max(0, Math.min(1, s.h)) * 255; hd.data[o] = hd.data[o + 1] = hd.data[o + 2] = hv; hd.data[o + 3] = 255;
    }
    if (progress && y % 64 === 0) progress(y / N);
  }
  // normals from the height (it wraps round the edges, so a seamless texture has seamless normals)
  const k = (K.bump || 1) * N / 256;
  const at = (x, y) => H[((y + N) % N) * N + ((x + N) % N)];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * k, dy = (at(x, y + 1) - at(x, y - 1)) * k;
    let nx = -dx, ny = dy, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const o = (y * N + x) * 4; nd.data[o] = (nx * 0.5 + 0.5) * 255; nd.data[o + 1] = (ny * 0.5 + 0.5) * 255; nd.data[o + 2] = (nz * 0.5 + 0.5) * 255; nd.data[o + 3] = 255;
  }
  color.getContext('2d').putImageData(cd, 0, 0); rough.getContext('2d').putImageData(rd, 0, 0);
  normal.getContext('2d').putImageData(nd, 0, 0); height.getContext('2d').putImageData(hd, 0, 0);
  return { color, normal, rough, height, kind: spec.kind, label: spec.label, metal: K.metal || 0 };
}

// a picture of the texture repeated 2 × 2 (to see that it has no seam)
export function tiledPreview(tex, reps = 2) {
  const N = tex.color.width, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), s = N / reps;
  for (let y = 0; y < reps; y++) for (let x = 0; x < reps; x++) g.drawImage(tex.color, x * s, y * s, s, s);
  return c;
}
