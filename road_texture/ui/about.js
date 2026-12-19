// About window: click "Road Texture Agent" in the header (or press Enter on it).
//  * User manual: help/manual.html, with a contents list and a search box.
//  * System: the program's own code by language and area, the largest files, the libraries and
//    packages it uses and one history line per update (app/about.py counts the files each time, so
//    it is right after every update).
//  * Update: runs git-update.bat, stops the server and starts "python server.py" again
//    (app/about.py + app/updater.py), then reloads this page and opens this tab with the result.
// Classic script; touches no other element's id, handler or state.
(function () {
  'use strict';
  const doc = document;
  const head = doc.querySelector('.topbar .app-name');
  if (!head) return;
  const REOPEN = 'rta.about.reopen';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const num = n => (Number(n) || 0).toLocaleString('en-US');
  const size = b => b >= 1073741824 ? (b / 1073741824).toFixed(1) + ' GB' : b >= 1048576 ? Math.round(b / 1048576) + ' MB' : Math.max(1, Math.round((b || 0) / 1024)) + ' KB';
  const when = iso => { try { return new Date(iso).toLocaleString(undefined, {dateStyle: 'medium', timeStyle: 'short'}); } catch (_) { return iso || ''; } };
  // series colours follow the language (validated together on the dark surface), never its rank
  const COLOR = {JavaScript: '#338ced', Python: '#e76624', HTML: '#00a888', CSS: '#d28e05', Batch: '#e24d8b', MAXScript: '#0aac23', TypeScript: '#9887ef', Shell: '#eb6263'};
  const OTHER = '#64748b';

  head.setAttribute('role', 'button');
  head.tabIndex = 0;
  head.setAttribute('aria-haspopup', 'dialog');
  head.title = 'User manual, system and updates';
  head.addEventListener('click', () => open());
  head.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });

  const css = `
  .topbar .app-name[role=button]{cursor:pointer;border-radius:6px;outline-offset:2px}
  .topbar .app-name[role=button]:hover{color:#fff}
  .rta-about{position:fixed;inset:0;z-index:10025;display:flex;align-items:center;justify-content:center;background:rgba(8,12,18,.68);backdrop-filter:blur(3px)}
  .rta-about[hidden]{display:none}
  .rta-about-card:focus{outline:none}
  .rta-about-card{width:min(1040px,94vw);height:min(820px,88vh);display:flex;flex-direction:column;background:var(--panel,#111a2e);color:var(--ink,#e2e8f0);border:1px solid var(--line,#243049);border-radius:12px;box-shadow:0 18px 50px rgba(0,0,0,.6);overflow:hidden;font-size:13px}
  .rta-about-head{display:flex;align-items:center;gap:10px;padding:12px 16px;border-bottom:1px solid var(--line,#243049)}
  .rta-about-head h2{margin:0;font-size:15px;font-weight:600}
  .rta-about-ver{color:var(--muted,#94a3b8);font-size:12px}
  .rta-about-x{margin-left:auto;width:30px;height:30px;border-radius:6px;border:1px solid transparent;background:none;color:var(--muted,#94a3b8);font-size:18px;line-height:1;cursor:pointer}
  .rta-about-x:hover{border-color:var(--line,#243049);color:var(--ink,#e2e8f0)}
  .rta-about-tabs{display:flex;gap:4px;padding:0 12px;border-bottom:1px solid var(--line,#243049)}
  .rta-about-tabs button{background:none;border:none;border-bottom:2px solid transparent;padding:10px 12px;color:var(--muted,#94a3b8);font:inherit;font-weight:500;cursor:pointer}
  .rta-about-tabs button:hover{color:var(--ink,#e2e8f0)}
  .rta-about-tabs button[aria-selected=true]{color:var(--ink,#e2e8f0);border-bottom-color:var(--blue,#6366f1)}
  .rta-about-body{flex:1;min-height:0;position:relative}
  .rta-about-pane{position:absolute;inset:0;overflow:auto;padding:16px 20px}
  .rta-about-pane[hidden]{display:none}
  .rta-about-pane[data-pane=manual]{display:grid;grid-template-columns:210px 1fr;gap:0;padding:0;overflow:hidden}
  .rta-man-toc{border-right:1px solid var(--line,#243049);padding:12px;overflow:auto}
  .rta-man-toc input{width:100%;box-sizing:border-box;background:var(--field,#0c1427);color:var(--ink,#e2e8f0);border:1px solid var(--line,#243049);border-radius:6px;padding:6px 8px;font:inherit;margin-bottom:8px}
  .rta-man-toc a{display:block;padding:6px 8px;border-radius:6px;color:var(--muted,#94a3b8);text-decoration:none}
  .rta-man-toc a:hover,.rta-man-toc a.on{background:rgba(99,102,241,.14);color:var(--ink,#e2e8f0)}
  .rta-man{overflow:auto;padding:4px 24px 24px;line-height:1.55;max-width:none}
  .rta-man section{max-width:760px}
  .rta-man h3{font-size:16px;margin:18px 0 6px}
  .rta-man h4{font-size:13px;margin:14px 0 4px;color:var(--blue-ink,#a5b4fc)}
  .rta-man p,.rta-man li{color:#cbd5e1}
  .rta-man ul,.rta-man ol{padding-left:20px;margin:6px 0}
  .rta-man li{margin:3px 0}
  .rta-man code,.rta-about-pane code{background:var(--field,#0c1427);border:1px solid var(--line,#243049);border-radius:4px;padding:0 4px;font-size:12px}
  .rta-man kbd,.rta-about-pane kbd{display:inline-block;min-width:18px;text-align:center;padding:0 5px;border:1px solid #3c4b5c;border-bottom-width:2px;border-radius:4px;background:#121922;font:11.5px ui-monospace,monospace;color:#dbeafe}
  .rta-man .empty{color:var(--muted,#94a3b8);padding:20px 0}
  .rta-st-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:18px}
  .rta-st-tile{border:1px solid var(--line,#243049);border-radius:10px;padding:10px 12px;background:var(--field,#0c1427)}
  .rta-st-tile b{display:block;font-size:22px;font-weight:600;font-variant-numeric:tabular-nums}
  .rta-st-tile span{color:var(--muted,#94a3b8);font-size:12px}
  .rta-about-pane h4{margin:18px 0 8px;font-size:13px}
  .rta-st-bar{display:flex;gap:2px;height:14px;border-radius:4px;overflow:hidden;background:var(--panel,#111a2e)}
  .rta-st-bar i{display:block;min-width:3px}
  .rta-st-legend{display:flex;flex-wrap:wrap;gap:6px 16px;margin:8px 0 10px;color:#cbd5e1;font-size:12px}
  .rta-st-legend span{display:inline-flex;align-items:center;gap:6px}
  .rta-st-sw{width:10px;height:10px;border-radius:3px;display:inline-block;flex:none}
  .rta-st-table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
  .rta-st-table th{text-align:left;font-weight:500;color:var(--muted,#94a3b8);font-size:12px;padding:5px 8px;border-bottom:1px solid var(--line,#243049)}
  .rta-st-table td{padding:5px 8px;border-bottom:1px solid rgba(255,255,255,.04);color:#cbd5e1}
  .rta-st-table .n{text-align:right}
  .rta-st-table td.path{font-family:ui-monospace,monospace;font-size:12px;word-break:break-all}
  .rta-st-meter{height:6px;border-radius:3px;background:#338ced;min-width:2px}
  .rta-st-cols{display:grid;grid-template-columns:1fr 1fr;gap:0 24px}
  .rta-st-note{color:var(--muted,#94a3b8);font-size:12px;margin:8px 0}
  .rta-st-foot{display:flex;align-items:center;gap:12px;margin-top:18px;color:var(--muted,#94a3b8);font-size:12px}
  .rta-about-btn{padding:7px 12px;border-radius:7px;border:1px solid var(--line,#243049);background:var(--field,#0c1427);color:var(--ink,#e2e8f0);font:inherit;cursor:pointer}
  .rta-about-btn:hover:not(:disabled){border-color:rgba(129,140,248,.7)}
  .rta-about-btn:disabled{opacity:.55;cursor:not-allowed}
  .rta-about-btn.primary{background:linear-gradient(135deg,#4f46e5,#0e7490);border-color:transparent;color:#fff;font-weight:600}
  .rta-up-card{border:1px solid var(--line,#243049);border-radius:10px;padding:12px 14px;background:var(--field,#0c1427);margin-bottom:12px}
  .rta-up-card dl{display:grid;grid-template-columns:max-content 1fr;gap:4px 14px;margin:0}
  .rta-up-card dt{color:var(--muted,#94a3b8)}
  .rta-up-card dd{margin:0;word-break:break-all}
  .rta-up-row{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:12px 0}
  .rta-up-ask{border:1px solid rgba(251,191,36,.45);background:rgba(251,191,36,.08);border-radius:10px;padding:10px 12px;margin:8px 0}
  .rta-up-ask[hidden],.rta-up-busy[hidden]{display:none}
  .rta-up-busy{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:10px;border:1px solid rgba(99,102,241,.5);background:rgba(99,102,241,.1)}
  .rta-up-spin{width:14px;height:14px;border-radius:50%;border:2px solid rgba(165,180,252,.35);border-top-color:#a5b4fc;animation:rta-up-spin .9s linear infinite;flex:none}
  @keyframes rta-up-spin{to{transform:rotate(360deg)}}
  @media (prefers-reduced-motion:reduce){.rta-up-spin{animation-duration:3s}}
  .rta-up-ok{color:var(--green,#34d399)} .rta-up-bad{color:var(--red,#f87171)}
  .rta-up-log{white-space:pre-wrap;background:#0a0f1c;border:1px solid var(--line,#243049);border-radius:8px;padding:10px;max-height:300px;overflow:auto;font:12px/1.45 ui-monospace,monospace;color:#cbd5e1;margin:6px 0 0}
  @media (max-width:720px){.rta-about-pane[data-pane=manual]{grid-template-columns:1fr;grid-template-rows:auto 1fr}.rta-man-toc{border-right:none;border-bottom:1px solid var(--line,#243049);max-height:150px}.rta-st-cols{grid-template-columns:1fr}}
  `;

  let sheet = null, opener = null, current = 'manual';
  let manualLoaded = false, statsLoaded = false, statsBusy = false, updating = false;

  function build() {
    if (sheet) return sheet;
    const st = doc.createElement('style');
    st.textContent = css;
    doc.head.append(st);
    sheet = doc.createElement('div');
    sheet.className = 'rta-about';
    sheet.id = 'rtaAbout';
    sheet.hidden = true;
    sheet.innerHTML = `
      <div class="rta-about-card" role="dialog" aria-modal="true" aria-labelledby="rtaAboutTitle" tabindex="-1">
        <div class="rta-about-head">
          <span class="app-mark" aria-hidden="true"></span><h2 id="rtaAboutTitle">Road Texture Agent</h2>
          <span class="rta-about-ver"></span>
          <button type="button" class="rta-about-x" aria-label="Close">×</button>
        </div>
        <div class="rta-about-tabs" role="tablist" aria-label="About">
          <button type="button" role="tab" id="rtaAboutTab-manual" data-tab="manual" aria-controls="rtaAboutPane-manual">User manual</button>
          <button type="button" role="tab" id="rtaAboutTab-stats" data-tab="stats" aria-controls="rtaAboutPane-stats">System</button>
          <button type="button" role="tab" id="rtaAboutTab-update" data-tab="update" aria-controls="rtaAboutPane-update">Update</button>
        </div>
        <div class="rta-about-body">
          <div class="rta-about-pane" data-pane="manual" id="rtaAboutPane-manual" role="tabpanel" aria-labelledby="rtaAboutTab-manual" hidden>
            <nav class="rta-man-toc" aria-label="Manual contents"><input type="search" placeholder="Search the manual" aria-label="Search the manual" data-no-undo><div class="rta-man-links"></div></nav>
            <article class="rta-man" tabindex="0"><p class="empty">Loading the manual…</p></article>
          </div>
          <div class="rta-about-pane" data-pane="stats" id="rtaAboutPane-stats" role="tabpanel" aria-labelledby="rtaAboutTab-stats" hidden><p class="rta-st-note">Counting…</p></div>
          <div class="rta-about-pane" data-pane="update" id="rtaAboutPane-update" role="tabpanel" aria-labelledby="rtaAboutTab-update" hidden><p class="rta-st-note">Looking for the update script…</p></div>
        </div>
      </div>`;
    doc.body.append(sheet);
    sheet.addEventListener('click', e => { if (e.target === sheet || e.target.closest('.rta-about-x')) close(); });
    const tabs = [...sheet.querySelectorAll('[role=tab]')];
    tabs.forEach((t, i) => {
      t.addEventListener('click', () => show(t.dataset.tab));
      t.addEventListener('keydown', e => {
        const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!d) return;
        e.preventDefault();
        const n = tabs[(i + d + tabs.length) % tabs.length];
        show(n.dataset.tab); n.focus();
      });
    });
    // Esc closes from anywhere (on window, so a shortcut that stops the key cannot keep it from here);
    // other keys pressed inside stay inside (shortcuts.js leaves #rtaAbout alone too)
    addEventListener('keydown', e => {
      if (e.key === 'Escape' && sheet && !sheet.hidden) { e.preventDefault(); e.stopPropagation(); close(); }
    }, true);
    sheet.addEventListener('keydown', e => e.stopPropagation());
    const q = sheet.querySelector('.rta-man-toc input');
    q.addEventListener('input', () => filterManual(q.value));
    return sheet;
  }

  function open(tab) {
    build();
    if (sheet.hidden) opener = doc.activeElement;
    sheet.hidden = false;
    const v = doc.getElementById('uiVersion');
    sheet.querySelector('.rta-about-ver').textContent = v && v.textContent ? v.textContent : '';
    show(tab || current);
    sheet.querySelector(`[role=tab][data-tab="${current}"]`).focus({preventScroll: true});
  }
  function close() {
    if (!sheet) return;
    sheet.hidden = true;
    const to = opener && opener.isConnected ? opener : head;
    opener = null;
    try { to.focus({preventScroll: true}); } catch (_) {}
  }
  function show(tab) {
    current = tab;
    sheet.querySelectorAll('[role=tab]').forEach(t => { const on = t.dataset.tab === tab; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; });
    sheet.querySelectorAll('.rta-about-pane').forEach(p => { p.hidden = p.dataset.pane !== tab; });
    if (tab === 'manual' && !manualLoaded) loadManual();
    if (tab === 'stats' && !statsLoaded) loadStats(false);
    if (tab === 'update' && !updating) loadUpdate();
  }

  // ------------------------------------------------------------------ manual
  async function loadManual() {
    const art = sheet.querySelector('.rta-man');
    try {
      const r = await fetch(new URL('help/manual.html', doc.baseURI), {cache: 'no-cache'});
      if (!r.ok) throw new Error(r.status);
      art.innerHTML = await r.text();
      manualLoaded = true;
    } catch (e) {
      art.innerHTML = '<p class="empty">The manual could not be loaded (' + esc(e.message || e) + ').</p>';
      return;
    }
    const links = sheet.querySelector('.rta-man-links');
    links.replaceChildren();
    art.querySelectorAll('section[id]').forEach(s => {
      const a = doc.createElement('a');
      a.href = '#' + s.id;
      a.textContent = (s.querySelector('h3') || s).textContent.trim();
      a.addEventListener('click', e => {
        e.preventDefault();
        art.scrollTo({top: s.offsetTop - art.offsetTop - 4, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
        links.querySelectorAll('a').forEach(x => x.classList.toggle('on', x === a));
      });
      links.append(a);
    });
    filterManual(sheet.querySelector('.rta-man-toc input').value);
  }
  function filterManual(text) {
    if (!manualLoaded) return;
    const q = text.trim().toLowerCase();
    const art = sheet.querySelector('.rta-man');
    let shown = 0;
    art.querySelectorAll('section[id]').forEach(s => {
      const hit = !q || s.textContent.toLowerCase().includes(q);
      s.hidden = !hit; shown += hit ? 1 : 0;
      const a = sheet.querySelector(`.rta-man-links a[href="#${s.id}"]`);
      if (a) a.hidden = !hit;
    });
    let none = art.querySelector('.empty');
    if (!shown) {
      if (!none) { none = doc.createElement('p'); none.className = 'empty'; art.append(none); }
      none.textContent = 'Nothing in the manual mentions “' + text.trim() + '”. Smart search (Ctrl+K) looks through every control.';
    } else if (none) none.remove();
  }

  // ------------------------------------------------------------------ system stats
  async function loadStats(fresh) {
    if (statsBusy) return;
    statsBusy = true;
    const pane = sheet.querySelector('[data-pane=stats]');
    if (!statsLoaded) pane.innerHTML = '<p class="rta-st-note">Counting…</p>';
    try {
      const r = await fetch('/api/about/stats' + (fresh ? '?fresh=1' : ''), {cache: 'no-store'});
      if (!r.ok) throw new Error('server answered ' + r.status);
      renderStats(pane, await r.json());
      statsLoaded = true;
    } catch (e) {
      pane.innerHTML = '<p class="rta-st-note">Could not count the code: ' + esc(e.message || e) + '. Is the server running?</p>';
    } finally { statsBusy = false; }
  }

  function renderStats(pane, s) {
    const t = s.totals || {}, g = s.git || {}, langs = s.languages || [];
    const all = langs.reduce((a, r) => a + r.code, 0) || 1;
    const pct = v => (v * 100 / all).toFixed(v * 100 / all < 1 ? 2 : 1) + '%';
    // the bar: languages of 1 % or more, the rest as Other
    const big = langs.filter(r => r.code / all >= 0.01), small = langs.filter(r => r.code / all < 0.01);
    const parts = big.map(r => ({name: r.name, code: r.code, color: COLOR[r.name] || OTHER}));
    if (small.length) parts.push({name: 'Other (' + small.map(r => r.name).join(', ') + ')', code: small.reduce((a, r) => a + r.code, 0), color: OTHER});
    const bar = parts.map(p => `<i style="flex:${p.code} 1 0;background:${p.color}" title="${esc(p.name)}: ${num(p.code)} code lines, ${pct(p.code)}"></i>`).join('');
    const legend = parts.map(p => `<span><i class="rta-st-sw" style="background:${p.color}"></i>${esc(p.name)} ${pct(p.code)}</span>`).join('');
    const sw = name => `<i class="rta-st-sw" style="background:${COLOR[name] && big.some(r => r.name === name) ? COLOR[name] : OTHER}"></i>`;
    const langRows = langs.map(r => `<tr><td>${sw(r.name)} ${esc(r.name)}</td><td class="n">${num(r.files)}</td><td class="n">${num(r.code)}</td><td class="n">${num(r.comment)}</td><td class="n">${num(r.blank)}</td><td class="n">${num(r.lines)}</td><td class="n">${pct(r.code)}</td></tr>`).join('');
    const amax = Math.max(1, ...(s.areas || []).map(a => a.code));
    const areaRows = (s.areas || []).map(a => `<tr><td>${esc(a.name)}</td><td class="n">${num(a.files)}</td><td class="n">${num(a.code)}</td><td style="width:40%"><div class="rta-st-meter" style="width:${(a.code * 100 / amax).toFixed(1)}%"></div></td></tr>`).join('');
    const bigRows = (s.biggest || []).map(b => `<tr><td class="path">${esc(b.path)}</td><td>${esc(b.lang)}</td><td class="n">${num(b.code)}</td></tr>`).join('');
    const pk = (s.packages || []).map(p => `<tr><td>${esc(p.name)}</td><td>${esc(p.wanted || 'any')}</td><td>${p.installed ? esc(p.installed) : '<span class="rta-up-bad">not installed</span>'}</td></tr>`).join('');
    const vend = (s.vendor || []).map(v => `<tr><td>${esc(v.name)}</td><td>${esc(v.about || '')}</td></tr>`).join('');
    const hist = (s.history || []).slice().reverse();
    const histRows = hist.map((h, i) => {
      const prev = hist[i + 1];
      const d = prev ? h.code - prev.code : null;
      return `<tr><td>${esc(when(h.at))}</td><td>${esc(h.version || '')}</td><td>${esc(h.commit || '—')}${h.subject ? ' <span class="rta-st-note">' + esc(h.subject.slice(0, 70)) + '</span>' : ''}</td><td class="n">${num(h.code)}</td><td class="n">${d == null ? 'first count' : (d >= 0 ? '+' : '−') + num(Math.abs(d))}</td></tr>`;
    }).join('');
    const lib = s.libraries || {}, docs = s.docs || {}, data = s.data || {}, assets = s.assets || {};
    pane.innerHTML = `
      <div class="rta-st-tiles">
        <div class="rta-st-tile"><span>Lines of code</span><b>${num(t.code)}</b><span>${num(t.lines)} with comments and blank lines</span></div>
        <div class="rta-st-tile"><span>Source files</span><b>${num(t.files)}</b><span>written for this program</span></div>
        <div class="rta-st-tile"><span>Languages</span><b>${num(langs.length)}</b><span>${esc(langs.slice(0, 3).map(r => r.name).join(', '))}</span></div>
        <div class="rta-st-tile"><span>Commits</span><b>${g.commits != null ? num(g.commits) : '—'}</b><span>${g.short ? 'now at ' + esc(g.short) : 'not a git folder'}</span></div>
      </div>
      <h4>Languages</h4>
      <div class="rta-st-bar" role="img" aria-label="Share of code lines by language: ${esc(parts.map(p => p.name + ' ' + pct(p.code)).join(', '))}">${bar}</div>
      <div class="rta-st-legend">${legend}</div>
      <table class="rta-st-table"><thead><tr><th>Language</th><th class="n">Files</th><th class="n">Code lines</th><th class="n">Comment lines</th><th class="n">Blank lines</th><th class="n">All lines</th><th class="n">Share</th></tr></thead><tbody>${langRows}</tbody></table>
      <div class="rta-st-cols">
        <div><h4>Where the code is</h4>
          <table class="rta-st-table"><thead><tr><th>Part</th><th class="n">Files</th><th class="n">Code lines</th><th></th></tr></thead><tbody>${areaRows}</tbody></table></div>
        <div><h4>Largest files</h4>
          <table class="rta-st-table"><thead><tr><th>File</th><th>Language</th><th class="n">Code lines</th></tr></thead><tbody>${bigRows}</tbody></table></div>
      </div>
      <p class="rta-st-note">Not counted above: bundled libraries ${num(lib.files)} files, ${num(lib.lines)} lines · documents ${num(docs.files)} files, ${num(docs.lines)} lines · data ${num(data.files)} files (${size(data.bytes)}) · pictures, models and other files ${num(assets.files)} (${size(assets.bytes)}).</p>
      <div class="rta-st-cols">
        <div><h4>Python packages (server) · Python ${esc(s.python || '')}</h4>
          <table class="rta-st-table"><thead><tr><th>Package</th><th>Needs</th><th>Installed</th></tr></thead><tbody>${pk}</tbody></table></div>
        <div><h4>Bundled libraries (browser)</h4>
          <table class="rta-st-table"><thead><tr><th>Library</th><th>About</th></tr></thead><tbody>${vend}</tbody></table></div>
      </div>
      <h4>History</h4>
      <p class="rta-st-note">One line each time the program runs as a new version (after an update).</p>
      <table class="rta-st-table"><thead><tr><th>Counted</th><th>Version</th><th>Commit</th><th class="n">Code lines</th><th class="n">Change</th></tr></thead><tbody>${histRows}</tbody></table>
      <div class="rta-st-foot"><span>Counted ${esc(when(s.at))} from ${s.source === 'git' ? 'the files git tracks' : 'the program folder'} (${esc(s.seconds)} s). Code lines leave out blank and comment-only lines.</span>
        <button type="button" class="rta-about-btn" data-st-again>Count again</button></div>`;
    pane.querySelector('[data-st-again]').addEventListener('click', () => loadStats(true));
  }

  // ------------------------------------------------------------------ update
  async function loadUpdate() {
    const pane = sheet.querySelector('[data-pane=update]');
    let info;
    try {
      const r = await fetch('/api/about/update', {cache: 'no-store'});
      if (!r.ok) throw new Error('server answered ' + r.status);
      info = await r.json();
    } catch (e) {
      pane.innerHTML = '<p class="rta-st-note">The server did not answer (' + esc(e.message || e) + '). Start it with <code>python server.py</code>.</p>';
      return;
    }
    if (updating) return;
    let g = null;
    try { const r = await fetch('/api/about/stats', {cache: 'no-store'}); if (r.ok) g = (await r.json()).git; } catch (_) {}
    if (updating) return;
    const last = info.last;
    const can = !!info.script && info.restartable && !info.running;
    const why = !info.script
      ? `<p class="rta-up-bad">git-update.bat was not found. Put it in the program folder (where <code>server.py</code> is) or a folder above it. Looked in:</p><ul>${info.looked.map(l => '<li><code>' + esc(l) + '</code></li>').join('')}</ul>`
      : !info.restartable ? '<p class="rta-up-bad">This server was not started with <code>python server.py</code>, so it cannot start itself again. Stop it, run the update, then start it yourself.</p>'
      : info.running ? '<p class="rta-st-note">An update is already running.</p>' : '';
    pane.innerHTML = `
      <div class="rta-up-card"><dl>
        <dt>Version</dt><dd>${esc(info.version)}</dd>
        ${g ? `<dt>Commit</dt><dd>${esc(g.short || '')}${g.branch ? ' on ' + esc(g.branch) : ''}${g.date ? ' · ' + esc(when(g.date)) : ''}${g.subject ? '<br><span class="rta-st-note">' + esc(g.subject) + '</span>' : ''}</dd>` : ''}
        <dt>Update script</dt><dd>${info.script ? '<code>' + esc(info.script) + '</code>' : 'not found'}</dd>
        <dt>Server running since</dt><dd>${esc(when(new Date(info.started * 1000).toISOString()))}</dd>
      </dl></div>
      ${why}
      <p>Update runs <code>git-update.bat</code>, then starts the server again in a new window called <i>Road Texture Agent</i> and reloads this page.</p>
      <div class="rta-up-row"><button type="button" class="rta-about-btn primary" data-up-go ${can ? '' : 'disabled'}>Update and restart</button></div>
      <div class="rta-up-ask" data-up-ask hidden>
        <p style="margin:0 0 8px">The server stops for the update. Anything it is working on now (a generation, an export, a bake) stops too, and this page reloads when it is back.</p>
        <div class="rta-up-row" style="margin:0"><button type="button" class="rta-about-btn primary" data-up-yes>Stop, update and restart</button><button type="button" class="rta-about-btn" data-up-no>Cancel</button></div>
      </div>
      <div class="rta-up-busy" data-up-busy role="status" aria-live="polite" hidden><span class="rta-up-spin" aria-hidden="true"></span><span data-up-text></span></div>
      <h4>Model tools (built-in Agent)</h4>
      <div class="rta-up-card" data-tools><p class="rta-st-note">Checking…</p></div>
      <h4>Last update</h4>
      ${last ? `<p>${esc(when(last.finished || last.at))} · ${last.ok ? '<span class="rta-up-ok">finished</span>' : '<span class="rta-up-bad">failed (exit code ' + esc(last.code) + ')</span>'}
         ${last.commit_before || last.commit_after ? ' · commit ' + esc(last.commit_before || '?') + ' → ' + esc(last.commit_after || '?') + (last.commit_before && last.commit_before === last.commit_after ? ' (no new changes)' : '') : ''}</p>
         <pre class="rta-up-log">${esc(last.log || '(no output)')}</pre>`
        : '<p class="rta-st-note">No update has been run from here yet.</p>'}`;
    loadTools(pane);
    const ask = pane.querySelector('[data-up-ask]');
    pane.querySelector('[data-up-go]').addEventListener('click', () => { ask.hidden = false; ask.querySelector('[data-up-yes]').focus(); });
    pane.querySelector('[data-up-no]').addEventListener('click', () => { ask.hidden = true; pane.querySelector('[data-up-go]').focus(); });
    pane.querySelector('[data-up-yes]').addEventListener('click', () => runUpdate(pane, info.started));
  }

  // the Sculta engine and the texture canvas of the built-in Agent (npm install in tools/model_agent): one button, no restart
  async function loadTools(pane) {
    const box = pane.querySelector('[data-tools]');
    if (!box) return;
    let t;
    try {
      const r = await fetch('/api/agent/model3d/tools', {cache: 'no-store'});
      if (!r.ok) throw new Error('server answered ' + r.status);
      t = await r.json();
    } catch (e) { box.innerHTML = '<p class="rta-st-note">Could not read the tools (' + esc(e.message || e) + ').</p>'; return; }
    const ok = x => '<span class="rta-up-ok">' + x + '</span>', bad = x => '<span class="rta-up-bad">' + x + '</span>';
    const running = t.install && t.install.state === 'running';
    box.innerHTML = `<dl>
        <dt>Sculta engine</dt><dd>${t.sculta ? ok('installed') + (t.sculta_version ? ' · ' + esc(t.sculta_version) : '') : bad('not installed')}</dd>
        <dt>Texture canvas</dt><dd>${t.canvas ? ok('installed') : bad('not installed')}</dd>
        <dt>Node.js</dt><dd>${t.node ? ok('found') + (t.node_version ? ' · ' + esc(t.node_version) : '') : bad('not found') + ' — install it from <code>nodejs.org</code> first'}</dd>
        <dt>Folder</dt><dd><code>${esc(t.folder || '')}</code></dd>
      </dl>
      <div class="rta-up-row"><button type="button" class="rta-about-btn${t.ready ? '' : ' primary'}" data-tools-go ${t.node && !running ? '' : 'disabled'}>${t.ready ? 'Reinstall Sculta' : 'Install Sculta'}</button>
        <span class="rta-st-note">${t.ready ? 'Ready: the Agent builds models without restarting.' : 'Downloads the Sculta engine (about 1 MB) and the texture canvas. No restart is needed.'}</span></div>
      <div class="rta-up-busy" data-tools-busy role="status" aria-live="polite" ${running ? '' : 'hidden'}><span class="rta-up-spin" aria-hidden="true"></span><span data-tools-text>${esc(running ? t.install.text : '')}</span></div>
      <p data-tools-result class="rta-st-note" ${t.install && (t.install.state === 'error') ? '' : 'hidden'}>${t.install && t.install.state === 'error' ? bad(esc(t.install.text)) : ''}</p>`;
    const go = box.querySelector('[data-tools-go]'), busy = box.querySelector('[data-tools-busy]');
    const watch = async () => {
      go.disabled = true; busy.hidden = false;
      for (let i = 0; i < 600 && pane.isConnected; i++) {
        await new Promise(r => setTimeout(r, 1000));
        let cur;
        try { cur = await (await fetch('/api/agent/model3d/tools', {cache: 'no-store'})).json(); } catch (_) { continue; }
        busy.querySelector('[data-tools-text]').textContent = (cur.install && cur.install.text) || 'Installing…';
        if (cur.install && cur.install.state !== 'running') { window.dispatchEvent(new Event('model-tools-changed')); await loadTools(pane); return; }
      }
    };
    go.addEventListener('click', async () => {
      go.disabled = true; busy.hidden = false; busy.querySelector('[data-tools-text]').textContent = 'Starting the install…';
      try {
        const r = await fetch('/api/agent/model3d/install', {method: 'POST'});
        if (!r.ok) throw new Error('server answered ' + r.status);
      } catch (e) { busy.hidden = true; go.disabled = false; const res = box.querySelector('[data-tools-result]'); res.hidden = false; res.innerHTML = bad('The install did not start: ' + esc(e.message || e)); return; }
      watch();
    });
    if (running) watch();
  }

  async function runUpdate(pane, startedBefore) {
    const go = pane.querySelector('[data-up-go]'), ask = pane.querySelector('[data-up-ask]');
    const busy = pane.querySelector('[data-up-busy]'), text = pane.querySelector('[data-up-text]');
    const say = t => { busy.hidden = false; text.textContent = t; };
    ask.hidden = true; go.disabled = true;
    say('Starting the update…');
    try {
      const r = await fetch('/api/about/update', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: '{}'});
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.detail || ('server answered ' + r.status));
    } catch (e) {
      say('');
      busy.hidden = true; go.disabled = false;
      const p = doc.createElement('p'); p.className = 'rta-up-bad'; p.textContent = 'The update did not start: ' + (e.message || e);
      go.parentElement.after(p);
      return;
    }
    updating = true;
    say('Stopping the server…');
    const t0 = Date.now();
    let down = false;
    const tick = async () => {
      let info = null;
      try {
        const r = await fetch('/api/about/update', {cache: 'no-store'});
        if (r.ok) info = await r.json();
      } catch (_) { info = null; }
      if (!info) {
        if (!down) { down = true; say('Updating: git-update.bat is running in the Road Texture Agent window…'); }
      } else if (info.started !== startedBefore) {
        say('The server is back. Reloading…');
        try { sessionStorage.setItem(REOPEN, 'update'); } catch (_) {}
        setTimeout(() => location.reload(), 400);
        return;
      } else if (down) {
        say('Starting the server again…');
      }
      if (Date.now() - t0 > 20 * 60 * 1000) {
        busy.hidden = false;
        text.textContent = 'The server has not come back after 20 minutes. Look at the Road Texture Agent window for what happened.';
        busy.querySelector('.rta-up-spin').hidden = true;
        updating = false;
        return;
      }
      setTimeout(tick, 1000);
    };
    setTimeout(tick, 1200);
  }

  // after an update, the page reloads with the Update tab open on the result
  try {
    const re = sessionStorage.getItem(REOPEN);
    if (re) { sessionStorage.removeItem(REOPEN); open(re); }
  } catch (_) {}

  window.rtaAbout = {open, close};
})();
