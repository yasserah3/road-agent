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
    .hem-mat-bar {
      display: flex; flex-wrap: wrap; align-items: center; gap: 6px;
    }
    .hem-mat-btn-save.dirty {
      background: linear-gradient(135deg, #dc2626, #b91c1c) !important;
      border-color: #f87171 !important; color: #fff !important;
      box-shadow: 0 0 12px rgba(239,68,68,.45);
    }
    .hem-mat-inline {
      display: flex; flex-direction: column; gap: 7px; padding: 9px 10px; border-radius: 8px;
      background: rgba(15,23,42,.88); border: 1px solid var(--sel-line, #a5b4fc);
    }
    .hem-mat-tree {
      display: flex; flex-direction: column; gap: 5px; max-height: 260px;
      overflow-y: auto; padding-right: 2px; scrollbar-width: thin;
    }
    .hem-mat-cat {
      flex-shrink: 0;
      border-radius: 8px; background: var(--app, #0B1120); border: 1px solid var(--line, #243049);
      overflow: hidden;
    }
    .hem-mat-cat-row {
      display: flex; align-items: center; gap: 7px; padding: 6px 8px;
    }
    .hem-mat-exp {
      width: 22px; height: 22px; border-radius: 5px; border: 1px solid var(--line, #243049);
      background: var(--panel-2, #18223a); color: var(--blue-ink, #a5b4fc);
      font-size: 13px; font-weight: 700; line-height: 1; cursor: pointer;
      display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;
    }
    .hem-mat-exp:hover { border-color: var(--sel-line, #a5b4fc); color: #fff; }
    .hem-mat-children {
      display: flex; flex-direction: column; gap: 4px;
      padding: 4px 8px 7px 34px; border-top: 1px solid rgba(36,48,73,.65);
      background: rgba(8,13,26,.55);
    }
    .hem-mat-var {
      display: flex; align-items: center; gap: 7px; padding: 4px 6px; border-radius: 6px;
      background: rgba(17,26,46,.72); border: 1px solid rgba(36,48,73,.7);
    }
    .hem-mat-thumb {
      width: 28px; height: 28px; border-radius: 6px; flex-shrink: 0;
      border: 1px solid rgba(148,163,184,.28); object-fit: cover; background: #1e293b;
    }
    .hem-mat-name {
      flex: 1; min-width: 0; font-size: 11.5px; font-weight: 550;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--ink, #e2e8f0);
    }
    .hem-mat-meta {
      font-size: 10px; color: var(--muted, #94a3b8); white-space: nowrap;
    }
    .hem-foot {
      padding: 12px 18px; border-top: 1px solid var(--line, #243049);
      display: flex; justify-content: flex-end; gap: 8px; flex-shrink: 0;
    }
  `;
  document.head.appendChild(st);
}

const FALLBACK_MAIN_PRESET = [
  { category: 'Wood', variants: [
    { id: 'Main Preset/Wood/Warm Oak Plank', name: 'Warm Oak Plank', category: 'Wood', color: '#b98958', roughness: 0.58, metalness: 0.0 },
    { id: 'Main Preset/Wood/Dark Walnut', name: 'Dark Walnut', category: 'Wood', color: '#5c3c27', roughness: 0.48, metalness: 0.0 },
    { id: 'Main Preset/Wood/Natural Teak', name: 'Natural Teak', category: 'Wood', color: '#a87243', roughness: 0.54, metalness: 0.0 },
  ]},
  { category: 'Concrete', variants: [
    { id: 'Main Preset/Concrete/Architectural Smooth', name: 'Architectural Smooth', category: 'Concrete', color: '#b9bab6', roughness: 0.78, metalness: 0.0 },
    { id: 'Main Preset/Concrete/Board-Formed Raw', name: 'Board-Formed Raw', category: 'Concrete', color: '#9b9d98', roughness: 0.86, metalness: 0.0 },
    { id: 'Main Preset/Concrete/Exposed Aggregate', name: 'Exposed Aggregate', category: 'Concrete', color: '#a7a49c', roughness: 0.90, metalness: 0.0 },
  ]},
  { category: 'Metal', variants: [
    { id: 'Main Preset/Metal/Brushed Steel', name: 'Brushed Steel', category: 'Metal', color: '#b8c0c8', roughness: 0.28, metalness: 0.92 },
    { id: 'Main Preset/Metal/Forged Dark Iron', name: 'Forged Dark Iron', category: 'Metal', color: '#45494e', roughness: 0.44, metalness: 0.88 },
    { id: 'Main Preset/Metal/Warm Brushed Brass', name: 'Warm Brushed Brass', category: 'Metal', color: '#cfa95c', roughness: 0.26, metalness: 0.94 },
  ]},
  { category: 'Glass', variants: [
    { id: 'Main Preset/Glass/Clear Architectural', name: 'Clear Architectural', category: 'Glass', color: '#cfe6f2', roughness: 0.05, metalness: 0.05, opacity: 0.34, transmission: 0.86 },
    { id: 'Main Preset/Glass/Tinted Blue-Grey', name: 'Tinted Blue-Grey', category: 'Glass', color: '#5b7d94', roughness: 0.08, metalness: 0.12, opacity: 0.52, transmission: 0.65 },
    { id: 'Main Preset/Glass/Frosted Privacy', name: 'Frosted Privacy', category: 'Glass', color: '#dce7ee', roughness: 0.42, metalness: 0.02, opacity: 0.68, transmission: 0.45 },
  ]},
  { category: 'Fabric', variants: [
    { id: 'Main Preset/Fabric/Woven Linen Beige', name: 'Woven Linen Beige', category: 'Fabric', color: '#cfc3b0', roughness: 0.88, metalness: 0.0, sheen: 0.35 },
    { id: 'Main Preset/Fabric/Charcoal Tweed', name: 'Charcoal Tweed', category: 'Fabric', color: '#4a4e54', roughness: 0.92, metalness: 0.0, sheen: 0.25 },
    { id: 'Main Preset/Fabric/Navy Canvas Weave', name: 'Navy Canvas Weave', category: 'Fabric', color: '#344966', roughness: 0.86, metalness: 0.0, sheen: 0.30 },
  ]},
  { category: 'Silk', variants: [
    { id: 'Main Preset/Silk/Ivory Satin Silk', name: 'Ivory Satin Silk', category: 'Silk', color: '#efe8dc', roughness: 0.28, metalness: 0.05, sheen: 0.85 },
    { id: 'Main Preset/Silk/Champagne Shimmer', name: 'Champagne Shimmer', category: 'Silk', color: '#dcc3a1', roughness: 0.24, metalness: 0.10, sheen: 0.92 },
    { id: 'Main Preset/Silk/Deep Emerald Silk', name: 'Deep Emerald Silk', category: 'Silk', color: '#1e6353', roughness: 0.26, metalness: 0.08, sheen: 0.90 },
  ]},
  { category: 'Aluminum', variants: [
    { id: 'Main Preset/Aluminum/Brushed Silver', name: 'Brushed Silver', category: 'Aluminum', color: '#cfd6dd', roughness: 0.24, metalness: 0.95 },
    { id: 'Main Preset/Aluminum/Anodized Bronze', name: 'Anodized Bronze', category: 'Aluminum', color: '#7b6552', roughness: 0.32, metalness: 0.88 },
    { id: 'Main Preset/Aluminum/Matte Black Aluminum', name: 'Matte Black Aluminum', category: 'Aluminum', color: '#2d3137', roughness: 0.42, metalness: 0.82 },
  ]},
  { category: 'Plastic', variants: [
    { id: 'Main Preset/Plastic/Matte White Polymer', name: 'Matte White Polymer', category: 'Plastic', color: '#e9edf2', roughness: 0.56, metalness: 0.0, clearcoat: 0.10 },
    { id: 'Main Preset/Plastic/Glossy Charcoal ABS', name: 'Glossy Charcoal ABS', category: 'Plastic', color: '#343942', roughness: 0.14, metalness: 0.0, clearcoat: 0.85 },
    { id: 'Main Preset/Plastic/Soft-Touch Slate', name: 'Soft-Touch Slate', category: 'Plastic', color: '#64748b', roughness: 0.68, metalness: 0.0, clearcoat: 0.05 },
  ]},
  { category: 'Grass', variants: [
    { id: 'Main Preset/Grass/Lush Lawn Grass', name: 'Lush Lawn Grass', category: 'Grass', color: '#4f8a3e', roughness: 0.86, metalness: 0.0 },
    { id: 'Main Preset/Grass/Dry Meadow Grass', name: 'Dry Meadow Grass', category: 'Grass', color: '#8b924c', roughness: 0.90, metalness: 0.0 },
    { id: 'Main Preset/Grass/Golf Turf Grass', name: 'Golf Turf Grass', category: 'Grass', color: '#3b7f36', roughness: 0.78, metalness: 0.0 },
  ]},
];

function cloneTree(tree) {
  return (tree || []).map(c => ({
    category: c.category,
    thumbnail: c.thumbnail || '',
    linkedObjectIds: Array.isArray(c.linkedObjectIds) ? [...c.linkedObjectIds] : [],
    linkedObjectNames: Array.isArray(c.linkedObjectNames) ? [...c.linkedObjectNames] : [],
    variants: (c.variants || []).map(v => ({
      ...v,
      linkedObjectIds: Array.isArray(v.linkedObjectIds) ? [...v.linkedObjectIds] : [],
      linkedObjectNames: Array.isArray(v.linkedObjectNames) ? [...v.linkedObjectNames] : [],
    })),
  }));
}

async function fetchPresetsFromServer(presetName = 'Main Preset') {
  try {
    const resp = await fetch(`/api/exported_materials/presets?preset=${encodeURIComponent(presetName)}`);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    if (data?.ok && Array.isArray(data.tree)) return data;
  } catch {}
  return {
    ok: false,
    root_path: 'road_texture/exported_materials',
    presets: ['Main Preset'],
    active_preset: 'Main Preset',
    tree: cloneTree(FALLBACK_MAIN_PRESET),
  };
}

export async function openHtmlExportModal({ defaultFileName = 'road_scene.html', modeLabel = 'Export Web Scene', materials = [], sceneObjects = [], defaultCacheEnabled = true } = {}) {
  injectExportModalStyles();
  const [loadingVids, contentVids, initialPresetData] = await Promise.all([
    listMediaItems('loading_videos').catch(() => []),
    listMediaItems('content_videos').catch(() => []),
    fetchPresetsFromServer('Main Preset'),
  ]);

  return new Promise(resolve => {
    let pickedFileHandle = null;
    const objectMatList = Array.isArray(materials) ? materials : [];
    const objectChoices = Array.isArray(sceneObjects) ? sceneObjects : [];
    let presets = initialPresetData.presets || ['Main Preset'];
    let activePreset = initialPresetData.active_preset || 'Main Preset';
    let baseTree = cloneTree(initialPresetData.tree);
    let workingTree = cloneTree(initialPresetData.tree);
    const expandedCats = new Set();
    let isDirty = false;
    let pendingSlotTexDataUrl = '';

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
            <label style="display:flex;align-items:flex-start;gap:9px;cursor:pointer;font-size:12.5px;padding:8px 10px;border-radius:8px;background:rgba(15,23,42,.72);border:1px solid rgba(148,163,184,.2);margin-top:2px" title="Caches loaded scene data once so every subsequent open loads fast without waiting, and packs a pre-built cache file inside the Folder ZIP for upload.">
              <input type="checkbox" data-cache-on ${defaultCacheEnabled ? 'checked' : ''} style="accent-color:var(--blue);margin-top:2px;flex-shrink:0">
              <span>
                <span style="display:block;font-weight:600;color:var(--ink,#e2e8f0)">Enable HTML cache</span>
                <span style="display:block;font-size:11px;color:var(--muted,#94a3b8);margin-top:1px">Caches scene loading once for fast reopening &amp; bundles cache in the HTML ZIP.</span>
              </span>
            </label>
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
            ${(() => {
              const linkedHeroVids = contentVids.filter(v => (Array.isArray(v.heroTargetIds) && v.heroTargetIds.length) || v.heroLabel);
              const countLbl = linkedHeroVids.length
                ? `${linkedHeroVids.length} building-linked video(s): ${linkedHeroVids.map(v => v.heroLabel || v.name).slice(0, 3).join(', ')}`
                : 'No building-linked hero videos yet (approve a hero shoot for Content or use agent: "bind video to <building>")';
              return `<label style="display:flex;align-items:flex-start;gap:9px;cursor:pointer;font-size:12px;padding:7px 10px;border-radius:8px;background:rgba(15,23,42,.68);border:1px solid rgba(148,163,184,.2);margin-top:4px">
                <input type="checkbox" data-hero-vids-on ${linkedHeroVids.length ? 'checked' : ''} style="accent-color:var(--blue);margin-top:2px;flex-shrink:0">
                <span>
                  <span style="display:block;font-weight:600;color:var(--ink,#e2e8f0)">Bind Building Hero Videos to Interactive Selection</span>
                  <span style="display:block;font-size:11px;color:var(--muted,#94a3b8);margin-top:1px">${countLbl.replace(/</g, '&lt;')}</span>
                </span>
              </label>`;
            })()}
          </div>

          <!-- Section 5: Exported Materials (Hierarchical Preset Tree synced with disk folders) -->
          <div class="hem-sec">
            <div class="hem-row" style="justify-content:space-between;flex-wrap:wrap">
              <div class="hem-sec-t">5. Exported Materials <span data-mat-count style="font-weight:500;color:var(--muted,#94a3b8)"></span></div>
              <div class="hem-mat-bar">
                <select class="hem-sel" data-mat-preset style="width:auto;min-width:130px;padding:4px 8px;font-size:11.5px"></select>
                <button type="button" class="rs-btn hem-mat-btn-save" data-mat-save style="padding:4px 10px;font-size:11.5px" title="Save current materials tree as a preset folder on disk">Save</button>
                <button type="button" class="rs-btn" data-mat-update style="padding:4px 9px;font-size:11.5px" title="Rescan exported_materials folder on disk to load manually added folders">↻ Update</button>
                <button type="button" class="rs-btn" data-mat-add-btn style="padding:4px 9px;font-size:11.5px" title="Add a new material slot">+ Add Slot</button>
                <button type="button" class="rs-btn" data-mat-restore style="padding:4px 9px;font-size:11px" hidden>Restore</button>
              </div>
            </div>

            <!-- Inline Save Preset Prompt -->
            <div class="hem-mat-inline" data-mat-save-box hidden>
              <div style="font-size:11.5px;font-weight:600;color:var(--blue-ink,#a5b4fc)">Save Materials Preset to Disk Folder</div>
              <div class="hem-row">
                <input type="text" class="hem-inp" data-mat-save-name placeholder="Preset name (e.g. Modern Villa Preset)" style="padding:5px 8px;font-size:12px">
                <button type="button" class="rs-btn primary" data-mat-save-ok style="white-space:nowrap">Save Preset</button>
                <button type="button" class="rs-btn" data-mat-save-cancel>Cancel</button>
              </div>
            </div>

            <!-- Inline Add Material Slot Form -->
            <div class="hem-mat-inline" data-mat-slot-box hidden>
              <div style="font-size:11.5px;font-weight:600;color:var(--blue-ink,#a5b4fc)">Add New Material Slot</div>
              <div class="hem-grid2">
                <input type="text" class="hem-inp" data-slot-cat list="hemCatList" placeholder="Category (e.g. Wood, Stone…)" style="padding:5px 8px;font-size:12px">
                <input type="text" class="hem-inp" data-slot-name placeholder="Material name (e.g. Smoked Oak)" style="padding:5px 8px;font-size:12px">
              </div>
              <datalist id="hemCatList"></datalist>
              <div class="hem-row" style="flex-wrap:wrap">
                <label style="display:flex;align-items:center;gap:5px;font-size:11px">Color <input type="color" data-slot-col value="#b8895a" style="width:28px;height:22px;border:1px solid var(--line);background:none;border-radius:4px;cursor:pointer"></label>
                <label style="display:flex;align-items:center;gap:5px;font-size:11px">Rough <input type="number" data-slot-rough min="0" max="1" step="0.05" value="0.55" style="width:54px;background:var(--app);border:1px solid var(--line);border-radius:5px;color:var(--ink);padding:2px 5px;font-size:11px"></label>
                <label style="display:flex;align-items:center;gap:5px;font-size:11px">Metal <input type="number" data-slot-metal min="0" max="1" step="0.05" value="0" style="width:54px;background:var(--app);border:1px solid var(--line);border-radius:5px;color:var(--ink);padding:2px 5px;font-size:11px"></label>
                <label class="rs-btn" style="padding:3px 8px;font-size:11px;cursor:pointer">Texture… <input type="file" data-slot-file accept="image/png,image/jpeg,image/webp" hidden></label>
                <span data-slot-file-lbl style="font-size:10.5px;color:var(--muted,#94a3b8)"></span>
              </div>
              <div class="hem-row">
                <label style="font-size:11px;color:var(--muted,#94a3b8);white-space:nowrap">Scope</label>
                <select class="hem-sel" data-slot-link-obj style="padding:4px 7px;font-size:11px">
                  <option value="">All Objects (Global)</option>
                  ${objectChoices.map(o => `<option value="${(o.id || o.name).replace(/"/g, '&quot;')}" data-obj-name="${(o.name || '').replace(/"/g, '&quot;')}">Only: ${(o.name || o.id).replace(/</g, '&lt;')}</option>`).join('')}
                </select>
              </div>
              <div class="hem-row" style="justify-content:flex-end">
                <button type="button" class="rs-btn" data-slot-cancel>Cancel</button>
                <button type="button" class="rs-btn primary" data-slot-ok>Add Slot</button>
              </div>
            </div>

            <div style="font-size:11px;color:var(--muted,#94a3b8)" data-mat-hint>
              Click <b>+</b> beside any material category to expand variants and remove individual items. Folder: <code style="font-size:10.5px">${(initialPresetData.root_path || 'road_texture/exported_materials').replace(/</g, '&lt;')}</code>
            </div>
            <div class="hem-mat-tree" data-mat-tree></div>
            ${objectMatList.length ? `<div style="font-size:10.5px;color:var(--muted,#94a3b8)">Info: ${objectMatList.length} existing material(s) on scene objects (kept on their own objects — <b>not</b> added to the Client Editor preset library).</div>` : ''}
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
    const cacheChk = back.querySelector('[data-cache-on]');
    const contentChk = back.querySelector('[data-content-on]');
    const contentBox = back.querySelector('[data-content-fields]');
    const contentVidSel = back.querySelector('[data-content-vid]');
    const btnLabelInp = back.querySelector('[data-btn-label]');
    const btnStyleSel = back.querySelector('[data-btn-style]');
    const btnPosSel = back.querySelector('[data-btn-pos]');
    const btnPrev = back.querySelector('[data-btn-preview]');
    const heroVidsChk = back.querySelector('[data-hero-vids-on]');

    const matTreeEl = back.querySelector('[data-mat-tree]');
    const matCountEl = back.querySelector('[data-mat-count]');
    const matPresetSel = back.querySelector('[data-mat-preset]');
    const matSaveBtn = back.querySelector('[data-mat-save]');
    const matUpdateBtn = back.querySelector('[data-mat-update]');
    const matAddBtn = back.querySelector('[data-mat-add-btn]');
    const matRestoreBtn = back.querySelector('[data-mat-restore]');
    const matSaveBox = back.querySelector('[data-mat-save-box]');
    const matSaveName = back.querySelector('[data-mat-save-name]');
    const matSlotBox = back.querySelector('[data-mat-slot-box]');
    const catDataList = back.querySelector('#hemCatList');

    function setDirty(flag) {
      isDirty = !!flag;
      matSaveBtn.classList.toggle('dirty', isDirty);
      matSaveBtn.textContent = isDirty ? 'Save *' : 'Save';
      matRestoreBtn.hidden = !isDirty;
    }

    function syncPresetSelect() {
      matPresetSel.innerHTML = presets.map(p => `<option value="${p.replace(/"/g, '&quot;')}" ${p === activePreset ? 'selected' : ''}>${p.replace(/</g, '&lt;')}</option>`).join('');
      catDataList.innerHTML = workingTree.map(c => `<option value="${c.category.replace(/"/g, '&quot;')}">`).join('');
    }

    function renderMaterialsTree() {
      const totalVars = workingTree.reduce((s, c) => s + (c.variants?.length || 0), 0);
      matCountEl.textContent = `(${workingTree.length} categories · ${totalVars} materials)`;
      syncPresetSelect();
      matTreeEl.innerHTML = '';

      if (!workingTree.length) {
        matTreeEl.innerHTML = `<div style="font-size:11px;color:var(--muted,#94a3b8);padding:6px 2px">No materials in this export. Click <b>Restore</b> or <b>+ Add Slot</b>.</div>`;
        return;
      }

      workingTree.forEach((cat, ci) => {
        const isOpen = expandedCats.has(cat.category);
        const catEl = document.createElement('div');
        catEl.className = 'hem-mat-cat';
        const firstVar = cat.variants[0] || {};
        const catThumb = cat.thumbnail || firstVar.thumbnail || firstVar.textureDataUrl || '';
        const catThumbHtml = catThumb
          ? `<img class="hem-mat-thumb" src="${catThumb}" alt="">`
          : `<div class="hem-mat-thumb" style="background:${firstVar.color || '#475569'}"></div>`;

        catEl.innerHTML = `
          <div class="hem-mat-cat-row">
            <button type="button" class="hem-mat-exp" data-cat-toggle title="${isOpen ? 'Collapse' : 'Expand'} ${cat.category}">${isOpen ? '−' : '+'}</button>
            ${catThumbHtml}
            <span class="hem-mat-name" title="${cat.category.replace(/"/g, '&quot;')}">${cat.category.replace(/</g, '&lt;')} <span style="color:var(--muted,#94a3b8);font-weight:400">(${cat.variants.length})</span></span>
            <button type="button" class="rs-icon-btn" data-cat-rm title="Remove entire ${cat.category} category from this export" style="width:22px;height:22px">×</button>
          </div>
        `;

        catEl.querySelector('[data-cat-toggle]').onclick = () => {
          if (expandedCats.has(cat.category)) expandedCats.delete(cat.category);
          else expandedCats.add(cat.category);
          renderMaterialsTree();
        };

        catEl.querySelector('[data-cat-rm]').onclick = () => {
          workingTree.splice(ci, 1);
          setDirty(true);
          renderMaterialsTree();
        };

        if (isOpen) {
          const chBox = document.createElement('div');
          chBox.className = 'hem-mat-children';
          cat.variants.forEach((v, vi) => {
            const vEl = document.createElement('div');
            vEl.className = 'hem-mat-var';
            const vThumb = v.thumbnail || v.textureDataUrl || '';
            const vThumbHtml = vThumb
              ? `<img class="hem-mat-thumb" src="${vThumb}" alt="">`
              : `<div class="hem-mat-thumb" style="background:${v.color || '#475569'}"></div>`;
            const curLink = Array.isArray(v.linkedObjectIds) && v.linkedObjectIds.length ? v.linkedObjectIds[0] : (Array.isArray(v.linkedObjectNames) && v.linkedObjectNames.length ? v.linkedObjectNames[0] : '');
            const scopeOpts = `<option value="">Global</option>` + objectChoices.map(o => {
              const val = o.id || o.name;
              const sel = (v.linkedObjectIds?.includes(o.id) || v.linkedObjectNames?.includes(o.name) || curLink === val) ? 'selected' : '';
              return `<option value="${val.replace(/"/g, '&quot;')}" data-obj-name="${(o.name || '').replace(/"/g, '&quot;')}" ${sel}>🔒 ${(o.name || o.id).replace(/</g, '&lt;')}</option>`;
            }).join('');
            vEl.innerHTML = `
              ${vThumbHtml}
              <span class="hem-mat-name" title="${v.name.replace(/"/g, '&quot;')}">${v.name.replace(/</g, '&lt;')}</span>
              <span class="hem-mat-meta">R:${Number(v.roughness ?? 0.5).toFixed(2)} M:${Number(v.metalness ?? 0).toFixed(2)}</span>
              ${objectChoices.length ? `<select class="hem-sel" data-var-link title="Scope material to specific object only" style="width:auto;max-width:125px;padding:2px 5px;font-size:10.5px">${scopeOpts}</select>` : ''}
              <button type="button" class="rs-icon-btn" data-var-rm title="Remove ${v.name} from this export" style="width:22px;height:22px">×</button>
            `;
            const linkSel = vEl.querySelector('[data-var-link]');
            if (linkSel) {
              linkSel.onchange = () => {
                const val = linkSel.value;
                const opt = linkSel.selectedOptions[0];
                const nm = opt?.dataset?.objName || '';
                v.linkedObjectIds = val ? [val] : [];
                v.linkedObjectNames = nm ? [nm] : [];
                setDirty(true);
              };
            }
            vEl.querySelector('[data-var-rm]').onclick = () => {
              cat.variants.splice(vi, 1);
              if (!cat.variants.length) workingTree.splice(ci, 1);
              setDirty(true);
              renderMaterialsTree();
            };
            chBox.appendChild(vEl);
          });
          catEl.appendChild(chBox);
        }

        matTreeEl.appendChild(catEl);
      });
    }

    async function loadPresetFromDisk(name) {
      const data = await fetchPresetsFromServer(name);
      presets = data.presets || ['Main Preset'];
      activePreset = data.active_preset || name;
      baseTree = cloneTree(data.tree);
      workingTree = cloneTree(data.tree);
      setDirty(false);
      renderMaterialsTree();
    }

    matPresetSel.onchange = () => loadPresetFromDisk(matPresetSel.value);

    matUpdateBtn.onclick = async () => {
      matUpdateBtn.disabled = true;
      matUpdateBtn.textContent = '↻ Updating…';
      try {
        await loadPresetFromDisk(activePreset);
      } finally {
        matUpdateBtn.disabled = false;
        matUpdateBtn.textContent = '↻ Update';
      }
    };

    matRestoreBtn.onclick = () => {
      workingTree = cloneTree(baseTree);
      setDirty(false);
      renderMaterialsTree();
    };

    // Save Preset flow (prompts for name, writes folder hierarchy on disk)
    matSaveBtn.onclick = () => {
      matSlotBox.hidden = true;
      matSaveBox.hidden = !matSaveBox.hidden;
      if (!matSaveBox.hidden) {
        matSaveName.value = activePreset === 'Main Preset' ? 'Custom Preset 1' : activePreset;
        matSaveName.focus();
        matSaveName.select();
      }
    };
    back.querySelector('[data-mat-save-cancel]').onclick = () => { matSaveBox.hidden = true; };
    back.querySelector('[data-mat-save-ok]').onclick = async () => {
      const name = (matSaveName.value || '').trim();
      if (!name) { matSaveName.focus(); return; }
      const saveOkBtn = back.querySelector('[data-mat-save-ok]');
      saveOkBtn.disabled = true;
      saveOkBtn.textContent = 'Saving…';
      try {
        const resp = await fetch('/api/exported_materials/save_preset', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, categories: workingTree }),
        });
        if (resp.ok) {
          const data = await resp.json();
          presets = data.presets || presets;
          activePreset = data.active_preset || name;
          baseTree = cloneTree(data.tree || workingTree);
          workingTree = cloneTree(data.tree || workingTree);
        } else {
          // Offline fallback: keep preset in-session
          if (!presets.includes(name)) presets.push(name);
          activePreset = name;
          baseTree = cloneTree(workingTree);
        }
        setDirty(false);
        matSaveBox.hidden = true;
        renderMaterialsTree();
      } catch {
        if (!presets.includes(name)) presets.push(name);
        activePreset = name;
        baseTree = cloneTree(workingTree);
        setDirty(false);
        matSaveBox.hidden = true;
        renderMaterialsTree();
      } finally {
        saveOkBtn.disabled = false;
        saveOkBtn.textContent = 'Save Preset';
      }
    };

    // Add New Material Slot flow
    matAddBtn.onclick = () => {
      matSaveBox.hidden = true;
      matSlotBox.hidden = !matSlotBox.hidden;
      pendingSlotTexDataUrl = '';
      back.querySelector('[data-slot-file-lbl]').textContent = '';
    };
    back.querySelector('[data-slot-cancel]').onclick = () => { matSlotBox.hidden = true; };
    back.querySelector('[data-slot-file]').onchange = e => {
      const f = e.target.files?.[0];
      if (!f) return;
      back.querySelector('[data-slot-file-lbl]').textContent = f.name;
      const fr = new FileReader();
      fr.onload = () => { pendingSlotTexDataUrl = String(fr.result || ''); };
      fr.readAsDataURL(f);
    };
    back.querySelector('[data-slot-ok]').onclick = () => {
      const catName = (back.querySelector('[data-slot-cat]').value || 'Custom').trim() || 'Custom';
      const matName = (back.querySelector('[data-slot-name]').value || 'New Material').trim() || 'New Material';
      const color = back.querySelector('[data-slot-col]').value || '#94a3b8';
      const roughness = Math.max(0, Math.min(1, Number(back.querySelector('[data-slot-rough]').value) || 0.55));
      const metalness = Math.max(0, Math.min(1, Number(back.querySelector('[data-slot-metal]').value) || 0));

      let cat = workingTree.find(c => c.category.toLowerCase() === catName.toLowerCase());
      if (!cat) {
        cat = { category: catName, thumbnail: pendingSlotTexDataUrl, variants: [] };
        workingTree.push(cat);
      }
      const linkSel = back.querySelector('[data-slot-link-obj]');
      const linkVal = linkSel?.value || '';
      const linkName = linkSel?.selectedOptions?.[0]?.dataset?.objName || '';
      cat.variants.push({
        id: `custom/${catName}/${matName}_${Date.now()}`,
        name: matName,
        category: cat.category,
        color,
        roughness,
        metalness,
        opacity: 1.0,
        thumbnail: pendingSlotTexDataUrl,
        textureDataUrl: pendingSlotTexDataUrl,
        linkedObjectIds: linkVal ? [linkVal] : [],
        linkedObjectNames: linkName ? [linkName] : [],
      });
      expandedCats.add(cat.category);
      setDirty(true);
      matSlotBox.hidden = true;
      back.querySelector('[data-slot-name]').value = '';
      pendingSlotTexDataUrl = '';
      renderMaterialsTree();
    };

    renderMaterialsTree();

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
        cacheEnabled: cacheChk ? !!cacheChk.checked : true,
        contentEnabled: contentChk.checked,
        contentVideoId: contentChk.checked ? contentVidSel.value : '',
        buttonLabel: btnLabelInp.value.trim() || '▶ Watch Video',
        buttonStyle: btnStyleSel.value,
        buttonPosition: btnPosSel.value,
        includeHeroVideos: heroVidsChk ? !!heroVidsChk.checked : true,
        heroVideos: (heroVidsChk?.checked !== false)
          ? contentVids.filter(v => (Array.isArray(v.heroTargetIds) && v.heroTargetIds.length) || v.heroLabel)
              .map(v => ({ id: v.id, name: v.name, heroTargetIds: v.heroTargetIds || [], heroLabel: v.heroLabel || '' }))
          : [],
        exportedMaterialsPreset: activePreset,
        exportedMaterials: cloneTree(workingTree),
        objectMaterials: objectMatList,
      });
    };
  });
}

