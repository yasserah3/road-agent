// Parallax maps: rooms behind the glass, surface by surface (3D tab).
// "Parallax maps…" under Scene layers opens a floating window. The camera flies to the hero view,
// and every glass surface glows light blue. Click one in the view to pick it, pick a map in the
// window, and Assign. Day and night images of a map are one package (…_day / …_night), shown
// as one card; a switch on its picture shows the night version.
// A surface shows only the maps assigned to it (each room takes one of them); glass with no map
// shows no room. Maps are kept in this browser (IndexedDB) and go into the HTML export with the
// surfaces that use them (userData.rta_rooms on each glass mesh).
import {glassSurfaces, setRoomLibrary, setRoomLayers, isGlass, ROOM_MAPS_MAX} from './web-lighting.js';

const DEPTHS = {S: 1, M: 1.75, L: 3.25};
const MAX = 2048;
// wP_Rooms_v1_R00_S_night_3k → {id: wp_rooms_v1_r00_s_3k, time: night, size: S, res: 3k, title: Rooms, room: R00}
export function parsePackageName(fileName) {
  const base = String(fileName).replace(/\.[a-z0-9]+$/i, '');
  const parts = base.split(/[_\-. ]+/).filter(Boolean);
  const time = parts.some(p => /^(night|nacht|noche|nuit)$/i.test(p)) ? 'night' : 'day';
  const rest = parts.filter(p => !/^(day|night|nacht|noche|nuit)$/i.test(p));
  const size = (rest.find(p => /^[SML]$/.test(p)) || '').toUpperCase() || null;
  const res = (rest.find(p => /^\d+k$/i.test(p)) || '').toLowerCase() || null;
  const room = rest.find(p => /^R\d+$/i.test(p)) || null;
  const words = rest.filter(p => !/^(wp|v\d+|[SML]|\d+k|R\d+)$/i.test(p));
  return {id: rest.join('_').toLowerCase().replace(/[^\w.-]/g, '') || 'map', time, size, res, room: room && room.toUpperCase(),
    title: words.length ? words.map(w => w[0].toUpperCase() + w.slice(1)).join(' ') : base};
}
export const depthOfSize = size => DEPTHS[size] || 1;

// ---------------------------------------------------------------- reading maps
// an image file or an EXR as a canvas (sRGB, at most 2048 px wide, alpha kept)
async function toCanvas(THREE, file) {
  if (!/\.exr$/i.test(file.name)) {
    const bitmap = await createImageBitmap(file), scale = Math.min(1, MAX / bitmap.width);
    const canvas = document.createElement('canvas'); canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height); bitmap.close?.();
    return canvas;
  }
  const {EXRLoader} = await import('three/addons/loaders/EXRLoader.js');
  const url = URL.createObjectURL(file);
  try {
    const tex = await new EXRLoader().setDataType(THREE.FloatType).loadAsync(url);
    const {width, height, data} = tex.image, channels = data.length / (width * height);
    // averaged straight into the smaller size (a 3k or 4k map is never held twice at full size)
    const step = Math.max(1, Math.ceil(width / MAX)), w = Math.floor(width / step), h = Math.floor(height / step), n = step * step;
    const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d'), img = ctx.createImageData(w, h), px = img.data;
    const srgb = v => { v = Math.min(1, Math.max(0, v)); return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055; };
    const sum = new Float32Array(4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      sum.fill(0);
      for (let j = 0; j < step; j++) for (let i = 0; i < step; i++) {
        const sy = height - 1 - (y * step + j), k = (sy * width + x * step + i) * channels;   // EXR rows come bottom to top
        const a = channels === 4 ? data[k + 3] : 1;
        sum[0] += data[k] * a; sum[1] += data[k + Math.min(1, channels - 1)] * a; sum[2] += data[k + Math.min(2, channels - 1)] * a; sum[3] += a;
      }
      const o = (y * w + x) * 4, a = sum[3] / n, inv = sum[3] > 1e-6 ? 1 / sum[3] : 0;
      px[o] = Math.round(255 * srgb(sum[0] * inv)); px[o + 1] = Math.round(255 * srgb(sum[1] * inv)); px[o + 2] = Math.round(255 * srgb(sum[2] * inv));
      px[o + 3] = Math.round(255 * Math.min(1, Math.max(0, a)));
    }
    ctx.putImageData(img, 0, 0); tex.dispose();
    return canvas;
  } finally { URL.revokeObjectURL(url); }
}
function mapTexture(THREE, image) {
  const t = new THREE.Texture(image);
  t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
const encode = canvas => canvas.toDataURL('image/webp', 0.92);
const decode = url => new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = () => reject(new Error('This room map could not be read.')); i.src = url; });

