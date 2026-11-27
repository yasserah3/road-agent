// Interiors (3D tab): what the glass shows behind it. Built-in rooms, or your own room maps in
// the wParallax layout (one image of 3 x 3 tiles: furniture 1 | ceiling | furniture 2 / left wall |
// back wall | right wall / curtain | floor | people), EXR, PNG, JPG or WebP. Up to four maps;
// each room takes one. A map whose name says "night" is the night version of the map with the
// same name and "day" (wP_Room_v1_R00_S_day.exr / ..._night.exr); the S, M or L in the name is
// the room's depth (1, 1.75, 3.25 window widths).
// The maps are kept in this browser (IndexedDB) and go into the exported HTML.
import {setInteriorMaps, INTERIOR_MAPS_MAX} from './web-lighting.js';

const DEPTHS = {S: 1, M: 1.75, L: 3.25};
export const depthOfName = name => DEPTHS[(String(name).match(/(?:^|[_\-. ])([SML])(?=[_\-. ]|$)/) || [])[1]] || 1;
export const timeOfName = name => /night|nacht|noche|nuit|ليل/i.test(name) ? 'night' : 'day';
export const keyOfName = name => String(name).replace(/\.[a-z0-9]+$/i, '').replace(/[_\-. ]?(day|night)(?=[_\-. ]|$)/ig, '').toLowerCase();
const MAX = 2048;

// an image file or an EXR as a canvas (sRGB, at most 2048 px wide, alpha kept)
async function toCanvas(THREE, file) {
  let canvas;
  if (/\.exr$/i.test(file.name)) {
    const {EXRLoader} = await import('three/addons/loaders/EXRLoader.js');
    const url = URL.createObjectURL(file);
    try {
      const tex = await new EXRLoader().setDataType(THREE.FloatType).loadAsync(url);
      const {width, height, data} = tex.image, scale = Math.min(1, MAX / width);
      const full = document.createElement('canvas'); full.width = width; full.height = height;
      const ctx = full.getContext('2d'), img = ctx.createImageData(width, height), srgb = v => v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
      const channels = data.length / (width * height);
      // EXR rows run bottom to top
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const i = ((height - 1 - y) * width + x) * channels, o = (y * width + x) * 4;
        for (let c = 0; c < 3; c++) img.data[o + c] = Math.round(255 * Math.min(1, Math.max(0, srgb(data[i + Math.min(c, channels - 1)]))));
        img.data[o + 3] = channels === 4 ? Math.round(255 * Math.min(1, Math.max(0, data[i + 3]))) : 255;
      }
      ctx.putImageData(img, 0, 0); tex.dispose();
      canvas = scale < 1 ? shrink(full, scale) : full;
    } finally { URL.revokeObjectURL(url); }
  } else {
    const bitmap = await createImageBitmap(file), scale = Math.min(1, MAX / bitmap.width);
    canvas = document.createElement('canvas'); canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height); bitmap.close?.();
  }
  return canvas;
}
function shrink(source, scale) { const c = document.createElement('canvas'); c.width = Math.round(source.width * scale); c.height = Math.round(source.height * scale); c.getContext('2d').drawImage(source, 0, 0, c.width, c.height); return c; }
export function mapTexture(THREE, image) {
  const t = image.isTexture ? image : new THREE.Texture(image);
  t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
// stored and exported as WebP (alpha kept), loaded back as images
const encode = canvas => canvas.toDataURL('image/webp', 0.92);
const decode = url => new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = () => reject(new Error('A room map could not be read.')); i.src = url; });

// ---------------------------------------------------------------- the browser's store
const DB = 'rta-interiors', STORE = 'maps';
function db() { return new Promise((resolve, reject) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE, {keyPath: 'key'}); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); }); }
async function all() { try { const d = await db(); return await new Promise(res => { const q = d.transaction(STORE).objectStore(STORE).getAll(); q.onsuccess = () => res(q.result || []); q.onerror = () => res([]); }); } catch { return []; } }
async function put(record) { try { const d = await db(); await new Promise(res => { const t = d.transaction(STORE, 'readwrite'); t.objectStore(STORE).put(record); t.oncomplete = res; t.onerror = res; }); } catch {} }
async function remove(key) { try { const d = await db(); await new Promise(res => { const t = d.transaction(STORE, 'readwrite'); t.objectStore(STORE).delete(key); t.oncomplete = res; t.onerror = res; }); } catch {} }

