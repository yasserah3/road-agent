// 3D Tab Viewport Right-Click Context Menu with cascading submenus.
// Distinguishes right-click (<6px drag) from OrbitControls right-drag panning.
let stylesMounted = false;
function ensureMenuStyles() {
  if (stylesMounted) return;
  stylesMounted = true;
  const st = document.createElement('style');
  st.id = 'rta-vp-ctx-style';
  st.textContent = `
    .rta-ctx-menu, .rta-ctx-sub {
      position: fixed;
      z-index: 12500;
      min-width: 215px;
      max-width: 270px;
      background: rgba(15, 22, 33, 0.97);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      border: 1px solid rgba(118, 169, 250, 0.28);
      border-radius: 9px;
      padding: 5px;
      box-shadow: 0 18px 42px rgba(0, 0, 0, 0.58), 0 0 0 1px rgba(255,255,255,0.04) inset;
      font-family: inherit;
      font-size: 12.5px;
      color: #e6eef8;
      user-select: none;
    }
    .rta-ctx-hdr {
      padding: 4px 9px 6px;
      font-size: 10.5px;
      font-weight: 600;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: #8fa6c2;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      border-bottom: 1px solid rgba(255,255,255,0.07);
      margin-bottom: 4px;
    }
    .rta-ctx-item {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      width: 100%;
      box-sizing: border-box;
      border: none;
      background: transparent;
      color: inherit;
      padding: 6px 9px;
      border-radius: 6px;
      font-size: 12.5px;
      text-align: left;
      cursor: pointer;
      transition: background 0.09s ease, color 0.09s ease;
    }
    .rta-ctx-item:hover:not(:disabled),
    .rta-ctx-item.open {
      background: rgba(59, 130, 246, 0.22);
      color: #ffffff;
    }
    .rta-ctx-item.danger { color: #fca5a5; }
    .rta-ctx-item.danger:hover:not(:disabled) {
      background: rgba(239, 68, 68, 0.22);
      color: #fecaca;
    }
    .rta-ctx-item:disabled {
      opacity: 0.38;
      cursor: default;
    }
    .rta-ctx-lbl {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .rta-ctx-ico {
      width: 15px;
      text-align: center;
      font-size: 12.5px;
      opacity: 0.85;
      flex-shrink: 0;
    }
    .rta-ctx-meta {
      font-size: 10.5px;
      color: #8ba3be;
      flex-shrink: 0;
    }
    .rta-ctx-arrow {
      font-size: 11px;
      color: #93b4d8;
      flex-shrink: 0;
    }
    .rta-ctx-div {
      height: 1px;
      background: rgba(255, 255, 255, 0.09);
      margin: 4px 6px;
    }
  `;
  document.head.appendChild(st);
}

const TYPE_ITEMS = [
  ['building', 'Building'],
  ['layout', 'Layout'],
  ['asset', 'Assets'],
  ['foliage', 'Foliage'],
  ['interior', 'Interior'],
  ['character', 'Character'],
];

