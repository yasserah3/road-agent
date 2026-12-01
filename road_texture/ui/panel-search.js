// Sticky panel search bar for Generate and 3D tabs: filters sections/features live.
let cssInstalled = false;
function ensureSearchCss() {
  if (cssInstalled) return;
  cssInstalled = true;
  const s = document.createElement('style');
  s.textContent = `
    .rta-panel-search{position:sticky;top:0;z-index:35;background:var(--bg,#0f171f);padding:8px 0 10px;border-bottom:1px solid var(--line,#334859);margin-bottom:8px}
    .rta-panel-search-row{display:flex;align-items:center;gap:6px}
    .rta-panel-search input{flex:1;min-width:0;background:var(--field,#18242d);color:var(--ink,#e4e7ea);border:1px solid var(--line,#4a6377);border-radius:6px;padding:7px 10px;font-size:12.5px}
    .rta-panel-search input:focus{outline:none;border-color:#22a7e0}
    .rta-panel-search button{background:var(--field,#18242d);color:var(--ink,#cfe2f0);border:1px solid var(--line,#4a6377);border-radius:6px;padding:6px 9px;cursor:pointer;font-size:12px}
    .rta-panel-search small{display:block;margin-top:4px;font-size:11px;color:var(--faint,#8aa0b2)}
    section.panel[data-search-hidden="1"]{display:none !important}
  `;
  document.head.append(s);
}

export function installPanelSearch(asideEl, placeholder = 'Search features or sections…') {
  if (!asideEl || asideEl.querySelector('.rta-panel-search')) return null;
  ensureSearchCss();
  const wrap = document.createElement('div');
  wrap.className = 'rta-panel-search';
  wrap.innerHTML = `
    <div class="rta-panel-search-row">
      <input type="search" placeholder="${placeholder}" aria-label="${placeholder}">
      <button type="button" data-clear hidden title="Clear search">×</button>
    </div>
    <small data-count hidden></small>
  `;
  asideEl.prepend(wrap);
  const input = wrap.querySelector('input');
  const clearBtn = wrap.querySelector('[data-clear]');
  const countEl = wrap.querySelector('[data-count]');
  const savedFold = new WeakMap();

  function panelText(panel) {
    let text = panel.textContent || '';
    for (const el of panel.querySelectorAll('[title],[aria-label],[placeholder]')) {
      const t = el.getAttribute('title') || '';
      const a = el.getAttribute('aria-label') || '';
      const p = el.getAttribute('placeholder') || '';
      if (t || a || p) text += ' ' + t + ' ' + a + ' ' + p;
    }
    return text.toLowerCase();
  }

  function applyFilter() {
    const q = input.value.trim().toLowerCase();
    const terms = q.split(/\s+/).filter(Boolean);
    clearBtn.hidden = !terms.length;
    const panels = [...asideEl.querySelectorAll(':scope > section.panel')];
    let shown = 0;
    for (const panel of panels) {
      if (!terms.length) {
        delete panel.dataset.searchHidden;
        if (savedFold.has(panel)) {
          panel.classList.toggle('rta-folded-panel', savedFold.get(panel));
          savedFold.delete(panel);
        }
        shown++;
        continue;
      }
      if (!savedFold.has(panel)) savedFold.set(panel, panel.classList.contains('rta-folded-panel'));
      const txt = panelText(panel);
      const match = terms.every(t => txt.includes(t));
      if (match) {
        delete panel.dataset.searchHidden;
        panel.classList.remove('rta-folded-panel');
        shown++;
      } else {
        panel.dataset.searchHidden = '1';
      }
    }
    countEl.hidden = !terms.length;
    if (terms.length) {
      countEl.textContent = shown ? `Showing ${shown} matching section${shown === 1 ? '' : 's'}` : 'No matching sections found';
    }
  }

  input.addEventListener('input', applyFilter);
  input.addEventListener('keydown', e => {
    if (e.key === 'Escape' && input.value) {
      input.value = '';
      applyFilter();
      e.stopPropagation();
    }
  });
  clearBtn.onclick = () => {
    input.value = '';
    applyFilter();
    input.focus();
  };

  return { refresh: applyFilter, clear: () => { input.value = ''; applyFilter(); } };
}
