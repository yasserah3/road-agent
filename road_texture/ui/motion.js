// Motion for work in progress (looks only; reads what the app already shows, changes nothing):
//  * the console's job lines ("Training: stage · 42% · …") get an animated gradient bar: filled
//    to the percentage, or a moving shimmer while the share is not known; green flash when done,
//    red when stopped;
//  * a thin gradient strip under the top bar and a pulsing dot in the status bar while anything
//    runs (a job line, or a status line ending in "…");
//  * the button that started the work turns busy (a spinner) until it is enabled again or its job
//    ends, then flashes a check; the viewer the work fills shows a soft shimmer meanwhile.
(function(){
  'use strict';
  const doc = document, body = () => doc.body;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  // ---- job lines in the console
  // classes changed only when they differ: setting one that is there already is still a change to
  // an observer, which would call this again and again
  const cls = (el, name, on) => { if (el.classList.contains(name) !== on) el.classList.toggle(name, on); };
  function readJob(li) {
    const m = li.textContent.match(/·\s*(\d{1,3})%/);
    if (m) { const p = Math.min(100, +m[1]) + '%'; if (li.style.getPropertyValue('--rta-p') !== p) li.style.setProperty('--rta-p', p); cls(li, 'rta-indet', false); }
    else cls(li, 'rta-indet', true);
  }
  const jobs = new Set();
  function watchLog(log) {
    const seen = new WeakSet();
    const scan = () => {
      for (const li of log.querySelectorAll('li')) {
        if (li.classList.contains('job')) { cls(li, 'rta-job', true); readJob(li); jobs.add(li); seen.add(li); }
        else if (seen.has(li) && jobs.has(li)) {
          jobs.delete(li); cls(li, 'rta-job', false); cls(li, 'rta-indet', false);
          cls(li, li.classList.contains('bad') ? 'rta-stopped' : 'rta-finished', true);
          setTimeout(() => li.classList.remove('rta-finished', 'rta-stopped'), 1600);
          jobEnded(li);
        }
      }
      working();
    };
    new MutationObserver(scan).observe(log, {childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class']});
    scan();
  }

  // ---- the page is working
  let statusBusy = false;
  // an imported scene opening or saving: its panel locks every button meanwhile
  const sceneBusy = () => { const b = doc.getElementById('newImportedScene'); return !!(b && b.disabled) || doc.body.classList.contains('rta-scene-opening'); };
  function working() {
    const on = jobs.size > 0 || statusBusy || busyButtons.size > 0 || sceneBusy();
    cls(body(), 'rta-working', on);
  }
  function watchStatus(el) {
    const read = () => { statusBusy = /…\s*$|\.\.\.\s*$/.test(el.textContent || ''); working(); };
    new MutationObserver(read).observe(el, {childList: true, characterData: true, subtree: true}); read();
  }

  // ---- the button that started it
  const busyButtons = new Map();            // button -> {since, job}
  const VIEW = {btnGenerate: 'genVp', btnUpdate2d: 'genVp', btnNext: 'genVp', btnTrain: 'trainVp', btnPrime: 'trainVp', btnJunctions: 'trainVp',
                btnScene3d: 'view3d', btnScene3dUpdate: 'view3d', btnGenJunctions: 'genVp', btnCoords: 'genVp'};
  let lastClick = null;
  doc.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('button.btn, .btn');
    if (!b || b.disabled) return;
    lastClick = {b, t: performance.now()};
    // a button that disables itself right away is working: busy until it is enabled again
    const obs = new MutationObserver(() => { if (b.disabled) { obs.disconnect(); setBusy(b, true); } });
    obs.observe(b, {attributes: true, attributeFilter: ['disabled']});
    setTimeout(() => obs.disconnect(), 30000);    // some work disables its button only after a first step
  }, true);
  // hold: optional test that keeps the button busy while it is true (work the page cannot see)
  function setBusy(b, on, hold) {
    if (on) {
      if (busyButtons.has(b)) { if (hold) busyButtons.get(b).hold = hold; working(); return; }
      busyButtons.set(b, {since: performance.now(), hold});
      b.classList.add('rta-busy'); b.setAttribute('aria-busy', 'true');
      const v = VIEW[b.id] && doc.getElementById(VIEW[b.id]); if (v) v.classList.add('rta-loading');
      const off = new MutationObserver(() => { const st = busyButtons.get(b); if (!b.disabled && !st?.job && !st?.hold?.()) { off.disconnect(); setBusy(b, false); } });
      off.observe(b, {attributes: true, attributeFilter: ['disabled']});
      busyButtons.get(b).off = off;
      setTimeout(() => { if (busyButtons.has(b)) setBusy(b, false); }, 30 * 60 * 1000);       // never stuck
    } else {
      const st = busyButtons.get(b); if (!st) return;
      st.off?.disconnect(); busyButtons.delete(b);
      b.classList.remove('rta-busy'); b.removeAttribute('aria-busy');
      const v = VIEW[b.id] && doc.getElementById(VIEW[b.id]); if (v && ![...busyButtons.keys()].some(x => VIEW[x.id] === VIEW[b.id])) v.classList.remove('rta-loading');
      if (performance.now() - st.since > 400 && !reduced.matches) { b.classList.add('rta-done'); setTimeout(() => b.classList.remove('rta-done'), 900); }
    }
    working();
  }
  // busy only while something says it is working: a job, a status ending in "…" (the page's, or
  // one in the button's own panel); a button disabled for another reason does not spin
  const panelWorking = b => {
    const box = b.closest('.panel,section,dialog,aside') || doc.body;
    return [...box.querySelectorAll('[role=status],.note,[id$=Note],[id$=Status],[id$=Info],[data-status]')]
      .some(n => /(…|\.\.\.)\s*$/.test((n.textContent || '').trim()));
  };
  setInterval(() => {
    for (const [b, st] of busyButtons) {
      if (st.job || jobs.size || statusBusy || panelWorking(b) || st.hold?.()) { st.quiet = 0; continue; }
      st.quiet = (st.quiet || 0) + 1;
      if (st.quiet >= 3 || !b.isConnected) setBusy(b, false);
    }
  }, 800);
  // a job that starts just after a click belongs to that button
  const jobOwner = new WeakMap();
  const ownJobs = log => new MutationObserver(list => {
    for (const m of list) for (const n of m.addedNodes) {
      if (n.nodeType === 1 && n.matches('li.job') && lastClick && performance.now() - lastClick.t < 1500) {
        jobOwner.set(n, lastClick.b); setBusy(lastClick.b, true);
        const st = busyButtons.get(lastClick.b); if (st) st.job = n;
      }
    }
  }).observe(log, {childList: true});
  function jobEnded(li) {
    const b = jobOwner.get(li); if (!b) return;
    const st = busyButtons.get(b); if (st) st.job = null;
    if (!b.disabled) setBusy(b, false);
  }

  const start = () => {
    const log = doc.getElementById('log'); if (log) { ownJobs(log); watchLog(log); }
    const status = doc.getElementById('status'); if (status) watchStatus(status);
    // the imported-scene panel is made a moment after the page: watch its lock when it is there
    const sceneWatch = (tries = 40) => { const b = doc.getElementById('newImportedScene');
      if (b) new MutationObserver(working).observe(b, {attributes: true, attributeFilter: ['disabled']}); else if (tries) setTimeout(() => sceneWatch(tries - 1), 250); };
    sceneWatch();
    const strip = doc.createElement('div'); strip.className = 'rta-strip'; strip.setAttribute('aria-hidden', 'true'); body().append(strip);
  };
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();
  window.roadMotion = {busy: setBusy};          // for a look at the busy state by hand (screenshots, checks)
})();
