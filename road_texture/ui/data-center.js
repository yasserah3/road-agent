// road_texture/ui/data-center.js
// Data Center Tab: Project & HTML Size Calculator, Project Objects Inventory,
// Project-Scoped Client Types, Live Events (draggable hover window + countdowns),
// and Local/Server HTML Link + Test + Sync.

const DC_CSS = `
.dc-root{display:flex;flex-direction:column;height:100%;min-height:0;background:var(--app);color:var(--ink);overflow:hidden}
.dc-topbar{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 16px;background:var(--panel);border-bottom:1px solid var(--line);flex-shrink:0;flex-wrap:wrap}
.dc-title-wrap{display:flex;align-items:center;gap:10px;min-width:0}
.dc-title-wrap h2{margin:0;font-size:15px;font-weight:650;letter-spacing:.02em;color:var(--ink)}
.dc-proj-tag{font-size:11.5px;padding:3px 9px;border-radius:999px;background:var(--panel-2);border:1px solid var(--line);color:var(--blue-ink);font-weight:500;white-space:nowrap}
.dc-actions{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.dc-btn{display:inline-flex;align-items:center;gap:6px;padding:6px 11px;border-radius:6px;border:1px solid var(--line);background:var(--panel-2);color:var(--ink);font-size:12.5px;font-weight:500;cursor:pointer;transition:border-color .15s,background .15s}
.dc-btn:hover{border-color:var(--blue);background:var(--field)}
.dc-btn.primary{background:var(--blue);border-color:var(--blue);color:#fff}
.dc-btn.primary:hover{filter:brightness(1.08)}
.dc-btn.accent{background:rgba(92,175,127,.16);border-color:rgba(92,175,127,.55);color:#7ee2a8}
.dc-btn.accent:hover{background:rgba(92,175,127,.26)}
.dc-btn.danger{background:rgba(216,96,76,.14);border-color:rgba(216,96,76,.45);color:#f59b8c}
.dc-btn.danger:hover{background:rgba(216,96,76,.26)}
.dc-btn.sm{padding:4px 8px;font-size:11.5px}
.dc-link-dot{width:8px;height:8px;border-radius:50%;background:var(--faint);display:inline-block}
.dc-link-dot.ok{background:var(--green);box-shadow:0 0 6px var(--green)}
.dc-link-dot.warn{background:var(--amber)}
.dc-link-dot.bad{background:var(--red)}

.dc-scroll{flex:1;min-height:0;overflow:auto;padding:14px 16px 24px;display:flex;flex-direction:column;gap:14px}
.dc-row-2{display:grid;grid-template-columns:1.15fr 1fr;gap:14px}
.dc-row-main{display:grid;grid-template-columns:1.05fr 1fr;gap:14px;align-items:start}
@media(max-width:1100px){.dc-row-2,.dc-row-main{grid-template-columns:1fr}}

.dc-card{background:var(--panel);border:1px solid var(--line);border-radius:9px;display:flex;flex-direction:column;min-width:0;overflow:hidden}
.dc-card-h{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 14px;border-bottom:1px solid var(--line);background:rgba(255,255,255,.015)}
.dc-card-h h3{margin:0;font-size:13.5px;font-weight:650;color:var(--ink);display:flex;align-items:center;gap:7px}
.dc-card-h small{font-size:11.5px;color:var(--muted);font-weight:400}
.dc-card-b{padding:12px 14px;display:flex;flex-direction:column;gap:10px}

/* Size Calculator */
.dc-size-total{display:flex;align-items:baseline;justify-content:space-between;gap:10px}
.dc-size-big{font-size:24px;font-weight:700;font-variant-numeric:tabular-nums;color:var(--ink)}
.dc-size-sub{font-size:12px;color:var(--muted)}
.dc-stack-bar{height:12px;border-radius:999px;background:var(--field);border:1px solid var(--line);overflow:hidden;display:flex}
.dc-stack-seg{height:100%;transition:width .25s ease}
.dc-legend{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:6px 10px;margin-top:2px}
.dc-leg-item{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:5px 8px;border-radius:6px;background:var(--field);border:1px solid var(--line);font-size:12px}
.dc-leg-left{display:flex;align-items:center;gap:6px;color:var(--muted)}
.dc-leg-dot{width:9px;height:9px;border-radius:3px;flex-shrink:0}
.dc-leg-val{font-family:'IBM Plex Mono',ui-monospace,monospace;font-size:11.5px;color:var(--ink);font-weight:500}

.dc-html-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
@media(max-width:680px){.dc-html-grid{grid-template-columns:1fr}}
.dc-stat-box{background:var(--field);border:1px solid var(--line);border-radius:8px;padding:10px 12px;display:flex;flex-direction:column;gap:3px}
.dc-stat-box small{font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}
.dc-stat-box strong{font-size:19px;font-weight:700;font-variant-numeric:tabular-nums;color:var(--blue-ink)}
.dc-stat-box span{font-size:11px;color:var(--muted)}

/* Link Status Strip */
.dc-link-strip{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 14px;background:var(--panel);border:1px solid var(--line);border-radius:9px;flex-wrap:wrap}
.dc-link-info{display:flex;align-items:center;gap:10px;min-width:0;flex:1;flex-wrap:wrap}
.dc-pill{display:inline-flex;align-items:center;gap:5px;padding:3px 8px;border-radius:999px;font-size:11px;font-weight:600;border:1px solid var(--line);background:var(--field);color:var(--muted)}
.dc-pill.ok{background:rgba(92,175,127,.14);border-color:rgba(92,175,127,.45);color:#7ee2a8}
.dc-pill.warn{background:rgba(217,164,65,.14);border-color:rgba(217,164,65,.45);color:#f3cb78}
.dc-pill.bad{background:rgba(216,96,76,.14);border-color:rgba(216,96,76,.45);color:#f59b8c}
.dc-link-path{font-family:'IBM Plex Mono',ui-monospace,monospace;font-size:11.5px;color:var(--ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:380px}

/* Client Types */
.dc-ct-list{display:flex;flex-direction:column;gap:9px;max-height:430px;overflow:auto;padding-right:2px}
.dc-ct-card{background:var(--field);border:1px solid var(--line);border-radius:8px;padding:10px 12px;display:flex;flex-direction:column;gap:8px}
.dc-ct-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
.dc-ct-title{display:flex;align-items:center;gap:8px;min-width:0}
.dc-ct-swatch{width:12px;height:12px;border-radius:4px;flex-shrink:0;border:1px solid rgba(255,255,255,.25)}
.dc-ct-title strong{font-size:13px;color:var(--ink)}
.dc-ct-group{font-size:10.5px;padding:2px 7px;border-radius:999px;background:var(--panel-2);color:var(--muted);border:1px solid var(--line)}
.dc-ct-desc{font-size:11.5px;color:var(--muted);margin:0}
.dc-chips{display:flex;flex-wrap:wrap;gap:5px;align-items:center}
.dc-chip{display:inline-flex;align-items:center;gap:5px;padding:3px 8px;border-radius:999px;background:var(--panel-2);border:1px solid var(--line);font-size:11.5px;color:var(--ink)}
.dc-chip button{background:none;border:none;color:var(--muted);cursor:pointer;padding:0 2px;font-size:13px;line-height:1}
.dc-chip button:hover{color:var(--red)}
.dc-ct-assign{display:flex;gap:6px;align-items:center}
.dc-ct-assign select,.dc-ct-assign input{flex:1;min-width:0;background:var(--panel);border:1px solid var(--line);border-radius:5px;padding:5px 8px;font-size:12px;color:var(--ink)}
.dc-add-type-box{background:var(--field);border:1px dashed var(--blue);border-radius:8px;padding:10px 12px;display:grid;grid-template-columns:1fr 1fr 48px;gap:8px;align-items:end}
.dc-add-type-box label{display:flex;flex-direction:column;gap:3px;font-size:11.5px;color:var(--muted)}
.dc-add-type-box input{background:var(--panel);border:1px solid var(--line);border-radius:5px;padding:5px 8px;font-size:12px;color:var(--ink);width:100%}
.dc-add-type-box input[type=color]{padding:2px;height:30px;cursor:pointer}
.dc-add-type-full{grid-column:1 / -1;display:flex;gap:8px;align-items:center}

/* Live Events */
.dc-ev-list{display:flex;flex-direction:column;gap:9px;max-height:430px;overflow:auto;padding-right:2px}
.dc-ev-card{background:var(--field);border:1px solid var(--line);border-radius:8px;padding:10px 12px;display:flex;flex-direction:column;gap:6px}
.dc-ev-card.live{border-color:rgba(92,175,127,.6);box-shadow:inset 3px 0 0 var(--green)}
.dc-ev-card.upcoming{border-color:rgba(217,164,65,.45);box-shadow:inset 3px 0 0 var(--amber)}
.dc-ev-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}
.dc-ev-head strong{font-size:13.5px;color:var(--ink)}
.dc-ev-meta{display:flex;flex-wrap:wrap;gap:6px 12px;font-size:11.5px;color:var(--muted)}
.dc-ev-countdown{font-family:'IBM Plex Mono',ui-monospace,monospace;font-size:11.5px;font-weight:600}
.dc-ev-countdown.live{color:#7ee2a8}
.dc-ev-countdown.upcoming{color:#f3cb78}
.dc-ev-countdown.ended{color:var(--faint)}
.dc-ev-desc{font-size:12px;color:var(--muted);line-height:1.45;margin:0}
.dc-ev-empty{padding:24px 12px;text-align:center;color:var(--muted);font-size:12.5px;border:1px dashed var(--line);border-radius:8px}

/* Objects Table */
.dc-filter-bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.dc-filter-bar input,.dc-filter-bar select{background:var(--field);border:1px solid var(--line);border-radius:6px;padding:5px 9px;font-size:12.5px;color:var(--ink)}
.dc-filter-bar input{flex:1;min-width:180px}
.dc-table-wrap{max-height:320px;overflow:auto;border:1px solid var(--line);border-radius:7px;background:var(--field)}
.dc-table{width:100%;border-collapse:collapse;font-size:12px;font-variant-numeric:tabular-nums}
.dc-table th{text-align:left;padding:7px 10px;border-bottom:1px solid var(--line);color:var(--muted);font-size:11px;text-transform:uppercase;letter-spacing:.04em;background:var(--panel-2);position:sticky;top:0;z-index:1}
.dc-table td{padding:7px 10px;border-bottom:1px solid rgba(255,255,255,.05);color:var(--ink)}
.dc-table .num{text-align:right;font-family:'IBM Plex Mono',ui-monospace,monospace}
.dc-table select{background:var(--panel);border:1px solid var(--line);border-radius:5px;padding:3px 6px;font-size:11.5px;color:var(--ink);max-width:160px}

/* Draggable Hover Window for Live Event */
.dc-hover-win{position:fixed;top:92px;left:50%;transform:translateX(-50%);width:min(480px,92vw);z-index:10060;background:var(--panel);border:1px solid var(--blue);border-radius:11px;box-shadow:0 24px 64px rgba(0,0,0,.68);display:flex;flex-direction:column;overflow:hidden}
.dc-hover-win[hidden]{display:none!important}
.dc-hover-h{display:flex;align-items:center;justify-content:space-between;padding:10px 14px;background:var(--panel-2);border-bottom:1px solid var(--line);cursor:grab;user-select:none}
.dc-hover-h:active{cursor:grabbing}
.dc-hover-h strong{font-size:13.5px;color:var(--blue-ink)}
.dc-hover-x{background:none;border:none;color:var(--muted);font-size:18px;line-height:1;cursor:pointer;padding:2px 6px;border-radius:5px}
.dc-hover-x:hover{color:var(--ink);background:var(--field)}
.dc-hover-b{padding:14px 16px;display:flex;flex-direction:column;gap:10px}
.dc-form-row{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--muted)}
.dc-form-row input,.dc-form-row select,.dc-form-row textarea{background:var(--field);border:1px solid var(--line);border-radius:6px;padding:7px 9px;color:var(--ink);font:inherit;width:100%}
.dc-form-row textarea{resize:vertical;min-height:74px}
.dc-form-grid2{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.dc-hover-f{display:flex;justify-content:flex-end;gap:8px;padding:10px 16px;border-top:1px solid var(--line);background:rgba(255,255,255,.015)}

/* Link Modal */
.dc-modal{background:var(--panel);color:var(--ink);border:1px solid var(--blue);border-radius:12px;padding:0;max-width:560px;width:92vw;box-shadow:0 24px 64px rgba(0,0,0,.72)}
.dc-modal::backdrop{background:rgba(2,6,14,.72);backdrop-filter:blur(4px)}
.dc-modal-h{display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-bottom:1px solid var(--line);background:var(--panel-2)}
.dc-modal-h h3{margin:0;font-size:14.5px;color:var(--blue-ink)}
.dc-modal-b{padding:14px 16px;display:flex;flex-direction:column;gap:12px}
.dc-seg2{display:grid;grid-template-columns:1fr 1fr;gap:4px;padding:3px;background:var(--field);border:1px solid var(--line);border-radius:7px}
.dc-seg2 button{padding:7px 10px;border-radius:5px;border:none;background:none;color:var(--muted);font-size:12.5px;font-weight:500;cursor:pointer}
.dc-seg2 button.active{background:var(--blue);color:#fff}
.dc-path-row{display:flex;gap:6px}
.dc-path-row input{flex:1;min-width:0;background:var(--field);border:1px solid var(--line);border-radius:6px;padding:7px 9px;color:var(--ink);font-family:'IBM Plex Mono',ui-monospace,monospace;font-size:12px}
.dc-test-box{padding:10px 12px;border-radius:8px;background:var(--field);border:1px solid var(--line);display:flex;flex-direction:column;gap:8px;font-size:12px}
.dc-test-pills{display:flex;gap:6px;flex-wrap:wrap}
.dc-modal-f{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:12px 16px;border-top:1px solid var(--line);background:rgba(255,255,255,.015);flex-wrap:wrap}

.dc-toast{position:fixed;bottom:22px;left:50%;transform:translateX(-50%);z-index:10095;background:var(--panel-2);color:var(--ink);border:1px solid var(--blue);border-radius:8px;padding:8px 14px;font-size:12.5px;box-shadow:0 12px 32px rgba(0,0,0,.55)}
.dc-toast[hidden]{display:none!important}
`;

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmtNum = (n) => (Number(n) || 0).toLocaleString('en-US');
const fmtMb = (n) => `${(Number(n) || 0).toFixed(2)} MB`;

