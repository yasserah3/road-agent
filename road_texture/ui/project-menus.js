// Topbar File & Help Menus, Unified Full-System Project Manager,
// Blender-style Preferences Hover Window (UI Themes, Disk/GPU/CPU/Memory/3D Quality, Manual, System, Update),
// Live 3D Scene & System Analyzer Hover Window, and About Hover Window.

const PREFS_KEY = 'rta_system_preferences_v1';
const PROJ_LIST_KEY = 'rta_full_projects_v1';
const ACTIVE_PROJ_KEY = 'rta_active_project_meta_v1';
const APP_VERSION_FALLBACK = 'v2.6.0';

const UI_THEMES = {
  'midnight-cyan': {
    name: 'Midnight Cyan',
    desc: 'Deep navy surfaces with crisp cyan accents (default studio look)',
    swatches: ['#091119', '#0e1924', '#38bdf8'],
    vars: {
      '--app': '#0b121b', '--panel': '#111a26', '--panel-2': '#172334', '--field': '#080f18',
      '--line': '#24364a', '--ink': '#e6eef6', '--muted': '#94a8bd', '--faint': '#64798f',
      '--view': '#16212e', '--view-2': '#101822', '--blue': '#38bdf8', '--blue-ink': '#7dd3fc',
    },
  },
  'obsidian-dark': {
    name: 'Obsidian Dark',
    desc: 'Neutral charcoal desktop palette for color-accurate 3D inspection',
    swatches: ['#1e2226', '#262b30', '#3d7be0'],
    vars: {
      '--app': '#1E2226', '--panel': '#262B30', '--panel-2': '#2E343A', '--field': '#1A1E22',
      '--line': '#383F46', '--ink': '#E4E7EA', '--muted': '#98A0A8', '--faint': '#6C747C',
      '--view': '#34393F', '--view-2': '#2A2F34', '--blue': '#3D7BE0', '--blue-ink': '#8FB6F2',
    },
  },
  'blender-dark': {
    name: 'Blender Dark',
    desc: 'Inspired by Blender 4.x dark workspace with crisp blue highlights',
    swatches: ['#1d1d1d', '#303030', '#4772b3'],
    vars: {
      '--app': '#1d1d1d', '--panel': '#2b2b2b', '--panel-2': '#383838', '--field': '#181818',
      '--line': '#444444', '--ink': '#e6e6e6', '--muted': '#a6a6a6', '--faint': '#777777',
      '--view': '#242424', '--view-2': '#1b1b1b', '--blue': '#4772b3', '--blue-ink': '#8fb6f2',
    },
  },
  'studio-graphite': {
    name: 'Studio Graphite',
    desc: 'Warm slate graphite with amber-gold architectural accents',
    swatches: ['#181715', '#252320', '#eab308'],
    vars: {
      '--app': '#171614', '--panel': '#22201d', '--panel-2': '#2d2a26', '--field': '#12110f',
      '--line': '#3c3730', '--ink': '#f1ede6', '--muted': '#a89f91', '--faint': '#787065',
      '--view': '#272420', '--view-2': '#1c1a17', '--blue': '#eab308', '--blue-ink': '#fde047',
    },
  },
  'emerald-synth': {
    name: 'Emerald Synth',
    desc: 'Deep forest obsidian with vibrant teal-emerald highlights',
    swatches: ['#071311', '#0e221e', '#10b981'],
    vars: {
      '--app': '#071311', '--panel': '#0d1f1b', '--panel-2': '#142d28', '--field': '#050e0c',
      '--line': '#1f423a', '--ink': '#e4f5f0', '--muted': '#8bb5aa', '--faint': '#5a8076',
      '--view': '#122924', '--view-2': '#0a1916', '--blue': '#10b981', '--blue-ink': '#6ee7b7',
    },
  },
  'daylight-pro': {
    name: 'Daylight Pro',
    desc: 'High-clarity light studio interface for bright environments',
    swatches: ['#f1f5f9', '#ffffff', '#0284c7'],
    vars: {
      '--app': '#e8edf3', '--panel': '#f8fafc', '--panel-2': '#e2e8f0', '--field': '#ffffff',
      '--line': '#cbd5e1', '--ink': '#0f172a', '--muted': '#475569', '--faint': '#64748b',
      '--view': '#dde4ec', '--view-2': '#cfd8e3', '--blue': '#0284c7', '--blue-ink': '#0369a1',
    },
  },
};

const QUALITY_LEVELS = [
  { id: 'low', label: 'Low', desc: '0.75× DPR · 1024px shadows · Fast integrated GPU' },
  { id: 'medium', label: 'Medium', desc: '1.0× DPR · 2048px shadows · Balanced speed & clarity' },
  { id: 'high', label: 'High', desc: '1.5× DPR · 3072px shadows · Live reflections & sharp AA' },
  { id: 'extra_high', label: 'Extra High', desc: '2.0× DPR · 4096px ultra shadows · Full detail, no heavy LOD' },
];

const CSS = `
.rta-menubar{display:flex;align-items:center;gap:2px;margin-left:4px}
.rta-menu-item{position:relative}
.rta-menu-trigger{background:transparent;border:1px solid transparent;color:var(--ink);font-size:12.5px;font-weight:500;padding:4px 9px;border-radius:5px;cursor:pointer;line-height:1.2}
.rta-menu-trigger:hover,.rta-menu-trigger[aria-expanded="true"]{background:var(--panel-2);border-color:var(--line);color:var(--ink)}
.rta-menu-drop{position:absolute;top:calc(100% + 4px);left:0;min-width:228px;background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:5px;box-shadow:0 16px 40px rgba(0,0,0,.55);z-index:10050;display:flex;flex-direction:column;gap:2px}
.rta-menu-drop button{display:flex;align-items:center;justify-content:space-between;gap:14px;width:100%;background:transparent;border:0;color:var(--ink);font-size:12.5px;padding:7px 10px;border-radius:6px;cursor:pointer;text-align:left}
.rta-menu-drop button:hover{background:var(--panel-2);color:var(--blue-ink)}
.rta-menu-drop kbd,.rta-menu-drop small{font-size:10.5px;color:var(--muted);font-family:ui-monospace,Menlo,monospace}
.rta-menu-sep{height:1px;background:var(--line);margin:4px 6px}
.rta-proj-pill{font-size:11.5px;color:var(--muted);background:var(--field);border:1px solid var(--line);border-radius:999px;padding:2px 9px;max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-left:4px}
.rta-float-win{position:fixed;z-index:10040;background:var(--panel);color:var(--ink);border:1px solid var(--blue);border-radius:12px;box-shadow:0 24px 64px rgba(0,0,0,.68);display:flex;flex-direction:column;overflow:hidden;min-width:340px;max-width:95vw;max-height:90vh}
.rta-float-win[hidden]{display:none!important}
.rta-fw-head{display:flex;align-items:center;gap:10px;padding:10px 14px;background:var(--panel-2);border-bottom:1px solid var(--line);cursor:move;user-select:none;flex-shrink:0}
.rta-fw-head h2{margin:0;font-size:14px;font-weight:600;color:var(--ink)}
.rta-fw-head .rta-fw-sub{font-size:11.5px;color:var(--muted)}
.rta-fw-close{margin-left:auto;width:28px;height:28px;border-radius:6px;border:1px solid transparent;background:transparent;color:var(--muted);font-size:18px;line-height:1;cursor:pointer}
.rta-fw-close:hover{border-color:var(--line);color:var(--ink);background:var(--field)}
.rta-fw-tabs{display:flex;gap:4px;padding:0 12px;border-bottom:1px solid var(--line);background:var(--panel);flex-shrink:0;overflow-x:auto}
.rta-fw-tabs button{background:none;border:0;border-bottom:2px solid transparent;padding:9px 12px;color:var(--muted);font-size:12.5px;font-weight:500;cursor:pointer;white-space:nowrap}
.rta-fw-tabs button:hover{color:var(--ink)}
.rta-fw-tabs button.active{color:var(--blue-ink);border-bottom-color:var(--blue);font-weight:600}
.rta-fw-body{flex:1;min-height:0;overflow:auto;padding:14px 16px}
.rta-fw-pane[hidden]{display:none!important}
.rta-pref-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px;margin-bottom:14px}
.rta-theme-card{display:flex;flex-direction:column;gap:6px;padding:10px;border-radius:9px;border:1.5px solid var(--line);background:var(--field);color:var(--ink);text-align:left;cursor:pointer}
.rta-theme-card:hover{border-color:var(--blue)}
.rta-theme-card.active{border-color:var(--blue);box-shadow:0 0 0 2px rgba(56,189,248,.28)}
.rta-theme-swatches{display:flex;gap:5px}
.rta-theme-swatches i{width:22px;height:14px;border-radius:4px;border:1px solid rgba(255,255,255,.18);display:block}
.rta-theme-card strong{font-size:12.5px}
.rta-theme-card small{font-size:11px;color:var(--muted);line-height:1.3}
.rta-pref-section{border:1px solid var(--line);border-radius:9px;background:var(--field);padding:12px 14px;margin-bottom:12px}
.rta-pref-section h4{margin:0 0 8px;font-size:12.5px;color:var(--blue-ink);text-transform:uppercase;letter-spacing:.05em}
.rta-pref-row{display:grid;grid-template-columns:190px 1fr 90px;gap:10px;align-items:center;padding:5px 0;font-size:12.5px}
.rta-pref-row label{color:var(--muted)}
.rta-pref-row select,.rta-pref-row input[type=text]{background:var(--panel);color:var(--ink);border:1px solid var(--line);border-radius:6px;padding:5px 8px;width:100%}
.rta-pref-row input[type=range]{width:100%;accent-color:var(--blue)}
.rta-pref-val{text-align:right;font-family:ui-monospace,Menlo,monospace;font-size:12px;color:var(--ink)}
.rta-q-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:6px}
.rta-q-btn{display:flex;flex-direction:column;gap:3px;padding:9px 10px;border-radius:8px;border:1.5px solid var(--line);background:var(--panel);color:var(--ink);text-align:left;cursor:pointer}
.rta-q-btn:hover{border-color:var(--blue)}
.rta-q-btn.active{border-color:var(--blue);background:var(--panel-2);box-shadow:0 0 0 2px rgba(56,189,248,.25)}
.rta-q-btn strong{font-size:12.5px}
.rta-q-btn small{font-size:10.5px;color:var(--muted);line-height:1.25}
.rta-an-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px}
.rta-an-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:8px;margin-bottom:12px}
.rta-an-card{border:1px solid var(--line);border-radius:8px;padding:9px 11px;background:var(--field)}
.rta-an-card small{display:block;font-size:10.5px;color:var(--muted);text-transform:uppercase;letter-spacing:.05em}
.rta-an-card b{display:block;font-size:18px;font-variant-numeric:tabular-nums;margin-top:2px;color:var(--ink)}
.rta-an-card span{display:block;font-size:11px;color:var(--muted);margin-top:2px}
.rta-meter{height:6px;border-radius:999px;background:var(--panel-2);overflow:hidden;margin-top:5px}
.rta-meter i{display:block;height:100%;background:var(--blue);border-radius:999px;transition:width .25s ease}
.rta-an-table{width:100%;border-collapse:collapse;font-size:12px;font-variant-numeric:tabular-nums}
.rta-an-table th{text-align:left;padding:6px 8px;border-bottom:1px solid var(--line);color:var(--muted);font-weight:600;font-size:11px;text-transform:uppercase;letter-spacing:.04em;position:sticky;top:0;background:var(--panel)}
.rta-an-table td{padding:6px 8px;border-bottom:1px solid rgba(255,255,255,.05);color:var(--ink)}
.rta-an-table .num{text-align:right;font-family:ui-monospace,Menlo,monospace}
.rta-proj-modal{background:var(--panel);color:var(--ink);border:1px solid var(--blue);border-radius:12px;padding:18px 20px;max-width:560px;width:92vw;box-shadow:0 24px 64px rgba(0,0,0,.68)}
.rta-proj-modal::backdrop{background:rgba(2,6,14,.72);backdrop-filter:blur(4px)}
.rta-proj-modal h3{margin:0 0 8px;font-size:15.5px;color:var(--blue-ink)}
.rta-proj-list{display:flex;flex-direction:column;gap:6px;max-height:320px;overflow:auto;margin:10px 0}
.rta-proj-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 11px;border-radius:8px;border:1px solid var(--line);background:var(--field)}
.rta-proj-row strong{display:block;font-size:13px}
.rta-proj-row small{display:block;font-size:11px;color:var(--muted)}
.rta-toast-sys{position:fixed;bottom:22px;right:22px;z-index:10090;background:var(--panel-2);color:var(--ink);border:1px solid var(--blue);border-radius:8px;padding:9px 14px;font-size:12.5px;box-shadow:0 12px 32px rgba(0,0,0,.55);transition:opacity .2s}
.rta-toast-sys[hidden]{display:none!important}
.rta-man-wrap{display:grid;grid-template-columns:200px 1fr;gap:12px;height:460px}
.rta-man-toc{border-right:1px solid var(--line);padding-right:10px;overflow:auto}
.rta-man-toc input{width:100%;background:var(--field);color:var(--ink);border:1px solid var(--line);border-radius:6px;padding:6px 8px;margin-bottom:8px;font-size:12px}
.rta-man-toc a{display:block;padding:5px 7px;border-radius:5px;color:var(--muted);text-decoration:none;font-size:12px}
.rta-man-toc a:hover,.rta-man-toc a.on{background:var(--panel-2);color:var(--blue-ink)}
.rta-man-content{overflow:auto;padding-right:8px;font-size:12.5px;line-height:1.55}
.rta-man-content h3{font-size:15px;margin:14px 0 6px;color:var(--blue-ink)}
.rta-up-dl{display:grid;grid-template-columns:max-content 1fr;gap:5px 14px;margin:0;font-size:12.5px}
.rta-up-dl dt{color:var(--muted)}
.rta-up-dl dd{margin:0;word-break:break-all;color:var(--ink)}
.rta-up-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:10px 0}
.rta-up-ask{border:1px solid rgba(251,191,36,.45);background:rgba(251,191,36,.08);border-radius:8px;padding:10px 12px;margin:8px 0}
.rta-up-busy{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:8px;border:1px solid rgba(56,189,248,.5);background:rgba(56,189,248,.1);margin:8px 0;font-size:12.5px}
.rta-up-spin{width:14px;height:14px;border-radius:50%;border:2px solid rgba(125,211,252,.35);border-top-color:#7dd3fc;animation:rta-up-spin .9s linear infinite;flex:none}
@keyframes rta-up-spin{to{transform:rotate(360deg)}}
.rta-up-ok{color:#34d399;font-weight:600}
.rta-up-bad{color:#f87171;font-weight:600}
.rta-up-log{white-space:pre-wrap;background:var(--panel);border:1px solid var(--line);border-radius:7px;padding:10px;max-height:240px;overflow:auto;font:11.5px/1.45 ui-monospace,Menlo,monospace;color:var(--ink);margin:6px 0 0}
@media(max-width:760px){.rta-q-grid{grid-template-columns:1fr 1fr}.rta-pref-row{grid-template-columns:1fr}.rta-man-wrap{grid-template-columns:1fr}}
`;

