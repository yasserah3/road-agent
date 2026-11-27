// Parallax maps: rooms behind the glass, surface by surface (3D tab).
// "Parallax maps…" under Scene layers opens a floating window. The camera flies to the hero view,
// and every glass surface glows light blue. Click one in the view to pick it, pick a map in the
// window, and Assign. Day and night images of a map are one package (…_day / …_night), shown
// as one card; a switch on its picture shows the night version.
// A surface shows only the maps assigned to it (each room takes one of them); glass with no map
// shows no room. Maps are kept in this browser (IndexedDB) and go into the HTML export with the
// surfaces that use them (userData.rta_rooms on each glass mesh).
import {glassSurfaces, setRoomLibrary, isGlass, ROOM_MAPS_MAX} from './web-lighting.js';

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
export function drawRoom(canvas, img, depthMult = 1, layers = {furniture1: true, furniture2: true, people: true, curtains: true}) {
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
const load = key => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } };
const store = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} };

// ---------------------------------------------------------------- the window
// every layer of a map shows: furniture, people and curtains, as the map was made
const ALL_LAYERS = {furniture1: true, furniture2: true, people: true, curtains: true};
const svg = d => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  close: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  import: svg('<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19h14"/>'),
  check: svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
  sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>'),
  moon: svg('<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>'),
};
const EASE_IOS = 'cubic-bezier(.32,.72,0,1)';
const STYLE = `
#parallaxWindow{position:fixed;z-index:150;top:90px;left:320px;width:min(680px,calc(100vw - 24px));height:min(640px,calc(100vh - 110px));display:flex;flex-direction:column;
  background:linear-gradient(180deg,var(--panel-2),var(--panel));color:var(--ink);border:1px solid var(--line);border-radius:var(--r-lg);
  box-shadow:0 30px 80px -24px rgba(2,6,23,1),var(--glow);font:13.5px/1.45 "IBM Plex Sans",Inter,system-ui,sans-serif;overflow:hidden;
  animation:pxIn var(--t-slow) var(--ease)}
#parallaxWindow[hidden]{display:none}
@keyframes pxIn{from{opacity:0;transform:translateY(8px) scale(.985)}}
#parallaxWindow :focus-visible{outline:2px solid #818cf8;outline-offset:2px}
#parallaxWindow .px-head{display:flex;align-items:center;gap:12px;padding:18px 18px 16px 22px;cursor:move;touch-action:none;user-select:none}
#parallaxWindow .px-head h2{margin:0;flex:1;font-size:17px;font-weight:600;line-height:1.3}
#parallaxWindow .px-import{display:inline-flex;align-items:center;gap:8px;height:38px;padding:0 16px;border-radius:var(--r-sm);border:1px solid rgba(99,102,241,.55);background:rgba(99,102,241,.18);
  color:var(--blue-ink);font:550 13.5px/1 inherit;font-family:inherit;cursor:pointer;transition:background var(--t-fast) var(--ease),transform var(--t-fast) var(--ease)}
#parallaxWindow .px-import:hover{background:rgba(99,102,241,.3);transform:translateY(-1px)}
#parallaxWindow .px-import:active{transform:scale(.98)}
#parallaxWindow .px-close{width:38px;height:38px;display:grid;place-items:center;border-radius:var(--r-sm);border:1px solid var(--line);background:var(--panel-2);color:var(--ink);cursor:pointer;
  transition:border-color var(--t-fast) var(--ease),background var(--t-fast) var(--ease)}
#parallaxWindow .px-close:hover{border-color:var(--blue);background:var(--sel-bg)}
#parallaxWindow .px-close svg{transition:transform var(--t) var(--ease)}#parallaxWindow .px-close:hover svg{transform:rotate(90deg)}
#parallaxWindow .px-grid{flex:1;min-height:0;overflow:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(196px,1fr));align-content:start;gap:16px;padding:4px 22px 22px;
  scrollbar-width:thin;scrollbar-color:var(--line) transparent}
#parallaxWindow.drop .px-grid{background:rgba(99,102,241,.07);box-shadow:inset 0 0 0 2px rgba(129,140,248,.55)}
#parallaxWindow .px-card{position:relative;display:flex;flex-direction:column;border-radius:var(--r-md);border:1px solid var(--line);background:var(--field);cursor:pointer;outline:none;
  transition:border-color var(--t) var(--ease),background var(--t) var(--ease),box-shadow var(--t) var(--ease),transform var(--t-fast) var(--ease)}
#parallaxWindow .px-card:hover{transform:translateY(-1px);border-color:#3b4a6b}
#parallaxWindow .px-card[aria-selected=true]{border-color:#60a5fa;background:rgba(59,130,246,.16);box-shadow:0 0 0 1px #60a5fa,0 12px 30px -14px rgba(59,130,246,.8)}
#parallaxWindow .px-card:focus-visible{outline:2px solid #818cf8;outline-offset:3px}
#parallaxWindow .px-pic{position:relative;aspect-ratio:4/3;border-radius:11px 11px 0 0;overflow:hidden;background:#05080f}
#parallaxWindow .px-pic canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
#parallaxWindow .px-night{clip-path:circle(0% at calc(100% - 31px) 21px);filter:blur(8px) saturate(1.3);transform:scale(1.06);
  transition:clip-path 600ms ${EASE_IOS},filter 600ms ${EASE_IOS},transform 600ms ${EASE_IOS}}
#parallaxWindow .px-card.night .px-night{clip-path:circle(150% at calc(100% - 31px) 21px);filter:none;transform:none}
#parallaxWindow .px-day{transition:filter 600ms ${EASE_IOS}}#parallaxWindow .px-card.night .px-day{filter:brightness(.55)}
#parallaxWindow .px-switch{position:absolute;top:9px;right:9px;width:51px;height:31px;border-radius:999px;border:0;padding:0;cursor:pointer;
  background:rgba(120,120,128,.42);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);box-shadow:inset 0 0 0 1px rgba(255,255,255,.14);transition:background 300ms ${EASE_IOS}}
#parallaxWindow .px-switch i{position:absolute;top:2px;left:2px;width:27px;height:27px;border-radius:50%;display:grid;place-items:center;background:#fff;color:#d97706;
  box-shadow:0 3px 8px rgba(0,0,0,.25),0 1px 1px rgba(0,0,0,.16);transition:transform 300ms ${EASE_IOS},width 300ms ${EASE_IOS},color 300ms}
#parallaxWindow .px-switch i svg{width:15px;height:15px}
#parallaxWindow .px-switch:active i{width:32px}
#parallaxWindow .px-card.night .px-switch{background:#4f46e5}
#parallaxWindow .px-card.night .px-switch i{transform:translateX(20px);color:#4338ca}
#parallaxWindow .px-card.night .px-switch:active i{transform:translateX(15px)}
#parallaxWindow .px-switch .m,#parallaxWindow .px-card.night .px-switch .s{display:none}#parallaxWindow .px-card.night .px-switch .m{display:block}
#parallaxWindow .px-switch:disabled{opacity:.4;cursor:not-allowed}
#parallaxWindow .px-assign{position:absolute;left:50%;bottom:12px;transform:translate(-50%,10px);opacity:0;pointer-events:none;display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 18px;
  border-radius:999px;border:1px solid rgba(191,219,254,.7);background:rgba(37,99,235,.92);color:#fff;font:600 13px/1 inherit;font-family:inherit;cursor:pointer;white-space:nowrap;
  box-shadow:0 8px 22px -8px rgba(2,6,23,.95);transition:opacity var(--t) var(--ease),transform var(--t) var(--ease),background var(--t-fast) var(--ease)}
#parallaxWindow .px-assign svg{width:16px;height:16px;display:none}
#parallaxWindow .px-card[aria-selected=true] .px-assign,#parallaxWindow .px-assign.done{opacity:1;transform:translate(-50%,0);pointer-events:auto}
#parallaxWindow .px-assign:hover{background:#1d4ed8}
#parallaxWindow .px-assign:disabled{background:rgba(15,23,42,.85);border:1px dashed #475569;color:#cbd5e1;cursor:not-allowed}
#parallaxWindow .px-assign.done{background:rgba(4,120,87,.92);border-color:#6ee7b7}#parallaxWindow .px-assign.done svg{display:block}
#parallaxWindow .px-assign.pop{animation:pxPop 460ms cubic-bezier(.34,1.56,.64,1)}
@keyframes pxPop{40%{transform:translate(-50%,0) scale(1.1)}}
#parallaxWindow .px-meta{display:flex;align-items:center;gap:8px;padding:11px 14px 12px;min-width:0}
#parallaxWindow .px-meta b{flex:1;min-width:0;font-size:14px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#parallaxWindow .px-tag{font:500 11px/18px "IBM Plex Mono",monospace;color:var(--muted);border:1px solid var(--line);border-radius:6px;padding:0 6px}
#parallaxWindow .px-empty{grid-column:1/-1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;text-align:center;min-height:300px;
  border:1px dashed #33415f;border-radius:var(--r-md);color:var(--muted);font-size:13.5px}
#parallaxWindow .px-empty b{color:var(--ink);font-size:15px;font-weight:600}
#parallaxWindow .px-status{display:flex;align-items:center;gap:10px;padding:0 22px 14px;font-size:12.5px;color:var(--muted);min-height:18px}
#parallaxWindow .px-status[hidden]{display:none}
#parallaxWindow .px-bar{height:3px;border-radius:3px;background:var(--line);overflow:hidden;width:120px;flex:none}
#parallaxWindow .px-bar i{display:block;height:100%;width:0;background:var(--grad);box-shadow:0 0 8px rgba(34,211,238,.6);transition:width var(--t) var(--ease)}
@media (prefers-reduced-motion:reduce){#parallaxWindow,#parallaxWindow *{animation:none!important;transition-duration:1ms!important}}
@media (max-width:720px){#parallaxWindow{left:12px!important;right:12px;width:auto;top:auto!important;bottom:12px;height:72vh}}
`;

