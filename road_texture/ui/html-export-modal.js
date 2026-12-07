// 4-Section HTML Export Modal (Path + Explorer Browse, UI Theme + Live Preview,
// Loading Page Original vs Video with Enter Website button, and optional Content Video Button
// with Style/Position/Live Preview) + HTML injection helper for exported web/mobile scenes.

import { listMediaItems, getMediaItem, blobToDataUrl } from './media-store.js';

export const UI_THEMES = {
  glassDark: {
    label: 'Glass Dark Pro',
    bg: '#0b1120', panel: 'rgba(15,23,42,0.78)', border: 'rgba(148,163,184,0.28)',
    ink: '#f1f5f9', accent: '#6366f1', accent2: '#22d3ee',
    css: `:root{--hud-bg:rgba(15,23,42,.78);--hud-ink:#f1f5f9;--hud-accent:#6366f1;--hud-border:rgba(148,163,184,.28)}`,
  },
  minimalWhite: {
    label: 'Architectural Minimal White',
    bg: '#f8fafc', panel: 'rgba(255,255,255,0.88)', border: 'rgba(15,23,42,0.14)',
    ink: '#0f172a', accent: '#2563eb', accent2: '#0ea5e9',
    css: `:root{--hud-bg:rgba(255,255,255,.88);--hud-ink:#0f172a;--hud-accent:#2563eb;--hud-border:rgba(15,23,42,.15)}.glass{background:rgba(255,255,255,.86)!important;color:#0f172a!important;border-color:rgba(15,23,42,.16)!important}`,
  },
  luxuryGold: {
    label: 'Luxury Obsidian & Gold',
    bg: '#09090b', panel: 'rgba(18,16,12,0.84)', border: 'rgba(212,175,55,0.45)',
    ink: '#fefce8', accent: '#d4af37', accent2: '#f59e0b',
    css: `:root{--hud-bg:rgba(18,16,12,.84);--hud-ink:#fefce8;--hud-accent:#d4af37;--hud-border:rgba(212,175,55,.45)}.glass{background:rgba(18,16,12,.84)!important;border-color:rgba(212,175,55,.45)!important}`,
  },
  cyberNeon: {
    label: 'Cyber Neon Slate',
    bg: '#050814', panel: 'rgba(10,16,38,0.82)', border: 'rgba(34,211,238,0.5)',
    ink: '#e0f2fe', accent: '#22d3ee', accent2: '#a855f7',
    css: `:root{--hud-bg:rgba(10,16,38,.82);--hud-ink:#e0f2fe;--hud-accent:#22d3ee;--hud-border:rgba(34,211,238,.5)}.glass{border-color:rgba(34,211,238,.48)!important}`,
  },
  warmSand: {
    label: 'Warm Editorial Sand',
    bg: '#1c1917', panel: 'rgba(41,37,36,0.84)', border: 'rgba(214,211,209,0.28)',
    ink: '#fafaf9', accent: '#ea580c', accent2: '#f59e0b',
    css: `:root{--hud-bg:rgba(41,37,36,.84);--hud-ink:#fafaf9;--hud-accent:#ea580c;--hud-border:rgba(214,211,209,.28)}`,
  },
};

export const BUTTON_STYLES = {
  glassPill:   { label: 'Glass Pill',        css: 'background:rgba(15,23,42,.72);backdrop-filter:blur(12px);border:1px solid rgba(165,180,252,.55);color:#fff;border-radius:999px;padding:10px 20px;font-weight:600;box-shadow:0 10px 28px rgba(0,0,0,.45)' },
  gradGlow:    { label: 'Gradient Glow',     css: 'background:linear-gradient(135deg,#4f46e5,#0e7490);border:none;color:#fff;border-radius:10px;padding:11px 22px;font-weight:650;box-shadow:0 0 24px rgba(34,211,238,.45)' },
  minOutline:  { label: 'Minimal Outline',   css: 'background:rgba(0,0,0,.25);border:1.5px solid #fff;color:#fff;border-radius:6px;padding:9px 20px;font-weight:600;letter-spacing:.04em' },
  cinemaBadge: { label: 'Cinema Play Badge', css: 'background:rgba(11,17,32,.88);border:1px solid #22d3ee;color:#67e8f9;border-radius:12px;padding:10px 18px;font-weight:700;text-transform:uppercase;font-size:12px;letter-spacing:.08em' },
  luxurySolid: { label: 'Luxury Gold Solid', css: 'background:linear-gradient(135deg,#d4af37,#b45309);border:none;color:#0b0b0c;border-radius:8px;padding:10px 22px;font-weight:700;box-shadow:0 10px 26px rgba(212,175,55,.35)' },
};

