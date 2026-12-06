// Image Edit Tab for Road Texture Agent
// Features: Import / System renders, Layers, Brush & Text tools, Crop/Rotate/Flip,
// Pro Tone & Color Adjustments, Look Presets, Undo/Redo, and Export to PC or System.

import { saveMediaItem, listMediaItems, saveBlobToPc } from './media-store.js';

const IMG_PRESETS = {
  neutral:  { label: 'Neutral',          exp: 0,    con: 1,    sat: 1,    temp: 0,   tint: 0,  blur: 0, vig: 0 },
  archviz:  { label: 'ArchViz Bright',   exp: 0.10, con: 1.08, sat: 1.12, temp: 8,   tint: 0,  blur: 0, vig: 0.10 },
  golden:   { label: 'Warm Golden Hour', exp: 0.08, con: 1.12, sat: 1.24, temp: 24,  tint: 4,  blur: 0, vig: 0.18 },
  daylight: { label: 'Crisp Daylight',   exp: 0.04, con: 1.14, sat: 1.06, temp: -6,  tint: 0,  blur: 0, vig: 0.06 },
  dusk:     { label: 'Moody Dusk',       exp: -0.08,con: 1.22, sat: 0.92, temp: -18, tint: 8,  blur: 0, vig: 0.30 },
  bw:       { label: 'Architectural B&W',exp: 0.04, con: 1.32, sat: 0,    temp: 0,   tint: 0,  blur: 0, vig: 0.25 },
};

