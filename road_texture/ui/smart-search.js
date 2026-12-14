// Smart search: a floating search bar (Ctrl+K by default, rebindable in Shortcuts) that finds any tab,
// section, button, control, shortcut action or console command in the app, in this tab or in all tabs.
// Controls found (sliders, check boxes, lists, numbers, colours) can be used right in the results;
// clicking a result opens its tab, unfolds its section and points at it. Only reads the page: every
// change goes through the app's own controls and their own input/change/click handlers.
(function () {
  'use strict';
  const doc = document;
  const STORE = 'rta.search.v1';
  let prefs = { scope: 'all', type: 'all', tab: '' };
  try { prefs = { ...prefs, ...(JSON.parse(localStorage.getItem(STORE) || '{}') || {}) }; } catch (_) {}
  const savePrefs = () => { try { localStorage.setItem(STORE, JSON.stringify(prefs)); } catch (_) {} };

  const TYPES = [
    ['all', 'All'], ['control', 'Controls'], ['button', 'Buttons'], ['feature', 'Features'], ['tab', 'Tabs'], ['command', 'Commands'],
  ];
  const TYPE_NAME = { control: 'Control', button: 'Button', feature: 'Feature', tab: 'Tab', command: 'Command' };
  const TYPE_BONUS = { tab: 2, feature: 1.5, control: 1.2, button: 1, command: 0.4 };
  // words people use for the same thing
  const SYN = {
    strength: ['intensity', 'brightness', 'power', 'amount'], intensity: ['strength', 'brightness'], brightness: ['exposure', 'strength', 'intensity'],
    exposure: ['brightness'], size: ['scale', 'width'], scale: ['size'], color: ['colour', 'tint'], colour: ['color'],
    delete: ['remove', 'trash'], remove: ['delete'], hide: ['visibility', 'visible'], show: ['visible', 'unhide'],
    rotate: ['rotation', 'turn', 'angle'], rotation: ['rotate', 'angle'], move: ['translate', 'position'], copy: ['duplicate', 'clone'],
    duplicate: ['copy', 'clone'], export: ['download'], import: ['upload', 'load'], open: ['load'], shadow: ['shadows'],
    light: ['lighting', 'sun'], sun: ['light'], time: ['hour', 'day'], zoom: ['fov', 'focal'], camera: ['view'], render: ['photo'],
    tree: ['foliage', 'plant', 'palm'], plant: ['foliage', 'tree'], foliage: ['plant', 'tree'], sticker: ['decal'], decal: ['sticker'],
  };

  const norm = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9%]+/g, ' ').trim();
  const clean = t => String(t || '').replace(/\s+/g, ' ').trim();
  const hasWord = t => /[A-Za-z؀-ۿ]{2}/.test(t);
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---------- reading the page ----------
  const topTabs = () => [...doc.querySelectorAll('.tabs[role="tablist"] .tab[data-tab]')];
  const tabName = tab => clean(doc.querySelector(`.tabs[role="tablist"] .tab[data-tab="${tab}"]`)?.textContent) || tab;
  const currentTab = () => doc.querySelector('.tabs[role="tablist"] .tab[aria-selected="true"]')?.dataset.tab || '';
  const SKIP = '.rta-ss, #smartSearchBtn, #rtaShortcutsModal, .rta-ctx-menu, .rta-ctx-sub, .rta-sc-flash, .rta-bang, script, style, template';

  function panelTitle(panel) {
    const h = panel?.querySelector(':scope > .panel-h'); if (!h) return '';
    const c = h.cloneNode(true); c.querySelectorAll('small,button,select,input,.rta-bang').forEach(x => x.remove());
    return clean(c.textContent);
  }
  // text with a space between its parts (a title and a second line inside one button read as two)
  const INLINE = /^(B|I|EM|STRONG|MARK|U|SUP|SUB|ABBR|CODE|KBD|A)$/;
  function textOf(el) {
    const c = el.cloneNode(true);
    c.querySelectorAll('input,select,textarea,.mono,[id$="Val"],.rta-bang,svg,style,script').forEach(x => x.remove());
    let out = '';
    const walk = n => {
      for (const k of n.childNodes) {
        if (k.nodeType === 3) out += k.nodeValue;
        else if (k.nodeType === 1) { const sep = !INLINE.test(k.tagName); if (sep) out += ' '; walk(k); if (sep) out += ' '; }
      }
    };
    walk(c);
    return clean(out);
  }
  function controlLabel(el) {
    let t = '';
    if (el.id) { const l = doc.querySelector(`label[for="${CSS.escape(el.id)}"]`); if (l) t = textOf(l); }
    if (!t) { const l = el.closest('label'); if (l) t = textOf(l); }
    if (!t) t = clean(el.getAttribute('aria-label'));
    if (!t) { const f = el.closest('.field'); const l = f?.querySelector(':scope > label'); if (l) t = textOf(l); }
    if (!t) { let p = el.previousElementSibling; while (p && !clean(p.textContent)) p = p.previousElementSibling; if (p && p.tagName !== 'INPUT' && p.tagName !== 'BUTTON') t = textOf(p); }
    if (!t) t = clean(el.getAttribute('placeholder'));
    if (!t || !hasWord(t)) t = shortTitle(el);
    return t;
  }
  const shortTitle = el => clean(el.getAttribute('title') || '').split(/(?<=[.:])\s/)[0].slice(0, 60);
  function buttonLabel(el) {
    let t = clean(el.getAttribute('aria-label')) || textOf(el);
    if (!hasWord(t)) t = shortTitle(el) || t;
    return t.length > 70 ? t.slice(0, 68) + '…' : t;
  }
  function valueEl(el) {
    if (!el.id) return null;
    return doc.getElementById(el.id + 'Val') || doc.querySelector(`label[for="${CSS.escape(el.id)}"] .mono`);
  }

  // can the user get there: other tabs open on the way, folded sections unfold; anything else
  // hidden (a closed window, a part the app has not shown yet) is left out
  function reachable(el, memo) {
    const walk = n => {
      if (!n || n === doc.body || n === doc.documentElement) return true;
      if (memo.has(n)) return memo.get(n);
      let r;
      if (n.matches(SKIP)) r = false;
      else if (n.classList.contains('tabpane')) r = true;
      else if (n.classList.contains('rta-sub-off')) r = walk(n.parentElement);
      else if (n.classList.contains('rta-filter-off') && !n.hidden) r = walk(n.parentElement);   // a section the filter hides
      else if (n.hidden || getComputedStyle(n).display === 'none') r = false;
      else r = walk(n.parentElement);
      memo.set(n, r);
      return r;
    };
    return walk(el);
  }

  function buildIndex() {
    const memo = new Map(), items = [], seen = new Set();
    const ctxOf = el => {
      const pane = el.closest('.tabpane[id^="pane-"]');
      const tab = pane ? pane.id.slice(5) : '';
      const panel = panelTitle(el.closest('.panel'));
      const win = !panel ? clean(el.closest('[role="dialog"]')?.getAttribute('aria-label')) : '';
      return { tab, where: panel || win || (pane ? '' : 'Top bar') };
    };
    const add = (type, el, label, extra = {}) => {
      if (!label || !hasWord(label)) return;
      const { tab, where } = ctxOf(el);
      const key = type + '|' + tab + '|' + where + '|' + label;
      if (seen.has(key)) return;
      seen.add(key);
      items.push(mk({ type, el, label, tab, where, desc: clean(el.getAttribute('title')).slice(0, 240), ...extra }));
    };

    topTabs().forEach(t => items.push(mk({ type: 'tab', el: t, label: clean(t.textContent) + ' tab', tab: '', where: 'Tabs', run: () => showTab(t.dataset.tab), tabTarget: t.dataset.tab })));

    for (const el of doc.querySelectorAll('.panel > .panel-h, .rta-sub-h')) {
      if (!reachable(el, memo)) continue;
      const label = el.classList.contains('panel-h') ? panelTitle(el.parentElement) : textOf(el);
      add('feature', el, label, { where: el.classList.contains('panel-h') ? '' : panelTitle(el.closest('.panel')) });
    }
    for (const el of doc.querySelectorAll('button, [role="button"], [role="tab"], summary, a[href]')) {
      if (el.matches('.panel-h, .rta-sub-h, .rta-group, .tabs[role="tablist"] .tab') || !reachable(el, memo)) continue;
      add('button', el, buttonLabel(el));
    }
    for (const el of doc.querySelectorAll('input, select, textarea')) {
      const ty = (el.type || '').toLowerCase();
      if (['hidden', 'file', 'submit', 'button', 'image', 'reset', 'password', 'search'].includes(ty) || !reachable(el, memo)) continue;
      add('control', el, controlLabel(el));
    }
    // the app's own actions: shortcut actions, then console commands that need nothing typed after them
    for (const a of window.rtaShortcuts?.listActions?.() || []) {
      if (a.id === 'sys.search') continue;
      items.push(mk({ type: 'command', label: a.label, tab: '', where: a.cat, desc: a.key ? 'Shortcut ' + a.key : 'Shortcut action', key: a.key, run: () => window.rtaShortcuts.runAction(a.id) }));
    }
    for (const c of window.RTA_CONSOLE_COMMANDS || []) {
      if (c.argType || !c.cmd || c.cmd === 'clear') continue;
      items.push(mk({ type: 'command', label: c.desc || c.cmd, tab: '', where: 'Console · ' + c.cmd, desc: c.category || '', run: () => window.rtaRunConsoleCommand?.(c.cmd) }));
    }
    return items;
  }
  function mk(it) {
    it.l = norm(it.label); it.lw = it.l.split(' ');
    it.c = norm((it.where || '') + ' ' + (it.tab ? tabName(it.tab) : ''));
    it.d = norm(it.desc || '');
    return it;
  }

  // ---------- matching ----------
  // a typo or a missing letter inside one word of the label ("strngth" finds "strength")
  function fuzzy(words, t) {
    return words.some(w => {
      if (w.length < t.length || w.length > t.length + 3 || w[0] !== t[0]) return false;
      let i = 0;
      for (let k = 0; k < w.length && i < t.length; k++) if (w[k] === t[i]) i++;
      return i === t.length;
    });
  }
  function score(it, toks, q, here) {
    let s = 0;
    for (const alts of toks) {
      let best = 0;
      alts.forEach((t, ai) => {
        const f = ai ? 0.7 : 1;
        if (it.lw.includes(t)) best = Math.max(best, 12 * f);
        else if (it.lw.some(w => w.startsWith(t))) best = Math.max(best, 9 * f);
        else if (it.l.includes(t)) best = Math.max(best, 6 * f);
        else if (it.c.includes(t)) best = Math.max(best, 3.5 * f);
        else if (it.d.includes(t)) best = Math.max(best, 1.5 * f);
        else if (!ai && t.length >= 3 && fuzzy(it.lw, t)) best = Math.max(best, 2);
      });
      if (!best) return 0;
      s += best;
    }
    if (it.l === q) s += 14; else if (it.l.startsWith(q)) s += 8;
    s += TYPE_BONUS[it.type] || 0;
    if (here && it.tab === here) s += 1.5;
    if (it.el?.disabled) s -= 1;
    return s - it.l.length * 0.02;
  }
  function search(q) {
    const nq = norm(q);
    if (!nq) return [];
    const toks = nq.split(' ').map(t => [t, ...(SYN[t] || [])]);
    const here = currentTab();
    const out = [];
    for (const it of index) {
      if (prefs.type !== 'all' && it.type !== prefs.type) continue;
      if (prefs.scope === 'tab' ? (it.tab && it.tab !== here) : (prefs.tab && it.tab !== prefs.tab)) continue;
      const s = score(it, toks, nq, here);
      if (s > 0) out.push([s, it]);
    }
    return out.sort((a, b) => b[0] - a[0]).slice(0, 80).map(x => x[1]);
  }

  // ---------- going there ----------
  function showTab(tab) {
    const b = doc.querySelector(`.tabs[role="tablist"] .tab[data-tab="${tab}"]`);
    if (b && b.getAttribute('aria-selected') !== 'true') b.click();
  }
  function reveal(el) {
    for (let n = el; n && n !== doc.body; n = n.parentElement) {
      if (n.classList.contains('rta-sub-off')) {
        let h = n.previousElementSibling; while (h && !h.classList.contains('rta-sub-h')) h = h.previousElementSibling;
        if (h?.classList.contains('rta-sub-folded')) h.click();
      }
      if (n.classList.contains('rta-filter-off')) window.roadSections?.showPanel?.(n);
      if (n.classList.contains('panel') && n.classList.contains('rta-folded-panel')) n.querySelector(':scope > .panel-h')?.click();
      if (n.tagName === 'DETAILS' && !n.open && n !== el) n.open = true;
    }
  }
  function point(el) {
    el.classList.remove('rta-ss-target'); void el.offsetWidth;
    el.classList.add('rta-ss-target');
    setTimeout(() => el.classList.remove('rta-ss-target'), 2200);
  }
  function goTo(it) {
    close();
    if (it.run && !it.el) { try { it.run(); } catch (e) { console.warn('[search]', e); } return; }
    if (it.type === 'tab') { it.run(); point(it.el); return; }
    if (it.tab) showTab(it.tab);
    reveal(it.el);
    // the tab and folded sections lay themselves out first
    setTimeout(() => {
      it.el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      if (it.type === 'control' && !it.el.disabled) it.el.focus({ preventScroll: true });
      point(it.type === 'control' ? (it.el.closest('.field, label') || it.el) : it.el);
    }, 260);
  }

  // ---------- controls right in the results ----------
  function proxyFor(it) {
    const el = it.el, ty = (el.type || '').toLowerCase();
    const wrap = doc.createElement('span');
    wrap.className = 'rta-ss-ctl';
    const fire = (name) => el.dispatchEvent(new Event(name, { bubbles: true }));
    const showVal = out => requestAnimationFrame(() => { const v = valueEl(el); out.textContent = v ? clean(v.textContent) : el.value; });
    if (el.tagName === 'SELECT') {
      const s = doc.createElement('select');
      s.innerHTML = [...el.options].map(o => `<option value="${esc(o.value)}"${o.selected ? ' selected' : ''}${o.disabled ? ' disabled' : ''}>${esc(clean(o.textContent))}</option>`).join('');
      s.disabled = el.disabled;
      s.onchange = () => { el.value = s.value; fire('input'); fire('change'); };
      wrap.append(s);
    } else if (ty === 'checkbox' || ty === 'radio') {
      const c = doc.createElement('input'); c.type = 'checkbox'; c.checked = el.checked; c.disabled = el.disabled;
      c.setAttribute('aria-label', it.label);
      c.onchange = () => { if (el.checked !== c.checked || ty === 'radio') el.click(); c.checked = el.checked; };
      wrap.append(c);
    } else if (ty === 'range') {
      const r = doc.createElement('input'); r.type = 'range';
      for (const a of ['min', 'max', 'step']) if (el.getAttribute(a) != null) r.setAttribute(a, el.getAttribute(a));
      r.value = el.value; r.disabled = el.disabled; r.setAttribute('aria-label', it.label);
      const out = doc.createElement('output'); showVal(out);
      r.oninput = () => { el.value = r.value; fire('input'); showVal(out); };
      r.onchange = () => { el.value = r.value; fire('change'); showVal(out); };
      wrap.append(r, out);
    } else if (ty === 'color') {
      const c = doc.createElement('input'); c.type = 'color'; c.value = el.value; c.disabled = el.disabled;
      c.oninput = () => { el.value = c.value; fire('input'); };
      c.onchange = () => { el.value = c.value; fire('change'); };
      wrap.append(c);
    } else {
      const t = doc.createElement('input');
      t.type = ty === 'number' ? 'number' : 'text';
      for (const a of ['min', 'max', 'step']) if (el.getAttribute(a) != null) t.setAttribute(a, el.getAttribute(a));
      t.value = el.value; t.disabled = el.disabled || el.readOnly; t.setAttribute('aria-label', it.label);
      t.oninput = () => { el.value = t.value; fire('input'); };
      t.onchange = () => { el.value = t.value; fire('change'); };
      t.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); t.blur(); } };
      wrap.append(t);
    }
    wrap.addEventListener('click', e => e.stopPropagation());
    wrap.addEventListener('keydown', e => { if (e.key !== 'Escape') e.stopPropagation(); });
    return wrap;
  }

  // ---------- the bar ----------
  let root = null, input = null, list = null, countEl = null, typeSel = null, tabSel = null;
  let index = [], results = [], active = 0, lastQuery = '', pinned = null, clickTimer = 0;
  const W = 380;   // about the size of 3ds Max's search box

  function ensureStyles() {
    if (doc.getElementById('rtaSmartSearchStyle')) return;
    const st = doc.createElement('style');
    st.id = 'rtaSmartSearchStyle';
    st.textContent = `
      .rta-ss{position:fixed;z-index:10025;width:${W}px;max-width:calc(100vw - 16px);display:flex;flex-direction:column;background:var(--panel,#1c232b);color:var(--ink,#e4e7ea);border:1px solid var(--line,#384654);border-radius:8px;box-shadow:0 14px 40px rgba(0,0,0,.55);overflow:hidden;font-size:12px}
      .rta-ss[hidden]{display:none}
      .rta-ss-top{display:flex;align-items:center;gap:6px;height:32px;padding:0 8px 0 4px;cursor:move;user-select:none}
      .rta-ss-grip{flex:none;width:12px;color:#5d6f82;font-size:12px;line-height:1;text-align:center}
      .rta-ss-top svg{flex:none;color:#8fa6be}
      .rta-ss-top input{flex:1;min-width:0;height:24px;background:none;border:0;outline:0;color:inherit;font-size:13px;cursor:text}
      .rta-ss-count{flex:none;font-size:10.5px;color:#7f95ab}
      .rta-ss-kbd{flex:none;font:10px ui-monospace,monospace;color:#93a8bc;border:1px solid #3c4b5c;border-radius:3px;padding:0 4px}
      .rta-ss-bar{display:flex;align-items:center;gap:5px;padding:4px 6px;border-top:1px solid var(--line,#2e3945);background:rgba(0,0,0,.14)}
      .rta-ss-seg{display:inline-flex;flex:none;border:1px solid var(--line,#384654);border-radius:5px;overflow:hidden}
      .rta-ss-seg button{background:var(--field,#141e28);color:#b9c7d4;border:0;padding:2px 7px;font-size:11px;cursor:pointer}
      .rta-ss-seg button+button{border-left:1px solid var(--line,#384654)}
      .rta-ss-seg button[aria-pressed="true"]{background:#1d4ed8;color:#fff}
      .rta-ss-bar select{flex:1;min-width:0;height:22px;background:var(--field,#141e28);color:var(--ink,#e4e7ea);border:1px solid var(--line,#384654);border-radius:5px;padding:0 4px;font-size:11px}
      .rta-ss-list{overflow:auto;max-height:min(340px,calc(100vh - 140px));padding:3px;border-top:1px solid var(--line,#2e3945)}
      .rta-ss-list:empty{display:none}
      .rta-ss-row{display:flex;align-items:center;gap:7px;padding:3px 6px;border-radius:5px;cursor:pointer;user-select:none}
      .rta-ss-row[aria-selected="true"]{background:rgba(59,130,246,.18);box-shadow:inset 0 0 0 1px rgba(96,165,250,.35)}
      .rta-ss-row:hover{background:rgba(255,255,255,.05)}
      .rta-ss-type{flex:none;width:16px;height:16px;border-radius:4px;display:inline-grid;place-items:center;font-size:9.5px;font-weight:700;background:rgba(255,255,255,.06);color:#7f95ab}
      .rta-ss-type.control{color:#7dd3fc}.rta-ss-type.button{color:#a5b4fc}.rta-ss-type.feature{color:#86efac}.rta-ss-type.tab{color:#fcd34d}.rta-ss-type.command{color:#f0abfc}
      .rta-ss-main{flex:1;min-width:0;line-height:1.25}
      .rta-ss-lbl{font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .rta-ss-lbl mark{background:none;color:#93c5fd;font-weight:600}
      .rta-ss-path{font-size:10px;color:#7f92a5;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .rta-ss-ctl{flex:none;display:inline-flex;align-items:center;gap:4px;max-width:170px}
      .rta-ss-ctl input[type=range]{width:92px;accent-color:#3b82f6}
      .rta-ss-ctl output{min-width:34px;text-align:right;font:10.5px ui-monospace,monospace;color:#cbd5e1}
      .rta-ss-ctl select,.rta-ss-ctl input[type=text],.rta-ss-ctl input[type=number]{max-width:120px;height:20px;background:var(--field,#141e28);color:var(--ink,#e4e7ea);border:1px solid var(--line,#384654);border-radius:4px;padding:0 4px;font-size:11px}
      .rta-ss-ctl input[type=number]{width:62px}
      .rta-ss-ctl input[type=checkbox]{width:14px;height:14px;margin:0;accent-color:#3b82f6}
      .rta-ss-ctl input[type=color]{width:28px;height:18px;padding:0;border:1px solid var(--line,#384654);background:none}
      .rta-ss-go{flex:none;height:20px;background:var(--field,#141e28);color:#cbd5e1;border:1px solid var(--line,#384654);border-radius:4px;padding:0 6px;font-size:10.5px;cursor:pointer}
      .rta-ss-go:hover{border-color:#60a5fa;color:#fff}
      .rta-ss-pin{display:flex;justify-content:space-between;align-items:center;padding:2px 6px 4px;font-size:10.5px;color:#8396a8}
      .rta-ss-pin button{background:none;border:0;color:#93c5fd;font-size:10.5px;cursor:pointer;padding:0}
      .rta-ss-none{padding:8px;color:#8396a8;font-size:11.5px;text-align:center}
      .rta-ss-target{outline:2px solid #60a5fa !important;outline-offset:3px;border-radius:6px;box-shadow:0 0 0 7px rgba(59,130,246,.22) !important;transition:outline-color .3s,box-shadow .3s}
      .rta-sc-btn.rta-ss-open{width:30px;padding:0;justify-content:center}
      @media (prefers-reduced-motion: reduce){.rta-ss-target{transition:none}}
    `;
    doc.head.appendChild(st);
  }

  const searchKey = () => window.rtaShortcuts?.getBindings?.()['sys.search'] || '';
  const TYPE_LETTER = { control: 'C', button: 'B', feature: 'F', tab: 'T', command: '›' };

  // where the bar sits: where it was last dragged to, kept inside the window
  function place() {
    const w = root.offsetWidth || W, h = root.offsetHeight || 40;
    let x = prefs.pos?.x, y = prefs.pos?.y;
    if (!Number.isFinite(x) || !Number.isFinite(y)) { x = (innerWidth - w) / 2; y = 64; }
    x = Math.min(Math.max(8, x), Math.max(8, innerWidth - w - 8));
    y = Math.min(Math.max(8, y), Math.max(8, innerHeight - Math.min(h, 120) - 8));
    root.style.left = Math.round(x) + 'px';
    root.style.top = Math.round(y) + 'px';
  }
  function dragFrom(e) {
    if (e.button !== 0 || e.target.closest('input,button,select')) return;
    e.preventDefault();
    const r = root.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    const bar = e.currentTarget;
    bar.setPointerCapture?.(e.pointerId);
    const move = ev => { prefs.pos = { x: ev.clientX - dx, y: ev.clientY - dy }; place(); };
    const up = () => {
      bar.removeEventListener('pointermove', move); bar.removeEventListener('pointerup', up); bar.removeEventListener('pointercancel', up);
      const b = root.getBoundingClientRect(); prefs.pos = { x: b.left, y: b.top }; savePrefs();
      input.focus();
    };
    bar.addEventListener('pointermove', move); bar.addEventListener('pointerup', up); bar.addEventListener('pointercancel', up);
  }

  function ensureUI() {
    if (root) return;
    ensureStyles();
    root = doc.createElement('div');
    root.className = 'rta-ss';
    root.hidden = true;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'Smart search');
    root.innerHTML = `
      <div class="rta-ss-top" title="Drag to move">
        <span class="rta-ss-grip" aria-hidden="true">⠿</span>
        <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><circle cx="7" cy="7" r="4.6"/><path d="M10.4 10.4 14 14"/></svg>
        <input type="text" id="rtaSmartSearchInput" placeholder="Search…" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="true" aria-controls="rtaSmartSearchList" aria-label="Search buttons, settings, sections, tabs and commands">
        <span class="rta-ss-count" data-count></span>
        <span class="rta-ss-kbd">Esc</span>
      </div>
      <div class="rta-ss-bar">
        <span class="rta-ss-seg" role="group" aria-label="Where to search">
          <button type="button" data-scope="tab">This tab</button><button type="button" data-scope="all">All tabs</button>
        </span>
        <select data-type-sel aria-label="Kind of result">${TYPES.map(([k, n]) => `<option value="${k}">${k === 'all' ? 'All kinds' : n}</option>`).join('')}</select>
        <select data-tab-sel aria-label="Search in one tab"></select>
      </div>
      <div class="rta-ss-list" id="rtaSmartSearchList" role="listbox" aria-label="Results"></div>`;
    doc.body.appendChild(root);
    input = root.querySelector('input');
    list = root.querySelector('.rta-ss-list');
    countEl = root.querySelector('[data-count]');
    typeSel = root.querySelector('[data-type-sel]');
    tabSel = root.querySelector('[data-tab-sel]');
    root.querySelector('.rta-ss-top').addEventListener('pointerdown', dragFrom);
    root.querySelectorAll('[data-scope]').forEach(b => b.onclick = () => { prefs.scope = b.dataset.scope; if (prefs.scope === 'tab') prefs.tab = ''; savePrefs(); render(); input.focus(); });
    typeSel.onchange = () => { prefs.type = typeSel.value; savePrefs(); pinned = null; render(); input.focus(); };
    tabSel.onchange = () => { prefs.tab = tabSel.value; if (prefs.tab) prefs.scope = 'all'; savePrefs(); pinned = null; render(); input.focus(); };
    input.addEventListener('input', () => { active = 0; pinned = null; render(); });
    input.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!results.length) return;
        active = (active + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length;
        markActive(true);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (results[active]) goTo(results[active]);
      }
    });
    root.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (pinned) { pinned = null; render(); input.focus(); } else close(); return; }
      const combo = window.rtaShortcuts?.normalizeEvent?.(e);
      if (combo && combo === searchKey()) { e.preventDefault(); e.stopPropagation(); close(); }
    });
    // a click anywhere else closes the bar
    doc.addEventListener('pointerdown', e => { if (!root.hidden && !root.contains(e.target)) close(); }, true);
    addEventListener('resize', () => { if (!root.hidden) place(); });
  }

  function highlight(label, q) {
    let html = esc(label);
    const words = norm(q).split(' ').filter(w => w.length > 1).sort((a, b) => b.length - a.length);
    for (const w of words) {
      const re = new RegExp('(' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig');
      html = html.replace(/(<[^>]*>)|([^<]+)/g, (m, tag, txt) => tag || txt.replace(re, '<mark>$1</mark>'));
    }
    return html;
  }

  function render() {
    root.querySelectorAll('[data-scope]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.scope === prefs.scope)));
    typeSel.value = prefs.type;
    tabSel.innerHTML = `<option value="">Any tab</option>` + topTabs().map(t => `<option value="${t.dataset.tab}"${t.dataset.tab === prefs.tab ? ' selected' : ''}>${esc(clean(t.textContent))}</option>`).join('');
    tabSel.disabled = prefs.scope === 'tab';
    const q = input.value;
    results = pinned ? [pinned] : search(q);
    if (active >= results.length) active = 0;
    list.innerHTML = '';
    countEl.textContent = '';
    if (!norm(q)) return;
    if (!results.length) {
      const narrowed = prefs.scope === 'tab' || prefs.tab || prefs.type !== 'all';
      list.innerHTML = `<div class="rta-ss-none">Nothing found${narrowed ? ' here. Try All tabs or All kinds.' : '.'}</div>`;
      return;
    }
    countEl.textContent = pinned ? '1' : String(results.length) + (results.length === 80 ? '+' : '');
    const frag = doc.createDocumentFragment();
    if (pinned) {
      const bar = doc.createElement('div');
      bar.className = 'rta-ss-pin';
      bar.innerHTML = '<span>Only this result · Enter or click to go there</span><button type="button">Show all</button>';
      bar.querySelector('button').onclick = () => { pinned = null; render(); input.focus(); };
      frag.append(bar);
    }
    results.forEach((it, i) => {
      const row = doc.createElement('div');
      row.className = 'rta-ss-row';
      row.id = 'rtaSS' + i;
      row.setAttribute('role', 'option');
      const path = [it.tab ? tabName(it.tab) : '', it.where].filter(Boolean).join(' › ') || 'Everywhere';
      const off = it.el?.disabled ? ' · not available now' : '';
      row.title = `${TYPE_NAME[it.type]} · ${path}${off}\nClick: go there · Double-click: keep only this result`;
      row.innerHTML = `<span class="rta-ss-type ${it.type}" aria-label="${TYPE_NAME[it.type]}">${TYPE_LETTER[it.type]}</span><span class="rta-ss-main"><div class="rta-ss-lbl">${highlight(it.label, q)}</div><div class="rta-ss-path">${esc(path + off)}</div></span>`;
      if (it.type === 'control') row.append(proxyFor(it));
      else if (it.type === 'button' && it.el) {
        const go = doc.createElement('button');
        go.type = 'button'; go.className = 'rta-ss-go'; go.textContent = 'Press'; go.disabled = !!it.el.disabled;
        go.title = 'Press this button without leaving the search';
        go.onclick = e => { e.stopPropagation(); if (it.tab && it.tab !== currentTab()) showTab(it.tab); it.el.click(); point(it.el); };
        go.ondblclick = e => e.stopPropagation();
        row.append(go);
      } else if (it.type === 'command' && it.key) {
        const k = doc.createElement('span'); k.className = 'rta-ss-kbd'; k.textContent = it.key;
        row.append(k);
      }
      // click: go there (after a moment, so a double-click can keep just this result instead)
      row.addEventListener('click', () => {
        active = i; markActive(false);
        clearTimeout(clickTimer);
        if (pinned) { goTo(it); return; }
        clickTimer = setTimeout(() => goTo(it), 240);
      });
      row.addEventListener('dblclick', e => {
        e.preventDefault();
        clearTimeout(clickTimer);
        pinned = it; active = 0;
        render();
        input.focus();
      });
      row.addEventListener('pointermove', () => { if (active !== i) { active = i; markActive(false); } });
      frag.append(row);
    });
    list.append(frag);
    markActive(false);
  }
  function markActive(scroll) {
    list.querySelectorAll('.rta-ss-row').forEach((r, i) => r.setAttribute('aria-selected', String(i === active)));
    input.setAttribute('aria-activedescendant', results.length ? 'rtaSS' + active : '');
    if (scroll) list.querySelector(`#rtaSS${active}`)?.scrollIntoView({ block: 'nearest' });
  }

  function open() {
    ensureUI();
    index = buildIndex();
    root.hidden = false;
    input.value = lastQuery;
    active = 0; pinned = null;
    render();
    place();
    input.focus();
    input.select();
  }
  function close() {
    if (!root || root.hidden) return;
    clearTimeout(clickTimer);
    lastQuery = input.value;
    pinned = null;
    root.hidden = true;
  }
  const toggle = () => (root && !root.hidden ? close() : open());

  // a search icon in the top bar, right after Shortcuts (same size and line)
  function mount() {
    if (doc.getElementById('smartSearchBtn')) return true;
    const sc = doc.getElementById('shortcutsBtn');
    if (!sc) return false;
    ensureStyles();
    const b = doc.createElement('button');
    b.type = 'button'; b.id = 'smartSearchBtn'; b.className = 'rta-sc-btn rta-ss-open';
    b.innerHTML = `<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><circle cx="7" cy="7" r="4.6"/><path d="M10.4 10.4 14 14"/></svg>`;
    const keyText = () => { const k = searchKey(); b.title = 'Smart search' + (k ? ` (${k})` : ''); b.setAttribute('aria-label', b.title); };
    keyText();
    b.style.marginLeft = '6px';
    b.addEventListener('pointerenter', keyText);
    b.addEventListener('click', () => { keyText(); toggle(); });
    sc.after(b);
    return true;
  }

  let tries = 0;
  const tryMount = () => { if (!mount() && tries++ < 40) setTimeout(tryMount, 150); };
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', () => setTimeout(tryMount, 120));
  else setTimeout(tryMount, 120);

  window.rtaSmartSearch = { open, close, toggle, search: q => { index = buildIndex(); return search(q).map(it => ({ type: it.type, label: it.label, tab: it.tab, where: it.where })); } };
})();
