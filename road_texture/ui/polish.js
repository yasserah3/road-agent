// Small finishing touches (loaded last; looks and labels only: no element's id, handler, value or
// state changes):
//  * the empty 3D view says what to do first, until a scene is shown;
//  * controls the page left without a name get one for screen readers;
//  * the tabs move with the arrow keys (Home and End too), as tabs do;
//  * the web export gets a panel of its own at the end of the 3D column: its existing elements
//    are moved there unchanged (same ids, same handlers), the toolkits under a folded "More";
//  * the main action looks "not ready" (and its tooltip says why) while there is nothing to export;
//  * saved scenes with the same name are told apart in the list (the option values stay).
(function(){
  'use strict';
  const doc = document;

  // ---- the empty 3D view
  function emptyView() {
    const host = doc.getElementById('view3d'), msg = doc.getElementById('view3dMsg'), loaded = doc.getElementById('btnPhoto');
    const box = host && host.parentElement; if (!box) return;
    const el = doc.createElement('div'); el.className = 'rta-empty'; el.setAttribute('aria-hidden', 'true');
    el.innerHTML = '<div><b>No scene yet</b>Open a saved scene, or Generate 3D scene from your last texture.</div>';
    box.append(el);
    // shown while nothing is loaded (Render photo stays off until a scene is), nothing is being
    // built and the viewer has no message of its own
    const update = () => {
      const empty = !!(loaded && loaded.disabled) && !(msg && msg.textContent.trim()) && !host.classList.contains('rta-loading')
        && !doc.body.classList.contains('rta-working');
      if (el.hidden === empty) el.hidden = !empty;
    };
    if (loaded) new MutationObserver(update).observe(loaded, {attributes: true, attributeFilter: ['disabled']});
    if (msg) new MutationObserver(update).observe(msg, {childList: true, characterData: true, subtree: true});
    new MutationObserver(update).observe(host, {attributes: true, attributeFilter: ['class']});
    new MutationObserver(update).observe(doc.body, {attributes: true, attributeFilter: ['class']});
    update();
  }

  // ---- names for controls that have none
  const NAMES = {swMax: 'Sidewalk width, maximum (m)'};
  function names() {
    for (const [id, name] of Object.entries(NAMES)) {
      const el = doc.getElementById(id);
      if (el && !el.hasAttribute('aria-label') && !el.hasAttribute('aria-labelledby')) el.setAttribute('aria-label', name);
    }
  }

  // ---- arrow keys on the tabs
  function tabKeys() {
    const list = doc.querySelector('.tabs[role=tablist]'); if (!list) return;
    list.addEventListener('keydown', e => {
      const tabs = [...list.querySelectorAll('[role=tab]')].filter(t => !t.hidden && t.getClientRects().length);
      const i = tabs.indexOf(doc.activeElement); if (i < 0) return;
      const to = {ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1}[e.key];
      if (to === undefined) return;
      e.preventDefault();
      const t = tabs[(to + tabs.length) % tabs.length];
      t.focus(); t.click();
    });
  }

  // ---- the web export: a panel of its own, the last of the 3D column
  function exportPanel() {
    const head = doc.querySelector('#pane-view3d .web-export-head'), last = doc.getElementById('mobileExportResult');
    const col = doc.querySelector('#pane-view3d > .left');
    if (!head || !last || !col || doc.getElementById('rtaExportPanel')) return;
    const panel = doc.createElement('section'); panel.className = 'panel'; panel.id = 'rtaExportPanel';
    panel.innerHTML = '<div class="panel-h">Export</div><div class="panel-b"></div>';
    const body = panel.querySelector('.panel-b');
    // from the "Web export" heading to the mobile result, in their order
    const move = [];
    for (let n = head; n; n = n.nextElementSibling) { move.push(n); if (n === last) break; }
    if (move.at(-1) !== last) return;
    body.append(...move);
    // the toolkits are not export: under a folded "More" at the end
    const ui = body.querySelector('#btnUIToolkit'), ed = body.querySelector('#btnEditorToolkit');   // not in the page yet
    if (ui && ed) {
      const more = doc.createElement('div'); more.className = 'web-export-section rta-more'; more.textContent = 'More';
      const row = doc.createElement('div'); row.className = 'btn-row'; row.append(ui, ed);
      body.append(more, row);
    }
    col.append(panel);
  }

  // ---- the main action, not ready yet: no scene shown, or no project name
  function readiness() {
    const btn = doc.getElementById('btnExportWeb'), loaded = doc.getElementById('btnPhoto'), name = doc.getElementById('webProjectName');
    if (!btn) return;
    const update = () => {
      const why = loaded && loaded.disabled ? 'Open or generate a scene first.' : name && !name.value.trim() ? 'Name the project first (Project name).' : '';
      const off = !!why && !btn.disabled;
      if (btn.classList.contains('rta-notready') !== off) btn.classList.toggle('rta-notready', off);
      if (off) btn.dataset.rtaWhy = why; else delete btn.dataset.rtaWhy;
    };
    if (loaded) new MutationObserver(update).observe(loaded, {attributes: true, attributeFilter: ['disabled']});
    new MutationObserver(update).observe(btn, {attributes: true, attributeFilter: ['disabled']});
    if (name) { name.addEventListener('input', update); name.addEventListener('change', update); }
    update();
  }

  // ---- saved scenes with the same name: the short id after the name (the value stays the id)
  function sceneNames() {
    const sel = doc.getElementById('importedSceneChoice'); if (!sel) return false;
    const mark = () => {
      const opts = [...sel.options].filter(o => o.value);
      const base = o => o.dataset.rtaName || o.textContent;
      const count = {}; opts.forEach(o => { count[base(o)] = (count[base(o)] || 0) + 1; });
      for (const o of opts) {
        const want = count[base(o)] > 1 ? base(o) + ' · ' + o.value.slice(0, 6) : base(o);
        if (o.textContent !== want) { o.dataset.rtaName = base(o); o.textContent = want; }
      }
    };
    new MutationObserver(mark).observe(sel, {childList: true});
    mark();
    return true;
  }
  // the imported-scene panel is made by its module, a moment after the page
  function whenReady(test, tries = 40) { if (!test() && tries > 0) setTimeout(() => whenReady(test, tries - 1), 250); }

  // ---- names for the scale fields of the object and plant lists
  function listNames() {
    for (const id of ['objList', 'folList']) {
      const list = doc.getElementById(id); if (!list) continue;
      const name = () => list.querySelectorAll('.bridge-item').forEach(row => {
        const input = row.querySelector('input[type=number]'), label = (row.querySelector('span')?.firstChild?.textContent || '').trim();
        if (input && label && input.getAttribute('aria-label') !== 'Scale of ' + label) input.setAttribute('aria-label', 'Scale of ' + label);
      });
      new MutationObserver(name).observe(list, {childList: true}); name();
    }
  }

  const start = () => {
    exportPanel(); emptyView(); names(); tabKeys(); readiness(); listNames();
    whenReady(sceneNames);
    window.roadSections?.refresh();
  };
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();
})();
