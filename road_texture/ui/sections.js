// Sections: every side panel folds open and closed from its title (a smooth slide, remembered),
// and the panels of a column stand in named groups in workflow order. Only looks: panels are
// ordered with CSS `order` (none is moved in the page), nothing an element's code relies on
// changes, and a folded panel opens by itself when the app shows something new inside it.
(function(){
  'use strict';
  const doc = document, KEY = 'rta.sections.v1';
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (_) { saved = {}; }
  const store = () => { try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (_) {} };

  // groups by tab (pane id) and column: [name, title patterns], in workflow order
  const GROUPS = {
    'pane-train': {left: [['Teach', [/^Prime/, /^Training pairs/]]], right: [['Check', [/^Isolated noise/, /^Alignment/]], ['Results', [/^Training results/, /^Priming results/, /^Junctions/, /^Memory/]]]},
    'pane-generate': {left: [
      ['Map', [/^Imported 3D scene/, /^Input/, /^Large road areas/, /^Project Area/, /^Layout/]],
      ['Objects & plants', [/^Assets/, /^Objects/, /^Foliage/, /^HTML scene objects/]],
      ['Roads & generate', [/^Settings/, /^Decals/, /^Bridges/]],
      ['Review', [/^Review/]]],
      right: [['Result', [/^Mask/, /^Layers/, /^Inspector/]]]},
    'pane-view3d': {left: [
      ['Scene', [/^Independent imported scene/, /^3D scene/, /^Linked HTML/, /^Layout surfaces/, /^Plants/, /^Traffic/]],
      ['Light & sky', [/^Sky/, /^Time of day/, /^Light/, /^Baked light/, /^Reflection/, /^Look/]],
      ['View & render', [/^View/, /^Ground plane/, /^Photo render/]]]},
    'pane-memory': {left: [['Memory', [/^Libraries/, /^Memory/]]]},
  };
  // folded the first time (rarely needed); afterwards each panel remembers how it was left
  const FOLDED = [/^Project Area/, /^Layout$/, /^Large road areas/, /^Decals/, /^Bridges/, /^HTML scene objects/, /^Priming results/, /^Junctions/,
                  /^Photo render/, /^Baked light/, /^Look/, /^Ground plane/, /^Linked HTML/, /^Layout surfaces/];

  const titleOf = panel => {
    const h = panel.querySelector(':scope > .panel-h'); if (!h) return '';
    const c = h.cloneNode(true); c.querySelectorAll('small,button,select,input,.rta-bang').forEach(x => x.remove());
    return c.textContent.replace(/\s+/g, ' ').trim();
  };
  const keyOf = panel => (panel.closest('.tabpane')?.id || '') + '|' + (panel.id || titleOf(panel));
  const isFolded = panel => panel.classList.contains('rta-folded-panel');

  function setFolded(panel, folded, remember = true) {
    if (isFolded(panel) === folded) return;
    panel.classList.toggle('rta-folded-panel', folded);
    const h = panel.querySelector(':scope > .panel-h');
    if (h) h.setAttribute('aria-expanded', String(!folded));
    if (remember) { saved[keyOf(panel)] = folded; store(); }
    groupCounts();
  }

  function adopt(panel) {
    if (panel.dataset.rtaSection) return;
    const h = panel.querySelector(':scope > .panel-h'), title = titleOf(panel);
    if (!h || !title) return;
    panel.dataset.rtaSection = '1';
    h.classList.add('rta-foldable'); h.setAttribute('role', 'button'); h.tabIndex = 0; h.setAttribute('aria-expanded', 'true');
    const toggle = e => {
      if (e.target.closest('button:not(.panel-h),input,select,textarea,a,label,summary,.rta-bang')) return;
      e.preventDefault(); setFolded(panel, !isFolded(panel));
    };
    h.addEventListener('click', toggle);
    h.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === h) toggle(e); });
    const k = keyOf(panel);
    const fold = k in saved ? saved[k] : FOLDED.some(r => r.test(title));
    if (fold) setFolded(panel, true, false);
    // something new shown inside a folded panel (the app revealing a section): open it
    new MutationObserver(list => {
      if (!isFolded(panel)) return;
      if (list.some(m => m.type === 'attributes' && m.attributeName === 'hidden' && !m.target.hidden && m.target !== panel && !m.target.closest('.rta-tip,.rta-help')))
        setFolded(panel, false);
    }).observe(panel, {attributes: true, attributeFilter: ['hidden'], subtree: true});
  }

  // ---- groups: CSS order within the column, a heading before each group
  function arrange(col, groups) {
    const panels = [...col.querySelectorAll(':scope > .panel')];
    const headings = new Map([...col.querySelectorAll(':scope > .rta-group')].map(g => [g.dataset.name, g]));
    const used = new Set();
    panels.forEach((p, i) => {
      const t = titleOf(p), gi = groups.findIndex(([, pats]) => pats.some(r => r.test(t)));
      const at = gi < 0 ? groups.length : gi, within = gi < 0 ? i : groups[gi][1].findIndex(r => r.test(t));
      p.style.order = String((at + 1) * 100 + within);
      p.dataset.rtaGroup = gi < 0 ? 'More' : groups[gi][0];
      used.add(p.dataset.rtaGroup);
    });
    [...groups.map(g => g[0]), 'More'].forEach((name, gi) => {
      let hd = headings.get(name);
      if (!used.has(name)) { if (hd) hd.hidden = true; return; }
      if (name === 'More' && used.size === 1) { if (hd) hd.hidden = true; return; }   // one group only: no heading needed
      if (!hd) {
        hd = doc.createElement('button'); hd.type = 'button'; hd.className = 'rta-group'; hd.dataset.name = name;
        hd.innerHTML = '<span class="rta-group-name"></span><span class="rta-group-count"></span>';
        hd.querySelector('.rta-group-name').textContent = name;
        hd.title = 'Fold or open every panel of ' + name;
        hd.addEventListener('click', () => {
          const mine = [...col.querySelectorAll(':scope > .panel')].filter(p => p.dataset.rtaGroup === name && !p.hidden && p.dataset.rtaSection);
          const open = mine.some(p => !isFolded(p));
          mine.forEach(p => setFolded(p, open));
        });
        col.append(hd);
      }
      hd.hidden = false; hd.style.order = String((gi + 1) * 100 - 1);
    });
    groupCounts();
  }
  function groupCounts() {
    doc.querySelectorAll('.rta-group').forEach(hd => {
      const col = hd.parentElement; if (!col) return;
      const mine = [...col.querySelectorAll(':scope > .panel')].filter(p => p.dataset.rtaGroup === hd.dataset.name && !p.hidden);
      const folded = mine.filter(isFolded).length;
      hd.querySelector('.rta-group-count').textContent = folded ? `${mine.length - folded}/${mine.length} open` : '';
      hd.classList.toggle('all-folded', mine.length > 0 && folded === mine.length);
    });
  }

  function run() {
    doc.querySelectorAll('.tabpane .panel').forEach(adopt);
    for (const [pane, cols] of Object.entries(GROUPS)) {
      const root = doc.getElementById(pane); if (!root) continue;
      for (const [cls, groups] of Object.entries(cols)) {
        const col = root.querySelector(':scope > .' + cls); if (col && getComputedStyle(col).display === 'flex') arrange(col, groups);
      }
    }
  }
  let pending = 0;
  const later = () => { if (!pending) pending = requestAnimationFrame(() => { pending = 0; run(); }); };
  const start = () => {
    run();
    new MutationObserver(list => { if (list.some(m => [...m.addedNodes].some(n => n.nodeType === 1 && (n.matches?.('.panel') || n.querySelector?.('.panel'))))) later(); })
      .observe(doc.body, {childList: true, subtree: true});
    // panels whose title changes (counts) keep their group; hidden panels update the counts
    new MutationObserver(() => groupCounts()).observe(doc.body, {attributes: true, attributeFilter: ['hidden'], subtree: true});
  };
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();
  window.roadSections = {fold: setFolded, refresh: run};
})();
