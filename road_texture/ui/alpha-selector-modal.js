// Interactive Alpha Mask Selector Modal
// Opens from the Alpha mask in the Generate tab to pick specific Streets (Main Roads / Local Roads by exact map name)
// and/or Islands directly from the layer tree or interactively on the Alpha / Satellite map viewport.

const CSS_ID = 'rta-alpha-selector-css';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function injectStyles() {
  if (document.getElementById(CSS_ID)) return;
  const st = document.createElement('style');
  st.id = CSS_ID;
  st.textContent = `
    #rtaAlphaSelectorModal{position:fixed;inset:18px;z-index:280;background:#0e141d;color:#e5edf5;border:1px solid #35506b;border-radius:12px;box-shadow:0 24px 84px rgba(0,0,0,.82);display:flex;flex-direction:column;overflow:hidden;font-family:Inter,system-ui,-apple-system,sans-serif;font-size:12px}
    .asm-hdr{display:flex;align-items:center;gap:10px;padding:10px 14px;background:linear-gradient(180deg,#182230,#121a24);border-bottom:1px solid #283b4f;flex-shrink:0;flex-wrap:wrap}
    .asm-title{display:flex;align-items:center;gap:8px;font-weight:700;font-size:13.5px;color:#fff}
    .asm-badge{font-size:10.5px;font-weight:700;padding:2px 8px;border-radius:999px;background:rgba(56,189,248,.16);color:#7dd3fc;border:1px solid rgba(56,189,248,.35)}
    .asm-seg{display:inline-flex;background:#0a0f16;border:1px solid #2d4257;border-radius:7px;padding:2px;gap:2px}
    .asm-seg button{cursor:pointer;border:none;background:transparent;color:#93adc7;font:inherit;font-size:11.5px;font-weight:600;padding:4px 10px;border-radius:5px}
    .asm-seg button.on{background:#2563eb;color:#fff}
    .asm-seg button:disabled{opacity:.4;cursor:not-allowed}
    .asm-hdr-right{margin-left:auto;display:flex;align-items:center;gap:7px}
    .asm-btn{cursor:pointer;background:#1f3042;color:#e5edf5;border:1px solid #3c5875;border-radius:6px;padding:5px 10px;font-size:11.5px;font-weight:600}
    .asm-btn:hover{background:#2a4158}
    .asm-btn.save{background:linear-gradient(180deg,#059669,#047857);border-color:#34d399;color:#fff}
    .asm-btn.save:hover{background:linear-gradient(180deg,#10b981,#059669)}
    .asm-btn:disabled{opacity:.5;cursor:wait}
    .asm-body{flex:1;min-height:0;display:grid;grid-template-columns:300px minmax(0,1fr);overflow:hidden}
    .asm-side{display:flex;flex-direction:column;background:#111822;border-right:1px solid #24364a;min-height:0}
    .asm-search{padding:9px 10px;border-bottom:1px solid #223244;display:flex;flex-direction:column;gap:6px}
    .asm-search input{width:100%;background:#0a0f16;color:#e5edf5;border:1px solid #2f455c;border-radius:6px;padding:6px 9px;font-size:11.5px;outline:none}
    .asm-search input:focus{border-color:#38bdf8}
    .asm-bulk{display:flex;align-items:center;gap:6px;font-size:11px;color:#93adc7}
    .asm-bulk button{cursor:pointer;background:#192636;color:#cde0f2;border:1px solid #30475e;border-radius:5px;padding:3px 7px;font-size:10.5px;font-weight:600}
    .asm-bulk button:hover{background:#24384e}
    .asm-tree{flex:1;overflow-y:auto;padding:8px}
    .asm-cat{margin-bottom:8px;border:1px solid #223244;border-radius:8px;background:#0d131c;overflow:hidden}
    .asm-cat-h{display:flex;align-items:center;gap:7px;padding:7px 9px;background:#15202e;cursor:pointer;font-weight:700;font-size:11.5px;color:#e2edf8;user-select:none}
    .asm-cat-h small{margin-left:auto;color:#7d98b3;font-weight:600}
    .asm-sub{border-top:1px solid #1d2b3b}
    .asm-sub-h{display:flex;align-items:center;gap:6px;padding:5px 10px;background:#101926;font-weight:700;font-size:11px;color:#7dd3fc;user-select:none;cursor:pointer}
    .asm-sub-h small{margin-left:auto;color:#6d89a5}
    .asm-list{max-height:240px;overflow-y:auto;padding:3px 4px}
    .asm-item{display:flex;align-items:center;gap:6px;padding:4px 7px;border-radius:5px;cursor:pointer;font-size:11.5px;color:#d6e4f2}
    .asm-item:hover,.asm-item.hov{background:#1c2d40}
    .asm-item.off{color:#6f869e}
    .asm-dot{width:8px;height:8px;border-radius:50%;flex-shrink:0}
    .asm-item-name{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .asm-item-meta{font-size:10px;color:#7993ad;flex-shrink:0}
    .asm-vp{position:relative;background:#080c12;overflow:hidden;cursor:grab}
    .asm-vp.panning{cursor:grabbing}
    .asm-vp canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
    .asm-tip{position:absolute;pointer-events:none;z-index:5;background:rgba(10,16,24,.94);color:#fff;border:1px solid #38bdf8;border-radius:6px;padding:4px 8px;font-size:11px;font-weight:600;white-space:nowrap;box-shadow:0 6px 18px rgba(0,0,0,.5)}
    .asm-foot{display:flex;align-items:center;gap:10px;padding:7px 14px;background:#0c121a;border-top:1px solid #223244;font-size:11px;color:#8fa6bd;flex-shrink:0}
  `;
  document.head.appendChild(st);
}

