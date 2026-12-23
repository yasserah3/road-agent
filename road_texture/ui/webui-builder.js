// Interactive Web UI Node Builder Tab for Road Texture Agent.
// Layout: Node Library (left) · Vertical Node Graph + Inspector (center) ·
//         Live Preview + Separate Code Panel (right) · Console / Smart Debug (bottom dock).

import {
  WEBUI_CATEGORIES,
  WEBUI_NODE_TYPES,
  NODE_TYPE_MAP,
  createNode,
  createWebUITemplate,
  autoLayoutGraph,
  compileWebUI,
  analyzeWebUI,
} from './webui-nodes.js';

const STORAGE_KEY = 'rta_webui_project_v1';

const CSS = `
#pane-webui{grid-column:1 / -1;grid-row:1 / -1;display:flex;flex-direction:column;height:100%;min-height:0;background:#091119;color:#e6eef6;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;overflow:hidden;padding:0}
#pane-webui[hidden]{display:none!important}
.wu-bar{display:flex;align-items:center;gap:8px;padding:8px 12px;background:#0e1924;border-bottom:1px solid #284056;flex-wrap:wrap;flex-shrink:0}
.wu-bar strong{font-size:13px;letter-spacing:.04em;color:#7dd3fc;margin-right:6px}
.wu-bar select,.wu-bar input[type=text]{background:#09131c;color:#e6eef6;border:1px solid #35526d;border-radius:6px;padding:5px 8px;font-size:12px}
.wu-btn{background:#182c3d;color:#e6eef6;border:1px solid #375875;border-radius:6px;padding:5px 10px;font-size:12px;cursor:pointer;font-weight:500}
.wu-btn:hover{background:#213d54;border-color:#5ba4d9}
.wu-btn.primary{background:#0d9488;border-color:#2dd4bf;color:#031a18;font-weight:700}
.wu-btn.accent{background:#0369a1;border-color:#38bdf8;color:#f0f9ff;font-weight:600}
.wu-btn.danger{background:#4c1d24;border-color:#b91c1c;color:#fecaca}
.wu-btn:disabled{opacity:.45;cursor:default}
.wu-spacer{flex:1}
.wu-tabstrip{display:flex;align-items:center;gap:4px;padding:5px 10px 0;background:#0a131c;border-bottom:1px solid #284056;overflow-x:auto;flex-shrink:0}
.wu-ptab{display:inline-flex;align-items:center;gap:7px;padding:6px 10px 7px;border-radius:8px 8px 0 0;border:1px solid #243b50;border-bottom:0;background:#0e1b27;color:#94a3b8;font-size:12px;cursor:pointer;white-space:nowrap;user-select:none;max-width:210px}
.wu-ptab:hover{background:#142535;color:#e2e8f0}
.wu-ptab.active{background:#0e1924;border-color:#38bdf8;color:#f0f9ff;font-weight:600;box-shadow:inset 0 2px 0 #34f5c5}
.wu-ptab-name{overflow:hidden;text-overflow:ellipsis;max-width:140px}
.wu-dirty-dot{width:7px;height:7px;border-radius:50%;background:#f59e0b;flex-shrink:0}
.wu-ptab-close{border:0;background:transparent;color:inherit;opacity:.65;cursor:pointer;padding:0 3px;border-radius:4px;font-size:14px;line-height:1}
.wu-ptab-close:hover{opacity:1;background:rgba(248,113,113,.22);color:#fecaca}
.wu-ptab-add{padding:5px 10px;margin-bottom:4px;border-radius:6px;border:1px dashed #355875;background:transparent;color:#7dd3fc;font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap}
.wu-ptab-add:hover{background:#132638;border-color:#38bdf8;color:#fff}
#wuCloseDialog{background:#0e1924;color:#e6eef6;border:1px solid #38bdf8;border-radius:12px;padding:18px 20px;max-width:420px;width:92vw;box-shadow:0 24px 64px rgba(0,0,0,.65)}
#wuCloseDialog::backdrop{background:rgba(2,6,14,.72);backdrop-filter:blur(4px)}
#wuCloseDialog h3{margin:0 0 8px;font-size:15px;color:#7dd3fc}
#wuCloseDialog p{margin:0 0 16px;font-size:13px;line-height:1.5;color:#cbd5e1}
#wuCloseDialog .wu-dlg-actions{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap}
.wu-main-grid{flex:1;display:grid;grid-template-columns:238px minmax(360px,1.2fr) minmax(360px,1fr);min-height:0;overflow:hidden}
.wu-palette{background:#0c1620;border-right:1px solid #253b50;display:flex;flex-direction:column;min-height:0}
.wu-pane-h{padding:8px 10px;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#8ab6d6;border-bottom:1px solid #1f3346;display:flex;align-items:center;justify-content:space-between;flex-shrink:0}
.wu-pal-search{margin:8px;background:#071018;color:#e6eef6;border:1px solid #2d4962;border-radius:6px;padding:6px 8px;font-size:12px}
.wu-pal-list{flex:1;overflow:auto;padding:0 8px 12px}
.wu-cat{margin-bottom:8px}
.wu-cat-h{display:flex;align-items:center;gap:6px;width:100%;padding:5px 6px;border:0;background:transparent;color:#cbd5e1;font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;cursor:pointer;text-align:left}
.wu-cat-dot{width:8px;height:8px;border-radius:50%;flex-shrink:0}
.wu-pal-items{display:grid;gap:4px;padding:2px 0 4px}
.wu-pal-item{display:flex;flex-direction:column;gap:1px;padding:6px 8px;border-radius:7px;background:#11202e;border:1px solid #263f56;color:#e2e8f0;text-align:left;cursor:pointer;font-size:12px}
.wu-pal-item:hover{border-color:#38bdf8;background:#162b3e}
.wu-pal-item small{font-size:10.5px;color:#8aa4bc;line-height:1.25}
.wu-center{display:flex;flex-direction:column;min-height:0;border-right:1px solid #253b50;background:#081018}
.wu-graph-wrap{flex:1;display:grid;grid-template-columns:1fr 246px;min-height:0;overflow:hidden}
.wu-canvas{overflow:auto;padding:16px;background-image:radial-gradient(#1f354a 1px,transparent 1px);background-size:20px 20px;position:relative}
.wu-stack{display:flex;flex-direction:column;align-items:stretch;gap:0;max-width:460px;margin:0 auto;transform-origin:top center}
.wu-connector{height:18px;display:flex;justify-content:center;align-items:center;position:relative}
.wu-connector::before{content:'';width:2px;height:100%;background:linear-gradient(180deg,#38bdf8,#34f5c5)}
.wu-connector::after{content:'';width:6px;height:6px;border-radius:50%;background:#34f5c5;position:absolute;bottom:2px}
.wu-node{background:#11202e;border:1px solid #2f4f6b;border-radius:10px;padding:8px 10px;cursor:pointer;transition:border-color .15s,box-shadow .15s}
.wu-node:hover{border-color:#60a5fa}
.wu-node.selected{border-color:#34f5c5;box-shadow:0 0 0 2px rgba(52,245,197,.28)}
.wu-node-head{display:flex;align-items:center;gap:7px;font-size:12.5px;font-weight:600}
.wu-node-tag{font-size:9.5px;text-transform:uppercase;letter-spacing:.06em;padding:2px 6px;border-radius:999px;background:#1e3447;color:#93c5fd;margin-left:auto}
.wu-node-meta{font-size:11px;color:#8aa4bc;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wu-group{background:#0d1a26;border:1.5px dashed #38bdf8;border-radius:12px;padding:10px}
.wu-group.header_group{border-color:#a78bfa}
.wu-group.footer_group{border-color:#94a3b8}
.wu-group.modal_group{border-color:#f472b6}
.wu-group.section_group{border-color:#34d399}
.wu-group.selected{border-style:solid;border-color:#34f5c5;box-shadow:0 0 0 2px rgba(52,245,197,.22)}
.wu-group-children{display:flex;flex-direction:column;gap:0;margin-top:8px;padding-left:14px;border-left:2px solid #244058}
.wu-inspector{background:#0c1620;border-left:1px solid #22384c;padding:10px;overflow:auto;display:flex;flex-direction:column;gap:8px}
.wu-inspector h4{margin:0;font-size:12px;color:#7dd3fc;text-transform:uppercase;letter-spacing:.06em}
.wu-inspector label{display:flex;flex-direction:column;gap:3px;font-size:11.5px;color:#9cb4c9}
.wu-inspector input,.wu-inspector select,.wu-inspector textarea{background:#071018;color:#e6eef6;border:1px solid #2f4f6b;border-radius:6px;padding:5px 7px;font-size:12px;font-family:inherit}
.wu-inspector .wu-ins-row{display:flex;gap:5px;flex-wrap:wrap}
.wu-right{display:flex;flex-direction:column;min-height:0;background:#0a131c}
.wu-preview-box{flex:1.25;display:flex;flex-direction:column;min-height:0;border-bottom:1px solid #253b50}
.wu-preview-stage{flex:1;background:#060c13;display:flex;justify-content:center;align-items:stretch;padding:8px;overflow:auto}
.wu-preview-stage iframe{border:1px solid #2e4b66;border-radius:10px;background:#070e17;width:100%;height:100%;transition:width .2s ease}
.wu-preview-stage.tablet iframe{width:768px;max-width:100%}
.wu-preview-stage.mobile iframe{width:390px;max-width:100%}
.wu-code-box{flex:0.9;display:flex;flex-direction:column;min-height:0;background:#081018}
.wu-code-tabs{display:flex;gap:4px;align-items:center}
.wu-code-tabs button{padding:3px 9px;border-radius:5px;border:1px solid transparent;background:transparent;color:#94a3b8;font-size:11px;cursor:pointer;font-weight:600}
.wu-code-tabs button.active{background:#193146;border-color:#38bdf8;color:#e0f2fe}
.wu-code-pre{flex:1;margin:0;padding:10px 12px;overflow:auto;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11.5px;line-height:1.45;color:#cbd5e1;white-space:pre}
.wu-console{height:178px;border-top:1px solid #284056;background:#0b141e;display:flex;flex-direction:column;flex-shrink:0}
.wu-con-tabs{display:flex;align-items:center;gap:6px;padding:5px 10px;border-bottom:1px solid #1e3346;background:#0e1924}
.wu-con-tabs button{padding:4px 10px;border-radius:5px;border:1px solid transparent;background:transparent;color:#94a3b8;font-size:11.5px;font-weight:600;cursor:pointer}
.wu-con-tabs button.active{background:#193247;border-color:#38bdf8;color:#e0f2fe}
.wu-badge-err{background:#7f1d1d;color:#fecaca;border-radius:999px;padding:1px 6px;font-size:10px;margin-left:4px}
.wu-badge-warn{background:#78350f;color:#fde68a;border-radius:999px;padding:1px 6px;font-size:10px;margin-left:4px}
.wu-con-body{flex:1;overflow:auto;padding:8px 12px;display:flex;flex-direction:column;gap:6px;font-size:12px}
.wu-issue{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 10px;border-radius:8px;background:#101f2d;border:1px solid #2a4259}
.wu-issue.error{border-left:3px solid #ef4444}
.wu-issue.warning{border-left:3px solid #f59e0b}
.wu-issue strong{display:block;font-size:12px;color:#f1f5f9}
.wu-issue span{display:block;font-size:11px;color:#93c5fd;margin-top:2px}
.wu-run-line{font-family:ui-monospace,Menlo,monospace;font-size:11px;color:#94a3b8;padding:3px 0;border-bottom:1px solid #172736}
.wu-run-line b{color:#34f5c5}
@media(max-width:1180px){.wu-main-grid{grid-template-columns:200px 1fr 1fr}.wu-graph-wrap{grid-template-columns:1fr}}
`;