export function createInteriorsPanel({THREE, host, onChange = () => {}}) {
  const prefs = (() => { try { return JSON.parse(localStorage.getItem('rta-interiors') || 'null') || {}; } catch { return {}; } })();
  const state = {mode: prefs.mode || 'builtin', layers: {furniture1: true, furniture2: false, people: false, curtains: true, ...(prefs.layers || {})}, maps: []};
  const panel = document.createElement('section'); panel.className = 'panel'; panel.id = 'interiorsPanel'; panel.setAttribute('aria-label', 'Interiors');
  panel.innerHTML = `<div class="panel-h">Interiors <small>behind the glass</small></div><div class="panel-b">
    <label class="note" for="interiorMode">Rooms behind the windows</label>
    <select id="interiorMode" class="select-full" title="Built-in rooms: drawn by the shader, nothing to load. Your room maps: wParallax maps (or any 3 x 3 room map) you import below."><option value="builtin">Built-in rooms</option><option value="maps">Your room maps</option></select>
    <div data-maps hidden>
      <button type="button" class="btn secondary" data-import title="wParallax EXR maps, or PNG, JPG or WebP in the same 3 x 3 layout. Import a day and a night version with the same name (…_day / …_night) to switch with the time of day. S, M or L in the name sets the room's depth.">Import room maps…</button>
      <input type="file" data-file accept=".exr,.png,.jpg,.jpeg,.webp" multiple hidden>
      <div data-list style="display:grid;gap:6px;margin-top:8px"></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px 10px;margin-top:8px">
        <label class="note"><input type="checkbox" data-layer="curtains"> Curtains</label>
        <label class="note"><input type="checkbox" data-layer="furniture1"> Furniture 1</label>
        <label class="note"><input type="checkbox" data-layer="furniture2"> Furniture 2</label>
        <label class="note"><input type="checkbox" data-layer="people"> People</label>
      </div>
      <p class="note" data-note role="status">Up to ${INTERIOR_MAPS_MAX} maps; each room takes one. Kept in this browser and exported with the HTML.</p>
    </div></div>`;
  host.prepend(panel);
  const $ = q => panel.querySelector(q), note = t => { $('[data-note]').textContent = t; };
  const save = () => { try { localStorage.setItem('rta-interiors', JSON.stringify({mode: state.mode, layers: state.layers})); } catch {} };

  function apply() {
    const use = state.mode === 'maps' ? state.maps : [];
    setInteriorMaps(use.map(m => ({day: m.dayTex || null, night: m.nightTex || null, depth: m.depth})), state.layers);
    onChange();
  }
  function render() {
    $('#interiorMode').value = state.mode; $('[data-maps]').hidden = state.mode !== 'maps';
    panel.querySelectorAll('[data-layer]').forEach(b => { b.checked = !!state.layers[b.dataset.layer]; });
    const list = $('[data-list]'); list.replaceChildren();
    for (const m of state.maps) {
      const row = document.createElement('div'); row.style.cssText = 'display:grid;grid-template-columns:54px 1fr auto auto;gap:8px;align-items:center';
      const thumb = document.createElement('canvas'); thumb.width = 54; thumb.height = 54; thumb.style.cssText = 'border-radius:6px;border:1px solid var(--line)';
      const src = m.dayImage || m.nightImage; if (src) thumb.getContext('2d').drawImage(src, src.width / 3, src.height / 3, src.width / 3, src.height / 3, 0, 0, 54, 54);   // the back wall
      const name = document.createElement('span'); name.className = 'note'; name.style.cssText = 'margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap';
      name.textContent = m.name + (m.dayImage && m.nightImage ? ' · day + night' : m.nightImage ? ' · night' : ' · day');
      const depth = document.createElement('select'); depth.setAttribute('aria-label', 'Room depth of ' + m.name); depth.title = 'Room depth: S 1, M 1.75, L 3.25 window widths';
      for (const [k, v] of Object.entries(DEPTHS)) depth.add(new Option(k, v)); depth.value = m.depth;
      depth.onchange = () => { m.depth = +depth.value; put(record(m)); apply(); };
      const del = document.createElement('button'); del.type = 'button'; del.className = 'btn secondary'; del.style.cssText = 'width:auto;margin:0;padding:4px 9px'; del.textContent = '×'; del.title = 'Remove ' + m.name;
      del.onclick = () => { state.maps = state.maps.filter(x => x !== m); m.dayTex?.dispose(); m.nightTex?.dispose(); remove(m.key); render(); apply(); };
      row.append(thumb, name, depth, del); list.append(row);
    }
    if (!state.maps.length) { const empty = document.createElement('p'); empty.className = 'note'; empty.textContent = 'No room maps yet: import wParallax EXR maps (or PNG / JPG in the same layout).'; list.append(empty); }
  }
  const record = m => ({key: m.key, name: m.name, depth: m.depth, day: m.dayURL || null, night: m.nightURL || null});
  async function add(files) {
    for (const file of files) {
      try {
        note(`Reading ${file.name}…`);
        const canvas = await toCanvas(THREE, file), key = keyOfName(file.name), time = timeOfName(file.name), url = encode(canvas);
        let m = state.maps.find(x => x.key === key);
        if (!m) {
          if (state.maps.length >= INTERIOR_MAPS_MAX) { note(`At most ${INTERIOR_MAPS_MAX} room maps: remove one to add ${file.name}.`); continue; }
          m = {key, name: file.name.replace(/[_\-. ]?(day|night)(?=[_\-. ]|\.)/ig, '').replace(/\.[a-z0-9]+$/i, ''), depth: depthOfName(file.name)}; state.maps.push(m);
        }
        const image = await decode(url);
        m[time + 'URL'] = url; m[time + 'Image'] = image; m[time + 'Tex']?.dispose(); m[time + 'Tex'] = mapTexture(THREE, image);
        await put(record(m));
      } catch (error) { note(`${file.name}: ${error.message}`); console.error(error); }
    }
    render(); apply(); note(`${state.maps.length} room map${state.maps.length === 1 ? '' : 's'}: each room behind the glass takes one.`);
  }
  $('#interiorMode').onchange = () => { state.mode = $('#interiorMode').value; save(); render(); apply(); };
  $('[data-import]').onclick = () => $('[data-file]').click();
  $('[data-file]').onchange = () => { const files = [...$('[data-file]').files]; $('[data-file]').value = ''; add(files); };
  panel.querySelectorAll('[data-layer]').forEach(b => b.onchange = () => { state.layers[b.dataset.layer] = b.checked; save(); apply(); });
  // what this browser kept
  (async () => {
    for (const r of await all()) {
      const m = {key: r.key, name: r.name, depth: r.depth || 1};
      for (const time of ['day', 'night']) if (r[time]) { try { m[time + 'URL'] = r[time]; m[time + 'Image'] = await decode(r[time]); m[time + 'Tex'] = mapTexture(THREE, m[time + 'Image']); } catch {} }
      if (m.dayImage || m.nightImage) state.maps.push(m);
    }
    state.maps = state.maps.slice(0, INTERIOR_MAPS_MAX); render(); apply();
  })();
  render();
  return {
    // for the exported HTML: the maps in use (WebP) and the layers
    exportState: () => state.mode === 'maps' && state.maps.length ? {layers: {...state.layers}, maps: state.maps.map(m => ({name: m.name, depth: m.depth, day: m.dayURL || null, night: m.nightURL || null}))} : null,
  };
}
