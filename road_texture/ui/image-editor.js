// Photoshop-Style Multi-Tab & Multi-Layer Image Editor for Road Texture Agent
// Features: Multiple Document Tabs with ★ Active Render Target, Multi-Image Layers (Opacity,
// Blend Modes, Transform, Reorder, Duplicate, Delete), Built-in & Imported .cube 3D LUTs with
// Intensity slider, Expanded Tone/Color Adjustments & Effects (Clarity, Blur, Glow, Grain,
// Chromatic Aberration, Vignette, Sepia, Invert), Brush/Text tools, Undo, and PNG/JPG/WebP Export.

import { listMediaItems, saveBlobToPc } from './media-store.js';

const IMG_LUTS = {
  neutral:   { label: 'Neutral',           exp: 0,     con: 1,    sat: 1,    vib: 0,    temp: 0,   tint: 0,  vig: 0,    sepia: 0 },
  archviz:   { label: 'ArchViz Bright',    exp: 0.10,  con: 1.08, sat: 1.12, vib: 0.12, temp: 8,   tint: 0,  vig: 0.10, sepia: 0 },
  golden:    { label: 'Warm Golden Hour',  exp: 0.08,  con: 1.12, sat: 1.24, vib: 0.18, temp: 24,  tint: 4,  vig: 0.18, sepia: 0.12 },
  daylight:  { label: 'Crisp Daylight',    exp: 0.04,  con: 1.14, sat: 1.06, vib: 0.08, temp: -6,  tint: 0,  vig: 0.06, sepia: 0 },
  tealOrange:{ label: 'Teal & Orange',     exp: 0.03,  con: 1.18, sat: 1.22, vib: 0.15, temp: 16,  tint: -8, vig: 0.22, sepia: 0 },
  kodak2383: { label: 'Kodak 2383 Cinema', exp: 0.02,  con: 1.22, sat: 1.15, vib: 0.10, temp: 10,  tint: -3, vig: 0.20, sepia: 0.08 },
  fujiVelvia:{ label: 'Fuji Velvia Vivid', exp: 0.05,  con: 1.16, sat: 1.38, vib: 0.25, temp: 4,   tint: 3,  vig: 0.14, sepia: 0 },
  dusk:      { label: 'Moody Dusk',        exp: -0.08, con: 1.22, sat: 0.92, vib: 0,    temp: -18, tint: 8,  vig: 0.30, sepia: 0 },
  bw:        { label: 'Architectural B&W', exp: 0.04,  con: 1.32, sat: 0,    vib: 0,    temp: 0,   tint: 0,  vig: 0.25, sepia: 0 },
};

const BLEND_MODES = [
  ['source-over', 'Normal'],
  ['multiply', 'Multiply'],
  ['screen', 'Screen'],
  ['overlay', 'Overlay'],
  ['soft-light', 'Soft Light'],
  ['hard-light', 'Hard Light'],
  ['darken', 'Darken'],
  ['lighten', 'Lighten'],
  ['color-dodge', 'Color Dodge'],
  ['difference', 'Difference'],
];

function uid(p = 'ie') { return `${p}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`; }

function defaultAdj() {
  return {
    lut: 'neutral', lutStrength: 1.0,
    exp: 0, con: 1, highlights: 0, shadows: 0, vib: 0, sat: 1, temp: 0, tint: 0,
    clarity: 0, blur: 0, glow: 0, vig: 0, grain: 0, chroma: 0, sepia: 0, invert: false,
    rot: 0, flipH: false, flipV: false,
  };
}

function createDocTab(name = 'Canvas 1') {
  return {
    id: uid('tab'),
    name,
    width: 1280,
    height: 720,
    layers: [], // { id, name, kind:'image'|'text'|'brush', visible, opacity, blend, x, y, scale, rot, img?, text?, color?, size?, strokes? }
    selectedLayerId: null,
    adj: defaultAdj(),
    history: [],
    histIdx: -1,
  };
}

// Parse standard 3D .cube LUT files (Adobe / DaVinci / Photoshop format)
function parseCubeLut(text, fallbackName = 'Custom LUT') {
  const lines = text.split(/\r?\n/);
  let title = fallbackName;
  let size = 0;
  const table = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('TITLE')) {
      title = line.replace(/^TITLE\s*/, '').replace(/^"|"$/g, '') || title;
    } else if (line.startsWith('LUT_3D_SIZE')) {
      size = parseInt(line.split(/\s+/)[1], 10) || 0;
    } else if (/^[-+0-9.]/.test(line)) {
      const parts = line.split(/\s+/).map(Number);
      if (parts.length >= 3 && parts.every(Number.isFinite)) {
        table.push(parts[0], parts[1], parts[2]);
      }
    }
  }
  if (size >= 2 && table.length >= size * size * size * 3) {
    return { title, size, data: new Float32Array(table.slice(0, size * size * size * 3)) };
  }
  return null;
}

