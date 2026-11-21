// Small finishing touches (loaded last; looks and labels only: no element's id, handler, value or
// state changes):
//  * the empty 3D view says what to do first, until a scene is shown;
//  * controls the page left without a name get one for screen readers;
//  * the tabs move with the arrow keys (Home and End too), as tabs do.
(function(){
  'use strict';
  const doc = document;

  // ---- the empty 3D view
  function emptyView() {
    const host = doc.getElementById('view3d'), msg = doc.getElementById('view3dMsg'), loaded = doc.getElementById('btnPhoto');
    const box = host && host.parentElement; if (!box) return;
    const el = doc.createElement('div'); el.className = 'rta-empty'; el.setAttribute('aria-hidden', 'true');
    el.innerHTML = '<div><b>No scene yet</b>Generate 3D scene builds your last texture.</div>';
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

  const start = () => { emptyView(); names(); tabKeys(); };
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();
})();