function defaultAdj() {
  return { preset: 'neutral', exp: 0, con: 1, sat: 1, temp: 0, tint: 0, blur: 0, vig: 0, rot: 0, flipH: false, flipV: false };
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
    .ie-bar {
      height: 38px; flex-shrink: 0; padding: 0 10px; gap: 6px;
      display: flex; align-items: center; flex-wrap: nowrap;
      background: linear-gradient(180deg, rgba(24,34,58,.96), rgba(17,26,46,.96));
      border-bottom: 1px solid var(--line, #243049);
    }
    .ie-btn {
      height: 27px; padding: 0 10px; border-radius: 6px; border: 1px solid var(--line, #243049);
      background: var(--panel-2, #18223a); color: var(--ink, #e2e8f0); font-size: 11.5px; font-weight: 550;
      cursor: pointer; display: inline-flex; align-items: center; gap: 5px;
    }
    .ie-btn:hover { border-color: var(--sel-line, #a5b4fc); background: var(--sel-bg, rgba(129,140,248,.20)); }
    .ie-btn.active, .ie-btn.primary { background: var(--grad-btn, linear-gradient(135deg,#4f46e5,#0e7490)); border-color: transparent; color: #fff; }
    .ie-body {
      flex: 1; min-height: 0; display: flex; gap: 6px; padding: 6px; overflow: hidden;
    }
    .ie-side {
      width: 268px; flex-shrink: 0; display: flex; flex-direction: column; gap: 8px;
      background: linear-gradient(180deg, rgba(24,34,58,.9), rgba(17,26,46,.95));
      border: 1px solid var(--line, #243049); border-radius: 10px; padding: 10px; overflow-y: auto;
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
    .ie-sec-t { font-size: 11px; font-weight: 650; color: var(--blue-ink, #a5b4fc); text-transform: uppercase; letter-spacing: .06em; margin-top: 2px; }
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
      display: flex; align-items: center; justify-content: space-between; gap: 6px;
      padding: 6px 8px; border-radius: 7px; background: var(--field, #0c1427);
      border: 1px solid var(--line, #243049); font-size: 11.5px;
    }
  `;
  document.head.appendChild(st);
}

function initImageEditor() {
  const root = document.getElementById('pane-imageedit');
  if (!root) return;
  injectImgStyles();

  let baseImg = null;
  let imgName = 'Untitled Image';
  let adj = defaultAdj();
  let tool = 'view'; // 'view' | 'brush' | 'text'
  let brushColor = '#22d3ee';
  let brushSize = 6;
  let strokes = []; // { color, size, pts:[[x,y]...] }
  let texts = [];   // { text, x, y, color, size }
  let history = [];
  let histIdx = -1;

  root.innerHTML = `
    <div class="ie-bar">
      <button type="button" class="ie-btn primary" data-ie="import">+ Import Image</button>
      <button type="button" class="ie-btn" data-ie="rotL" title="Rotate 90° Left">↺ 90°</button>
      <button type="button" class="ie-btn" data-ie="rotR" title="Rotate 90° Right">↻ 90°</button>
      <button type="button" class="ie-btn" data-ie="flipH" title="Flip Horizontal">⇄ Flip H</button>
      <button type="button" class="ie-btn" data-ie="flipV" title="Flip Vertical">⇅ Flip V</button>
      <button type="button" class="ie-btn" data-ie="undo">↩ Undo</button>
      <button type="button" class="ie-btn" data-ie="reset">Reset</button>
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
          <button type="button" class="ie-btn active" data-ietool="view">↖ View</button>
          <button type="button" class="ie-btn" data-ietool="brush">🖌 Brush</button>
          <button type="button" class="ie-btn" data-ietool="text">T Text</button>
          <button type="button" class="ie-btn" data-ie="clearAnn">Clear Draw</button>
        </div>
        <div class="ie-row2">
          <div class="ie-fld"><label>Color</label><input type="color" value="#22d3ee" data-ie-col style="width:100%;height:28px;border:1px solid var(--line);border-radius:6px;background:none;cursor:pointer"></div>
          <div class="ie-fld"><div class="ie-fld-top"><span>Brush Size</span><b data-ie-bsv>6px</b></div><input type="range" min="1" max="40" value="6" data-ie-bs></div>
        </div>
        <div class="ie-sec-t" style="margin-top:6px">Layers</div>
        <div data-ie-layers style="display:flex;flex-direction:column;gap:5px"></div>
      </div>

      <div class="ie-stage">
        <canvas data-ie-canvas width="1280" height="720"></canvas>
      </div>

      <div class="ie-side">
        <div class="ie-sec-t">Look Presets</div>
        <div class="ie-fld">
          <select data-ie-preset>
            ${Object.entries(IMG_PRESETS).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('')}
          </select>
        </div>
        <div class="ie-sec-t" style="margin-top:4px">Color &amp; Tone</div>
        <div class="ie-fld"><div class="ie-fld-top"><span>Exposure</span><b data-iv="exp">0.00</b></div><input type="range" min="-0.8" max="0.8" step="0.02" value="0" data-ia="exp"></div>
        <div class="ie-fld"><div class="ie-fld-top"><span>Contrast</span><b data-iv="con">1.00</b></div><input type="range" min="0.4" max="2.0" step="0.02" value="1" data-ia="con"></div>
        <div class="ie-fld"><div class="ie-fld-top"><span>Saturation</span><b data-iv="sat">1.00</b></div><input type="range" min="0" max="2.2" step="0.02" value="1" data-ia="sat"></div>
        <div class="ie-fld"><div class="ie-fld-top"><span>Temperature</span><b data-iv="temp">0</b></div><input type="range" min="-40" max="40" step="1" value="0" data-ia="temp"></div>
        <div class="ie-fld"><div class="ie-fld-top"><span>Tint</span><b data-iv="tint">0</b></div><input type="range" min="-30" max="30" step="1" value="0" data-ia="tint"></div>
        <div class="ie-fld"><div class="ie-fld-top"><span>Blur</span><b data-iv="blur">0px</b></div><input type="range" min="0" max="16" step="0.5" value="0" data-ia="blur"></div>
        <div class="ie-fld"><div class="ie-fld-top"><span>Vignette</span><b data-iv="vig">0.00</b></div><input type="range" min="0" max="0.8" step="0.02" value="0" data-ia="vig"></div>
      </div>
    </div>
    <input type="file" data-ie-file accept="image/png,image/jpeg,image/webp" hidden>
  `;

  const canvas = root.querySelector('[data-ie-canvas]');
  const ctx = canvas.getContext('2d');
  const fileInput = root.querySelector('[data-ie-file]');
  const layersEl = root.querySelector('[data-ie-layers]');

  function pushHistory() {
    history = history.slice(0, histIdx + 1);
    history.push({ adj: structuredClone(adj), strokes: structuredClone(strokes), texts: structuredClone(texts) });
    histIdx = history.length - 1;
  }

  function renderLayers() {
    layersEl.innerHTML = `
      <div class="ie-layer-row"><span>🖼 ${baseImg ? imgName.replace(/</g, '&lt;') : 'Empty Canvas'}</span><span style="color:#67e8f9">Base</span></div>
      ${strokes.length ? `<div class="ie-layer-row"><span>🖌 Brush Strokes (${strokes.length})</span><span style="color:#a5b4fc">FX</span></div>` : ''}
      ${texts.map((t, i) => `<div class="ie-layer-row"><span>T ${t.text.replace(/</g, '&lt;')}</span><button type="button" class="ve-p-close" data-rm-txt="${i}">×</button></div>`).join('')}
    `;
    layersEl.querySelectorAll('[data-rm-txt]').forEach(b => b.onclick = () => {
      texts.splice(Number(b.dataset.rmTxt), 1);
      pushHistory();
      redraw();
    });
  }

  function syncSliders() {
    for (const k of ['exp', 'con', 'sat', 'temp', 'tint', 'blur', 'vig']) {
      const inp = root.querySelector(`[data-ia="${k}"]`);
      const lbl = root.querySelector(`[data-iv="${k}"]`);
      if (inp) inp.value = adj[k];
      if (lbl) lbl.textContent = k === 'blur' ? `${adj[k]}px` : (k === 'temp' || k === 'tint' ? `${adj[k]}` : Number(adj[k]).toFixed(2));
    }
    root.querySelector('[data-ie-preset]').value = adj.preset || 'neutral';
  }

  function redraw() {
    const w = baseImg ? (adj.rot % 180 !== 0 ? baseImg.naturalHeight : baseImg.naturalWidth) : 1280;
    const h = baseImg ? (adj.rot % 180 !== 0 ? baseImg.naturalWidth : baseImg.naturalHeight) : 720;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }

    ctx.save();
    ctx.fillStyle = '#0b1120';
    ctx.fillRect(0, 0, w, h);

    if (!baseImg) {
      ctx.fillStyle = '#64748b';
      ctx.font = '600 20px "IBM Plex Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Click "+ Import Image" to open a photo or 3D render', w / 2, h / 2);
      ctx.restore();
      renderLayers();
      return;
    }

    const br = Math.max(0.2, 1 + adj.exp);
    const sepia = adj.temp > 0 ? Math.min(0.6, adj.temp / 60) : 0;
    ctx.filter = `brightness(${br.toFixed(2)}) contrast(${adj.con.toFixed(2)}) saturate(${adj.sat.toFixed(2)}) hue-rotate(${(adj.tint * 1.2).toFixed(1)}deg) sepia(${sepia.toFixed(2)})${adj.blur > 0 ? ` blur(${adj.blur}px)` : ''}`;
    ctx.translate(w / 2, h / 2);
    ctx.rotate((adj.rot * Math.PI) / 180);
    ctx.scale(adj.flipH ? -1 : 1, adj.flipV ? -1 : 1);
    ctx.drawImage(baseImg, -baseImg.naturalWidth / 2, -baseImg.naturalHeight / 2);
    ctx.restore();

    if (adj.vig > 0.01) {
      const rg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.72);
      rg.addColorStop(0, 'rgba(0,0,0,0)');
      rg.addColorStop(1, `rgba(0,0,0,${Math.min(0.85, adj.vig)})`);
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, w, h);
    }

    // Brush strokes
    for (const s of strokes) {
      if (s.pts.length < 2) continue;
      ctx.save();
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.size;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(s.pts[0][0], s.pts[0][1]);
      for (let i = 1; i < s.pts.length; i++) ctx.lineTo(s.pts[i][0], s.pts[i][1]);
      ctx.stroke();
      ctx.restore();
    }

    // Text annotations
    for (const t of texts) {
      ctx.save();
      ctx.fillStyle = t.color;
      ctx.font = `700 ${t.size}px "IBM Plex Sans", sans-serif`;
      ctx.shadowColor = 'rgba(0,0,0,0.65)';
      ctx.shadowBlur = 8;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }
    renderLayers();
  }

  // Canvas interactions (Brush & Text)
  let drawing = null;
  function canvasXY(e) {
    const r = canvas.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * canvas.width, ((e.clientY - r.top) / r.height) * canvas.height];
  }
  canvas.addEventListener('pointerdown', e => {
    const [x, y] = canvasXY(e);
    if (tool === 'brush') {
      drawing = { color: brushColor, size: brushSize * (canvas.width / 800), pts: [[x, y]] };
      strokes.push(drawing);
      canvas.setPointerCapture?.(e.pointerId);
    } else if (tool === 'text') {
      const txt = window.prompt('Enter annotation text:', 'Road Agent');
      if (txt && txt.trim()) {
        texts.push({ text: txt.trim(), x, y, color: brushColor, size: Math.max(22, Math.round(canvas.width * 0.032)) });
        pushHistory();
        redraw();
      }
    }
  });
  canvas.addEventListener('pointermove', e => {
    if (!drawing) return;
    drawing.pts.push(canvasXY(e));
    redraw();
  });
  canvas.addEventListener('pointerup', () => {
    if (drawing) { drawing = null; pushHistory(); }
  });

  // Wire controls
  root.querySelector('[data-ie="import"]').onclick = () => fileInput.click();
  fileInput.onchange = e => {
    const f = e.target.files?.[0];
    fileInput.value = '';
    if (!f) return;
    imgName = f.name;
    const img = new Image();
    img.onload = () => { baseImg = img; adj = defaultAdj(); strokes = []; texts = []; pushHistory(); syncSliders(); redraw(); };
    img.src = URL.createObjectURL(f);
  };
  root.querySelector('[data-ie="rotL"]').onclick = () => { adj.rot = (adj.rot + 270) % 360; pushHistory(); redraw(); };
  root.querySelector('[data-ie="rotR"]').onclick = () => { adj.rot = (adj.rot + 90) % 360; pushHistory(); redraw(); };
  root.querySelector('[data-ie="flipH"]').onclick = () => { adj.flipH = !adj.flipH; pushHistory(); redraw(); };
  root.querySelector('[data-ie="flipV"]').onclick = () => { adj.flipV = !adj.flipV; pushHistory(); redraw(); };
  root.querySelector('[data-ie="undo"]').onclick = () => {
    if (histIdx > 0) {
      histIdx--;
      const h = history[histIdx];
      adj = structuredClone(h.adj);
      strokes = structuredClone(h.strokes);
      texts = structuredClone(h.texts);
      syncSliders();
      redraw();
    }
  };
  root.querySelector('[data-ie="reset"]').onclick = () => { adj = defaultAdj(); strokes = []; texts = []; pushHistory(); syncSliders(); redraw(); };
  root.querySelector('[data-ie="clearAnn"]').onclick = () => { strokes = []; texts = []; pushHistory(); redraw(); };
  root.querySelectorAll('[data-ietool]').forEach(b => b.onclick = () => {
    tool = b.dataset.ietool;
    root.querySelectorAll('[data-ietool]').forEach(x => x.classList.toggle('active', x === b));
  });
  root.querySelector('[data-ie-col]').oninput = e => { brushColor = e.target.value; };
  root.querySelector('[data-ie-bs]').oninput = e => { brushSize = Number(e.target.value); root.querySelector('[data-ie-bsv]').textContent = `${brushSize}px`; };
  root.querySelector('[data-ie-preset]').onchange = e => {
    const p = IMG_PRESETS[e.target.value];
    if (!p) return;
    adj = { ...adj, preset: e.target.value, exp: p.exp, con: p.con, sat: p.sat, temp: p.temp, tint: p.tint, blur: p.blur, vig: p.vig };
    pushHistory(); syncSliders(); redraw();
  };
  root.querySelectorAll('[data-ia]').forEach(inp => inp.oninput = e => {
    adj[inp.dataset.ia] = Number(e.target.value);
    syncSliders(); redraw();
  });
  root.querySelector('[data-ie="export"]').onclick = () => {
    const fmt = root.querySelector('[data-ie-fmt]').value || 'image/png';
    const ext = fmt === 'image/jpeg' ? 'jpg' : (fmt === 'image/webp' ? 'webp' : 'png');
    canvas.toBlob(async blob => {
      if (!blob) return;
      const base = imgName.replace(/\.[^.]+$/, '').replace(/[^a-z0-9_-]+/gi, '_');
      await saveBlobToPc(blob, `${base}_edited.${ext}`, { [fmt]: [`.${ext}`] });
    }, fmt, 0.94);
  };

  pushHistory();
  syncSliders();
  redraw();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initImageEditor);
else initImageEditor();