const POS_CSS = {
  'top-left':      'top:20px;left:20px;',
  'top-right':     'top:20px;right:20px;',
  'bottom-left':   'bottom:24px;left:20px;',
  'bottom-right':  'bottom:24px;right:20px;',
  'bottom-center': 'bottom:24px;left:50%;transform:translateX(-50%);',
};

function injectExportModalStyles() {
  if (document.getElementById('hem-styles')) return;
  const st = document.createElement('style');
  st.id = 'hem-styles';
  st.textContent = `
    .hem-back {
      position: fixed; inset: 0; z-index: 12800; background: rgba(5,8,18,.8); backdrop-filter: blur(8px);
      display: flex; align-items: center; justify-content: center; padding: 16px;
      font-family: 'IBM Plex Sans', Inter, system-ui, sans-serif; color: var(--ink, #e2e8f0);
    }
    .hem-card {
      width: min(680px, 95vw); max-height: 90vh; overflow: hidden;
      background: linear-gradient(180deg, var(--panel-2, #18223a), var(--panel, #111a2e));
      border: 1px solid var(--sel-line, #a5b4fc); border-radius: 16px;
      box-shadow: 0 28px 80px rgba(2,6,23,.92); display: flex; flex-direction: column;
    }
    .hem-hdr {
      display: flex; align-items: center; justify-content: space-between; padding: 14px 18px;
      border-bottom: 1px solid var(--line, #243049); font-size: 14px; font-weight: 650; flex-shrink: 0;
    }
    .hem-body { padding: 16px 18px; display: flex; flex-direction: column; gap: 14px; flex: 1; min-height: 0; overflow-y: auto; }
    .hem-sec {
      border: 1px solid var(--line, #243049); border-radius: 10px; padding: 12px 14px;
      background: rgba(11,17,32,.48); display: flex; flex-direction: column; gap: 9px;
    }
    .hem-sec-t { font-size: 12px; font-weight: 700; color: var(--blue-ink, #a5b4fc); text-transform: uppercase; letter-spacing: .05em; }
    .hem-row { display: flex; gap: 8px; align-items: center; }
    .hem-grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .hem-inp, .hem-sel {
      width: 100%; background: var(--app, #0B1120); border: 1px solid var(--line, #243049);
      border-radius: 7px; color: var(--ink, #e2e8f0); padding: 7px 10px; font-size: 12.5px; color-scheme: dark;
    }
    .hem-sel:disabled, .hem-inp:disabled { opacity: .45; cursor: not-allowed; }
    .hem-preview-ui {
      height: 86px; border-radius: 8px; border: 1px solid var(--line, #243049);
      padding: 10px; display: flex; flex-direction: column; justify-content: space-between; position: relative; overflow: hidden;
    }
    .hem-preview-btn-box {
      height: 76px; border-radius: 8px; border: 1px solid var(--line, #243049);
      background: radial-gradient(circle at 30% 25%, #1e293b, #070b14);
      display: flex; align-items: center; justify-content: center;
    }
    .hem-mat-grid {
      display: grid; grid-template-columns: repeat(auto-fill, minmax(156px, 1fr));
      gap: 7px; max-height: 156px; overflow-y: auto; padding-right: 2px; scrollbar-width: thin;
    }
    .hem-mat-card {
      display: flex; align-items: center; gap: 7px; padding: 5px 6px; border-radius: 8px;
      background: var(--app, #0B1120); border: 1px solid var(--line, #243049);
    }
    .hem-mat-thumb {
      width: 32px; height: 32px; border-radius: 6px; flex-shrink: 0;
      border: 1px solid rgba(148,163,184,.28); object-fit: cover; background: #1e293b;
    }
    .hem-mat-name {
      flex: 1; min-width: 0; font-size: 11px; font-weight: 550;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--ink, #e2e8f0);
    }
    .hem-foot {
      padding: 12px 18px; border-top: 1px solid var(--line, #243049);
      display: flex; justify-content: flex-end; gap: 8px; flex-shrink: 0;
    }
  `;
  document.head.appendChild(st);
}