function applyCubeLutToContext(ctx, w, h, lut, strength = 1) {
  if (!lut || strength <= 0.001) return;
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const N = lut.size;
  const N1 = N - 1;
  const tbl = lut.data;
  const s = Math.max(0, Math.min(1, strength));
  const invS = 1 - s;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
    const ri = Math.min(N1, Math.max(0, Math.round(r * N1)));
    const gi = Math.min(N1, Math.max(0, Math.round(g * N1)));
    const bi = Math.min(N1, Math.max(0, Math.round(b * N1)));
    const idx = (bi * N * N + gi * N + ri) * 3;
    d[i]     = Math.min(255, Math.max(0, Math.round((r * invS + tbl[idx]     * s) * 255)));
    d[i + 1] = Math.min(255, Math.max(0, Math.round((g * invS + tbl[idx + 1] * s) * 255)));
    d[i + 2] = Math.min(255, Math.max(0, Math.round((b * invS + tbl[idx + 2] * s) * 255)));
  }
  ctx.putImageData(img, 0, 0);
}

function injectImgStyles() {
  if (document.getElementById('ie-styles')) return;
  const st = document.createElement('style');
  st.id = 'ie-styles';
  st.textContent = `
    #pane-imageedit {
      background: var(--app, #0B1120); color: var(--ink, #e2e8f0);
      font-family: 'IBM Plex Sans', Inter, system-ui, sans-serif; font-size: 12px;
    }
    .ie-tabs-bar {
      height: 34px; flex-shrink: 0; padding: 0 8px; gap: 4px;
      display: flex; align-items: center; overflow-x: auto;
      background: #080d1a; border-bottom: 1px solid var(--line, #243049);
    }
    .ie-doc-tab {
      display: inline-flex; align-items: center; gap: 5px; padding: 4px 8px; border-radius: 7px;
      background: rgba(17,26,46,.75); border: 1px solid var(--line, #243049);
      color: var(--muted, #94a3b8); font-size: 11.5px; font-weight: 550; cursor: pointer; white-space: nowrap;
    }
    .ie-doc-tab.selected { background: var(--panel-2, #18223a); border-color: var(--sel-line, #a5b4fc); color: #fff; }
    .ie-tab-star {
      border: 1px solid var(--line, #243049); background: rgba(11,17,32,.7); color: #64748b;
      border-radius: 4px; padding: 1px 5px; font-size: 10px; font-weight: 700; cursor: pointer;
    }
    .ie-tab-star.active {
      background: linear-gradient(135deg,#4f46e5,#0e7490); border-color: #22d3ee; color: #fff;
      box-shadow: 0 0 8px rgba(34,211,238,.45);
    }
    .ie-bar {
      height: 38px; flex-shrink: 0; padding: 0 10px; gap: 6px;
      display: flex; align-items: center; flex-wrap: nowrap;
      background: linear-gradient(180deg, rgba(24,34,58,.96), rgba(17,26,46,.96));
      border-bottom: 1px solid var(--line, #243049);
    }
    .ie-btn {
      height: 27px; padding: 0 10px; border-radius: 6px; border: 1px solid var(--line, #243049);
      background: var(--panel-2, #18223a); color: var(--ink, #e2e8f0); font-size: 11.5px; font-weight: 550;
      cursor: pointer; display: inline-flex; align-items: center; gap: 5px; white-space: nowrap;
    }
    .ie-btn:hover { border-color: var(--sel-line, #a5b4fc); background: var(--sel-bg, rgba(129,140,248,.20)); }
    .ie-btn.active, .ie-btn.primary { background: var(--grad-btn, linear-gradient(135deg,#4f46e5,#0e7490)); border-color: transparent; color: #fff; }
    .ie-body {
      flex: 1; min-height: 0; display: flex; gap: 6px; padding: 6px; overflow: hidden;
    }
    .ie-side {
      width: 282px; flex-shrink: 0; display: flex; flex-direction: column; gap: 8px;
      background: linear-gradient(180deg, rgba(24,34,58,.9), rgba(17,26,46,.95));
      border: 1px solid var(--line, #243049); border-radius: 10px; padding: 10px; overflow-y: auto; scrollbar-width: thin;
    }
    .ie-stage {
      flex: 1; min-width: 0; background: #060a14; border: 1px solid var(--line, #243049);
      border-radius: 10px; display: flex; align-items: center; justify-content: center;
      overflow: auto; position: relative; padding: 16px;
    }
    .ie-stage canvas {
      max-width: 100%; max-height: 100%; border-radius: 6px;
      box-shadow: 0 16px 46px rgba(0,0,0,.75); background: #0f172a;
    }
    .ie-sec-t { font-size: 10.5px; font-weight: 700; color: var(--blue-ink, #a5b4fc); text-transform: uppercase; letter-spacing: .06em; margin-top: 2px; }
    .ie-fld { display: flex; flex-direction: column; gap: 3px; font-size: 11px; }
    .ie-fld-top { display: flex; justify-content: space-between; color: var(--muted, #94a3b8); }
    .ie-fld-top b { color: var(--blue-ink, #a5b4fc); font-family: "IBM Plex Mono", monospace; }
    .ie-fld input[type="range"] { width: 100%; accent-color: var(--blue, #6366f1); cursor: pointer; margin: 0; }
    .ie-fld select, .ie-fld input[type="text"] {
      width: 100%; background: var(--app, #0B1120); border: 1px solid var(--line, #243049);
      border-radius: 6px; color: var(--ink, #e2e8f0); padding: 5px 7px; font-size: 11.5px; color-scheme: dark;
    }
    .ie-row2 { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
    .ie-layer-row {
      display: flex; align-items: center; gap: 5px; padding: 5px 6px; border-radius: 7px;
      background: var(--field, #0c1427); border: 1px solid var(--line, #243049); font-size: 11px; cursor: pointer;
    }
    .ie-layer-row.sel { border-color: #22d3ee; background: rgba(34,211,238,.12); }
    .ie-layer-name { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: 550; }
    .ie-mini-btn {
      width: 21px; height: 21px; padding: 0; border-radius: 5px; border: 1px solid var(--line, #243049);
      background: var(--panel-2, #18223a); color: var(--muted, #94a3b8); cursor: pointer; font-size: 11px;
      display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;
    }
    .ie-mini-btn:hover { color: #fff; border-color: var(--sel-line, #a5b4fc); }
    .ie-check { display: flex; align-items: center; gap: 6px; font-size: 11.5px; cursor: pointer; }
  `;
  document.head.appendChild(st);
}