async function fetchAsDataUrl(url) {
  if (!url || url.startsWith('data:')) return url || '';
  try {
    const r = await fetch(url);
    if (!r.ok) return '';
    return await blobToDataUrl(await r.blob());
  } catch {
    return '';
  }
}

// Injects selected UI Theme, Exported Materials hierarchical library, scoped Object Materials,
// Looping Video Loading Screen (+ Enter Website button), and optional Content Video Button into the exported HTML!
export async function applyHtmlExportCustomizations(html, opts) {
  if (!opts) return html;
  let out = html;
  const theme = UI_THEMES[opts.themeKey];
  if (theme?.css) {
    out = out.replace('</head>', `<style id="rta-ui-theme">${theme.css}</style></head>`);
  }

  let extraBody = '';

  // 5a. Hierarchical Exported Materials library (inlined as data URLs for standalone HTML)
  if (Array.isArray(opts.exportedMaterials) && opts.exportedMaterials.length) {
    const packed = [];
    for (const cat of opts.exportedMaterials) {
      const pVars = [];
      for (const v of (cat.variants || [])) {
        const [thumbData, mapData, normData, roughData] = await Promise.all([
          fetchAsDataUrl(v.textureDataUrl || v.thumbnail),
          fetchAsDataUrl(v.textureDataUrl || v.map),
          fetchAsDataUrl(v.normalMap),
          fetchAsDataUrl(v.roughnessMap),
        ]);
        pVars.push({
          id: v.id,
          name: v.name,
          category: cat.category,
          color: v.color,
          roughness: v.roughness,
          metalness: v.metalness,
          opacity: v.opacity ?? 1.0,
          transmission: v.transmission ?? 0.0,
          sheen: v.sheen ?? 0.0,
          clearcoat: v.clearcoat ?? 0.0,
          repeat: v.repeat || [2, 2],
          thumbnail: thumbData,
          map: mapData,
          normalMap: normData,
          roughnessMap: roughData,
          ...(Array.isArray(v.linkedObjectIds) && v.linkedObjectIds.length ? { linkedObjectIds: [...v.linkedObjectIds] } : {}),
          ...(Array.isArray(v.linkedObjectNames) && v.linkedObjectNames.length ? { linkedObjectNames: [...v.linkedObjectNames] } : {}),
        });
      }
      if (pVars.length) packed.push({
        category: cat.category,
        ...(Array.isArray(cat.linkedObjectIds) && cat.linkedObjectIds.length ? { linkedObjectIds: [...cat.linkedObjectIds] } : {}),
        ...(Array.isArray(cat.linkedObjectNames) && cat.linkedObjectNames.length ? { linkedObjectNames: [...cat.linkedObjectNames] } : {}),
        variants: pVars,
      });
    }
    const safeJson = JSON.stringify({ preset: opts.exportedMaterialsPreset || 'Main Preset', categories: packed }).replace(/</g, '\\u003c');
    out = out.replace('</head>', `<script id="rta-exported-materials">window.__RTA_EXPORTED_MATERIALS__=${safeJson};</script>\n</head>`);
  }

  // 5b. Imported Object Materials (scoped strictly to their owning objects only)
  if (Array.isArray(opts.objectMaterials) && opts.objectMaterials.length) {
    const safeObjJson = JSON.stringify(opts.objectMaterials).replace(/</g, '\\u003c');
    out = out.replace('</head>', `<script id="rta-object-materials">window.__RTA_OBJECT_MATERIALS__=${safeObjJson};</script>\n</head>`);
  }

  // 3. Video Loading Screen (replaces boring bar, loops while scene loads in background, then shows UI-styled Enter Website button)
  if (opts.loadingMode === 'video' && opts.loadingVideoId) {
    const item = await getMediaItem(opts.loadingVideoId).catch(() => null);
    if (item?.blob) {
      const dataUrl = await blobToDataUrl(item.blob);
      const t = UI_THEMES[opts.themeKey] || UI_THEMES.glassDark;
      out = out.replace('</head>', `<style id="rta-vid-load-css">#loadScreen,#loading{display:none!important}</style>\n</head>`);
      extraBody += `
<div id="rtaVideoLoader" style="position:fixed;inset:0;z-index:99999;background:#000;display:flex;align-items:center;justify-content:center;transition:opacity .55s ease;will-change:opacity;transform:translateZ(0)">
  <video id="rtaLoadVideoEl" autoplay muted loop playsinline preload="auto" style="width:100%;height:100%;object-fit:cover;will-change:transform;transform:translateZ(0)"></video>
  <div style="position:absolute;bottom:48px;left:50%;transform:translateX(-50%);text-align:center;z-index:2;display:flex;flex-direction:column;align-items:center;gap:10px">
    <div id="rtaLoadHint" style="color:${t.ink};font:600 13px/1.4 system-ui,sans-serif;background:rgba(11,17,32,.86);border:1px solid ${t.border};padding:9px 22px;border-radius:999px;box-shadow:0 8px 28px rgba(0,0,0,.55)">Loading 3D Experience…</div>
    <button id="rtaEnterSiteBtn" type="button" style="display:none;cursor:pointer;padding:13px 34px;border-radius:999px;border:1px solid ${t.border};background:rgba(11,17,32,.90);color:${t.ink};font:700 15px/1 system-ui,sans-serif;letter-spacing:.05em;box-shadow:0 12px 36px rgba(0,0,0,.6),0 0 22px ${t.accent}44;transition:transform .18s ease,box-shadow .18s ease">Enter Website →</button>
  </div>
</div>
<script>
(function(){
  window.__rtaVideoLoaderActive=true;
  var ov=document.getElementById('rtaVideoLoader'), hint=document.getElementById('rtaLoadHint'), btn=document.getElementById('rtaEnterSiteBtn'), vid=document.getElementById('rtaLoadVideoEl');
  var rawData=${JSON.stringify(dataUrl)};
  var objUrl=null;
  var startVid=function(src){
    if(!vid) return;
    vid.muted=true; vid.defaultMuted=true; vid.loop=true; vid.playsInline=true;
    vid.src=src;
    vid.play().catch(function(){});
  };
  fetch(rawData).then(function(r){ return r.blob(); }).then(function(b){
    objUrl=URL.createObjectURL(b);
    startVid(objUrl);
  }).catch(function(){ startVid(rawData); });
  var shown=false;
  var showEnter=function(){
    if(shown) return;
    shown=true;
    if(hint) hint.style.display='none';
    if(btn){ btn.style.display='inline-flex'; btn.style.alignItems='center'; btn.style.gap='8px'; }
  };
  window.addEventListener('rta-scene-loaded', showEnter);
  var iv=setInterval(function(){
    var ls=document.getElementById('loadScreen');
    if(!ls || ls.style.opacity==='0'){ clearInterval(iv); showEnter(); }
  }, 350);
  if(btn){
    btn.onmouseenter=function(){ btn.style.transform='scale(1.04)'; };
    btn.onmouseleave=function(){ btn.style.transform='scale(1)'; };
    btn.onclick=function(){
      clearInterval(iv);
      window.__rtaVideoLoaderActive=false;
      window.roadViewer?.invalidate?.();
      ov.style.opacity='0';
      setTimeout(function(){ if(vid) vid.pause(); if(objUrl) URL.revokeObjectURL(objUrl); ov.remove(); }, 560);
    };
  }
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
  <video id="rtaContentVidEl" controls playsinline style="width:100%;height:100%;object-fit:contain"></video>
  <button id="rtaContentVidClose" type="button" style="position:absolute;top:18px;right:20px;padding:8px 16px;border-radius:8px;border:1px solid rgba(255,255,255,.35);background:rgba(15,23,42,.82);color:#fff;font:600 13px system-ui,sans-serif;cursor:pointer">✕ Return to Scene</button>
</div>
<script>
(function(){
  var btn=document.getElementById('rtaContentVidBtn'), mod=document.getElementById('rtaContentVidModal'), vid=document.getElementById('rtaContentVidEl'), cls=document.getElementById('rtaContentVidClose');
  var rawData=${JSON.stringify(dataUrl)};
  try{
    var parts=rawData.split(','), mime=(parts[0].match(/:(.*?);/)||[])[1]||'video/webm';
    var bin=atob(parts[1]), arr=new Uint8Array(bin.length);
    for(var i=0;i<bin.length;i++) arr[i]=bin.charCodeAt(i);
    if(vid) vid.src=URL.createObjectURL(new Blob([arr],{type:mime}));
  }catch(_e){ if(vid) vid.src=rawData; }
  var hide=function(){ if(vid){ vid.pause(); vid.currentTime=0; } if(mod) mod.style.display='none'; };
  if(btn) btn.onclick=function(){ if(mod) mod.style.display='flex'; if(vid) vid.play().catch(function(){}); };
  if(cls) cls.onclick=hide;
  if(vid) vid.onended=hide;
})();
</script>`;
    }
  }

  // 5. Building-Linked Hero Videos (clicking a building reveals its bound showcase/trailer video button)
  if (opts.includeHeroVideos !== false && Array.isArray(opts.heroVideos) && opts.heroVideos.length) {
    const packedHeroes = [];
    for (const hv of opts.heroVideos) {
      let dataUrl = hv.dataUrl || '';
      if (!dataUrl && hv.id) {
        const item = await getMediaItem(hv.id).catch(() => null);
        if (item?.blob) dataUrl = await blobToDataUrl(item.blob);
      }
      if (!dataUrl) continue;
      packedHeroes.push({
        id: hv.id || '',
        name: hv.name || hv.heroLabel || 'Building Showcase',
        heroTargetIds: Array.isArray(hv.heroTargetIds) ? hv.heroTargetIds.map(String) : [],
        heroLabel: hv.heroLabel || '',
        dataUrl,
      });
    }
    if (packedHeroes.length) {
      const bStyle = (BUTTON_STYLES[opts.buttonStyle] || BUTTON_STYLES.glassPill).css;
      extraBody += `
<button id="rtaHeroVidBtn" type="button" style="display:none;position:fixed;bottom:76px;left:50%;transform:translateX(-50%);z-index:8810;cursor:pointer;font-family:system-ui,sans-serif;${bStyle}"></button>
<div id="rtaHeroVidModal" style="position:fixed;inset:0;z-index:99998;background:#000;display:none;align-items:center;justify-content:center">
  <video id="rtaHeroVidEl" controls playsinline style="width:100%;height:100%;object-fit:contain"></video>
  <button id="rtaHeroVidClose" type="button" style="position:absolute;top:18px;right:20px;padding:8px 16px;border-radius:8px;border:1px solid rgba(255,255,255,.35);background:rgba(15,23,42,.82);color:#fff;font:600 13px system-ui,sans-serif;cursor:pointer">✕ Return to Scene</button>
</div>
<script>
(function(){
  var heroes=${JSON.stringify(packedHeroes)};
  window.__RTA_HERO_VIDEOS__=heroes;
  var btn=document.getElementById('rtaHeroVidBtn'), mod=document.getElementById('rtaHeroVidModal'), vid=document.getElementById('rtaHeroVidEl'), cls=document.getElementById('rtaHeroVidClose');
  var activeUrl=null, currentHero=null;
  var norm=function(s){ return String(s||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim(); };
  var matchHero=function(detail){
    if(!detail) return null;
    var ids=[detail.copy_id,detail.object_id,detail.placement_id,detail.id].filter(Boolean).map(String);
    var dName=norm((detail.properties&&detail.properties.name)||detail.name||detail.building||'');
    for(var i=0;i<heroes.length;i++){
      var h=heroes[i];
      if(h.heroTargetIds && h.heroTargetIds.some(function(tid){ return ids.indexOf(String(tid))!==-1; })) return h;
      var hl=norm(h.heroLabel);
      if(hl && dName && (dName.indexOf(hl)!==-1 || hl.indexOf(dName)!==-1)) return h;
    }
    return null;
  };
  var hideModal=function(){ if(vid){ vid.pause(); vid.currentTime=0; } if(mod) mod.style.display='none'; };
  window.addEventListener('road-building-selected',function(e){
    var h=matchHero(e&&e.detail);
    currentHero=h;
    if(!btn) return;
    if(!h){ btn.style.display='none'; return; }
    var lbl=h.heroLabel||h.name||'Building';
    btn.textContent='▶ Watch '+lbl+' Video';
    btn.style.display='inline-flex';
  });
  window.addEventListener('road-building-cleared',function(){ currentHero=null; if(btn) btn.style.display='none'; });
  if(btn) btn.onclick=function(){
    if(!currentHero||!vid) return;
    if(activeUrl){ try{ URL.revokeObjectURL(activeUrl); }catch(_e){} activeUrl=null; }
    try{
      var parts=currentHero.dataUrl.split(','), mime=(parts[0].match(/:(.*?);/)||[])[1]||'video/webm';
      var bin=atob(parts[1]), arr=new Uint8Array(bin.length);
      for(var i=0;i<bin.length;i++) arr[i]=bin.charCodeAt(i);
      activeUrl=URL.createObjectURL(new Blob([arr],{type:mime}));
      vid.src=activeUrl;
    }catch(_e){ vid.src=currentHero.dataUrl; }
    if(mod) mod.style.display='flex';
    vid.play().catch(function(){});
  };
  if(cls) cls.onclick=hideModal;
  if(vid) vid.onended=hideModal;
})();
</script>`;
    }
  }

  if (extraBody) {
    out = out.replace('</body>', `${extraBody}\n</body>`);
  }
  return out;
}