// The room in perspective, for a card: the map's walls, floor and ceiling drawn in strips around
// its back wall, then the furniture cut-outs at their depths and the curtain on the glass.
export function drawRoom(canvas, img, depthMult = 1, layers = {furniture1: true, curtains: true}) {
  const ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height, tw = img.width / 3, th = img.height / 3;
  const cam = 0.95, D = depthMult, rh = 0.75;
  const P = (x, y, z) => { const s = cam / (cam + z * D); return [W / 2 + (x - 0.5) * W * s, H / 2 - (y - rh / 2) / rh * H * s]; };
  ctx.clearRect(0, 0, W, H); ctx.imageSmoothingQuality = 'high';
  const N = 36;
  for (let i = 0; i < N; i++) {
    const z0 = i / N, z1 = (i + 1) / N;
    // floor (bottom middle tile: near at its bottom) and ceiling (top middle: near at its top)
    let [l0, b0] = P(0, 0, z0), [r0] = P(1, 0, z0), [, b1] = P(0, 0, z1), [l1] = P(0, 0, z1), [r1] = P(1, 0, z1);
    ctx.drawImage(img, tw, 3 * th - z1 * th, tw, (z1 - z0) * th, Math.min(l0, l1), b1, Math.max(r0, r1) - Math.min(l0, l1), b0 - b1 + 0.6);
    let [, t0] = P(0, rh, z0), [, t1] = P(0, rh, z1);
    ctx.drawImage(img, tw, z0 * th, tw, (z1 - z0) * th, Math.min(l0, l1), t0, Math.max(r0, r1) - Math.min(l0, l1), t1 - t0 + 0.6);
    // left wall (middle left tile: near at its left) and right wall (middle right: near at its right)
    const [lx0, ly0] = P(0, rh, z0), [lx1, ly1] = P(0, rh, z1), [, lb0] = P(0, 0, z0);
    ctx.drawImage(img, z0 * tw, th, (z1 - z0) * tw, th, lx0, Math.min(ly0, ly1), lx1 - lx0 + 0.6, lb0 - Math.min(ly0, ly1));
    const [rx0] = P(1, rh, z0), [rx1] = P(1, rh, z1);
    ctx.drawImage(img, 3 * tw - z1 * tw, th, (z1 - z0) * tw, th, rx1, Math.min(ly0, ly1), rx0 - rx1 + 0.6, lb0 - Math.min(ly0, ly1));
  }
  const rect = z => { const [x0, y0] = P(0, rh, z), [x1, y1] = P(1, 0, z); return [x0, y0, x1 - x0, y1 - y0]; };
  ctx.drawImage(img, tw, th, tw, th, ...rect(1));
  const cuts = [[layers.furniture1, 0.25, 0, 0], [layers.furniture2, 0.5, 2, 0], [layers.people, 0.75, 2, 2]];
  for (const [on, dep, cx, cy] of [...cuts].reverse()) if (on && dep / D < 1) ctx.drawImage(img, cx * tw, cy * th, tw, th, ...rect(dep / D));
  if (layers.curtains) ctx.drawImage(img, 0, 2 * th, tw, th, ...rect(0));
}

// ---------------------------------------------------------------- the browser's store
const DB = 'rta-interiors', STORE = 'maps';
function db() { return new Promise((resolve, reject) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE, {keyPath: 'key'}); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); }); }
async function all() { try { const d = await db(); return await new Promise(res => { const q = d.transaction(STORE).objectStore(STORE).getAll(); q.onsuccess = () => res(q.result || []); q.onerror = () => res([]); }); } catch { return []; } }
async function put(record) { try { const d = await db(); await new Promise(res => { const t = d.transaction(STORE, 'readwrite'); t.objectStore(STORE).put(record); t.oncomplete = res; t.onerror = res; }); } catch {} }
async function remove(key) { try { const d = await db(); await new Promise(res => { const t = d.transaction(STORE, 'readwrite'); t.objectStore(STORE).delete(key); t.oncomplete = res; t.onerror = res; }); } catch {} }
const load = key => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } };
const store = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} };

// ---------------------------------------------------------------- icons (one stroke, 1.6)
const svg = (d, size = 16) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  close: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  hero: svg('<path d="M3 8.5A2.5 2.5 0 0 1 5.5 6h1.6l1.4-2h7l1.4 2h1.6A2.5 2.5 0 0 1 21 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/><circle cx="12" cy="13" r="3.6"/>'),
  pin: svg('<path d="M12 21s-6.5-5.6-6.5-11A6.5 6.5 0 0 1 18.5 10c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>'),
  import: svg('<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19h14"/>'),
  check: svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>', 14),
  trash: svg('<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>', 14),
  sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>', 12),
  moon: svg('<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>', 12),
  glass: svg('<rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="M12 3v18M4 12h16"/>', 14),
};
const LAYERS = [['curtains', 'Curtains'], ['furniture1', 'Furniture 1'], ['furniture2', 'Furniture 2'], ['people', 'People']];