function formatDurationMs(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m ${sec}s`;
  return `${m}m ${sec}s`;
}

function getEventTiming(ev, nowMs = Date.now()) {
  const startMs = Date.parse(ev.startTime || '');
  const durMin = Math.max(1, Number(ev.durationMinutes) || 60);
  if (!Number.isFinite(startMs)) {
    return { status: 'upcoming', label: 'Unscheduled', countdown: 'Set start time', endMs: null };
  }
  const endMs = startMs + durMin * 60000;
  if (nowMs < startMs) {
    return { status: 'upcoming', label: 'Upcoming', countdown: `Starts in ${formatDurationMs(startMs - nowMs)}`, endMs };
  }
  if (nowMs <= endMs) {
    return { status: 'live', label: 'Live Now', countdown: `Ends in ${formatDurationMs(endMs - nowMs)}`, endMs };
  }
  return { status: 'ended', label: 'Ended', countdown: `Ended ${formatDurationMs(nowMs - endMs)} ago`, endMs };
}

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
      const x = Math.max(8, Math.min(window.innerWidth - 140, ev.clientX - drag.dx));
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

function initDataCenter() {
  if (window.__rtaDataCenterInit) return;
  const host = document.getElementById('pane-datacenter');
  if (!host) return;
  window.__rtaDataCenterInit = true;

  const st = document.createElement('style');
  st.textContent = DC_CSS;
  document.head.append(st);

  // State
  let activeProjectId = () => window.rtaProject?.getActive?.()?.id || 'default';
  let activeProjectName = () => window.rtaProject?.getActive?.()?.name || 'Untitled Project';
  let activeSceneId = () => window.rtaSceneAPI?.current?.id || '';

  let record = {
    projectId: 'default',
    clientTypes: [
      { id: 'residential', name: 'Residential', group: 'Buildings', color: '#38bdf8', description: 'Apartments, villas and residential towers' },
      { id: 'commercial', name: 'Commercial', group: 'Buildings', color: '#f59e0b', description: 'Retail, offices and mixed-use' },
      { id: 'landmark', name: 'Landmark / Amenity', group: 'Special', color: '#a855f7', description: 'Parks, plazas, mosques and key landmarks' },
      { id: 'infrastructure', name: 'Infrastructure', group: 'Site', color: '#34d399', description: 'Roads, bridges, utilities and streetscape' },
    ],
    objectAssignments: {},
    events: [],
    link: {
      targetKind: 'folder',
      locationMode: 'local',
      localPath: '',
      serverUrl: '',
      lastTestedAt: '',
      lastStatus: null,
    },
  };

  let sizes = {
    project: { totalMb: 0, modelsMb: 0, texturesMb: 0, skiesMb: 0, webuiMb: 0, dataMb: 0 },
    htmlEstimates: { desktopSingleHtmlMb: 1.4, folderZipMb: 0.65, mobileHtmlMb: 0.85 },
  };

  let inventoryObjects = [];
  let objSearch = '';
  let objGroupFilter = 'all';
  let showAddTypeForm = false;
  let editingEventId = null;
  let countdownTimer = null;

  // Toast
  const toastEl = document.createElement('div');
  toastEl.className = 'dc-toast';
  toastEl.hidden = true;
  document.body.append(toastEl);
  let toastTimer = null;
  const toast = (msg) => {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.hidden = true; }, 3200);
  };

  // Build root shell
  host.innerHTML = `
    <div class="dc-root" id="dcRoot">
      <div class="dc-topbar">
        <div class="dc-title-wrap">
          <h2>Data Center</h2>
          <span class="dc-proj-tag" id="dcProjectBadge">Project: Untitled Project</span>
        </div>
        <div class="dc-actions">
          <button type="button" class="dc-btn" id="dcBtnRefresh" title="Recalculate project & HTML sizes and refresh scene inventory">↻ Refresh</button>
          <button type="button" class="dc-btn" id="dcBtnLink" title="Link project data to a local HTML/folder or remote server">
            <span class="dc-link-dot" id="dcTopLinkDot"></span> Link HTML / Server…
          </button>
          <button type="button" class="dc-btn accent" id="dcBtnNewEvent">+ New Live Event</button>
          <button type="button" class="dc-btn primary" id="dcBtnSave">Save Data</button>
        </div>
      </div>

      <div class="dc-scroll">
        <!-- Link Status Strip -->
        <div class="dc-link-strip" id="dcLinkStrip"></div>

        <!-- Row 1: Project Disk Size & Estimated Exported HTML Size -->
        <div class="dc-row-2">
          <section class="dc-card">
            <div class="dc-card-h">
              <h3>Project Disk Size</h3>
              <small id="dcProjSizeNote">Calculated from workspace assets</small>
            </div>
            <div class="dc-card-b" id="dcProjSizeBody"></div>
          </section>

          <section class="dc-card">
            <div class="dc-card-h">
              <h3>Estimated Exported HTML Size</h3>
              <small>Before export</small>
            </div>
            <div class="dc-card-b" id="dcHtmlSizeBody"></div>
          </section>
        </div>

        <!-- Row 2: Client Types (Project-Only) + Live Events -->
        <div class="dc-row-main">
          <section class="dc-card">
            <div class="dc-card-h">
              <h3>Client Types <small>(Project-Only)</small></h3>
              <button type="button" class="dc-btn sm" id="dcBtnToggleAddType">+ Add Type</button>
            </div>
            <div class="dc-card-b">
              <div id="dcAddTypeHost" hidden></div>
              <div class="dc-ct-list" id="dcClientTypesList"></div>
            </div>
          </section>

          <section class="dc-card">
            <div class="dc-card-h">
              <h3>Live Events <small id="dcEventsCount">0 events</small></h3>
              <button type="button" class="dc-btn sm accent" id="dcBtnAddEventCard">+ Create Event</button>
            </div>
            <div class="dc-card-b">
              <div class="dc-ev-list" id="dcEventsList"></div>
            </div>
          </section>
        </div>

        <!-- Row 3: Project Objects Inventory -->
        <section class="dc-card">
          <div class="dc-card-h">
            <h3>Project Objects Inventory <small id="dcObjCount">0 objects</small></h3>
            <div class="dc-filter-bar">
              <input type="search" id="dcObjSearch" placeholder="Search objects by name, type, or group…">
              <select id="dcObjGroup">
                <option value="all">All Groups</option>
              </select>
            </div>
          </div>
          <div class="dc-card-b">
            <div class="dc-table-wrap">
              <table class="dc-table">
                <thead>
                  <tr>
                    <th>Object Name</th>
                    <th>Type</th>
                    <th>Group</th>
                    <th class="num">Polygons</th>
                    <th class="num">Tris</th>
                    <th class="num">Est. Size</th>
                    <th>Client Type</th>
                  </tr>
                </thead>
                <tbody id="dcObjTbody"></tbody>
              </table>
            </div>
          </div>
        </section>
      </div>
    </div>
  `;

  // Draggable Hover Window for Create / Edit Live Event
  const eventWin = document.createElement('div');
  eventWin.className = 'dc-hover-win';
  eventWin.id = 'dcEventWin';
  eventWin.hidden = true;
  eventWin.innerHTML = `
    <div class="dc-hover-h" id="dcEventWinHandle">
      <strong id="dcEventWinTitle">Create Live Event</strong>
      <button type="button" class="dc-hover-x" id="dcEventWinClose" title="Close">×</button>
    </div>
    <div class="dc-hover-b">
      <label class="dc-form-row">Event Name
        <input type="text" id="dcEvName" placeholder="e.g. Grand Opening Fountain Show" maxlength="100">
      </label>
      <div class="dc-form-grid2">
        <label class="dc-form-row">Start Date & Time
          <input type="datetime-local" id="dcEvStart">
        </label>
        <div class="dc-form-row">Duration (how long until it ends)
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">
            <input type="number" id="dcEvHours" min="0" max="720" value="2" placeholder="Hours" title="Hours">
            <input type="number" id="dcEvMins" min="0" max="59" value="0" placeholder="Minutes" title="Minutes">
          </div>
        </div>
      </div>
      <div id="dcEvEndPreview" style="font-size:11.5px;color:var(--blue-ink);margin-top:-4px"></div>
      <label class="dc-form-row">Linked Object (held by this event)
        <select id="dcEvObject"></select>
      </label>
      <label class="dc-form-row" id="dcEvCustomObjRow" hidden>Custom Object Name / ID
        <input type="text" id="dcEvCustomObj" placeholder="Enter object name or ID">
      </label>
      <label class="dc-form-row">Description
        <textarea id="dcEvDesc" placeholder="Describe what is happening during this event…"></textarea>
      </label>
    </div>
    <div class="dc-hover-f">
      <button type="button" class="dc-btn" id="dcEvCancel">Cancel</button>
      <button type="button" class="dc-btn primary" id="dcEvSave">Save Event</button>
    </div>
  `;
  document.body.append(eventWin);
  makeDraggable(eventWin, eventWin.querySelector('#dcEventWinHandle'));

  // Link Modal (Single File vs Project Folder, Local vs Server + Browse + Test + Sync)
  const linkDialog = document.createElement('dialog');
  linkDialog.className = 'dc-modal';
  linkDialog.id = 'dcLinkDialog';
  linkDialog.innerHTML = `
    <div class="dc-modal-h">
      <h3>Link Project Data to HTML / Server</h3>
      <button type="button" class="dc-hover-x" id="dcLinkClose" title="Close">×</button>
    </div>
    <div class="dc-modal-b">
      <div>
        <div style="font-size:11.5px;color:var(--muted);margin-bottom:5px">1. Target Type</div>
        <div class="dc-seg2" id="dcSegTarget">
          <button type="button" data-val="single">Single File (.html)</button>
          <button type="button" data-val="folder" class="active">Project Folder</button>
        </div>
      </div>
      <div>
        <div style="font-size:11.5px;color:var(--muted);margin-bottom:5px">2. Location</div>
        <div class="dc-seg2" id="dcSegLocation">
          <button type="button" data-val="local" class="active">Local</button>
          <button type="button" data-val="server">Server</button>
        </div>
      </div>

      <div id="dcLocalBox">
        <label class="dc-form-row"><span id="dcLocalLabel">Local Folder Path</span>
          <div class="dc-path-row">
            <input type="text" id="dcLocalPath" placeholder="/path/to/exported-project-folder">
            <button type="button" class="dc-btn" id="dcBtnBrowse">Browse…</button>
          </div>
        </label>
      </div>

      <div id="dcServerBox" hidden>
        <label class="dc-form-row"><span id="dcServerLabel">Server URL (paste website or HTML link)</span>
          <div class="dc-path-row">
            <input type="url" id="dcServerUrl" placeholder="https://example.com/project/">
            <button type="button" class="dc-btn primary" id="dcBtnTestServer">Test</button>
          </div>
        </label>
      </div>

      <div class="dc-test-box" id="dcTestBox">
        <div class="dc-test-pills" id="dcTestPills">
          <span class="dc-pill">Not tested yet</span>
        </div>
        <div id="dcTestMsg" style="color:var(--muted)">Choose Local or Server and click Test to verify connection, HTML, and Data.</div>
      </div>
    </div>
    <div class="dc-modal-f">
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <button type="button" class="dc-btn" id="dcBtnTestLink">Test Connection</button>
        <button type="button" class="dc-btn accent" id="dcBtnSyncNow">Sync / Push Data</button>
        <button type="button" class="dc-btn" id="dcBtnDownloadJson" title="Download datacenter-data.json for manual server upload">Download JSON</button>
      </div>
      <button type="button" class="dc-btn primary" id="dcBtnLinkDone">Save & Close</button>
    </div>
  `;
  document.body.append(linkDialog);

  // --- Gather Objects Inventory from active 3D scene ---
  const collectInventoryObjects = () => {
    const map = new Map();
    const layers = window.rtaSceneAPI?.current?.layers || window.rtaSceneAPI?.layers || [];
    for (const l of layers) {
      const id = String(l.id || l.copy_id || l.name || '');
      if (!id) continue;
      map.set(id, {
        id,
        name: l.name || l.label || id,
        type: l.role || l.kind || 'Object',
        group: l.object_group || l.group || 'Main',
        polygons: 0,
        tris: 0,
        sizeMb: 0,
      });
    }
    try {
      const an = window.view3dControl?.analyzeScene?.();
      if (an && Array.isArray(an.objects)) {
        for (const o of an.objects) {
          const id = String(o.copy_id || o.id || o.name || '');
          if (!id) continue;
          const prev = map.get(id);
          if (prev) {
            prev.polygons = Number(o.polygons) || prev.polygons;
            prev.tris = Number(o.tris) || prev.tris;
            prev.sizeMb = Number(o.memMb) || prev.sizeMb;
            if (o.kind && prev.type === 'Object') prev.type = o.kind;
          } else {
            map.set(id, {
              id,
              name: o.name || id,
              type: o.kind || 'Mesh',
              group: o.group || 'Scene',
              polygons: Number(o.polygons) || 0,
              tris: Number(o.tris) || 0,
              sizeMb: Number(o.memMb) || 0,
            });
          }
        }
      }
    } catch {}

    // Also include any objects referenced in assignments or events that aren't currently loaded
    for (const objId of Object.keys(record.objectAssignments || {})) {
      if (!map.has(objId)) {
        map.set(objId, { id: objId, name: objId, type: 'Assigned', group: 'Project', polygons: 0, tris: 0, sizeMb: 0 });
      }
    }
    inventoryObjects = Array.from(map.values());
  };

  // --- API calls ---
  const saveData = async (silent = false) => {
    record.projectId = activeProjectId();
    try {
      const r = await fetch('/api/datacenter/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(record),
      });
      if (r.ok) {
        const d = await r.json();
        if (d.record) record = d.record;
        if (!silent) toast('Data Center saved for this project.');
      }
    } catch {
      if (!silent) toast('Saved locally (server offline).');
    }
    try {
      localStorage.setItem(`rta.datacenter.${record.projectId}`, JSON.stringify(record));
    } catch {}
  };

  const getSelectedSkyIds = () => {
    const ids = [];
    document.querySelectorAll('#webSkyChoices input[type="checkbox"]:checked').forEach(cb => {
      const v = cb.value || cb.dataset.skyId || '';
      if (v && v !== 'physical') ids.push(v);
    });
    return ids.join(',');
  };

  const getActiveWebUIBytes = () => {
    try {
      const p = window.rtaWebUI?.getProject?.();
      if (!p) return 0;
      return new Blob([JSON.stringify(p)]).size;
    } catch { return 0; }
  };

  const refreshAll = async () => {
    const pid = activeProjectId();
    const sid = activeSceneId();
    const skyIds = getSelectedSkyIds();
    const webuiBytes = getActiveWebUIBytes();
    const badge = host.querySelector('#dcProjectBadge');
    if (badge) badge.textContent = `Project: ${activeProjectName()}`;
    const note = host.querySelector('#dcProjSizeNote');
    if (note) note.textContent = sid ? `Scoped to active project (scene ${sid})` : 'Scoped to active project only';
    try {
      const qs = new URLSearchParams({
        project_id: pid,
        scene_id: sid,
        sky_ids: skyIds,
        webui_bytes: String(webuiBytes),
      });
      const r = await fetch(`/api/datacenter/summary?${qs.toString()}`);
      if (r.ok) {
        const d = await r.json();
        if (d.record) record = d.record;
        if (d.sizes) sizes = d.sizes;
      }
    } catch {
      try {
        const raw = localStorage.getItem(`rta.datacenter.${pid}`);
        if (raw) record = JSON.parse(raw);
      } catch {}
    }
    collectInventoryObjects();
    renderAll();
  };

  // --- Render functions ---
  const renderLinkStrip = () => {
    const el = host.querySelector('#dcLinkStrip');
    const dot = host.querySelector('#dcTopLinkDot');
    const lk = record.link || {};
    const stObj = lk.lastStatus;
    const modeLabel = (lk.locationMode === 'server' ? 'Server' : 'Local') + ' · ' + (lk.targetKind === 'single' ? 'Single HTML' : 'Project Folder');
    const targetVal = lk.locationMode === 'server' ? (lk.serverUrl || 'Not configured') : (lk.localPath || 'Not configured');

    if (dot) {
      dot.className = 'dc-link-dot ' + (stObj?.ok ? 'ok' : (stObj?.connected ? 'warn' : (stObj ? 'bad' : '')));
    }

    el.innerHTML = `
      <div class="dc-link-info">
        <span class="dc-pill">${esc(modeLabel)}</span>
        <span class="dc-link-path" title="${esc(targetVal)}">${esc(targetVal)}</span>
        ${stObj ? `
          <span class="dc-pill ${stObj.connected ? 'ok' : 'bad'}">${stObj.connected ? '✓ Connected' : '✕ Disconnected'}</span>
          <span class="dc-pill ${stObj.htmlFound ? 'ok' : 'warn'}">${stObj.htmlFound ? '✓ HTML Found' : '○ HTML Missing'}</span>
          <span class="dc-pill ${stObj.dataFound ? 'ok' : 'warn'}">${stObj.dataFound ? '✓ Data Found' : '○ Data Not Synced'}</span>
        ` : `<span class="dc-pill">Not linked / untested</span>`}
      </div>
      <div style="display:flex;gap:6px">
        <button type="button" class="dc-btn sm" id="dcStripConfigure">Configure Link…</button>
        <button type="button" class="dc-btn sm accent" id="dcStripSync">Sync / Push Data</button>
      </div>
    `;
    el.querySelector('#dcStripConfigure').onclick = () => openLinkModal();
    el.querySelector('#dcStripSync').onclick = () => syncLinkData();
  };

  const renderSizes = () => {
    const p = sizes.project || {};
    const h = sizes.htmlEstimates || {};
    const total = Math.max(0.01, Number(p.totalMb) || 0);
    const segs = [
      { label: '3D Models', val: Number(p.modelsMb) || 0, color: '#38bdf8' },
      { label: 'Textures & Masks', val: Number(p.texturesMb) || 0, color: '#a855f7' },
      { label: 'Skies & HDRIs', val: Number(p.skiesMb) || 0, color: '#f59e0b' },
      { label: 'Web UI', val: Number(p.webuiMb) || 0, color: '#34d399' },
      { label: 'Data & Config', val: Number(p.dataMb) || 0, color: '#64748b' },
    ];

    host.querySelector('#dcProjSizeBody').innerHTML = `
      <div class="dc-size-total">
        <div class="dc-size-big">${fmtMb(p.totalMb)}</div>
        <div class="dc-size-sub">${inventoryObjects.length} objects · ${(record.clientTypes || []).length} client types · ${(record.events || []).length} events</div>
      </div>
      <div class="dc-stack-bar">
        ${segs.map(s => `<div class="dc-stack-seg" style="width:${Math.max(s.val > 0 ? 2 : 0, (s.val / total) * 100)}%;background:${s.color}" title="${s.label}: ${fmtMb(s.val)}"></div>`).join('')}
      </div>
      <div class="dc-legend">
        ${segs.map(s => `
          <div class="dc-leg-item">
            <span class="dc-leg-left"><i class="dc-leg-dot" style="background:${s.color}"></i>${s.label}</span>
            <span class="dc-leg-val">${fmtMb(s.val)}</span>
          </div>
        `).join('')}
      </div>
    `;

    const totalPolys = inventoryObjects.reduce((a, o) => a + (o.polygons || 0), 0);
    host.querySelector('#dcHtmlSizeBody').innerHTML = `
      <div class="dc-html-grid">
        <div class="dc-stat-box">
          <small>Desktop Single HTML</small>
          <strong>${fmtMb(h.desktopSingleHtmlMb)}</strong>
          <span>Self-contained · Base64 assets</span>
        </div>
        <div class="dc-stat-box">
          <small>Folder ZIP (Progressive)</small>
          <strong>${fmtMb(h.folderZipMb)}</strong>
          <span>Compressed assets + data JSON</span>
        </div>
        <div class="dc-stat-box">
          <small>Mobile HTML</small>
          <strong>${fmtMb(h.mobileHtmlMb)}</strong>
          <span>Optimized textures &amp; shaders</span>
        </div>
      </div>
      <div style="font-size:11.5px;color:var(--muted);display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px">
        <span>Scene polygons: <b style="color:var(--ink)">${fmtNum(totalPolys)}</b></span>
        <span>Includes embedded Data Center JSON (${((JSON.stringify(record).length) / 1024).toFixed(1)} KB)</span>
      </div>
    `;
  };

  const renderClientTypes = () => {
    const addHost = host.querySelector('#dcAddTypeHost');
    addHost.hidden = !showAddTypeForm;
    if (showAddTypeForm) {
      addHost.innerHTML = `
        <div class="dc-add-type-box">
          <label>Type Name<input type="text" id="dcNewCtName" placeholder="e.g. Retail Pavilion"></label>
          <label>Group<input type="text" id="dcNewCtGroup" placeholder="e.g. Commercial" value="Custom"></label>
          <label>Color<input type="color" id="dcNewCtColor" value="#38bdf8"></label>
          <div class="dc-add-type-full">
            <input type="text" id="dcNewCtDesc" placeholder="Short description (optional)" style="flex:1">
            <button type="button" class="dc-btn sm primary" id="dcNewCtSave">Add</button>
            <button type="button" class="dc-btn sm" id="dcNewCtCancel">Cancel</button>
          </div>
        </div>
      `;
      addHost.querySelector('#dcNewCtCancel').onclick = () => { showAddTypeForm = false; renderClientTypes(); };
      addHost.querySelector('#dcNewCtSave').onclick = () => {
        const name = addHost.querySelector('#dcNewCtName').value.trim();
        if (!name) { toast('Enter a Client Type name.'); return; }
        const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '_') + '_' + Math.random().toString(36).slice(2, 5);
        record.clientTypes = record.clientTypes || [];
        record.clientTypes.push({
          id,
          name,
          group: addHost.querySelector('#dcNewCtGroup').value.trim() || 'Custom',
          color: addHost.querySelector('#dcNewCtColor').value || '#38bdf8',
          description: addHost.querySelector('#dcNewCtDesc').value.trim(),
        });
        showAddTypeForm = false;
        saveData(true);
        renderAll();
        toast(`Added project-only Client Type "${name}".`);
      };
    }

    const listEl = host.querySelector('#dcClientTypesList');
    const types = record.clientTypes || [];
    const assigns = record.objectAssignments || {};

    if (!types.length) {
      listEl.innerHTML = `<div class="dc-ev-empty">No Client Types in this project yet. Click <b>+ Add Type</b> to create one.</div>`;
      return;
    }

    const objNameById = new Map(inventoryObjects.map(o => [o.id, o.name]));
    listEl.innerHTML = types.map(ct => {
      const linkedIds = Object.entries(assigns).filter(([, tid]) => tid === ct.id).map(([oid]) => oid);
      const unassignedOpts = inventoryObjects.filter(o => assigns[o.id] !== ct.id);
      return `
        <div class="dc-ct-card" data-ct-id="${esc(ct.id)}">
          <div class="dc-ct-head">
            <div class="dc-ct-title">
              <span class="dc-ct-swatch" style="background:${esc(ct.color || '#38bdf8')}"></span>
              <strong>${esc(ct.name)}</strong>
              <span class="dc-ct-group">${esc(ct.group || 'General')}</span>
              <span style="font-size:11px;color:var(--muted)">${linkedIds.length} obj</span>
            </div>
            <button type="button" class="dc-btn sm danger dc-ct-del" data-id="${esc(ct.id)}" title="Remove Client Type from this project">✕</button>
          </div>
          ${ct.description ? `<p class="dc-ct-desc">${esc(ct.description)}</p>` : ''}
          <div class="dc-chips">
            ${linkedIds.length ? linkedIds.map(oid => `
              <span class="dc-chip">${esc(objNameById.get(oid) || oid)}<button type="button" class="dc-chip-rm" data-oid="${esc(oid)}" title="Unassign object">×</button></span>
            `).join('') : `<span style="font-size:11.5px;color:var(--faint)">No objects assigned yet</span>`}
          </div>
          <div class="dc-ct-assign">
            ${unassignedOpts.length ? `
              <select class="dc-ct-pick" data-ct="${esc(ct.id)}">
                <option value="">+ Assign scene object…</option>
                ${unassignedOpts.map(o => `<option value="${esc(o.id)}">${esc(o.name)} (${esc(o.group)})</option>`).join('')}
              </select>
            ` : `
              <input type="text" class="dc-ct-custom-input" data-ct="${esc(ct.id)}" placeholder="Type object name to assign…">
              <button type="button" class="dc-btn sm dc-ct-custom-add" data-ct="${esc(ct.id)}">Assign</button>
            `}
          </div>
        </div>
      `;
    }).join('');

    listEl.querySelectorAll('.dc-ct-del').forEach(btn => {
      btn.onclick = () => {
        const id = btn.dataset.id;
        record.clientTypes = (record.clientTypes || []).filter(t => t.id !== id);
        for (const [oid, tid] of Object.entries(record.objectAssignments || {})) {
          if (tid === id) delete record.objectAssignments[oid];
        }
        saveData(true);
        renderAll();
      };
    });
    listEl.querySelectorAll('.dc-chip-rm').forEach(btn => {
      btn.onclick = () => {
        delete record.objectAssignments[btn.dataset.oid];
        saveData(true);
        renderAll();
      };
    });
    listEl.querySelectorAll('.dc-ct-pick').forEach(sel => {
      sel.onchange = () => {
        if (!sel.value) return;
        record.objectAssignments = record.objectAssignments || {};
        record.objectAssignments[sel.value] = sel.dataset.ct;
        saveData(true);
        renderAll();
      };
    });
    listEl.querySelectorAll('.dc-ct-custom-add').forEach(btn => {
      btn.onclick = () => {
        const inp = listEl.querySelector(`.dc-ct-custom-input[data-ct="${window.CSS.escape(btn.dataset.ct)}"]`);
        const val = inp?.value.trim();
        if (!val) return;
        record.objectAssignments = record.objectAssignments || {};
        record.objectAssignments[val] = btn.dataset.ct;
        collectInventoryObjects();
        saveData(true);
        renderAll();
      };
    });
  };

  const renderEvents = () => {
    const events = record.events || [];
    host.querySelector('#dcEventsCount').textContent = `${events.length} event${events.length === 1 ? '' : 's'}`;
    const listEl = host.querySelector('#dcEventsList');
    if (!events.length) {
      listEl.innerHTML = `<div class="dc-ev-empty">No Live Events scheduled for this project yet.<br>Click <b>+ Create Event</b> to add an event with countdown &amp; linked 3D object.</div>`;
      return;
    }
    const now = Date.now();
    const objNameById = new Map(inventoryObjects.map(o => [o.id, o.name]));
    listEl.innerHTML = events.map(ev => {
      const t = getEventTiming(ev, now);
      const dtStr = ev.startTime ? new Date(ev.startTime).toLocaleString() : 'Not set';
      const durH = Math.floor((Number(ev.durationMinutes) || 60) / 60);
      const durM = (Number(ev.durationMinutes) || 60) % 60;
      const durLabel = durH ? `${durH}h ${durM ? durM + 'm' : ''}` : `${durM}m`;
      const objLabel = ev.objectName || objNameById.get(ev.objectId) || ev.objectId || 'None';
      return `
        <div class="dc-ev-card ${t.status}" data-ev-id="${esc(ev.id)}">
          <div class="dc-ev-head">
            <div>
              <strong>${esc(ev.name || 'Untitled Event')}</strong>
              <div class="dc-ev-countdown ${t.status}" data-ev-cd="${esc(ev.id)}">${t.status === 'live' ? '● ' : ''}${esc(t.label)} · ${esc(t.countdown)}</div>
            </div>
            <div style="display:flex;gap:5px">
              <button type="button" class="dc-btn sm dc-ev-edit" data-id="${esc(ev.id)}">Edit</button>
              <button type="button" class="dc-btn sm danger dc-ev-del" data-id="${esc(ev.id)}">✕</button>
            </div>
          </div>
          <div class="dc-ev-meta">
            <span>📅 ${esc(dtStr)}</span>
            <span>⏱ ${esc(durLabel)}</span>
            <span>📍 Object: <b style="color:var(--ink)">${esc(objLabel)}</b></span>
          </div>
          ${ev.description ? `<p class="dc-ev-desc">${esc(ev.description)}</p>` : ''}
        </div>
      `;
    }).join('');

    listEl.querySelectorAll('.dc-ev-edit').forEach(btn => {
      btn.onclick = () => {
        const ev = (record.events || []).find(e => e.id === btn.dataset.id);
        if (ev) openEventWindow(ev);
      };
    });
    listEl.querySelectorAll('.dc-ev-del').forEach(btn => {
      btn.onclick = () => {
        record.events = (record.events || []).filter(e => e.id !== btn.dataset.id);
        saveData(true);
        renderAll();
        toast('Live Event removed.');
      };
    });
  };

  const tickCountdowns = () => {
    if (host.hidden) return;
    const now = Date.now();
    for (const ev of record.events || []) {
      const el = host.querySelector(`[data-ev-cd="${window.CSS.escape(ev.id)}"]`);
      if (!el) continue;
      const t = getEventTiming(ev, now);
      el.className = `dc-ev-countdown ${t.status}`;
      el.textContent = `${t.status === 'live' ? '● ' : ''}${t.label} · ${t.countdown}`;
    }
  };

  const renderInventory = () => {
    const groups = Array.from(new Set(inventoryObjects.map(o => o.group || 'Main'))).sort();
    const grpSel = host.querySelector('#dcObjGroup');
    const prevGrp = objGroupFilter;
    grpSel.innerHTML = `<option value="all">All Groups (${inventoryObjects.length})</option>` +
      groups.map(g => `<option value="${esc(g)}">${esc(g)}</option>`).join('');
    grpSel.value = groups.includes(prevGrp) ? prevGrp : 'all';

    const q = objSearch.toLowerCase();
    const filtered = inventoryObjects.filter(o => {
      if (objGroupFilter !== 'all' && (o.group || 'Main') !== objGroupFilter) return false;
      if (q && !(`${o.name} ${o.type} ${o.group} ${o.id}`.toLowerCase().includes(q))) return false;
      return true;
    });

    host.querySelector('#dcObjCount').textContent = `${filtered.length} of ${inventoryObjects.length} objects`;
    const tbody = host.querySelector('#dcObjTbody');
    if (!filtered.length) {
      tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:18px">No objects in the active scene yet. Import or generate a 3D scene to inspect objects here.</td></tr>`;
      return;
    }

    const types = record.clientTypes || [];
    const assigns = record.objectAssignments || {};
    tbody.innerHTML = filtered.map(o => `
      <tr>
        <td><b>${esc(o.name)}</b></td>
        <td>${esc(o.type)}</td>
        <td>${esc(o.group)}</td>
        <td class="num">${fmtNum(o.polygons)}</td>
        <td class="num">${fmtNum(o.tris)}</td>
        <td class="num">${o.sizeMb ? fmtMb(o.sizeMb) : '—'}</td>
        <td>
          <select class="dc-inv-ct" data-oid="${esc(o.id)}">
            <option value="">— Unassigned —</option>
            ${types.map(t => `<option value="${esc(t.id)}" ${assigns[o.id] === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
          </select>
        </td>
      </tr>
    `).join('');

    tbody.querySelectorAll('.dc-inv-ct').forEach(sel => {
      sel.onchange = () => {
        record.objectAssignments = record.objectAssignments || {};
        if (sel.value) record.objectAssignments[sel.dataset.oid] = sel.value;
        else delete record.objectAssignments[sel.dataset.oid];
        saveData(true);
        renderClientTypes();
      };
    });
  };

  const renderAll = () => {
    renderLinkStrip();
    renderSizes();
    renderClientTypes();
    renderEvents();
    renderInventory();
  };

  // --- Event Hover Window Logic ---
  const updateEventEndPreview = () => {
    const startVal = eventWin.querySelector('#dcEvStart').value;
    const h = Math.max(0, Number(eventWin.querySelector('#dcEvHours').value) || 0);
    const m = Math.max(0, Number(eventWin.querySelector('#dcEvMins').value) || 0);
    const durMin = Math.max(1, h * 60 + m);
    const out = eventWin.querySelector('#dcEvEndPreview');
    const ms = Date.parse(startVal);
    if (Number.isFinite(ms)) {
      const end = new Date(ms + durMin * 60000);
      out.textContent = `Ends at: ${end.toLocaleString()} (${durMin} min total)`;
    } else {
      out.textContent = '';
    }
  };

  const openEventWindow = (ev = null) => {
    editingEventId = ev ? ev.id : null;
    eventWin.querySelector('#dcEventWinTitle').textContent = ev ? 'Edit Live Event' : 'Create Live Event';
    eventWin.querySelector('#dcEvName').value = ev?.name || '';

    const toLocalInput = (iso) => {
      const d = iso ? new Date(iso) : new Date(Date.now() + 15 * 60000);
      if (isNaN(d.getTime())) return '';
      const pad = n => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    };
    eventWin.querySelector('#dcEvStart').value = toLocalInput(ev?.startTime);
    const dur = Math.max(1, Number(ev?.durationMinutes) || 120);
    eventWin.querySelector('#dcEvHours').value = Math.floor(dur / 60);
    eventWin.querySelector('#dcEvMins').value = dur % 60;
    eventWin.querySelector('#dcEvDesc').value = ev?.description || '';

    const objSel = eventWin.querySelector('#dcEvObject');
    objSel.innerHTML = `<option value="">— No specific object —</option>` +
      inventoryObjects.map(o => `<option value="${esc(o.id)}">${esc(o.name)} (${esc(o.group)})</option>`).join('') +
      `<option value="__custom__">+ Custom object name…</option>`;

    const customRow = eventWin.querySelector('#dcEvCustomObjRow');
    const customInp = eventWin.querySelector('#dcEvCustomObj');
    if (ev?.objectId && inventoryObjects.some(o => o.id === ev.objectId)) {
      objSel.value = ev.objectId;
      customRow.hidden = true;
      customInp.value = '';
    } else if (ev?.objectName || ev?.objectId) {
      objSel.value = '__custom__';
      customRow.hidden = false;
      customInp.value = ev.objectName || ev.objectId;
    } else {
      objSel.value = '';
      customRow.hidden = true;
      customInp.value = '';
    }
    objSel.onchange = () => { customRow.hidden = objSel.value !== '__custom__'; };

    updateEventEndPreview();
    eventWin.hidden = false;
    eventWin.querySelector('#dcEvName').focus();
  };

  eventWin.querySelector('#dcEvStart').oninput = updateEventEndPreview;
  eventWin.querySelector('#dcEvHours').oninput = updateEventEndPreview;
  eventWin.querySelector('#dcEvMins').oninput = updateEventEndPreview;
  eventWin.querySelector('#dcEventWinClose').onclick = () => { eventWin.hidden = true; };
  eventWin.querySelector('#dcEvCancel').onclick = () => { eventWin.hidden = true; };
  eventWin.querySelector('#dcEvSave').onclick = () => {
    const name = eventWin.querySelector('#dcEvName').value.trim();
    if (!name) { toast('Please enter an Event Name.'); return; }
    const startVal = eventWin.querySelector('#dcEvStart').value;
    const startIso = startVal ? new Date(startVal).toISOString() : new Date().toISOString();
    const h = Math.max(0, Number(eventWin.querySelector('#dcEvHours').value) || 0);
    const m = Math.max(0, Number(eventWin.querySelector('#dcEvMins').value) || 0);
    const durationMinutes = Math.max(1, h * 60 + m);
    const objSelVal = eventWin.querySelector('#dcEvObject').value;
    let objectId = '';
    let objectName = '';
    if (objSelVal === '__custom__') {
      objectName = eventWin.querySelector('#dcEvCustomObj').value.trim();
      objectId = objectName;
    } else if (objSelVal) {
      objectId = objSelVal;
      objectName = inventoryObjects.find(o => o.id === objSelVal)?.name || objSelVal;
    }
    const description = eventWin.querySelector('#dcEvDesc').value.trim();

    record.events = record.events || [];
    if (editingEventId) {
      const idx = record.events.findIndex(e => e.id === editingEventId);
      if (idx >= 0) {
        record.events[idx] = { ...record.events[idx], name, startTime: startIso, durationMinutes, objectId, objectName, description };
      }
    } else {
      record.events.unshift({
        id: 'ev_' + Math.random().toString(36).slice(2, 9),
        name,
        startTime: startIso,
        durationMinutes,
        objectId,
        objectName,
        description,
      });
    }
    eventWin.hidden = true;
    saveData(true);
    renderAll();
    toast(editingEventId ? `Updated event "${name}".` : `Created Live Event "${name}".`);
  };

  // --- Link Modal Logic ---
  const syncLinkModalUI = () => {
    const lk = record.link || (record.link = { targetKind: 'folder', locationMode: 'local', localPath: '', serverUrl: '' });
    linkDialog.querySelectorAll('#dcSegTarget button').forEach(b => b.classList.toggle('active', b.dataset.val === lk.targetKind));
    linkDialog.querySelectorAll('#dcSegLocation button').forEach(b => b.classList.toggle('active', b.dataset.val === lk.locationMode));
    const isLocal = lk.locationMode !== 'server';
    linkDialog.querySelector('#dcLocalBox').hidden = !isLocal;
    linkDialog.querySelector('#dcServerBox').hidden = isLocal;
    linkDialog.querySelector('#dcLocalLabel').textContent = lk.targetKind === 'single' ? 'Local HTML File Path (.html)' : 'Local Project Folder Path';
    linkDialog.querySelector('#dcLocalPath').placeholder = lk.targetKind === 'single' ? '/path/to/scene.html' : '/path/to/exported-folder';
    linkDialog.querySelector('#dcServerLabel').textContent = lk.targetKind === 'single' ? 'Server HTML File URL' : 'Server Project Folder URL';
    linkDialog.querySelector('#dcServerUrl').placeholder = lk.targetKind === 'single' ? 'https://example.com/project/index.html' : 'https://example.com/project/';
  };

  const renderTestResult = (res) => {
    const pills = linkDialog.querySelector('#dcTestPills');
    const msg = linkDialog.querySelector('#dcTestMsg');
    if (!res) {
      pills.innerHTML = `<span class="dc-pill">Not tested yet</span>`;
      msg.textContent = 'Choose Local or Server and click Test to verify connection, HTML, and Data.';
      return;
    }
    pills.innerHTML = `
      <span class="dc-pill ${res.connected ? 'ok' : 'bad'}">${res.connected ? '✓ Connected' : '✕ Not Connected'}</span>
      <span class="dc-pill ${res.htmlFound ? 'ok' : 'bad'}">${res.htmlFound ? '✓ HTML Found' : '✕ HTML Not Found'}</span>
      <span class="dc-pill ${res.dataFound ? 'ok' : 'warn'}">${res.dataFound ? '✓ Data Found' : '○ Data Not Found'}</span>
    `;
    msg.textContent = res.message || '';
  };

  const openLinkModal = () => {
    const lk = record.link || (record.link = { targetKind: 'folder', locationMode: 'local', localPath: '', serverUrl: '' });
    linkDialog.querySelector('#dcLocalPath').value = lk.localPath || '';
    linkDialog.querySelector('#dcServerUrl').value = lk.serverUrl || '';
    syncLinkModalUI();
    renderTestResult(lk.lastStatus);
    if (!linkDialog.open) linkDialog.showModal();
  };

  const readLinkInputsIntoRecord = () => {
    record.link = record.link || { targetKind: 'folder', locationMode: 'local' };
    record.link.localPath = linkDialog.querySelector('#dcLocalPath').value.trim();
    record.link.serverUrl = linkDialog.querySelector('#dcServerUrl').value.trim();
  };

  const testLinkConnection = async () => {
    readLinkInputsIntoRecord();
    linkDialog.querySelector('#dcTestMsg').textContent = 'Testing connection…';
    try {
      const r = await fetch('/api/datacenter/link/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(record.link),
      });
      const res = await r.json();
      record.link.lastTestedAt = new Date().toISOString();
      record.link.lastStatus = res;
      renderTestResult(res);
      renderLinkStrip();
      await saveData(true);
      return res;
    } catch (e) {
      const err = { ok: false, connected: false, htmlFound: false, dataFound: false, message: `Test failed: ${e}` };
      renderTestResult(err);
      return err;
    }
  };

  const syncLinkData = async () => {
    if (linkDialog.open) readLinkInputsIntoRecord();
    const lk = record.link || {};
    if ((lk.locationMode === 'local' && !lk.localPath) || (lk.locationMode === 'server' && !lk.serverUrl)) {
      openLinkModal();
      toast('Configure a local path or server URL first.');
      return;
    }
    try {
      const r = await fetch('/api/datacenter/link/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: activeProjectId(), record }),
      });
      const res = await r.json();
      if (res.ok) {
        toast(res.message || 'Data synced successfully.');
        if (linkDialog.open) await testLinkConnection();
        else renderLinkStrip();
      } else {
        toast(res.message || res.detail || 'Sync failed.');
      }
      return res;
    } catch (e) {
      toast(`Sync error: ${e}`);
      return { ok: false };
    }
  };

  linkDialog.querySelectorAll('#dcSegTarget button').forEach(btn => {
    btn.onclick = () => {
      record.link = record.link || {};
      record.link.targetKind = btn.dataset.val;
      syncLinkModalUI();
    };
  });
  linkDialog.querySelectorAll('#dcSegLocation button').forEach(btn => {
    btn.onclick = () => {
      record.link = record.link || {};
      record.link.locationMode = btn.dataset.val;
      syncLinkModalUI();
    };
  });
  linkDialog.querySelector('#dcBtnBrowse').onclick = async () => {
    try {
      const r = await fetch('/api/datacenter/browse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetKind: record.link?.targetKind || 'folder' }),
      });
      const d = await r.json();
      if (d.ok && d.path) {
        linkDialog.querySelector('#dcLocalPath').value = d.path;
        readLinkInputsIntoRecord();
        toast('Path selected.');
      } else if (d.error) {
        toast(d.error);
      }
    } catch {
      toast('Native browse unavailable — paste the path directly.');
    }
  };
  linkDialog.querySelector('#dcBtnTestServer').onclick = testLinkConnection;
  linkDialog.querySelector('#dcBtnTestLink').onclick = testLinkConnection;
  linkDialog.querySelector('#dcBtnSyncNow').onclick = syncLinkData;
  linkDialog.querySelector('#dcBtnDownloadJson').onclick = () => {
    const payload = getExportPayload();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'datacenter-data.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast('Downloaded datacenter-data.json');
  };
  linkDialog.querySelector('#dcLinkClose').onclick = () => linkDialog.close();
  linkDialog.querySelector('#dcBtnLinkDone').onclick = async () => {
    readLinkInputsIntoRecord();
    await saveData(true);
    renderLinkStrip();
    linkDialog.close();
    toast('Link settings saved.');
  };

  // --- Wire topbar & panel controls ---
  host.querySelector('#dcBtnRefresh').onclick = () => { refreshAll(); toast('Data Center refreshed.'); };
  host.querySelector('#dcBtnLink').onclick = openLinkModal;
  host.querySelector('#dcBtnNewEvent').onclick = () => openEventWindow(null);
  host.querySelector('#dcBtnAddEventCard').onclick = () => openEventWindow(null);
  host.querySelector('#dcBtnSave').onclick = () => saveData(false);
  host.querySelector('#dcBtnToggleAddType').onclick = () => { showAddTypeForm = !showAddTypeForm; renderClientTypes(); };
  host.querySelector('#dcObjSearch').oninput = (e) => { objSearch = e.target.value; renderInventory(); };
  host.querySelector('#dcObjGroup').onchange = (e) => { objGroupFilter = e.target.value; renderInventory(); };

  // --- Export payload helper for HTML export ---
  const getExportPayload = () => ({
    projectId: activeProjectId(),
    projectName: activeProjectName(),
    updated_at: new Date().toISOString(),
    clientTypes: record.clientTypes || [],
    objectAssignments: record.objectAssignments || {},
    events: record.events || [],
  });

  // --- Lifecycle events ---
  window.addEventListener('datacenter-tab', (e) => {
    if (e.detail) {
      refreshAll();
      clearInterval(countdownTimer);
      countdownTimer = setInterval(tickCountdowns, 1000);
    } else {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
  });
  window.addEventListener('rta:project-loaded', () => refreshAll());
  window.addEventListener('rta:project-new', () => refreshAll());

  // Public API
  window.rtaDataCenter = {
    refresh: refreshAll,
    save: saveData,
    exportState: () => structuredClone(record),
    importState: async (data, pid) => {
      if (data && typeof data === 'object') {
        record = { ...record, ...structuredClone(data), projectId: pid || activeProjectId() };
        await saveData(true);
        collectInventoryObjects();
        renderAll();
      }
    },
    getExportPayload,
    openEventWindow,
    openLinkModal,
  };
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initDataCenter);
} else {
  initDataCenter();
}