function pointSegDistSq(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-10) return (px - x1) ** 2 + (py - y1) ** 2;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  const cx = x1 + t * dx, cy = y1 + t * dy;
  return (px - cx) ** 2 + (py - cy) ** 2;
}

function pointInPoly(px, py, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1];
    const xj = poly[j][0], yj = poly[j][1];
    if (((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / ((yj - yi) || 1e-9) + xi)) {
      inside = !inside;
    }
  }
  return inside;
}

export async function openAlphaSelectorModal({ mask, coords, mode = 'whole_map', mpp = 0.25, onSaved } = {}) {
  if (!mask?.id) return;
  injectStyles();
  document.getElementById('rtaAlphaSelectorModal')?.remove();

  const modal = document.createElement('div');
  modal.id = 'rtaAlphaSelectorModal';
  const modeTitle = mode === 'roads_only' ? 'Select Roads'
    : mode === 'islands_only' ? 'Select Islands'
    : 'Select Roads & Islands';
  const modeBadge = mode === 'roads_only' ? 'Roads Only'
    : mode === 'islands_only' ? 'Islands Only'
    : mode === 'roads_islands' ? 'Roads & Islands'
    : 'Whole Map';

  modal.innerHTML = `
    <div class="asm-hdr">
      <div class="asm-title">🗺️ ${esc(modeTitle)} <span class="asm-badge">${esc(modeBadge)}</span></div>
      <div class="asm-seg" data-view-seg>
        <button type="button" data-view="alpha" class="on">Alpha</button>
        <button type="button" data-view="satellite" disabled>Satellite</button>
      </div>
      <div class="asm-seg">
        <button type="button" data-zoom="out">−</button>
        <button type="button" data-zoom="fit">Fit</button>
        <button type="button" data-zoom="in">+</button>
      </div>
      <div class="asm-hdr-right">
        <button type="button" class="asm-btn save" data-save disabled>✓ Done &amp; Save</button>
        <button type="button" class="asm-btn" data-close>✕ Cancel</button>
      </div>
    </div>
    <div class="asm-body">
      <aside class="asm-side">
        <div class="asm-search">
          <input type="text" data-filter placeholder="Search road name or island #…">
          <div class="asm-bulk">
            <button type="button" data-all>Select All</button>
            <button type="button" data-none>Clear All</button>
            <span data-count style="margin-left:auto">Loading…</span>
          </div>
        </div>
        <div class="asm-tree" data-tree>
          <div style="padding:18px;text-align:center;color:#7d98b3">Analyzing map roads &amp; islands…</div>
        </div>
      </aside>
      <div class="asm-vp" data-vp>
        <canvas data-cvs></canvas>
        <div class="asm-tip" data-tip hidden></div>
      </div>
    </div>
    <div class="asm-foot">
      <span data-status>Click any road or island in the layer list or directly on the map to toggle it. Drag to pan · Scroll to zoom.</span>
    </div>
  `;
  document.body.appendChild(modal);

  const $ = sel => modal.querySelector(sel);
  const cvs = $('[data-cvs]');
  const ctx = cvs.getContext('2d');
  const vp = $('[data-vp]');
  const tip = $('[data-tip]');
  const tree = $('[data-tree]');
  const statusEl = $('[data-status]');
  const saveBtn = $('[data-save]');

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    ro.disconnect();
    modal.remove();
  };
  $('[data-close]').onclick = close;

  // Viewport transform state
  let viewMode = 'alpha';
  let alphaImg = null;
  let satImg = null;
  let imgW = mask.width || 1024;
  let imgH = mask.height || 1024;
  let zoom = 1;
  let panX = 0;
  let panY = 0;

  let inspectData = null;
  let streets = [];
  let islands = [];
  const selectedStreets = new Set();
  const selectedIslands = new Set();
  let hovered = null; // { kind: 'street'|'island', id }
  let searchQuery = '';

  const showStreets = mode !== 'islands_only';
  const showIslands = mode !== 'roads_only';

  const fitView = () => {
    const w = Math.max(100, vp.clientWidth || 640);
    const h = Math.max(100, vp.clientHeight || 480);
    const pad = 24;
    zoom = Math.min((w - pad * 2) / imgW, (h - pad * 2) / imgH);
    panX = (w - imgW * zoom) * 0.5;
    panY = (h - imgH * zoom) * 0.5;
    draw();
  };

  const screenToNorm = (sx, sy) => [
    (sx - panX) / (imgW * zoom),
    (sy - panY) / (imgH * zoom),
  ];

  const draw = () => {
    if (closed) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(100, vp.clientWidth || 640);
    const h = Math.max(100, vp.clientHeight || 480);
    if (cvs.width !== Math.round(w * dpr) || cvs.height !== Math.round(h * dpr)) {
      cvs.width = Math.round(w * dpr);
      cvs.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#080c12';
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(panX, panY);
    ctx.scale(zoom, zoom);

    const bg = (viewMode === 'satellite' && satImg) ? satImg : alphaImg;
    if (bg) {
      ctx.globalAlpha = viewMode === 'satellite' ? 0.92 : 0.72;
      ctx.drawImage(bg, 0, 0, imgW, imgH);
      ctx.globalAlpha = 1.0;
    }

    // 1. Draw Islands overlay
    if (showIslands && islands.length) {
      for (const isl of islands) {
        const isSel = selectedIslands.has(isl.id);
        const isHov = hovered?.kind === 'island' && hovered.id === isl.id;
        if (!isl.polygon || isl.polygon.length < 3) continue;
        ctx.beginPath();
        isl.polygon.forEach((p, i) => {
          const x = p[0] * imgW, y = p[1] * imgH;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        });
        ctx.closePath();
        if (isHov) {
          ctx.fillStyle = 'rgba(250, 204, 21, 0.42)';
          ctx.strokeStyle = '#facc15';
          ctx.lineWidth = Math.max(1.5, 2.5 / zoom);
        } else if (isSel) {
          ctx.fillStyle = 'rgba(16, 185, 129, 0.30)';
          ctx.strokeStyle = 'rgba(52, 211, 153, 0.85)';
          ctx.lineWidth = Math.max(1.0, 1.5 / zoom);
        } else {
          ctx.fillStyle = 'rgba(100, 116, 139, 0.12)';
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
          ctx.lineWidth = Math.max(0.6, 0.9 / zoom);
        }
        ctx.fill();
        ctx.stroke();
      }
    }

    // 2. Draw Streets overlay (unselected first, then selected, then hovered on top)
    if (showStreets && streets.length) {
      const drawStreet = (st, style, widthPx, dashed = false) => {
        ctx.strokeStyle = style;
        ctx.lineWidth = Math.max(1.0, widthPx / zoom);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.setLineDash(dashed ? [6 / zoom, 5 / zoom] : []);
        ctx.beginPath();
        for (const seg of st.segments || []) {
          if (seg.length < 2) continue;
          ctx.moveTo(seg[0][0] * imgW, seg[0][1] * imgH);
          for (let i = 1; i < seg.length; i++) ctx.lineTo(seg[i][0] * imgW, seg[i][1] * imgH);
        }
        ctx.stroke();
      };
      for (const st of streets) {
        if (selectedStreets.has(st.id)) continue;
        drawStreet(st, 'rgba(148, 163, 184, 0.32)', st.category === 'main' ? 2.2 : 1.4, true);
      }
      for (const st of streets) {
        if (!selectedStreets.has(st.id)) continue;
        const isMain = st.category === 'main';
        drawStreet(st, isMain ? '#38bdf8' : '#818cf8', isMain ? 3.8 : 2.4, false);
      }
      if (hovered?.kind === 'street') {
        const hst = streets.find(s => s.id === hovered.id);
        if (hst) drawStreet(hst, '#facc15', hst.category === 'main' ? 5.5 : 4.2, false);
      }
      ctx.setLineDash([]);
    }

    ctx.restore();
  };

  const updateCount = () => {
    const parts = [];
    if (showStreets) parts.push(`${selectedStreets.size}/${streets.length} roads`);
    if (showIslands) parts.push(`${selectedIslands.size}/${islands.length} islands`);
    $('[data-count]').textContent = parts.join(' · ') || '0 selected';
  };

  const renderTree = () => {
    const q = searchQuery.trim().toLowerCase();
    let html = '';

    if (showStreets) {
      const mainList = streets.filter(s => s.category === 'main' && (!q || s.name.toLowerCase().includes(q)));
      const localList = streets.filter(s => s.category !== 'main' && (!q || s.name.toLowerCase().includes(q)));
      const allMainSel = mainList.length > 0 && mainList.every(s => selectedStreets.has(s.id));
      const allLocalSel = localList.length > 0 && localList.every(s => selectedStreets.has(s.id));
      const allStSel = streets.length > 0 && streets.every(s => selectedStreets.has(s.id));

      html += `
        <div class="asm-cat">
          <div class="asm-cat-h" data-toggle-cat="streets">
            <input type="checkbox" data-chk-cat="streets" ${allStSel ? 'checked' : ''}>
            <span>🛣️ Streets</span>
            <small>${selectedStreets.size}/${streets.length}</small>
          </div>
          <div class="asm-sub">
            <div class="asm-sub-h">
              <input type="checkbox" data-chk-sub="main" ${allMainSel ? 'checked' : ''}>
              <span>Main Roads</span>
              <small>${mainList.filter(s => selectedStreets.has(s.id)).length}/${mainList.length}</small>
            </div>
            <div class="asm-list">
              ${mainList.length ? mainList.map(s => `
                <div class="asm-item ${selectedStreets.has(s.id) ? '' : 'off'} ${hovered?.kind === 'street' && hovered.id === s.id ? 'hov' : ''}" data-st="${esc(s.id)}">
                  <input type="checkbox" ${selectedStreets.has(s.id) ? 'checked' : ''}>
                  <span class="asm-dot" style="background:#38bdf8"></span>
                  <span class="asm-item-name" title="${esc(s.name)}">${esc(s.name)}</span>
                  <span class="asm-item-meta">${esc(s.highway || '')}</span>
                </div>
              `).join('') : '<div style="padding:6px 10px;color:#667e96;font-size:11px">No main roads found</div>'}
            </div>
          </div>
          <div class="asm-sub">
            <div class="asm-sub-h">
              <input type="checkbox" data-chk-sub="local" ${allLocalSel ? 'checked' : ''}>
              <span>Local Roads</span>
              <small>${localList.filter(s => selectedStreets.has(s.id)).length}/${localList.length}</small>
            </div>
            <div class="asm-list">
              ${localList.length ? localList.map(s => `
                <div class="asm-item ${selectedStreets.has(s.id) ? '' : 'off'} ${hovered?.kind === 'street' && hovered.id === s.id ? 'hov' : ''}" data-st="${esc(s.id)}">
                  <input type="checkbox" ${selectedStreets.has(s.id) ? 'checked' : ''}>
                  <span class="asm-dot" style="background:#818cf8"></span>
                  <span class="asm-item-name" title="${esc(s.name)}">${esc(s.name)}</span>
                  <span class="asm-item-meta">${esc(s.highway || '')}</span>
                </div>
              `).join('') : '<div style="padding:6px 10px;color:#667e96;font-size:11px">No local roads found</div>'}
            </div>
          </div>
        </div>
      `;
    }

    if (showIslands) {
      const islList = islands.filter(it => !q || it.name.toLowerCase().includes(q) || String(it.id).includes(q));
      const allIslSel = islList.length > 0 && islList.every(it => selectedIslands.has(it.id));
      html += `
        <div class="asm-cat">
          <div class="asm-cat-h">
            <input type="checkbox" data-chk-cat="islands" ${allIslSel ? 'checked' : ''}>
            <span>🏝️ Islands</span>
            <small>${selectedIslands.size}/${islands.length}</small>
          </div>
          <div class="asm-list" style="max-height:280px">
            ${islList.length ? islList.map(it => `
              <div class="asm-item ${selectedIslands.has(it.id) ? '' : 'off'} ${hovered?.kind === 'island' && hovered.id === it.id ? 'hov' : ''}" data-isl="${it.id}">
                <input type="checkbox" ${selectedIslands.has(it.id) ? 'checked' : ''}>
                <span class="asm-dot" style="background:#34d399"></span>
                <span class="asm-item-name">${esc(it.name)}</span>
                <span class="asm-item-meta">${Math.round(it.areaM2 || 0).toLocaleString()} m²</span>
              </div>
            `).join('') : '<div style="padding:6px 10px;color:#667e96;font-size:11px">No islands detected</div>'}
          </div>
        </div>
      `;
    }

    tree.innerHTML = html;
    updateCount();

    // Wire category checkboxes
    const chkSt = tree.querySelector('[data-chk-cat="streets"]');
    if (chkSt) chkSt.onchange = () => {
      if (chkSt.checked) streets.forEach(s => selectedStreets.add(s.id));
      else selectedStreets.clear();
      renderTree(); draw();
    };
    const chkMain = tree.querySelector('[data-chk-sub="main"]');
    if (chkMain) chkMain.onchange = () => {
      streets.filter(s => s.category === 'main').forEach(s => chkMain.checked ? selectedStreets.add(s.id) : selectedStreets.delete(s.id));
      renderTree(); draw();
    };
    const chkLocal = tree.querySelector('[data-chk-sub="local"]');
    if (chkLocal) chkLocal.onchange = () => {
      streets.filter(s => s.category !== 'main').forEach(s => chkLocal.checked ? selectedStreets.add(s.id) : selectedStreets.delete(s.id));
      renderTree(); draw();
    };
    const chkIsl = tree.querySelector('[data-chk-cat="islands"]');
    if (chkIsl) chkIsl.onchange = () => {
      if (chkIsl.checked) islands.forEach(it => selectedIslands.add(it.id));
      else selectedIslands.clear();
      renderTree(); draw();
    };

    // Wire individual street items
    tree.querySelectorAll('[data-st]').forEach(row => {
      const id = row.dataset.st;
      row.onclick = (e) => {
        if (e.target.tagName !== 'INPUT') {
          if (selectedStreets.has(id)) selectedStreets.delete(id);
          else selectedStreets.add(id);
        } else {
          if (e.target.checked) selectedStreets.add(id);
          else selectedStreets.delete(id);
        }
        renderTree(); draw();
      };
      row.onmouseenter = () => { hovered = { kind: 'street', id }; draw(); };
      row.onmouseleave = () => { if (hovered?.id === id) { hovered = null; draw(); } };
    });

    // Wire individual island items
    tree.querySelectorAll('[data-isl]').forEach(row => {
      const id = Number(row.dataset.isl);
      row.onclick = (e) => {
        if (e.target.tagName !== 'INPUT') {
          if (selectedIslands.has(id)) selectedIslands.delete(id);
          else selectedIslands.add(id);
        } else {
          if (e.target.checked) selectedIslands.add(id);
          else selectedIslands.delete(id);
        }
        renderTree(); draw();
      };
      row.onmouseenter = () => { hovered = { kind: 'island', id }; draw(); };
      row.onmouseleave = () => { if (hovered?.id === id) { hovered = null; draw(); } };
    });
  };

  // Hit-testing on the canvas (streets take priority over islands when both are shown)
  const hitTest = (sx, sy) => {
    const [nx, ny] = screenToNorm(sx, sy);
    if (nx < -0.02 || nx > 1.02 || ny < -0.02 || ny > 1.02) return null;
    if (showStreets && streets.length) {
      const hitRadNorm = Math.max(8 / (Math.min(imgW, imgH) * zoom), 0.004);
      const hitRadSq = hitRadNorm * hitRadNorm;
      let bestId = null, bestD = hitRadSq;
      for (const st of streets) {
        for (const seg of st.segments || []) {
          for (let i = 1; i < seg.length; i++) {
            const d = pointSegDistSq(nx, ny, seg[i - 1][0], seg[i - 1][1], seg[i][0], seg[i][1]);
            if (d < bestD) { bestD = d; bestId = st.id; }
          }
        }
      }
      if (bestId) return { kind: 'street', id: bestId };
    }
    if (showIslands && islands.length) {
      for (const isl of islands) {
        const b = isl.bbox;
        if (b && (nx < b[0] || nx > b[2] || ny < b[1] || ny > b[3])) continue;
        if (isl.polygon && pointInPoly(nx, ny, isl.polygon)) return { kind: 'island', id: isl.id };
      }
    }
    return null;
  };

  // Canvas pan, zoom, hover, and click-to-toggle
  let dragStart = null;
  let dragged = false;
  vp.onpointerdown = (e) => {
    if (e.button !== 0) return;
    dragStart = { x: e.clientX, y: e.clientY, px: panX, py: panY };
    dragged = false;
    vp.classList.add('panning');
    vp.setPointerCapture(e.pointerId);
  };
  vp.onpointermove = (e) => {
    const rect = vp.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    if (dragStart) {
      const dx = e.clientX - dragStart.x;
      const dy = e.clientY - dragStart.y;
      if (Math.hypot(dx, dy) > 4) dragged = true;
      panX = dragStart.px + dx;
      panY = dragStart.py + dy;
      draw();
      return;
    }
    const hit = hitTest(sx, sy);
    const changed = hit?.kind !== hovered?.kind || hit?.id !== hovered?.id;
    hovered = hit;
    if (hit) {
      const label = hit.kind === 'street'
        ? (streets.find(s => s.id === hit.id)?.name || hit.id)
        : (islands.find(it => it.id === hit.id)?.name || `Island #${hit.id}`);
      const isSel = hit.kind === 'street' ? selectedStreets.has(hit.id) : selectedIslands.has(hit.id);
      tip.textContent = `${label} · ${isSel ? 'Selected (click to remove)' : 'Unselected (click to add)'}`;
      tip.style.left = `${Math.min(rect.width - 220, sx + 14)}px`;
      tip.style.top = `${Math.max(8, sy - 28)}px`;
      tip.hidden = false;
      vp.style.cursor = 'pointer';
    } else {
      tip.hidden = true;
      vp.style.cursor = 'grab';
    }
    if (changed) draw();
  };
  vp.onpointerup = (e) => {
    if (!dragStart) return;
    const wasDrag = dragged;
    dragStart = null;
    vp.classList.remove('panning');
    try { vp.releasePointerCapture(e.pointerId); } catch {}
    if (!wasDrag) {
      const rect = vp.getBoundingClientRect();
      const hit = hitTest(e.clientX - rect.left, e.clientY - rect.top);
      if (hit) {
        if (hit.kind === 'street') {
          if (selectedStreets.has(hit.id)) selectedStreets.delete(hit.id);
          else selectedStreets.add(hit.id);
        } else {
          if (selectedIslands.has(hit.id)) selectedIslands.delete(hit.id);
          else selectedIslands.add(hit.id);
        }
        renderTree();
        draw();
        // Scroll the clicked item into view in the left layer panel
        const sel = hit.kind === 'street' ? `[data-st="${CSS.escape(hit.id)}"]` : `[data-isl="${hit.id}"]`;
        tree.querySelector(sel)?.scrollIntoView?.({ block: 'nearest' });
      }
    }
  };
  vp.onwheel = (e) => {
    e.preventDefault();
    const rect = vp.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
    const nextZoom = Math.max(0.05, Math.min(20, zoom * factor));
    panX = sx - (sx - panX) * (nextZoom / zoom);
    panY = sy - (sy - panY) * (nextZoom / zoom);
    zoom = nextZoom;
    draw();
  };

  // Header controls
  modal.querySelectorAll('[data-view]').forEach(btn => {
    btn.onclick = () => {
      if (btn.disabled) return;
      viewMode = btn.dataset.view;
      modal.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('on', b === btn));
      draw();
    };
  });
  modal.querySelectorAll('[data-zoom]').forEach(btn => {
    btn.onclick = () => {
      const z = btn.dataset.zoom;
      if (z === 'fit') { fitView(); return; }
      const w = vp.clientWidth || 640, h = vp.clientHeight || 480;
      const factor = z === 'in' ? 1.3 : 1 / 1.3;
      const nextZoom = Math.max(0.05, Math.min(20, zoom * factor));
      panX = w * 0.5 - (w * 0.5 - panX) * (nextZoom / zoom);
      panY = h * 0.5 - (h * 0.5 - panY) * (nextZoom / zoom);
      zoom = nextZoom;
      draw();
    };
  });
  $('[data-filter]').oninput = (e) => { searchQuery = e.target.value || ''; renderTree(); };
  $('[data-all]').onclick = () => {
    streets.forEach(s => selectedStreets.add(s.id));
    islands.forEach(it => selectedIslands.add(it.id));
    renderTree(); draw();
  };
  $('[data-none]').onclick = () => {
    selectedStreets.clear();
    selectedIslands.clear();
    renderTree(); draw();
  };

  const ro = new ResizeObserver(() => draw());
  ro.observe(vp);

  // Done & Save: apply selection to build filtered alpha mask + island list
  saveBtn.onclick = async () => {
    if (!inspectData) return;
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving…';
    statusEl.textContent = 'Building filtered alpha mask for your selected roads & islands…';
    try {
      const body = {
        source_mask_id: inspectData.source_mask_id || mask.id,
        mask_id: mask.id,
        mode,
        mpp,
        selected_street_ids: showStreets ? [...selectedStreets] : null,
        selected_island_ids: showIslands ? [...selectedIslands] : null,
      };
      const r = await fetch('/api/alpha-selector/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const d = await r.json();
      if (!r.ok || !d.ok) throw new Error(d.detail || 'Could not apply selection');
      if (typeof onSaved === 'function') await onSaved(d);
      close();
    } catch (err) {
      statusEl.textContent = 'Error: ' + (err?.message || err);
      saveBtn.disabled = false;
      saveBtn.textContent = '✓ Done & Save';
    }
  };

  // Load features from backend
  const loadImg = (url) => new Promise((resolve) => {
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => resolve(im);
    im.onerror = () => resolve(null);
    im.src = url;
  });

  try {
    const r = await fetch('/api/alpha-selector/inspect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mask_id: mask.id, coords: coords || mask.coords || null, mode, mpp }),
    });
    const d = await r.json();
    if (!r.ok || !d.ok) throw new Error(d.detail || 'Inspection failed');
    inspectData = d;
    imgW = d.width || imgW;
    imgH = d.height || imgH;
    streets = Array.isArray(d.streets) ? d.streets : [];
    islands = Array.isArray(d.islands) ? d.islands : [];

    // Restore prior selection if re-opening, otherwise select all by default
    if (Array.isArray(d.selected_street_ids)) {
      d.selected_street_ids.forEach(id => selectedStreets.add(String(id)));
    } else {
      streets.forEach(s => selectedStreets.add(s.id));
    }
    if (Array.isArray(d.selected_island_ids)) {
      d.selected_island_ids.forEach(id => selectedIslands.add(Number(id)));
    } else {
      islands.forEach(it => selectedIslands.add(it.id));
    }

    const [aImg, sImg] = await Promise.all([
      loadImg(d.alpha_url),
      d.satellite_url ? loadImg(d.satellite_url) : Promise.resolve(null),
    ]);
    alphaImg = aImg;
    satImg = sImg;
    const satBtn = modal.querySelector('[data-view="satellite"]');
    if (satBtn) satBtn.disabled = !satImg;

    saveBtn.disabled = false;
    renderTree();
    fitView();
    statusEl.textContent = `Loaded ${showStreets ? streets.length + ' streets' : ''}${showStreets && showIslands ? ' and ' : ''}${showIslands ? islands.length + ' islands' : ''}. Click any item in the panel or on the map, then click Done & Save.`;
  } catch (err) {
    tree.innerHTML = `<div style="padding:14px;color:#f87171">Could not inspect alpha mask: ${esc(err?.message || err)}</div>`;
    statusEl.textContent = 'Inspection failed.';
  }
}

window.openAlphaSelectorModal = openAlphaSelectorModal;