const STYLE = `
#parallaxWindow{position:fixed;z-index:150;top:96px;left:316px;width:392px;max-width:calc(100vw - 24px);max-height:calc(100vh - 120px);display:flex;flex-direction:column;
  background:linear-gradient(180deg,var(--panel-2),var(--panel));color:var(--ink);border:1px solid var(--line);border-radius:var(--r-lg);
  box-shadow:0 30px 80px -24px rgba(2,6,23,1),var(--glow);font:13.5px/1.45 "IBM Plex Sans",Inter,system-ui,sans-serif;overflow:hidden;
  transform-origin:24px 0;animation:pxIn var(--t-slow) var(--ease)}
#parallaxWindow[hidden]{display:none}
@keyframes pxIn{from{opacity:0;transform:translateY(6px) scale(.98);filter:blur(4px)}}
#parallaxWindow .px-head{display:flex;align-items:center;gap:8px;padding:12px 12px 10px 14px;cursor:move;touch-action:none;user-select:none;border-bottom:1px solid var(--line)}
#parallaxWindow .px-head h2{margin:0;font-size:14px;font-weight:600;letter-spacing:0;flex:1;display:flex;align-items:baseline;gap:8px;min-width:0}
#parallaxWindow .px-head h2 small{font:400 12px "IBM Plex Mono",monospace;color:var(--faint);white-space:nowrap}
#parallaxWindow .px-icon{width:30px;height:30px;display:grid;place-items:center;border-radius:var(--r-sm);border:1px solid var(--line);background:var(--panel-2);color:var(--ink);cursor:pointer;
  transition:border-color var(--t-fast) var(--ease),background var(--t-fast) var(--ease),transform var(--t-fast) var(--ease)}
#parallaxWindow .px-icon:hover{border-color:var(--blue);background:var(--sel-bg);transform:translateY(-1px)}
#parallaxWindow .px-icon:active{transform:scale(.96)}
#parallaxWindow .px-icon[data-close]:hover svg{transform:rotate(90deg)}
#parallaxWindow .px-icon svg{transition:transform var(--t) var(--ease)}
#parallaxWindow :focus-visible{outline:2px solid #818cf8;outline-offset:2px}
#parallaxWindow .px-surface{display:flex;align-items:center;gap:10px;margin:12px 12px 0;padding:9px 10px;border-radius:var(--r-md);border:1px solid var(--line);background:var(--field);min-height:44px}
#parallaxWindow .px-surface.on{border-color:var(--sel-line);background:var(--sel-bg)}
#parallaxWindow .px-surface .px-dot{width:26px;height:26px;border-radius:7px;display:grid;place-items:center;color:#7dd3fc;background:rgba(56,189,248,.14);border:1px solid rgba(125,211,252,.45);flex:none}
#parallaxWindow .px-surface .px-what{flex:1;min-width:0;display:flex;flex-direction:column}
#parallaxWindow .px-surface b{font-weight:600;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#parallaxWindow .px-surface span{font-size:12px;color:var(--muted)}
#parallaxWindow .px-chips{display:flex;gap:4px}
#parallaxWindow .px-chip{width:30px;height:24px;border-radius:6px;border:1px solid var(--sel-line);overflow:hidden;padding:0;background:#000;cursor:pointer;position:relative}
#parallaxWindow .px-chip canvas{width:100%;height:100%;display:block}
#parallaxWindow .px-chip::after{content:"";position:absolute;inset:0;background:rgba(2,6,23,.6) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23f87171' stroke-width='2.4' stroke-linecap='round'%3E%3Cpath d='M7 7l10 10M17 7 7 17'/%3E%3C/svg%3E") center/14px no-repeat;opacity:0;transition:opacity var(--t-fast) var(--ease)}
#parallaxWindow .px-chip:hover::after,#parallaxWindow .px-chip:focus-visible::after{opacity:1}
#parallaxWindow .px-tools{display:flex;align-items:center;gap:8px;padding:10px 12px 0}
#parallaxWindow .px-import{display:inline-flex;align-items:center;gap:7px;height:32px;padding:0 12px;border-radius:var(--r-sm);border:1px solid rgba(99,102,241,.5);background:rgba(99,102,241,.16);color:var(--blue-ink);font:550 13px inherit;font-family:inherit;cursor:pointer;
  transition:background var(--t-fast) var(--ease),transform var(--t-fast) var(--ease)}
#parallaxWindow .px-import:hover{background:rgba(99,102,241,.28);transform:translateY(-1px)}
#parallaxWindow .px-import:active{transform:scale(.98)}
#parallaxWindow .px-layers{display:flex;gap:2px;margin-left:auto;padding:2px;border-radius:10px;background:var(--field);border:1px solid var(--line)}
#parallaxWindow .px-layers button{height:26px;padding:0 7px;border:1px solid transparent;border-radius:8px;background:none;color:var(--faint);font:500 11px inherit;font-family:inherit;cursor:pointer;transition:color var(--t-fast) var(--ease),background var(--t-fast) var(--ease)}
#parallaxWindow .px-layers button:hover{color:var(--ink)}
#parallaxWindow .px-layers button[aria-pressed=true]{background:var(--sel-bg);border-color:var(--sel-line);color:var(--ink)}
#parallaxWindow .px-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;padding:12px;overflow:auto;min-height:0;flex:1;scrollbar-width:thin;scrollbar-color:var(--line) transparent}
#parallaxWindow .px-card{position:relative;display:flex;flex-direction:column;border-radius:var(--r-md);border:1px solid var(--line);background:var(--field);cursor:pointer;outline:none;
  transition:border-color var(--t-fast) var(--ease),transform var(--t-fast) var(--ease),background var(--t-fast) var(--ease)}
#parallaxWindow .px-card:hover{transform:translateY(-1px);border-color:#3b4a6b}
#parallaxWindow .px-card[aria-pressed=true]{border-color:var(--sel-line);background:var(--sel-bg);box-shadow:0 0 0 1px var(--sel-line)}
#parallaxWindow .px-card:focus-visible{outline:2px solid #818cf8;outline-offset:2px}
#parallaxWindow .px-pic{position:relative;aspect-ratio:4/3;border-radius:11px 11px 0 0;overflow:hidden;background:#05080f}
#parallaxWindow .px-pic canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
#parallaxWindow .px-pic .px-night{clip-path:circle(0% at calc(100% - 26px) 16px);filter:blur(6px) saturate(1.3);transform:scale(1.06);
  transition:clip-path 560ms cubic-bezier(.32,.72,0,1),filter 560ms cubic-bezier(.32,.72,0,1),transform 560ms cubic-bezier(.32,.72,0,1)}
#parallaxWindow .px-card.night .px-night{clip-path:circle(150% at calc(100% - 26px) 16px);filter:none;transform:none}
#parallaxWindow .px-card.night .px-day{filter:brightness(.6);transition:filter 560ms cubic-bezier(.32,.72,0,1)}
#parallaxWindow .px-switch{position:absolute;top:6px;right:6px;width:42px;height:22px;border-radius:999px;border:1px solid rgba(255,255,255,.22);padding:0;cursor:pointer;
  background:rgba(15,23,42,.55);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);transition:background 420ms cubic-bezier(.32,.72,0,1),border-color 420ms}
#parallaxWindow .px-switch i{position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;display:grid;place-items:center;background:#fde68a;color:#92400e;
  box-shadow:0 2px 6px rgba(2,6,23,.5);transition:transform 420ms cubic-bezier(.34,1.36,.64,1),background 420ms,color 420ms}
#parallaxWindow .px-switch i svg{width:11px;height:11px}
#parallaxWindow .px-switch .m{display:none}
#parallaxWindow .px-card.night .px-switch{background:rgba(79,70,229,.75);border-color:rgba(165,180,252,.6)}
#parallaxWindow .px-card.night .px-switch i{transform:translateX(20px);background:#e0e7ff;color:#3730a3}
#parallaxWindow .px-card.night .px-switch .s{display:none}#parallaxWindow .px-card.night .px-switch .m{display:block}
#parallaxWindow .px-switch:disabled{opacity:.45;cursor:not-allowed;border-style:dashed}
#parallaxWindow .px-del{position:absolute;top:6px;left:6px;width:24px;height:24px;border-radius:7px;border:1px solid rgba(255,255,255,.18);display:grid;place-items:center;padding:0;cursor:pointer;
  background:rgba(15,23,42,.6);color:var(--ink);opacity:0;transition:opacity var(--t-fast) var(--ease),background var(--t-fast) var(--ease)}
#parallaxWindow .px-card:hover .px-del,#parallaxWindow .px-del:focus-visible,#parallaxWindow .px-del.armed{opacity:1}
#parallaxWindow .px-del.armed{background:#b91c1c;border-color:#f87171;width:auto;padding:0 8px;font:500 11px inherit;font-family:inherit;gap:4px;grid-auto-flow:column}
#parallaxWindow .px-assign{position:absolute;left:50%;bottom:8px;transform:translate(-50%,8px);opacity:0;pointer-events:none;display:inline-flex;align-items:center;gap:5px;height:26px;padding:0 12px;
  border-radius:999px;border:1px solid rgba(165,180,252,.7);background:rgba(79,70,229,.88);color:#fff;font:550 12px inherit;font-family:inherit;cursor:pointer;white-space:nowrap;
  box-shadow:0 6px 18px -6px rgba(2,6,23,.9);transition:opacity var(--t) var(--ease),transform var(--t) var(--ease),background var(--t-fast) var(--ease)}
#parallaxWindow .px-card[aria-pressed=true] .px-assign{opacity:1;transform:translate(-50%,0);pointer-events:auto}
#parallaxWindow .px-assign:hover{background:#4f46e5}
#parallaxWindow .px-assign:disabled{background:rgba(15,23,42,.8);border:1px dashed var(--line);color:var(--muted);cursor:not-allowed}
#parallaxWindow .px-assign.done{background:rgba(6,78,59,.9);border-color:#34d399}
#parallaxWindow .px-assign.done:hover{background:rgba(127,29,29,.92);border-color:#f87171}
#parallaxWindow .px-assign.done .px-x{display:none}#parallaxWindow .px-assign.done:hover .px-x{display:inline}#parallaxWindow .px-assign.done:hover .px-ok,#parallaxWindow .px-assign.done:hover .px-label{display:none}
#parallaxWindow .px-assign:not(.done) .px-x,#parallaxWindow .px-assign:not(.done) .px-ok{display:none}
#parallaxWindow .px-assign.pop{animation:pxPop 420ms cubic-bezier(.34,1.56,.64,1)}
@keyframes pxPop{40%{transform:translate(-50%,0) scale(1.08)}}
#parallaxWindow .px-meta{display:flex;align-items:center;gap:6px;padding:7px 9px 8px;min-width:0}
#parallaxWindow .px-meta b{font-weight:600;font-size:12.5px;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#parallaxWindow .px-tag{font:500 11px "IBM Plex Mono",monospace;color:var(--muted);border:1px solid var(--line);border-radius:5px;padding:0 4px;line-height:16px}
#parallaxWindow .px-used{font:500 11px "IBM Plex Mono",monospace;color:#7dd3fc}
#parallaxWindow .px-empty{grid-column:1/-1;display:flex;flex-direction:column;align-items:center;gap:10px;text-align:center;padding:26px 16px;border:1px dashed #33415f;border-radius:var(--r-md);color:var(--muted);font-size:12.5px}
#parallaxWindow .px-empty b{color:var(--ink);font-weight:600;font-size:13px}
#parallaxWindow.drop .px-grid{background:rgba(99,102,241,.08);box-shadow:inset 0 0 0 2px rgba(129,140,248,.6);border-radius:0 0 var(--r-lg) var(--r-lg)}
#parallaxWindow .px-foot{display:flex;align-items:center;gap:8px;padding:8px 14px 10px;border-top:1px solid var(--line);font-size:12px;color:var(--muted);min-height:20px}
#parallaxWindow .px-foot p{margin:0;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#parallaxWindow .px-bar{height:3px;border-radius:3px;background:var(--line);overflow:hidden;width:64px;flex:none}
#parallaxWindow .px-bar i{display:block;height:100%;width:0;background:var(--grad);box-shadow:0 0 8px rgba(34,211,238,.6);transition:width var(--t) var(--ease)}
#parallaxWindow .px-bar[hidden]{display:none}
#parallaxWindow .px-hero-saved{color:var(--green)}
@media (prefers-reduced-motion:reduce){#parallaxWindow,#parallaxWindow *{animation:none!important;transition-duration:1ms!important}}
@media (max-width:720px){#parallaxWindow{left:12px!important;right:12px;width:auto;top:auto!important;bottom:12px;max-height:70vh}}
`;

