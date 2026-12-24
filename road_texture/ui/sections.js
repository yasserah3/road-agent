// Sections: every side panel folds open and closed from its title (a smooth slide, remembered),
// and the panels of a column stand in named groups in workflow order. Only looks: panels are
// ordered with CSS `order` and placed in the same order in the page (so the keyboard follows the
// screen; ids, handlers and contents unchanged), and a folded panel opens by itself when the app
// shows something new inside it.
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
      ['Scene', [/^Project workspace/, /^Independent imported scene/, /^3D scene/, /^Assets/, /^Scene assets/, /^Linked HTML/, /^Layout surfaces/, /^Plants/, /^Parallax/, /^Decals/, /^Traffic/, /^Project levels/]],
      ['Light & sky', [/^Sky/, /^Time of day/, /^Weather/, /^Light/, /^Baked light/, /^Baked ERT/, /^Reflection/, /^Look/]],
      ['View & render', [/^View/, /^Terrain/, /^Ground plane/, /^Render/, /^Photo render/]],
      ['Export', [/^Export$/]]]},
    'pane-memory': {left: [['Memory', [/^Libraries/, /^Memory/]]]},
  };
  // folded the first time (rarely needed); afterwards each panel remembers how it was left
  const FOLDED = [/^Project Area/, /^Layout$/, /^Large road areas/, /^Decals/, /^Bridges/, /^HTML scene objects/, /^Priming results/, /^Junctions/,
                  /^Photo render/, /^Baked light/, /^Look/, /^Ground plane/, /^Linked HTML/, /^Layout surfaces/, /^Traffic/];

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
    // the page order follows the order on screen, so the keyboard goes down the column as it is seen
    // (panels keep their ids, handlers and contents; only their place among their siblings changes)
    // the main-action footer (polish.js) stays the last child: last on screen, last for the keyboard
    const items = [...col.querySelectorAll(':scope > .panel, :scope > .rta-group, :scope > .rta-dock')];
    const rank = n => n.classList.contains('rta-dock') ? 1e9 : (+n.style.order || 0);
    const sorted = [...items].sort((a, b) => rank(a) - rank(b));
    if (sorted.some((n, i) => n !== items[i])) {
      const focused = doc.activeElement && col.contains(doc.activeElement) ? doc.activeElement : null;
      col.append(...sorted);
      if (focused && focused.isConnected) focused.focus({preventScroll: true});
    }
    groupCounts();
  }
  // ---- filter, as in Unreal's Details panel: small buttons over the column (All and one per group);
  // a group's button shows only that group's panels. Remembered per column. The column's search
  // box still looks through every group, and smart search switches to the group of what it opens.
  const FILTERS = {'pane-view3d': ['left']};
  const SHORT = {'Light & sky': 'Light', 'View & render': 'View'};
  const FILTER_KEY = 'rta.sections.filter.v1';
  let filterSaved = {};
  try { filterSaved = JSON.parse(localStorage.getItem(FILTER_KEY) || '{}') || {}; } catch (_) { filterSaved = {}; }
  const filterKey = col => (col.closest('.tabpane')?.id || '') + '|' + (col.classList.contains('left') ? 'left' : 'right');
  function setFilter(col, name, remember) {
    col.dataset.rtaFilter = name;
    col.classList.toggle('rta-filtering', name !== 'All');
    for (const n of col.querySelectorAll(':scope > .panel, :scope > .rta-group')) {
      const group = n.classList.contains('rta-group') ? n.dataset.name : n.dataset.rtaGroup;
      const off = name !== 'All' && group !== name;
      if (n.classList.contains('rta-filter-off') !== off) n.classList.toggle('rta-filter-off', off);
    }
    col.querySelectorAll('.rta-filter-chip').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.name === name)));
    if (remember) { filterSaved[filterKey(col)] = name; try { localStorage.setItem(FILTER_KEY, JSON.stringify(filterSaved)); } catch (_) {} }
  }
  function filterBar(col, groups) {
    const used = new Set([...col.querySelectorAll(':scope > .panel')].map(p => p.dataset.rtaGroup));
    const names = ['All', ...[...groups.map(g => g[0]), 'More'].filter(n => used.has(n))];
    let bar = col.querySelector('.rta-filter-bar');
    if (!bar) {
      bar = doc.createElement('div'); bar.className = 'rta-filter-bar'; bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Show one group of sections');
      bar.addEventListener('click', e => {
        const b = e.target.closest('.rta-filter-chip'); if (!b) return;
        setFilter(col, b.dataset.name, true);
        col.scrollTop = 0;
      });
    }
    // inside the column's search box (it stays at the top while the column scrolls), else first
    const home = col.querySelector(':scope > .rta-panel-search');
    if (home && bar.parentElement !== home) home.append(bar);
    else if (!home && bar.parentElement !== col) col.prepend(bar);
    if ([...bar.children].map(b => b.dataset.name).join('|') !== names.join('|')) {
      bar.replaceChildren(...names.map(name => {
        const b = doc.createElement('button'); b.type = 'button'; b.className = 'rta-filter-chip'; b.dataset.name = name;
        b.textContent = SHORT[name] || name; b.title = name === 'All' ? 'Show every section' : 'Show only ' + name;
        return b;
      }));
    }
    const want = col.dataset.rtaFilter || filterSaved[filterKey(col)] || 'All';
    setFilter(col, names.includes(want) ? want : 'All', false);
  }
  // a panel hidden by the filter: show its group (smart search going to something inside it)
  function showPanel(panel) {
    const col = panel?.parentElement;
    if (col && panel.classList.contains('rta-filter-off')) setFilter(col, panel.dataset.rtaGroup || 'All', true);
  }

  function groupCounts() {
    doc.querySelectorAll('.rta-group').forEach(hd => {
      const col = hd.parentElement; if (!col) return;
      const mine = [...col.querySelectorAll(':scope > .panel')].filter(p => p.dataset.rtaGroup === hd.dataset.name && !p.hidden);
      const folded = mine.filter(isFolded).length;
      const count = hd.querySelector('.rta-group-count'), text = folded ? `${mine.length - folded}/${mine.length} open` : '';
      if (count.textContent !== text) count.textContent = text;          // unchanged text is not rewritten (it would re-lay out the page)
      hd.classList.toggle('all-folded', mine.length > 0 && folded === mine.length);
    });
  }

  // ---- subsections: inside a long panel, each subheading folds what follows it, up to the next
  // subheading (a class on those elements; none is moved). The panel's actions and status lines
  // stay in view whatever is folded, and a folded subsection opens when the app shows something
  // new inside it. Remembered like the panels.
  const SUB_KEY = 'rta.sub.v1';
  let subSaved = {};
  try { subSaved = JSON.parse(localStorage.getItem(SUB_KEY) || '{}') || {}; } catch (_) { subSaved = {}; }
  const subStore = () => { try { localStorage.setItem(SUB_KEY, JSON.stringify(subSaved)); } catch (_) {} };
  // [container, which children are subheadings, subheadings folded the first time]
  const SUBS = [
    ['#btnGenerate', '.panel-b', el => isSubhead(el), [/^Lanes/, /^Markings area/, /^3D model/]],
    ['#rmBox', '#rmBox', el => el.matches('.rm-h'), [/^Road markings/]],
    ['#btnExportWeb', '.panel-b', el => el.matches('.web-export-section'), [/^More$/]],
  ];
  const PINNED = '#btnGenJunctions,#btnUpdate2d,#textureLogs,#btnGenerate,#btn3d,#genNote,#scene3dStale,#btnExportWeb,#webExportNote,#btnExportMobile,#mobileExportNote,#mobileExportResult,#scene3dNote';
  // a subheading written in the page: a short div of text in a heavier weight (a count in <small> allowed)
  function isSubhead(el) {
    if (el.tagName !== 'DIV' || el.id || !/font-weight:\s*6\d\d/.test(el.getAttribute('style') || '')) return false;
    return [...el.children].every(c => c.tagName === 'SMALL') && el.textContent.trim().length > 0 && el.textContent.trim().length < 48;
  }
  const subTitle = h => { const c = h.cloneNode(true); c.querySelectorAll('small,button,input,select').forEach(x => x.remove()); return c.textContent.replace(/\s+/g, ' ').trim(); };
  function subBody(h, isHead) {
    const out = [];
    for (let n = h.nextElementSibling; n && !isHead(n); n = n.nextElementSibling) out.push(n);
    return out;
  }
  function setSub(h, isHead, folded, remember) {
    h.classList.toggle('rta-sub-folded', folded); h.setAttribute('aria-expanded', String(!folded));
    for (const n of subBody(h, isHead)) {
      const pinned = n.matches(PINNED) || !!n.querySelector(PINNED);
      const off = folded && !pinned;
      if (n.classList.contains('rta-sub-off') !== off) n.classList.toggle('rta-sub-off', off);
    }
    if (remember) { subSaved[h.dataset.rtaSub] = folded; subStore(); }
  }
  function subsIn(box, isHead, defaults) {
    const pane = box.closest('.tabpane')?.id || '';
    for (const h of [...box.children].filter(isHead)) {
      const title = subTitle(h); if (!title) continue;
      if (!h.dataset.rtaSub) {
        h.dataset.rtaSub = pane + '|' + (box.id || box.closest('.panel')?.id || '') + '|' + title;
        h.classList.add('rta-sub-h'); h.setAttribute('role', 'button'); h.tabIndex = 0;
        const toggle = e => {
          if (e.target.closest('a,button:not(.rta-sub-h),input,select,label')) return;
          e.preventDefault(); setSub(h, isHead, !h.classList.contains('rta-sub-folded'), true);
        };
        h.addEventListener('click', toggle);
        h.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === h) toggle(e); });
      }
      const k = h.dataset.rtaSub, folded = k in subSaved ? subSaved[k] : defaults.some(r => r.test(title));
      setSub(h, isHead, h.classList.contains('rta-sub-folded') || (!h.dataset.rtaSubSeen && folded), false);
      h.dataset.rtaSubSeen = '1';
    }
  }
  const subWatched = new WeakSet();
  function subsections() {
    for (const [anchor, boxSel, isHead, defaults] of SUBS) {
      const a = doc.querySelector(anchor); if (!a) continue;
      const box = anchor === boxSel ? a : a.closest(boxSel); if (!box) continue;
      subsIn(box, isHead, defaults);
      if (subWatched.has(box)) continue;
      subWatched.add(box);
      // rebuilt content (the marking guide redraws itself): fold it again; something revealed: open
      new MutationObserver(list => {
        if (list.some(m => m.type === 'childList' && m.target === box)) { subsIn(box, isHead, defaults); return; }
        for (const m of list) {
          if (m.type !== 'attributes' || m.target.hidden) continue;
          const off = m.target.closest('.rta-sub-off'); if (!off || !box.contains(off)) continue;
          let h = off.previousElementSibling; while (h && !isHead(h)) h = h.previousElementSibling;
          if (h) setSub(h, isHead, false, true);
        }
      }).observe(box, {childList: true, subtree: true, attributes: true, attributeFilter: ['hidden']});
    }
    // every written subheading reads the same (size and weight), folding or not
    doc.querySelectorAll('.tabpane .panel-b > div[style*="font-weight"], .tabpane .panel-b > * > div[style*="font-weight"]').forEach(el => {
      if (isSubhead(el) && !el.classList.contains('rta-subhead')) el.classList.add('rta-subhead');
    });
  }

  const LISTS = [['#objList', 'Objects'], ['#folList', 'Plants']];
  const LIST_KEY = 'rta.lists.v1';
  let listSaved = {};
  try { listSaved = JSON.parse(localStorage.getItem(LIST_KEY) || '{}') || {}; } catch (_) { listSaved = {}; }
  function lists() {
    for (const [sel, word] of LISTS) {
      const list = doc.querySelector(sel); if (!list || list.dataset.rtaList) continue;
      list.dataset.rtaList = '1';
      const h = doc.createElement('button'); h.type = 'button'; h.className = 'rta-list-h';
      h.innerHTML = '<span class="rta-list-name"></span><span class="rta-list-sel"></span>';
      list.before(h);
      const rows = () => [...list.children].filter(r => r.classList.contains('bridge-item'));
      const paint = () => {
        const n = rows().length, folded = list.classList.contains('rta-list-folded'), sel = list.querySelector(':scope > .bridge-item.sel');
        h.hidden = n < 2;
        if (n < 2 && folded) list.classList.remove('rta-list-folded');
        h.querySelector('.rta-list-name').textContent = `${word} · ${n}`;
        const name = sel ? (sel.querySelector('span')?.firstChild?.textContent || '').trim() : '';
        h.querySelector('.rta-list-sel').textContent = folded && name ? 'showing the selected one' : '';
        h.setAttribute('aria-expanded', String(!list.classList.contains('rta-list-folded')));
        h.title = (list.classList.contains('rta-list-folded') ? 'Show all ' : 'Show only the selected one of the ') + word.toLowerCase();
      };
      const set = (folded, remember) => {
        if (list.classList.contains('rta-list-folded') !== folded) list.classList.toggle('rta-list-folded', folded);
        if (remember) { listSaved[sel] = folded; try { localStorage.setItem(LIST_KEY, JSON.stringify(listSaved)); } catch (_) {} }
        paint();
      };
      h.addEventListener('click', () => set(!list.classList.contains('rta-list-folded'), true));
      // folded the first time once it is long; a list you opened stays open
      new MutationObserver(() => { if (!(sel in listSaved) && rows().length > 3 && !list.dataset.rtaListSeen) { list.dataset.rtaListSeen = '1'; set(true, false); } else paint(); })
        .observe(list, {childList: true, subtree: true, attributes: true, attributeFilter: ['class']});
      if (sel in listSaved) set(listSaved[sel], false); else if (rows().length > 3) { list.dataset.rtaListSeen = '1'; set(true, false); } else paint();
    }
  }

  function run() {
    doc.querySelectorAll('.tabpane .panel').forEach(adopt);
    subsections(); lists();
    for (const [pane, cols] of Object.entries(GROUPS)) {
      const root = doc.getElementById(pane); if (!root) continue;
      for (const [cls, groups] of Object.entries(cols)) {
        const col = root.querySelector(':scope > .' + cls); if (col && getComputedStyle(col).display === 'flex') { arrange(col, groups); if (FILTERS[pane]?.includes(cls)) filterBar(col, groups); }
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
  window.roadSections = {fold: setFolded, refresh: run, showPanel};
})();
