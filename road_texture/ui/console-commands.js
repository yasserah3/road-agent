// Console "Command" tab with live ghost-text Tab autocomplete, filtered dropdown,
// command history, "!" floating command reference window, and 3D scene command runner.
(function () {
  'use strict';
  if (window.__rtaConsoleCommandsInstalled) return;
  window.__rtaConsoleCommandsInstalled = true;

  const $ = (s, r = document) => r.querySelector(s);

  const TYPES = [
    { id: 'building', label: 'Buildings', desc: 'Main buildings & surrounding buildings (System)' },
    { id: 'layout', label: 'Layout', desc: 'Streets & paving layout (System)' },
    { id: 'foliage', label: 'Foliage', desc: 'Palm trees, trees & bushes (System)' },
    { id: 'asset', label: 'Assets', desc: 'Street lamps, cars, traffic signs, street assets, environment (System)' },
    { id: 'interior', label: 'Interior', desc: 'Interior furniture, doors, lights (System)' },
    { id: 'character', label: 'Character', desc: 'Walk-through character rig (System)' },
    { id: 'landmarks', label: 'Landmarks', desc: 'Monuments, towers, plazas, cultural (Client)' },
    { id: 'restaurants', label: 'Restaurants', desc: 'Dining, cafes, fast food, outdoor seating (Client)' },
    { id: 'hospital', label: 'Hospital', desc: 'Main building, emergency, clinic, parking (Client)' },
    { id: 'decal', label: 'Decals', desc: '3D decals & decal groups placed in the scene' },
  ];

  const GROUPS = [
    { id: 'main_building', type: 'building', desc: 'Main Building (Buildings)' },
    { id: 'surrounding', type: 'building', desc: 'Surrounding (Buildings)' },
    { id: 'street', type: 'layout', desc: 'Streets (Layout)' },
    { id: 'paving', type: 'layout', desc: 'Paving (Layout)' },
    { id: 'street_lamps', type: 'asset', desc: 'Street lamps (Assets)' },
    { id: 'streets_assets', type: 'asset', desc: 'Streets assets (Assets)' },
    { id: 'traffic_signs', type: 'asset', desc: 'Traffic signs (Assets)' },
    { id: 'environment', type: 'asset', desc: 'Environment (Assets)' },
    { id: 'cars', type: 'asset', desc: 'Cars (Assets)' },
    { id: 'palm', type: 'foliage', desc: 'Palm (Foliage)' },
    { id: 'trees', type: 'foliage', desc: 'Trees (Foliage)' },
    { id: 'bushes', type: 'foliage', desc: 'Bushes (Foliage)' },
    { id: 'interior', type: 'interior', desc: 'Interior (Interior)' },
    { id: 'character', type: 'character', desc: 'Character (Character)' },
  ];

  const COMMANDS = [
    // Visibility
    { cmd: 'show type', syntax: 'show type <type>', argType: 'type', category: 'Visibility', desc: 'Show (unhide) all objects of a type (building, layout, asset, foliage, decal)' },
    { cmd: 'show group', syntax: 'show group <group>', argType: 'group', category: 'Visibility', desc: 'Show (unhide) all objects in a specific group (e.g. main_building, street)' },
    { cmd: 'show all', syntax: 'show all', argType: null, category: 'Visibility', desc: 'Show (unhide) every object, foliage layer, and decal in the 3D scene' },
    { cmd: 'hide type', syntax: 'hide type <type>', argType: 'type', category: 'Visibility', desc: 'Instantly hide all objects of a type (building, layout, asset, foliage, decal)' },
    { cmd: 'hide group', syntax: 'hide group <group>', argType: 'group', category: 'Visibility', desc: 'Instantly hide all objects in a specific group' },
    { cmd: 'hide all', syntax: 'hide all', argType: null, category: 'Visibility', desc: 'Instantly hide all objects, foliage, and decals in the 3D scene' },
    { cmd: 'hide selected', syntax: 'hide selected', argType: null, category: 'Visibility', desc: 'Instantly hide the currently selected object(s)' },
    { cmd: 'isolate type', syntax: 'isolate type <type>', argType: 'type', category: 'Visibility', desc: 'Show ONLY objects of the given type (hides all other types, foliage & decals)' },
    { cmd: 'isolate group', syntax: 'isolate group <group>', argType: 'group', category: 'Visibility', desc: 'Show ONLY objects in the given group (hides all other objects, foliage & decals)' },
    { cmd: 'isolate selected', syntax: 'isolate selected', argType: null, category: 'Visibility', desc: 'Show ONLY the currently selected object(s) and hide everything else' },
    { cmd: 'isolate exit', aliases: ['isolate off', 'exit isolate'], syntax: 'isolate exit', argType: null, category: 'Visibility', desc: 'Exit isolate mode and restore visibility from before isolating (alias: unisolate)' },
    { cmd: 'unisolate', aliases: ['end isolate'], syntax: 'unisolate', argType: null, category: 'Visibility', desc: 'Exit isolate mode and restore visibility from before isolating (alias: isolate exit)' },

    // Decals
    { cmd: 'decals show', aliases: ['show decals'], syntax: 'decals show', argType: null, category: 'Decals', desc: 'Show (unhide) all 3D decals in the scene' },
    { cmd: 'decals hide', aliases: ['hide decals'], syntax: 'decals hide', argType: null, category: 'Decals', desc: 'Hide all 3D decals in the scene' },
    { cmd: 'decals isolate', aliases: ['isolate decals'], syntax: 'decals isolate', argType: null, category: 'Decals', desc: 'Show ONLY 3D decals and hide all buildings, layout, assets & foliage' },
    { cmd: 'decals show group', syntax: 'decals show group <group>', argType: 'decal_group', category: 'Decals', desc: 'Show all decals in a specific decal group' },
    { cmd: 'decals hide group', syntax: 'decals hide group <group>', argType: 'decal_group', category: 'Decals', desc: 'Hide all decals in a specific decal group' },
    { cmd: 'decals select all', syntax: 'decals select all', argType: null, category: 'Decals', desc: 'Select all 3D decals placed in the scene' },
    { cmd: 'decals delete all', syntax: 'decals delete all', argType: null, category: 'Decals', desc: 'Delete all 3D decals in the current scene (undoable via Ctrl+Z)' },
    { cmd: 'decals delete group', syntax: 'decals delete group <group>', argType: 'decal_group', category: 'Decals', desc: 'Delete a decal group and all decals inside it (undoable via Ctrl+Z)' },
    { cmd: 'decals focus', syntax: 'decals focus', argType: null, category: 'Decals', desc: 'Focus & zoom the 3D camera onto visible decals' },
    { cmd: 'decals editor', syntax: 'decals editor', argType: null, category: 'Decals', desc: 'Open the 3D Decal Editor window' },
    { cmd: 'decals stats', syntax: 'decals stats', argType: null, category: 'Decals', desc: 'Show total/visible/hidden 3D decal counts and decal groups' },

    // Delete & Undo
    { cmd: 'delete type', syntax: 'delete type <type>', argType: 'type', category: 'Delete', desc: 'Delete all objects of a type (building, layout, asset, foliage, decal)' },
    { cmd: 'delete group', syntax: 'delete group <group>', argType: 'group', category: 'Delete', desc: 'Delete all objects in a group (moved to session trash; undoable with undo / Ctrl+Z)' },
    { cmd: 'undo', syntax: 'undo', argType: null, category: 'Delete', desc: 'Restore the most recently deleted object(s) from session trash' },

    // Quality & View
    { cmd: 'quality low', syntax: 'quality low', argType: null, category: '3D Quality', desc: 'Set 3D tab viewport to Low quality (0.75× scale, shadows & relief off for max FPS)' },
    { cmd: 'quality medium', syntax: 'quality medium', argType: null, category: '3D Quality', desc: 'Set 3D tab viewport to Medium quality (1.0× scale, PCF shadows, balanced relief)' },
    { cmd: 'quality max', syntax: 'quality max', argType: null, category: '3D Quality', desc: 'Set 3D tab viewport to Maximum quality (HiDPI up to 2×, soft shadows, full relief)' },
    { cmd: 'update view', syntax: 'update view', argType: null, category: '3D View', desc: 'Update / rebuild the 3D tab scene view' },
    { cmd: 'frame', syntax: 'frame', argType: null, category: '3D View', desc: 'Bring the 3D camera to the selection (objects, plants, decals, the walk start), or to the whole scene when nothing is selected (shortcut F)' },
    { cmd: 'fps', syntax: 'fps', argType: null, category: '3D View', desc: 'Show or hide the FPS counter in the 3D viewport (frames a second, frame time, slowest frame)' },
    { cmd: 'fps on', syntax: 'fps on', argType: null, category: '3D View', desc: 'Show the FPS counter in the 3D viewport' },
    { cmd: 'fps off', syntax: 'fps off', argType: null, category: '3D View', desc: 'Hide the FPS counter in the 3D viewport' },
    { cmd: 'occlusion', syntax: 'occlusion [on|off]', argType: null, category: '3D View', desc: 'Skip objects hidden behind walls while the view moves (their shadows stay; at rest everything is drawn): on, off, or how many heavy objects it watches and skips now' },
    { cmd: 'occlusion sun', syntax: 'occlusion sun [on|off]', argType: null, category: '3D View', desc: 'Skip shadows the sun cannot reach while the view moves (objects inside closed rooms are left out of the sun shadow pictures; at rest they are drawn whole): on, off, or how many it leaves out now' },
    { cmd: 'materials merge', syntax: 'materials merge', argType: null, category: '3D View', desc: 'Show how many materials the 3D scene has, how many different looks they are, and whether look-alike materials are drawn together' },
    { cmd: 'materials merge on', syntax: 'materials merge on', argType: null, category: '3D View', desc: 'Draw objects with the same or look-alike materials together while the view moves (faster; same picture; the scene is not changed)' },
    { cmd: 'materials merge off', syntax: 'materials merge off', argType: null, category: '3D View', desc: 'Draw every object on its own while the view moves' },
    { cmd: 'fps probe', syntax: 'fps probe', argType: null, category: '3D View', desc: 'Measure what slows the 3D view: orbits about 20 s, leaving out shadows, reflections, effects or resolution one at a time, and lists what each costs' },
    { cmd: 'fps heat', syntax: 'fps heat [on|off|parts|measure|report]', argType: null, category: '3D View', desc: 'Frame cost view: every object drawn from green (cheap) to red (heavy) by what it costs a frame, with a legend; stays on in Play. Turning it off offers a report (.txt) to download. "parts" colours each part of an object, "measure" times this computer again, "report" downloads the last report' },

    // Meshlet LOD (Nanite-style cluster rendering)
    { cmd: 'meshlet status', aliases: ['meshlet stats'], syntax: 'meshlet status', argType: null, category: 'Meshlet LOD', desc: 'Show current meshlet settings, cluster counts, triangle savings & cut timing' },
    { cmd: 'meshlet on', syntax: 'meshlet on', argType: null, category: 'Meshlet LOD', desc: 'Enable Meshlet Cluster DAG LOD & culling' },
    { cmd: 'meshlet off', syntax: 'meshlet off', argType: null, category: 'Meshlet LOD', desc: 'Disable Meshlet Cluster LOD and restore full original meshes' },
    { cmd: 'meshlet threshold', syntax: 'meshlet threshold <tris>', argType: 'meshlet_threshold', category: 'Meshlet LOD', desc: 'Set min triangle threshold per mesh (e.g. meshlet threshold 15000)' },
    { cmd: 'meshlet size', syntax: 'meshlet size <tris>', argType: 'meshlet_size', category: 'Meshlet LOD', desc: 'Set target triangles per meshlet cluster (16–1024, e.g. 64 or 96)' },
    { cmd: 'meshlet error', syntax: 'meshlet error <movingPx> [stillPx]', argType: 'meshlet_error', category: 'Meshlet LOD', desc: 'Set screen-space pixel error threshold (e.g. meshlet error 1.5 1.0)' },
    { cmd: 'meshlet cull', syntax: 'meshlet cull <frustum|cone|both|none> [on|off]', argType: 'meshlet_cull', category: 'Meshlet LOD', desc: 'Toggle frustum culling and/or normal-cone backface cluster culling' },
    { cmd: 'meshlet update', syntax: 'meshlet update <moveM> [turnDeg]', argType: 'meshlet_update', category: 'Meshlet LOD', desc: 'Set camera move (m) and rotation (°) thresholds before re-evaluating cuts' },
    { cmd: 'meshlet levels', syntax: 'meshlet levels <1..6>', argType: 'meshlet_levels', category: 'Meshlet LOD', desc: 'Set max DAG hierarchy levels (1–6) and rebuild' },
    { cmd: 'meshlet preset', syntax: 'meshlet preset <rtx2070|performance|quality|ultra>', argType: 'meshlet_preset', category: 'Meshlet LOD', desc: 'Apply a tuned Meshlet preset (rtx2070, performance, quality, ultra)' },
    { cmd: 'meshlet view', aliases: ['meshlet debug'], syntax: 'meshlet view <off|clusters|triangles>', argType: 'meshlet_view', category: 'Meshlet LOD', desc: 'Visualize Nanite-style meshlet clusters or wireframe triangles in 3D' },
    { cmd: 'meshlet rebuild', syntax: 'meshlet rebuild', argType: null, category: 'Meshlet LOD', desc: 'Force rebuild meshlet cluster DAGs on the current 3D scene' },
    { cmd: 'meshlet reset', syntax: 'meshlet reset', argType: null, category: 'Meshlet LOD', desc: 'Reset all meshlet options to defaults (rtx2070 sweet spot)' },

    // Selection
    { cmd: 'select all', syntax: 'select all', argType: null, category: 'Selection', desc: 'Select all objects in the 3D scene' },
    { cmd: 'select none', syntax: 'select none', argType: null, category: 'Selection', desc: 'Clear the current 3D selection' },
    { cmd: 'select invert', syntax: 'select invert', argType: null, category: 'Selection', desc: 'Invert the current 3D selection' },
    { cmd: 'select type', syntax: 'select type <type>', argType: 'type', category: 'Selection', desc: 'Select all objects belonging to a type (including decals)' },
    { cmd: 'select group', syntax: 'select group <group>', argType: 'group', category: 'Selection', desc: 'Select all objects belonging to a group' },

    // Camera Focus & Search
    { cmd: 'find', aliases: ['search', 'goto', 'locate'], syntax: 'find <name>', argType: 'object_name', category: 'Camera', desc: 'Search object(s) by name, select, auto-focus & zoom closely in 3D view (aliases: search, goto)' },
    { cmd: 'focus top', syntax: 'focus top', argType: null, category: 'Camera', desc: 'Fly to Top View (selected object(s), or Main Building if none selected)' },
    { cmd: 'focus left', syntax: 'focus left', argType: null, category: 'Camera', desc: 'Fly to Left View (selected object(s), or Main Building if none selected)' },
    { cmd: 'focus right', syntax: 'focus right', argType: null, category: 'Camera', desc: 'Fly to Right View (selected object(s), or Main Building if none selected)' },
    { cmd: 'focus front', syntax: 'focus front', argType: null, category: 'Camera', desc: 'Fly to Front View (selected object(s), or Main Building if none selected)' },
    { cmd: 'focus main', syntax: 'focus main', argType: null, category: 'Camera', desc: 'Focus 3D camera closely on the Main Building' },
    { cmd: 'focus selected', syntax: 'focus selected', argType: null, category: 'Camera', desc: 'Focus 3D camera on the currently selected object(s)' },
    { cmd: 'focus all', syntax: 'focus all', argType: null, category: 'Camera', desc: 'Frame the entire 3D scene in the viewport' },

    // Transform & Object Editor
    { cmd: 'settype', syntax: 'settype <type>', argType: 'object_type', category: 'Transform', desc: 'Change the type of selected object(s) only (building, layout, asset, foliage)' },
    { cmd: 'setgroup', syntax: 'setgroup <group>', argType: 'selected_group', category: 'Transform', desc: 'Change the group of selected object(s) within their current type (lists groups for selected type)' },
    { cmd: 'rename', syntax: 'rename', argType: null, category: 'Transform', desc: 'Open the tall Batch Renamer hover window to batch-rename selected or searched objects' },
    { cmd: 'duplicate', syntax: 'duplicate', argType: null, category: 'Transform', desc: 'Duplicate the currently selected object(s)' },
    { cmd: 'mirror', syntax: 'mirror <x|z|180>', argType: 'mirror', category: 'Transform', desc: 'Mirror selected object(s) along X, Z, or flip 180°' },
    { cmd: 'moveto', syntax: 'moveto <group>', argType: 'selected_group', category: 'Transform', desc: 'Alias for setgroup — move selected object(s) to another group in the same type' },
    { cmd: 'edit', syntax: 'edit', argType: null, category: 'Editor', desc: 'Open Object Editor → Edit mode for the selected object' },
    { cmd: 'materials', syntax: 'materials', argType: null, category: 'Editor', desc: 'Open Object Editor → Material editor for the selected object' },

    // System
    { cmd: 'stats', syntax: 'stats', argType: null, category: 'System', desc: 'Show counts of objects by type & group, visibility, decals, quality, and trash' },
    { cmd: 'cleanup', syntax: 'cleanup', argType: null, category: 'System', desc: 'Open the Clean up tool to free disk space & purge session trash' },
    { cmd: 'clear', syntax: 'clear', argType: null, category: 'System', desc: 'Clear the Command console output' },
    { cmd: 'help', syntax: 'help', argType: null, category: 'System', desc: 'Open the commands reference hover window (!)' },
  ];

  // Expose registry for inspection/tests
  window.RTA_CONSOLE_COMMANDS = COMMANDS;

  let helpPopEl = null;
  let stylesMounted = false;
  function ensureHelpStyles() {
    if (stylesMounted) return;
    stylesMounted = true;
    const st = document.createElement('style');
    st.id = 'rta-cmd-help-style';
    st.textContent = `
      .rta-cmd-help-pop {
        position: fixed;
        z-index: 12600;
        width: min(640px, calc(100vw - 24px));
        max-height: min(520px, calc(100vh - 48px));
        display: flex;
        flex-direction: column;
        background: rgba(13, 19, 30, 0.98);
        backdrop-filter: blur(14px);
        -webkit-backdrop-filter: blur(14px);
        border: 1px solid rgba(96, 165, 250, 0.38);
        border-radius: 10px;
        box-shadow: 0 22px 54px rgba(0, 0, 0, 0.65), 0 0 0 1px rgba(255,255,255,0.04) inset;
        color: #e6eef8;
        font-family: inherit;
        overflow: hidden;
      }
      .rta-cmd-help-hdr {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 10px 14px;
        border-bottom: 1px solid rgba(255,255,255,0.08);
        background: rgba(30, 41, 59, 0.45);
      }
      .rta-cmd-help-title {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        font-size: 13px;
        font-weight: 700;
        color: #f8fafc;
      }
      .rta-cmd-help-badge {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 20px;
        height: 20px;
        border-radius: 5px;
        background: rgba(59, 130, 246, 0.25);
        border: 1px solid rgba(96, 165, 250, 0.45);
        color: #93c5fd;
        font-weight: 800;
        font-size: 12px;
      }
      .rta-cmd-help-search {
        flex: 1;
        max-width: 220px;
        background: rgba(15, 23, 42, 0.85);
        border: 1px solid rgba(148, 163, 184, 0.25);
        border-radius: 5px;
        padding: 4px 8px;
        color: #f1f5f9;
        font-size: 11.5px;
        outline: none;
      }
      .rta-cmd-help-search:focus { border-color: rgba(96, 165, 250, 0.7); }
      .rta-cmd-help-close {
        border: none;
        background: transparent;
        color: #94a3b8;
        cursor: pointer;
        font-size: 16px;
        line-height: 1;
        padding: 2px 6px;
        border-radius: 4px;
      }
      .rta-cmd-help-close:hover { background: rgba(255,255,255,0.08); color: #fff; }
      .rta-cmd-help-body {
        overflow-y: auto;
        padding: 10px 14px 12px;
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .rta-cmd-help-cat {
        font-size: 10.5px;
        font-weight: 700;
        letter-spacing: 0.06em;
        text-transform: uppercase;
        color: #60a5fa;
        margin: 0 0 5px;
      }
      .rta-cmd-help-table {
        width: 100%;
        border-collapse: collapse;
        font-size: 11.5px;
      }
      .rta-cmd-help-table tr {
        border-bottom: 1px solid rgba(255,255,255,0.05);
        cursor: pointer;
        transition: background 0.08s;
      }
      .rta-cmd-help-table tr:hover {
        background: rgba(59, 130, 246, 0.14);
      }
      .rta-cmd-help-table td {
        padding: 5px 6px;
        vertical-align: top;
      }
      .rta-cmd-help-code {
        font-family: 'IBM Plex Mono', monospace;
        font-weight: 600;
        color: #93c5fd;
        white-space: nowrap;
        width: 190px;
      }
      .rta-cmd-help-desc {
        color: #cbd5e1;
      }
      .rta-cmd-help-foot {
        padding: 7px 14px;
        border-top: 1px solid rgba(255,255,255,0.08);
        font-size: 11px;
        color: #94a3b8;
        background: rgba(15, 23, 42, 0.55);
        display: flex;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
      }
    `;
    document.head.appendChild(st);
  }

  function init() {
    const tabLog = $('#tabConsoleLog');
    const tabCmd = $('#tabConsoleCmd');
    const logUl = $('#log');
    const cmdPane = $('#consoleCmdPane');
    const cmdLog = $('#cmdLog');
    const cmdInput = $('#cmdInput');
    const cmdGhost = $('#cmdGhost');
    const cmdDropdown = $('#cmdDropdown');
    const cmdTabHint = $('#cmdTabHint');
    const helpBtn = $('#btnConsoleCmdHelp');
    if (!tabLog || !tabCmd || !cmdPane || !cmdInput || !cmdLog) return;

    // Meshlet build steps (also shown under the fps counter in the viewport)
    if (!window.__rtaMeshletConsoleHooked) {
      window.__rtaMeshletConsoleHooked = true;
      let mlToken = null, mlStep = -1;
      window.addEventListener('rta-meshlet-build-start', e => {
        const d = e.detail || {};
        mlToken = d.token; mlStep = 0;
        if (d.total) printCmd(`Building meshlets for ${d.total} mesh${d.total === 1 ? '' : 'es'} (${((d.tris || 0) / 1e6).toFixed(2)} M tris)…`, 'warn');
      });
      window.addEventListener('rta-meshlet-progress', e => {
        const d = e.detail || {};
        if (d.token !== mlToken || !d.total || d.done >= d.total) return;
        const step = Math.floor(d.done * 4 / d.total);   // a line at 25 %, 50 %, 75 %
        if (step > mlStep) { mlStep = step; printCmd(`Building meshlets… ${d.done}/${d.total} meshes (${Math.round(d.done * 100 / d.total)}%)`, ''); }
      });
      window.addEventListener('rta-meshlet-build-stopped', e => { if (e.detail?.token === mlToken) printCmd('Meshlet build stopped (meshlets were turned off or the scene changed).', 'warn'); });
      window.addEventListener('rta-meshlet-built', e => {
        const d = e.detail || {};
        if (d.token !== undefined && d.token !== mlToken) return;
        printCmd(d.meshletizedMeshes
          ? `Meshlets ready: ${d.meshletizedMeshes}/${d.meshesTotal} meshes, ${(d.totalClusters || 0).toLocaleString()} clusters${d.ms ? ` (${(d.ms / 1000).toFixed(1)} s)` : ''}.`
          : `Meshlets on, but no mesh has ${(d.settings?.minTriangles || 0).toLocaleString()} triangles or more.`, 'ok');
      });
    }

    const history = [];
    let historyIdx = -1;
    let suggestions = [];
    let activeIdx = 0;

    function ts() {
      const d = new Date();
      const p = n => String(n).padStart(2, '0');
      return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
    }

    function printCmd(msg, kind = '', tag = 'Cmd') {
      const li = document.createElement('li');
      li.className = kind || '';
      const t = document.createElement('span');
      t.className = 'console-ts';
      t.textContent = `[${ts()}]`;
      li.appendChild(t);
      if (tag) {
        const b = document.createElement('span');
        b.className = 'console-tag';
        b.textContent = tag;
        li.appendChild(b);
      }
      li.appendChild(document.createTextNode(String(msg || '')));
      cmdLog.appendChild(li);
      while (cmdLog.children.length > 400) cmdLog.firstElementChild.remove();
      cmdLog.scrollTop = cmdLog.scrollHeight;
    }

    function clearCmdLog() {
      cmdLog.replaceChildren();
    }
    window.rtaClearCommandConsole = clearCmdLog;

    function switchConsoleTab(mode) {
      const isCmd = mode === 'command';
      tabLog.classList.toggle('active', !isCmd);
      tabLog.setAttribute('aria-selected', String(!isCmd));
      tabCmd.classList.toggle('active', isCmd);
      tabCmd.setAttribute('aria-selected', String(isCmd));
      if (logUl) logUl.hidden = isCmd;
      cmdPane.hidden = !isCmd;
      if (isCmd) {
        if (!cmdLog.children.length) {
          printCmd('Command console ready. Type a command, press Tab to autocomplete, or click ! to view all commands.', 'hi', 'Info');
        }
        setTimeout(() => cmdInput.focus(), 10);
      } else {
        hideDropdown();
      }
    }
    window.rtaSwitchConsoleTab = switchConsoleTab;

    tabLog.addEventListener('click', () => switchConsoleTab('log'));
    tabCmd.addEventListener('click', () => switchConsoleTab('command'));

    function getDynamicGroups() {
      const map = new Map(GROUPS.map(g => [g.id, g]));
      const api = window.rtaSceneAPI;
      for (const l of (api?.layers || [])) {
        const g = String(l.object_group || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
        if (g && !map.has(g)) {
          map.set(g, { id: g, type: api?.normType?.(l.role) || l.role || 'asset', desc: `${g} (Scene group)` });
        }
      }
      return [...map.values()];
    }

    function getSelectedContext() {
      const api = window.rtaSceneAPI;
      const rawSel = api?.selectedIds?.length ? api.selectedIds : (api?.selected ? [api.selected] : []);
      const ids = [...new Set(rawSel.map(String).filter(Boolean))];
      const roles = new Set();
      let hasNonFoliage = false;
      for (const id of ids) {
        if (id.startsWith('foliage:')) {
          roles.add('foliage');
        } else {
          const lyr = (api?.layers || []).find(l => l.id === id);
          if (lyr) {
            roles.add(api?.normType?.(lyr.role) || lyr.role || 'asset');
            hasNonFoliage = true;
          }
        }
      }
      const roleLabels = api?.roleNames || { building: 'Buildings', layout: 'Layout', asset: 'Assets', foliage: 'Foliage' };
      const groupsByType = api?.OBJECT_GROUPS || {
        building: [['main_building', 'Main Building'], ['surrounding', 'Surrounding']],
        layout: [['street', 'Streets'], ['paving', 'Paving']],
        asset: [['street_lamps', 'Street lamps'], ['streets_assets', 'Streets assets'], ['traffic_signs', 'Traffic signs'], ['environment', 'Environment'], ['cars', 'Cars']],
        foliage: [['palm', 'Palm'], ['trees', 'Trees'], ['bushes', 'Bushes']],
      };
      const validGroups = [];
      const seen = new Set();
      for (const r of roles) {
        const typeLabel = roleLabels[r] || r;
        for (const [gid, glabel] of (groupsByType[r] || [])) {
          if (seen.has(gid)) continue;
          seen.add(gid);
          validGroups.push({
            id: gid,
            type: r,
            label: glabel,
            desc: `${glabel} (${typeLabel})`,
          });
        }
        // Also include any custom group names already used on layers of this same type
        for (const l of (api?.layers || [])) {
          if ((api?.normType?.(l.role) || l.role) !== r) continue;
          const g = String(l.object_group || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
          if (g && !seen.has(g)) {
            seen.add(g);
            validGroups.push({ id: g, type: r, label: g, desc: `${g} (${typeLabel})` });
          }
        }
      }
      return { ids, roles: [...roles], hasNonFoliage, validGroups, roleLabels };
    }

    function getSceneObjects() {
      const api = window.rtaSceneAPI;
      const roleLabels = api?.roleNames || { building: 'Buildings', layout: 'Layout', asset: 'Assets', foliage: 'Foliage' };
      const out = [];
      for (const l of (api?.layers || [])) {
        const role = api?.normType?.(l.role) || l.role || 'asset';
        const grp = api?.groupLabel?.(role, l.object_group) || l.object_group || '';
        out.push({
          id: String(l.id),
          name: String(l.name || 'Object'),
          role,
          roleLabel: roleLabels[role] || role,
          groupLabel: grp,
          visible: l.visible !== false,
          isFoliage: false,
        });
      }
      for (const f of (api?.foliage || [])) {
        const grp = api?.groupLabel?.('foliage', f.object_group || 'trees') || f.object_group || 'Trees';
        out.push({
          id: 'foliage:' + f.id,
          name: String(f.name || 'Foliage'),
          role: 'foliage',
          roleLabel: roleLabels.foliage || 'Foliage',
          groupLabel: grp,
          visible: f.visible !== false,
          isFoliage: true,
        });
      }
      return out;
    }

    // Build filtered autocomplete candidates for the current input string.
    function computeSuggestions(rawInput) {
      const raw = String(rawInput || '');
      const lower = raw.toLowerCase();
      const trimmedLeft = lower.replace(/^\s+/, '');
      const hasTrailingSpace = /\s$/.test(lower);
      const tokens = trimmedLeft ? trimmedLeft.split(/\s+/) : [];

      if (!trimmedLeft) {
        return COMMANDS.map(c => ({
          insert: c.argType ? c.cmd + ' ' : c.cmd,
          display: c.syntax,
          desc: c.desc,
          category: c.category,
          complete: !c.argType,
        }));
      }

      // Check if user is typing an argument for a command that takes one
      for (const c of COMMANDS) {
        if (!c.argType) continue;
        const cmdVariants = [c.cmd, ...(c.aliases || [])];
        let matchedVariant = null;
        let matchedTokenLen = 0;
        for (const variant of cmdVariants) {
          const vTokens = variant.split(' ');
          const ok =
            tokens.length >= vTokens.length &&
            vTokens.every((vt, idx) => tokens[idx] === vt) &&
            (tokens.length > vTokens.length || hasTrailingSpace);
          if (ok) {
            matchedVariant = variant;
            matchedTokenLen = vTokens.length;
            break;
          }
        }

        if (matchedVariant) {
          const argPart = hasTrailingSpace && tokens.length === matchedTokenLen
            ? ''
            : tokens.slice(matchedTokenLen).join(' ');
          let pool = [];
          const getDynamicTypes = () => {
            const map = new Map(TYPES.map(t => [t.id, t]));
            const api = window.rtaSceneAPI;
            for (const ct of (api?.getClientTypes?.() || [])) {
              if (!ct?.id || map.has(ct.id)) continue;
              const gNames = (ct.groups || []).map(g => g[1] || g[0]).join(', ');
              map.set(ct.id, {
                id: ct.id,
                label: ct.label || ct.id,
                desc: gNames ? `${gNames} (Client${ct.scope === 'project' ? ' · project' : ''})` : 'Client type',
              });
            }
            return [...map.values()];
          };
          const getDynamicGroups = () => {
            const map = new Map(GROUPS.map(g => [g.id, g]));
            const api = window.rtaSceneAPI;
            for (const ct of (api?.getClientTypes?.() || [])) {
              for (const [gid, glabel] of (ct.groups || [])) {
                if (gid && !map.has(gid)) {
                  map.set(gid, { id: gid, type: ct.id, desc: `${glabel || gid} (${ct.label || ct.id})` });
                }
              }
            }
            for (const l of (api?.layers || [])) {
              const g = String(l.object_group || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
              if (g && !map.has(g)) {
                map.set(g, { id: g, type: api?.normType?.(l.role) || l.role || 'asset', desc: `${g} (Scene group)` });
              }
            }
            return [...map.values()];
          };
          if (c.argType === 'type') {
            pool = getDynamicTypes().map(t => ({ value: t.id, desc: `${t.label} — ${t.desc}`, category: 'Type' }));
          } else if (c.argType === 'object_type') {
            pool = getDynamicTypes().filter(t => t.id !== 'decal').map(t => ({ value: t.id, desc: `${t.label} — ${t.desc}`, category: 'Type' }));
          } else if (c.argType === 'group') {
            pool = getDynamicGroups().map(g => ({ value: g.id, desc: g.desc, category: 'Group' }));
          } else if (c.argType === 'decal_group') {
            const dGroups = window.rtaDecalsAPI?.getGroups?.() || [];
            pool = dGroups.map(g => ({
              value: g.name,
              desc: `Decal group${g.visible ? '' : ' (hidden)'}`,
              category: 'Decal group',
            }));
          } else if (c.argType === 'selected_group') {
            const ctx = getSelectedContext();
            if (ctx.ids.length && ctx.validGroups.length) {
              pool = ctx.validGroups.map(g => ({
                value: g.id,
                desc: g.desc,
                category: ctx.roleLabels[g.type] || g.type,
              }));
            } else {
              pool = getDynamicGroups().map(g => ({
                value: g.id,
                desc: `Select object(s) first — ${g.desc}`,
                category: 'Select first',
              }));
            }
          } else if (c.argType === 'object_name') {
            const objs = getSceneObjects();
            const seenNames = new Set();
            for (const o of objs) {
              const key = o.name.toLowerCase();
              if (seenNames.has(key)) continue;
              seenNames.add(key);
              const meta = [o.roleLabel, o.groupLabel].filter(Boolean).join(' · ');
              pool.push({
                value: o.name,
                desc: `${meta}${o.visible ? '' : ' (hidden)'}`,
                category: o.roleLabel,
              });
            }
          } else if (c.argType === 'group') {
            pool = getDynamicGroups().map(g => ({ value: g.id, desc: g.desc, category: 'Group' }));
          } else if (c.argType === 'mirror') {
            pool = [
              { value: 'x', desc: 'Mirror horizontally along X axis', category: 'Axis' },
              { value: 'z', desc: 'Mirror depth-wise along Z axis', category: 'Axis' },
              { value: '180', desc: 'Flip 180 degrees around Y axis', category: 'Axis' },
            ];
          } else if (c.argType === 'meshlet_preset') {
            pool = [
              { value: 'rtx2070', desc: 'Balanced 60+ fps for RTX 2070 Super (15k tris, 96/cluster, 1.5/1.0 px)', category: 'Preset' },
              { value: 'performance', desc: 'Max FPS (6k tris, 128/cluster, 3.0/1.8 px)', category: 'Preset' },
              { value: 'quality', desc: 'High detail (20k tris, 64/cluster, 1.0/0.6 px)', category: 'Preset' },
              { value: 'ultra', desc: 'Near-LOD0 fidelity (35k tris, 64/cluster, 0.6/0.35 px)', category: 'Preset' },
            ];
          } else if (c.argType === 'meshlet_cull') {
            pool = [
              { value: 'both on', desc: 'Enable both frustum and normal-cone backface culling', category: 'Culling' },
              { value: 'frustum on', desc: 'Enable frustum cluster culling', category: 'Culling' },
              { value: 'frustum off', desc: 'Disable frustum cluster culling', category: 'Culling' },
              { value: 'cone on', desc: 'Enable normal-cone backface cluster culling', category: 'Culling' },
              { value: 'cone off', desc: 'Disable normal-cone backface cluster culling', category: 'Culling' },
              { value: 'none', desc: 'Disable all cluster culling', category: 'Culling' },
            ];
          } else if (c.argType === 'meshlet_threshold') {
            pool = [
              { value: '0', desc: 'Meshletize every mesh in the scene', category: 'Threshold' },
              { value: '5000', desc: 'Aggressive — meshes >= 5,000 tris', category: 'Threshold' },
              { value: '15000', desc: 'RTX 2070 Super default — meshes >= 15,000 tris', category: 'Threshold' },
              { value: '30000', desc: 'Heavy buildings/terrain only (>= 30,000 tris)', category: 'Threshold' },
            ];
          } else if (c.argType === 'meshlet_size') {
            pool = [
              { value: '64', desc: '64 triangles per meshlet (finest culling)', category: 'Cluster Size' },
              { value: '96', desc: '96 triangles per meshlet (RTX 2070 Super default)', category: 'Cluster Size' },
              { value: '128', desc: '128 triangles per meshlet (fewer clusters)', category: 'Cluster Size' },
              { value: '256', desc: '256 triangles per meshlet (coarse)', category: 'Cluster Size' },
            ];
          } else if (c.argType === 'meshlet_error') {
            pool = [
              { value: '1.5 1.0', desc: 'RTX 2070 Super default (1.5 px moving, 1.0 px still)', category: 'Pixel Error' },
              { value: '1.0 0.6', desc: 'High detail (1.0 px moving, 0.6 px still)', category: 'Pixel Error' },
              { value: '2.5 1.5', desc: 'Fast orbit (2.5 px moving, 1.5 px still)', category: 'Pixel Error' },
            ];
          } else if (c.argType === 'meshlet_update') {
            pool = [
              { value: '0.5 1.0', desc: 'Default: update after 0.5 m move or 1.0° turn', category: 'Update Step' },
              { value: '0.25 0.5', desc: 'Smooth: update after 0.25 m move or 0.5° turn', category: 'Update Step' },
              { value: '1.0 2.0', desc: 'Fast: update after 1.0 m move or 2.0° turn', category: 'Update Step' },
            ];
          } else if (c.argType === 'meshlet_levels') {
            pool = [
              { value: '3', desc: '3 DAG levels', category: 'DAG Depth' },
              { value: '4', desc: '4 DAG levels (default)', category: 'DAG Depth' },
              { value: '5', desc: '5 DAG levels (deepest LOD)', category: 'DAG Depth' },
            ];
          } else if (c.argType === 'meshlet_view') {
            pool = [
              { value: 'clusters', desc: 'Nanite cluster view — distinct color per active meshlet', category: 'Debug View' },
              { value: 'triangles', desc: 'Nanite triangle wireframe — color-coded meshlet triangles', category: 'Debug View' },
              { value: 'off', desc: 'Normal PBR scene rendering', category: 'Debug View' },
            ];
          }
          const filtered = pool.filter(p => {
            if (!argPart) return true;
            const lv = p.value.toLowerCase();
            return lv.startsWith(argPart) || lv.includes(argPart);
          });
          // Sort exact matches first, then prefix matches, then alphabetical
          filtered.sort((a, b) => {
            const al = a.value.toLowerCase(), bl = b.value.toLowerCase();
            const aExact = al === argPart ? 0 : al.startsWith(argPart) ? 1 : 2;
            const bExact = bl === argPart ? 0 : bl.startsWith(argPart) ? 1 : 2;
            return aExact - bExact || al.localeCompare(bl);
          });
          return filtered.map(p => ({
            insert: `${matchedVariant} ${p.value}`,
            display: `${matchedVariant} ${p.value}`,
            desc: p.desc,
            category: p.category,
            complete: true,
          }));
        }
      }

      // Otherwise filter commands by startsWith first, then alias startsWith, then substring match on cmd/syntax/desc
      const scored = [];
      for (const c of COMMANDS) {
        const cmdLow = c.cmd.toLowerCase();
        const synLow = c.syntax.toLowerCase();
        const descLow = c.desc.toLowerCase();
        const aliasHit = (c.aliases || []).find(a => a.toLowerCase().startsWith(trimmedLeft));
        if (cmdLow.startsWith(trimmedLeft)) {
          scored.push({ score: 0, c, insertCmd: c.cmd });
        } else if (aliasHit) {
          scored.push({ score: 0, c, insertCmd: aliasHit });
        } else if (synLow.startsWith(trimmedLeft)) {
          scored.push({ score: 1, c, insertCmd: c.cmd });
        } else if (cmdLow.includes(trimmedLeft)) {
          scored.push({ score: 2, c, insertCmd: c.cmd });
        } else if (descLow.includes(trimmedLeft)) {
          scored.push({ score: 3, c, insertCmd: c.cmd });
        }
      }
      scored.sort((a, b) => a.score - b.score || a.c.cmd.localeCompare(b.c.cmd));
      return scored.map(({ c, insertCmd }) => ({
        insert: c.argType ? insertCmd + ' ' : insertCmd,
        display: insertCmd !== c.cmd && c.argType ? `${insertCmd} <name>` : c.syntax,
        desc: c.desc,
        category: c.category,
        complete: !c.argType,
      }));
    }

    function updateGhost() {
      const val = cmdInput.value;
      const typedSpan = cmdGhost?.querySelector('.cmd-ghost-typed');
      const restSpan = cmdGhost?.querySelector('.cmd-ghost-rest');
      if (!typedSpan || !restSpan) return;
      const cur = suggestions[activeIdx];
      if (!val || !cur) {
        typedSpan.textContent = '';
        restSpan.textContent = '';
        if (cmdTabHint) cmdTabHint.hidden = true;
        return;
      }
      const lowVal = val.toLowerCase();
      const target = cur.insert;
      if (target.toLowerCase().startsWith(lowVal) && target.length > val.length) {
        typedSpan.textContent = val;
        restSpan.textContent = target.slice(val.length);
        if (cmdTabHint) cmdTabHint.hidden = false;
      } else {
        typedSpan.textContent = '';
        restSpan.textContent = '';
        if (cmdTabHint) cmdTabHint.hidden = suggestions.length === 0;
      }
    }

    function hideDropdown() {
      if (cmdDropdown) cmdDropdown.hidden = true;
      suggestions = [];
      activeIdx = 0;
      updateGhost();
    }

    function renderDropdown(openIfEmpty = false) {
      const val = cmdInput.value;
      if (!val && !openIfEmpty) {
        hideDropdown();
        return;
      }
      suggestions = computeSuggestions(val);
      activeIdx = 0;
      if (!suggestions.length) {
        hideDropdown();
        return;
      }
      cmdDropdown.replaceChildren();
      suggestions.slice(0, 14).forEach((s, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cmd-opt' + (idx === activeIdx ? ' active' : '');
        btn.setAttribute('role', 'option');
        btn.setAttribute('aria-selected', String(idx === activeIdx));
        btn.innerHTML = `<span class="cmd-opt-cmd"></span><span class="cmd-opt-desc"></span><span class="cmd-opt-cat"></span>`;
        btn.querySelector('.cmd-opt-cmd').textContent = s.display;
        btn.querySelector('.cmd-opt-desc').textContent = s.desc;
        btn.querySelector('.cmd-opt-cat').textContent = s.category;
        btn.addEventListener('mousedown', e => {
          e.preventDefault(); // keep focus in input
          applyCompletion(idx, false);
        });
        cmdDropdown.appendChild(btn);
      });
      cmdDropdown.hidden = false;
      updateGhost();
    }

    function highlightOption(nextIdx) {
      const count = Math.min(suggestions.length, 14);
      if (!count) return;
      activeIdx = ((nextIdx % count) + count) % count;
      const rows = cmdDropdown.querySelectorAll('.cmd-opt');
      rows.forEach((row, i) => {
        const on = i === activeIdx;
        row.classList.toggle('active', on);
        row.setAttribute('aria-selected', String(on));
        if (on) row.scrollIntoView({ block: 'nearest' });
      });
      updateGhost();
    }

    function applyCompletion(idx = activeIdx, fromTab = true) {
      const s = suggestions[idx];
      if (!s) return false;
      cmdInput.value = s.insert;
      cmdInput.focus();
      if (!s.complete) {
        // Command needs an argument — immediately show argument suggestions!
        renderDropdown(true);
      } else {
        // Complete command/argument filled; refresh dropdown/ghost cleanly
        renderDropdown(false);
        if (fromTab && suggestions.length === 1 && suggestions[0].insert.toLowerCase() === cmdInput.value.toLowerCase()) {
          hideDropdown();
        }
      }
      return true;
    }

    // ---------- Command Execution ----------
    function requireScene() {
      const api = window.rtaSceneAPI;
      if (!api?.current) {
        throw new Error('No 3D scene is open. Open or import a 3D scene first.');
      }
      return api;
    }

    function requireDecals() {
      const d = window.rtaDecalsAPI;
      if (!d) throw new Error('3D Decals system is not initialized yet. Open the 3D tab first.');
      return d;
    }

    function resolveTypeArg(raw, { allowDecal = true } = {}) {
      const t = String(raw || '').trim().toLowerCase();
      const listStr = allowDecal ? 'building, layout, asset, foliage, interior, or decal' : 'building, layout, asset, foliage, or interior';
      if (!t) throw new Error(`Specify a type: ${listStr}.`);
      if (['building', 'buildings', 'bldg'].includes(t)) return 'building';
      if (['layout', 'layouts', 'road', 'roads'].includes(t)) return 'layout';
      if (['asset', 'assets', 'object', 'objects'].includes(t)) return 'asset';
      if (['foliage', 'plant', 'plants', 'vegetation'].includes(t)) return 'foliage';
      if (['interior', 'interiors', 'furniture'].includes(t)) return 'interior';
      if (allowDecal && ['decal', 'decals'].includes(t)) return 'decal';
      throw new Error(`Unknown type "${raw}". Use: ${listStr}.`);
    }

    let isolateSnapshot = null;

    function capturePreIsolate() {
      if (isolateSnapshot) return; // keep the original pre-isolate state across consecutive isolate commands
      const api = window.rtaSceneAPI;
      if (typeof api?.captureVisibility === 'function') {
        isolateSnapshot = api.captureVisibility();
      } else {
        isolateSnapshot = {
          sceneId: api?.current?.id || null,
          layers: (api?.layers || []).map(l => [l.id, l.visible !== false]),
          foliage: (api?.foliage || []).map(g => [g.id, g.visible !== false]),
          decals: window.rtaDecalsAPI?.captureVisibility?.() || null,
        };
      }
    }

    async function exitIsolateMode() {
      const api = window.rtaSceneAPI;
      const snap = isolateSnapshot;
      isolateSnapshot = null;
      if (snap && api?.current) {
        if (typeof api.restoreVisibility === 'function') {
          await api.restoreVisibility(snap);
        } else {
          await api.unhideAll?.();
          if (snap.decals) window.rtaDecalsAPI?.restoreVisibility?.(snap.decals);
          else window.rtaDecalsAPI?.setAllVisible?.(true);
        }
        api.refreshLayerWindow?.();
        printCmd('Exited isolate mode — restored pre-isolate visibility (objects, foliage & decals).', 'ok');
        return;
      }
      if (api?.current) await api.unhideAll?.();
      if (snap?.decals) window.rtaDecalsAPI?.restoreVisibility?.(snap.decals);
      else window.rtaDecalsAPI?.setAllVisible?.(true);
      api?.refreshLayerWindow?.();
      printCmd('Exited isolate mode — all objects, foliage & decals visible.', 'ok');
    }
    window.rtaIsIsolated = () => !!isolateSnapshot;
    window.rtaExitIsolateMode = exitIsolateMode;
    window.rtaClearIsolateState = () => { isolateSnapshot = null; };

    async function executeCommand(rawLine) {
      const line = String(rawLine || '').trim();
      if (!line) return;
      history.unshift(line);
      if (history.length > 80) history.pop();
      historyIdx = -1;
      printCmd(`> ${line}`, 'hi', 'Run');
      window.rtaLog?.(`Command: ${line}`, 'hi', 'Command');

      const parts = line.split(/\s+/);
      const verb = parts[0].toLowerCase();
      const sub = (parts[1] || '').toLowerCase();
      const rest = parts.slice(2).join(' ').trim();

      try {
        // --- Exit Isolate Mode ---
        if (
          verb === 'unisolate' ||
          ((verb === 'exit' || verb === 'end' || verb === 'quit') && (sub === 'isolate' || sub === 'isolation')) ||
          (verb === 'isolate' && ['exit', 'off', 'end', 'stop', 'clear', 'none', 'all'].includes(sub))
        ) {
          await exitIsolateMode();
          return;
        }

        // --- Dedicated Decals commands ---
        if (verb === 'decals' || verb === 'decal') {
          const d = requireDecals();
          const sub2 = (parts[2] || '').toLowerCase();
          const rest2 = parts.slice(3).join(' ').trim();
          if (sub === 'show' || sub === 'unhide' || sub === 'view') {
            if (sub2 === 'group') {
              if (!rest2) throw new Error('Specify a decal group name (e.g. decals show group Road Markings).');
              const res = d.setGroupVisible(rest2, true);
              if (!res.matchedGroups.length) throw new Error(`No decal group matching "${rest2}".`);
              printCmd(`Shown ${res.count} decal(s) in group "${res.matchedGroups.join(', ')}".`, 'ok');
              return;
            }
            const n = d.setAllVisible(true);
            printCmd(`Shown all 3D decals (${n} decal(s) visible).`, 'ok');
            return;
          }
          if (sub === 'hide') {
            if (sub2 === 'group') {
              if (!rest2) throw new Error('Specify a decal group name (e.g. decals hide group Road Markings).');
              const res = d.setGroupVisible(rest2, false);
              if (!res.matchedGroups.length) throw new Error(`No decal group matching "${rest2}".`);
              printCmd(`Hidden ${res.count} decal(s) in group "${res.matchedGroups.join(', ')}".`, 'ok');
              return;
            }
            const n = d.setAllVisible(false);
            printCmd(`Hidden all 3D decals (${n} decal(s) hidden).`, 'ok');
            return;
          }
          if (sub === 'isolate') {
            capturePreIsolate();
            const api = window.rtaSceneAPI;
            if (api?.current) await api.hideAll({ persist: false, resetListView: true });
            const n = d.setAllVisible(true);
            api?.refreshLayerWindow?.();
            printCmd(`Isolated 3D decals (${n} decal(s) visible; run "unisolate" or "isolate exit" to restore).`, 'ok');
            return;
          }
          if (sub === 'select') {
            if (sub2 === 'none' || sub2 === 'clear') {
              d.clearSelection();
              printCmd('Cleared decal selection.', 'ok');
              return;
            }
            const n = d.selectAll();
            printCmd(`Selected all ${n} decal(s).`, 'ok');
            return;
          }
          if (sub === 'delete' || sub === 'clear' || sub === 'remove') {
            if (sub2 === 'group') {
              if (!rest2) throw new Error('Specify a decal group name to delete.');
              const res = d.deleteGroup(rest2);
              if (!res.matchedGroups.length) throw new Error(`No decal group matching "${rest2}".`);
              printCmd(`Deleted decal group "${res.matchedGroups.join(', ')}" (${res.count} decal(s), undoable via Ctrl+Z).`, 'warn');
              return;
            }
            const n = d.deleteAll();
            printCmd(n ? `Deleted all ${n} decal(s) (undoable via Ctrl+Z).` : 'No decals in scene to delete.', n ? 'warn' : '');
            return;
          }
          if (sub === 'focus' || sub === 'zoom') {
            const ok = d.focusDecals();
            if (!ok) throw new Error('No visible decals in the scene to focus.');
            printCmd('Focused 3D camera on visible decals.', 'ok');
            return;
          }
          if (sub === 'editor' || sub === 'edit' || sub === 'open') {
            d.openEditor();
            printCmd('Opened 3D Decal Editor.', 'ok');
            return;
          }
          if (sub === 'stats' || sub === 'info' || !sub) {
            const st = d.getStats();
            const grpStr = st.groups.length
              ? st.groups.map(g => `${g.name}: ${g.count}${g.visible ? '' : ' (hidden)'}`).join(' · ')
              : 'none';
            printCmd(`Decals: ${st.total} (${st.visible} visible, ${st.hidden} hidden) · Groups (${st.groupCount}): ${grpStr}`, 'hi', 'Decals');
            return;
          }
          throw new Error(`Unknown decals command "${sub}". Use: decals show | hide | isolate | show group <name> | hide group <name> | select all | delete all | delete group <name> | focus | editor | stats.`);
        }

        // --- Visibility: show / view ---
        if (verb === 'show' || verb === 'view' || verb === 'unhide') {
          if (sub === 'decals' || sub === 'decal') {
            const d = requireDecals();
            const n = d.setAllVisible(true);
            printCmd(`Shown all 3D decals (${n} decal(s) visible).`, 'ok');
            return;
          }
          const api = requireScene();
          if (sub === 'all' || !sub) {
            isolateSnapshot = null;
            const n = await api.unhideAll();
            window.rtaDecalsAPI?.setAllVisible?.(true);
            printCmd(`Shown all (${n} object(s) & foliage layers + decals visible).`, 'ok');
            return;
          }
          if (sub === 'type') {
            const t = resolveTypeArg(rest);
            if (t === 'decal') {
              const d = requireDecals();
              const n = d.setAllVisible(true);
              printCmd(`Shown all 3D decals (${n} decal(s) visible).`, 'ok');
              return;
            }
            const n = await api.setTypeVisibility(t, true);
            printCmd(`Shown ${n} ${api.roleNames?.[t] || t} object(s).`, 'ok');
            return;
          }
          if (sub === 'group') {
            if (!rest) throw new Error('Specify a group name (e.g. show group main_building).');
            const n = await api.setGroupVisibility(rest, true);
            printCmd(`Shown ${n} object(s) in group "${rest}".`, 'ok');
            return;
          }
          throw new Error(`Unknown show target "${sub}". Try: show type <type>, show group <group>, show decals, or show all.`);
        }

        // --- Visibility: hide ---
        if (verb === 'hide') {
          if (sub === 'decals' || sub === 'decal') {
            const d = requireDecals();
            const n = d.setAllVisible(false);
            printCmd(`Hidden all 3D decals (${n} decal(s) hidden).`, 'ok');
            return;
          }
          const api = requireScene();
          if (sub === 'all') {
            const n = await api.hideAll();
            window.rtaDecalsAPI?.setAllVisible?.(false);
            printCmd(`Hidden all (${n} object(s), foliage & decals hidden).`, 'ok');
            return;
          }
          if (sub === 'selected' || sub === 'sel') {
            const n = await api.hideSelected();
            printCmd(n ? `Hidden ${n} selected object(s).` : 'No object selected to hide.', n ? 'ok' : 'warn');
            return;
          }
          if (sub === 'type') {
            const t = resolveTypeArg(rest);
            if (t === 'decal') {
              const d = requireDecals();
              const n = d.setAllVisible(false);
              printCmd(`Hidden all 3D decals (${n} decal(s) hidden).`, 'ok');
              return;
            }
            const n = await api.setTypeVisibility(t, false);
            printCmd(`Hidden ${n} ${api.roleNames?.[t] || t} object(s).`, 'ok');
            return;
          }
          if (sub === 'group') {
            if (!rest) throw new Error('Specify a group name (e.g. hide group surrounding).');
            const n = await api.setGroupVisibility(rest, false);
            printCmd(`Hidden ${n} object(s) in group "${rest}".`, 'ok');
            return;
          }
          throw new Error(`Unknown hide target "${sub}". Try: hide type <type>, hide group <group>, hide decals, hide all, or hide selected.`);
        }

        // --- Visibility: isolate ---
        if (verb === 'isolate') {
          if (sub === 'decals' || sub === 'decal') {
            const d = requireDecals();
            capturePreIsolate();
            const api = window.rtaSceneAPI;
            if (api?.current) await api.hideAll({ persist: false, resetListView: true });
            const n = d.setAllVisible(true);
            api?.refreshLayerWindow?.();
            printCmd(`Isolated 3D decals (${n} decal(s) visible; run "unisolate" or "isolate exit" to restore).`, 'ok');
            return;
          }
          // selected decals: only they stay shown (a decal is selected like any other object)
          if ((sub === 'selected' || sub === 'sel' || !sub) && window.rtaDecalsAPI?.hasSelection?.()) {
            const d = window.rtaDecalsAPI;
            const keep = d.getSelectedIds();
            capturePreIsolate();
            const sceneApi = window.rtaSceneAPI;
            if (sceneApi?.current) await sceneApi.hideAll({ persist: false, resetListView: true });
            const n = d.isolate(keep);
            sceneApi?.refreshLayerWindow?.();
            printCmd(`Isolated ${n} selected decal(s) (run "unisolate" or "isolate exit" to restore).`, 'ok');
            return;
          }
          const api = requireScene();
          if (sub === 'selected' || sub === 'sel' || !sub) {
            const ctx = getSelectedContext();
            if (!ctx.ids.length) throw new Error('Select one or more objects first to isolate.');
            const keepIds = [...ctx.ids];
            const layerIds = keepIds.filter(id => !id.startsWith('foliage:'));
            const foliageIds = keepIds.filter(id => id.startsWith('foliage:')).map(id => id.slice(8));
            capturePreIsolate();
            await api.hideAll({ persist: false, resetListView: true });
            window.rtaDecalsAPI?.setAllVisible?.(false);
            const n = await api.setVisibilityFast(layerIds, true, foliageIds, { persist: false, resetListView: true });
            api.selectIds?.(keepIds);
            printCmd(`Isolated ${n} selected object(s) (run "unisolate" or "isolate exit" to restore).`, 'ok');
            return;
          }
          if (sub === 'type') {
            const t = resolveTypeArg(rest);
            if (t === 'decal') {
              const d = requireDecals();
              capturePreIsolate();
              await api.hideAll({ persist: false, resetListView: true });
              const n = d.setAllVisible(true);
              api.refreshLayerWindow?.();
              printCmd(`Isolated 3D decals (${n} decal(s) visible; run "unisolate" or "isolate exit" to restore).`, 'ok');
              return;
            }
            const m = api.matchLayersByType?.(t);
            if (m && !(m.layerIds.length + m.foliageIds.length)) {
              throw new Error(`No ${api.roleNames?.[t] || t} objects found to isolate.`);
            }
            capturePreIsolate();
            await api.hideAll({ persist: false, resetListView: true });
            window.rtaDecalsAPI?.setAllVisible?.(false);
            const n = await api.setTypeVisibility(t, true, { persist: false, resetListView: true });
            printCmd(`Isolated ${n} ${api.roleNames?.[t] || t} object(s) (run "unisolate" or "isolate exit" to restore).`, 'ok');
            return;
          }
          if (sub === 'group') {
            if (!rest) throw new Error('Specify a group name (e.g. isolate group main_building).');
            const m = api.matchLayersByGroup?.(rest);
            if (m && !(m.layerIds.length + m.foliageIds.length)) {
              throw new Error(`No objects found in group "${rest}" to isolate.`);
            }
            capturePreIsolate();
            await api.hideAll({ persist: false, resetListView: true });
            window.rtaDecalsAPI?.setAllVisible?.(false);
            const n = await api.setGroupVisibility(rest, true, { persist: false, resetListView: true });
            printCmd(`Isolated ${n} object(s) in group "${rest}" (run "unisolate" or "isolate exit" to restore).`, 'ok');
            return;
          }
          throw new Error('Use: isolate type <type>, isolate group <group>, isolate selected, isolate decals, or isolate exit (unisolate).');
        }

        // --- Delete ---
        if (verb === 'delete' || verb === 'remove' || verb === 'del') {
          if (sub === 'decals' || sub === 'decal') {
            const d = requireDecals();
            const n = d.deleteAll();
            printCmd(n ? `Deleted all ${n} decal(s) (undoable via Ctrl+Z).` : 'No decals found to delete.', n ? 'warn' : '');
            return;
          }
          const api = requireScene();
          if (sub === 'type') {
            const t = resolveTypeArg(rest);
            if (t === 'decal') {
              const d = requireDecals();
              const n = d.deleteAll();
              printCmd(n ? `Deleted all ${n} decal(s) (undoable via Ctrl+Z).` : 'No decals found to delete.', n ? 'warn' : '');
              return;
            }
            const n = await api.deleteByType(t);
            printCmd(n ? `Deleted ${n} ${api.roleNames?.[t] || t} object(s) (in session trash — run "undo" or Ctrl+Z to restore).` : `No ${t} objects found to delete.`, n ? 'warn' : '');
            return;
          }
          if (sub === 'group') {
            if (!rest) throw new Error('Specify a group name (e.g. delete group cars).');
            const n = await api.deleteByGroup(rest);
            printCmd(n ? `Deleted ${n} object(s) in group "${rest}" (in session trash — run "undo" or Ctrl+Z to restore).` : `No objects found in group "${rest}".`, n ? 'warn' : '');
            return;
          }
          throw new Error('Use: delete type <type>, delete group <group>, or delete decals.');
        }

        // --- frame cost view ---
        if (verb === 'fps' && sub === 'heat') {
          const H = window.rta3DHeat, arg = (parts[2] || '').toLowerCase();
          if (!H) throw new Error('3D viewport is not initialized yet (open the 3D tab first).');
          if (arg && !['on', 'off', 'parts', 'objects', 'measure', 'report'].includes(arg)) throw new Error('Use: fps heat, fps heat on, fps heat off, fps heat parts, fps heat measure, or fps heat report.');
          if (arg === 'report') {
            const rep = H.lastReport();
            if (!rep) throw new Error('No report yet: turn the frame cost view on (fps heat), move around or play, then turn it off.');
            H.download(); printCmd(`Downloading ${rep.name}.`, 'ok'); return;
          }
          const on = H.set(arg === 'off' ? false : arg ? true : undefined, { parts: arg === 'parts' ? true : arg === 'objects' || arg === 'on' ? false : undefined, measure: arg === 'measure' });
          if (!on) { const rep = H.lastReport(); printCmd(rep ? `Frame cost view off. Report ready: ${rep.name} — Download is in the 3D view (or "fps heat report").` : 'Frame cost view off.', 'ok'); return; }
          printCmd(`Frame cost view on${H.parts ? ' (each part)' : ''}: green is cheap, red is heavy. Point at an object (or aim at it in Play) to see its cost. "fps heat off" turns it off.`, 'ok');
          const r = await Promise.race([H.measured(), new Promise(res => setTimeout(() => res(null), 8000))]);
          if (!r) return;
          printCmd(`Scene ≈ ${r.frameMs.toFixed(1)} ms a frame (≈ ${Math.round(r.fps)} fps while moving, estimated). Heaviest:`, 'info');
          for (const o of r.objects.slice(0, 5)) printCmd(`  ${o.name.padEnd(32).slice(0, 32)} ${o.ms.toFixed(2).padStart(6)} ms  −${o.fps.toFixed(1)} fps  ${Math.round(o.share * 100)}%  ${(o.tris / 1e3).toFixed(0)}k tris  ${o.draws} draws`, '');
          return;
        }

        // --- FPS counter ---
        if (verb === 'fps' && sub === 'probe') {
          if (typeof window.rta3DProbe !== 'function') throw new Error('3D viewport is not initialized yet (open the 3D tab first).');
          printCmd('Probing: the view orbits for about 20 s, do not touch it…', 'warn');
          let base = 0;
          const out = await window.rta3DProbe((r, rows) => {
            if (rows.length === 2) base = r.ms;
            const diff = rows.length > 2 && base ? `  (${r.ms <= base ? '−' : '+'}${Math.abs(base - r.ms).toFixed(1)} ms)` : '';
            printCmd(`${r.name.padEnd(38)} ${String(Math.round(1000 / r.ms)).padStart(3)} fps  ${r.ms.toFixed(1).padStart(5)} ms  JS ${r.cpu.toFixed(1)} ms  ${r.calls} draws  ${(r.tris / 1e6).toFixed(2)} M tris${diff}`, '');
          });
          const rows = out.rows, full = rows[1], half = rows.find(r => r.name.includes('at half'));
          printCmd(`Graphics: ${out.gpu} · ${out.width}×${out.height} px (pixel ratio ${out.pixelRatio}) · ${out.programs} shaders`, '');
          const tips = [];
          if (/swiftshader|llvmpipe|software|basic render/i.test(out.gpu)) tips.push('The browser draws without the graphics card: turn on "Use graphics acceleration" in the browser settings and restart it.');
          const savers = rows.slice(2).filter(r => !r.name.includes('all of')).map(r => ({ name: r.name.trim(), save: full.ms - r.ms })).sort((a, b) => b.save - a.save);
          if (savers[0] && savers[0].save > full.ms * 0.1) tips.push(`Biggest cost: ${savers[0].name.replace(/^without |^at /, '')} (${savers[0].save.toFixed(1)} ms of ${full.ms.toFixed(1)} ms a frame).`);
          if (full.cpu > full.ms * 0.6) tips.push(`The processor is the limit: ${full.cpu.toFixed(1)} ms of JavaScript and ${full.calls} draw calls a frame.`);
          else if (half && half.ms < full.ms * 0.7) tips.push('The number of pixels is the limit (the graphics card fills them slowly).');
          else if (half) tips.push(`Resolution is not the limit: the time goes to the objects drawn (${full.calls} draw calls, ${(full.tris / 1e6).toFixed(2)} M triangles a frame).`);
          tips.forEach(t => printCmd(t, 'ok'));
          const sc = out.scene, M = v => (v / 1e6).toFixed(2) + ' M';
          if (sc) {
            printCmd(`Scene: ${sc.meshes} visible meshes · ${sc.materials} materials (about ${sc.kinds} kinds) · ${M(sc.plainTris)} tris in plain meshes (${M(sc.meshletTris)} big enough for meshlets) · ${M(sc.instTris)} tris in instanced copies`, '');
            if (sc.looks) printCmd(`  ${sc.looks.materials} materials are ${sc.looks.looks} different looks · look-alike materials drawn together: ${window.rta3DMaterials?.merge === false ? 'off' : 'on'} (console: materials merge on / off)`, '');
            if (sc.batch?.built) printCmd(`Drawn together while moving: ${sc.batch.members} objects in ${sc.batch.built} batches (one call each)${sc.batch.queued ? ` · ${sc.batch.queued} still being prepared` : ''}`, '');
            else {
              const w = sc.batchWhy || {};
              const parts = Object.entries(w).filter(([k, n]) => k !== 'off' && n).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n} ${k}`).join(' · ');
              printCmd(w.off ? 'Drawn together while moving: off (tick View → "Draw look-alike materials together" or type materials merge on; also off in a meshlet debug view).'
                : `Drawn together while moving: nothing yet${w.joinable ? ' (hold the camera still for a moment so the groups can be built)' : ''}.`, 'warn');
              if (parts) printCmd(`  Meshes by whether they can be drawn together: ${parts}`, '');
            }
            const ml = window.rtaMeshletController;
            if (ml?.getSettings?.().enabled) {
              const m = ml.getStats();
              const building = m.buildTotal && m.buildDone < m.buildTotal ? ` · still building ${m.buildDone}/${m.buildTotal}` : '';
              printCmd(`Meshlets: ${m.meshletizedMeshes || 0} meshes · drawing ${M(m.drawnTris || 0)} of ${M(m.fullTris || 0)} tris · last cut ${(m.lastCutMs || 0).toFixed(1)} ms${building}`, building || !(m.drawnTris < m.fullTris * 0.9) ? 'warn' : '');
            }
            if (sc.heavy) {
              const why = Object.entries(sc.heavy.why || {}).map(([k, n]) => `${n} ${k === 'thin parts' ? 'kept whole (thin parts)' : k === 'no simpler' ? 'cannot get simpler' : k}`).join(' · ');
              printCmd(`Simplified far detail: ${sc.heavy.ready}/${sc.heavy.heavy} heavy meshes ready${sc.heavy.queued ? ` · ${sc.heavy.queued} still being prepared` : ''}${why ? ' · ' + why : ''}${sc.heavy.failed ? ' · ' + sc.heavy.failed : ''}`, '');
            }
            sc.top.forEach(h => printCmd(`  ${M(h.tris).padStart(9)} tris  ${h.name}  (${h.meshes} mesh${h.meshes === 1 ? '' : 'es'}${h.copies > h.meshes ? `, ${h.copies} copies` : ''})`, ''));
          }
          return;
        }
        if (verb === 'frame') {
          const V = window.rta3DView;
          if (!V?.frameSelection) throw new Error('3D viewport is not initialized yet (open the 3D tab first).');
          const r = V.frameSelection();
          if (!r) throw new Error('The 3D camera cannot move now (open the 3D tab, and leave a walk, a photo or an export first).');
          printCmd(r === 'selection' ? 'Framed the selection.' : 'Nothing is selected: framed the whole scene.', 'ok');
          return;
        }

        if (verb === 'fps') {
          if (sub && !['on', 'off', 'show', 'hide', 'toggle'].includes(sub)) throw new Error('Use: fps, fps on, fps off, fps probe, or fps heat.');
          if (typeof window.rta3DFps !== 'function') throw new Error('3D viewport is not initialized yet (open the 3D tab first).');
          const on = window.rta3DFps(sub === 'on' || sub === 'show' ? true : sub === 'off' || sub === 'hide' ? false : undefined);
          printCmd(on ? 'FPS counter shown in the 3D viewport (top right).' : 'FPS counter hidden.', 'ok');
          return;
        }

        if (verb === 'occlusion' && sub === 'sun') {
          const sub2 = (parts[2] || '').toLowerCase();
          if (sub2 && !['on', 'off'].includes(sub2)) throw new Error('Use: occlusion sun, occlusion sun on, or occlusion sun off.');
          const O = window.rta3DOcclusion;
          if (!O) throw new Error('3D viewport is not initialized yet (open the 3D tab first).');
          if (sub2) O.sun.set(sub2 === 'on');
          const s = O.stats(), sun = s.sun || {};
          printCmd(`Skip shadows the sun can't reach: ${O.sun.on ? 'on' : 'off'}${s.supported === false ? ' (this graphics card cannot: WebGL 2 is needed)' : ''}.`, 'ok');
          if (O.sun.on) printCmd(sun.pictures ? `  Left out of the sun's shadow pictures now: ${(sun.leftOut || []).join(' / ')} (nearest / middle / farthest); ${sun.leftOutLastRedraw || 0} in the last redraw.` : '  Nothing yet: it works while the view moves, by day with shadows on.', 'info');
          return;
        }
        if (verb === 'occlusion') {
          if (sub && !['on', 'off'].includes(sub)) throw new Error('Use: occlusion, occlusion on, occlusion off, or occlusion sun [on|off].');
          const O = window.rta3DOcclusion;
          if (!O) throw new Error('3D viewport is not initialized yet (open the 3D tab first).');
          if (sub) O.set(sub === 'on');
          const s = O.stats();
          printCmd(`Skip objects hidden behind walls: ${O.on ? 'on' : 'off'}${s.supported === false ? ' (this graphics card cannot: WebGL 2 is needed)' : ''}.`, 'ok');
          if (O.on) printCmd(`  Watching ${s.candidates} heavy objects; in the last moving frame ${s.tested} could be tested and ${s.hidden} were skipped (move the view to see it work).`, 'info');
          return;
        }
        if (verb === 'materials' || verb === 'material') {
          const sub2 = (parts[2] || '').toLowerCase();
          if (sub !== 'merge' || (sub2 && !['on', 'off'].includes(sub2))) throw new Error('Use: materials merge, materials merge on, or materials merge off.');
          const M = window.rta3DMaterials;
          if (!M) throw new Error('3D viewport is not initialized yet (open the 3D tab first).');
          if (sub2) M.setMerge(sub2 === 'on');
          const r = M.report();
          printCmd(`Look-alike materials drawn together: ${M.merge ? 'on' : 'off'}${sub2 ? ' (objects regroup while the camera is still)' : ''}.`, 'ok');
          if (r) {
            printCmd(`${r.materials} materials in view, ${r.looks} different looks${r.comparingPictures ? ` (still comparing ${r.comparingPictures} pictures; run it again in a moment)` : ''}.`, 'info');
            printCmd(`${r.members} objects drawn together in ${r.built} batches${r.queued ? `, ${r.queued} groups still to build` : ''}.`, 'info');
            const list = o => Object.entries(o || {}).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n} ${k}`).join(' · ');
            if (r.comparable < r.materials) printCmd(`  ${r.materials - r.comparable} materials cannot be compared: ${[list(r.notPlain), list(r.blockers) && 'setting ' + list(r.blockers)].filter(Boolean).join(' · ')}`, '');
            if (r.looks > 1 && r.apart?.length) printCmd(`  What keeps materials apart (looks left if it were the same): ${r.apart.map(a => `${a.name} → ${a.looks}`).join(' · ')}`, '');
            if (!r.built && r.why) {
              const w = list(Object.fromEntries(Object.entries(r.why).filter(([k]) => k !== 'off')));
              printCmd(r.why.off ? '  Drawing together is off right now ("Draw look-alike materials together" is unticked, or a meshlet debug view, a capture or export is on).' : `  Meshes by whether they can be drawn together: ${w || 'none visible'}`, 'warn');
            }
          }
          return;
        }

        // --- Quality ---
        if (verb === 'quality') {
          const q = sub || 'medium';
          if (!['low', 'medium', 'med', 'max', 'high', 'maximum'].includes(q)) {
            throw new Error('Use: quality low, quality medium, or quality max.');
          }
          const norm = q === 'med' ? 'medium' : (q === 'high' || q === 'maximum' ? 'max' : q);
          const res = window.set3DViewportQuality?.(norm);
          if (!res) throw new Error('3D viewport is not initialized yet.');
          printCmd(`3D viewport quality set to ${res.level.toUpperCase()} (pixelRatio ${res.pixelRatio.toFixed(2)}×, shadows ${res.shadows ? 'ON' : 'OFF'}, relief ${Math.round(res.relief * 100)}%).`, 'ok');
          return;
        }

        // --- Meshlet LOD ---
        if (verb === 'meshlet' || verb === 'meshlets') {
          const mc = window.rtaMeshletController;
          if (!mc) throw new Error('Meshlet controller is not initialized yet (open the 3D tab first).');
          const args = parts.slice(2);
          const fmtStatus = () => {
            const st = mc.getStats();
            const s = st.settings;
            const savedPct = st.fullTris > 0 ? Math.max(0, Math.round((1 - st.drawnTris / st.fullTris) * 100)) : 0;
            return [
              `Meshlets: ${s.enabled ? 'ON' : 'OFF'} | threshold >= ${s.minTriangles.toLocaleString()} tris | cluster ${s.clusterTriangles} tris | levels ${s.maxLevels}`,
              `Error: ${s.errorMovingPx} px moving / ${s.errorStillPx} px still | cull: frustum=${s.frustumCull ? 'ON' : 'OFF'}, cone=${s.coneCull ? 'ON' : 'OFF'} | step: ${s.updateMoveM} m / ${s.updateTurnDeg}°`,
              `Scene: ${st.meshletizedMeshes}/${st.meshesTotal} meshes meshletized | ${st.activeClusters}/${st.totalClusters} active clusters (${st.culledClusters} culled) | ${st.drawnTris.toLocaleString()}/${st.fullTris.toLocaleString()} tris (-${savedPct}%) | cut ${st.lastCutMs} ms`,
            ];
          };

          if (!sub || sub === 'status' || sub === 'stats') {
            for (const line of fmtStatus()) printCmd(line, 'ok');
            return;
          }
          if (sub === 'on' || sub === 'enable') {
            mc.setSettings({ enabled: true });
            const st = mc.getStats();
            printCmd(`Meshlet LOD enabled (threshold >= ${st.settings.minTriangles.toLocaleString()} tris).`, 'ok');
            return;
          }
          if (sub === 'off' || sub === 'disable') {
            mc.setSettings({ enabled: false });
            printCmd('Meshlet LOD disabled — original full-resolution geometry restored.', 'warn');
            return;
          }
          if (sub === 'threshold') {
            const val = Number(args[0]);
            if (!Number.isFinite(val) || val < 0) throw new Error('Use: meshlet threshold <tris> (e.g. meshlet threshold 15000).');
            const s = mc.setSettings({ minTriangles: val });
            printCmd(`Meshlet triangle threshold set to ${s.minTriangles.toLocaleString()} tris; rebuilding eligible meshes.`, 'ok');
            return;
          }
          if (sub === 'size') {
            const val = Number(args[0]);
            if (!Number.isFinite(val) || val < 16 || val > 1024) throw new Error('Use: meshlet size <16..1024> (e.g. meshlet size 96).');
            const s = mc.setSettings({ clusterTriangles: val });
            printCmd(`Meshlet cluster size set to ${s.clusterTriangles} triangles; rebuilding DAGs.`, 'ok');
            return;
          }
          if (sub === 'error') {
            const mov = Number(args[0]);
            if (!Number.isFinite(mov) || mov <= 0) throw new Error('Use: meshlet error <movingPx> [stillPx] (e.g. meshlet error 1.5 1.0).');
            const stl = args[1] != null ? Number(args[1]) : Math.max(0.1, mov * 0.67);
            if (!Number.isFinite(stl) || stl <= 0) throw new Error('Invalid stillPx value.');
            const s = mc.setSettings({ errorMovingPx: mov, errorStillPx: stl });
            printCmd(`Meshlet screen error set to ${s.errorMovingPx} px (moving) / ${s.errorStillPx} px (still).`, 'ok');
            return;
          }
          if (sub === 'cull') {
            const target = (args[0] || '').toLowerCase();
            const flag = (args[1] || '').toLowerCase();
            const onOff = flag === 'off' || flag === 'false' || flag === '0' ? false : true;
            if (target === 'both' || target === 'all') {
              mc.setSettings({ frustumCull: onOff, coneCull: onOff });
            } else if (target === 'none' || target === 'off') {
              mc.setSettings({ frustumCull: false, coneCull: false });
            } else if (target === 'frustum') {
              mc.setSettings({ frustumCull: onOff });
            } else if (target === 'cone' || target === 'backface') {
              mc.setSettings({ coneCull: onOff });
            } else {
              throw new Error('Use: meshlet cull <frustum|cone|both|none> [on|off].');
            }
            const s = mc.getSettings();
            printCmd(`Meshlet culling: frustum=${s.frustumCull ? 'ON' : 'OFF'}, cone=${s.coneCull ? 'ON' : 'OFF'}.`, 'ok');
            return;
          }
          if (sub === 'update') {
            const mv = Number(args[0]);
            if (!Number.isFinite(mv) || mv < 0) throw new Error('Use: meshlet update <moveM> [turnDeg] (e.g. meshlet update 0.5 1.0).');
            const tr = args[1] != null ? Number(args[1]) : mc.getSettings().updateTurnDeg;
            if (!Number.isFinite(tr) || tr < 0) throw new Error('Invalid turnDeg value.');
            const s = mc.setSettings({ updateMoveM: mv, updateTurnDeg: tr });
            printCmd(`Meshlet camera update thresholds: ${s.updateMoveM} m move / ${s.updateTurnDeg}° turn.`, 'ok');
            return;
          }
          if (sub === 'levels') {
            const lvl = Number(args[0]);
            if (!Number.isFinite(lvl) || lvl < 1 || lvl > 6) throw new Error('Use: meshlet levels <1..6>.');
            const s = mc.setSettings({ maxLevels: lvl });
            printCmd(`Meshlet DAG max levels set to ${s.maxLevels}; rebuilding DAGs.`, 'ok');
            return;
          }
          if (sub === 'preset') {
            const pName = (args[0] || '').toLowerCase();
            const s = mc.applyPreset(pName);
            if (!s) throw new Error(`Unknown preset "${args[0] || ''}". Use: ${mc.presets.join(', ')}.`);
            printCmd(`Applied meshlet preset "${pName}" (threshold ${s.minTriangles.toLocaleString()} tris, cluster ${s.clusterTriangles}, error ${s.errorMovingPx}/${s.errorStillPx} px).`, 'ok');
            return;
          }
          if (sub === 'view' || sub === 'debug' || sub === 'clusters' || sub === 'triangles' || sub === 'tris' || sub === 'wireframe') {
            const rawMode = (sub === 'view' || sub === 'debug') ? (args[0] || '').toLowerCase() : sub;
            const mode = ['clusters', 'cluster'].includes(rawMode) ? 'clusters'
              : ['triangles', 'triangle', 'tris', 'tri', 'wireframe', 'wire'].includes(rawMode) ? 'triangles'
              : ['off', 'none', 'normal', 'pbr'].includes(rawMode) ? 'off' : null;
            if (!mode) throw new Error('Use: meshlet view <off|clusters|triangles>.');
            const patch = mode === 'off' ? { debugView: 'off' } : { enabled: true, debugView: mode };
            const s = mc.setSettings(patch);
            printCmd(`Meshlet visualization set to ${s.debugView.toUpperCase()}${mode !== 'off' ? ' (all scene meshes)' : ''}.`, 'ok');
            return;
          }
          if (sub === 'rebuild') {
            const st = await mc.build(undefined, { force: true });
            printCmd(`Rebuilt meshlets: ${st.meshletizedMeshes} meshes, ${st.totalClusters} clusters.`, 'ok');
            return;
          }
          if (sub === 'reset') {
            const s = mc.reset();
            printCmd(`Meshlet settings reset to RTX 2070 Super defaults (threshold ${s.minTriangles.toLocaleString()} tris, cluster ${s.clusterTriangles}, error ${s.errorMovingPx}/${s.errorStillPx} px).`, 'ok');
            return;
          }
          throw new Error('Unknown meshlet subcommand. Try: meshlet status, meshlet on|off, meshlet threshold <tris>, meshlet size <tris>, meshlet error <mov> [still], meshlet cull <frustum|cone|both|none> [on|off], meshlet update <m> [deg], meshlet levels <1..6>, meshlet preset <name>, meshlet rebuild, meshlet reset.');
        }

        // --- Update view ---
        if (verb === 'update' && (!sub || sub === 'view' || sub === '3d')) {
          const msg = await window.trigger3DUpdateView?.();
          printCmd(msg || 'Updated 3D view.', 'ok');
          return;
        }

        // --- Selection ---
        if (verb === 'select') {
          if (sub === 'decals' || sub === 'decal') {
            const d = requireDecals();
            const n = d.selectAll();
            printCmd(`Selected all ${n} decal(s).`, 'ok');
            return;
          }
          const api = requireScene();
          if (sub === 'all') {
            const n = api.selectAll();
            printCmd(`Selected all ${n} object(s).`, 'ok');
            return;
          }
          if (sub === 'none' || sub === 'clear' || sub === 'deselect') {
            api.clearSelection();
            printCmd('Cleared selection.', 'ok');
            return;
          }
          if (sub === 'invert') {
            const n = api.invertSelection();
            printCmd(`Inverted selection (${n} object(s) selected).`, 'ok');
            return;
          }
          if (sub === 'type') {
            const t = resolveTypeArg(rest);
            if (t === 'decal') {
              const d = requireDecals();
              const n = d.selectAll();
              printCmd(`Selected all ${n} decal(s).`, 'ok');
              return;
            }
            const n = api.selectByType(t);
            printCmd(`Selected ${n} ${api.roleNames?.[t] || t} object(s).`, 'ok');
            return;
          }
          if (sub === 'group') {
            if (!rest) throw new Error('Specify a group name (e.g. select group street).');
            const n = api.selectByGroup(rest);
            printCmd(`Selected ${n} object(s) in group "${rest}".`, 'ok');
            return;
          }
          throw new Error('Use: select all | none | invert | type <type> | group <group> | decals.');
        }

        // --- Camera Focus & Search ---
        if (verb === 'find' || verb === 'search' || verb === 'goto' || verb === 'locate') {
          const api = requireScene();
          const query = parts.slice(1).join(' ').trim().replace(/^["']|["']$/g, '').trim();
          if (!query) {
            throw new Error('Specify an object name to search (e.g. find Main_Tower).');
          }
          const needle = query.toLowerCase();
          const allObjs = getSceneObjects();
          // Prefer exact case-insensitive match(es); otherwise return all substring matches (prefix matches first)
          let matches = allObjs.filter(o => o.name.toLowerCase() === needle);
          if (!matches.length) {
            matches = allObjs
              .filter(o => o.name.toLowerCase().includes(needle))
              .sort((a, b) => {
                const aPre = a.name.toLowerCase().startsWith(needle) ? 0 : 1;
                const bPre = b.name.toLowerCase().startsWith(needle) ? 0 : 1;
                return aPre - bPre || a.name.localeCompare(b.name);
              });
          }
          if (!matches.length) {
            throw new Error(`No object found matching "${query}".`);
          }
          const matchedIds = matches.map(m => m.id);
          api.selectIds?.(matchedIds);
          // Switch to 3D tab if another tab is currently active so the user sees the zoomed object immediately
          const tab3d = $('.tab[data-tab="view3d"]');
          const switchedTab = !!(tab3d && tab3d.getAttribute('aria-selected') !== 'true');
          if (switchedTab) tab3d.click();
          const doZoom = () => window.focus3DCameraView?.('zoom', matchedIds);
          const zoomed = doZoom();
          if (switchedTab) {
            requestAnimationFrame(() => { doZoom(); });
          }
          const hiddenCount = matches.filter(m => !m.visible).length;
          const hiddenNote = hiddenCount === matches.length
            ? ' (currently hidden — run "show all" to reveal)'
            : (hiddenCount > 0 ? ` (${hiddenCount} hidden)` : '');
          if (matches.length === 1) {
            const m = matches[0];
            const meta = [m.roleLabel, m.groupLabel].filter(Boolean).join(' · ');
            printCmd(`Found & zoomed to "${m.name}" (${meta})${hiddenNote}.`, zoomed || switchedTab ? 'ok' : 'warn');
          } else {
            const previewNames = matches.slice(0, 5).map(m => m.name).join(', ') + (matches.length > 5 ? `, +${matches.length - 5} more` : '');
            printCmd(`Found & zoomed to ${matches.length} object(s) matching "${query}": ${previewNames}${hiddenNote}.`, zoomed || switchedTab ? 'ok' : 'warn');
          }
          return;
        }
        if (verb === 'focus' || verb === 'cam' || verb === 'camera') {
          const target = sub || 'main';
          const allowed = ['top', 'left', 'right', 'front', 'main', 'selected', 'all'];
          if (!allowed.includes(target)) {
            throw new Error(`Unknown focus view "${target}". Use: ${allowed.join(', ')}.`);
          }
          const api = window.rtaSceneAPI;
          const selIds = ['top', 'left', 'right', 'front'].includes(target)
            ? (api?.selectedIds?.length ? api.selectedIds : (api?.selected ? [api.selected] : null))
            : null;
          const ok = window.focus3DCameraView?.(target, selIds);
          if (!ok) throw new Error('No 3D scene loaded to focus.');
          printCmd(`Camera focused: ${target.toUpperCase()} view${selIds?.length ? ` (${selIds.length} selected)` : target === 'all' ? ' (whole scene)' : ' (Main Building)'}.`, 'ok');
          return;
        }

        // --- Transform & Editor ---
        if (verb === 'settype' || verb === 'changetype' || (verb === 'type' && sub)) {
          const api = requireScene();
          const ctx = getSelectedContext();
          if (!ctx.ids.length) {
            throw new Error('Select one or more objects first — settype only works on selected objects.');
          }
          if (!ctx.hasNonFoliage) {
            throw new Error('Selected item(s) are Foliage scatter layers whose type cannot be changed. Select scene object(s) instead.');
          }
          const targetArg = parts.slice(1).join(' ').trim();
          const newType = resolveTypeArg(targetArg, { allowDecal: false });
          const res = await api.changeSelectedType(newType);
          if (!res?.count) {
            throw new Error('No selected object could change type.');
          }
          const typeLabel = api.roleNames?.[res.role] || res.role;
          const grpLabel = api.groupLabel?.(res.role, res.group) || res.group;
          printCmd(`Changed type of ${res.count} selected object(s) → ${typeLabel} (group: ${grpLabel}).`, 'ok');
          return;
        }
        if (verb === 'setgroup' || verb === 'changegroup' || verb === 'moveto' || verb === 'move') {
          const api = requireScene();
          const ctx = getSelectedContext();
          if (!ctx.ids.length) {
            throw new Error('Select one or more objects first — setgroup only works on selected objects.');
          }
          const rawGroup = parts.slice(1).join(' ').trim();
          if (!rawGroup) {
            const opts = ctx.validGroups.map(g => g.id).join(', ');
            throw new Error(`Specify target group for the selected type (${opts || 'none'}).`);
          }
          const normKey = rawGroup.toLowerCase().replace(/[\s-]+/g, '_');
          const matched = ctx.validGroups.find(g => g.id === normKey || g.label.toLowerCase() === rawGroup.toLowerCase());
          if (!matched) {
            const opts = ctx.validGroups.map(g => g.id).join(', ');
            const typeNames = ctx.roles.map(r => ctx.roleLabels[r] || r).join(' / ');
            throw new Error(`Group "${rawGroup}" is not in ${typeNames}. Valid groups: ${opts}.`);
          }
          const n = await api.moveSelectedToGroup(matched.id);
          printCmd(n ? `Changed group of ${n} selected object(s) → ${matched.label} (${matched.id}, type unchanged).` : `No selected object matched group "${matched.id}".`, n ? 'ok' : 'warn');
          return;
        }
        if (verb === 'rename' || verb === 'renamer' || verb === 'batchrename') {
          requireScene();
          if (typeof window.openBatchRenamer !== 'function') {
            throw new Error('Batch Renamer module is not loaded.');
          }
          const initialMode = sub === 'search' ? 'search' : null;
          window.openBatchRenamer(initialMode);
          const ctx = getSelectedContext();
          printCmd(
            ctx.ids.length && initialMode !== 'search'
              ? `Opened Batch Renamer window (${ctx.ids.length} selected object(s) loaded).`
              : 'Opened Batch Renamer window (Search & Pick mode).',
            'ok'
          );
          return;
        }
        if (verb === 'duplicate' || verb === 'dup') {
          const api = requireScene();
          const n = await api.duplicateSelected();
          printCmd(n ? `Duplicated ${n} selected object(s).` : 'No object selected to duplicate.', n ? 'ok' : 'warn');
          return;
        }
        if (verb === 'mirror') {
          const api = requireScene();
          const ax = sub || 'x';
          if (!['x', 'z', '180'].includes(ax)) throw new Error('Use: mirror x, mirror z, or mirror 180.');
          const n = await api.mirrorSelected(ax);
          printCmd(n ? `Mirrored ${n} selected object(s) (${ax.toUpperCase()}).` : 'No object selected to mirror.', n ? 'ok' : 'warn');
          return;
        }
        if (verb === 'edit') {
          const api = requireScene();
          const ok = api.openEditorForSelected('edit');
          printCmd(ok ? 'Opened Object Editor → Edit mode.' : 'Select a scene object first.', ok ? 'ok' : 'warn');
          return;
        }
        if (verb === 'materials' || verb === 'material' || verb === 'mat') {
          const api = requireScene();
          const ok = api.openEditorForSelected('materials');
          printCmd(ok ? 'Opened Object Editor → Material editor.' : 'Select a scene object first.', ok ? 'ok' : 'warn');
          return;
        }

        // --- Undo ---
        if (verb === 'undo') {
          const api = requireScene();
          if (api.deletedCount > 0) {
            await api.restoreLastDeleted();
            printCmd('Restored last deleted object(s) from session trash.', 'ok');
          } else {
            printCmd('Nothing in session trash to undo.', 'warn');
          }
          return;
        }

        // --- Stats ---
        if (verb === 'stats' || verb === 'info') {
          const api = window.rtaSceneAPI;
          const layers = api?.layers || [];
          const fol = api?.foliage || [];
          const vis = layers.filter(l => l.visible !== false).length;
          const hid = layers.length - vis;
          const byType = {};
          for (const l of layers) {
            const t = api?.normType?.(l.role) || l.role || 'asset';
            byType[t] = (byType[t] || 0) + 1;
          }
          if (fol.length) byType.foliage = (byType.foliage || 0) + fol.length;
          const summary = Object.entries(byType).map(([k, v]) => `${k}: ${v}`).join(' · ') || 'none';
          const dSt = window.rtaDecalsAPI?.getStats?.();
          const decTxt = dSt ? ` · Decals: ${dSt.total} (${dSt.visible} visible)` : '';
          const q = (window.__rta3DQuality || 'medium').toUpperCase();
          printCmd(`Objects: ${layers.length} (${vis} visible, ${hid} hidden) · Foliage: ${fol.length}${decTxt} · Types: ${summary} · Quality: ${q} · Trash: ${api?.deletedCount || 0}`, 'hi', 'Stats');
          return;
        }

        // --- Cleanup ---
        if (verb === 'cleanup' || verb === 'clean') {
          const btn = $('#btnCleanup');
          if (btn) { btn.click(); printCmd('Opened Clean up disk space tool.', 'ok'); }
          else printCmd('Clean up button not found.', 'warn');
          return;
        }

        // --- Clear ---
        if (verb === 'clear' || verb === 'cls') {
          clearCmdLog();
          return;
        }

        // --- Help ---
        if (verb === 'help' || verb === '?' || verb === '!') {
          openHelpPopover();
          printCmd(`Opened command reference (${COMMANDS.length} commands available).`, 'hi');
          return;
        }

        throw new Error(`Unknown command "${line}". Press ! or type "help" to see all commands.`);
      } catch (err) {
        printCmd(err?.message || String(err), 'bad', 'Error');
      }
    }
    window.rtaRunConsoleCommand = executeCommand;

    // ---------- Input Events (live filter + Tab completion + history) ----------
    cmdInput.addEventListener('input', () => {
      renderDropdown(false);
    });
    cmdInput.addEventListener('focus', () => {
      if (cmdInput.value) renderDropdown(false);
    });
    cmdInput.addEventListener('keydown', e => {
      const ddOpen = cmdDropdown && !cmdDropdown.hidden && suggestions.length > 0;
      if (e.key === 'Tab') {
        e.preventDefault();
        if (!ddOpen) renderDropdown(true);
        applyCompletion(activeIdx, true);
        return;
      }
      if (e.key === 'ArrowDown') {
        if (ddOpen) {
          e.preventDefault();
          highlightOption(activeIdx + 1);
        } else if (history.length && historyIdx > 0) {
          e.preventDefault();
          historyIdx--;
          cmdInput.value = history[historyIdx] || '';
          updateGhost();
        } else if (historyIdx === 0) {
          e.preventDefault();
          historyIdx = -1;
          cmdInput.value = '';
          updateGhost();
        } else {
          e.preventDefault();
          renderDropdown(true);
        }
        return;
      }
      if (e.key === 'ArrowUp') {
        if (ddOpen) {
          e.preventDefault();
          highlightOption(activeIdx - 1);
        } else if (history.length) {
          e.preventDefault();
          historyIdx = Math.min(history.length - 1, historyIdx + 1);
          cmdInput.value = history[historyIdx] || '';
          updateGhost();
        }
        return;
      }
      if (e.key === 'Escape') {
        if (ddOpen) {
          e.preventDefault();
          hideDropdown();
        }
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        const text = cmdInput.value.trim();
        hideDropdown();
        cmdInput.value = '';
        updateGhost();
        if (text) executeCommand(text);
      }
    });

    document.addEventListener('pointerdown', e => {
      if (!cmdDropdown || cmdDropdown.hidden) return;
      if (cmdPane.contains(e.target)) return;
      hideDropdown();
    }, true);

    // ---------- "!" Floating Command Reference Hover Window ----------
    function closeHelpPopover() {
      if (helpPopEl) {
        helpPopEl.remove();
        helpPopEl = null;
      }
      helpBtn?.classList.remove('active');
    }

    function openHelpPopover() {
      ensureHelpStyles();
      if (helpPopEl) {
        closeHelpPopover();
        return;
      }
      const pop = document.createElement('div');
      pop.className = 'rta-cmd-help-pop';
      pop.setAttribute('role', 'dialog');
      pop.setAttribute('aria-label', 'Console commands reference');

      const hdr = document.createElement('div');
      hdr.className = 'rta-cmd-help-hdr';
      hdr.innerHTML = `<span class="rta-cmd-help-title"><span class="rta-cmd-help-badge">!</span>Console Commands</span>`;
      const search = document.createElement('input');
      search.type = 'search';
      search.className = 'rta-cmd-help-search';
      search.placeholder = 'Filter commands…';
      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'rta-cmd-help-close';
      closeBtn.textContent = '×';
      closeBtn.title = 'Close (Esc)';
      closeBtn.onclick = closeHelpPopover;
      hdr.append(search, closeBtn);

      const body = document.createElement('div');
      body.className = 'rta-cmd-help-body';

      const foot = document.createElement('div');
      foot.className = 'rta-cmd-help-foot';
      foot.innerHTML = `<span>Click any command to insert it into the <b>Command</b> tab</span><span><b>Tab</b> autocomplete · <b>↑/↓</b> navigate · <b>Enter</b> run</span>`;

      function renderBody(q = '') {
        const needle = String(q || '').trim().toLowerCase();
        body.replaceChildren();
        const grouped = new Map();
        for (const c of COMMANDS) {
          if (needle && !c.syntax.toLowerCase().includes(needle) && !c.desc.toLowerCase().includes(needle) && !c.category.toLowerCase().includes(needle)) {
            continue;
          }
          if (!grouped.has(c.category)) grouped.set(c.category, []);
          grouped.get(c.category).push(c);
        }
        if (!grouped.size) {
          const empty = document.createElement('div');
          empty.style.cssText = 'color:#94a3b8;font-size:12px;padding:10px 4px;';
          empty.textContent = `No commands matching "${q}".`;
          body.appendChild(empty);
          return;
        }
        for (const [cat, list] of grouped) {
          const sec = document.createElement('div');
          const h = document.createElement('div');
          h.className = 'rta-cmd-help-cat';
          h.textContent = cat;
          const tbl = document.createElement('table');
          tbl.className = 'rta-cmd-help-table';
          for (const c of list) {
            const tr = document.createElement('tr');
            const td1 = document.createElement('td');
            td1.className = 'rta-cmd-help-code';
            td1.textContent = c.syntax;
            const td2 = document.createElement('td');
            td2.className = 'rta-cmd-help-desc';
            td2.textContent = c.desc;
            tr.append(td1, td2);
            tr.onclick = () => {
              closeHelpPopover();
              switchConsoleTab('command');
              cmdInput.value = c.argType ? c.cmd + ' ' : c.cmd;
              cmdInput.focus();
              renderDropdown(true);
            };
            tbl.appendChild(tr);
          }
          sec.append(h, tbl);
          body.appendChild(sec);
        }
      }

      search.addEventListener('input', () => renderBody(search.value));
      renderBody('');
      pop.append(hdr, body, foot);
      document.body.appendChild(pop);

      // Anchor smoothly above the "!" button (clamped within viewport)
      const br = helpBtn?.getBoundingClientRect();
      const pr = pop.getBoundingClientRect();
      let left = br ? br.right - pr.width : Math.round((window.innerWidth - pr.width) / 2);
      let top = br ? br.top - pr.height - 8 : Math.round((window.innerHeight - pr.height) / 2);
      if (left < 12) left = 12;
      if (left + pr.width > window.innerWidth - 12) left = Math.max(12, window.innerWidth - pr.width - 12);
      if (top < 12) top = Math.min(window.innerHeight - pr.height - 12, (br ? br.bottom + 8 : 12));
      pop.style.left = Math.round(left) + 'px';
      pop.style.top = Math.round(top) + 'px';

      helpPopEl = pop;
      helpBtn?.classList.add('active');
    }

    helpBtn?.addEventListener('click', e => {
      e.stopPropagation();
      openHelpPopover();
    });

    window.addEventListener('pointerdown', e => {
      if (!helpPopEl) return;
      if (helpPopEl.contains(e.target) || helpBtn?.contains(e.target)) return;
      closeHelpPopover();
    }, true);
    window.addEventListener('keydown', e => {
      if (e.key === 'Escape' && helpPopEl) closeHelpPopover();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