function initWebUI() {
  const pane = document.getElementById('pane-webui');
  if (!pane) return;
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.append(style);

  const SAVED_KEY = 'rta_webui_saved_projects_v1';
  const loadSavedLocal = () => {
    try {
      const raw = localStorage.getItem(SAVED_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter(p => p && p.id && Array.isArray(p.nodes)) : [];
    } catch { return []; }
  };
  const writeSavedLocal = (list) => {
    try { localStorage.setItem(SAVED_KEY, JSON.stringify(list)); } catch {}
  };

  let savedProjects = loadSavedLocal();
  const mkTab = (proj, { saved = false, dirty = false } = {}) => ({
    tabId: 'tab_' + Math.random().toString(36).slice(2, 9),
    project: structuredClone(proj),
    history: [structuredClone(proj)],
    hIdx: 0,
    selectedId: proj.nodes.find(n => n.type === 'hero_banner')?.id || proj.nodes[0]?.id || null,
    zoom: 1,
    runs: [{ ts: new Date().toLocaleTimeString(), msg: `Opened "${proj.name}" (${proj.nodes.length} nodes).` }],
    saved: !!saved,
    dirty: !!dirty,
  });

  // Start with previously saved projects if any, else a single unsaved starter tab
  const initialTabs = savedProjects.length
    ? savedProjects.map(p => mkTab(p, { saved: true, dirty: false }))
    : [mkTab({ ...createWebUITemplate('showcase'), id: 'webui_' + Math.random().toString(36).slice(2, 7), name: 'Untitled Web UI 1' }, { saved: false, dirty: false })];
  let tabs = initialTabs;
  let activeTabId = tabs[0].tabId;
  const activeTab = () => tabs.find(t => t.tabId === activeTabId) || tabs[0];

  // Live proxy variables synced with the active tab
  let project = activeTab().project;
  let history = activeTab().history;
  let hIdx = activeTab().hIdx;
  let selectedId = activeTab().selectedId;
  let zoom = activeTab().zoom;
  let runs = activeTab().runs;
  let activeCode = 'html';
  let activeCon = 'smart';
  let device = 'desktop';
  const collapsedCats = new Set();

  const syncToTab = () => {
    const t = activeTab();
    if (!t) return;
    t.project = project; t.history = history; t.hIdx = hIdx;
    t.selectedId = selectedId; t.zoom = zoom; t.runs = runs;
  };
  const syncFromTab = (t) => {
    activeTabId = t.tabId;
    project = t.project; history = t.history; hIdx = t.hIdx;
    selectedId = t.selectedId; zoom = t.zoom; runs = t.runs;
  };

  pane.innerHTML = `
    <div class="wu-tabstrip" id="wuTabStrip" role="tablist" aria-label="Open Web UI tabs"></div>
    <div class="wu-bar">
      <strong>Web UI Builder</strong>
      <input type="text" id="wuProjName" value="" aria-label="Web UI project name" title="Website project name" style="width:165px">
      <select id="wuTemplate" aria-label="Starter template" title="Load a starter template">
        <option value="showcase">Template: Real Estate Showcase</option>
        <option value="portal">Template: Client Portal (Login)</option>
        <option value="minimal">Template: Minimal 3D Landing</option>
      </select>
      <button type="button" class="wu-btn" id="wuLoadTpl">Load</button>
      <button type="button" class="wu-btn" id="wuUndo" title="Undo">↶ Undo</button>
      <button type="button" class="wu-btn" id="wuRedo" title="Redo">↷ Redo</button>
      <button type="button" class="wu-btn" id="wuAutoAlign" title="Snap and rearrange all nodes vertically">⇅ Auto-Align</button>
      <button type="button" class="wu-btn accent" id="wuSave" title="Save this tab to the system so it appears in the Export window">Save</button>
      <span class="wu-spacer"></span>
      <button type="button" class="wu-btn primary" id="wuExportZip" title="Export separate index.html, styles.css, and app.js files as a ZIP">Export HTML / CSS / JS</button>
    </div>
    <dialog id="wuCloseDialog" aria-labelledby="wuCloseTitle">
      <h3 id="wuCloseTitle">Unsaved changes</h3>
      <p id="wuCloseMsg">You did not save this Web UI tab. Would you like to save before closing?</p>
      <div class="wu-dlg-actions">
        <button type="button" class="wu-btn primary" id="wuCloseSave">Save and close</button>
        <button type="button" class="wu-btn" id="wuCloseCancel">Cancel</button>
        <button type="button" class="wu-btn danger" id="wuCloseDiscard">Close</button>
      </div>
    </dialog>
    <div class="wu-main-grid">
      <aside class="wu-palette">
        <div class="wu-pane-h"><span>Node Library</span><small>${WEBUI_NODE_TYPES.length} nodes</small></div>
        <input class="wu-pal-search" id="wuPalSearch" type="search" placeholder="Search nodes…">
        <div class="wu-pal-list" id="wuPalList"></div>
      </aside>
      <section class="wu-center">
        <div class="wu-pane-h">
          <span>Vertical Node Flow</span>
          <span style="display:flex;gap:5px;align-items:center">
            <button type="button" class="wu-btn" id="wuZoomOut" style="padding:2px 7px">−</button>
            <small id="wuZoomVal">100%</small>
            <button type="button" class="wu-btn" id="wuZoomIn" style="padding:2px 7px">+</button>
          </span>
        </div>
        <div class="wu-graph-wrap">
          <div class="wu-canvas"><div class="wu-stack" id="wuStack"></div></div>
          <aside class="wu-inspector" id="wuInspector"></aside>
        </div>
      </section>
      <section class="wu-right">
        <div class="wu-preview-box">
          <div class="wu-pane-h">
            <span>Live Preview</span>
            <span style="display:flex;gap:4px">
              <button type="button" class="wu-btn" data-wu-dev="desktop" style="padding:2px 7px">Desktop</button>
              <button type="button" class="wu-btn" data-wu-dev="tablet" style="padding:2px 7px">Tablet</button>
              <button type="button" class="wu-btn" data-wu-dev="mobile" style="padding:2px 7px">Mobile</button>
            </span>
          </div>
          <div class="wu-preview-stage" id="wuPreviewStage"><iframe id="wuPreviewFrame" title="Web UI Live Preview" sandbox="allow-scripts allow-forms allow-modals"></iframe></div>
        </div>
        <div class="wu-code-box">
          <div class="wu-pane-h">
            <div class="wu-code-tabs">
              <button type="button" data-wu-code="html" class="active">index.html</button>
              <button type="button" data-wu-code="css">styles.css</button>
              <button type="button" data-wu-code="js">app.js</button>
            </div>
            <span style="display:flex;gap:4px">
              <button type="button" class="wu-btn" id="wuCopyCode" style="padding:2px 8px">Copy</button>
              <button type="button" class="wu-btn" id="wuDlCode" style="padding:2px 8px">Download</button>
            </span>
          </div>
          <pre class="wu-code-pre" id="wuCodePre"></pre>
        </div>
      </section>
    </div>
    <footer class="wu-console">
      <div class="wu-con-tabs">
        <button type="button" data-wu-con="smart" class="active">Smart Debug <span id="wuSmartCnt" class="wu-badge-err">0</span></button>
        <button type="button" data-wu-con="errors">Errors <span id="wuErrCnt" class="wu-badge-err">0</span></button>
        <button type="button" data-wu-con="warnings">Warnings <span id="wuWarnCnt" class="wu-badge-warn">0</span></button>
        <button type="button" data-wu-con="runs">Runs</button>
        <span class="wu-spacer"></span>
        <button type="button" class="wu-btn primary" id="wuFixAll" style="padding:3px 10px">Fix All Issues</button>
      </div>
      <div class="wu-con-body" id="wuConBody"></div>
    </footer>
  `;

  const $ = s => pane.querySelector(s);
  const logRun = (msg) => {
    runs.unshift({ ts: new Date().toLocaleTimeString(), msg });
    if (runs.length > 80) runs.length = 80;
  };
  const syncExportDropdown = () => {
    const sel = document.getElementById('webExportWebUIProject');
    const note = document.getElementById('webExportWebUINote');
    const btn = document.getElementById('btnExportWebUIBundle');
    if (sel) {
      const prev = sel.value;
      sel.replaceChildren();
      if (!savedProjects.length) {
        sel.append(new Option('No saved Web UI projects yet', ''));
        sel.disabled = true;
      } else {
        sel.disabled = false;
        for (const p of savedProjects) {
          sel.append(new Option(`${p.name || p.id} (${(p.nodes || []).length} nodes)`, p.id));
        }
        if (prev && savedProjects.some(p => p.id === prev)) sel.value = prev;
      }
    }
    if (note) {
      note.textContent = savedProjects.length
        ? `${savedProjects.length} saved Web UI project${savedProjects.length === 1 ? '' : 's'} ready to export.`
        : 'Save a tab in the Web UI builder to make it available here.';
    }
    if (btn) btn.disabled = !savedProjects.length;
    try { window.dispatchEvent(new CustomEvent('rta:webui-saved-changed', { detail: { projects: savedProjects.map(p => ({ id: p.id, name: p.name })) } })); } catch {}
  };

  const commit = (next, msg = null) => {
    project = next;
    history = history.slice(0, hIdx + 1);
    history.push(structuredClone(project));
    if (history.length > 50) { history.shift(); } else { hIdx++; }
    const t = activeTab();
    if (t) { t.dirty = true; }
    syncToTab();
    if (msg) logRun(msg);
    renderAll();
  };

  const switchTab = (tabId) => {
    const target = tabs.find(t => t.tabId === tabId);
    if (!target) return;
    syncToTab();
    syncFromTab(target);
    renderAll();
  };

  const addTab = (templateId = 'showcase', customName = null) => {
    syncToTab();
    const num = tabs.length + 1;
    const base = createWebUITemplate(templateId);
    const proj = {
      ...base,
      id: 'webui_' + Math.random().toString(36).slice(2, 8),
      name: customName || `Untitled Web UI ${num}`,
    };
    const t = mkTab(proj, { saved: false, dirty: true });
    tabs.push(t);
    syncFromTab(t);
    renderAll();
    return t;
  };

  const saveTab = async (tabObj = activeTab()) => {
    if (!tabObj) return false;
    syncToTab();
    const proj = structuredClone(tabObj.project);
    proj.id = String(proj.id || ('webui_' + Math.random().toString(36).slice(2, 8))).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'webui_default';
    tabObj.project.id = proj.id;
    try {
      const r = await fetch('/api/webui/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(proj),
      });
      if (!r.ok) throw new Error('Server save failed');
    } catch {
      // Offline / static mode still records in savedProjects localStorage list
    }
    const idx = savedProjects.findIndex(p => p.id === proj.id);
    if (idx >= 0) savedProjects[idx] = proj;
    else savedProjects.push(proj);
    writeSavedLocal(savedProjects);
    tabObj.saved = true;
    tabObj.dirty = false;
    if (tabObj.tabId === activeTabId) {
      project = tabObj.project;
      logRun(`Saved "${proj.name}" to system — now visible in Export window.`);
    }
    syncExportDropdown();
    renderAll();
    return true;
  };

  const removeTabNow = (tabId) => {
    const idx = tabs.findIndex(t => t.tabId === tabId);
    if (idx < 0) return;
    tabs.splice(idx, 1);
    if (!tabs.length) {
      const fresh = mkTab({ ...createWebUITemplate('showcase'), id: 'webui_' + Math.random().toString(36).slice(2, 8), name: 'Untitled Web UI 1' }, { saved: false, dirty: false });
      tabs.push(fresh);
      syncFromTab(fresh);
    } else if (activeTabId === tabId) {
      const next = tabs[Math.max(0, idx - 1)];
      syncFromTab(next);
    }
    renderAll();
  };

  const requestCloseTab = (tabId) => {
    const target = tabs.find(t => t.tabId === tabId);
    if (!target) return;
    if (!target.dirty) { removeTabNow(tabId); return; }
    const dlg = $('#wuCloseDialog');
    $('#wuCloseMsg').textContent = `"${target.project.name || 'Untitled'}" has unsaved changes. Would you like to save before closing?`;
    const btnSave = $('#wuCloseSave'), btnCancel = $('#wuCloseCancel'), btnClose = $('#wuCloseDiscard');
    btnSave.onclick = async () => { dlg.close(); await saveTab(target); removeTabNow(tabId); };
    btnCancel.onclick = () => { dlg.close(); };
    btnClose.onclick = () => { dlg.close(); removeTabNow(tabId); };
    dlg.oncancel = (e) => { e.preventDefault(); dlg.close(); };
    dlg.showModal();
  };

  const renderTabs = () => {
    const strip = $('#wuTabStrip');
    if (!strip) return;
    strip.replaceChildren();
    for (const t of tabs) {
      const el = document.createElement('div');
      el.className = 'wu-ptab' + (t.tabId === activeTabId ? ' active' : '');
      el.setAttribute('role', 'tab');
      el.setAttribute('aria-selected', String(t.tabId === activeTabId));
      el.dataset.tabId = t.tabId;
      if (t.dirty) {
        const dot = document.createElement('span');
        dot.className = 'wu-dirty-dot';
        dot.title = 'Unsaved changes';
        el.append(dot);
      }
      const nm = document.createElement('span');
      nm.className = 'wu-ptab-name';
      nm.textContent = t.project.name || 'Untitled';
      nm.title = t.saved ? `${t.project.name} (saved in system)` : `${t.project.name} (not saved yet — won't show in Export)`;
      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'wu-ptab-close';
      closeBtn.textContent = '×';
      closeBtn.setAttribute('aria-label', `Close ${t.project.name || 'tab'}`);
      closeBtn.onclick = (e) => { e.stopPropagation(); requestCloseTab(t.tabId); };
      el.onclick = () => switchTab(t.tabId);
      el.append(nm, closeBtn);
      strip.append(el);
    }
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'wu-ptab-add';
    addBtn.id = 'wuAddTab';
    addBtn.textContent = '+ New tab';
    addBtn.onclick = () => addTab($('#wuTemplate')?.value || 'showcase');
    strip.append(addBtn);
  };

  function renderPalette() {
    const q = ($('#wuPalSearch').value || '').trim().toLowerCase();
    const list = $('#wuPalList');
    list.replaceChildren();
    for (const cat of WEBUI_CATEGORIES) {
      const items = WEBUI_NODE_TYPES.filter(n => n.category === cat.id && (!q || n.label.toLowerCase().includes(q) || n.desc.toLowerCase().includes(q) || n.type.includes(q)));
      if (!items.length) continue;
      const box = document.createElement('div'); box.className = 'wu-cat';
      const hdr = document.createElement('button'); hdr.type = 'button'; hdr.className = 'wu-cat-h';
      const closed = collapsedCats.has(cat.id) && !q;
      hdr.innerHTML = `<span class="wu-cat-dot" style="background:${cat.color}"></span><span>${closed ? '▸' : '▾'} ${cat.label} (${items.length})</span>`;
      hdr.onclick = () => { if (collapsedCats.has(cat.id)) collapsedCats.delete(cat.id); else collapsedCats.add(cat.id); renderPalette(); };
      box.append(hdr);
      if (!closed) {
        const grid = document.createElement('div'); grid.className = 'wu-pal-items';
        for (const nt of items) {
          const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'wu-pal-item';
          btn.innerHTML = `<strong>+ ${nt.label}</strong><small>${nt.desc}</small>`;
          btn.onclick = () => {
            const sel = project.nodes.find(x => x.id === selectedId);
            const targetParent = nt.isGroup ? null : (sel?.isGroup ? sel.id : (sel?.parentId || project.nodes.find(x => x.type === 'page_group')?.id || null));
            const added = createNode(nt.type, {}, targetParent);
            added.order = project.nodes.filter(x => x.parentId === targetParent).length;
            const next = autoLayoutGraph({ ...project, nodes: [...project.nodes, added] });
            selectedId = added.id;
            commit(next, `Added ${nt.label} node${targetParent ? ` inside ${targetParent}` : ''}.`);
          };
          grid.append(btn);
        }
        box.append(grid);
      }
      list.append(box);
    }
  }

  function makeNodeCard(n) {
    const def = NODE_TYPE_MAP[n.type] || { label: n.type, category: 'content' };
    const cat = WEBUI_CATEGORIES.find(c => c.id === def.category) || { color: '#38bdf8' };
    const card = document.createElement('div');
    card.className = (n.isGroup ? `wu-group ${n.type}` : 'wu-node') + (selectedId === n.id ? ' selected' : '');
    card.dataset.nodeId = n.id;
    const head = document.createElement('div'); head.className = 'wu-node-head';
    const dot = document.createElement('span'); dot.className = 'wu-cat-dot'; dot.style.background = cat.color;
    const lbl = document.createElement('span'); lbl.textContent = n.props?.title || n.props?.text || n.props?.brand || def.label;
    const tag = document.createElement('span'); tag.className = 'wu-node-tag'; tag.textContent = def.label;
    head.append(dot, lbl, tag);
    card.append(head);

    const meta = document.createElement('div'); meta.className = 'wu-node-meta';
    meta.textContent = n.isGroup ? `ID: ${n.id}${n.props?.slug ? ` · #${n.props.slug}` : ''}` : `ID: ${n.id}${n.props?.target || n.props?.buttonTarget ? ` → #${n.props.target || n.props.buttonTarget}` : ''}`;
    card.append(meta);

    card.onclick = (e) => { e.stopPropagation(); selectedId = n.id; renderGraph(); renderInspector(); };

    if (n.isGroup) {
      const children = project.nodes.filter(c => c.parentId === n.id).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      const wrap = document.createElement('div'); wrap.className = 'wu-group-children';
      children.forEach((c, idx) => {
        if (idx > 0) { const conn = document.createElement('div'); conn.className = 'wu-connector'; wrap.append(conn); }
        wrap.append(makeNodeCard(c));
      });
      if (!children.length) {
        const empty = document.createElement('div'); empty.className = 'wu-node-meta'; empty.textContent = 'Empty group — click any node on the left to add inside.';
        wrap.append(empty);
      }
      card.append(wrap);
    }
    return card;
  }

  function renderGraph() {
    const stack = $('#wuStack');
    stack.style.transform = `scale(${zoom})`;
    $('#wuZoomVal').textContent = `${Math.round(zoom * 100)}%`;
    stack.replaceChildren();
    const top = project.nodes.filter(n => !n.parentId).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    top.forEach((n, idx) => {
      if (idx > 0) { const conn = document.createElement('div'); conn.className = 'wu-connector'; stack.append(conn); }
      stack.append(makeNodeCard(n));
    });
  }

  function renderInspector() {
    const host = $('#wuInspector');
    host.replaceChildren();
    const n = project.nodes.find(x => x.id === selectedId);
    if (!n) { host.innerHTML = '<h4>Inspector</h4><p class="wu-node-meta">Click any node in the vertical stack to inspect &amp; edit its properties.</p>'; return; }
    const def = NODE_TYPE_MAP[n.type] || { label: n.type };
    const h = document.createElement('h4'); h.textContent = def.label; host.append(h);

    const actions = document.createElement('div'); actions.className = 'wu-ins-row';
    const move = (dir) => {
      const sibs = project.nodes.filter(x => x.parentId === n.parentId).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      const idx = sibs.findIndex(x => x.id === n.id), swap = idx + dir;
      if (idx < 0 || swap < 0 || swap >= sibs.length) return;
      const next = project.nodes.map(x => ({ ...x }));
      const a = next.find(x => x.id === sibs[idx].id), b = next.find(x => x.id === sibs[swap].id);
      const t = a.order; a.order = b.order; b.order = t;
      commit(autoLayoutGraph({ ...project, nodes: next }), `Moved "${n.id}" ${dir < 0 ? 'up' : 'down'}.`);
    };
    const mkBtn = (txt, fn, cls = 'wu-btn') => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = txt; b.onclick = fn; return b; };
    actions.append(
      mkBtn('↑', () => move(-1)),
      mkBtn('↓', () => move(1)),
      mkBtn('Duplicate', () => {
        const copy = createNode(n.type, structuredClone(n.props), n.parentId);
        copy.order = (n.order ?? 0) + 0.5;
        selectedId = copy.id;
        commit(autoLayoutGraph({ ...project, nodes: [...project.nodes, copy] }), `Duplicated ${def.label}.`);
      }),
      mkBtn('Delete', () => {
        const nextNodes = project.nodes.filter(x => x.id !== n.id && x.parentId !== n.id);
        selectedId = nextNodes[0]?.id || null;
        commit(autoLayoutGraph({ ...project, nodes: nextNodes }), `Deleted ${def.label} (${n.id}).`);
      }, 'wu-btn danger'),
    );
    host.append(actions);

    if (!n.isGroup) {
      const grpSel = document.createElement('label'); grpSel.textContent = 'Parent Group';
      const sel = document.createElement('select');
      sel.append(new Option('(Top-level global)', ''));
      for (const g of project.nodes.filter(x => x.isGroup)) sel.append(new Option(`${g.props?.title || g.id} (${g.type})`, g.id));
      sel.value = n.parentId || '';
      sel.onchange = () => {
        const next = project.nodes.map(x => x.id === n.id ? { ...x, parentId: sel.value || null } : x);
        commit(autoLayoutGraph({ ...project, nodes: next }), `Moved ${n.id} to ${sel.value || 'top-level'}.`);
      };
      grpSel.append(sel); host.append(grpSel);
    }

    const idWrap = document.createElement('label'); idWrap.textContent = 'Node / HTML ID';
    const idIn = document.createElement('input'); idIn.value = n.id;
    idIn.onchange = () => {
      const nid = idIn.value.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
      if (!nid) return;
      const old = n.id;
      const next = project.nodes.map(x => x.id === old ? { ...x, id: nid } : (x.parentId === old ? { ...x, parentId: nid } : x));
      selectedId = nid;
      commit({ ...project, nodes: next }, `Renamed node ID ${old} → ${nid}.`);
    };
    idWrap.append(idIn); host.append(idWrap);

    for (const [k, v] of Object.entries(n.props || {})) {
      const wrap = document.createElement('label'); wrap.textContent = k;
      let input;
      if (typeof v === 'boolean') {
        input = document.createElement('input'); input.type = 'checkbox'; input.checked = v; input.style.width = 'auto';
        input.onchange = () => commit({ ...project, nodes: project.nodes.map(x => x.id === n.id ? { ...x, props: { ...x.props, [k]: input.checked } } : x) });
      } else if (typeof v === 'number') {
        input = document.createElement('input'); input.type = 'number'; input.step = 'any'; input.value = String(v);
        input.onchange = () => commit({ ...project, nodes: project.nodes.map(x => x.id === n.id ? { ...x, props: { ...x.props, [k]: Number(input.value) } } : x) });
      } else if (String(v).length > 52) {
        input = document.createElement('textarea'); input.rows = 3; input.value = String(v);
        input.onchange = () => commit({ ...project, nodes: project.nodes.map(x => x.id === n.id ? { ...x, props: { ...x.props, [k]: input.value } } : x) });
      } else {
        input = document.createElement('input'); input.type = /^#[0-9a-f]{6}$/i.test(String(v)) ? 'color' : 'text'; input.value = String(v);
        input.onchange = () => commit({ ...project, nodes: project.nodes.map(x => x.id === n.id ? { ...x, props: { ...x.props, [k]: input.value } } : x) });
      }
      wrap.append(input); host.append(wrap);
    }
  }

  function renderPreviewAndCode() {
    const out = compileWebUI(project);
    const frame = $('#wuPreviewFrame');
    frame.srcdoc = out.previewHtml;
    const stage = $('#wuPreviewStage');
    stage.classList.toggle('tablet', device === 'tablet');
    stage.classList.toggle('mobile', device === 'mobile');
    $('#wuCodePre').textContent = out[activeCode] || '';
    pane.querySelectorAll('[data-wu-code]').forEach(b => b.classList.toggle('active', b.dataset.wuCode === activeCode));
    return out;
  }

  function renderConsole() {
    const issues = analyzeWebUI(project);
    const errs = issues.filter(i => i.severity === 'error');
    const warns = issues.filter(i => i.severity === 'warning');
    $('#wuSmartCnt').textContent = String(issues.length);
    $('#wuErrCnt').textContent = String(errs.length);
    $('#wuWarnCnt').textContent = String(warns.length);
    $('#wuFixAll').disabled = issues.length === 0;
    pane.querySelectorAll('[data-wu-con]').forEach(b => b.classList.toggle('active', b.dataset.wuCon === activeCon));

    const body = $('#wuConBody');
    body.replaceChildren();
    if (activeCon === 'runs') {
      for (const r of runs) {
        const line = document.createElement('div'); line.className = 'wu-run-line';
        line.innerHTML = `<b>[${r.ts}]</b> ${r.msg}`;
        body.append(line);
      }
      return;
    }
    const list = activeCon === 'errors' ? errs : activeCon === 'warnings' ? warns : issues;
    if (!list.length) {
      const ok = document.createElement('div'); ok.className = 'wu-run-line';
      ok.innerHTML = '<b>✓ Clean graph</b> — 0 issues detected. Ready to export separate index.html, styles.css, and app.js.';
      body.append(ok);
      return;
    }
    for (const iss of list) {
      const row = document.createElement('div'); row.className = `wu-issue ${iss.severity}`;
      const info = document.createElement('div');
      const title = document.createElement('strong'); title.textContent = `${iss.severity.toUpperCase()} · ${iss.title}`;
      const sol = document.createElement('span'); sol.textContent = `Solution: ${iss.solution}`;
      info.append(title, sol);
      const runBtn = document.createElement('button'); runBtn.type = 'button'; runBtn.className = 'wu-btn primary'; runBtn.textContent = 'Run Fix';
      runBtn.onclick = () => {
        const fixed = iss.fix(structuredClone(project));
        commit(fixed, `Smart Debug fixed "${iss.code}" and rearranged nodes vertically.`);
      };
      row.append(info, runBtn);
      body.append(row);
    }
  }

  function renderAll() {
    renderTabs();
    $('#wuProjName').value = project.name || 'Web UI Project';
    $('#wuUndo').disabled = hIdx <= 0;
    $('#wuRedo').disabled = hIdx >= history.length - 1;
    renderPalette();
    renderGraph();
    renderInspector();
    renderPreviewAndCode();
    renderConsole();
  }

  async function exportSeparateFilesZip(targetProjectId = null) {
    const chosen = targetProjectId ? savedProjects.find(p => p.id === targetProjectId) : project;
    if (!chosen) return false;
    const out = compileWebUI(chosen);
    const payload = {
      name: chosen.name || 'webui-project',
      html: out.html,
      css: out.css,
      js: out.js,
    };
    try {
      const r = await fetch('/api/webui/export-zip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!r.ok) throw new Error('ZIP export failed');
      const blob = await r.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${(chosen.name || 'webui-project').toLowerCase().replace(/[^a-z0-9_-]+/g, '-')}-webui.zip`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      logRun(`Exported "${chosen.name}" as separate index.html, styles.css, and app.js ZIP.`);
      renderConsole();
      return true;
    } catch {
      // Fallback: download separate files directly
      for (const [fname, content, mime] of [['index.html', out.html, 'text/html'], ['styles.css', out.css, 'text/css'], ['app.js', out.js, 'application/javascript']]) {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([content], { type: mime }));
        a.download = fname;
        a.click();
      }
      logRun(`Downloaded separate index.html, styles.css, and app.js for "${chosen.name}".`);
      renderConsole();
      return true;
    }
  }

  // Wire toolbar & controls
  $('#wuProjName').onchange = () => commit({ ...project, name: $('#wuProjName').value.trim() || 'Web UI Project' });
  $('#wuPalSearch').oninput = renderPalette;
  $('#wuLoadTpl').onclick = () => {
    const tpl = createWebUITemplate($('#wuTemplate').value);
    tpl.id = project.id;
    tpl.name = project.name || tpl.name;
    selectedId = tpl.nodes.find(n => n.type === 'hero_banner')?.id || tpl.nodes[0]?.id || null;
    commit(tpl, `Loaded starter template "${$('#wuTemplate').value}".`);
  };
  $('#wuUndo').onclick = () => { if (hIdx > 0) { hIdx--; project = structuredClone(history[hIdx]); const t = activeTab(); if (t) t.dirty = true; syncToTab(); logRun('Undo.'); renderAll(); } };
  $('#wuRedo').onclick = () => { if (hIdx < history.length - 1) { hIdx++; project = structuredClone(history[hIdx]); const t = activeTab(); if (t) t.dirty = true; syncToTab(); logRun('Redo.'); renderAll(); } };
  $('#wuAutoAlign').onclick = () => commit(autoLayoutGraph(project), 'Auto-aligned all nodes vertically.');
  $('#wuZoomOut').onclick = () => { zoom = Math.max(0.6, +(zoom - 0.1).toFixed(2)); syncToTab(); renderGraph(); };
  $('#wuZoomIn').onclick = () => { zoom = Math.min(1.4, +(zoom + 0.1).toFixed(2)); syncToTab(); renderGraph(); };
  $('#wuSave').onclick = () => saveTab(activeTab());
  $('#wuExportZip').onclick = () => exportSeparateFilesZip(null);
  $('#wuFixAll').onclick = () => {
    let cur = structuredClone(project);
    let count = 0;
    for (let pass = 0; pass < 6; pass++) {
      const issues = analyzeWebUI(cur);
      if (!issues.length) break;
      cur = issues[0].fix(cur);
      count++;
    }
    commit(cur, `Smart Debug fixed ${count} issue${count === 1 ? '' : 's'} and rearranged nodes.`);
  };
  $('#wuCopyCode').onclick = async () => {
    const out = compileWebUI(project);
    try { await navigator.clipboard.writeText(out[activeCode]); logRun(`Copied ${activeCode} to clipboard.`); renderConsole(); } catch {}
  };
  $('#wuDlCode').onclick = () => {
    const out = compileWebUI(project);
    const map = { html: ['index.html', 'text/html'], css: ['styles.css', 'text/css'], js: ['app.js', 'application/javascript'] };
    const [fname, mime] = map[activeCode];
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([out[activeCode]], { type: mime })); a.download = fname; a.click();
  };
  pane.querySelectorAll('[data-wu-code]').forEach(b => b.onclick = () => { activeCode = b.dataset.wuCode; renderPreviewAndCode(); });
  pane.querySelectorAll('[data-wu-con]').forEach(b => b.onclick = () => { activeCon = b.dataset.wuCon; renderConsole(); });
  pane.querySelectorAll('[data-wu-dev]').forEach(b => b.onclick = () => { device = b.dataset.wuDev; renderPreviewAndCode(); });

  // Export panel integration — strictly exports the chosen SAVED project
  const exportBtn = document.getElementById('btnExportWebUIBundle');
  if (exportBtn) {
    exportBtn.onclick = () => {
      const pid = document.getElementById('webExportWebUIProject')?.value || '';
      if (!pid) return;
      exportSeparateFilesZip(pid);
    };
  }

  // Sync saved projects from backend server on startup
  fetch('/api/webui/projects').then(r => r.ok ? r.json() : null).then(d => {
    if (!Array.isArray(d?.projects)) return;
    if (d.projects.length) {
      const byId = new Map(savedProjects.map(p => [p.id, p]));
      for (const sp of d.projects) if (sp?.id && Array.isArray(sp.nodes)) byId.set(sp.id, sp);
      savedProjects = [...byId.values()];
      writeSavedLocal(savedProjects);
      syncExportDropdown();
    }
  }).catch(() => {});

  // Expose global API for Export panel & automation
  window.rtaWebUI = {
    getProject: () => structuredClone(project),
    getTabs: () => tabs.map(t => ({ tabId: t.tabId, id: t.project.id, name: t.project.name, saved: t.saved, dirty: t.dirty })),
    getActiveTabId: () => activeTabId,
    addTab,
    switchTab,
    closeTab: requestCloseTab,
    saveActiveTab: () => saveTab(activeTab()),
    getSavedProjects: () => savedProjects.map(p => ({ id: p.id, name: p.name, nodeCount: (p.nodes || []).length })),
    syncExportDropdown,
    compile: () => compileWebUI(project),
    getFiles: (targetProjectId = null) => {
      const chosen = targetProjectId ? savedProjects.find(p => p.id === targetProjectId) : project;
      if (!chosen) return null;
      const o = compileWebUI(chosen);
      return { 'index.html': o.html, 'styles.css': o.css, 'app.js': o.js };
    },
    exportZip: exportSeparateFilesZip,
    runDiagnostics: () => analyzeWebUI(project),
    loadTemplate: (id) => { const t = createWebUITemplate(id); t.id = project.id; t.name = project.name || t.name; commit(t, `Loaded template "${id}".`); return t; },
    fixAll: () => { $('#wuFixAll').click(); },
    selectNode: (id) => { selectedId = id; syncToTab(); renderGraph(); renderInspector(); },
    setConsoleTab: (t) => { activeCon = t; renderConsole(); },
    setCodeTab: (t) => { activeCode = t; renderPreviewAndCode(); },
  };

  syncExportDropdown();
  renderAll();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initWebUI);
else initWebUI();