function initImageEditor() {
  const root = document.getElementById('pane-imageedit');
  if (!root) return;
  injectImgStyles();

  let docs = [createDocTab('Canvas 1')];
  let currentDocId = docs[0].id;
  let activeTargetDocId = docs[0].id; // Whichever tab has ★ Active receives new 3D renders!
  let customLuts = new Map(); // id -> { title, size, data }
  let tool = 'view'; // 'view' | 'brush' | 'text'
  let brushColor = '#22d3ee';
  let brushSize = 6;

  function getDoc() { return docs.find(d => d.id === currentDocId) || docs[0]; }
  function getTargetDoc() { return docs.find(d => d.id === activeTargetDocId) || docs[0]; }
  function getSelLayer(doc = getDoc()) { return doc.layers.find(l => l.id === doc.selectedLayerId) || null; }

  root.innerHTML = `
    <div class="ie-tabs-bar" data-ie-tabs></div>
    <div class="ie-bar">
      <button type="button" class="ie-btn primary" data-ie="import">+ Add Image Layer</button>
      <button type="button" class="ie-btn" data-ie="rotL" title="Rotate 90° Left">↺ 90°</button>
      <button type="button" class="ie-btn" data-ie="rotR" title="Rotate 90° Right">↻ 90°</button>
      <button type="button" class="ie-btn" data-ie="flipH" title="Flip Horizontal">⇄ Flip H</button>
      <button type="button" class="ie-btn" data-ie="flipV" title="Flip Vertical">⇅ Flip V</button>
      <button type="button" class="ie-btn" data-ie="reset">Reset Adj</button>
      <div style="margin-left:auto;display:flex;gap:6px;align-items:center">
        <select class="ie-btn" data-ie-fmt style="padding:0 8px">
          <option value="image/png">PNG</option>
          <option value="image/jpeg">JPEG</option>
          <option value="image/webp">WebP</option>
        </select>
        <button type="button" class="ie-btn primary" data-ie="export">💾 Export Image</button>
      </div>
    </div>
    <div class="ie-body">
      <div class="ie-side">
        <div class="ie-sec-t">Tools</div>
        <div class="ie-row2">
          <button type="button" class="ie-btn active" data-ietool="view">↖ Move / View</button>
          <button type="button" class="ie-btn" data-ietool="brush">🖌 Brush</button>
          <button type="button" class="ie-btn" data-ietool="text">T Add Text</button>
          <button type="button" class="ie-btn" data-ie="import2">+ Image</button>
        </div>
        <div class="ie-row2">
          <div class="ie-fld"><label>Color</label><input type="color" value="#22d3ee" data-ie-col style="width:100%;height:26px;border:1px solid var(--line);border-radius:6px;background:none;cursor:pointer"></div>
          <div class="ie-fld"><div class="ie-fld-top"><span>Brush Size</span><b data-ie-bsv>6px</b></div><input type="range" min="1" max="48" value="6" data-ie-bs></div>
        </div>

        <div class="ie-sec-t" style="margin-top:4px">Layers (PS Multi-Image)</div>
        <div data-ie-layers style="display:flex;flex-direction:column;gap:5px"></div>

        <div data-ie-layer-props style="display:flex;flex-direction:column;gap:6px;padding-top:4px;border-top:1px solid var(--line,#243049)"></div>
      </div>

      <div class="ie-stage">
        <canvas data-ie-canvas width="1280" height="720"></canvas>
      </div>

      <div class="ie-side">
        <div class="ie-sec-t">LUTs &amp; Import (.cube)</div>
        <div class="ie-fld">
          <select data-ie-lut></select>
        </div>
        <div class="ie-row2">
          <button type="button" class="ie-btn" data-ie-imp-lut style="justify-content:center">+ Import .cube LUT</button>
          <div class="ie-fld"><div class="ie-fld-top"><span>LUT Mix</span><b data-iv="lutStrength">100%</b></div><input type="range" min="0" max="1" step="0.02" value="1" data-ia="lutStrength"></div>
        </div>

        <div class="ie-sec-t" style="margin-top:4px">Color &amp; Tone</div>
        <div class="ie-fld"><div class="ie-fld-top"><span>Exposure</span><b data-iv="exp">0.00</b></div><input type="range" min="-0.8" max="0.8" step="0.02" value="0" data-ia="exp"></div>
        <div class="ie-fld"><div class="ie-fld-top"><span>Contrast</span><b data-iv="con">1.00</b></div><input type="range" min="0.4" max="2.0" step="0.02" value="1" data-ia="con"></div>
        <div class="ie-fld"><div class="ie-fld-top"><span>Highlights</span><b data-iv="highlights">0.00</b></div><input type="range" min="-0.5" max="0.5" step="0.02" value="0" data-ia="highlights"></div>
        <div class="ie-fld"><div class="ie-fld-top"><span>Shadows</span><b data-iv="shadows">0.00</b></div><input type="range" min="-0.5" max="0.5" step="0.02" value="0" data-ia="shadows"></div>
        <div class="ie-fld"><div class="ie-fld-top"><span>Vibrance</span><b data-iv="vib">0.00</b></div><input type="range" min="-0.5" max="0.8" step="0.02" value="0" data-ia="vib"></div>
        <div class="ie-fld"><div class="ie-fld-top"><span>Saturation</span><b data-iv="sat">1.00</b></div><input type="range" min="0" max="2.2" step="0.02" value="1" data-ia="sat"></div>
        <div class="ie-fld"><div class="ie-fld-top"><span>Temperature</span><b data-iv="temp">0</b></div><input type="range" min="-40" max="40" step="1" value="0" data-ia="temp"></div>
        <div class="ie-fld"><div class="ie-fld-top"><span>Tint</span><b data-iv="tint">0</b></div><input type="range" min="-30" max="30" step="1" value="0" data-ia="tint"></div>

        <div class="ie-sec-t" style="margin-top:4px">Effects &amp; Filters</div>
        <div class="ie-fld"><div class="ie-fld-top"><span>Clarity / Sharpen</span><b data-iv="clarity">0.00</b></div><input type="range" min="0" max="1" step="0.02" value="0" data-ia="clarity"></div>
        <div class="ie-fld"><div class="ie-fld-top"><span>Gaussian Blur</span><b data-iv="blur">0px</b></div><input type="range" min="0" max="16" step="0.5" value="0" data-ia="blur"></div>
        <div class="ie-fld"><div class="ie-fld-top"><span>Soft Glow / Bloom</span><b data-iv="glow">0.00</b></div><input type="range" min="0" max="1" step="0.02" value="0" data-ia="glow"></div>
        <div class="ie-fld"><div class="ie-fld-top"><span>Vignette</span><b data-iv="vig">0.00</b></div><input type="range" min="0" max="0.85" step="0.02" value="0" data-ia="vig"></div>
        <div class="ie-fld"><div class="ie-fld-top"><span>Film Grain</span><b data-iv="grain">0.00</b></div><input type="range" min="0" max="0.6" step="0.02" value="0" data-ia="grain"></div>
        <div class="ie-fld"><div class="ie-fld-top"><span>Sepia / Vintage</span><b data-iv="sepia">0.00</b></div><input type="range" min="0" max="1" step="0.02" value="0" data-ia="sepia"></div>
        <label class="ie-check"><input type="checkbox" data-ia-invert style="accent-color:var(--blue)"> Invert Colors</label>
      </div>
    </div>
    <input type="file" data-ie-file accept="image/png,image/jpeg,image/webp" multiple hidden>
    <input type="file" data-ie-lut-file accept=".cube,.CUBE" hidden>
  `;

  const tabsBar = root.querySelector('[data-ie-tabs]');
  const canvas = root.querySelector('[data-ie-canvas]');
  const ctx = canvas.getContext('2d');
  const fileInput = root.querySelector('[data-ie-file]');
  const lutFileInput = root.querySelector('[data-ie-lut-file]');
  const layersEl = root.querySelector('[data-ie-layers]');
  const layerPropsEl = root.querySelector('[data-ie-layer-props]');
  const lutSelect = root.querySelector('[data-ie-lut]');

  function renderTabs() {
    tabsBar.innerHTML = '';
    for (const d of docs) {
      const isCur = d.id === currentDocId;
      const isActiveTarget = d.id === activeTargetDocId;
      const el = document.createElement('div');
      el.className = 'ie-doc-tab' + (isCur ? ' selected' : '');
      el.innerHTML = `
        <button type="button" class="ie-tab-star ${isActiveTarget ? 'active' : ''}" data-star title="${isActiveTarget ? 'Active Target: new 3D renders will be added here' : 'Set as Active Target for new 3D renders'}">★ ${isActiveTarget ? 'Active' : ''}</button>
        <span>${d.name.replace(/</g, '&lt;')} (${d.layers.length})</span>
        ${docs.length > 1 ? '<button type="button" class="ie-mini-btn" data-tclose title="Close tab">×</button>' : ''}
      `;
      el.onclick = e => {
        if (e.target.closest('button')) return;
        currentDocId = d.id;
        syncAllUI();
      };
      el.querySelector('[data-star]').onclick = e => {
        e.stopPropagation();
        activeTargetDocId = d.id;
        renderTabs();
      };
      const tclose = el.querySelector('[data-tclose]');
      if (tclose) tclose.onclick = e => {
        e.stopPropagation();
        docs = docs.filter(x => x.id !== d.id);
        if (currentDocId === d.id) currentDocId = docs[0].id;
        if (activeTargetDocId === d.id) activeTargetDocId = docs[0].id;
        syncAllUI();
      };
      tabsBar.appendChild(el);
    }
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'ie-btn';
    addBtn.style.height = '24px';
    addBtn.textContent = '+ New Tab';
    addBtn.onclick = () => {
      const nd = createDocTab(`Canvas ${docs.length + 1}`);
      docs.push(nd);
      currentDocId = nd.id;
      syncAllUI();
    };
    tabsBar.appendChild(addBtn);
  }

  function renderLutOptions() {
    const doc = getDoc();
    let html = Object.entries(IMG_LUTS).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('');
    if (customLuts.size) {
      html += `<optgroup label="Imported .cube LUTs">` +
        [...customLuts.entries()].map(([id, l]) => `<option value="${id}">🎞 ${l.title.replace(/</g, '&lt;')}</option>`).join('') +
        `</optgroup>`;
    }
    lutSelect.innerHTML = html;
    lutSelect.value = doc.adj.lut || 'neutral';
  }

  function addImageLayerToDoc(doc, img, name) {
    if (doc.layers.length === 0 && img.naturalWidth && img.naturalHeight) {
      doc.width = img.naturalWidth;
      doc.height = img.naturalHeight;
    }
    const layer = {
      id: uid('lyr'),
      name: name || `Image ${doc.layers.length + 1}`,
      kind: 'image',
      visible: true,
      opacity: 1,
      blend: 'source-over',
      x: 0, y: 0, scale: 1, rot: 0,
      img,
    };
    doc.layers.push(layer);
    doc.selectedLayerId = layer.id;
    renderTabs();
    if (doc.id === currentDocId) {
      renderLayersUI();
      redraw();
    }
  }

  function loadBlobIntoDoc(doc, blob, name) {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => addImageLayerToDoc(doc, img, name);
    img.src = url;
  }

  function renderLayersUI() {
    const doc = getDoc();
    layersEl.innerHTML = '';
    if (!doc.layers.length) {
      layersEl.innerHTML = `<div style="color:var(--muted,#94a3b8);font-size:11px;padding:4px 0">No layers yet. Click <b>+ Add Image Layer</b> or save a render from the 3D tab.</div>`;
    } else {
      // Top-most layer displayed first (Photoshop convention)
      for (let idx = doc.layers.length - 1; idx >= 0; idx--) {
        const l = doc.layers[idx];
        const row = document.createElement('div');
        row.className = 'ie-layer-row' + (l.id === doc.selectedLayerId ? ' sel' : '');
        const icon = l.kind === 'image' ? '🖼' : (l.kind === 'text' ? 'T' : '🖌');
        row.innerHTML = `
          <button type="button" class="ie-mini-btn" data-vis title="Show/Hide">${l.visible ? '👁' : '◌'}</button>
          <span class="ie-layer-name">${icon} ${l.name.replace(/</g, '&lt;')}</span>
          <button type="button" class="ie-mini-btn" data-up title="Move Layer Up"${idx === doc.layers.length - 1 ? ' disabled' : ''}>↑</button>
          <button type="button" class="ie-mini-btn" data-dn title="Move Layer Down"${idx === 0 ? ' disabled' : ''}>↓</button>
          <button type="button" class="ie-mini-btn" data-dup title="Duplicate Layer">⧉</button>
          <button type="button" class="ie-mini-btn" data-del title="Delete Layer">×</button>
        `;
        row.onclick = e => {
          if (e.target.closest('button')) return;
          doc.selectedLayerId = l.id;
          renderLayersUI();
        };
        row.querySelector('[data-vis]').onclick = e => { e.stopPropagation(); l.visible = !l.visible; renderLayersUI(); redraw(); };
        row.querySelector('[data-up]').onclick = e => {
          e.stopPropagation();
          if (idx < doc.layers.length - 1) {
            [doc.layers[idx], doc.layers[idx + 1]] = [doc.layers[idx + 1], doc.layers[idx]];
            renderLayersUI(); redraw();
          }
        };
        row.querySelector('[data-dn]').onclick = e => {
          e.stopPropagation();
          if (idx > 0) {
            [doc.layers[idx], doc.layers[idx - 1]] = [doc.layers[idx - 1], doc.layers[idx]];
            renderLayersUI(); redraw();
          }
        };
        row.querySelector('[data-dup]').onclick = e => {
          e.stopPropagation();
          const clone = { ...l, id: uid('lyr'), name: `${l.name} copy`, x: (l.x || 0) + 24, y: (l.y || 0) + 24, strokes: l.strokes ? structuredClone(l.strokes) : undefined };
          doc.layers.splice(idx + 1, 0, clone);
          doc.selectedLayerId = clone.id;
          renderTabs(); renderLayersUI(); redraw();
        };
        row.querySelector('[data-del]').onclick = e => {
          e.stopPropagation();
          doc.layers.splice(idx, 1);
          if (doc.selectedLayerId === l.id) doc.selectedLayerId = doc.layers[doc.layers.length - 1]?.id || null;
          renderTabs(); renderLayersUI(); redraw();
        };
        layersEl.appendChild(row);
      }
    }

    // Selected layer properties (Blend Mode, Opacity, Pos X/Y, Scale, Rotation)
    const sel = getSelLayer(doc);
    if (!sel) { layerPropsEl.innerHTML = ''; return; }
    layerPropsEl.innerHTML = `
      <div class="ie-sec-t">Layer Properties</div>
      <div class="ie-fld"><label>Blend Mode</label>
        <select data-lp="blend">
          ${BLEND_MODES.map(([v, lbl]) => `<option value="${v}" ${sel.blend === v ? 'selected' : ''}>${lbl}</option>`).join('')}
        </select>
      </div>
      <div class="ie-fld"><div class="ie-fld-top"><span>Opacity</span><b data-lpv="opacity">${Math.round((sel.opacity ?? 1) * 100)}%</b></div><input type="range" min="0" max="1" step="0.02" value="${sel.opacity ?? 1}" data-lp="opacity"></div>
      <div class="ie-row2">
        <div class="ie-fld"><div class="ie-fld-top"><span>Pos X</span><b data-lpv="x">${sel.x || 0}px</b></div><input type="range" min="-600" max="600" step="2" value="${sel.x || 0}" data-lp="x"></div>
        <div class="ie-fld"><div class="ie-fld-top"><span>Pos Y</span><b data-lpv="y">${sel.y || 0}px</b></div><input type="range" min="-600" max="600" step="2" value="${sel.y || 0}" data-lp="y"></div>
      </div>
      <div class="ie-row2">
        <div class="ie-fld"><div class="ie-fld-top"><span>Scale</span><b data-lpv="scale">${(sel.scale ?? 1).toFixed(2)}×</b></div><input type="range" min="0.1" max="3" step="0.02" value="${sel.scale ?? 1}" data-lp="scale"></div>
        <div class="ie-fld"><div class="ie-fld-top"><span>Rotate</span><b data-lpv="rot">${sel.rot || 0}°</b></div><input type="range" min="-180" max="180" step="1" value="${sel.rot || 0}" data-lp="rot"></div>
      </div>
    `;
    layerPropsEl.querySelector('[data-lp="blend"]').onchange = e => { sel.blend = e.target.value; redraw(); };
    for (const k of ['opacity', 'x', 'y', 'scale', 'rot']) {
      const inp = layerPropsEl.querySelector(`[data-lp="${k}"]`);
      const lbl = layerPropsEl.querySelector(`[data-lpv="${k}"]`);
      inp.oninput = e => {
        const v = Number(e.target.value);
        sel[k] = v;
        if (lbl) lbl.textContent = k === 'opacity' ? `${Math.round(v * 100)}%` : (k === 'scale' ? `${v.toFixed(2)}×` : (k === 'rot' ? `${v}°` : `${v}px`));
        redraw();
      };
    }
  }

  function syncSliders() {
    const a = getDoc().adj;
    for (const k of ['lutStrength', 'exp', 'con', 'highlights', 'shadows', 'vib', 'sat', 'temp', 'tint', 'clarity', 'blur', 'glow', 'vig', 'grain', 'sepia']) {
      const inp = root.querySelector(`[data-ia="${k}"]`);
      const lbl = root.querySelector(`[data-iv="${k}"]`);
      if (inp) inp.value = a[k] ?? 0;
      if (lbl) {
        if (k === 'lutStrength') lbl.textContent = `${Math.round((a[k] ?? 1) * 100)}%`;
        else if (k === 'blur') lbl.textContent = `${a[k]}px`;
        else if (k === 'temp' || k === 'tint') lbl.textContent = `${a[k]}`;
        else lbl.textContent = Number(a[k] ?? 0).toFixed(2);
      }
    }
    root.querySelector('[data-ia-invert]').checked = !!a.invert;
    renderLutOptions();
  }

  function syncAllUI() {
    renderTabs();
    renderLayersUI();
    syncSliders();
    redraw();
  }

  function redraw() {
    const doc = getDoc();
    const a = doc.adj;
    const w = a.rot % 180 !== 0 ? doc.height : doc.width;
    const h = a.rot % 180 !== 0 ? doc.width : doc.height;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }

    ctx.save();
    ctx.fillStyle = '#0b1120';
    ctx.fillRect(0, 0, w, h);

    if (!doc.layers.length) {
      ctx.fillStyle = '#64748b';
      ctx.font = '600 18px "IBM Plex Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Click "+ Add Image Layer" or save a Render Photo / 4K Render from the 3D tab', w / 2, h / 2);
      ctx.restore();
      return;
    }

    const br = Math.max(0.15, 1 + a.exp + a.highlights * 0.25 + a.shadows * 0.25);
    const ct = Math.max(0.2, a.con + a.clarity * 0.35);
    const sat = Math.max(0, a.sat + a.vib * 0.6);
    const sep = Math.min(1, (a.sepia || 0) + (a.temp > 0 ? a.temp / 70 : 0));
    const filterStr = `brightness(${br.toFixed(2)}) contrast(${ct.toFixed(2)}) saturate(${sat.toFixed(2)}) hue-rotate(${(a.tint * 1.2).toFixed(1)}deg) sepia(${sep.toFixed(2)})${a.blur > 0 ? ` blur(${a.blur}px)` : ''}${a.invert ? ' invert(1)' : ''}`;

    ctx.translate(w / 2, h / 2);
    ctx.rotate((a.rot * Math.PI) / 180);
    ctx.scale(a.flipH ? -1 : 1, a.flipV ? -1 : 1);

    for (const l of doc.layers) {
      if (!l.visible) continue;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, l.opacity ?? 1));
      ctx.globalCompositeOperation = l.blend || 'source-over';
      ctx.filter = filterStr;
      ctx.translate(l.x || 0, l.y || 0);
      ctx.rotate(((l.rot || 0) * Math.PI) / 180);
      const sc = l.scale ?? 1;
      ctx.scale(sc, sc);

      if (l.kind === 'image' && l.img) {
        const iw = l.img.naturalWidth || w;
        const ih = l.img.naturalHeight || h;
        ctx.drawImage(l.img, -iw / 2, -ih / 2, iw, ih);
      } else if (l.kind === 'brush' && l.strokes) {
        ctx.filter = 'none';
        for (const s of l.strokes) {
          if (s.pts.length < 2) continue;
          ctx.strokeStyle = s.color;
          ctx.lineWidth = s.size;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(s.pts[0][0] - w / 2, s.pts[0][1] - h / 2);
          for (let i = 1; i < s.pts.length; i++) ctx.lineTo(s.pts[i][0] - w / 2, s.pts[i][1] - h / 2);
          ctx.stroke();
        }
      } else if (l.kind === 'text') {
        ctx.filter = 'none';
        ctx.fillStyle = l.color || '#ffffff';
        ctx.font = `700 ${l.size || 36}px "IBM Plex Sans", sans-serif`;
        ctx.textAlign = 'center';
        ctx.shadowColor = 'rgba(0,0,0,0.65)';
        ctx.shadowBlur = 10;
        ctx.fillText(l.text || 'Text', 0, 0);
      }
      ctx.restore();
    }
    ctx.restore();

    // Cool temperature tint
    if (a.temp < -2) {
      ctx.save();
      ctx.globalCompositeOperation = 'soft-light';
      ctx.fillStyle = `rgba(56,189,248,${Math.min(0.35, Math.abs(a.temp) / 110).toFixed(3)})`;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    // Soft Glow / Bloom effect
    if (a.glow > 0.02) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.55, a.glow * 0.55);
      ctx.globalCompositeOperation = 'screen';
      ctx.filter = `blur(${Math.round(8 + a.glow * 18)}px) brightness(1.15)`;
      ctx.drawImage(canvas, 0, 0);
      ctx.restore();
    }

    // Imported .cube 3D LUT pass
    if (customLuts.has(a.lut)) {
      applyCubeLutToContext(ctx, w, h, customLuts.get(a.lut), a.lutStrength ?? 1);
    }

    // Vignette
    if (a.vig > 0.01) {
      const rg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.72);
      rg.addColorStop(0, 'rgba(0,0,0,0)');
      rg.addColorStop(1, `rgba(0,0,0,${Math.min(0.85, a.vig)})`);
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, w, h);
    }

    // Film Grain
    if (a.grain > 0.02) {
      ctx.save();
      ctx.globalAlpha = a.grain * 0.25;
      for (let i = 0; i < 650; i++) {
        ctx.fillStyle = i % 2 ? '#ffffff' : '#000000';
        ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      }
      ctx.restore();
    }
  }

  // Canvas interactions (Brush & Text layers)
  let drawingStroke = null;
  function canvasXY(e) {
    const r = canvas.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * canvas.width, ((e.clientY - r.top) / r.height) * canvas.height];
  }
  canvas.addEventListener('pointerdown', e => {
    const doc = getDoc();
    const [x, y] = canvasXY(e);
    if (tool === 'brush') {
      let bLayer = getSelLayer(doc);
      if (!bLayer || bLayer.kind !== 'brush') {
        bLayer = { id: uid('lyr'), name: `Brush ${doc.layers.length + 1}`, kind: 'brush', visible: true, opacity: 1, blend: 'source-over', x: 0, y: 0, scale: 1, rot: 0, strokes: [] };
        doc.layers.push(bLayer);
        doc.selectedLayerId = bLayer.id;
        renderTabs(); renderLayersUI();
      }
      drawingStroke = { color: brushColor, size: brushSize * (canvas.width / 800), pts: [[x, y]] };
      bLayer.strokes.push(drawingStroke);
      canvas.setPointerCapture?.(e.pointerId);
    } else if (tool === 'text') {
      const txt = window.prompt('Enter text layer content:', 'Road Agent Presentation');
      if (txt && txt.trim()) {
        const tLayer = {
          id: uid('lyr'), name: txt.trim().slice(0, 22), kind: 'text', visible: true, opacity: 1, blend: 'source-over',
          x: Math.round(x - canvas.width / 2), y: Math.round(y - canvas.height / 2), scale: 1, rot: 0,
          text: txt.trim(), color: brushColor, size: Math.max(24, Math.round(canvas.width * 0.036)),
        };
        doc.layers.push(tLayer);
        doc.selectedLayerId = tLayer.id;
        renderTabs(); renderLayersUI(); redraw();
      }
    }
  });
  canvas.addEventListener('pointermove', e => {
    if (!drawingStroke) return;
    drawingStroke.pts.push(canvasXY(e));
    redraw();
  });
  canvas.addEventListener('pointerup', () => { drawingStroke = null; });

  // Wire controls
  const triggerImport = () => fileInput.click();
  root.querySelector('[data-ie="import"]').onclick = triggerImport;
  root.querySelector('[data-ie="import2"]').onclick = triggerImport;
  fileInput.onchange = e => {
    const files = [...(e.target.files || [])];
    fileInput.value = '';
    const doc = getDoc();
    for (const f of files) loadBlobIntoDoc(doc, f, f.name);
  };

  root.querySelector('[data-ie-imp-lut]').onclick = () => lutFileInput.click();
  lutFileInput.onchange = async e => {
    const f = e.target.files?.[0];
    lutFileInput.value = '';
    if (!f) return;
    const parsed = parseCubeLut(await f.text(), f.name.replace(/\.cube$/i, ''));
    if (!parsed) { alert('Could not parse .cube LUT file (requires valid LUT_3D_SIZE).'); return; }
    const id = uid('lut');
    customLuts.set(id, parsed);
    getDoc().adj.lut = id;
    renderLutOptions();
    redraw();
  };

  lutSelect.onchange = e => {
    const doc = getDoc();
    const val = e.target.value;
    doc.adj.lut = val;
    if (IMG_LUTS[val]) {
      const p = IMG_LUTS[val];
      Object.assign(doc.adj, { exp: p.exp, con: p.con, sat: p.sat, vib: p.vib, temp: p.temp, tint: p.tint, vig: p.vig, sepia: p.sepia });
      syncSliders();
    }
    redraw();
  };

  root.querySelector('[data-ie="rotL"]').onclick = () => { getDoc().adj.rot = (getDoc().adj.rot + 270) % 360; redraw(); };
  root.querySelector('[data-ie="rotR"]').onclick = () => { getDoc().adj.rot = (getDoc().adj.rot + 90) % 360; redraw(); };
  root.querySelector('[data-ie="flipH"]').onclick = () => { getDoc().adj.flipH = !getDoc().adj.flipH; redraw(); };
  root.querySelector('[data-ie="flipV"]').onclick = () => { getDoc().adj.flipV = !getDoc().adj.flipV; redraw(); };
  root.querySelector('[data-ie="reset"]').onclick = () => { getDoc().adj = defaultAdj(); syncSliders(); redraw(); };
  root.querySelectorAll('[data-ietool]').forEach(b => b.onclick = () => {
    tool = b.dataset.ietool;
    root.querySelectorAll('[data-ietool]').forEach(x => x.classList.toggle('active', x === b));
  });
  root.querySelector('[data-ie-col]').oninput = e => { brushColor = e.target.value; };
  root.querySelector('[data-ie-bs]').oninput = e => { brushSize = Number(e.target.value); root.querySelector('[data-ie-bsv]').textContent = `${brushSize}px`; };

  root.querySelectorAll('[data-ia]').forEach(inp => {
    const k = inp.dataset.ia;
    const lbl = root.querySelector(`[data-iv="${k}"]`);
    inp.oninput = e => {
      const v = Number(e.target.value);
      getDoc().adj[k] = v;
      if (lbl) {
        if (k === 'lutStrength') lbl.textContent = `${Math.round(v * 100)}%`;
        else if (k === 'blur') lbl.textContent = `${v}px`;
        else if (k === 'temp' || k === 'tint') lbl.textContent = `${v}`;
        else lbl.textContent = v.toFixed(2);
      }
      redraw();
    };
  });
  root.querySelector('[data-ia-invert]').onchange = e => { getDoc().adj.invert = e.target.checked; redraw(); };

  root.querySelector('[data-ie="export"]').onclick = () => {
    const fmt = root.querySelector('[data-ie-fmt]').value || 'image/png';
    const ext = fmt === 'image/jpeg' ? 'jpg' : (fmt === 'image/webp' ? 'webp' : 'png');
    canvas.toBlob(async blob => {
      if (!blob) return;
      const base = getDoc().name.replace(/[^a-z0-9_-]+/gi, '_');
      await saveBlobToPc(blob, `${base}_edited.${ext}`, { [fmt]: [`.${ext}`] });
    }, fmt, 0.94);
  };

  // Auto-receive newly saved Render Photo / 4K Render images into the ★ Active tab!
  window.addEventListener('rta-image-edit-add', e => {
    const item = e.detail?.item;
    if (item?.blob) {
      loadBlobIntoDoc(getTargetDoc(), item.blob, item.name || 'Rendered Image');
    }
  });

  // Load any previously saved system images on initial load
  listMediaItems('system_images').then(items => {
    if (items.length && docs[0].layers.length === 0) {
      for (const it of items.slice(0, 4).reverse()) {
        if (it.blob) loadBlobIntoDoc(docs[0], it.blob, it.name);
      }
    }
  }).catch(() => {});

  syncAllUI();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initImageEditor);
else initImageEditor();