export function createParallaxMaps({THREE, camera, controls, renderer, world, sceneKey = () => 'scene', onChange = () => {}}) {
  const style = document.createElement('style'); style.textContent = STYLE; document.head.append(style);
  const prefs = load('rta-parallax') || {};
  const state = {layers: {furniture1: true, furniture2: false, people: false, curtains: true, ...(prefs.layers || {})},
    packages: new Map(), selected: null, surface: null, hover: null, open: false};

  // ---------------------------------------------------------------- the window
  const win = document.createElement('section'); win.id = 'parallaxWindow'; win.hidden = true;
  win.setAttribute('role', 'dialog'); win.setAttribute('aria-label', 'Parallax maps');
  win.innerHTML = `
    <header class="px-head"><h2 id="parallaxTitle">Parallax maps <small data-count></small></h2>
      <button type="button" class="px-icon" data-hero title="Fly to the hero view. Shift-click (or the pin) saves the current view as this scene's hero view." aria-label="Fly to the hero view">${ICON.hero}</button>
      <button type="button" class="px-icon" data-pin title="Save the current view as the hero view of this scene" aria-label="Save current view as hero view">${ICON.pin}</button>
      <button type="button" class="px-icon" data-close title="Close (Esc)" aria-label="Close parallax maps">${ICON.close}</button></header>
    <div class="px-surface" data-surface aria-live="polite"><span class="px-dot">${ICON.glass}</span><span class="px-what"><b data-sname>No surface picked</b><span data-sinfo>Click a glowing glass in the view</span></span><span class="px-chips" data-chips></span></div>
    <div class="px-tools"><button type="button" class="px-import" data-import title="wParallax EXR maps, or PNG, JPG or WebP in the same 3 x 3 layout. Day and night files of one map (…_day / …_night) become one card. S, M or L in the name sets the room depth.">${ICON.import}Import maps</button>
      <input type="file" data-file accept=".exr,.png,.jpg,.jpeg,.webp" multiple hidden>
      <div class="px-layers" role="group" aria-label="Layers in every room">${LAYERS.map(([k, label]) => `<button type="button" data-layer="${k}" aria-pressed="false" title="${label}: show this layer of the maps in every room">${label.replace('Furniture ', 'F')}</button>`).join('')}</div></div>
    <div class="px-grid" data-grid role="listbox" aria-label="Room maps"></div>
    <footer class="px-foot"><p data-note role="status"></p><span class="px-bar" data-bar hidden><i></i></span></footer>`;
  document.body.append(win);
  const $ = q => win.querySelector(q);
  const note = text => { $('[data-note]').textContent = text; };

  // ---------------------------------------------------------------- surfaces in the view
  const surfaces = () => glassSurfaces(world());
  const surfaceKey = (o, list = surfaces()) => list.indexOf(o) + ':' + (o.name || 'glass');
  const roomsKey = () => 'rta-rooms:' + sceneKey();
  const assignmentsSaved = () => load(roomsKey()) || {};
  function saveAssignments() {
    const list = surfaces(), out = {};
    for (const o of list) if (o.userData.rta_rooms?.length) out[surfaceKey(o, list)] = o.userData.rta_rooms;
    store(roomsKey(), out);
  }
  // the scene was built again (opened, time changed…): its surfaces take their saved maps
  function restore(root = world()) {
    if (!root) return;
    const saved = assignmentsSaved(), list = glassSurfaces(root);
    list.forEach(o => { const ids = saved[surfaceKey(o, list)]; if (Array.isArray(ids) && ids.length) o.userData.rta_rooms = ids.slice(0, ROOM_MAPS_MAX); else delete o.userData.rta_rooms; });
    // a new scene while the window is open: its glass glows, the old pick is gone
    if (state.open && root === world() && [...glows.keys()].some(o => !list.includes(o))) { clearGlow(); if (!list.includes(state.surface)) state.surface = null; state.hover = null; paintGlow(); paintSurface(); paintCards(); }
  }

  // the blue glow: a see-through copy of each glass surface, drawn over it while the window is open
  const glowMats = {
    all: new THREE.MeshBasicMaterial({color: 0x7dd3fc, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false}),
    hover: new THREE.MeshBasicMaterial({color: 0x93c5fd, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false}),
    picked: new THREE.MeshBasicMaterial({color: 0x3b82f6, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false}),
    none: new THREE.MeshBasicMaterial({visible: false}),
  };
  const glows = new Map();   // surface -> overlay mesh
  function glowFor(o) {
    let g = glows.get(o);
    if (!g) {
      g = new THREE.Mesh(o.geometry); g.name = 'parallax-glow'; g.userData.rta_runtime = true; g.renderOrder = 999; g.raycast = () => {};
      g.frustumCulled = o.frustumCulled; o.add(g); glows.set(o, g);
    }
    return g;
  }
  function paintGlow() {
    for (const o of surfaces()) {
      const g = glowFor(o), m = o === state.surface ? glowMats.picked : o === state.hover ? glowMats.hover : glowMats.all;
      g.material = Array.isArray(o.material) ? o.material.map(x => isGlass(x) ? m : glowMats.none) : m;
    }
  }
  function clearGlow() { for (const [o, g] of glows) o.remove(g); glows.clear(); }
  // the glow breathes softly on the picked surface
  let breath = 0;
  // the view is tone mapped after this: the colours are lifted by the exposure, so the blue reads the same by day and night
  const glowBase = {all: new THREE.Color(0x7dd3fc), hover: new THREE.Color(0x93c5fd), picked: new THREE.Color(0x3b82f6)};
  const breathe = t => {
    if (!state.open) return;
    const lift = 1.6 / Math.max(renderer.toneMappingExposure || 1, 0.05);
    for (const k of ['all', 'hover', 'picked']) glowMats[k].color.copy(glowBase[k]).multiplyScalar(lift);
    glowMats.picked.opacity = 0.5 + 0.12 * Math.sin(t / 420);
    breath = requestAnimationFrame(breathe);
  };

  // click (not drag) on a glass surface picks it
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function hit(event) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((event.clientX - r.left) / r.width) * 2 - 1, -((event.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const list = surfaces(), hits = ray.intersectObjects(list, false);
    for (const h of hits) {
      const m = Array.isArray(h.object.material) ? h.object.material[h.face?.materialIndex ?? 0] : h.object.material;
      if (isGlass(m)) return h.object;
    }
    return null;
  }
  let down = null, hoverFrame = 0;
  const onDown = e => { if (state.open && e.button === 0) down = {x: e.clientX, y: e.clientY}; };
  const onUp = e => {
    if (!state.open || !down || e.button !== 0) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y); down = null;
    if (moved > 5) return;
    // the release still reaches the orbit controls; the click that follows is kept from the 3D tab's own picking
    const o = hit(e);
    if (o || !e.shiftKey) pick(o);
  };
  const onMove = e => {
    if (!state.open || hoverFrame) return;
    hoverFrame = requestAnimationFrame(() => { hoverFrame = 0; const o = hit(e); if (o !== state.hover) { state.hover = o; renderer.domElement.style.cursor = o ? 'pointer' : ''; paintGlow(); } });
  };
  renderer.domElement.addEventListener('pointerdown', onDown, true);
  renderer.domElement.addEventListener('pointerup', onUp, true);
  renderer.domElement.addEventListener('click', e => { if (state.open && e.detail && !e.shiftKey) e.stopPropagation(); }, true);
  renderer.domElement.addEventListener('pointermove', onMove);
  // a double click on glass picks it (it does not fly the camera there)
  renderer.domElement.addEventListener('dblclick', e => { if (state.open && hit(e)) e.stopImmediatePropagation(); }, true);

  function pick(o) { state.surface = o; paintGlow(); paintSurface(); paintCards(); }

  // ---------------------------------------------------------------- camera: hero view
  const heroKey = () => 'rta-hero:' + sceneKey();
  let back = null, flight = 0;
  function fly(pos, target, ms = 900) {
    cancelAnimationFrame(flight);
    const p0 = camera.position.clone(), t0 = controls.target.clone(), p1 = new THREE.Vector3(...pos), t1 = new THREE.Vector3(...target), start = performance.now();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) ms = 1;
    const step = now => {
      const k = Math.min(1, (now - start) / ms), e = 1 - Math.pow(1 - k, 4);
      camera.position.lerpVectors(p0, p1, e); controls.target.lerpVectors(t0, t1, e); controls.update();
      if (k < 1) flight = requestAnimationFrame(step);
    };
    flight = requestAnimationFrame(step);
  }
  // no saved hero view: a three-quarter view of all the glass, a little above eye level
  function autoHero() {
    const box = new THREE.Box3();
    for (const o of surfaces()) box.expandByObject(o);
    if (box.isEmpty()) { world()?.traverse?.(o => { if (o.isMesh && !o.userData?.rta_runtime) box.expandByObject(o); }); }
    if (box.isEmpty()) return null;
    const c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
    const radius = Math.max(size.x, size.y, size.z, 4) * 0.5, fov = THREE.MathUtils.degToRad(camera.fov || 50), dist = radius / Math.sin(fov / 2) * 1.05;
    const dir = new THREE.Vector3(-0.62, 0.32, 0.72).normalize();
    const eye = c.clone().addScaledVector(dir, dist); eye.y = Math.max(eye.y, box.min.y + 1.7);
    const target = new THREE.Vector3(c.x, box.min.y + Math.min(size.y * 0.42, 40), c.z);
    // the window covers the right of the view: the scene is framed in what stays in sight
    const view = renderer.domElement.getBoundingClientRect(), w = win.getBoundingClientRect();
    const cover = !win.hidden && w.left > view.left + view.width / 2 ? Math.max(0, view.right - w.left) / view.width : 0;
    if (cover > 0 && cover < 0.6) {
      const right = new THREE.Vector3().subVectors(target, eye).cross(camera.up).normalize();
      const half = eye.distanceTo(target) * Math.tan(fov / 2) * (view.width / Math.max(view.height, 1));
      eye.addScaledVector(right, half * cover); target.addScaledVector(right, half * cover);
    }
    return {position: eye.toArray(), target: target.toArray()};
  }
  function goHero() {
    const hero = load(heroKey()) || autoHero();
    if (hero) fly(hero.position, hero.target);
    $('[data-pin]').classList.toggle('px-hero-saved', !!load(heroKey()));
  }
  function saveHero() {
    store(heroKey(), {position: camera.position.toArray(), target: controls.target.toArray()});
    $('[data-pin]').classList.add('px-hero-saved'); note('Hero view saved for this scene.');
  }

  // ---------------------------------------------------------------- packages
  function cardImage(pkg, time) {
    const img = pkg[time + 'Image']; if (!img) return null;
    const c = document.createElement('canvas'); c.width = 320; c.height = 240;
    drawRoom(c, img, pkg.depth, state.layers); return c;
  }
  function applyLibrary() {
    setRoomLibrary([...state.packages.values()].map(p => ({id: p.id, day: p.dayTex || null, night: p.nightTex || null, depth: p.depth})), state.layers);
    onChange();
  }
  const usedOn = id => surfaces().filter(o => o.userData.rta_rooms?.includes(id)).length;

  function paintSurface() {
    const o = state.surface, box = $('[data-surface]'); box.classList.toggle('on', !!o);
    $('[data-sname]').textContent = o ? (o.name || 'Glass surface') : 'No surface picked';
    const ids = o?.userData.rta_rooms || [];
    $('[data-sinfo]').textContent = o ? (ids.length ? `${ids.length} map${ids.length > 1 ? 's' : ''} · each room takes one` : 'No map yet · plain glass') : 'Click a glowing glass in the view';
    const chips = $('[data-chips]'); chips.replaceChildren();
    for (const id of ids) {
      const pkg = state.packages.get(id); if (!pkg) continue;
      const b = document.createElement('button'); b.type = 'button'; b.className = 'px-chip'; b.title = `Remove ${pkg.label} from this surface`; b.setAttribute('aria-label', b.title);
      const c = document.createElement('canvas'); c.width = 60; c.height = 48; const src = pkg.dayImage || pkg.nightImage; if (src) drawRoom(c, src, pkg.depth, state.layers);
      b.append(c); b.onclick = () => toggleAssign(pkg, false); chips.append(b);
    }
  }
  function assignButton(pkg) {
    const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'px-assign';
    btn.innerHTML = `<span class="px-ok">${ICON.check}</span><span class="px-label"></span><span class="px-x">Remove</span>`;
    btn.onclick = e => { e.stopPropagation(); toggleAssign(pkg, !state.surface?.userData.rta_rooms?.includes(pkg.id)); };
    return btn;
  }
  function paintAssign(card, pkg) {
    const btn = card.querySelector('.px-assign'), label = btn.querySelector('.px-label');
    const ids = state.surface?.userData.rta_rooms || [], on = ids.includes(pkg.id);
    btn.classList.toggle('done', on); btn.disabled = !state.surface || (!on && ids.length >= ROOM_MAPS_MAX);
    label.textContent = !state.surface ? 'Pick a glass first' : on ? 'Assigned' : ids.length >= ROOM_MAPS_MAX ? `${ROOM_MAPS_MAX} maps at most` : 'Assign';
    btn.title = !state.surface ? 'Click a glowing glass surface in the view, then assign this map to it' : on ? 'Assigned to this surface · click to remove' : 'Give this map to the picked glass surface';
    const used = usedOn(pkg.id); card.querySelector('.px-used').textContent = used ? `on ${used}` : '';
  }
  function paintCards() {
    for (const card of win.querySelectorAll('.px-card')) {
      const pkg = state.packages.get(card.dataset.id); if (!pkg) continue;
      card.setAttribute('aria-pressed', String(state.selected === pkg.id)); card.setAttribute('aria-selected', String(state.selected === pkg.id));
      paintAssign(card, pkg);
    }
    $('[data-count]').textContent = `${surfaces().length} glass · ${state.packages.size} map${state.packages.size === 1 ? '' : 's'}`;
  }
  function paintGrid() {
    const grid = $('[data-grid]'); grid.replaceChildren();
    if (!state.packages.size) {
      const empty = document.createElement('div'); empty.className = 'px-empty';
      empty.innerHTML = `<b>No room maps yet</b><span>Drop wParallax EXR maps here, or PNG / JPG in the same 3 x 3 layout. Day and night files of one map become one card.</span>`;
      const b = document.createElement('button'); b.type = 'button'; b.className = 'px-import'; b.innerHTML = ICON.import + 'Import maps'; b.onclick = () => $('[data-file]').click();
      empty.append(b); grid.append(empty); paintCards(); return;
    }
    for (const pkg of [...state.packages.values()].sort((a, b) => a.label.localeCompare(b.label))) {
      const card = document.createElement('div'); card.className = 'px-card'; card.dataset.id = pkg.id; card.tabIndex = 0; card.setAttribute('role', 'option');
      card.title = `${pkg.label}${pkg.size ? ' · ' + pkg.size + ' room' : ''}${pkg.res ? ' · ' + pkg.res : ''}`;
      const pic = document.createElement('div'); pic.className = 'px-pic';
      const day = cardImage(pkg, 'day') || cardImage(pkg, 'night'), night = cardImage(pkg, 'night');
      if (day) { day.className = 'px-day'; pic.append(day); }
      if (night) { night.className = 'px-night'; pic.append(night); }
      if (!pkg.dayImage && pkg.nightImage) card.classList.add('night');
      const sw = document.createElement('button'); sw.type = 'button'; sw.className = 'px-switch'; sw.setAttribute('role', 'switch');
      sw.innerHTML = `<i><span class="s">${ICON.sun}</span><span class="m">${ICON.moon}</span></i>`;
      const both = !!(pkg.dayImage && pkg.nightImage); sw.disabled = !both;
      sw.setAttribute('aria-checked', String(card.classList.contains('night'))); sw.setAttribute('aria-label', `Night version of ${pkg.label}`);
      sw.title = both ? 'Day / night: preview the other version' : pkg.dayImage ? 'No night version: import …_night to add it' : 'No day version: import …_day to add it';
      sw.onclick = e => { e.stopPropagation(); const n = card.classList.toggle('night'); sw.setAttribute('aria-checked', String(n)); };
      const del = document.createElement('button'); del.type = 'button'; del.className = 'px-del'; del.innerHTML = ICON.trash; del.setAttribute('aria-label', `Delete ${pkg.label}`); del.title = 'Delete this map from this browser';
      let armed = 0;
      del.onclick = e => {
        e.stopPropagation();
        if (!armed) { armed = setTimeout(() => { armed = 0; del.classList.remove('armed'); del.innerHTML = ICON.trash; }, 3000); del.classList.add('armed'); const n = usedOn(pkg.id); del.innerHTML = ICON.trash + (n ? `Used on ${n} · delete?` : 'Delete?'); return; }
        clearTimeout(armed); deletePackage(pkg);
      };
      pic.append(sw, del, assignButton(pkg));
      const meta = document.createElement('div'); meta.className = 'px-meta';
      meta.innerHTML = `<b></b>${pkg.size ? `<span class="px-tag" title="Room depth">${pkg.size}</span>` : ''}${pkg.res ? `<span class="px-tag">${pkg.res}</span>` : ''}<span class="px-used"></span>`;
      meta.querySelector('b').textContent = pkg.label;
      card.append(pic, meta);
      const select = () => { state.selected = state.selected === pkg.id ? null : pkg.id; paintCards(); };
      card.onclick = select;
      card.onkeydown = e => { if (e.target !== card) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (state.selected === pkg.id && state.surface) toggleAssign(pkg, !state.surface.userData.rta_rooms?.includes(pkg.id)); else select(); } };
      grid.append(card);
    }
    paintCards();
  }
  function toggleAssign(pkg, on) {
    const o = state.surface; if (!o) return;
    const ids = (o.userData.rta_rooms || []).filter(id => id !== pkg.id);
    if (on) { if (ids.length >= ROOM_MAPS_MAX) return; ids.push(pkg.id); }
    if (ids.length) o.userData.rta_rooms = ids; else delete o.userData.rta_rooms;
    saveAssignments(); onChange(true);
    paintSurface(); paintCards(); paintGlow();
    const btn = win.querySelector(`.px-card[data-id="${CSS.escape(pkg.id)}"] .px-assign`);
    if (btn) { btn.classList.remove('pop'); void btn.offsetWidth; btn.classList.add('pop'); }
    note(on ? `${pkg.label} assigned to ${o.name || 'the glass surface'}.` : `${pkg.label} removed from ${o.name || 'the glass surface'}.`);
  }
  function deletePackage(pkg) {
    for (const o of surfaces()) if (o.userData.rta_rooms?.includes(pkg.id)) { const ids = o.userData.rta_rooms.filter(id => id !== pkg.id); if (ids.length) o.userData.rta_rooms = ids; else delete o.userData.rta_rooms; }
    state.packages.delete(pkg.id); pkg.dayTex?.dispose(); pkg.nightTex?.dispose(); remove(pkg.id);
    if (state.selected === pkg.id) state.selected = null;
    saveAssignments(); applyLibrary(); onChange(true); paintGrid(); paintSurface(); note(`${pkg.label} deleted.`);
  }
  const record = p => ({key: p.id, name: p.label, size: p.size, res: p.res, depth: p.depth, day: p.dayURL || null, night: p.nightURL || null});
  async function add(files) {
    files = files.filter(f => /\.(exr|png|jpe?g|webp)$/i.test(f.name));
    if (!files.length) { note('Room maps are EXR, PNG, JPG or WebP files.'); return; }
    const bar = $('[data-bar]'); bar.hidden = false;
    let done = 0;
    for (const file of files) {
      note(`Reading ${file.name}…`); bar.firstElementChild.style.width = Math.round(done / files.length * 100) + '%';
      try {
        const info = parsePackageName(file.name), canvas = await toCanvas(THREE, file), url = encode(canvas), image = await decode(url);
        let pkg = state.packages.get(info.id);
        if (!pkg) { pkg = {id: info.id, label: info.title + (info.room ? ' ' + info.room : ''), size: info.size, res: info.res, depth: depthOfSize(info.size)}; state.packages.set(pkg.id, pkg); }
        pkg[info.time + 'URL'] = url; pkg[info.time + 'Image'] = image; pkg[info.time + 'Tex']?.dispose(); pkg[info.time + 'Tex'] = mapTexture(THREE, image);
        await put(record(pkg));
      } catch (error) { note(`${file.name}: ${error.message || error}`); console.error(error); await new Promise(r => setTimeout(r, 1200)); }
      done++; bar.firstElementChild.style.width = Math.round(done / files.length * 100) + '%';
    }
    setTimeout(() => { bar.hidden = true; }, 600);
    applyLibrary(); paintGrid(); paintSurface();
    note(`${state.packages.size} map${state.packages.size === 1 ? '' : 's'} · pick a glass, pick a map, Assign.`);
  }

  // ---------------------------------------------------------------- wiring
  $('[data-import]').onclick = () => $('[data-file]').click();
  $('[data-file]').onchange = () => { const files = [...$('[data-file]').files]; $('[data-file]').value = ''; add(files); };
  win.addEventListener('dragover', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); win.classList.add('drop'); } });
  win.addEventListener('dragleave', e => { if (!win.contains(e.relatedTarget)) win.classList.remove('drop'); });
  win.addEventListener('drop', e => { e.preventDefault(); win.classList.remove('drop'); add([...(e.dataTransfer?.files || [])]); });
  const paintLayers = () => win.querySelectorAll('[data-layer]').forEach(b => b.setAttribute('aria-pressed', String(!!state.layers[b.dataset.layer])));
  win.querySelectorAll('[data-layer]').forEach(b => b.onclick = () => {
    state.layers[b.dataset.layer] = !state.layers[b.dataset.layer]; store('rta-parallax', {layers: state.layers});
    paintLayers(); setRoomLayers(state.layers); paintGrid(); paintSurface(); onChange(true);
  });
  $('[data-hero]').onclick = e => { if (e.shiftKey) saveHero(); else goHero(); };
  $('[data-pin]').onclick = saveHero;
  $('[data-close]').onclick = () => close();
  win.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
  const head = $('.px-head'); let drag = null;
  head.onpointerdown = e => { if (e.target.closest('button')) return; const r = win.getBoundingClientRect(); drag = {x: e.clientX, y: e.clientY, left: r.left, top: r.top}; head.setPointerCapture(e.pointerId); };
  head.onpointermove = e => { if (!drag) return; win.style.left = Math.max(0, Math.min(innerWidth - win.offsetWidth, drag.left + e.clientX - drag.x)) + 'px'; win.style.top = Math.max(0, Math.min(innerHeight - 60, drag.top + e.clientY - drag.y)) + 'px'; };
  head.onpointerup = head.onpointercancel = () => { drag = null; };

  function open() {
    if (state.open) { win.querySelector('[data-close]').focus(); return; }
    state.open = true; win.hidden = false;
    // first time: at the right edge of the view, so the hero view stays in sight
    if (!win.style.left) { const r = renderer.domElement.getBoundingClientRect(); if (r.width > 700) { win.style.left = Math.max(8, r.right - win.offsetWidth - 14) + 'px'; win.style.top = Math.max(56, r.top + 14) + 'px'; } }
    back = {position: camera.position.toArray(), target: controls.target.toArray()};
    restore(); paintGlow(); paintGrid(); paintSurface(); paintLayers(); goHero();
    breath = requestAnimationFrame(breathe);
    note(surfaces().length ? 'Pick a glowing glass in the view, then a map, then Assign.' : 'This scene has no glass. Glass materials (name or look) get rooms.');
    trigger?.setAttribute('aria-expanded', 'true');
    $('[data-close]').focus({preventScroll: true});
  }
  function close() {
    if (!state.open) return;
    state.open = false; win.hidden = true; cancelAnimationFrame(breath); clearGlow();
    state.surface = state.hover = null; renderer.domElement.style.cursor = '';
    if (back) fly(back.position, back.target, 700);
    trigger?.setAttribute('aria-expanded', 'false'); trigger?.focus({preventScroll: true});
  }

  // the button, under Scene layers (or at the top of the 3D tools when there is none)
  let trigger = null;
  function mountTrigger() {
    if (document.getElementById('openParallaxMaps')) return true;
    const anchor = document.getElementById('openSceneLayers');
    trigger = document.createElement('button'); trigger.type = 'button'; trigger.id = 'openParallaxMaps'; trigger.className = 'btn secondary';
    trigger.textContent = 'Parallax maps…'; trigger.setAttribute('aria-haspopup', 'dialog'); trigger.setAttribute('aria-expanded', 'false'); trigger.setAttribute('aria-controls', 'parallaxWindow');
    trigger.title = 'Rooms behind the glass: pick a glass surface in the view and assign room maps (wParallax) to it.';
    trigger.onclick = () => (state.open ? close() : open());
    if (anchor) anchor.after(trigger); else return false;
    return true;
  }
  if (!mountTrigger()) { const mo = new MutationObserver(() => { if (mountTrigger()) mo.disconnect(); }); mo.observe(document.body, {childList: true, subtree: true}); }

  // what this browser kept
  (async () => {
    for (const r of await all()) {
      const info = parsePackageName(r.key);
      const pkg = {id: r.key, label: r.name || info.title, size: r.size ?? info.size, res: r.res ?? info.res, depth: r.depth || depthOfSize(r.size ?? info.size)};
      for (const time of ['day', 'night']) if (r[time]) { try { pkg[time + 'URL'] = r[time]; pkg[time + 'Image'] = await decode(r[time]); pkg[time + 'Tex'] = mapTexture(THREE, pkg[time + 'Image']); } catch {} }
      if (pkg.dayImage || pkg.nightImage) state.packages.set(pkg.id, pkg);
    }
    setRoomLayers(state.layers); applyLibrary(); if (state.open) { paintGrid(); paintSurface(); }
  })();

  return {
    open, close, restore,
    isOpen: () => state.open,
    // for the exported HTML: the maps the scene's glass uses (WebP), and the layers
    exportState() {
      const used = new Set(); for (const o of surfaces()) for (const id of o.userData.rta_rooms || []) used.add(id);
      const packages = [...used].map(id => state.packages.get(id)).filter(Boolean).map(p => ({id: p.id, name: p.label, depth: p.depth, day: p.dayURL || null, night: p.nightURL || null}));
      return packages.length ? {layers: {...state.layers}, packages} : null;
    },
  };
}