export function createParallaxMaps({THREE, camera, controls, renderer, world, sceneKey = () => 'scene', onChange = () => {}}) {
  const style = document.createElement('style'); style.textContent = STYLE; document.head.append(style);
  const state = {packages: new Map(), selected: null, surface: null, hover: null, open: false};

  const win = document.createElement('section'); win.id = 'parallaxWindow'; win.hidden = true;
  win.setAttribute('role', 'dialog'); win.setAttribute('aria-labelledby', 'parallaxTitle');
  win.innerHTML = `
    <header class="px-head"><h2 id="parallaxTitle">Parallax maps</h2>
      <button type="button" class="px-import" data-import title="wParallax EXR maps, or PNG / JPG in the same layout. The day and night files of one map become one card.">${ICON.import}Import maps</button>
      <input type="file" data-file accept=".exr,.png,.jpg,.jpeg,.webp" multiple hidden>
      <button type="button" class="px-close" data-close title="Close (Esc)" aria-label="Close parallax maps">${ICON.close}</button></header>
    <div class="px-grid" data-grid role="listbox" aria-label="Room maps"></div>
    <div class="px-status" data-status role="status" hidden><span data-note></span><span class="px-bar"><i></i></span></div>`;
  document.body.append(win);
  const $ = q => win.querySelector(q);

  // ---------------------------------------------------------------- glass surfaces in the view
  const surfaces = () => glassSurfaces(world());
  const surfaceKey = (o, list) => list.indexOf(o) + ':' + (o.name || 'glass');
  const roomsKey = () => 'rta-rooms:' + sceneKey();
  function saveAssignments() {
    const list = surfaces(), out = {};
    for (const o of list) if (o.userData.rta_rooms?.length || o.userData.rta_rooms_set) out[surfaceKey(o, list)] = o.userData.rta_rooms || [];
    store(roomsKey(), out);
  }
  // the scene was built again (opened, time changed…): its surfaces take their saved maps
  function restore(root = world()) {
    if (!root) return;
    const saved = load(roomsKey()) || {}, list = glassSurfaces(root);
    // a building imported With parallax maps: its glass takes every map (each room one of them),
    // unless a glass was set by hand here (even to none)
    const all = [...state.packages.keys()].slice(0, ROOM_MAPS_MAX);
    const parallaxBuilding = o => { for (let n = o; n; n = n.parent) if (n.userData?.road_object) return n.userData.road_object.properties?.parallax === true; return false; };
    list.forEach(o => {
      const key = surfaceKey(o, list), ids = Array.isArray(saved[key]) ? saved[key] : (parallaxBuilding(o) ? all : []);
      o.userData.rta_rooms_set = Array.isArray(saved[key]);
      if (ids.length) o.userData.rta_rooms = ids.slice(0, ROOM_MAPS_MAX); else delete o.userData.rta_rooms;
    });
    if (state.open && root === world() && [...glows.keys()].some(o => !list.includes(o))) { clearGlow(); if (!list.includes(state.surface)) state.surface = null; state.hover = null; paintGlow(); paintCards(); }
  }

  // the blue glow: a see-through copy of each glass surface, drawn over it while the window is open
  const glowMat = (color, opacity) => new THREE.MeshBasicMaterial({color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false});
  const glowMats = {all: glowMat(0x7dd3fc, 0.3), hover: glowMat(0x93c5fd, 0.42), picked: glowMat(0x3b82f6, 0.5), none: new THREE.MeshBasicMaterial({visible: false})};
  const glowBase = {all: new THREE.Color(0x7dd3fc), hover: new THREE.Color(0x93c5fd), picked: new THREE.Color(0x3b82f6)};
  const glows = new Map();
  function paintGlow() {
    for (const o of surfaces()) {
      let g = glows.get(o);
      if (!g) { g = new THREE.Mesh(o.geometry); g.name = 'parallax-glow'; g.userData.rta_runtime = true; g.renderOrder = 999; g.raycast = () => {}; g.frustumCulled = o.frustumCulled; o.add(g); glows.set(o, g); }
      const m = o === state.surface ? glowMats.picked : o === state.hover ? glowMats.hover : glowMats.all;
      g.material = Array.isArray(o.material) ? o.material.map(x => isGlass(x) ? m : glowMats.none) : m;
    }
  }
  function clearGlow() { for (const [o, g] of glows) o.remove(g); glows.clear(); }
  // the view is tone mapped after this: the colours are lifted by the exposure, so the blue reads the same by day and night
  let breath = 0;
  const breathe = t => {
    if (!state.open) return;
    const lift = 1.6 / Math.max(renderer.toneMappingExposure || 1, 0.05);
    for (const k of ['all', 'hover', 'picked']) glowMats[k].color.copy(glowBase[k]).multiplyScalar(lift);
    glowMats.picked.opacity = 0.5 + 0.12 * Math.sin(t / 420);
    breath = requestAnimationFrame(breathe);
  };

  // a click (not a drag) on glass picks it
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function hit(event) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((event.clientX - r.left) / r.width) * 2 - 1, -((event.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    for (const h of ray.intersectObjects(surfaces(), false)) {
      const m = Array.isArray(h.object.material) ? h.object.material[h.face?.materialIndex ?? 0] : h.object.material;
      if (isGlass(m)) return h.object;
    }
    return null;
  }
  let down = null, hoverFrame = 0;
  renderer.domElement.addEventListener('pointerdown', e => { if (state.open && e.button === 0) down = {x: e.clientX, y: e.clientY}; }, true);
  // the release still reaches the orbit controls; the click that follows is kept from the 3D tab's own picking
  renderer.domElement.addEventListener('pointerup', e => {
    if (!state.open || !down || e.button !== 0) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y); down = null;
    if (moved <= 5) { state.surface = hit(e); paintGlow(); paintCards(); }
  }, true);
  renderer.domElement.addEventListener('click', e => { if (state.open && e.detail) e.stopPropagation(); }, true);
  renderer.domElement.addEventListener('dblclick', e => { if (state.open && hit(e)) e.stopImmediatePropagation(); }, true);
  renderer.domElement.addEventListener('pointermove', e => {
    if (!state.open || hoverFrame) return;
    hoverFrame = requestAnimationFrame(() => { hoverFrame = 0; const o = hit(e); if (o !== state.hover) { state.hover = o; renderer.domElement.style.cursor = o ? 'pointer' : ''; paintGlow(); } });
  });

  // ---------------------------------------------------------------- camera: hero view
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
  // a three-quarter view of all the glass, a little above eye level, in the part of the view the window leaves free
  function heroView() {
    const box = new THREE.Box3();
    for (const o of surfaces()) box.expandByObject(o);
    if (box.isEmpty()) world()?.traverse?.(o => { if (o.isMesh && !o.userData?.rta_runtime) box.expandByObject(o); });
    if (box.isEmpty()) return null;
    const c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
    const radius = Math.max(size.x, size.y, size.z, 4) * 0.5, fov = THREE.MathUtils.degToRad(camera.fov || 50), dist = radius / Math.sin(fov / 2) * 1.05;
    const eye = c.clone().addScaledVector(new THREE.Vector3(-0.62, 0.32, 0.72).normalize(), dist); eye.y = Math.max(eye.y, box.min.y + 1.7);
    const target = new THREE.Vector3(c.x, box.min.y + Math.min(size.y * 0.42, 40), c.z);
    // the window covers one side of the view: the scene is framed in the part that stays in sight
    const view = renderer.domElement.getBoundingClientRect(), w = win.getBoundingClientRect();
    const onLeft = w.left + w.width / 2 < view.left + view.width / 2;
    const cover = Math.max(0, onLeft ? w.right - view.left : view.right - w.left) / view.width;
    if (cover > 0 && cover < 0.8) {
      const right = new THREE.Vector3().subVectors(target, eye).cross(camera.up).normalize();
      const half = eye.distanceTo(target) * Math.tan(fov / 2) * (view.width / Math.max(view.height, 1));
      eye.addScaledVector(right, (onLeft ? -1 : 1) * half * cover); target.addScaledVector(right, (onLeft ? -1 : 1) * half * cover);
    }
    return {position: eye.toArray(), target: target.toArray()};
  }

  // ---------------------------------------------------------------- packages
  function picture(pkg, time) {
    const img = pkg[time + 'Image']; if (!img) return null;
    const c = document.createElement('canvas'); c.width = 400; c.height = 300;
    drawRoom(c, img, pkg.depth, ALL_LAYERS); return c;
  }
  function applyLibrary() {
    setRoomLibrary([...state.packages.values()].map(p => ({id: p.id, day: p.dayTex || null, night: p.nightTex || null, depth: p.depth})), ALL_LAYERS);
    onChange();
  }
  function paintCards() {
    const ids = state.surface?.userData.rta_rooms || [];
    for (const card of win.querySelectorAll('.px-card')) {
      const id = card.dataset.id, on = ids.includes(id), btn = card.querySelector('.px-assign');
      card.setAttribute('aria-selected', String(state.selected === id));
      btn.classList.toggle('done', on);
      btn.disabled = !state.surface || (!on && ids.length >= ROOM_MAPS_MAX);
      btn.querySelector('span').textContent = !state.surface ? 'Pick a glass first' : on ? 'Assigned' : ids.length >= ROOM_MAPS_MAX ? `${ROOM_MAPS_MAX} maps at most` : 'Assign';
      btn.title = !state.surface ? 'Click a glowing glass in the view first' : on ? 'Assigned to the picked glass · click to take it off' : 'Give this map to the picked glass';
    }
  }
  function paintGrid() {
    const grid = $('[data-grid]'); grid.replaceChildren();
    if (!state.packages.size) {
      const empty = document.createElement('div'); empty.className = 'px-empty';
      empty.innerHTML = '<b>No maps yet</b><span>Import maps, or drop them here.</span>';
      grid.append(empty); return;
    }
    for (const pkg of [...state.packages.values()].sort((a, b) => a.label.localeCompare(b.label))) {
      const card = document.createElement('div'); card.className = 'px-card'; card.dataset.id = pkg.id; card.tabIndex = 0; card.setAttribute('role', 'option');
      const pic = document.createElement('div'); pic.className = 'px-pic';
      const day = picture(pkg, 'day') || picture(pkg, 'night'), night = picture(pkg, 'night');
      if (day) { day.className = 'px-day'; pic.append(day); }
      if (night && pkg.dayImage) { night.className = 'px-night'; pic.append(night); }
      const both = !!(pkg.dayImage && pkg.nightImage);
      const sw = document.createElement('button'); sw.type = 'button'; sw.className = 'px-switch'; sw.setAttribute('role', 'switch'); sw.setAttribute('aria-checked', 'false');
      sw.setAttribute('aria-label', `Night version of ${pkg.label}`); sw.disabled = !both; sw.title = both ? 'Day / night' : 'Only one version imported';
      sw.innerHTML = `<i><span class="s">${ICON.sun}</span><span class="m">${ICON.moon}</span></i>`;
      sw.onclick = e => { e.stopPropagation(); sw.setAttribute('aria-checked', String(card.classList.toggle('night'))); };
      const assign = document.createElement('button'); assign.type = 'button'; assign.className = 'px-assign'; assign.innerHTML = `${ICON.check}<span></span>`;
      assign.onclick = e => { e.stopPropagation(); toggleAssign(pkg); };
      pic.append(sw, assign);
      const meta = document.createElement('div'); meta.className = 'px-meta';
      meta.innerHTML = `<b></b>${pkg.size ? `<span class="px-tag" title="Room depth">${pkg.size}</span>` : ''}${pkg.res ? `<span class="px-tag">${pkg.res}</span>` : ''}`;
      meta.querySelector('b').textContent = pkg.label;
      card.append(pic, meta);
      const select = () => { state.selected = state.selected === pkg.id ? null : pkg.id; paintCards(); };
      card.onclick = select;
      card.onkeydown = e => { if (e.target === card && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); select(); } };
      grid.append(card);
    }
    paintCards();
  }
  function toggleAssign(pkg) {
    const o = state.surface; if (!o) return;
    const had = o.userData.rta_rooms?.includes(pkg.id), ids = (o.userData.rta_rooms || []).filter(id => id !== pkg.id);
    if (!had) { if (ids.length >= ROOM_MAPS_MAX) return; ids.push(pkg.id); }
    if (ids.length) o.userData.rta_rooms = ids; else delete o.userData.rta_rooms;
    o.userData.rta_rooms_set = true;
    saveAssignments(); onChange(true); paintCards();
    const btn = win.querySelector(`.px-card[data-id="${CSS.escape(pkg.id)}"] .px-assign`);
    if (btn) { btn.classList.remove('pop'); void btn.offsetWidth; btn.classList.add('pop'); }
  }
  const record = p => ({key: p.id, name: p.label, size: p.size, res: p.res, depth: p.depth, day: p.dayURL || null, night: p.nightURL || null});
  async function add(files) {
    files = files.filter(f => /\.(exr|png|jpe?g|webp)$/i.test(f.name));
    const status = $('[data-status]'), bar = status.querySelector('i'), note = t => { $('[data-note]').textContent = t; };
    if (!files.length) { status.hidden = false; note('Maps are EXR, PNG, JPG or WebP files.'); return; }
    status.hidden = false; let done = 0;
    for (const file of files) {
      note(`Reading ${file.name}…`); bar.style.width = Math.round(done / files.length * 100) + '%';
      try {
        const info = parsePackageName(file.name), canvas = await toCanvas(THREE, file), url = encode(canvas), image = await decode(url);
        let pkg = state.packages.get(info.id);
        if (!pkg) { pkg = {id: info.id, label: info.title + (info.room ? ' ' + info.room : ''), size: info.size, res: info.res, depth: depthOfSize(info.size)}; state.packages.set(pkg.id, pkg); }
        pkg[info.time + 'URL'] = url; pkg[info.time + 'Image'] = image; pkg[info.time + 'Tex']?.dispose(); pkg[info.time + 'Tex'] = mapTexture(THREE, image);
        await put(record(pkg));
      } catch (error) { note(`${file.name}: ${error.message || error}`); console.error(error); await new Promise(r => setTimeout(r, 1500)); }
      done++; bar.style.width = Math.round(done / files.length * 100) + '%';
    }
    setTimeout(() => { status.hidden = true; }, 700);
    applyLibrary(); paintGrid();
  }

  // ---------------------------------------------------------------- wiring
  $('[data-import]').onclick = () => $('[data-file]').click();
  $('[data-file]').onchange = () => { const files = [...$('[data-file]').files]; $('[data-file]').value = ''; add(files); };
  win.addEventListener('dragover', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); win.classList.add('drop'); } });
  win.addEventListener('dragleave', e => { if (!win.contains(e.relatedTarget)) win.classList.remove('drop'); });
  win.addEventListener('drop', e => { e.preventDefault(); win.classList.remove('drop'); add([...(e.dataTransfer?.files || [])]); });
  $('[data-close]').onclick = () => close();
  win.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
  const head = $('.px-head'); let drag = null;
  head.onpointerdown = e => { if (e.target.closest('button')) return; const r = win.getBoundingClientRect(); drag = {x: e.clientX, y: e.clientY, left: r.left, top: r.top}; head.setPointerCapture(e.pointerId); };
  head.onpointermove = e => { if (!drag) return; win.style.left = Math.max(0, Math.min(innerWidth - win.offsetWidth, drag.left + e.clientX - drag.x)) + 'px'; win.style.top = Math.max(0, Math.min(innerHeight - 60, drag.top + e.clientY - drag.y)) + 'px'; };
  head.onpointerup = head.onpointercancel = () => { drag = null; };

  function open() {
    if (state.open) { $('[data-close]').focus(); return; }
    state.open = true; win.hidden = false;
    // first time: over the left tool column, so as much of the view as possible stays in sight
    if (!win.style.left) { const r = renderer.domElement.getBoundingClientRect(); win.style.left = '8px'; win.style.top = Math.max(52, r.top + 4) + 'px'; }
    back = {position: camera.position.toArray(), target: controls.target.toArray()};
    restore(); paintGlow(); paintGrid();
    const hero = heroView(); if (hero) fly(hero.position, hero.target);
    breath = requestAnimationFrame(breathe);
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

  // the button, under Scene layers
  let trigger = null;
  function mountTrigger() {
    if (document.getElementById('openParallaxMaps')) return true;
    const anchor = document.getElementById('openSceneLayers'); if (!anchor) return false;
    trigger = document.createElement('button'); trigger.type = 'button'; trigger.id = 'openParallaxMaps'; trigger.className = 'btn secondary';
    trigger.textContent = 'Parallax maps…'; trigger.setAttribute('aria-haspopup', 'dialog'); trigger.setAttribute('aria-expanded', 'false'); trigger.setAttribute('aria-controls', 'parallaxWindow');
    trigger.onclick = () => (state.open ? close() : open());
    anchor.after(trigger); return true;
  }
  if (!mountTrigger()) { const mo = new MutationObserver(() => { if (mountTrigger()) mo.disconnect(); }); mo.observe(document.body, {childList: true, subtree: true}); }

  // the maps this browser kept
  (async () => {
    for (const r of await all()) {
      const info = parsePackageName(r.key);
      const pkg = {id: r.key, label: r.name || info.title, size: r.size ?? info.size, res: r.res ?? info.res, depth: r.depth || depthOfSize(r.size ?? info.size)};
      for (const time of ['day', 'night']) if (r[time]) { try { pkg[time + 'URL'] = r[time]; pkg[time + 'Image'] = await decode(r[time]); pkg[time + 'Tex'] = mapTexture(THREE, pkg[time + 'Image']); } catch {} }
      if (pkg.dayImage || pkg.nightImage) state.packages.set(pkg.id, pkg);
    }
    applyLibrary(); if (state.open) paintGrid();
  })();

  return {
    open, close, restore,
    isOpen: () => state.open,
    // for the exported HTML: the maps the scene's glass uses (WebP)
    exportState() {
      const used = new Set(); for (const o of surfaces()) for (const id of o.userData.rta_rooms || []) used.add(id);
      const packages = [...used].map(id => state.packages.get(id)).filter(Boolean).map(p => ({id: p.id, name: p.label, depth: p.depth, day: p.dayURL || null, night: p.nightURL || null}));
      return packages.length ? {layers: {...ALL_LAYERS}, packages} : null;
    },
  };
}