export async function openHtmlExportModal({ defaultFileName = 'road_scene.html', modeLabel = 'Export Web Scene', materials = [] } = {}) {
  injectExportModalStyles();
  const [loadingVids, contentVids] = await Promise.all([
    listMediaItems('loading_videos').catch(() => []),
    listMediaItems('content_videos').catch(() => []),
  ]);

  return new Promise(resolve => {
    let pickedFileHandle = null;
    const excludedMatIds = new Set();
    const matList = Array.isArray(materials) ? materials : [];
    const back = document.createElement('div');
    back.className = 'hem-back';
    back.innerHTML = `
      <div class="hem-card" role="dialog" aria-modal="true" aria-label="${modeLabel}">
        <div class="hem-hdr">
          <span>${modeLabel} · Export Settings</span>
          <button type="button" class="rs-icon-btn" data-close>×</button>
        </div>
        <div class="hem-body">
          <!-- Section 1: Save Path -->
          <div class="hem-sec">
            <div class="hem-sec-t">1. Export Path</div>
            <div class="hem-row">
              <input type="text" class="hem-inp" data-path value="${defaultFileName.replace(/"/g, '&quot;')}">
              <button type="button" class="rs-btn" data-browse style="white-space:nowrap">Browse…</button>
            </div>
          </div>

          <!-- Section 2: UI Style + Live Preview -->
          <div class="hem-sec">
            <div class="hem-sec-t">2. HTML UI Style</div>
            <div class="hem-grid2">
              <div>
                <select class="hem-sel" data-theme>
                  ${Object.entries(UI_THEMES).map(([k, t]) => `<option value="${k}">${t.label}</option>`).join('')}
                </select>
                <div style="font-size:11px;color:var(--muted,#94a3b8);margin-top:6px">Applies colors, glass panels, borders, and accents to the exported HTML interface.</div>
              </div>
              <div class="hem-preview-ui" data-ui-preview></div>
            </div>
          </div>

          <!-- Section 3: Loading Page (Original vs Video) -->
          <div class="hem-sec">
            <div class="hem-sec-t">3. Loading Page</div>
            <div class="hem-row" style="gap:16px">
              <label style="display:flex;align-items:center;gap:6px;cursor:pointer;font-size:12.5px">
                <input type="radio" name="hemLoadMode" value="original" checked style="accent-color:var(--blue)"> Original (Progress Bar)
              </label>
              <label style="display:flex;align-items:center;gap:6px;cursor:pointer;font-size:12.5px">
                <input type="radio" name="hemLoadMode" value="video" style="accent-color:var(--blue)"> Video (Looping + Enter Website Button)
              </label>
            </div>
            <select class="hem-sel" data-load-vid disabled>
              ${loadingVids.length
                ? loadingVids.map(v => `<option value="${v.id}">${v.name.replace(/</g, '&lt;')} (${v.width}×${v.height})</option>`).join('')
                : '<option value="">No loading videos saved yet (use Video Edit → Render & Save → Save as Loading Screen)</option>'}
            </select>
          </div>

          <!-- Section 4: Content Video Button -->
          <div class="hem-sec">
            <div class="hem-row" style="justify-content:space-between">
              <div class="hem-sec-t">4. Content Video Button</div>
              <label style="display:flex;align-items:center;gap:6px;cursor:pointer;font-size:12.5px">
                <input type="checkbox" data-content-on style="accent-color:var(--blue)"> Enable Content Button
              </label>
            </div>
            <div class="hem-grid2" data-content-fields style="opacity:.48">
              <div style="display:flex;flex-direction:column;gap:7px">
                <select class="hem-sel" data-content-vid disabled>
                  ${contentVids.length
                    ? contentVids.map(v => `<option value="${v.id}">${v.name.replace(/</g, '&lt;')} (${v.width}×${v.height})</option>`).join('')
                    : '<option value="">No content videos saved yet (use Video Edit → Render & Save → Save as Content)</option>'}
                </select>
                <input type="text" class="hem-inp" data-btn-label value="▶ Watch Showcase Video" disabled>
                <div class="hem-grid2">
                  <select class="hem-sel" data-btn-style disabled>
                    ${Object.entries(BUTTON_STYLES).map(([k, s]) => `<option value="${k}">${s.label}</option>`).join('')}
                  </select>
                  <select class="hem-sel" data-btn-pos disabled>
                    <option value="bottom-center">Bottom Center</option>
                    <option value="bottom-right">Bottom Right</option>
                    <option value="bottom-left">Bottom Left</option>
                    <option value="top-right">Top Right</option>
                    <option value="top-left">Top Left</option>
                  </select>
                </div>
              </div>
              <div class="hem-preview-btn-box" data-btn-preview></div>
            </div>
          </div>

          <!-- Section 5: Exported Materials (Per-export removal only) -->
          <div class="hem-sec">
            <div class="hem-row" style="justify-content:space-between">
              <div class="hem-sec-t">5. Exported Materials <span data-mat-count style="font-weight:500;color:var(--muted,#94a3b8)"></span></div>
              <button type="button" class="rs-btn" data-mat-restore style="padding:3px 9px;font-size:11px" hidden>Restore All</button>
            </div>
            <div style="font-size:11px;color:var(--muted,#94a3b8)">Materials packaged with this HTML export. Click × to exclude a material from <b>this export only</b> (other exports keep it).</div>
            <div class="hem-mat-grid" data-mat-grid></div>
          </div>
        </div>
        <div class="hem-foot">
          <button type="button" class="rs-btn" data-cancel>Cancel</button>
          <button type="button" class="rs-btn primary" data-go>Export HTML</button>
        </div>
      </div>
    `;
    document.body.appendChild(back);

    const pathInp = back.querySelector('[data-path]');
    const themeSel = back.querySelector('[data-theme]');
    const uiPrev = back.querySelector('[data-ui-preview]');
    const loadVidSel = back.querySelector('[data-load-vid]');
    const contentChk = back.querySelector('[data-content-on]');
    const contentBox = back.querySelector('[data-content-fields]');
    const contentVidSel = back.querySelector('[data-content-vid]');
    const btnLabelInp = back.querySelector('[data-btn-label]');
    const btnStyleSel = back.querySelector('[data-btn-style]');
    const btnPosSel = back.querySelector('[data-btn-pos]');
    const btnPrev = back.querySelector('[data-btn-preview]');
    const matGrid = back.querySelector('[data-mat-grid]');
    const matCountEl = back.querySelector('[data-mat-count]');
    const matRestoreBtn = back.querySelector('[data-mat-restore]');

    function renderMaterialsGrid() {
      const kept = matList.filter(m => !excludedMatIds.has(m.id));
      matCountEl.textContent = `(${kept.length} of ${matList.length})`;
      matRestoreBtn.hidden = excludedMatIds.size === 0;
      matGrid.innerHTML = '';
      if (!kept.length) {
        matGrid.innerHTML = `<div style="grid-column:1/-1;font-size:11px;color:var(--muted,#94a3b8);padding:4px 0">${matList.length ? 'All materials excluded for this export.' : 'No scene materials detected yet.'}</div>`;
        return;
      }
      for (const m of kept) {
        const card = document.createElement('div');
        card.className = 'hem-mat-card';
        const thumbHtml = m.thumbUrl
          ? `<img class="hem-mat-thumb" src="${m.thumbUrl}" alt="">`
          : `<div class="hem-mat-thumb" style="background:${m.color || '#475569'}"></div>`;
        card.innerHTML = `
          ${thumbHtml}
          <span class="hem-mat-name" title="${m.name.replace(/"/g, '&quot;')}">${m.name.replace(/</g, '&lt;')}</span>
          <button type="button" class="rs-icon-btn" data-rm-mat title="Exclude from this export only" style="width:22px;height:22px">×</button>
        `;
        card.querySelector('[data-rm-mat]').onclick = () => {
          excludedMatIds.add(m.id);
          renderMaterialsGrid();
        };
        matGrid.appendChild(card);
      }
    }
    matRestoreBtn.onclick = () => { excludedMatIds.clear(); renderMaterialsGrid(); };
    renderMaterialsGrid();

    function updateUiPreview() {
      const t = UI_THEMES[themeSel.value] || UI_THEMES.glassDark;
      uiPrev.style.background = t.bg;
      uiPrev.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span style="padding:3px 8px;border-radius:6px;font-size:10px;font-weight:650;background:${t.panel};color:${t.ink};border:1px solid ${t.border}">Scene Controls</span>
          <span style="width:18px;height:18px;border-radius:50%;background:linear-gradient(135deg,${t.accent},${t.accent2})"></span>
        </div>
        <div style="display:flex;gap:6px">
          <span style="flex:1;height:18px;border-radius:5px;background:${t.panel};border:1px solid ${t.border}"></span>
          <span style="width:54px;height:18px;border-radius:5px;background:${t.accent}"></span>
        </div>
      `;
    }

    function updateBtnPreview() {
      const s = BUTTON_STYLES[btnStyleSel.value] || BUTTON_STYLES.glassPill;
      const lbl = (btnLabelInp.value || '▶ Watch Video').replace(/</g, '&lt;');
      btnPrev.innerHTML = `<span style="${s.css};font-size:11.5px;display:inline-flex;align-items:center;gap:5px;pointer-events:none">${lbl}</span>`;
    }

    themeSel.onchange = updateUiPreview;
    btnStyleSel.onchange = updateBtnPreview;
    btnLabelInp.oninput = updateBtnPreview;
    updateUiPreview();
    updateBtnPreview();

    back.querySelectorAll('input[name="hemLoadMode"]').forEach(r => {
      r.onchange = () => { loadVidSel.disabled = r.value !== 'video'; };
    });

    contentChk.onchange = () => {
      const on = contentChk.checked;
      contentBox.style.opacity = on ? '1' : '0.48';
      contentVidSel.disabled = !on;
      btnLabelInp.disabled = !on;
      btnStyleSel.disabled = !on;
      btnPosSel.disabled = !on;
    };

    back.querySelector('[data-browse]').onclick = async () => {
      if (typeof window.showSaveFilePicker === 'function') {
        try {
          pickedFileHandle = await window.showSaveFilePicker({
            suggestedName: pathInp.value || defaultFileName,
            types: [{ description: 'HTML Scene', accept: { 'text/html': ['.html'] } }],
          });
          pathInp.value = pickedFileHandle.name;
        } catch {}
      }
    };

    const done = val => { back.remove(); resolve(val); };
    back.querySelector('[data-close]').onclick = () => done(null);
    back.querySelector('[data-cancel]').onclick = () => done(null);
    back.querySelector('[data-go]').onclick = () => {
      const loadMode = back.querySelector('input[name="hemLoadMode"]:checked')?.value || 'original';
      done({
        fileName: (pathInp.value || defaultFileName).trim(),
        fileHandle: pickedFileHandle,
        themeKey: themeSel.value,
        loadingMode: loadMode,
        loadingVideoId: loadMode === 'video' ? loadVidSel.value : '',
        contentEnabled: contentChk.checked,
        contentVideoId: contentChk.checked ? contentVidSel.value : '',
        buttonLabel: btnLabelInp.value.trim() || '▶ Watch Video',
        buttonStyle: btnStyleSel.value,
        buttonPosition: btnPosSel.value,
        exportedMaterials: matList.filter(m => !excludedMatIds.has(m.id)),
      });
    };
  });
}

// Injects selected UI Theme, Exported Materials catalog, Looping Video Loading Screen (+ Enter Website button),
// and optional Content Video Button into the exported standalone HTML string!
export async function applyHtmlExportCustomizations(html, opts) {
  if (!opts) return html;
  let out = html;
  const theme = UI_THEMES[opts.themeKey];
  if (theme?.css) {
    out = out.replace('</head>', `<style id="rta-ui-theme">${theme.css}</style></head>`);
  }

  let extraBody = '';

  // 5. Exported Materials catalog (packaged with exported HTML for Client Editor)
  if (Array.isArray(opts.exportedMaterials) && opts.exportedMaterials.length) {
    const safeJson = JSON.stringify(opts.exportedMaterials).replace(/</g, '\\u003c');
    extraBody += `\n<script id="rta-exported-materials">window.__RTA_EXPORTED_MATERIALS__=${safeJson};</script>`;
  }

  // 3. Video Loading Screen (loops while scene loads in background, then shows Enter Website button)
  if (opts.loadingMode === 'video' && opts.loadingVideoId) {
    const item = await getMediaItem(opts.loadingVideoId).catch(() => null);
    if (item?.blob) {
      const dataUrl = await blobToDataUrl(item.blob);
      extraBody += `
<div id="rtaVideoLoader" style="position:fixed;inset:0;z-index:99999;background:#000;display:flex;align-items:center;justify-content:center;transition:opacity .5s ease">
  <video src="${dataUrl}" autoplay muted loop playsinline style="width:100%;height:100%;object-fit:cover"></video>
  <div style="position:absolute;bottom:48px;left:50%;transform:translateX(-50%);text-align:center;z-index:2">
    <div id="rtaLoadHint" style="color:#e2e8f0;font:600 13px/1.4 system-ui,sans-serif;background:rgba(11,17,32,.65);padding:8px 18px;border-radius:999px;backdrop-filter:blur(8px)">Loading 3D Experience…</div>
    <button id="rtaEnterSiteBtn" type="button" style="display:none;cursor:pointer;padding:13px 32px;border-radius:999px;border:1px solid rgba(255,255,255,.45);background:linear-gradient(135deg,#4f46e5,#0e7490);color:#fff;font:700 15px/1 system-ui,sans-serif;letter-spacing:.04em;box-shadow:0 12px 36px rgba(0,0,0,.6)">Enter Website</button>
  </div>
</div>
<script>
(function(){
  var ov=document.getElementById('rtaVideoLoader'), hint=document.getElementById('rtaLoadHint'), btn=document.getElementById('rtaEnterSiteBtn');
  var showEnter=function(){ if(hint)hint.style.display='none'; if(btn)btn.style.display='inline-block'; };
  window.addEventListener('load', function(){ setTimeout(showEnter, 900); });
  setTimeout(showEnter, 3500);
  if(btn) btn.onclick=function(){ ov.style.opacity='0'; setTimeout(function(){ ov.remove(); }, 520); };
})();
</script>`;
    }
  }

  // 4. Optional Content Video Button (plays video fullscreen and returns to 3D HTML when finished)
  if (opts.contentEnabled && opts.contentVideoId) {
    const item = await getMediaItem(opts.contentVideoId).catch(() => null);
    if (item?.blob) {
      const dataUrl = await blobToDataUrl(item.blob);
      const bStyle = (BUTTON_STYLES[opts.buttonStyle] || BUTTON_STYLES.glassPill).css;
      const bPos = POS_CSS[opts.buttonPosition] || POS_CSS['bottom-center'];
      const safeLbl = (opts.buttonLabel || '▶ Watch Video').replace(/</g, '&lt;');
      extraBody += `
<button id="rtaContentVidBtn" type="button" style="position:fixed;${bPos}z-index:8800;cursor:pointer;font-family:system-ui,sans-serif;${bStyle}">${safeLbl}</button>
<div id="rtaContentVidModal" style="position:fixed;inset:0;z-index:99998;background:#000;display:none;align-items:center;justify-content:center">
  <video id="rtaContentVidEl" src="${dataUrl}" controls playsinline style="width:100%;height:100%;object-fit:contain"></video>
  <button id="rtaContentVidClose" type="button" style="position:absolute;top:18px;right:20px;padding:8px 16px;border-radius:8px;border:1px solid rgba(255,255,255,.35);background:rgba(15,23,42,.82);color:#fff;font:600 13px system-ui,sans-serif;cursor:pointer">✕ Return to Scene</button>
</div>
<script>
(function(){
  var btn=document.getElementById('rtaContentVidBtn'), mod=document.getElementById('rtaContentVidModal'), vid=document.getElementById('rtaContentVidEl'), cls=document.getElementById('rtaContentVidClose');
  var hide=function(){ if(vid){ vid.pause(); vid.currentTime=0; } if(mod) mod.style.display='none'; };
  if(btn) btn.onclick=function(){ if(mod) mod.style.display='flex'; if(vid) vid.play().catch(function(){}); };
  if(cls) cls.onclick=hide;
  if(vid) vid.onended=hide;
})();
</script>`;
    }
  }

  if (extraBody) {
    out = out.replace('</body>', `${extraBody}\n</body>`);
  }
  return out;
}