const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmtNum = n => (Number(n) || 0).toLocaleString('en-US');

function makeDraggable(win, handle) {
  let drag = null;
  handle.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    const r = win.getBoundingClientRect();
    drag = { dx: e.clientX - r.left, dy: e.clientY - r.top };
    win.style.left = r.left + 'px';
    win.style.top = r.top + 'px';
    win.style.transform = 'none';
    const move = (ev) => {
      if (!drag) return;
      const x = Math.max(8, Math.min(window.innerWidth - 120, ev.clientX - drag.dx));
      const y = Math.max(8, Math.min(window.innerHeight - 60, ev.clientY - drag.dy));
      win.style.left = x + 'px';
      win.style.top = y + 'px';
    };
    const up = () => {
      drag = null;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  });
}

function initProjectMenus() {
  if (window.__rtaProjectMenusInit) return;
  window.__rtaProjectMenusInit = true;

  const st = document.createElement('style');
  st.textContent = CSS;
  document.head.append(st);

  // Toast helper
  const toastEl = document.createElement('div');
  toastEl.className = 'rta-toast-sys';
  toastEl.id = 'rtaSysToast';
  toastEl.hidden = true;
  document.body.append(toastEl);
  let toastTimer = null;
  const toast = (msg) => {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.hidden = true; }, 3200);
  };

  // --- Preferences state ---
  const defaultPrefs = () => ({
    theme: 'midnight-cyan',
    uiScale: 100,
    graphicsQuality: 'high',
    gpuDevice: 'auto',
    cpuThreads: navigator.hardwareConcurrency || 4,
    memoryLimitMb: 4096,
    vramLimitMb: 2048,
    diskQuotaGb: 20,
    diskPath: '',
  });
  let prefs = (() => {
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      return { ...defaultPrefs(), ...(raw ? JSON.parse(raw) : {}) };
    } catch { return defaultPrefs(); }
  })();
  let latestHardware = null;

  const applyTheme = (themeId, scale = prefs.uiScale) => {
    const t = UI_THEMES[themeId] || UI_THEMES['midnight-cyan'];
    const root = document.documentElement;
    for (const [k, v] of Object.entries(t.vars)) root.style.setProperty(k, v);
    root.dataset.rtaTheme = themeId;
    root.style.fontSize = `${Math.max(85, Math.min(115, Number(scale) || 100))}%`;
  };

  const applyGraphicsQuality = (level) => {
    prefs.graphicsQuality = level;
    if (window.view3dControl?.setGraphicsQuality) {
      try { return window.view3dControl.setGraphicsQuality(level); } catch {}
    }
    return { level };
  };

  const persistPrefs = async (patch = {}) => {
    prefs = { ...prefs, ...patch };
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch {}
    applyTheme(prefs.theme, prefs.uiScale);
    if (patch.graphicsQuality) applyGraphicsQuality(prefs.graphicsQuality);
    try {
      await fetch('/api/preferences', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(prefs),
      });
    } catch {}
  };

  applyTheme(prefs.theme, prefs.uiScale);

  // Sync preferences from server on startup
  fetch('/api/preferences').then(r => r.ok ? r.json() : null).then(d => {
    if (!d) return;
    if (d.hardware) latestHardware = d.hardware;
    if (d.preferences) {
      prefs = { ...defaultPrefs(), ...d.preferences, ...prefs };
      applyTheme(prefs.theme, prefs.uiScale);
      setTimeout(() => applyGraphicsQuality(prefs.graphicsQuality), 900);
    }
  }).catch(() => {});

  // --- Unified Full-System Project State (with Multi-Scene support) ---
  const normalizeProjectState = (raw) => {
    const p = raw && typeof raw === 'object' ? raw : {};
    const scenes = Array.isArray(p.scenes) ? p.scenes.filter(s => s && s.id).map(s => ({
      id: s.id,
      name: s.name || 'Untitled Scene',
      updated_at: s.updated_at || '',
    })) : [];
    const activeSceneId = p.active_scene_id || p.imported_scene_id || scenes[0]?.id || '';
    if (activeSceneId && !scenes.some(s => s.id === activeSceneId)) {
      scenes.push({ id: activeSceneId, name: p.active_scene_name || 'Main Scene', updated_at: p.updated_at || '' });
    }
    return {
      id: p.id || null,
      name: p.name || 'Untitled Project',
      scenes,
      active_scene_id: activeSceneId,
      updated_at: p.updated_at || '',
    };
  };

  let activeProject = (() => {
    try {
      const raw = localStorage.getItem(ACTIVE_PROJ_KEY);
      return normalizeProjectState(raw ? JSON.parse(raw) : null);
    } catch { return normalizeProjectState(null); }
  })();

  const ensureCurrentSceneTracked = () => {
    const cur = window.rtaSceneAPI?.current;
    if (!cur?.id) return;
    if (!Array.isArray(activeProject.scenes)) activeProject.scenes = [];
    const hit = activeProject.scenes.find(s => s.id === cur.id);
    if (hit) {
      if (cur.name) hit.name = cur.name;
    } else {
      activeProject.scenes.push({ id: cur.id, name: cur.name || 'Main Scene', updated_at: new Date().toISOString() });
    }
    activeProject.active_scene_id = cur.id;
  };

  const syncProjectNameUI = () => {
    const nm = activeProject.name || 'Untitled Project';
    const pill = document.getElementById('rtaTopProjectBadge');
    if (pill) { pill.textContent = nm; pill.title = `Active Project: ${nm}`; }
    const panelNm = document.getElementById('rtaProjectPanelName');
    if (panelNm) panelNm.textContent = nm;
    const activeScene = (activeProject.scenes || []).find(s => s.id === activeProject.active_scene_id);
    const scNm = activeScene?.name || window.rtaSceneAPI?.current?.name || 'Main Scene';
    const panelSc = document.getElementById('rtaProjectSceneName');
    if (panelSc) panelSc.textContent = scNm;
    const webName = document.getElementById('webProjectName');
    if (webName && !webName.value) webName.value = nm;
    try { localStorage.setItem(ACTIVE_PROJ_KEY, JSON.stringify(activeProject)); } catch {}
  };
  syncProjectNameUI();

  const TAB_PANES = [
    'pane-train', 'pane-generate', 'pane-view3d', 'pane-create',
    'pane-layout', 'pane-memory', 'pane-videoedit', 'pane-imageedit', 'pane-agent',
  ];

  const capturePaneControls = (paneId) => {
    const el = document.getElementById(paneId);
    if (!el) return {};
    const out = {};
    el.querySelectorAll('input, select, textarea').forEach((ctrl) => {
      if (!ctrl.id || ctrl.type === 'file' || ctrl.type === 'password') return;
      if (ctrl.type === 'checkbox' || ctrl.type === 'radio') out[ctrl.id] = { t: 'chk', v: !!ctrl.checked };
      else out[ctrl.id] = { t: 'val', v: ctrl.value };
    });
    return out;
  };

  const restorePaneControls = (paneId, map) => {
    if (!map || typeof map !== 'object') return;
    for (const [id, rec] of Object.entries(map)) {
      const ctrl = document.getElementById(id);
      if (!ctrl || ctrl.type === 'file') continue;
      if (rec.t === 'chk') {
        if (ctrl.checked !== !!rec.v) {
          ctrl.checked = !!rec.v;
          ctrl.dispatchEvent(new Event('change', { bubbles: true }));
        }
      } else if (rec.t === 'val' && ctrl.value !== String(rec.v ?? '')) {
        ctrl.value = String(rec.v ?? '');
        ctrl.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }
  };

  const captureLocalStorageSubset = () => {
    const out = {};
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k) continue;
        if (k.startsWith('rta.view3d.') || k.startsWith('rta_webui_') || k.startsWith('rta.layout.')) {
          out[k] = localStorage.getItem(k);
        }
      }
    } catch {}
    return out;
  };

  const getActiveTabName = () => {
    const btn = document.querySelector('.topbar .tab[aria-selected="true"]');
    return btn?.dataset?.tab || 'train';
  };

  const captureFullProject = (nameOverride = null, idOverride = null) => {
    ensureCurrentSceneTracked();
    const tabs = {};
    for (const pid of TAB_PANES) tabs[pid] = capturePaneControls(pid);
    const activeSceneId = window.rtaSceneAPI?.current?.id || activeProject.active_scene_id || '';
    const scenes = (activeProject.scenes || []).map(s => ({ ...s }));
    return {
      schema: 'rta-project-v1',
      id: idOverride || activeProject.id || ('proj_' + Math.random().toString(36).slice(2, 10)),
      name: (nameOverride || activeProject.name || 'Untitled Project').trim() || 'Untitled Project',
      active_tab: getActiveTabName(),
      imported_scene_id: activeSceneId,
      active_scene_id: activeSceneId,
      scenes,
      camera: window.view3dControl?.getCameraState?.() || null,
      webui: window.rtaWebUI ? {
        activeProject: window.rtaWebUI.getProject?.() || null,
        savedProjects: window.rtaWebUI.getSavedProjects?.() || [],
      } : null,
      dataCenter: window.rtaDataCenter?.exportState?.() || null,
      vfx: window.rtaVfxTab?.getState?.() || null,
      vfx3d: window.rtaGetVfxExportData?.() || null,
      dynamicObjects: window.__rtaDynamicObjects || null,
      roadProject: window.rtaRoadProject?.exportState?.() || null,
      terrain: window.rtaTerrain?.exportState?.() || null,
      tabs,
      storage: captureLocalStorageSubset(),
      preferences: { graphicsQuality: prefs.graphicsQuality, theme: prefs.theme },
      updated_at: new Date().toISOString(),
    };
  };

  const writeLocalProjectIndex = (proj) => {
    try {
      const raw = localStorage.getItem(PROJ_LIST_KEY);
      const list = raw ? JSON.parse(raw) : [];
      const arr = Array.isArray(list) ? list : [];
      const idx = arr.findIndex(p => p.id === proj.id);
      if (idx >= 0) arr[idx] = proj;
      else arr.unshift(proj);
      localStorage.setItem(PROJ_LIST_KEY, JSON.stringify(arr.slice(0, 40)));
    } catch {}
  };

  const saveProject = async ({ saveAs = false, customName = null, silent = false } = {}) => {
    if (window.rtaSceneAPI?.whenSaved) {
      try { await window.rtaSceneAPI.whenSaved(); } catch {}
    }
    ensureCurrentSceneTracked();
    // Always ensure the project has a real scene record (e.g. when saving generated roads/terrain without importing a GLB)
    const hasExistingScene = !!(window.rtaSceneAPI?.current?.id || activeProject.active_scene_id || (activeProject.scenes && activeProject.scenes.length));
    if (!hasExistingScene) {
      try {
        const rp = window.rtaRoadProject?.exportState?.();
        const isRoadScene = !!(rp && (rp.has3dRoadScene || rp.result));
        const scName = (customName || activeProject.name || 'Main Scene').trim() || 'Main Scene';
        const sr = await fetch('/api/imported-scenes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: scName, attach: isRoadScene ? 'road' : '' }),
        });
        if (sr.ok) {
          const doc = await sr.json();
          if (doc?.id) {
            const entry = { id: doc.id, name: doc.name || scName, attach: doc.attach || '', updated_at: new Date().toISOString() };
            activeProject.scenes = [entry];
            activeProject.active_scene_id = doc.id;
            try { window.rtaSceneAPI?.syncRoadDoc?.(doc); } catch {}
          }
        }
      } catch {}
    }
    const newId = saveAs ? ('proj_' + Math.random().toString(36).slice(2, 10)) : (activeProject.id || ('proj_' + Math.random().toString(36).slice(2, 10)));
    const payload = captureFullProject(customName || activeProject.name, newId);
    try {
      const r = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (r.ok) {
        const res = await r.json();
        payload.id = res.id || payload.id;
        payload.updated_at = res.updated_at || payload.updated_at;
      }
    } catch {}
    writeLocalProjectIndex(payload);
    activeProject = normalizeProjectState({
      id: payload.id,
      name: payload.name,
      scenes: payload.scenes,
      active_scene_id: payload.active_scene_id || payload.imported_scene_id,
      updated_at: payload.updated_at,
    });
    syncProjectNameUI();
    if (!silent) toast(`Saved project "${payload.name}" (${activeProject.scenes.length || 1} scene${activeProject.scenes.length === 1 ? '' : 's'}).`);
    return payload;
  };

  const restoreFullProject = async (proj) => {
    if (!proj || typeof proj !== 'object') return false;
    activeProject = normalizeProjectState(proj);
    syncProjectNameUI();

    if (proj.storage && typeof proj.storage === 'object') {
      for (const [k, v] of Object.entries(proj.storage)) {
        try { if (v != null) localStorage.setItem(k, v); } catch {}
      }
    }
    if (proj.tabs && typeof proj.tabs === 'object') {
      for (const pid of TAB_PANES) restorePaneControls(pid, proj.tabs[pid]);
    }
    // 1. Restore project terrain snapshot on disk before loading roads / 3D scene
    let terrainRestored = false;
    if (proj.id && (proj.has_terrain_snapshot || proj.terrain?.active)) {
      try {
        const trRes = await fetch(`/api/projects/${encodeURIComponent(proj.id)}/restore-terrain`, { method: 'POST' });
        if (trRes.ok) {
          const trData = await trRes.json();
          terrainRestored = !!trData.restored;
        }
      } catch {}
    }
    // 2. Restore generated road mask, texture, coordinates & islands
    let roadRes = { ok: false, hasResult: false, has3dRoadScene: false };
    if (proj.roadProject && window.rtaRoadProject?.importState) {
      try { roadRes = await window.rtaRoadProject.importState(proj.roadProject); } catch {}
    }
    const targetSceneId = activeProject.active_scene_id || proj.imported_scene_id || activeProject.scenes[0]?.id || '';
    const wantsRoad3d = !!(roadRes.hasResult && (roadRes.has3dRoadScene || proj.active_tab === 'view3d'));

    if (wantsRoad3d) {
      // 3a. Generated road 3D scene: switch to 3D, restore terrain params, build road 3D scene, then apply terrain & road overlay scene
      const tab3d = document.querySelector('.topbar .tab[data-tab="view3d"]');
      if (tab3d) tab3d.click();
      if (proj.terrain && window.rtaTerrain?.restoreState) {
        try { await window.rtaTerrain.restoreState(proj.terrain, false); } catch {}
      }
      const btn3d = document.getElementById('btnScene3d');
      if (btn3d && !btn3d.disabled) {
        const waitForScene3d = new Promise((resolve) => {
          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            window.removeEventListener('scene3d', onBuilt);
            resolve();
          };
          const onBuilt = () => finish();
          window.addEventListener('scene3d', onBuilt, { once: true });
          setTimeout(finish, 15000);
        });
        btn3d.click();
        await waitForScene3d;
        if (proj.terrain && window.rtaTerrain?.restoreState) {
          try { await window.rtaTerrain.restoreState(proj.terrain, true); } catch {}
        }
        if (targetSceneId) {
          try {
            const sr = await fetch(`/api/imported-scenes/${encodeURIComponent(targetSceneId)}`, { cache: 'no-store' });
            if (sr.ok) {
              const doc = await sr.json();
              if (doc?.attach === 'road' && window.rtaSceneAPI?.open) {
                await window.rtaSceneAPI.open(targetSceneId);
              } else if (doc?.id) {
                window.rtaSceneAPI?.syncRoadDoc?.(doc);
              }
            }
          } catch {}
        }
      }
    } else {
      // 3b. Non-road 3D scene (imported GLB scene and/or terrain-only)
      if (targetSceneId && window.rtaSceneAPI?.open) {
        try { await window.rtaSceneAPI.open(targetSceneId); } catch {}
      }
      if ((terrainRestored || proj.terrain?.meshActive || proj.terrain?.active) && window.rtaTerrain?.restoreState) {
        try { await window.rtaTerrain.restoreState(proj.terrain || { active: true, meshActive: true }, true); } catch {}
      }
    }
    if (proj.camera?.pos && proj.camera?.target && window.view3dControl?.view) {
      try { window.view3dControl.view(proj.camera.pos, proj.camera.target); } catch {}
    }
    if (proj.dataCenter && window.rtaDataCenter?.importState) {
      try { await window.rtaDataCenter.importState(proj.dataCenter, proj.id); } catch {}
    }
    if (proj.vfx && window.rtaVfxTab?.loadState) {
      try { window.rtaVfxTab.loadState(proj.vfx); } catch {}
    }
    if (proj.dynamicObjects && typeof proj.dynamicObjects === 'object') {
      window.__rtaDynamicObjects = { ...(window.__rtaDynamicObjects || {}), ...proj.dynamicObjects };
      for (const [oid, dc] of Object.entries(proj.dynamicObjects)) {
        try { await window.applyDynamicCreationToSceneObject?.(oid, dc); } catch {}
      }
    }
    if (proj.active_tab) {
      const tabBtn = document.querySelector(`.topbar .tab[data-tab="${proj.active_tab}"]`);
      if (tabBtn) tabBtn.click();
    }
    ensureCurrentSceneTracked();
    syncProjectNameUI();
    try { window.dispatchEvent(new CustomEvent('rta:project-loaded', { detail: proj })); } catch {}
    toast(`Opened project "${activeProject.name}".`);
    return true;
  };

  const newProject = async (name = null) => {
    const projName = (name || `Project ${new Date().toLocaleDateString()}`).trim();
    // Flush any pending edits on the previous project's scene before switching
    if (window.rtaSceneAPI?.whenSaved) {
      try { await window.rtaSceneAPI.whenSaved(); } catch {}
    }
    const projId = 'proj_' + Math.random().toString(36).slice(2, 10);
    const nowIso = new Date().toISOString();
    let initialScene = null;

    // Create & immediately open a fresh blank Main Scene so the old project's 3D scene is replaced
    try {
      if (window.rtaSceneAPI?.createScene) {
        const doc = await window.rtaSceneAPI.createScene('Main Scene');
        if (doc?.id) initialScene = { id: doc.id, name: doc.name || 'Main Scene', updated_at: nowIso };
      } else {
        const r = await fetch('/api/imported-scenes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: 'Main Scene' }),
        });
        if (r.ok) {
          const doc = await r.json();
          if (doc?.id) initialScene = { id: doc.id, name: doc.name || 'Main Scene', updated_at: nowIso };
        }
      }
    } catch {}

    activeProject = normalizeProjectState({
      id: projId,
      name: projName,
      scenes: initialScene ? [initialScene] : [],
      active_scene_id: initialScene?.id || '',
      updated_at: nowIso,
    });
    const webName = document.getElementById('webProjectName');
    if (webName) webName.value = projName;
    syncProjectNameUI();

    // Persist immediately so the newly created project appears in File → Open Project right away!
    await saveProject({ saveAs: false, customName: projName, silent: true });

    try { window.dispatchEvent(new CustomEvent('rta:project-new', { detail: { ...activeProject } })); } catch {}
    toast(`Created & opened new project "${projName}".`);
    return { ...activeProject };
  };

  // --- Multi-Scene Operations inside the Active Project ---
  const createProjectScene = async (sceneName = null) => {
    // Ensure the active project has an ID & current scene is tracked before adding a new scene
    if (!activeProject.id) {
      activeProject.id = 'proj_' + Math.random().toString(36).slice(2, 10);
    }
    ensureCurrentSceneTracked();
    const nextNum = (activeProject.scenes?.length || 0) + 1;
    const nm = (sceneName || `Scene ${nextNum}`).trim() || `Scene ${nextNum}`;

    if (window.rtaSceneAPI?.whenSaved) {
      try { await window.rtaSceneAPI.whenSaved(); } catch {}
    }

    let doc = null;
    try {
      if (window.rtaSceneAPI?.createScene) {
        doc = await window.rtaSceneAPI.createScene(nm);
      } else {
        const r = await fetch('/api/imported-scenes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: nm }),
        });
        if (r.ok) doc = await r.json();
      }
    } catch (err) {
      toast(`Could not create scene: ${err?.message || err}`);
      return null;
    }
    if (!doc?.id) {
      toast('Could not create scene.');
      return null;
    }

    const entry = { id: doc.id, name: doc.name || nm, updated_at: new Date().toISOString() };
    activeProject.scenes = (activeProject.scenes || []).filter(s => s.id !== entry.id);
    activeProject.scenes.push(entry);
    activeProject.active_scene_id = entry.id;
    syncProjectNameUI();
    await saveProject({ silent: true });

    const tab3d = document.querySelector('.topbar .tab[data-tab="view3d"]');
    if (tab3d && tab3d.getAttribute('aria-selected') !== 'true') tab3d.click();
    toast(`Created & opened scene "${entry.name}" in "${activeProject.name}".`);
    return entry;
  };

  const switchProjectScene = async (sceneId) => {
    if (!sceneId) return false;
    if (window.rtaSceneAPI?.whenSaved) {
      try { await window.rtaSceneAPI.whenSaved(); } catch {}
    }
    const tab3d = document.querySelector('.topbar .tab[data-tab="view3d"]');
    if (tab3d && tab3d.getAttribute('aria-selected') !== 'true') tab3d.click();
    if (window.rtaSceneAPI?.open) {
      try {
        await window.rtaSceneAPI.open(sceneId);
      } catch (err) {
        toast(`Could not open scene: ${err?.message || err}`);
        return false;
      }
    }
    activeProject.active_scene_id = sceneId;
    ensureCurrentSceneTracked();
    syncProjectNameUI();
    await saveProject({ silent: true });
    const sc = activeProject.scenes.find(s => s.id === sceneId);
    toast(`Opened scene "${sc?.name || sceneId}".`);
    return true;
  };

  // --- Dialogs for New / Open / Save As / Project Scenes ---
  const projDialog = document.createElement('dialog');
  projDialog.className = 'rta-proj-modal';
  projDialog.id = 'rtaProjectDialog';
  document.body.append(projDialog);

  const openSaveAsModal = () => {
    projDialog.style.maxWidth = '560px';
    projDialog.innerHTML = `
      <h3>Save Project As</h3>
      <p style="margin:0 0 10px;font-size:12.5px;color:var(--muted)">Saves everything across all tabs and all scenes inside this project.</p>
      <label style="display:block;font-size:12px;color:var(--muted);margin-bottom:6px">Project Name
        <input id="rtaSaveAsInput" type="text" value="${esc(activeProject.name || 'Untitled Project')}" style="width:100%;margin-top:4px;background:var(--field);color:var(--ink);border:1px solid var(--line);border-radius:6px;padding:7px 9px">
      </label>
      <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px">
        <button type="button" class="btn secondary" id="rtaDlgCancel" style="width:auto;margin:0">Cancel</button>
        <button type="button" class="btn" id="rtaDlgConfirm" style="width:auto;margin:0">Save Project</button>
      </div>
    `;
    projDialog.querySelector('#rtaDlgCancel').onclick = () => projDialog.close();
    projDialog.querySelector('#rtaDlgConfirm').onclick = async () => {
      const nm = projDialog.querySelector('#rtaSaveAsInput').value.trim() || 'Untitled Project';
      projDialog.close();
      await saveProject({ saveAs: true, customName: nm });
    };
    projDialog.showModal();
  };

  const openNewProjectModal = () => {
    projDialog.style.maxWidth = '560px';
    projDialog.innerHTML = `
      <h3>New Project</h3>
      <p style="margin:0 0 10px;font-size:12.5px;color:var(--muted)">Creates a new project with a fresh Main Scene, opens it immediately, and adds it to your Saved Projects list.</p>
      <label style="display:block;font-size:12px;color:var(--muted);margin-bottom:6px">Project Name
        <input id="rtaNewProjInput" type="text" value="Untitled Project" style="width:100%;margin-top:4px;background:var(--field);color:var(--ink);border:1px solid var(--line);border-radius:6px;padding:7px 9px">
      </label>
      <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px">
        <button type="button" class="btn secondary" id="rtaDlgCancel" style="width:auto;margin:0">Cancel</button>
        <button type="button" class="btn" id="rtaDlgConfirm" style="width:auto;margin:0">Create &amp; Open Project</button>
      </div>
    `;
    const inp = projDialog.querySelector('#rtaNewProjInput');
    projDialog.querySelector('#rtaDlgCancel').onclick = () => projDialog.close();
    projDialog.querySelector('#rtaDlgConfirm').onclick = async () => {
      const nm = inp.value.trim() || 'Untitled Project';
      projDialog.close();
      await newProject(nm);
    };
    projDialog.showModal();
    inp.focus();
    inp.select();
  };

  const openNewSceneModal = () => {
    ensureCurrentSceneTracked();
    const nextNum = (activeProject.scenes?.length || 0) + 1;
    projDialog.style.maxWidth = '520px';
    projDialog.innerHTML = `
      <h3>New Scene in “${esc(activeProject.name || 'Untitled Project')}”</h3>
      <p style="margin:0 0 10px;font-size:12.5px;color:var(--muted)">Create an additional 3D scene inside this project. You can switch between all scenes anytime via <b>File → Open Scene…</b>.</p>
      <label style="display:block;font-size:12px;color:var(--muted);margin-bottom:6px">Scene Name
        <input id="rtaNewSceneInput" type="text" value="Scene ${nextNum}" style="width:100%;margin-top:4px;background:var(--field);color:var(--ink);border:1px solid var(--line);border-radius:6px;padding:7px 9px">
      </label>
      <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px">
        <button type="button" class="btn secondary" id="rtaDlgCancel" style="width:auto;margin:0">Cancel</button>
        <button type="button" class="btn" id="rtaDlgConfirm" style="width:auto;margin:0">Create &amp; Open Scene</button>
      </div>
    `;
    const inp = projDialog.querySelector('#rtaNewSceneInput');
    projDialog.querySelector('#rtaDlgCancel').onclick = () => projDialog.close();
    projDialog.querySelector('#rtaDlgConfirm').onclick = async () => {
      const nm = inp.value.trim() || `Scene ${nextNum}`;
      projDialog.close();
      await createProjectScene(nm);
    };
    projDialog.showModal();
    inp.focus();
    inp.select();
  };

  const openProjectScenesModal = async () => {
    ensureCurrentSceneTracked();
    let serverScenesById = new Map();
    try {
      const r = await fetch('/api/imported-scenes', { cache: 'no-store' });
      if (r.ok) {
        const d = await r.json();
        for (const s of d.scenes || []) if (s?.id) serverScenesById.set(s.id, s);
      }
    } catch {}

    const scenes = activeProject.scenes || [];
    projDialog.style.maxWidth = '600px';
    projDialog.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:6px">
        <h3 style="margin:0">Scenes in “${esc(activeProject.name || 'Untitled Project')}” (${scenes.length})</h3>
        <button type="button" class="btn" id="rtaScenesAddBtn" style="width:auto;margin:0;padding:5px 10px;font-size:12px">+ New Scene</button>
      </div>
      <p style="margin:0 0 10px;font-size:12.5px;color:var(--muted)">All 3D scenes belonging to this project. Click <b>Open</b> to switch scenes in the 3D viewport.</p>
      <div class="rta-proj-list" id="rtaProjectScenesHost" style="max-height:340px"></div>
      <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px">
        <button type="button" class="btn secondary" id="rtaDlgCancel" style="width:auto;margin:0">Close</button>
      </div>
    `;
    projDialog.querySelector('#rtaDlgCancel').onclick = () => projDialog.close();
    projDialog.querySelector('#rtaScenesAddBtn').onclick = () => {
      projDialog.close();
      openNewSceneModal();
    };

    const host = projDialog.querySelector('#rtaProjectScenesHost');
    if (!scenes.length) {
      host.innerHTML = '<div style="padding:14px;text-align:center;color:var(--muted);font-size:12px;border:1px dashed var(--line);border-radius:8px">No scenes in this project yet. Click <b>+ New Scene</b> to create one.</div>';
    } else {
      for (const sc of scenes) {
        const meta = serverScenesById.get(sc.id);
        const isActive = sc.id === activeProject.active_scene_id;
        const objCount = meta?.objects ?? meta?.layers?.length ?? 0;
        const row = document.createElement('div');
        row.className = 'rta-proj-row';
        if (isActive) row.style.borderColor = 'var(--blue)';
        row.innerHTML = `
          <div>
            <strong>${esc(meta?.name || sc.name || sc.id)}${isActive ? ' <span style="font-size:10px;padding:1px 6px;border-radius:999px;background:rgba(56,189,248,.18);color:#7dd3fc;border:1px solid rgba(56,189,248,.4);margin-left:5px;vertical-align:middle">Active</span>' : ''}</strong>
            <small>${objCount} object${objCount === 1 ? '' : 's'} · ID: ${esc(sc.id)}</small>
          </div>
          <div style="display:flex;gap:6px;flex-shrink:0">
            <button type="button" class="btn" data-open-sc="${esc(sc.id)}" style="width:auto;margin:0;padding:5px 10px;font-size:12px">${isActive ? 'Reload' : 'Open'}</button>
            <button type="button" class="btn secondary" data-del-sc="${esc(sc.id)}" style="width:auto;margin:0;padding:5px 8px;font-size:12px" ${scenes.length <= 1 ? 'disabled title="A project must keep at least one scene"' : ''}>Remove</button>
          </div>
        `;
        row.querySelector('[data-open-sc]').onclick = async () => {
          projDialog.close();
          await switchProjectScene(sc.id);
        };
        row.querySelector('[data-del-sc]').onclick = async () => {
          activeProject.scenes = activeProject.scenes.filter(s => s.id !== sc.id);
          if (activeProject.active_scene_id === sc.id && activeProject.scenes.length) {
            activeProject.active_scene_id = activeProject.scenes[0].id;
            await switchProjectScene(activeProject.active_scene_id);
          } else {
            syncProjectNameUI();
            await saveProject({ silent: true });
          }
          projDialog.close();
          openProjectScenesModal();
        };
        host.append(row);
      }
    }
    projDialog.showModal();
  };

  const openProjectModal = async () => {
    let serverList = [];
    let savedScenes = [];
    try {
      const [pr, sr] = await Promise.allSettled([
        fetch('/api/projects', { cache: 'no-store' }).then(r => r.ok ? r.json() : null),
        fetch('/api/imported-scenes', { cache: 'no-store' }).then(r => r.ok ? r.json() : null),
      ]);
      if (pr.status === 'fulfilled' && pr.value) serverList = pr.value.projects || [];
      if (sr.status === 'fulfilled' && sr.value) savedScenes = sr.value.scenes || [];
    } catch {}
    let localList = [];
    try { localList = JSON.parse(localStorage.getItem(PROJ_LIST_KEY) || '[]') || []; } catch {}
    const byId = new Map();
    for (const p of localList) if (p?.id) byId.set(p.id, p);
    for (const p of serverList) if (p?.id) byId.set(p.id, { ...(byId.get(p.id) || {}), ...p, _server: true });
    const all = [...byId.values()];

    projDialog.style.maxWidth = '620px';
    projDialog.innerHTML = `
      <h3>Open Project</h3>
      <p style="margin:0 0 8px;font-size:12.5px;color:var(--muted)">Select a saved project to restore every tab and 3D scene state, or open an existing saved 3D scene and convert it into a project.</p>
      <div style="font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--blue-ink);margin:8px 0 4px">Saved Projects (${all.length})</div>
      <div class="rta-proj-list" id="rtaProjListHost" style="max-height:200px"></div>
      <div style="font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--blue-ink);margin:12px 0 4px;padding-top:10px;border-top:1px solid var(--line)">Saved 3D Scenes (${savedScenes.length})</div>
      <div class="rta-proj-list" id="rtaSavedScenesHost" style="max-height:220px"></div>
      <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px">
        <button type="button" class="btn secondary" id="rtaDlgCancel" style="width:auto;margin:0">Close</button>
      </div>
    `;
    const host = projDialog.querySelector('#rtaProjListHost');
    if (!all.length) {
      host.innerHTML = '<div style="padding:12px;text-align:center;color:var(--muted);font-size:12px;border:1px dashed var(--line);border-radius:8px">No saved projects yet. Use <b>File → Save Project</b> or convert a saved scene below.</div>';
    } else {
      for (const item of all) {
        const row = document.createElement('div');
        row.className = 'rta-proj-row';
        const dt = item.updated_at ? new Date(item.updated_at).toLocaleString() : 'Local';
        row.innerHTML = `
          <div><strong>${esc(item.name || item.id)}</strong><small>Updated: ${esc(dt)} · Active tab: ${esc(item.active_tab || 'view3d')}</small></div>
          <div style="display:flex;gap:6px;flex-shrink:0">
            <button type="button" class="btn" data-open="${esc(item.id)}" style="width:auto;margin:0;padding:5px 10px;font-size:12px">Open</button>
            <button type="button" class="btn secondary" data-del="${esc(item.id)}" style="width:auto;margin:0;padding:5px 8px;font-size:12px">Delete</button>
          </div>
        `;
        row.querySelector('[data-open]').onclick = async () => {
          let full = item;
          try {
            const r = await fetch(`/api/projects/${encodeURIComponent(item.id)}`, { cache: 'no-store' });
            if (r.ok) full = await r.json();
          } catch {}
          projDialog.close();
          await restoreFullProject(full);
        };
        row.querySelector('[data-del]').onclick = async () => {
          try { await fetch(`/api/projects/${encodeURIComponent(item.id)}`, { method: 'DELETE' }); } catch {}
          try {
            const loc = JSON.parse(localStorage.getItem(PROJ_LIST_KEY) || '[]').filter(x => x.id !== item.id);
            localStorage.setItem(PROJ_LIST_KEY, JSON.stringify(loc));
          } catch {}
          row.remove();
        };
        host.append(row);
      }
    }

    const scHost = projDialog.querySelector('#rtaSavedScenesHost');
    if (!savedScenes.length) {
      scHost.innerHTML = '<div style="padding:12px;text-align:center;color:var(--muted);font-size:12px;border:1px dashed var(--line);border-radius:8px">No saved 3D scenes found on this machine.</div>';
    } else {
      const openSceneIntoWorkspace = async (sc, alsoSaveAsProject) => {
        projDialog.close();
        const tab3d = document.querySelector('.topbar .tab[data-tab="view3d"]');
        if (tab3d) tab3d.click();
        if (window.rtaSceneAPI?.open) {
          try {
            toast(`Loading scene "${sc.name || sc.id}"…`);
            await window.rtaSceneAPI.open(sc.id);
          } catch (err) {
            toast(`Could not load scene: ${err?.message || err}`);
            return;
          }
        }
        const scName = (sc.name || sc.id || 'Imported Scene').trim();
        if (alsoSaveAsProject) {
          await saveProject({ saveAs: true, customName: scName });
          toast(`Opened scene "${scName}" and saved it as a Project!`);
        } else {
          activeProject = { id: null, name: scName, updated_at: '' };
          syncProjectNameUI();
          try { window.dispatchEvent(new CustomEvent('rta:project-loaded', { detail: { id: null, name: scName, imported_scene_id: sc.id } })); } catch {}
          toast(`Opened saved scene "${scName}". Use File → Save Project to save it as a project.`);
        }
      };

      for (const sc of savedScenes) {
        const row = document.createElement('div');
        row.className = 'rta-proj-row';
        const tag = sc.attach === 'road' ? ' · Road scene overlay' : ' · 3D Imported Scene';
        row.innerHTML = `
          <div><strong>${esc(sc.name || sc.id)}</strong><small>Scene ID: ${esc(sc.id)}${tag}</small></div>
          <div style="display:flex;gap:6px;flex-shrink:0">
            <button type="button" class="btn secondary" data-open-sc="${esc(sc.id)}" style="width:auto;margin:0;padding:5px 10px;font-size:12px">Open</button>
            <button type="button" class="btn" data-save-sc="${esc(sc.id)}" style="width:auto;margin:0;padding:5px 10px;font-size:12px" title="Open this scene and immediately save it as a full unified Project">Save as Project</button>
          </div>
        `;
        row.querySelector('[data-open-sc]').onclick = () => openSceneIntoWorkspace(sc, false);
        row.querySelector('[data-save-sc]').onclick = () => openSceneIntoWorkspace(sc, true);
        scHost.append(row);
      }
    }
    projDialog.querySelector('#rtaDlgCancel').onclick = () => projDialog.close();
    projDialog.showModal();
  };

  // --- Preferences Hover Window (#rtaPrefsWin) ---
  const prefsWin = document.createElement('section');
  prefsWin.className = 'rta-float-win';
  prefsWin.id = 'rtaPrefsWin';
  prefsWin.hidden = true;
  prefsWin.style.cssText = 'width:min(860px,94vw);height:min(680px,86vh);left:50%;top:50%;transform:translate(-50%,-50%)';
  prefsWin.innerHTML = `
    <div class="rta-fw-head" id="rtaPrefsDrag">
      <span class="app-mark" aria-hidden="true"></span>
      <h2>Preferences</h2>
      <span class="rta-fw-sub">UI Look · Hardware &amp; Graphics · Manual · System · Update</span>
      <button type="button" class="rta-fw-close" id="rtaPrefsClose" aria-label="Close Preferences">×</button>
    </div>
    <div class="rta-fw-tabs" role="tablist">
      <button type="button" data-ptab="ui" class="active">UI &amp; Themes</button>
      <button type="button" data-ptab="hardware">System &amp; Graphics</button>
      <button type="button" data-ptab="manual">User Manual</button>
      <button type="button" data-ptab="system">System Info</button>
      <button type="button" data-ptab="update">Update</button>
    </div>
    <div class="rta-fw-body">
      <div class="rta-fw-pane" data-ppane="ui">
        <div class="rta-pref-section">
          <h4>UI Looks &amp; Themes</h4>
          <div class="rta-pref-grid" id="rtaThemeGrid"></div>
          <div class="rta-pref-row">
            <label for="rtaUiScale">Interface Scale</label>
            <input type="range" id="rtaUiScale" min="85" max="115" step="5" value="${prefs.uiScale}">
            <span class="rta-pref-val" id="rtaUiScaleVal">${prefs.uiScale}%</span>
          </div>
        </div>
      </div>

      <div class="rta-fw-pane" data-ppane="hardware" hidden>
        <div class="rta-pref-section">
          <h4>3D Viewport Graphics Quality</h4>
          <p style="margin:0 0 8px;font-size:12px;color:var(--muted)">Controls live 3D rendering quality (resolution scale, shadow map size, reflections, and LOD) in the 3D tab.</p>
          <div class="rta-q-grid" id="rtaQualityGrid"></div>
          <p id="rtaQualityStatus" style="margin:8px 0 0;font-size:11.5px;color:var(--muted)"></p>
        </div>
        <div class="rta-pref-section">
          <h4>GPU &amp; CPU Allocation</h4>
          <div class="rta-pref-row">
            <label for="rtaPrefGpu">Active GPU Device</label>
            <select id="rtaPrefGpu">
              <option value="auto">Auto (Best Available GPU)</option>
              <option value="dedicated">High-Performance Dedicated GPU</option>
              <option value="integrated">Integrated / Low-Power GPU</option>
            </select>
            <span class="rta-pref-val" id="rtaGpuBadge">WebGL</span>
          </div>
          <div class="rta-pref-row">
            <label for="rtaPrefCpu">CPU Threads Limit</label>
            <input type="range" id="rtaPrefCpu" min="1" max="${Math.max(4, navigator.hardwareConcurrency || 8)}" step="1" value="${prefs.cpuThreads}">
            <span class="rta-pref-val" id="rtaPrefCpuVal">${prefs.cpuThreads} cores</span>
          </div>
          <div class="rta-pref-row">
            <label for="rtaPrefMem">RAM Memory Limit</label>
            <input type="range" id="rtaPrefMem" min="1024" max="32768" step="512" value="${prefs.memoryLimitMb}">
            <span class="rta-pref-val" id="rtaPrefMemVal">${prefs.memoryLimitMb} MB</span>
          </div>
          <div class="rta-pref-row">
            <label for="rtaPrefVram">GPU VRAM Budget</label>
            <input type="range" id="rtaPrefVram" min="512" max="24576" step="512" value="${prefs.vramLimitMb}">
            <span class="rta-pref-val" id="rtaPrefVramVal">${prefs.vramLimitMb} MB</span>
          </div>
        </div>
        <div class="rta-pref-section">
          <h4>Hard Disk Storage &amp; Allocation</h4>
          <div class="rta-pref-row">
            <label for="rtaPrefDisk">Disk Cache Quota</label>
            <input type="range" id="rtaPrefDisk" min="2" max="200" step="2" value="${prefs.diskQuotaGb}">
            <span class="rta-pref-val" id="rtaPrefDiskVal">${prefs.diskQuotaGb} GB</span>
          </div>
          <div id="rtaDiskSummary" style="font-size:12px;color:var(--muted);margin-top:6px">Checking disk allocation…</div>
        </div>
      </div>

      <div class="rta-fw-pane" data-ppane="manual" hidden>
        <div class="rta-man-wrap">
          <nav class="rta-man-toc">
            <input type="search" id="rtaManSearch" placeholder="Search user manual…">
            <div id="rtaManLinks"></div>
          </nav>
          <article class="rta-man-content" id="rtaManBody">Loading user manual…</article>
        </div>
      </div>

      <div class="rta-fw-pane" data-ppane="system" hidden>
        <div id="rtaSysStatsHost" style="font-size:12.5px;color:var(--muted)">Loading system statistics…</div>
      </div>

      <div class="rta-fw-pane" data-ppane="update" hidden>
        <div id="rtaUpdateHost" style="font-size:12.5px;color:var(--muted)">Loading update status…</div>
      </div>
    </div>
  `;
  document.body.append(prefsWin);
  makeDraggable(prefsWin, prefsWin.querySelector('#rtaPrefsDrag'));
  prefsWin.querySelector('#rtaPrefsClose').onclick = () => { prefsWin.hidden = true; };

  let manualLoaded = false, sysLoaded = false, updLoaded = false, prefControlsBuilt = false;

  const ensurePrefControlsBuilt = () => {
    if (prefControlsBuilt) return;
    prefControlsBuilt = true;

    const tGrid = prefsWin.querySelector('#rtaThemeGrid');
    tGrid.replaceChildren();
    for (const [id, th] of Object.entries(UI_THEMES)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rta-theme-card';
      btn.dataset.themeId = id;
      btn.innerHTML = `
        <div class="rta-theme-swatches">${th.swatches.map(c => `<i style="background:${c}"></i>`).join('')}</div>
        <strong>${th.name}</strong>
        <small>${th.desc}</small>
      `;
      btn.onclick = () => { persistPrefs({ theme: id }); renderPrefControls(); toast(`Theme switched to ${th.name}`); };
      tGrid.append(btn);
    }

    const qGrid = prefsWin.querySelector('#rtaQualityGrid');
    qGrid.replaceChildren();
    for (const q of QUALITY_LEVELS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rta-q-btn';
      btn.dataset.quality = q.id;
      btn.innerHTML = `<strong>${q.label}</strong><small>${q.desc}</small>`;
      btn.onclick = () => {
        const applied = applyGraphicsQuality(q.id);
        persistPrefs({ graphicsQuality: q.id });
        renderPrefControls();
        prefsWin.querySelector('#rtaQualityStatus').textContent = `Active: ${q.label} (DPR ${applied.dpr || 'auto'} · Shadows ${applied.shadowQ || q.id})`;
        toast(`3D Graphics Quality set to ${q.label}`);
      };
      qGrid.append(btn);
    }

    const sc = prefsWin.querySelector('#rtaUiScale');
    sc.oninput = () => {
      prefs.uiScale = Number(sc.value);
      prefsWin.querySelector('#rtaUiScaleVal').textContent = `${prefs.uiScale}%`;
      applyTheme(prefs.theme, prefs.uiScale);
    };
    sc.onchange = () => persistPrefs({ uiScale: Number(sc.value) });

    const gpuSel = prefsWin.querySelector('#rtaPrefGpu');
    gpuSel.onchange = () => persistPrefs({ gpuDevice: gpuSel.value });

    const cpuSl = prefsWin.querySelector('#rtaPrefCpu');
    cpuSl.oninput = () => { prefsWin.querySelector('#rtaPrefCpuVal').textContent = `${cpuSl.value} / ${cpuSl.max} cores`; };
    cpuSl.onchange = () => persistPrefs({ cpuThreads: Number(cpuSl.value) });

    const memSl = prefsWin.querySelector('#rtaPrefMem');
    memSl.oninput = () => { prefsWin.querySelector('#rtaPrefMemVal').textContent = `${memSl.value} MB`; };
    memSl.onchange = () => persistPrefs({ memoryLimitMb: Number(memSl.value) });

    const vramSl = prefsWin.querySelector('#rtaPrefVram');
    vramSl.oninput = () => { prefsWin.querySelector('#rtaPrefVramVal').textContent = `${vramSl.value} MB`; };
    vramSl.onchange = () => persistPrefs({ vramLimitMb: Number(vramSl.value) });

    const diskSl = prefsWin.querySelector('#rtaPrefDisk');
    diskSl.oninput = () => { prefsWin.querySelector('#rtaPrefDiskVal').textContent = `${diskSl.value} GB`; };
    diskSl.onchange = () => persistPrefs({ diskQuotaGb: Number(diskSl.value) });
  };

  const renderPrefControls = () => {
    ensurePrefControlsBuilt();
    prefsWin.querySelectorAll('#rtaThemeGrid .rta-theme-card').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.themeId === prefs.theme);
    });
    prefsWin.querySelectorAll('#rtaQualityGrid .rta-q-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.quality === prefs.graphicsQuality);
    });

    const sc = prefsWin.querySelector('#rtaUiScale');
    sc.value = String(prefs.uiScale || 100);
    prefsWin.querySelector('#rtaUiScaleVal').textContent = `${prefs.uiScale || 100}%`;

    const gpuSel = prefsWin.querySelector('#rtaPrefGpu');
    gpuSel.value = prefs.gpuDevice || 'auto';

    const cpuSl = prefsWin.querySelector('#rtaPrefCpu');
    const maxCores = Math.max(4, latestHardware?.cpu_count || navigator.hardwareConcurrency || 8);
    cpuSl.max = String(maxCores);
    cpuSl.value = String(Math.min(maxCores, prefs.cpuThreads || maxCores));
    prefsWin.querySelector('#rtaPrefCpuVal').textContent = `${cpuSl.value} / ${maxCores} cores`;

    const memSl = prefsWin.querySelector('#rtaPrefMem');
    memSl.value = String(prefs.memoryLimitMb || 4096);
    prefsWin.querySelector('#rtaPrefMemVal').textContent = `${memSl.value} MB`;

    const vramSl = prefsWin.querySelector('#rtaPrefVram');
    vramSl.value = String(prefs.vramLimitMb || 2048);
    prefsWin.querySelector('#rtaPrefVramVal').textContent = `${vramSl.value} MB`;

    const diskSl = prefsWin.querySelector('#rtaPrefDisk');
    diskSl.value = String(prefs.diskQuotaGb || 20);
    prefsWin.querySelector('#rtaPrefDiskVal').textContent = `${diskSl.value} GB`;

    if (latestHardware) {
      const gpuName = latestHardware.gpus?.[0]?.name || window.view3dControl?.getGpuRenderer?.() || 'WebGL GPU';
      prefsWin.querySelector('#rtaGpuBadge').textContent = gpuName.slice(0, 18);
      prefsWin.querySelector('#rtaGpuBadge').title = gpuName;
      prefsWin.querySelector('#rtaDiskSummary').innerHTML = `Workspace folder: <code>${esc(latestHardware.disk_path)}</code> · Project/Cache Used: <b>${latestHardware.work_mb} MB</b> · Disk Free: <b>${latestHardware.disk_free_gb} GB</b> / ${latestHardware.disk_total_gb} GB`;
    }
  };

  const loadManualPane = async () => {
    if (manualLoaded) return;
    manualLoaded = true;
    const body = prefsWin.querySelector('#rtaManBody');
    const links = prefsWin.querySelector('#rtaManLinks');
    const search = prefsWin.querySelector('#rtaManSearch');
    try {
      const r = await fetch('help/manual.html', { cache: 'no-store' });
      if (!r.ok) throw new Error('Manual unavailable');
      const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
      const secs = [...doc.querySelectorAll('section[id]')];
      body.replaceChildren(...secs.map(s => document.importNode(s, true)));
      const renderToc = () => {
        const q = (search.value || '').trim().toLowerCase();
        links.replaceChildren();
        body.querySelectorAll('section[id]').forEach(sec => {
          const match = !q || sec.textContent.toLowerCase().includes(q);
          sec.hidden = !match;
          if (!match) return;
          const a = document.createElement('a');
          a.href = '#' + sec.id;
          a.textContent = sec.querySelector('h3,h2')?.textContent || sec.id;
          a.onclick = (e) => { e.preventDefault(); sec.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
          links.append(a);
        });
      };
      search.oninput = renderToc;
      renderToc();
    } catch {
      body.textContent = 'User manual file (help/manual.html) could not be loaded.';
    }
  };

  const loadSystemPane = async () => {
    if (sysLoaded) return;
    sysLoaded = true;
    const host = prefsWin.querySelector('#rtaSysStatsHost');
    try {
      const r = await fetch('/api/about/stats', { cache: 'no-store' });
      if (!r.ok) throw new Error('Stats unavailable');
      const d = await r.json();
      const t = d.totals || {};
      host.innerHTML = `
        <div class="rta-an-cards">
          <div class="rta-an-card"><small>Files</small><b>${fmtNum(t.files)}</b></div>
          <div class="rta-an-card"><small>Code Lines</small><b>${fmtNum(t.lines)}</b></div>
          <div class="rta-an-card"><small>Languages</small><b>${(d.languages || []).length}</b></div>
          <div class="rta-an-card"><small>Version / Commit</small><b>${esc(d.git?.commit || APP_VERSION_FALLBACK)}</b><span>${esc(d.git?.branch || 'main')}</span></div>
        </div>
        <div class="rta-pref-section"><h4>Languages</h4>
          <table class="rta-an-table"><thead><tr><th>Language</th><th class="num">Files</th><th class="num">Lines</th></tr></thead>
          <tbody>${(d.languages || []).map(l => `<tr><td>${esc(l.name)}</td><td class="num">${fmtNum(l.files)}</td><td class="num">${fmtNum(l.lines)}</td></tr>`).join('')}</tbody></table>
        </div>
      `;
    } catch {
      host.textContent = 'System stats endpoint (/api/about/stats) is unavailable.';
    }
  };

  const REOPEN_PREF_KEY = 'rta.prefs.reopen';
  const fmtWhen = (iso) => {
    try { return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }); }
    catch { return iso || ''; }
  };
  let updating = false;

  const loadModelTools = async (host) => {
    const box = host.querySelector('[data-tools]');
    if (!box) return;
    let t;
    try {
      const r = await fetch('/api/agent/model3d/tools', { cache: 'no-store' });
      if (!r.ok) throw new Error('server answered ' + r.status);
      t = await r.json();
    } catch (e) {
      box.innerHTML = `<p style="margin:0;color:var(--muted)">Could not read model tools (${esc(e.message || e)}).</p>`;
      return;
    }
    const ok = x => `<span class="rta-up-ok">${x}</span>`;
    const bad = x => `<span class="rta-up-bad">${x}</span>`;
    const running = t.install && t.install.state === 'running';
    box.innerHTML = `
      <dl class="rta-up-dl">
        <dt>Sculta engine</dt><dd>${t.sculta ? ok('installed') + (t.sculta_version ? ' · ' + esc(t.sculta_version) : '') : bad('not installed')}</dd>
        <dt>Texture canvas</dt><dd>${t.canvas ? ok('installed') : bad('not installed')}</dd>
        <dt>Node.js</dt><dd>${t.node ? ok('found') + (t.node_version ? ' · ' + esc(t.node_version) : '') : bad('not found') + ' — install from <code>nodejs.org</code> first'}</dd>
        <dt>Folder</dt><dd><code>${esc(t.folder || '')}</code></dd>
      </dl>
      <div class="rta-up-row">
        <button type="button" class="btn${t.ready ? ' secondary' : ''}" data-tools-go style="width:auto;margin:0" ${t.node && !running ? '' : 'disabled'}>${t.ready ? 'Reinstall Sculta' : 'Install Sculta'}</button>
        <span style="font-size:12px;color:var(--muted)">${t.ready ? 'Ready: the Agent builds models without restarting.' : 'Downloads the Sculta engine (~1 MB) and texture canvas. No restart needed.'}</span>
      </div>
      <div class="rta-up-busy" data-tools-busy role="status" aria-live="polite" ${running ? '' : 'hidden'}><span class="rta-up-spin" aria-hidden="true"></span><span data-tools-text>${esc(running ? t.install.text : '')}</span></div>
      <p data-tools-result style="margin:4px 0 0;font-size:12px" ${t.install && t.install.state === 'error' ? '' : 'hidden'}>${t.install && t.install.state === 'error' ? bad(esc(t.install.text)) : ''}</p>
    `;
    const go = box.querySelector('[data-tools-go]');
    const busy = box.querySelector('[data-tools-busy]');
    const watch = async () => {
      go.disabled = true;
      busy.hidden = false;
      for (let i = 0; i < 600 && host.isConnected; i++) {
        await new Promise(r => setTimeout(r, 1000));
        let cur;
        try { cur = await (await fetch('/api/agent/model3d/tools', { cache: 'no-store' })).json(); } catch { continue; }
        busy.querySelector('[data-tools-text]').textContent = (cur.install && cur.install.text) || 'Installing…';
        if (cur.install && cur.install.state !== 'running') {
          window.dispatchEvent(new Event('model-tools-changed'));
          await loadModelTools(host);
          return;
        }
      }
    };
    go.onclick = async () => {
      go.disabled = true;
      busy.hidden = false;
      busy.querySelector('[data-tools-text]').textContent = 'Starting the install…';
      try {
        const r = await fetch('/api/agent/model3d/install', { method: 'POST' });
        if (!r.ok) throw new Error('server answered ' + r.status);
      } catch (e) {
        busy.hidden = true;
        go.disabled = false;
        const res = box.querySelector('[data-tools-result]');
        res.hidden = false;
        res.innerHTML = bad('The install did not start: ' + esc(e.message || e));
        return;
      }
      watch();
    };
    if (running) watch();
  };

  const runSystemUpdate = async (host, startedBefore) => {
    const go = host.querySelector('[data-up-go]');
    const ask = host.querySelector('[data-up-ask]');
    const busy = host.querySelector('[data-up-busy]');
    const text = host.querySelector('[data-up-text]');
    const say = (t) => { busy.hidden = false; text.textContent = t; };
    ask.hidden = true;
    go.disabled = true;
    say('Starting the update…');
    try {
      const r = await fetch('/api/about/update', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.detail || ('server answered ' + r.status));
    } catch (e) {
      busy.hidden = true;
      go.disabled = false;
      const p = document.createElement('p');
      p.className = 'rta-up-bad';
      p.textContent = 'The update did not start: ' + (e.message || e);
      go.parentElement.after(p);
      return;
    }
    updating = true;
    say('Stopping the server…');
    const t0 = Date.now();
    let down = false;
    const tick = async () => {
      let info = null;
      try {
        const r = await fetch('/api/about/update', { cache: 'no-store' });
        if (r.ok) info = await r.json();
      } catch { info = null; }
      if (!info) {
        if (!down) {
          down = true;
          say('Updating: git-update.bat is running in the Road Texture Agent window…');
        }
      } else if (info.started !== startedBefore) {
        say('The server is back. Reloading…');
        try { sessionStorage.setItem(REOPEN_PREF_KEY, 'update'); } catch {}
        setTimeout(() => location.reload(), 400);
        return;
      } else if (down) {
        say('Starting the server again…');
      }
      if (Date.now() - t0 > 20 * 60 * 1000) {
        busy.hidden = false;
        text.textContent = 'The server has not come back after 20 minutes. Look at the Road Texture Agent window for what happened.';
        const sp = busy.querySelector('.rta-up-spin');
        if (sp) sp.hidden = true;
        updating = false;
        return;
      }
      setTimeout(tick, 1000);
    };
    setTimeout(tick, 1200);
  };

  const loadUpdatePane = async () => {
    if (updating) return;
    updLoaded = true;
    const host = prefsWin.querySelector('#rtaUpdateHost');
    let info;
    try {
      const r = await fetch('/api/about/update', { cache: 'no-store' });
      if (!r.ok) throw new Error('server answered ' + r.status);
      info = await r.json();
    } catch (e) {
      host.innerHTML = `<div class="rta-pref-section"><h4>System Updates</h4><p style="margin:0;color:var(--muted)">The server did not answer (${esc(e.message || e)}). Start it with <code>python server.py</code>.</p></div>`;
      return;
    }
    if (updating) return;

    const last = info.last;
    const can = !!info.script && info.restartable && !info.running;
    const why = !info.script
      ? `<p class="rta-up-bad">git-update.bat was not found. Put it in the program folder (where <code>server.py</code> is) or a folder above it. Looked in:</p><ul>${(info.looked || []).map(l => `<li><code>${esc(l)}</code></li>`).join('')}</ul>`
      : !info.restartable
        ? '<p class="rta-up-bad">This server was not started with <code>python server.py</code>, so it cannot start itself again. Stop it, run the update, then start it yourself.</p>'
        : info.running ? '<p style="color:var(--muted)">An update is already running.</p>' : '';

    host.innerHTML = `
      <div class="rta-pref-section">
        <h4>System Updates &amp; Restart</h4>
        <dl class="rta-up-dl">
          <dt>Version</dt><dd>${esc(info.version || APP_VERSION_FALLBACK)}</dd>
          <dt>Commit</dt><dd data-up-commit style="color:var(--muted)">Loading…</dd>
          <dt>Update script</dt><dd>${info.script ? `<code>${esc(info.script)}</code>` : 'not found'}</dd>
          <dt>Server running since</dt><dd>${info.started ? esc(fmtWhen(new Date(info.started * 1000).toISOString())) : '—'}</dd>
        </dl>
        ${why}
        <p style="margin:10px 0 8px;color:var(--muted)">Update runs <code>git-update.bat</code>, stops the server, starts it again in a new window, and reloads this page automatically.</p>
        <div class="rta-up-row">
          <button type="button" class="btn" data-up-go style="width:auto;margin:0" ${can ? '' : 'disabled'}>Update and restart</button>
        </div>
        <div class="rta-up-ask" data-up-ask hidden>
          <p style="margin:0 0 8px">The server stops for the update. Anything it is working on now (a generation, an export, a bake) stops too, and this page reloads when it is back.</p>
          <div class="rta-up-row" style="margin:0">
            <button type="button" class="btn" data-up-yes style="width:auto;margin:0">Stop, update and restart</button>
            <button type="button" class="btn secondary" data-up-no style="width:auto;margin:0">Cancel</button>
          </div>
        </div>
        <div class="rta-up-busy" data-up-busy role="status" aria-live="polite" hidden>
          <span class="rta-up-spin" aria-hidden="true"></span>
          <span data-up-text></span>
        </div>
      </div>
      <div class="rta-pref-section">
        <h4>Model Tools (Built-in Agent)</h4>
        <div data-tools><p style="margin:0;color:var(--muted)">Checking…</p></div>
      </div>
      <div class="rta-pref-section">
        <h4>Last Update</h4>
        ${last
          ? `<p style="margin:0 0 6px">${esc(fmtWhen(last.finished || last.at))} · ${last.ok ? '<span class="rta-up-ok">finished</span>' : `<span class="rta-up-bad">failed (exit code ${esc(last.code)})</span>`}${last.commit_before || last.commit_after ? ` · commit ${esc(last.commit_before || '?')} → ${esc(last.commit_after || '?')}${last.commit_before && last.commit_before === last.commit_after ? ' (no new changes)' : ''}` : ''}</p><pre class="rta-up-log">${esc(last.log || '(no output)')}</pre>`
          : '<p style="margin:0;color:var(--muted)">No update has been run from here yet.</p>'}
      </div>
    `;
    loadModelTools(host);
    fetch('/api/about/stats', { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null)
      .then(d => {
        const g = d?.git;
        const dd = host.querySelector('[data-up-commit]');
        if (!dd) return;
        if (!g) { dd.textContent = '—'; return; }
        dd.style.color = '';
        dd.innerHTML = `${esc(g.short || g.commit || '')}${g.branch ? ' on ' + esc(g.branch) : ''}${g.date ? ' · ' + esc(fmtWhen(g.date)) : ''}${g.subject ? `<br><span style="color:var(--muted)">${esc(g.subject)}</span>` : ''}`;
      })
      .catch(() => {});
    const ask = host.querySelector('[data-up-ask]');
    host.querySelector('[data-up-go]').onclick = () => { ask.hidden = false; ask.querySelector('[data-up-yes]').focus(); };
    host.querySelector('[data-up-no]').onclick = () => { ask.hidden = true; host.querySelector('[data-up-go]').focus(); };
    host.querySelector('[data-up-yes]').onclick = () => runSystemUpdate(host, info.started);
  };

  let lastHwFetchAt = 0;
  const refreshHardwareBg = () => {
    const now = Date.now();
    if (latestHardware && now - lastHwFetchAt < 5000) return;
    lastHwFetchAt = now;
    fetch('/api/system/metrics', { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null)
      .then(m => {
        if (!m) return;
        latestHardware = m;
        if (!prefsWin.hidden) renderPrefControls();
      })
      .catch(() => {});
  };

  const openPreferences = (tab = 'ui') => {
    prefsWin.hidden = false;
    prefsWin.querySelectorAll('[data-ptab]').forEach(b => b.classList.toggle('active', b.dataset.ptab === tab));
    prefsWin.querySelectorAll('[data-ppane]').forEach(p => { p.hidden = p.dataset.ppane !== tab; });
    renderPrefControls();
    if (tab === 'hardware') refreshHardwareBg();
    if (tab === 'manual') loadManualPane();
    if (tab === 'system') loadSystemPane();
    if (tab === 'update') loadUpdatePane();
  };

  prefsWin.querySelectorAll('[data-ptab]').forEach(btn => {
    btn.onclick = () => openPreferences(btn.dataset.ptab);
  });

  // --- Help -> Analyze Hover Window (#rtaAnalyzeWin) ---
  const analyzeWin = document.createElement('section');
  analyzeWin.className = 'rta-float-win';
  analyzeWin.id = 'rtaAnalyzeWin';
  analyzeWin.hidden = true;
  analyzeWin.style.cssText = 'width:min(880px,94vw);height:min(680px,86vh);left:50%;top:50%;transform:translate(-50%,-50%)';
  analyzeWin.innerHTML = `
    <div class="rta-fw-head" id="rtaAnalyzeDrag">
      <span class="app-mark" aria-hidden="true"></span>
      <h2>Scene &amp; Project Analyzer</h2>
      <span class="rta-fw-sub">Polygons · Tris · Per-Object Memory &amp; GPU · Live Project CPU/GPU</span>
      <button type="button" class="rta-fw-close" id="rtaAnalyzeClose" aria-label="Close Analyzer">×</button>
    </div>
    <div class="rta-fw-body">
      <div class="rta-an-bar">
        <button type="button" class="btn" id="rtaRunAnalyzeBtn" style="width:auto;margin:0">Analyze Scene</button>
        <label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--muted);cursor:pointer">
          <input type="checkbox" id="rtaAnalyzeLive" checked style="accent-color:var(--blue)"> Live refresh (1.5s)
        </label>
        <input type="search" id="rtaAnalyzeSearch" placeholder="Filter scene objects…" style="margin-left:auto;background:var(--field);color:var(--ink);border:1px solid var(--line);border-radius:6px;padding:5px 9px;font-size:12px;width:200px">
        <select id="rtaAnalyzeSort" style="background:var(--field);color:var(--ink);border:1px solid var(--line);border-radius:6px;padding:5px 8px;font-size:12px">
          <option value="tris">Sort: Polygons / Tris</option>
          <option value="gpuMb">Sort: GPU Memory</option>
          <option value="memMb">Sort: Total Memory</option>
          <option value="name">Sort: Object Name</option>
        </select>
      </div>
      <div class="rta-an-cards" id="rtaLiveSysCards">
        <div class="rta-an-card"><small>Project CPU Usage</small><b id="anCpuPct">0%</b><div class="rta-meter"><i id="anCpuBar" style="width:0%"></i></div><span id="anCpuSub">Waiting…</span></div>
        <div class="rta-an-card"><small>Project GPU / VRAM</small><b id="anGpuVal">0 MB</b><div class="rta-meter"><i id="anGpuBar" style="width:0%"></i></div><span id="anGpuSub">WebGL</span></div>
        <div class="rta-an-card"><small>System &amp; App RAM</small><b id="anRamVal">0 MB</b><div class="rta-meter"><i id="anRamBar" style="width:0%"></i></div><span id="anRamSub">JS Heap / RSS</span></div>
        <div class="rta-an-card"><small>3D Viewport Totals</small><b id="anTriVal">0 tris</b><span id="anSceneSub">0 objects · 0 draw calls</span></div>
      </div>
      <div class="rta-an-cards" id="rtaSceneSummaryStrip">
        <div class="rta-an-card"><small>Polygons</small><b id="anPolyTot">0</b></div>
        <div class="rta-an-card"><small>Triangles (Tris)</small><b id="anTrisTot">0</b></div>
        <div class="rta-an-card"><small>Vertices</small><b id="anVertTot">0</b></div>
        <div class="rta-an-card"><small>Scene GPU Memory</small><b id="anSceneGpu">0 MB</b><span id="anSceneTexGeo">0 MB geo · 0 MB tex</span></div>
      </div>
      <div style="border:1px solid var(--line);border-radius:8px;overflow:auto;max-height:310px;background:var(--field)">
        <table class="rta-an-table">
          <thead>
            <tr>
              <th>Object</th>
              <th>Type</th>
              <th class="num">Polygons</th>
              <th class="num">Tris</th>
              <th class="num">Share</th>
              <th class="num">Memory (MB)</th>
              <th class="num">GPU (MB)</th>
            </tr>
          </thead>
          <tbody id="rtaAnalyzeTbody">
            <tr><td colspan="7" style="text-align:center;color:var(--muted);padding:18px">Click <b>Analyze Scene</b> to inspect objects in the 3D viewport.</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  `;
  document.body.append(analyzeWin);
  makeDraggable(analyzeWin, analyzeWin.querySelector('#rtaAnalyzeDrag'));

  let analyzeTimer = null;
  let lastSceneReport = null;

  const renderAnalyzeTable = () => {
    const tbody = analyzeWin.querySelector('#rtaAnalyzeTbody');
    const report = lastSceneReport;
    if (!report || !report.objects?.length) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:18px">No 3D meshes loaded yet. Open the <b>3D</b> tab and generate or import a scene, then click <b>Analyze Scene</b>.</td></tr>';
      return;
    }
    const q = (analyzeWin.querySelector('#rtaAnalyzeSearch').value || '').trim().toLowerCase();
    const sortBy = analyzeWin.querySelector('#rtaAnalyzeSort').value || 'tris';
    const rows = report.objects
      .filter(o => !q || o.name.toLowerCase().includes(q) || o.kind.toLowerCase().includes(q))
      .sort((a, b) => sortBy === 'name' ? a.name.localeCompare(b.name) : (b[sortBy] - a[sortBy]));
    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:14px">No objects match filter.</td></tr>';
      return;
    }
    tbody.innerHTML = rows.map(o => `
      <tr>
        <td><b>${esc(o.name)}</b>${o.meshes > 1 ? ` <small style="color:var(--muted)">(${o.meshes})</small>` : ''}</td>
        <td style="color:var(--muted)">${esc(o.kind)}</td>
        <td class="num">${fmtNum(o.polygons)}</td>
        <td class="num">${fmtNum(o.tris)}</td>
        <td class="num">${o.sharePct}%</td>
        <td class="num">${o.memMb.toFixed(2)}</td>
        <td class="num">${o.gpuMb.toFixed(2)}</td>
      </tr>
    `).join('');
  };

  const runAnalyzeRefresh = async (includeScene = true) => {
    if (includeScene || !lastSceneReport) {
      const sceneReport = window.view3dControl?.analyzeScene?.() || {
        totalPolygons: 0, totalTris: 0, totalVertices: 0, totalMeshes: 0, totalObjects: 0,
        drawCalls: 0, totalGeomMb: 0, totalTexMb: 0, totalGpuMb: 0, gpuRenderer: 'WebGL', objects: [],
      };
      lastSceneReport = sceneReport;
      analyzeWin.querySelector('#anPolyTot').textContent = fmtNum(sceneReport.totalPolygons);
      analyzeWin.querySelector('#anTrisTot').textContent = fmtNum(sceneReport.totalTris);
      analyzeWin.querySelector('#anVertTot').textContent = fmtNum(sceneReport.totalVertices);
      analyzeWin.querySelector('#anSceneGpu').textContent = `${sceneReport.totalGpuMb.toFixed(2)} MB`;
      analyzeWin.querySelector('#anSceneTexGeo').textContent = `${sceneReport.totalGeomMb.toFixed(2)} MB geo · ${sceneReport.totalTexMb.toFixed(2)} MB tex`;
      analyzeWin.querySelector('#anTriVal').textContent = `${fmtNum(sceneReport.totalTris)} tris`;
      analyzeWin.querySelector('#anSceneSub').textContent = `${sceneReport.totalObjects} objects · ${sceneReport.drawCalls} draw calls`;
      renderAnalyzeTable();
    }
    const sceneReport = lastSceneReport;

    try {
      const r = await fetch('/api/system/metrics', { cache: 'no-store' });
      if (r.ok) {
        const m = await r.json();
        latestHardware = m;
        analyzeWin.querySelector('#anCpuPct').textContent = `${m.cpu_pct}%`;
        analyzeWin.querySelector('#anCpuBar').style.width = `${Math.min(100, m.cpu_pct)}%`;
        analyzeWin.querySelector('#anCpuSub').textContent = `${m.cpu_count} cores · Limit: ${prefs.cpuThreads}`;

        const jsHeapMb = performance?.memory?.usedJSHeapSize ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null;
        const ramPct = m.ram_total_mb ? Math.min(100, Math.round((m.ram_used_mb / m.ram_total_mb) * 100)) : 0;
        analyzeWin.querySelector('#anRamVal').textContent = `${fmtNum(Math.round(m.proc_rss_mb || m.ram_used_mb))} MB`;
        analyzeWin.querySelector('#anRamBar').style.width = `${ramPct}%`;
        analyzeWin.querySelector('#anRamSub').textContent = `Sys ${fmtNum(Math.round(m.ram_used_mb))}/${fmtNum(Math.round(m.ram_total_mb))} MB${jsHeapMb != null ? ` · UI ${jsHeapMb} MB` : ''}`;

        const gpu = m.gpus?.[0];
        if (gpu) {
          const gPct = gpu.mem_total_mb ? Math.min(100, Math.round((gpu.mem_used_mb / gpu.mem_total_mb) * 100)) : gpu.util_pct;
          analyzeWin.querySelector('#anGpuVal').textContent = `${gpu.util_pct}% · ${Math.round(gpu.mem_used_mb)} MB`;
          analyzeWin.querySelector('#anGpuBar').style.width = `${gPct}%`;
          analyzeWin.querySelector('#anGpuSub').textContent = `${gpu.name} (${Math.round(gpu.mem_total_mb)} MB)`;
        } else {
          const vramPct = Math.min(100, Math.round((sceneReport.totalGpuMb / Math.max(256, prefs.vramLimitMb || 2048)) * 100));
          analyzeWin.querySelector('#anGpuVal').textContent = `${sceneReport.totalGpuMb.toFixed(2)} MB`;
          analyzeWin.querySelector('#anGpuBar').style.width = `${vramPct}%`;
          analyzeWin.querySelector('#anGpuSub').textContent = `${sceneReport.gpuRenderer} · Budget ${prefs.vramLimitMb} MB`;
        }
      }
    } catch {}
  };

  const stopAnalyzeTimer = () => { if (analyzeTimer) { clearInterval(analyzeTimer); analyzeTimer = null; } };
  const startAnalyzeTimer = () => {
    stopAnalyzeTimer();
    if (analyzeWin.hidden || !analyzeWin.querySelector('#rtaAnalyzeLive').checked) return;
    analyzeTimer = setInterval(() => runAnalyzeRefresh(false), 1500);
  };

  analyzeWin.querySelector('#rtaAnalyzeClose').onclick = () => { analyzeWin.hidden = true; stopAnalyzeTimer(); };
  analyzeWin.querySelector('#rtaRunAnalyzeBtn').onclick = () => runAnalyzeRefresh(true);
  analyzeWin.querySelector('#rtaAnalyzeLive').onchange = () => startAnalyzeTimer();
  analyzeWin.querySelector('#rtaAnalyzeSearch').oninput = renderAnalyzeTable;
  analyzeWin.querySelector('#rtaAnalyzeSort').onchange = renderAnalyzeTable;

  const openAnalyzeWindow = () => {
    analyzeWin.hidden = false;
    runAnalyzeRefresh(true);
    startAnalyzeTimer();
  };

  // --- Help -> About Hover Window (#rtaAboutWin) ---
  const aboutWin = document.createElement('section');
  aboutWin.className = 'rta-float-win';
  aboutWin.id = 'rtaAboutWin';
  aboutWin.hidden = true;
  aboutWin.style.cssText = 'width:min(520px,92vw);left:50%;top:50%;transform:translate(-50%,-50%)';
  aboutWin.innerHTML = `
    <div class="rta-fw-head" id="rtaAboutDrag">
      <span class="app-mark" aria-hidden="true"></span>
      <h2>About System</h2>
      <button type="button" class="rta-fw-close" id="rtaAboutClose" aria-label="Close About">×</button>
    </div>
    <div class="rta-fw-body">
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:12px">
        <span class="app-mark" style="width:28px;height:28px;border-radius:6px;flex-shrink:0"></span>
        <div>
          <strong style="font-size:16px;display:block">Road Texture Agent Studio</strong>
          <small id="rtaAboutVerLine" style="color:var(--blue-ink)">Update Version: ${APP_VERSION_FALLBACK}</small>
        </div>
      </div>
      <p style="margin:0 0 12px;font-size:13px;line-height:1.55;color:var(--muted)">
        All-in-one local 3D masterplan, road texture generation, architectural building &amp; interior studio, 360° depth-aware unit viewer, video/image post-production suite, AI assistant, and visual Web UI node builder — running locally with standalone HTML/CSS/JS export.
      </p>
      <div class="rta-pref-section" style="margin-bottom:12px">
        <h4>Included Modules</h4>
        <div style="font-size:12px;color:var(--ink);line-height:1.6">
          • Road Texture Training &amp; Vector Generation<br>
          • 3D Interactive Masterplan, Lighting, Weather &amp; WebGL/Path-Traced Rendering<br>
          • Dynamic Building Creator, 360° Panorama &amp; Depth Material Editor<br>
          • Video Editor, Image Editor, Memory Bank &amp; Web UI Node Builder
        </div>
      </div>
      <div style="display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap">
        <button type="button" class="btn secondary" id="rtaAboutManualBtn" style="width:auto;margin:0">User Manual</button>
        <button type="button" class="btn secondary" id="rtaAboutUpdBtn" style="width:auto;margin:0">Check Updates</button>
        <button type="button" class="btn" id="rtaAboutOkBtn" style="width:auto;margin:0">Close</button>
      </div>
    </div>
  `;
  document.body.append(aboutWin);
  makeDraggable(aboutWin, aboutWin.querySelector('#rtaAboutDrag'));
  aboutWin.querySelector('#rtaAboutClose').onclick = aboutWin.querySelector('#rtaAboutOkBtn').onclick = () => { aboutWin.hidden = true; };
  aboutWin.querySelector('#rtaAboutManualBtn').onclick = () => { aboutWin.hidden = true; openPreferences('manual'); };
  aboutWin.querySelector('#rtaAboutUpdBtn').onclick = () => { aboutWin.hidden = true; openPreferences('update'); };

  const openAboutWindow = async () => {
    aboutWin.hidden = false;
    const uiVer = document.getElementById('uiVersion')?.textContent?.trim();
    const verEl = aboutWin.querySelector('#rtaAboutVerLine');
    verEl.textContent = `Update Version: ${uiVer || APP_VERSION_FALLBACK}`;
    try {
      const r = await fetch('/api/about/stats', { cache: 'no-store' });
      if (r.ok) {
        const d = await r.json();
        const commit = d.git?.commit ? ` · Commit ${d.git.commit}` : '';
        const branch = d.git?.branch ? ` (${d.git.branch})` : '';
        verEl.textContent = `Update Version: ${uiVer || APP_VERSION_FALLBACK}${commit}${branch}`;
      }
    } catch {}
  };

  // --- Topbar Menu Dropdown Behavior ---
  const fileBtn = document.getElementById('menuFileBtn');
  const fileDrop = document.getElementById('menuFileDrop');
  const helpBtn = document.getElementById('menuHelpBtn');
  const helpDrop = document.getElementById('menuHelpDrop');
  if (fileDrop) { fileDrop.style.position = 'fixed'; document.body.append(fileDrop); }
  if (helpDrop) { helpDrop.style.position = 'fixed'; document.body.append(helpDrop); }

  const closeMenus = () => {
    if (fileDrop) fileDrop.hidden = true;
    if (helpDrop) helpDrop.hidden = true;
    fileBtn?.setAttribute('aria-expanded', 'false');
    helpBtn?.setAttribute('aria-expanded', 'false');
  };
  const placeDrop = (btn, drop) => {
    const r = btn.getBoundingClientRect();
    drop.style.left = Math.max(8, Math.min(window.innerWidth - 240, r.left)) + 'px';
    drop.style.top = (r.bottom + 4) + 'px';
  };
  const openMenu = (which) => {
    closeMenus();
    if (which === 'file' && fileDrop && fileBtn) {
      placeDrop(fileBtn, fileDrop);
      fileDrop.hidden = false;
      fileBtn.setAttribute('aria-expanded', 'true');
    } else if (which === 'help' && helpDrop && helpBtn) {
      placeDrop(helpBtn, helpDrop);
      helpDrop.hidden = false;
      helpBtn.setAttribute('aria-expanded', 'true');
    }
  };

  fileBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (fileDrop?.hidden) openMenu('file');
    else closeMenus();
  });
  helpBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (helpDrop?.hidden) openMenu('help');
    else closeMenus();
  });
  fileBtn?.addEventListener('mouseenter', () => { if (helpDrop && !helpDrop.hidden) openMenu('file'); });
  helpBtn?.addEventListener('mouseenter', () => { if (fileDrop && !fileDrop.hidden) openMenu('help'); });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.rta-menubar') && !e.target.closest('.rta-menu-drop')) closeMenus();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeMenus();
      return;
    }
    const mod = e.ctrlKey || e.metaKey;
    if (!mod) return;
    if (e.key.toLowerCase() === 's' && e.shiftKey) { e.preventDefault(); openSaveAsModal(); }
    else if (e.key.toLowerCase() === 's') { e.preventDefault(); saveProject(); }
    else if (e.key.toLowerCase() === 'o') { e.preventDefault(); openProjectModal(); }
    else if (e.key.toLowerCase() === 'n' && e.altKey) { e.preventDefault(); openNewProjectModal(); }
    else if (e.key === ',') { e.preventDefault(); openPreferences('ui'); }
  });

  fileDrop?.querySelectorAll('[data-file-action]').forEach(btn => {
    btn.onclick = () => {
      const act = btn.dataset.fileAction;
      closeMenus();
      if (act === 'new') openNewProjectModal();
      else if (act === 'open') openProjectModal();
      else if (act === 'save') saveProject();
      else if (act === 'saveas') openSaveAsModal();
      else if (act === 'new-scene') openNewSceneModal();
      else if (act === 'open-scene') openProjectScenesModal();
      else if (act === 'preferences') openPreferences('ui');
    };
  });

  helpDrop?.querySelectorAll('[data-help-action]').forEach(btn => {
    btn.onclick = () => {
      const act = btn.dataset.helpAction;
      closeMenus();
      if (act === 'analyze') openAnalyzeWindow();
      else if (act === 'about') openAboutWindow();
    };
  });

  // Wire 3D tab's Project workspace quick buttons (may mount asynchronously after view3d loads)
  document.addEventListener('click', (e) => {
    if (e.target.closest('#rtaPanelSaveProj')) saveProject();
    else if (e.target.closest('#rtaPanelOpenProj')) openProjectModal();
    else if (e.target.closest('#rtaPanelNewScene')) openNewSceneModal();
    else if (e.target.closest('#rtaPanelOpenScene')) openProjectScenesModal();
  });

  // Expose unified global API
  window.rtaProject = {
    getActive: () => ({ ...activeProject, scenes: (activeProject.scenes || []).map(s => ({ ...s })) }),
    newProject,
    saveProject,
    createProjectScene,
    switchProjectScene,
    openProjectModal,
    openSaveAsModal,
    openNewProjectModal,
    openNewSceneModal,
    openProjectScenesModal,
    restoreFullProject,
    openPreferences,
    openAnalyzeWindow,
    openAboutWindow,
    getPreferences: () => ({ ...prefs }),
    setPreferences: persistPrefs,
    setGraphicsQuality: applyGraphicsQuality,
  };

  // After an update & restart, automatically reopen Preferences on the Update tab to show the result
  try {
    const re = sessionStorage.getItem(REOPEN_PREF_KEY);
    if (re) {
      sessionStorage.removeItem(REOPEN_PREF_KEY);
      openPreferences(re);
    }
  } catch {}
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initProjectMenus);
else initProjectMenus();
