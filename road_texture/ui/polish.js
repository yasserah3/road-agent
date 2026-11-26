// Small finishing touches (loaded last; looks and labels only: no element's id, handler, value or
// state changes):
//  * the empty 3D view says what to do first, until a scene is shown;
//  * controls the page left without a name get one for screen readers;
//  * the tabs move with the arrow keys (Home and End too), as tabs do;
//  * the web export gets a panel of its own at the end of the 3D column: its existing elements
//    are moved there unchanged (same ids, same handlers), the toolkits under a folded "More";
//  * the main action looks "not ready" (and its tooltip says why) while there is nothing to export;
//  * saved scenes with the same name are told apart in the list (the option values stay);
//  * each tab's main action rides a footer pinned to the foot of its column (the real button,
//    moved there: same id, same handler), so it is in reach whatever is scrolled;
//  * opening a saved scene shows its work until the scene is shown, and says so to screen readers;
//  * on the 3D tab the bottom card shows the scene's own summary instead of the 2D texture's.
(function(){
  'use strict';
  const doc = document;

  // ---- the empty 3D view
  function emptyView() {
    const host = doc.getElementById('view3d'), msg = doc.getElementById('view3dMsg'), loaded = doc.getElementById('btnPhoto');
    const box = host && host.parentElement; if (!box) return;
    const el = doc.createElement('div'); el.className = 'rta-empty'; el.setAttribute('aria-hidden', 'true');
    el.innerHTML = '<div><b>No scene yet</b><span>Open a saved scene, or Generate 3D scene from your last texture.</span></div>';
    box.append(el);
    // an opened scene with no objects says so (Render photo stays off for it, so it would read as none)
    let emptyScene = null;
    window.addEventListener('rta-scene-shown', e => { emptyScene = e.detail && !e.detail.objects ? e.detail : null; update(); });
    window.addEventListener('rta-scene-failed', () => { emptyScene = null; update(); });
    // shown while nothing is loaded (Render photo stays off until a scene is), nothing is being
    // built and the viewer has no message of its own
    const update = () => {
      const empty = !!(loaded && loaded.disabled) && !(msg && msg.textContent.trim()) && !host.classList.contains('rta-loading')
        && !doc.body.classList.contains('rta-working');
      if (emptyScene && !(loaded && loaded.disabled)) emptyScene = null;            // objects arrived
      const b = el.querySelector('b'), span = el.querySelector('span');
      if (emptyScene) { b.textContent = 'This scene is empty'; span.textContent = 'Import objects… adds models to it.'; }
      else { b.textContent = 'No scene yet'; span.textContent = 'Open a saved scene, or Generate 3D scene from your last texture.'; }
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
  let exportWhy = '';
  function readiness() {
    const btns = ['btnExportWeb', 'btnExportMobile'].map(id => doc.getElementById(id)).filter(Boolean);
    const loaded = doc.getElementById('btnPhoto'), name = doc.getElementById('webProjectName');
    if (!btns.length) return;
    const update = () => {
      const why = exportWhy = loaded && loaded.disabled ? 'Open or generate a scene first.' : name && !name.value.trim() ? 'Name the project first (Project name).' : '';
      for (const btn of btns) {
        const off = !!why && !btn.disabled;
        if (btn.classList.contains('rta-notready') !== off) btn.classList.toggle('rta-notready', off);
        if (off) btn.dataset.rtaWhy = why; else delete btn.dataset.rtaWhy;
      }
      sceneCard();
    };
    if (loaded) new MutationObserver(update).observe(loaded, {attributes: true, attributeFilter: ['disabled']});
    for (const btn of btns) new MutationObserver(update).observe(btn, {attributes: true, attributeFilter: ['disabled']});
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

  // ---- the main action of a tab in a footer pinned to the foot of its column
  function docks() {
    for (const [pane, id] of [['pane-generate', 'btnGenerate'], ['pane-view3d', 'btnExportWeb']]) {
      const col = doc.querySelector('#' + pane + ' > .left'), btn = doc.getElementById(id);
      if (!col || !btn || btn.closest('.rta-dock')) continue;
      const dock = doc.createElement('div'); dock.className = 'rta-dock'; dock.dataset.for = id;
      dock.append(btn); col.append(dock);
    }
  }

  // ---- a screen reader hears what the page is doing (quietly)
  const live = doc.createElement('div'); live.className = 'rta-sr'; live.setAttribute('role', 'status'); live.setAttribute('aria-live', 'polite');
  const say = text => { if (!live.isConnected) doc.body.append(live); live.textContent = text; };

  // ---- opening a saved scene: working until the scene is shown (Render photo comes on), it fails,
  // or two minutes pass
  function sceneOpening() {
    const open = doc.getElementById('openImportedScene'), loaded = doc.getElementById('btnPhoto'), status = doc.getElementById('importedSceneStatus');
    const view = doc.getElementById('view3d');
    if (!open || !loaded) return false;
    let timer = 0, watch = null;
    const end = shown => {
      if (!doc.body.classList.contains('rta-scene-opening')) return;
      doc.body.classList.remove('rta-scene-opening'); view?.classList.remove('rta-loading');
      clearTimeout(timer); watch?.disconnect(); window.roadMotion?.busy(open, false);
      say(shown ? 'Scene shown.' : 'The scene did not open.');
    };
    open.addEventListener('click', () => {
      const choice = doc.getElementById('importedSceneChoice');
      if (!choice || !choice.value) return;
      doc.body.classList.add('rta-scene-opening'); view?.classList.add('rta-loading');
      window.roadMotion?.busy(open, true, () => doc.body.classList.contains('rta-scene-opening'));
      say('Opening the scene…');
      const was = loaded.disabled;
      watch = new MutationObserver(() => { if (!loaded.disabled) end(true); });
      watch.observe(loaded, {attributes: true, attributeFilter: ['disabled']});
      if (!was) setTimeout(() => end(true), 1500);       // a scene was shown already: Render photo stays on
      // the 3D tab says when the scene is shown (an empty one too: Render photo stays off) or failed
      const shown = () => end(true), failed = () => end(false);
      window.addEventListener('rta-scene-shown', shown, {once: true}); window.addEventListener('rta-scene-failed', failed, {once: true});
      if (status) new MutationObserver((_, o) => { if (/could not|failed|error/i.test(status.textContent)) { o.disconnect(); end(false); } }).observe(status, {childList: true, characterData: true, subtree: true});
      timer = setTimeout(() => end(true), 120000);
    }, true);
    return true;
  }

  // ---- the 3D tab's bottom card: the scene's own summary
  let card = null, openEmpty = null;
  window.addEventListener('rta-scene-shown', e => { openEmpty = e.detail && !e.detail.objects ? e.detail : null; if (card) sceneCard(); });
  window.addEventListener('rta-scene-failed', () => { openEmpty = null; if (card) sceneCard(); });
  function sceneCard() {
    const info = doc.querySelector('.bottom .panel.info'); if (!info) return;
    if (!card) {
      card = doc.createElement('div'); card.className = 'rta-scene';
      card.innerHTML = '<div class="panel-h">Scene</div><div class="panel-b"><dl class="kv"></dl></div>';
      info.append(card);
      const again = () => sceneCard();
      for (const id of ['importedSceneLayerCount', 'importedSceneChoice', 'bakeOn', 'bakeNote']) {
        const el = doc.getElementById(id); if (el) new MutationObserver(again).observe(el, {childList: true, characterData: true, subtree: true, attributes: true});
      }
      const plants = doc.getElementById('plantsPanel'); if (plants) new MutationObserver(again).observe(plants, {childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['hidden']});
      doc.getElementById('bakeOn')?.addEventListener('change', again);
    }
    const loaded = doc.getElementById('btnPhoto'), shown = !!(loaded && !loaded.disabled) || !!openEmpty;
    const choice = doc.getElementById('importedSceneChoice'), opt = choice && choice.selectedOptions[0];
    const objects = (doc.getElementById('importedSceneLayerCount')?.textContent.match(/(\d[\d,]*)\s+objects?/) || [])[1];
    const plantsPanel = doc.getElementById('plantsPanel'), stats = plantsPanel && !plantsPanel.hidden && plantsPanel.querySelector('[data-stats]')?.textContent || '';
    const bake = doc.getElementById('bakeOn');
    // on the road scene the imported objects ride on top of it (polish keeps the two apart)
    const onRoad = window.roadObjects?.kind?.() === 'road', extra = onRoad ? window.roadObjects.doc?.() : null;
    const rows = [
      ['Scene', !shown ? 'none yet' : onRoad ? 'road scene' : (opt && opt.value ? (opt.dataset.rtaName || opt.textContent) : 'shown')],
      ['Objects', openEmpty && !(loaded && !loaded.disabled) ? 'none yet' : !shown ? '—' : onRoad ? (extra && extra.objects ? `${extra.objects} imported on the road` : 'from the road build') : objects || '—'],
      ['Plants', shown && stats ? stats.split(':')[0] : '—'],
      ['Baked light', !bake || bake.disabled ? 'none' : bake.checked ? 'on' : 'off'],
      ['Export', exportWhy ? exportWhy.replace(/ first.*$/, '').replace(/^Open or generate a scene$/, 'needs a scene').replace(/^Name the project$/, 'needs a project name') : 'ready'],
    ];
    const dl = card.querySelector('dl'); dl.replaceChildren();
    for (const [k, v] of rows) { const dt = doc.createElement('dt'); dt.textContent = k; const dd = doc.createElement('dd'); dd.textContent = v; dl.append(dt, dd); }
  }

  const start = () => {
    docks(); exportPanel(); emptyView(); names(); tabKeys(); readiness(); listNames();
    whenReady(sceneOpening);
    whenReady(sceneNames);
    window.roadSections?.refresh();
  };
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();
})();
