// Keyboard Shortcuts Manager & Preset System
// Mounts a "Shortcuts" button beside "Clean up" in the top bar, handles global hotkeys,
// and lets users inspect, rebind, and save custom shortcut presets.
(function () {
  'use strict';
  const doc = document;
  const STORAGE_KEY = 'rta.shortcuts.v1';

  // Selected decals take the scene's editing shortcuts, as any other object (decals-3d.js)
  const decals = () => (window.rtaDecalsAPI?.hasSelection?.() ? window.rtaDecalsAPI : null);
  const ACTIONS = [
    // Selection & Transform Tools
    { id: 'tool.select', cat: 'Selection & Transform', label: 'Select tool', run: () => window.setSceneTransformMode?.('select') },
    { id: 'tool.move', cat: 'Selection & Transform', label: 'Move tool', run: () => window.setSceneTransformMode?.('translate') },
    { id: 'tool.rotate', cat: 'Selection & Transform', label: 'Rotate tool', run: () => window.setSceneTransformMode?.('rotate') },
    { id: 'tool.scale', cat: 'Selection & Transform', label: 'Scale tool', run: () => window.setSceneTransformMode?.('scale') },
    {
      id: 'tool.select_cycle',
      cat: 'Selection & Transform',
      label: 'Cycle select mode (Tweak / Box / Circle / Lasso)',
      run: () => {
        const order = ['tweak', 'box', 'circle', 'lasso'];
        const cur = window.getSceneSelectTool?.() || 'tweak';
        const next = order[(order.indexOf(cur) + 1) % order.length];
        window.setSceneTransformMode?.('select');
        window.setSceneSelectTool?.(next);
      },
    },
    { id: 'tool.select_tweak', cat: 'Selection & Transform', label: 'Select: Tweak', run: () => { window.setSceneTransformMode?.('select'); window.setSceneSelectTool?.('tweak'); } },
    { id: 'tool.select_box', cat: 'Selection & Transform', label: 'Select: Box', run: () => { window.setSceneTransformMode?.('select'); window.setSceneSelectTool?.('box'); } },
    { id: 'tool.select_circle', cat: 'Selection & Transform', label: 'Select: Circle', run: () => { window.setSceneTransformMode?.('select'); window.setSceneSelectTool?.('circle'); } },
    { id: 'tool.select_lasso', cat: 'Selection & Transform', label: 'Select: Lasso', run: () => { window.setSceneTransformMode?.('select'); window.setSceneSelectTool?.('lasso'); } },
    {
      id: 'tool.space_toggle',
      cat: 'Selection & Transform',
      label: 'Toggle World / Local space',
      run: () => {
        const ts = window.rtaTransformSettings;
        if (ts?.setSpace) ts.setSpace(ts.space === 'local' ? 'world' : 'local');
      },
    },
    {
      id: 'tool.pivot_toggle',
      cat: 'Selection & Transform',
      label: 'Toggle Whole / Individual pivot',
      run: () => {
        const ts = window.rtaTransformSettings;
        if (ts?.setPivot) ts.setPivot(ts.pivot === 'individual' ? 'group' : 'individual');
      },
    },

    // Scene & Editing
    { id: 'scene.duplicate', cat: 'Scene & Editing', label: 'Duplicate selected', run: () => { if (decals()) return decals().duplicateSelected(); window.rtaSceneAPI?.duplicateSelected?.(); } },
    { id: 'scene.duplicate_instance', cat: 'Scene & Editing', label: 'Duplicate selected (Instance)', run: () => { if (decals()) return decals().duplicateSelected({ linked: true }); window.rtaSceneAPI?.duplicateSelected?.([3, 0, 3], { instance: true }); } },
    { id: 'scene.delete', cat: 'Scene & Editing', label: 'Delete selected', run: () => { if (decals()) return decals().deleteSelected(); window.rtaSceneAPI?.removeSelected?.(); } },
    { id: 'scene.select_all', cat: 'Scene & Editing', label: 'Select all (visible in viewport)', run: () => { if (decals()) return decals().selectAll(); window.rtaSceneAPI?.selectAll?.(); window.highlightSceneLayers?.(window.rtaSceneAPI?.selectedIds || []); } },
    { id: 'scene.invert_sel', cat: 'Scene & Editing', label: 'Invert selection', run: () => { if (decals()) return decals().invertSelection(); window.rtaSceneAPI?.invertSelection?.(); window.highlightSceneLayers?.(window.rtaSceneAPI?.selectedIds || []); } },
    { id: 'scene.hide_sel', cat: 'Scene & Editing', label: 'Hide selected', run: () => { if (decals()) return decals().hideSelected(); window.rtaSceneAPI?.hideSelected?.(); } },
    { id: 'scene.unhide_all', cat: 'Scene & Editing', label: 'Unhide all', run: () => { window.rtaDecalsAPI?.unhideAll?.(); window.rtaSceneAPI?.unhideAll?.(); } },
    {
      id: 'scene.isolate_toggle',
      cat: 'Scene & Editing',
      label: 'Isolate selected / Exit isolate',
      run: () => {
        if (window.rtaIsIsolated?.()) window.rtaExitIsolateMode?.();
        else window.rtaRunConsoleCommand?.('isolate selected');
      },
    },
    {
      id: 'scene.escape',
      cat: 'Scene & Editing',
      label: 'Exit isolate mode / Clear selection',
      run: () => {
        if (window.rtaIsIsolated?.()) window.rtaExitIsolateMode?.();
        else { decals()?.clearSelection(); window.rtaSceneAPI?.clearSelection?.(); }
      },
    },
    { id: 'scene.undo', cat: 'Scene & Editing', label: 'Undo last action', run: () => window.__rtaUndo?.undo?.() },

    // Viewport & Camera
    { id: 'view.frame', cat: 'Viewport & Camera', label: 'Frame selected / scene', run: () => { if (decals()?.frameSelected()) return; if (window.rta3DView?.frameSelection) window.rta3DView.frameSelection(); else window.rtaRunConsoleCommand?.('frame'); } },
    { id: 'view.top', cat: 'Viewport & Camera', label: 'Top view (Orthographic)', run: () => window.focus3DCameraView?.('top') },
    { id: 'view.front', cat: 'Viewport & Camera', label: 'Front view (Orthographic)', run: () => window.focus3DCameraView?.('front') },
    { id: 'view.right', cat: 'Viewport & Camera', label: 'Right view (Orthographic)', run: () => window.focus3DCameraView?.('right') },
    { id: 'view.ortho', cat: 'Viewport & Camera', label: 'Toggle Perspective / Orthographic', run: () => window.rtaRunConsoleCommand?.('view ortho') },
    { id: 'view.layers', cat: 'Viewport & Camera', label: 'Open Scene Layers window', run: () => doc.getElementById('openSceneLayers')?.click() },
    { id: 'view.walk_sim', cat: 'Viewport & Camera', label: 'Play walk simulation', run: () => window.rta3DWalkSim?.toggle?.() },

    // Meshlet & System
    {
      id: 'meshlet.clusters',
      cat: 'Meshlet & System',
      label: 'Toggle Meshlet Clusters view',
      run: () => {
        const cur = window.rtaMeshletController?.getSettings?.()?.debugView;
        window.rtaRunConsoleCommand?.(cur === 'clusters' ? 'meshlet view off' : 'meshlet view clusters');
      },
    },
    {
      id: 'meshlet.triangles',
      cat: 'Meshlet & System',
      label: 'Toggle Meshlet Triangles view',
      run: () => {
        const cur = window.rtaMeshletController?.getSettings?.()?.debugView;
        window.rtaRunConsoleCommand?.(cur === 'triangles' ? 'meshlet view off' : 'meshlet view triangles');
      },
    },
    { id: 'sys.shortcuts', cat: 'Meshlet & System', label: 'Open Keyboard Shortcuts', run: () => openModal() },
    { id: 'sys.search', cat: 'Meshlet & System', label: 'Smart search (find any button, setting or tab)', run: () => window.rtaSmartSearch?.toggle?.() },

    // Tabs & Windows (unbound by default: give them any key, as in 3ds Max)
    ...[['train', 'Train'], ['generate', 'Generate'], ['view3d', '3D'], ['create', 'Dynamic creation'], ['layout', 'Layout'],
      ['memory', 'Memory'], ['videoedit', 'Video Edit'], ['imageedit', 'Image Edit'], ['agent', 'Agent']]
      .map(([tab, name]) => ({ id: 'tab.' + tab, cat: 'Tabs & Windows', label: `Open ${name} tab`, run: () => showTab(tab) })),
    { id: 'win.parallax', cat: 'Tabs & Windows', label: 'Open Parallax maps window', run: () => clickIn('view3d', '#openParallaxMaps') },
    { id: 'win.decal_editor', cat: 'Tabs & Windows', label: 'Open Decal Editor', run: () => { showTab('view3d'); window.rtaDecalsAPI?.openEditor?.(); } },
    { id: 'win.ui_toolkit', cat: 'Tabs & Windows', label: 'Open UI Toolkit', run: () => clickIn('view3d', '#btnUIToolkit') },
    { id: 'win.editor_toolkit', cat: 'Tabs & Windows', label: 'Open Editor Toolkit', run: () => clickIn('view3d', '#btnEditorToolkit') },
    { id: 'win.cleanup', cat: 'Tabs & Windows', label: 'Open Clean up', run: () => doc.getElementById('cleanupBtn')?.click() },
  ];

  // --- tabs, and buttons the user picked for their own shortcuts ---
  function topTab(tab) { return doc.querySelector(`.tabs[role="tablist"] .tab[data-tab="${tab}"]`); }
  function showTab(tab) {
    const btn = topTab(tab);
    if (btn && btn.getAttribute('aria-selected') !== 'true') btn.click();
    return !!btn;
  }
  function clickIn(tab, sel) {
    const el = doc.querySelector(sel);
    if (!el) return false;
    if (tab) showTab(tab);
    el.click();
    return true;
  }
  const PICKABLE = 'button,[role="tab"],[role="button"],[role="menuitem"],a[href],summary';
  const labelOf = el => (el.getAttribute('aria-label') || el.textContent || el.title || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  function describeButton(el) {
    const text = labelOf(el) || el.id || el.tagName.toLowerCase();
    const pane = el.closest('.tabpane[id^="pane-"]')?.id || '';
    const top = el.closest('.tabs[role="tablist"] .tab[data-tab]');
    // right-click menu items only exist while the menu is open: keep the item, not the button
    if (el.closest('.rta-ctx-menu, .rta-ctx-sub')) {
      const lbl = b => b?.querySelector('.rta-ctx-lbl > span:last-child')?.textContent.trim() || '';
      const parent = el.closest('.rta-ctx-sub') ? lbl(doc.querySelector('.rta-ctx-menu .rta-ctx-item.open')) : '';
      const ctx = parent ? [parent, lbl(el)] : [lbl(el)];
      return { ctx, text: `${ctx.join(' › ')} (right-click menu)`, pane: 'pane-view3d' };
    }
    if (top) return { sel: `.tabs[role="tablist"] .tab[data-tab="${top.dataset.tab}"]`, text: `${text} tab`, pane: '' };
    if (el.id) return { sel: '#' + CSS.escape(el.id), text, pane };
    const anchor = el.parentElement?.closest('[id]')?.id || '';
    return { anchor, tag: el.tagName.toLowerCase(), text, pane };
  }
  function findButton(d) {
    if (d.sel) return doc.querySelector(d.sel);
    const root = (d.anchor && doc.getElementById(d.anchor)) || doc;
    for (const el of root.querySelectorAll(d.tag || 'button')) if (labelOf(el) === d.text) return el;
    return null;
  }
  function runCustom(d) {
    if (d.pane) {
      const pane = doc.getElementById(d.pane);
      if (pane && pane.hidden) showTab(d.pane.slice(5));
    }
    const el = d.ctx ? null : findButton(d);
    if (el) { el.click(); return; }
    // right-click menu items (also ones picked before they were kept by name)
    const res = window.rtaRunViewportMenuItem?.(d.ctx || [d.text]);
    if (res === 'ok') return;
    const name = d.ctx ? d.ctx[d.ctx.length - 1] : d.text;
    if (res === 'needs-selection') flash(`“${name}”: select an object first.`);
    else if (res === 'disabled') flash(`“${name}” can't be used for this selection.`);
    else flash(`“${name}” is not on screen right now.`);
  }
  const customActions = () => (state.customActions || []).map(d => ({ id: d.id, cat: 'My button shortcuts', label: d.text, custom: true, run: () => runCustom(d) }));
  const allActions = () => [...ACTIONS, ...customActions()];

  let flashEl = null, flashTimer = 0;
  function flash(msg, keep = false) {
    if (!flashEl) {
      flashEl = doc.createElement('div');
      flashEl.className = 'rta-sc-flash';
      flashEl.setAttribute('role', 'status');
      doc.body.appendChild(flashEl);
    }
    flashEl.textContent = msg;
    flashEl.hidden = !msg;
    clearTimeout(flashTimer);
    if (msg && !keep) flashTimer = setTimeout(() => { flashEl.hidden = true; }, 2600);
  }

  // "Add button shortcut": the next click on any button, tab or menu item is taken (not run) and gets a key
  let picking = false;
  function pickButton() {
    closeModal();
    picking = true;
    ensureStyles();
    flash('Click any button, tab or menu item to give it a shortcut · Esc cancels', true);
    const stop = e => { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); };
    const target = e => {
      const el = e.target?.closest?.(PICKABLE);
      return el && !el.closest('.rta-sc-flash') ? el : null;
    };
    const onDown = e => { if (target(e)) stop(e); };
    const finish = () => {
      for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) window.removeEventListener(t, onDown, true);
      window.removeEventListener('click', onClick, true);
      window.removeEventListener('keydown', onEsc, true);
      picking = false;
      flash('');
    };
    const onClick = e => {
      const el = target(e);
      if (!el) return;
      stop(e);
      finish();
      const d = describeButton(el);
      d.id = 'custom.' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      state.customActions = [...(state.customActions || []), d];
      saveState();
      openModal();
      startCapture(d.id);
      modal.querySelector(`[data-sc-id="${d.id}"]`)?.scrollIntoView({ block: 'nearest' });
    };
    const onEsc = e => { if (e.key === 'Escape') { stop(e); finish(); openModal(); } };
    for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) window.addEventListener(t, onDown, true);
    window.addEventListener('click', onClick, true);
    window.addEventListener('keydown', onEsc, true);
  }

  const BUILTIN_PRESETS = {
    Default: {
      'tool.select': '0',
      'tool.move': '1',
      'tool.rotate': '2',
      'tool.scale': '3',
      'tool.select_cycle': 'Q',
      'tool.select_tweak': '',
      'tool.select_box': '',
      'tool.select_circle': '',
      'tool.select_lasso': '',
      'tool.space_toggle': 'X',
      'tool.pivot_toggle': 'V',
      'scene.duplicate': 'Ctrl+D',
      'scene.duplicate_instance': 'Ctrl+Shift+D',
      'scene.delete': 'Delete',
      'scene.select_all': 'Ctrl+A',
      'scene.invert_sel': 'Ctrl+I',
      'scene.hide_sel': 'H',
      'scene.unhide_all': 'Alt+H',
      'scene.isolate_toggle': 'Shift+I',
      'scene.escape': 'Escape',
      'scene.undo': 'Ctrl+Z',
      'view.frame': 'F',
      'view.top': 'Numpad7',
      'view.front': 'Numpad1',
      'view.right': 'Numpad3',
      'view.ortho': 'Numpad5',
      'view.layers': 'L',
      'meshlet.clusters': 'M',
      'meshlet.triangles': 'Shift+M',
      'sys.shortcuts': 'F1',
      'sys.search': 'Ctrl+K',
      'view.walk_sim': 'Alt+P',
    },
    Blender: {
      'tool.select': '0',
      'tool.move': 'G',
      'tool.rotate': 'R',
      'tool.scale': 'S',
      'tool.select_cycle': 'W',
      'tool.select_tweak': '',
      'tool.select_box': 'B',
      'tool.select_circle': 'C',
      'tool.select_lasso': '',
      'tool.space_toggle': 'X',
      'tool.pivot_toggle': 'V',
      'scene.duplicate': 'Shift+D',
      'scene.duplicate_instance': 'Alt+D',
      'scene.delete': 'Delete',
      'scene.select_all': 'A',
      'scene.invert_sel': 'Ctrl+I',
      'scene.hide_sel': 'H',
      'scene.unhide_all': 'Alt+H',
      'scene.isolate_toggle': '/',
      'scene.escape': 'Escape',
      'scene.undo': 'Ctrl+Z',
      'view.frame': 'Numpad.',
      'view.top': 'Numpad7',
      'view.front': 'Numpad1',
      'view.right': 'Numpad3',
      'view.ortho': 'Numpad5',
      'view.layers': 'L',
      'meshlet.clusters': 'M',
      'meshlet.triangles': 'Shift+M',
      'sys.shortcuts': 'F1',
      'sys.search': 'Ctrl+K',
    },
    '3ds Max': {
      'tool.select': 'Q',
      'tool.move': 'W',
      'tool.rotate': 'E',
      'tool.scale': 'R',
      'tool.select_cycle': '0',
      'tool.select_tweak': '1',
      'tool.select_box': '2',
      'tool.select_circle': '3',
      'tool.select_lasso': '4',
      'tool.space_toggle': 'X',
      'tool.pivot_toggle': 'V',
      'scene.duplicate': 'Ctrl+V',
      'scene.duplicate_instance': 'Ctrl+Shift+V',
      'scene.delete': 'Delete',
      'scene.select_all': 'Ctrl+A',
      'scene.invert_sel': 'Ctrl+I',
      'scene.hide_sel': 'H',
      'scene.unhide_all': 'Alt+H',
      'scene.isolate_toggle': 'Alt+Q',
      'scene.escape': 'Escape',
      'scene.undo': 'Ctrl+Z',
      'view.frame': 'Z',
      'view.top': 'T',
      'view.front': 'F',
      'view.right': 'L',
      'view.ortho': 'U',
      'view.layers': 'O',
      'meshlet.clusters': 'M',
      'meshlet.triangles': 'Shift+M',
      'sys.shortcuts': 'F1',
      'sys.search': 'Ctrl+K',
    },
  };

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        if (p && typeof p === 'object') {
          return {
            activePreset: String(p.activePreset || 'Default'),
            customPresets: (p.customPresets && typeof p.customPresets === 'object') ? p.customPresets : {},
            bindings: { ...BUILTIN_PRESETS.Default, ...(p.bindings || {}) },
            customActions: Array.isArray(p.customActions) ? p.customActions.filter(d => d && d.id && d.text) : [],
          };
        }
      }
    } catch {}
    return { activePreset: 'Default', customPresets: {}, bindings: { ...BUILTIN_PRESETS.Default }, customActions: [] };
  }

  let state = loadState();
  const saveState = () => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {}
  };

  function normalizeKeyName(e) {
    if (!e) return '';
    if (e.code && e.code.startsWith('Numpad')) {
      const suf = e.code.slice(6);
      if (/^[0-9]$/.test(suf)) return 'Numpad' + suf;
      if (suf === 'Decimal') return 'Numpad.';
    }
    const k = e.key;
    if (!k) return '';
    if (k === ' ') return 'Space';
    if (k === 'Esc') return 'Escape';
    if (k === 'Del') return 'Delete';
    if (k.length === 1) return k.toUpperCase();
    return k.charAt(0).toUpperCase() + k.slice(1);
  }

  function normalizeEvent(e) {
    if (!e) return '';
    const key = normalizeKeyName(e);
    if (!key || ['Control', 'Shift', 'Alt', 'Meta'].includes(key)) return '';
    const parts = [];
    if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
    if (e.altKey) parts.push('Alt');
    if (e.shiftKey) parts.push('Shift');
    parts.push(key);
    return parts.join('+');
  }

  function isEditableTarget(el) {
    if (!el) return false;
    const tag = el.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (el.isContentEditable) return true;
    return false;
  }

  let capturingId = null;
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  window.addEventListener('keydown', e => {
    if (capturingId || picking) return;
    if (e.repeat) return;
    // the walk simulation (walk-sim.js) owns the keyboard while it plays: W A S D, the interior's keys, Esc
    if (doc.body?.hasAttribute('data-rta-play')) return;
    // the About window (about.js) keeps the keys pressed inside it
    if (e.target?.closest?.('#rtaAbout')) return;
    // Smart search opens from anywhere, also from inside a field, when its key has Ctrl or Alt
    // (or the field is a slider, check box or list, where keys type nothing)
    if (state.bindings['sys.search'] && isEditableTarget(e.target)) {
      const c = normalizeEvent(e), t = e.target;
      const typing = t.isContentEditable || t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && !/^(range|checkbox|radio|color|button|submit|reset|file)$/i.test(t.type || ''));
      if (c && c === state.bindings['sys.search'] && (!typing || /^(Ctrl|Alt)\+/.test(c))) {
        e.preventDefault(); e.stopPropagation();
        window.rtaSmartSearch?.toggle?.();
        return;
      }
    }
    if (isEditableTarget(e.target)) return;
    const combo = normalizeEvent(e);
    if (!combo) return;
    // A window that handles some keys itself lists them (e.g. the object editor's H / Alt+H hide faces)
    const own = e.target?.closest?.('[data-rta-keys]') || document.querySelector('dialog[open][data-rta-keys]');
    if (own && own.dataset.rtaKeys.split(' ').includes(combo)) return;
    for (const act of allActions()) {
      if (state.bindings[act.id] === combo) {
        e.preventDefault();
        e.stopPropagation();
        try { act.run(); } catch (err) { console.warn('[shortcuts]', act.id, err); }
        return;
      }
    }
  }, true);

  // --- UI Modal & Header Button ---
  let modal = null;
  let searchTerm = '';

  function ensureStyles() {
    if (doc.getElementById('rtaShortcutsStyle')) return;
    const st = doc.createElement('style');
    st.id = 'rtaShortcutsStyle';
    st.textContent = `
      .rta-sc-wrap{display:inline-flex;align-items:center;margin-left:6px}
      .rta-sc-btn{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 10px;border-radius:6px;border:1px solid var(--line,#384654);background:var(--field,#141e28);color:var(--ink,#dce7f2);font-size:12px;font-weight:500;cursor:pointer;white-space:nowrap}
      .rta-sc-btn:hover{border-color:#6ca7d4;background:#1b2c3b}
      .rta-sc-modal{position:fixed;inset:0;z-index:10020;display:flex;align-items:center;justify-content:center;background:rgba(8,12,18,.68);backdrop-filter:blur(3px)}
      .rta-sc-modal[hidden]{display:none}
      .rta-sc-card{width:680px;max-width:94vw;max-height:84vh;display:flex;flex-direction:column;background:var(--panel,#1c232b);color:var(--ink,#e4e7ea);border:1px solid var(--line,#384654);border-radius:10px;box-shadow:0 18px 50px rgba(0,0,0,.6);overflow:hidden}
      .rta-sc-head{display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-bottom:1px solid var(--line,#2e3945);gap:10px}
      .rta-sc-head h3{margin:0;font-size:14px;font-weight:600}
      .rta-sc-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:10px 16px;border-bottom:1px solid var(--line,#2e3945);background:rgba(0,0,0,.15)}
      .rta-sc-bar input,.rta-sc-bar select{background:var(--field,#141e28);color:var(--ink,#e4e7ea);border:1px solid var(--line,#384654);border-radius:5px;padding:5px 8px;font-size:12px}
      .rta-sc-bar input{flex:1;min-width:160px}
      .rta-sc-body{flex:1;overflow:auto;padding:10px 16px}
      .rta-sc-cat{margin:10px 0 6px;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:.05em;color:#8fa6be}
      .rta-sc-row{display:flex;align-items:center;justify-content:space-between;padding:6px 8px;border-radius:5px;border-bottom:1px solid rgba(255,255,255,.04)}
      .rta-sc-row:hover{background:rgba(255,255,255,.04)}
      .rta-sc-key{min-width:92px;padding:4px 9px;border-radius:5px;border:1px solid #3c4b5c;background:#121922;color:#dbeafe;font-family:ui-monospace,monospace;font-size:11.5px;text-align:center;cursor:pointer}
      .rta-sc-key:hover{border-color:#60a5fa}
      .rta-sc-key.capturing{background:#1d4ed8;border-color:#93c5fd;color:#fff}
      .rta-sc-foot{display:flex;align-items:center;justify-content:space-between;padding:10px 16px;border-top:1px solid var(--line,#2e3945);font-size:11.5px;color:#93a8bc}
      .rta-sc-mini{padding:5px 9px;border-radius:5px;border:1px solid var(--line,#384654);background:var(--field,#141e28);color:var(--ink,#e4e7ea);font-size:12px;cursor:pointer}
      .rta-sc-mini:hover{border-color:#6ca7d4;background:#1b2c3b}
      .rta-sc-mini.primary{background:#2563eb;border-color:#60a5fa;color:#fff}
      .rta-sc-keys{display:inline-flex;align-items:center;gap:4px}
      .rta-sc-x{width:24px;height:24px;border-radius:5px;border:1px solid transparent;background:none;color:#93a8bc;font-size:15px;line-height:1;cursor:pointer}
      .rta-sc-x:hover{border-color:#7f1d1d;background:#3a1418;color:#fecaca}
      .rta-sc-flash{position:fixed;top:56px;left:50%;transform:translateX(-50%);z-index:10030;padding:8px 14px;border-radius:7px;background:#1d4ed8;color:#fff;font-size:12.5px;box-shadow:0 8px 24px rgba(0,0,0,.45);pointer-events:none}
      .rta-sc-flash[hidden]{display:none}
    `;
    doc.head.appendChild(st);
  }

  function renderModal() {
    if (!modal) return;
    const presetSel = modal.querySelector('#scPresetSelect');
    const allNames = [...Object.keys(BUILTIN_PRESETS), ...Object.keys(state.customPresets)];
    presetSel.innerHTML = allNames.map(n => `<option value="${n}"${n === state.activePreset ? ' selected' : ''}>${n}${state.customPresets[n] ? ' (Custom)' : ''}</option>`).join('');
    const delBtn = modal.querySelector('#scDeletePreset');
    delBtn.disabled = !state.customPresets[state.activePreset];

    const body = modal.querySelector('#scList');
    const q = searchTerm.trim().toLowerCase();
    const groups = new Map();
    for (const act of allActions()) {
      const key = state.bindings[act.id] || '';
      if (q && !act.label.toLowerCase().includes(q) && !act.cat.toLowerCase().includes(q) && !key.toLowerCase().includes(q)) continue;
      if (!groups.has(act.cat)) groups.set(act.cat, []);
      groups.get(act.cat).push({ ...act, key });
    }
    let html = '';
    for (const [cat, items] of groups) {
      html += `<div class="rta-sc-cat">${cat}</div>`;
      for (const it of items) {
        const isCap = capturingId === it.id;
        const name = it.custom ? esc(it.label) : it.label;
        const del = it.custom ? `<button type="button" class="rta-sc-x" data-sc-del="${it.id}" title="Remove this shortcut" aria-label="Remove ${esc(it.label)}">×</button>` : '';
        html += `<div class="rta-sc-row"><span>${name}</span><span class="rta-sc-keys"><button type="button" class="rta-sc-key${isCap ? ' capturing' : ''}" data-sc-id="${it.id}">${isCap ? 'Press key…' : (it.key || 'Unbound')}</button>${del}</span></div>`;
      }
    }
    if (!html) html = '<p style="color:#93a8bc;text-align:center;padding:24px 0">No matching shortcuts.</p>';
    body.innerHTML = html;

    body.querySelectorAll('[data-sc-id]').forEach(btn => btn.addEventListener('click', () => startCapture(btn.dataset.scId)));
    body.querySelectorAll('[data-sc-del]').forEach(btn => btn.addEventListener('click', () => {
      const id = btn.dataset.scDel;
      state.customActions = (state.customActions || []).filter(d => d.id !== id);
      delete state.bindings[id];
      saveState();
      renderModal();
    }));
  }

  let captureKeyHandler = null;
  function startCapture(id) {
    if (captureKeyHandler) window.removeEventListener('keydown', captureKeyHandler, true);
    capturingId = id;
    renderModal();
    const done = () => {
      capturingId = null;
      window.removeEventListener('keydown', onKey, true);
      captureKeyHandler = null;
      saveState();
      renderModal();
    };
    const onKey = ev => {
      ev.preventDefault();
      ev.stopPropagation();
      if (ev.key === 'Escape') { done(); return; }
      if (ev.key === 'Backspace' && !ev.ctrlKey && !ev.altKey && !ev.shiftKey) {
        state.bindings[capturingId] = '';
        done();
        return;
      }
      const combo = normalizeEvent(ev);
      if (!combo) return;
      // one key runs one action: the key leaves any other action that had it
      let taken = '';
      for (const act of allActions()) {
        if (act.id !== capturingId && state.bindings[act.id] === combo) { state.bindings[act.id] = ''; taken = act.label; }
      }
      state.bindings[capturingId] = combo;
      done();
      if (taken) flash(`${combo} moved here from “${taken}”.`);
    };
    captureKeyHandler = onKey;
    window.addEventListener('keydown', onKey, true);
  }

  function ensureModal() {
    if (modal) return modal;
    ensureStyles();
    modal = doc.createElement('div');
    modal.className = 'rta-sc-modal';
    modal.id = 'rtaShortcutsModal';
    modal.hidden = true;
    modal.innerHTML = `
      <div class="rta-sc-card" role="dialog" aria-label="Keyboard Shortcuts">
        <div class="rta-sc-head">
          <h3>Keyboard Shortcuts & Presets</h3>
          <button type="button" class="rta-sc-mini" id="scCloseBtn">Close</button>
        </div>
        <div class="rta-sc-bar">
          <input type="search" id="scSearchInput" placeholder="Search shortcuts or keys…">
          <select id="scPresetSelect" aria-label="Shortcut preset"></select>
          <button type="button" class="rta-sc-mini primary" id="scSavePreset">Save Preset…</button>
          <button type="button" class="rta-sc-mini" id="scDeletePreset" disabled>Delete</button>
          <button type="button" class="rta-sc-mini" id="scResetPreset">Reset</button>
          <button type="button" class="rta-sc-mini" id="scAddButton" title="Pick any button, tab or menu item, then press its key">+ Add button shortcut</button>
        </div>
        <div class="rta-sc-body" id="scList"></div>
        <div class="rta-sc-foot">
          <span>Click any shortcut to rebind · Backspace clears · Shift+Drag duplicates · Alt+Shift+Drag instances</span>
        </div>
      </div>
    `;
    doc.body.appendChild(modal);
    modal.addEventListener('click', e => { if (e.target === modal) closeModal(); });
    modal.querySelector('#scCloseBtn').onclick = closeModal;
    modal.querySelector('#scSearchInput').addEventListener('input', e => { searchTerm = e.target.value; renderModal(); });
    modal.querySelector('#scPresetSelect').addEventListener('change', e => { applyPreset(e.target.value); renderModal(); });
    modal.querySelector('#scSavePreset').onclick = () => {
      const name = prompt('Preset name:', state.customPresets[state.activePreset] ? state.activePreset : 'My Preset');
      if (name && name.trim()) { savePreset(name.trim()); renderModal(); }
    };
    modal.querySelector('#scDeletePreset').onclick = () => {
      if (state.customPresets[state.activePreset]) { deletePreset(state.activePreset); renderModal(); }
    };
    modal.querySelector('#scResetPreset').onclick = () => { resetDefaults(); renderModal(); };
    modal.querySelector('#scAddButton').onclick = pickButton;
    return modal;
  }

  function openModal() {
    ensureModal();
    if (captureKeyHandler) { window.removeEventListener('keydown', captureKeyHandler, true); captureKeyHandler = null; }
    capturingId = null;
    modal.hidden = false;
    renderModal();
  }
  function closeModal() {
    if (!modal) return;
    if (captureKeyHandler) { window.removeEventListener('keydown', captureKeyHandler, true); captureKeyHandler = null; }
    capturingId = null;
    modal.hidden = true;
  }

  function applyPreset(name) {
    const map = BUILTIN_PRESETS[name] || state.customPresets[name];
    if (!map) return false;
    state.activePreset = name;
    const keep = {};
    for (const d of state.customActions || []) if (!(d.id in map) && state.bindings[d.id]) keep[d.id] = state.bindings[d.id];
    state.bindings = { ...BUILTIN_PRESETS.Default, ...map, ...keep };
    saveState();
    return true;
  }
  function savePreset(name) {
    const clean = String(name || '').trim();
    if (!clean || BUILTIN_PRESETS[clean]) return false;
    state.customPresets[clean] = { ...state.bindings };
    state.activePreset = clean;
    saveState();
    return true;
  }
  function deletePreset(name) {
    if (!state.customPresets[name]) return false;
    delete state.customPresets[name];
    if (state.activePreset === name) applyPreset('Default');
    else saveState();
    return true;
  }
  function resetDefaults() {
    applyPreset('Default');
  }

  function mount() {
    ensureStyles();
    if (doc.getElementById('shortcutsBtn')) return;
    const anchor = doc.querySelector('.topbar .rta-clean') || doc.querySelector('.topbar .engine');
    if (!anchor) return;
    const wrap = doc.createElement('div');
    wrap.className = 'rta-sc-wrap';
    wrap.innerHTML = `<button type="button" id="shortcutsBtn" class="rta-sc-btn" title="Keyboard shortcuts & presets (F1)">
      <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="1.5" y="3.5" width="13" height="9" rx="1.5"/>
        <path d="M4 6.5h1M7 6.5h1M10 6.5h2M4 9.5h8"/>
      </svg>
      <span>Shortcuts</span>
    </button>`;
    anchor.after(wrap);
    wrap.querySelector('#shortcutsBtn').addEventListener('click', openModal);
  }

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', () => setTimeout(mount, 50));
  else setTimeout(mount, 50);

  window.rtaShortcuts = {
    open: openModal,
    close: closeModal,
    getBindings: () => ({ ...state.bindings }),
    setBinding: (id, combo) => { state.bindings[id] = String(combo || ''); saveState(); renderModal(); },
    applyPreset,
    savePreset,
    deletePreset,
    resetDefaults,
    listPresets: () => [...Object.keys(BUILTIN_PRESETS), ...Object.keys(state.customPresets)],
    getActivePreset: () => state.activePreset,
    normalizeEvent,
    // for Smart search: every action with its key, and running one
    listActions: () => allActions().map(a => ({ id: a.id, cat: a.cat, label: a.label, key: state.bindings[a.id] || '' })),
    runAction: id => { const a = allActions().find(x => x.id === id); if (!a) return false; try { a.run(); } catch (err) { console.warn('[shortcuts]', id, err); } return true; },
  };
})();