export function setupViewportContextMenu({ host, getSceneAPI, focusView, is3DActive, walkSim = null, exportItems = null }) {
  ensureMenuStyles();
  let menuEl = null;
  let subEl = null;
  let rDown = null;

  function closeSub() {
    if (subEl) { subEl.remove(); subEl = null; }
    menuEl?.querySelectorAll('.rta-ctx-item.open').forEach(b => b.classList.remove('open'));
  }

  function closeMenu() {
    closeSub();
    if (menuEl) { menuEl.remove(); menuEl = null; }
  }

  function openSubmenu(anchorBtn, entries) {
    closeSub();
    if (!entries?.length) return;
    anchorBtn.classList.add('open');
    const sub = document.createElement('div');
    sub.className = 'rta-ctx-sub';
    for (const ent of entries) {
      if (ent === '---') {
        const d = document.createElement('div');
        d.className = 'rta-ctx-div';
        sub.appendChild(d);
        continue;
      }
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'rta-ctx-item' + (ent.danger ? ' danger' : '');
      b.disabled = !!ent.disabled;
      b.innerHTML = `<span class="rta-ctx-lbl">${ent.icon ? `<span class="rta-ctx-ico">${ent.icon}</span>` : ''}<span>${ent.label}</span></span>${ent.meta ? `<span class="rta-ctx-meta">${ent.meta}</span>` : ''}`;
      b.onclick = () => {
        closeMenu();
        ent.action?.();
      };
      sub.appendChild(b);
    }
    document.body.appendChild(sub);
    const r = anchorBtn.getBoundingClientRect();
    const sr = sub.getBoundingClientRect();
    let left = r.right + 4;
    if (left + sr.width > window.innerWidth - 8) left = Math.max(8, r.left - sr.width - 4);
    let top = r.top - 4;
    if (top + sr.height > window.innerHeight - 8) top = Math.max(8, window.innerHeight - sr.height - 8);
    sub.style.left = left + 'px';
    sub.style.top = top + 'px';
    subEl = sub;
  }

  // a keyboard shortcut runs a menu item without opening the menu: path is [label] or [parent, label]
  // (labels compared without counts, icons or plurals, as the menu words them for the current selection)
  const normLabel = t => String(t || '').toLowerCase().replace(/[^a-z ]+/g, ' ').replace(/\bobjects\b/g, 'object').replace(/\s+/g, ' ').trim();
  const sameItem = (it, want) => it && it !== '---' && (normLabel(it.label) === want || normLabel(it.label + (it.meta || '')) === want);
  function runItem(items, path, hasSelection) {
    const [first, second] = path.map(normLabel);
    let it = items.find(i => sameItem(i, first));
    if (it && second) it = (it.submenu || []).find(i => sameItem(i, second));
    if (!it) return hasSelection ? 'missing' : 'needs-selection';
    if (it.disabled || !it.action) return 'disabled';
    it.action();
    return 'ok';
  }

  function openMenu(clientX, clientY, runPath = null) {
    closeMenu();
    const api = getSceneAPI?.();
    const hasSceneDoc = !!api?.current;

    const rawSel = hasSceneDoc ? (api.selectedIds || []) : [];
    const selIds = rawSel.length ? rawSel : (hasSceneDoc && api.selected ? [api.selected] : []);
    const layerSelIds = selIds.filter(id => !String(id).startsWith('foliage:'));
    const layers = hasSceneDoc ? (api.layers || []) : [];
    const foliage = hasSceneDoc ? (api.foliage || []) : [];
    const selLayers = layers.filter(l => layerSelIds.includes(l.id));
    const hasSelection = selIds.length > 0;

    const visibleLayers = layers.filter(l => l.visible !== false);
    const visibleFoliage = foliage.filter(f => f.visible !== false);
    const visibleTypeCount = t => {
      const layerCnt = visibleLayers.filter(l => api.normType(l.role) === t).length;
      return t === 'foliage' ? layerCnt + visibleFoliage.length : layerCnt;
    };

    const items = [];
    if (hasSceneDoc && hasSelection) {
      const primary = selLayers[0] || null;
      const primaryRole = primary ? api.normType(primary.role) : 'foliage';
      const primaryGroup = primary ? (primary.object_group || api.defaultGroup(primaryRole)) : '';
      const sameRole = selLayers.length > 0 && selLayers.every(l => api.normType(l.role) === primaryRole);
      const groupChoices = sameRole ? (api.OBJECT_GROUPS[primaryRole] || []) : [];

      items.push({
        icon: '👁',
        label: selIds.length > 1 ? `Hide ${selIds.length} objects` : 'Hide object',
        meta: 'Instant',
        action: () => api.hideSelected(),
      });
      items.push({
        icon: '🎨',
        label: 'Material editor',
        disabled: !primary,
        action: () => api.openEditorForSelected('materials'),
      });
      items.push({
        icon: '✏️',
        label: 'Edit mode',
        disabled: !primary,
        action: () => api.openEditorForSelected('edit'),
      });
      items.push({
        icon: '❐',
        label: selIds.length > 1 ? `Duplicate ${selIds.length} objects` : 'Duplicate object',
        disabled: !layerSelIds.length,
        action: () => api.duplicateSelected(),
      });
      // objects that share their object with others (linked instances, copies): give them their own
      const sharedIds = typeof api.uniqueCandidates === 'function' ? api.uniqueCandidates(layerSelIds) : [];
      items.push({
        icon: '◇',
        label: 'Make unique',
        disabled: !sharedIds.length || typeof api.makeSelectedUnique !== 'function',
        action: () => api.makeSelectedUnique(),
      });
      // Cast shadow: off for things lying flat (rugs, mats) or small and far; they still receive shadows
      const casting = selLayers.some(l => l.cast_shadow !== false), many = selLayers.length > 1;
      items.push({
        icon: '◐',
        label: casting ? (many ? `No shadow for ${selLayers.length} objects` : 'No shadow') : (many ? `Shadow back on for ${selLayers.length} objects` : 'Shadow back on'),
        meta: 'Cast shadow',
        disabled: !selLayers.length || typeof api.setSelectedCastShadow !== 'function',
        action: () => api.setSelectedCastShadow(!casting),
      });
      items.push({
        icon: '⇄',
        label: 'Mirror',
        disabled: !layerSelIds.length,
        submenu: [
          { icon: '↔', label: 'Mirror X (Left / Right)', action: () => api.mirrorSelected('x') },
          { icon: '↕', label: 'Mirror Z (Front / Back)', action: () => api.mirrorSelected('z') },
          { icon: '↻', label: 'Flip 180°', action: () => api.mirrorSelected('180') },
        ],
      });
      items.push({
        icon: '↪',
        label: 'Move to',
        meta: sameRole ? (api.roleNames[primaryRole] || primaryRole) : 'Mixed',
        disabled: !sameRole || !groupChoices.length,
        submenu: groupChoices.map(([gid, gName]) => ({
          icon: gid === primaryGroup ? '✓' : '·',
          label: gName,
          action: () => api.moveSelectedToGroup(gid),
        })),
      });
      items.push({
        icon: '🗑',
        label: selIds.length > 1 ? `Delete (${selIds.length})` : 'Delete',
        meta: 'Del',
        danger: true,
        action: () => api.removeSelected(),
      });

      items.push('---');

      items.push({ icon: '✕', label: 'Deselect', action: () => api.clearSelection() });
      items.push({ icon: '⇄', label: 'Invert selection', action: () => api.invertSelection() });
      items.push({ icon: '☑', label: 'Select all', meta: String(visibleLayers.length), disabled: visibleLayers.length === 0, action: () => api.selectAll() });
      items.push({
        icon: '◫',
        label: 'Select all by group',
        meta: primaryGroup ? api.groupLabel(primaryRole, primaryGroup) : '',
        disabled: !primaryGroup,
        action: () => api.selectByGroup(primaryGroup),
      });
      items.push({
        icon: '◰',
        label: 'Select all by type',
        meta: api.roleNames[primaryRole] || primaryRole,
        action: () => api.selectByType(primaryRole),
      });

      items.push('---');

      items.push({ icon: '⬇', label: 'Top view', meta: 'Selected', action: () => focusView('top', selIds) });
      items.push({ icon: '⬅', label: 'Left view', meta: 'Selected', action: () => focusView('left', selIds) });
      items.push({ icon: '➡', label: 'Right view', meta: 'Selected', action: () => focusView('right', selIds) });
    } else {
      if (window.rtaIsIsolated?.()) {
        items.push({ icon: '↩', label: 'Exit isolate mode', meta: 'Restore', action: () => window.rtaExitIsolateMode?.() });
      }
      items.push({ icon: '👁', label: 'Unhide all objects', meta: 'Instant', disabled: !hasSceneDoc, action: () => api?.unhideAll?.() });
      items.push({ icon: '🚫', label: 'Hide all objects', meta: 'Instant', disabled: !hasSceneDoc, action: () => api?.hideAll?.() });
      items.push({
        icon: '🗂',
        label: 'Hide object types',
        disabled: !hasSceneDoc,
        submenu: TYPE_ITEMS.map(([tid, tName]) => ({
          icon: '🚫',
          label: tName,
          meta: String(visibleTypeCount(tid)),
          disabled: !hasSceneDoc || visibleTypeCount(tid) === 0,
          action: () => api?.setTypeVisibility?.(tid, false),
        })),
      });

      items.push('---');

      items.push({ icon: '☑', label: 'Select all', meta: hasSceneDoc ? String(visibleLayers.length) : '', disabled: !hasSceneDoc || visibleLayers.length === 0, action: () => api?.selectAll?.() });
      items.push({ icon: '☐', label: 'Unselect all', disabled: !hasSceneDoc, action: () => api?.clearSelection?.() });
      items.push({
        icon: '🎯',
        label: 'Select by type',
        disabled: !hasSceneDoc,
        submenu: TYPE_ITEMS.map(([tid, tName]) => ({
          icon: '•',
          label: tName,
          meta: String(visibleTypeCount(tid)),
          disabled: !hasSceneDoc || visibleTypeCount(tid) === 0,
          action: () => api?.selectByType?.(tid),
        })),
      });

      items.push('---');

      items.push({ icon: '⬇', label: 'Top view', meta: 'Main Bldg', action: () => focusView('top', null) });
      items.push({ icon: '⬅', label: 'Left view', meta: 'Main Bldg', action: () => focusView('left', null) });
      items.push({ icon: '➡', label: 'Right view', meta: 'Main Bldg', action: () => focusView('right', null) });
    }

    // the model export (model-export.js): the whole scene, or the selected objects, as a file
    const exportList = exportItems?.({ hasSelection: hasSceneDoc && hasSelection, count: selIds.length }) || [];
    if (exportList.length) items.push('---', ...exportList);

    // the walk simulation (walk-sim.js): its start point where the menu opened, or play from it
    const walkItems = walkSim?.(clientX, clientY) || [];
    if (walkItems.length) items.push('---', ...walkItems);

    if (runPath) return runItem(items, runPath, hasSceneDoc && hasSelection);

    const menu = document.createElement('div');
    menu.className = 'rta-ctx-menu';
    menu.setAttribute('role', 'menu');
    const hdr = document.createElement('div');
    hdr.className = 'rta-ctx-hdr';
    if (hasSceneDoc && hasSelection) {
      const pName = selLayers[0]?.name || (selIds.length === 1 ? 'Foliage' : `${selIds.length} objects`);
      hdr.textContent = selIds.length > 1 ? `${selIds.length} Objects Selected` : pName;
    } else if (hasSceneDoc) {
      hdr.textContent = `3D Scene · ${layers.length} Objects`;
    } else {
      hdr.textContent = '3D Viewport';
    }
    menu.appendChild(hdr);

    for (const item of items) {
      if (item === '---') {
        const d = document.createElement('div');
        d.className = 'rta-ctx-div';
        menu.appendChild(d);
        continue;
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rta-ctx-item' + (item.danger ? ' danger' : '');
      btn.disabled = !!item.disabled;
      const right = item.submenu
        ? `<span class="rta-ctx-meta">${item.meta ? item.meta + ' ' : ''}</span><span class="rta-ctx-arrow">▸</span>`
        : (item.meta ? `<span class="rta-ctx-meta">${item.meta}</span>` : '');
      btn.innerHTML = `<span class="rta-ctx-lbl">${item.icon ? `<span class="rta-ctx-ico">${item.icon}</span>` : ''}<span>${item.label}</span></span><span style="display:inline-flex;align-items:center;gap:4px">${right}</span>`;
      if (item.submenu && !item.disabled) {
        btn.addEventListener('pointerenter', () => openSubmenu(btn, item.submenu));
        btn.onclick = e => { e.stopPropagation(); openSubmenu(btn, item.submenu); };
      } else {
        btn.addEventListener('pointerenter', () => closeSub());
        btn.onclick = () => { closeMenu(); item.action?.(); };
      }
      menu.appendChild(btn);
    }

    document.body.appendChild(menu);
    const mr = menu.getBoundingClientRect();
    let left = clientX;
    let top = clientY;
    if (left + mr.width > window.innerWidth - 8) left = Math.max(8, window.innerWidth - mr.width - 8);
    if (top + mr.height > window.innerHeight - 8) top = Math.max(8, window.innerHeight - mr.height - 8);
    menu.style.left = left + 'px';
    menu.style.top = top + 'px';
    menuEl = menu;
  }

  host.addEventListener('pointerdown', e => {
    if (e.button === 2 && is3DActive?.()) {
      if (e.target?.closest?.('.rta-ctx-menu, .rta-ctx-sub, input, textarea, select')) return;
      rDown = [e.clientX, e.clientY];
    }
  }, true);

  // Prevent browser native context menu on the 3D viewport across all OSes.
  host.addEventListener('contextmenu', e => {
    if (!is3DActive?.()) return;
    if (e.target?.closest?.('.rta-ctx-menu, .rta-ctx-sub, input, textarea, select')) return;
    e.preventDefault();
    e.stopPropagation();
  }, true);

  // The menu opens on the button's release; on Windows the browser's own menu comes after that
  // release, over the element now under the pointer: this menu (outside the view). Not there either.
  window.addEventListener('contextmenu', e => {
    if (e.target?.closest?.('.rta-ctx-menu, .rta-ctx-sub')) e.preventDefault();
  }, true);

  // Open on right-button pointerup when cursor moved <= 6px (works consistently on Windows,
  // Linux, and macOS, while letting right-drag > 6px pan OrbitControls cleanly).
  window.addEventListener('pointerup', e => {
    if (e.button !== 2 || !rDown) return;
    const start = rDown;
    rDown = null;
    if (!is3DActive?.()) return;
    if (Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 6) return;
    openMenu(e.clientX, e.clientY);
  }, true);

  window.addEventListener('pointerdown', e => {
    if (!menuEl) return;
    if (menuEl.contains(e.target) || subEl?.contains(e.target)) return;
    closeMenu();
  }, true);
  window.addEventListener('keydown', e => { if (e.key === 'Escape' && menuEl) closeMenu(); });
  window.addEventListener('view3d', e => { if (!e.detail) closeMenu(); });

  window.rtaRunViewportMenuItem = path => openMenu(0, 0, Array.isArray(path) ? path : [path]);
  return { close: closeMenu, openAt: openMenu };
}
