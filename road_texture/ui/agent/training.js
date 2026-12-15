// The Agent's Training view (phase 2). Left: where the dataset is (Google Drive with the user's own
// Google sign-in, or a folder on this computer), the daily schedule and what to learn. Right: Train now /
// Stop with the progress, the totals, and three parts — Days (each day's log: what was found, fetched,
// learned and gained), Knowledge (each category's measures, palette and words, the light studies, what
// words do to the pictures) and Sets (the sets with their pictures). The server is app/agent_training.py.

import { measureName, fmtMeasure } from './skills/training.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const api = async (url, opt = {}) => {
  const r = await fetch(url, { ...opt, headers: { 'Content-Type': 'application/json', ...(opt.headers || {}) }, body: opt.body && typeof opt.body !== 'string' ? JSON.stringify(opt.body) : opt.body });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(typeof d.detail === 'string' ? d.detail : 'The server said no (' + r.status + ').');
  return d;
};
const mb = n => !n ? '0 MB' : n >= 1073741824 ? (n / 1073741824).toFixed(1) + ' GB' : (n / 1048576).toFixed(n >= 104857600 ? 0 : 1) + ' MB';
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const pretty = s => String(s || '').replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2');
const fileUrl = (key, name, w) => '/api/agent/dataset/file?' + new URLSearchParams({ key, name, ...(w ? { w } : {}) });
const whenText = iso => { if (!iso) return ''; const d = new Date(iso), t = new Date(); const n = Math.round((new Date(d.toDateString()) - new Date(t.toDateString())) / 86400000); const tm = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); return n === 0 ? `today at ${tm}` : n === 1 ? `tomorrow at ${tm}` : `${d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short' })} at ${tm}`; };

export function mountTraining(box, { K, note }) {
  box.innerHTML = `<div class="ag-tr">
    <aside class="ag-tr-side">
      <section class="ag-tr-card" data-sec="source">
        <h4>Where the dataset is</h4>
        <div class="ag-seg" role="radiogroup" aria-label="Where the dataset comes from">
          <button type="button" role="radio" data-src="drive" aria-checked="true">Google Drive</button>
          <button type="button" role="radio" data-src="folder" aria-checked="false">A folder here</button>
        </div>
        <div data-drive></div>
        <div data-folder hidden>
          <label class="ag-tr-f">Folder on this computer<input type="text" data-folder-in placeholder="e.g. G:\\My Drive\\Texture Agent" data-no-undo spellcheck="false"></label>
          <button type="button" class="ag-btn small" data-folder-save>Use this folder</button>
          <p class="ag-muted">The folder that holds Architecture, Materials, 3D Models… — for example the one <b>Google Drive for desktop</b> keeps in step with your Drive (then no sign-in is needed here).</p>
        </div>
      </section>
      <section class="ag-tr-card" data-sec="schedule">
        <h4>Daily training</h4>
        <label class="ag-tr-chk"><input type="checkbox" data-sch-on data-no-undo> Train by itself</label>
        <div class="ag-tr-row"><label>At <input type="time" data-sch-time data-no-undo></label></div>
        <div class="ag-tr-days" role="group" aria-label="Days">${DAYS.map((d, i) => `<button type="button" data-day="${i}" aria-pressed="true">${d}</button>`).join('')}</div>
        <p class="ag-muted" data-next></p>
        <p class="ag-muted">It runs while Road Texture Agent is open. A day missed while it was closed runs at the next start.</p>
      </section>
      <section class="ag-tr-card" data-sec="what">
        <h4>What to learn</h4>
        <div data-domains class="ag-tr-doms"></div>
        <label class="ag-tr-f">Pictures on this computer<select data-keep data-no-undo><option value="full">Keep them full size</option><option value="small">Keep small copies (512 px)</option></select></label>
        <p class="ag-muted" data-disk></p>
      </section>
    </aside>
    <main class="ag-tr-main">
      <div class="ag-tr-run">
        <button type="button" class="ag-btn primary" data-run="all">Train now</button>
        <button type="button" class="ag-btn" data-run="fetch" title="Only fetch the new and changed sets">Only fetch</button>
        <button type="button" class="ag-btn" data-run="learn" title="Learn again from the sets on this computer">Learn again</button>
        <button type="button" class="ag-btn" data-stop hidden>Stop</button>
        <div class="ag-tr-prog" hidden><div class="ag-prog"><i></i></div><p></p></div>
        <p class="ag-tr-last ag-muted"></p>
      </div>
      <div class="ag-br-cards ag-tr-totals"></div>
      <div class="ag-tr-tabs" role="tablist" aria-label="Training parts">
        <button type="button" role="tab" data-pane="days" aria-selected="true">Days</button>
        <button type="button" role="tab" data-pane="knowledge" aria-selected="false">What I learned</button>
        <button type="button" role="tab" data-pane="sets" aria-selected="false">Sets</button>
      </div>
      <div class="ag-tr-pane" data-p="days"></div>
      <div class="ag-tr-pane" data-p="knowledge" hidden></div>
      <div class="ag-tr-pane" data-p="sets" hidden></div>
    </main>
  </div>`;
  const $ = s => box.querySelector(s), $$ = s => [...box.querySelectorAll(s)];
  const S = { st: null, pane: 'days', day: null, visible: false, timer: 0, polling: false, wasRunning: false, setQ: '', setDomain: '', setCat: '', loginT: 0 };

  // ---------------------------------------------------------------- status
  async function refresh() {
    try { S.st = await api('/api/agent/training/status'); }
    catch (e) { $('.ag-tr-last').textContent = 'The training server did not answer: ' + e.message; return; }
    draw();
    const running = S.st.job?.state === 'running';
    if (S.wasRunning && !running) {      // a run just ended: the agent reads what it learned
      K.loadTraining?.(true);
      if (S.pane === 'days') drawDays(); if (S.pane === 'knowledge') drawKnowledge(true); if (S.pane === 'sets') drawSets();
      note?.(S.st.job.state === 'done' ? 'Training finished.' : S.st.job.state === 'stopped' ? 'Training stopped.' : 'Training failed: ' + S.st.job.step);
    }
    S.wasRunning = running;
  }
  function schedule() {
    clearTimeout(S.timer);
    if (!S.visible) return;
    S.timer = setTimeout(async () => { await refresh(); schedule(); }, S.st?.job?.state === 'running' || S.st?.drive?.login_pending ? 1200 : 8000);
  }
  function draw() {
    const st = S.st, s = st.settings;
    $$('[data-src]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.src === s.source)));
    $('[data-drive]').hidden = s.source !== 'drive'; $('[data-folder]').hidden = s.source !== 'folder';
    if (document.activeElement !== $('[data-folder-in]')) $('[data-folder-in]').value = s.folder || '';
    drawDrive();
    $('[data-sch-on]').checked = s.schedule.on;
    if (document.activeElement !== $('[data-sch-time]')) $('[data-sch-time]').value = s.schedule.time;
    $$('[data-day]').forEach(b => b.setAttribute('aria-pressed', String(s.schedule.days.includes(+b.dataset.day))));
    $('[data-next]').textContent = s.schedule.on ? (st.next_run ? 'Next training: ' + whenText(st.next_run) + '.' : 'No day chosen.') + (st.ready ? '' : ' The dataset cannot be reached yet.') : 'Off: only “Train now” trains.';
    const doms = st.domains_seen || [];
    $('[data-domains]').innerHTML = doms.length ? doms.map(d => `<label class="ag-tr-chk"><input type="checkbox" data-dom="${esc(d)}" ${!s.domains.length || s.domains.includes(d) ? 'checked' : ''} data-no-undo> ${esc(d)}</label>`).join('') : '<p class="ag-muted">The parts of the dataset (Architecture, Materials…) show here after the first training. Until then everything is learned.</p>';
    $('[data-keep]').value = s.keep;
    $('[data-disk]').textContent = `The dataset takes ${mb(st.totals.bytes)} here (${st.totals.files} files). Small copies are enough for learning; full size is kept for making materials later.`;
    // run buttons and progress
    const j = st.job, running = j?.state === 'running';
    $$('[data-run]').forEach(b => { b.dataset.t ??= b.title; b.hidden = running; b.disabled = !st.ready && b.dataset.run !== 'learn'; b.title = b.disabled ? 'Set up where the dataset is first' : b.dataset.t; });
    $('[data-stop]').hidden = !running;
    $('.ag-tr-prog').hidden = !running;
    if (running) {
      const p = j.total ? j.done / j.total : 0.04;
      $('.ag-tr-prog i').style.width = Math.max(3, Math.round(p * 100)) + '%';
      $('.ag-tr-prog p').textContent = `${j.step}${j.total ? ` — ${j.done} / ${j.total}` : ''}${j.current ? ' · ' + j.current : ''} · ${j.new_sets} new sets, ${j.files} files (${mb(j.bytes)}), ${j.learned} learned${j.errors.length ? ` · ${j.errors.length} problems` : ''}`;
    }
    const L = st.last;
    $('.ag-tr-last').textContent = running ? '' : L ? `Last training: ${new Date(L.finished * 1000).toLocaleString()} — ${L.state === 'done' ? 'finished' : L.state === 'stopped' ? 'stopped' : 'failed: ' + L.step}; ${L.new_sets || 0} new sets, ${L.learned || 0} learned${L.errors ? `, ${L.errors} problems` : ''}.` : 'Not trained yet.';
    const T = st.totals;
    $('.ag-tr-totals').innerHTML = [[T.learned, 'sets learned'], [T.categories, `categories in ${T.domains} parts`], [T.words.toLocaleString('en-US'), 'words from the texts'], [T.effects, 'things words do to pictures'], [T.files.toLocaleString('en-US'), 'files on this computer'], [mb(T.bytes), 'of disk']].map(([b, t]) => `<div class="ag-br-c"><b>${b}</b><span>${t}</span></div>`).join('');
  }

  // ---------------------------------------------------------------- Google Drive
  function drawDrive() {
    const d = S.st.drive, s = S.st.settings, box2 = $('[data-drive]');
    if (d.signed_in && S.loginWin && !S.loginWin.closed) { try { S.loginWin.close(); } catch (e) { /* not ours any more */ } S.loginWin = null; }
    const key = JSON.stringify([d, s.drive_root]);
    if (box2.dataset.key === key) return;      // keep what is being typed
    box2.dataset.key = key;
    if (!d.client) {
      box2.innerHTML = `<p>Reading your Drive needs your own Google sign-in. Once, make a key for this program (about 5 minutes):</p>
        <ol class="ag-tr-steps">
          <li>Open <a href="https://console.cloud.google.com/" target="_blank" rel="noopener">console.cloud.google.com</a> and make a project (any name).</li>
          <li><b>APIs &amp; Services › Library</b>: find <b>Google Drive API</b> and press <b>Enable</b>.</li>
          <li><b>Google Auth Platform</b> (OAuth consent screen): <b>Get started</b>, any app name, your e-mail, audience <b>External</b>. Under <b>Audience</b> add yourself as a test user — or press <b>Publish app</b> so the sign-in lasts (in testing, Google ends it after 7 days).</li>
          <li><b>Clients › Create client</b>, type <b>Desktop app</b>, then <b>Download JSON</b>.</li>
          <li>Choose that file here:</li>
        </ol>
        <label class="ag-btn small ag-tr-file">Choose the client file (.json)<input type="file" accept=".json,application/json" data-client-file hidden></label>
        <details class="ag-tr-more"><summary>or paste the client ID and secret</summary>
          <label class="ag-tr-f">Client ID<input type="text" data-cid placeholder="….apps.googleusercontent.com" data-no-undo spellcheck="false"></label>
          <label class="ag-tr-f">Client secret<input type="password" data-csec data-no-undo spellcheck="false"></label>
          <button type="button" class="ag-btn small" data-client-save>Save</button></details>
        <p class="ag-muted">The key and the sign-in stay on this computer (the workspace’s agent folder). The program only asks Google to <b>read</b> files.</p>`;
      box2.querySelector('[data-client-file]').onchange = async e => {
        const f = e.target.files?.[0]; if (!f) return;
        try { await api('/api/agent/drive/client', { method: 'POST', body: { json: await f.text() } }); note?.('The client is saved. Now sign in.'); await refresh(); }
        catch (err) { note?.(err.message); }
      };
      box2.querySelector('[data-client-save]').onclick = async () => {
        try { await api('/api/agent/drive/client', { method: 'POST', body: { client_id: box2.querySelector('[data-cid]').value, client_secret: box2.querySelector('[data-csec]').value } }); await refresh(); }
        catch (err) { note?.(err.message); }
      };
      return;
    }
    if (!d.signed_in) {
      box2.innerHTML = `<p>Client ${esc(d.client_hint)} is saved.</p>
        ${d.login_pending ? '<p class="ag-tr-wait">Waiting for you to finish in the Google window…</p>' : ''}
        ${d.login_error ? `<p class="ag-tr-err" role="alert">${esc(d.login_error)}</p>` : ''}
        <button type="button" class="ag-btn primary" data-login>${d.login_pending ? 'Open the Google window again' : 'Sign in with Google'}</button>
        <p class="ag-muted">Google opens in a new window. If it says “Google hasn’t verified this app”, choose <b>Advanced › Go to …</b> — the app is your own.</p>
        <button type="button" class="ag-link-btn" data-forget>Use another client</button>`;
      box2.querySelector('[data-login]').onclick = login;
      box2.querySelector('[data-forget]').onclick = async () => { if (!confirm('Remove the saved Google client (and the sign-in)?')) return; await api('/api/agent/drive/client', { method: 'DELETE' }); await refresh(); };
      return;
    }
    box2.innerHTML = `<p class="ag-tr-ok">Signed in as <b>${esc(d.name || d.email)}</b>${d.name && d.email ? ` (${esc(d.email)})` : ''}, read only.</p>
      <label class="ag-tr-f">Drive folder (link or id)<input type="text" data-root value="${esc(s.drive_root)}" data-no-undo spellcheck="false"></label>
      <div class="ag-tr-row"><button type="button" class="ag-btn small" data-root-save>Use this folder</button><button type="button" class="ag-btn small" data-logout>Sign out</button></div>
      ${S.st.root_name ? `<p class="ag-muted">Folder: “${esc(S.st.root_name)}”.</p>` : ''}`;
    box2.querySelector('[data-root-save]').onclick = async () => { try { await api('/api/agent/training/settings', { method: 'POST', body: { drive_root: box2.querySelector('[data-root]').value } }); note?.('Saved.'); await refresh(); } catch (err) { note?.(err.message); } };
    box2.querySelector('[data-logout]').onclick = async () => { if (!confirm('Sign out of Google Drive? The daily training cannot fetch new sets until you sign in again.')) return; await api('/api/agent/drive/logout', { method: 'POST', body: {} }); await refresh(); };
  }
  async function login() {
    // the window opens at once (inside the click), then goes to Google's page: a pop-up blocker lets it through
    const w = window.open('about:blank', 'rta-google-login', 'popup,width=520,height=680');
    try {
      const r = await api('/api/agent/drive/login', { method: 'POST', body: {} });
      if (w && !w.closed) { w.location.href = r.url; S.loginWin = w; }
      else { const a = document.createElement('a'); a.href = r.url; a.target = '_blank'; a.rel = 'noopener'; a.click(); }
      await refresh(); schedule();
    } catch (e) { w?.close(); note?.(e.message); }
  }

  // ---------------------------------------------------------------- settings
  const save = async body => { try { S.st = await api('/api/agent/training/settings', { method: 'POST', body }); draw(); } catch (e) { note?.(e.message); await refresh(); } };
  $$('[data-src]').forEach(b => b.onclick = () => save({ source: b.dataset.src }));
  $('[data-folder-save]').onclick = () => save({ source: 'folder', folder: $('[data-folder-in]').value.trim() });
  $('[data-folder-in]').onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') $('[data-folder-save]').click(); };
  $('[data-sch-on]').onchange = e => save({ schedule: { on: e.target.checked } });
  $('[data-sch-time]').onchange = e => { if (e.target.value) save({ schedule: { time: e.target.value } }); };
  $$('[data-day]').forEach(b => b.onclick = () => {
    const days = S.st.settings.schedule.days.slice(), d = +b.dataset.day, i = days.indexOf(d);
    if (i >= 0) { if (days.length === 1) { note?.('Keep at least one day — or turn the daily training off.'); return; } days.splice(i, 1); } else days.push(d);
    save({ schedule: { days } });
  });
  $('[data-domains]').onchange = () => {
    const all = $$('[data-dom]'), on = all.filter(x => x.checked).map(x => x.dataset.dom);
    if (!on.length) { note?.('Keep at least one part.'); refresh(); return; }
    save({ domains: on.length === all.length ? [] : on });
  };
  $('[data-keep]').onchange = e => save({ keep: e.target.value });
  $$('[data-run]').forEach(b => b.onclick = async () => {
    try { S.st = await api('/api/agent/training/run', { method: 'POST', body: { what: b.dataset.run } }); S.wasRunning = true; draw(); schedule(); }
    catch (e) { note?.(e.message); }
  });
  $('[data-stop]').onclick = async () => { await api('/api/agent/training/stop', { method: 'POST', body: {} }).catch(e => note?.(e.message)); refresh(); };

  // ---------------------------------------------------------------- parts
  function showPane(p) {
    if (!p) return;
    S.pane = p;
    $$('.ag-tr-tabs [data-pane]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.pane === p)));
    $$('.ag-tr-pane').forEach(x => x.hidden = x.dataset.p !== p);
    if (p === 'days') drawDays(); if (p === 'knowledge') drawKnowledge(); if (p === 'sets') drawSets();
  }
  $$('.ag-tr-tabs [data-pane]').forEach(b => b.onclick = () => showPane(b.dataset.pane));

  // ---- Days
  async function drawDays() {
    const pane = $('[data-p="days"]'), days = S.st?.days || [];
    if (!days.length) { pane.innerHTML = '<p class="ag-muted">No training yet. Each day the training runs, its log shows here: what it found, fetched and learned, the new words and what they do.</p>'; return; }
    if (!S.day || !days.some(d => d.date === S.day)) S.day = days[0].date;
    pane.innerHTML = `<div class="ag-tr-dl"><div class="ag-tr-dlist" role="listbox" aria-label="Days">${days.map(d => `<button type="button" role="option" data-date="${d.date}" aria-selected="${d.date === S.day}"><b>${esc(d.date)}</b><span>${d.runs} run${d.runs === 1 ? '' : 's'} · +${d.new_sets} sets · ${d.learned} learned${d.new_words ? ` · +${d.new_words} words` : ''}</span>${d.errors ? `<i class="ag-tr-bad">${d.errors} problems</i>` : ''}</button>`).join('')}</div><div class="ag-tr-dday"></div></div>`;
    pane.querySelectorAll('[data-date]').forEach(b => b.onclick = () => { S.day = b.dataset.date; drawDays(); });
    const out = pane.querySelector('.ag-tr-dday');
    let d;
    try { d = await api('/api/agent/training/days/' + S.day); } catch (e) { out.textContent = e.message; return; }
    const presets = K.training?.light_presets || {};
    out.innerHTML = `<div class="ag-tr-dh"><h4>${esc(d.date)}</h4><a class="ag-btn small" href="/api/agent/training/days/${esc(d.date)}.md" download="training-${esc(d.date)}.md">Download the log (.md)</a></div>` + d.runs.slice().reverse().map((r, i) => {
      const g = r.gained || {};
      return `<article class="ag-tr-runb ${r.state}">
        <h5>${new Date(r.started * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · ${r.reason === 'schedule' ? 'daily training' : 'by hand'}${r.what === 'learn' ? ' · learn again' : r.what === 'fetch' ? ' · fetch only' : ''} · ${esc(r.state)} · ${r.seconds} s</h5>
        <p>${r.what === 'learn' ? '' : `${r.found_sets || 0} sets found · <b>${r.new_sets || 0} new</b>, ${r.updated_sets || 0} changed · ${r.files || 0} files (${mb(r.bytes)}) · `}<b>${r.learned || 0} learned</b> · now ${g.sets_after ?? '—'} in all${r.source ? ' · from ' + (r.source === 'drive' ? 'Google Drive' : 'the folder') : ''}</p>
        ${g.new_words?.length ? `<p><b>New words (${g.new_word_count}):</b> ${g.new_words.map(w => `<span class="ag-chip small">${esc(w)}</span>`).join(' ')}</p>` : ''}
        ${g.new_categories?.length ? `<p><b>New categories:</b> ${g.new_categories.map(esc).join(', ')}</p>` : ''}
        ${g.new_effects?.length ? `<details open><summary>What words do (new: ${g.new_effect_count})</summary><table class="ag-tr-t"><tr><th>Word</th><th>Part</th><th>Measure</th><th>Without</th><th>With</th></tr>${g.new_effects.slice(0, 20).map(e => `<tr><td><b>${esc(e.word)}</b></td><td>${esc(e.domain)}</td><td>${esc(measureName(e.measure, presets))}</td><td>${fmtMeasure(e.measure, e.without)}</td><td>${fmtMeasure(e.measure, e.with)}</td></tr>`).join('')}</table></details>` : ''}
        ${g.moved?.length ? `<details><summary>Values that moved (${g.moved.length})</summary><table class="ag-tr-t"><tr><th>Category</th><th>Measure</th><th>Before</th><th>Now</th></tr>${g.moved.map(m => `<tr><td>${esc(m.domain)} › ${esc(m.category)}</td><td>${esc(measureName(m.measure, presets))}</td><td>${fmtMeasure(m.measure, m.from)}</td><td>${fmtMeasure(m.measure, m.to)}</td></tr>`).join('')}</table></details>` : ''}
        ${r.errors?.length ? `<details class="ag-tr-errs"><summary>${r.errors.length} problem${r.errors.length === 1 ? '' : 's'}</summary><ul>${r.errors.map(x => `<li>${esc(String(x).split('\n')[0])}</li>`).join('')}</ul></details>` : ''}
        ${r.report ? `<details><summary>The dataset’s own report</summary><pre class="ag-tr-rep">${esc(r.report)}</pre></details>` : ''}
      </article>`;
    }).join('');
  }

  // ---- What I learned
  async function drawKnowledge(force = false) {
    const pane = $('[data-p="knowledge"]');
    const k = await K.loadTraining?.(force) || {};
    if (!k.sets) { pane.innerHTML = '<p class="ag-muted">Nothing learned yet.</p>'; return; }
    const presets = k.light_presets || {};
    const keysFor = kind => kind === 'material' ? ['roughness.mean', 'metallic.mean', 'height.std', 'normal.bumpiness', 'color.grain', 'color.repeat_frac', 'color.warmth']
      : kind === 'model' ? ['model.w_h', 'model.d_h', 'model.fill'] : kind === 'light' ? ['light.brightness', 'light.cct', 'light.contrast', 'light.shadow_share']
      : ['beauty.brightness', 'beauty.cct', 'beauty.contrast', 'beauty.saturation', 'beauty.shadow_share', 'lighting.ratio', 'ao.mean'];
    const doms = Object.entries(k.domains || {});
    pane.innerHTML = `<div class="ag-tr-k">
      ${doms.map(([dn, d]) => `<section><h4>${esc(dn)} <small>${d.sets} sets</small></h4><div class="ag-tr-cats">${Object.entries(d.categories || {}).map(([cn, c]) => `
        <article class="ag-tr-cat"><h5>${esc(pretty(cn))} <small>${c.sets} sets · ${c.days?.length || 0} days · ${esc(c.kind)}</small></h5>
          ${c.palette?.length ? `<div class="ag-sw">${c.palette.map(h => `<i style="background:${esc(h)}" title="${esc(h)}"></i>`).join('')}</div>` : ''}
          <table class="ag-tr-t">${keysFor(c.kind).filter(m => c.measures?.[m]).map(m => `<tr><td>${esc(measureName(m, presets).replace(/ of (the final picture|the model|the colour map|the normal map)$/, ''))}</td><td><b>${fmtMeasure(m, c.measures[m].mean)}</b></td><td class="ag-muted">${fmtMeasure(m, c.measures[m].min)} – ${fmtMeasure(m, c.measures[m].max)}</td></tr>`).join('')}</table>
          ${c.words?.length ? `<p class="ag-tr-words">${c.words.slice(0, 14).map(w => `<span class="ag-chip small" data-word="${esc(w)}">${esc(w)}</span>`).join(' ')}</p>` : ''}
        </article>`).join('')}</div></section>`).join('')}
      ${Object.keys(presets).length ? `<section><h4>Light studies</h4><table class="ag-tr-t ag-tr-lights"><tr><th></th><th>Light</th><th>Temperature</th><th>Brightness</th><th>Contrast</th><th>Warmth</th><th>In shadow</th><th>Pictures</th></tr>${Object.entries(presets).map(([key, p]) => `<tr><td><i class="ag-tr-dot" style="background:${esc(p.colour || '#888')}"></i></td><td><b>${esc(pretty(p.name || key))}</b></td><td>${fmtMeasure('cct', p.cct)}</td><td>${fmtMeasure('b', p.brightness)}</td><td>${fmtMeasure('c', p.contrast)}</td><td>${fmtMeasure('w', p.warmth)}</td><td>${fmtMeasure('shadow_share', p.shadow_share)}</td><td>${p.n}</td></tr>`).join('')}</table></section>` : ''}
      <section><h4>What words do to the pictures <small>${(k.effects || []).length}</small></h4>
        <div class="ag-tr-row"><input type="search" data-eff-q placeholder="A word, e.g. golden" aria-label="Find a word" data-no-undo></div>
        <div data-eff></div></section>
    </div>`;
    const effBox = pane.querySelector('[data-eff]'), q = pane.querySelector('[data-eff-q]');
    const drawEff = () => {
      const w = q.value.trim().toLowerCase();
      const list = (k.effects || []).filter(e => !w || e.word.includes(w)).slice(0, w ? 60 : 30);
      const voc = w && k.vocabulary?.[w];
      effBox.innerHTML = (voc ? `<p>“${esc(w)}” is in ${voc[1]} sets (${voc[0]} times).</p>` : '') + (list.length ? `<table class="ag-tr-t"><tr><th>Word</th><th>Part</th><th>Measure</th><th>Without it</th><th>With it</th><th>Strength</th></tr>${list.map(e => `<tr><td><b>${esc(e.word)}</b></td><td>${esc(e.domain)}</td><td>${esc(measureName(e.measure, presets))}</td><td>${fmtMeasure(e.measure, e.without)}</td><td>${fmtMeasure(e.measure, e.with)}</td><td>${Math.abs(e.d) >= 50 ? 'very clear' : Math.abs(e.d) >= 2 ? 'clear' : 'some'}</td></tr>`).join('')}</table>` : `<p class="ag-muted">${w ? 'No measurable effect for that word yet.' : 'None yet: a word needs to be in at least 3 sets.'}</p>`);
    };
    q.oninput = drawEff; q.onkeydown = e => e.stopPropagation();
    pane.querySelectorAll('[data-word]').forEach(c => c.onclick = () => { q.value = c.dataset.word; drawEff(); q.scrollIntoView({ block: 'nearest' }); });
    drawEff();
  }

  // ---- Sets
  async function drawSets() {
    const pane = $('[data-p="sets"]');
    if (!pane.firstChild) {
      pane.innerHTML = `<div class="ag-tr-row"><input type="search" data-sq placeholder="Find sets by their words…" aria-label="Find sets" data-no-undo><select data-sd aria-label="Part" data-no-undo><option value="">All parts</option></select><span class="ag-muted" data-sn></span></div><div class="ag-tr-grid"></div><div class="ag-tr-set" hidden></div>`;
      let t = 0;
      pane.querySelector('[data-sq]').oninput = e => { clearTimeout(t); S.setQ = e.target.value; t = setTimeout(drawSets, 220); };
      pane.querySelector('[data-sq]').onkeydown = e => e.stopPropagation();
      pane.querySelector('[data-sd]').onchange = e => { S.setDomain = e.target.value; drawSets(); };
    }
    const sd = pane.querySelector('[data-sd]');
    const doms = Object.keys(K.training?.domains || {});
    if (sd.options.length - 1 !== doms.length) { sd.innerHTML = '<option value="">All parts</option>' + doms.map(d => `<option>${esc(d)}</option>`).join(''); sd.value = S.setDomain; }
    pane.querySelector('[data-sq]').value = S.setQ;
    const r = await api('/api/agent/training/sets?' + new URLSearchParams({ q: S.setQ, domain: S.setDomain, limit: 240 })).catch(() => ({ sets: [], total: 0 }));
    pane.querySelector('[data-sn]').textContent = `${r.total} set${r.total === 1 ? '' : 's'}${r.total > r.sets.length ? ` (the last ${r.sets.length} shown)` : ''}`;
    const grid = pane.querySelector('.ag-tr-grid');
    grid.innerHTML = r.sets.length ? r.sets.slice().reverse().map(s => `<button type="button" class="ag-tr-si" data-sid="${esc(s.id)}" title="${esc(s.desc || s.name)}">${s.thumb ? `<img loading="lazy" alt="" src="${fileUrl(s.key, s.thumb, 240)}">` : '<span class="ag-tr-noimg">▦</span>'}<b>${esc(s.name)}</b><small>${esc(s.domain)} › ${esc(pretty(s.category))}</small></button>`).join('') : '<p class="ag-muted">No sets.</p>';
    grid.querySelectorAll('[data-sid]').forEach(b => b.onclick = () => openSet(b.dataset.sid));
  }
  // the few measures that say most about one picture of a set, by what kind of picture it is
  function chanFacts(c) {
    const m = c.m || {}, out = [];
    const put = (label, key, v) => { if (v != null && Number.isFinite(+v)) out.push(`${label} ${fmtMeasure(key, v)}`); };
    if (m.values) { put('average', 'mean', m.values.mean); put('variation', 'std', m.values.std); put('range', 'p', m.values.p95 - m.values.p5); }
    else if (m.normal) { put('bumpiness', 'b', m.normal.bumpiness); put('flat', 'flat_share', m.normal.flat_share); }
    else if (m.emission) { put('glowing', 'share', m.emission.share); put('glow', 'b', m.emission.brightness); }
    else if (m.w_h != null) { put('width ÷ height', 'w', m.w_h); put('depth ÷ height', 'd', m.d_h); put('fills', 'fill', m.fill); }
    else { put('brightness', 'b', m.brightness); put('contrast', 'c', m.contrast); put('saturation', 's', m.saturation); put('temperature', 'cct', m.cct); put('grain', 'g', m.grain); put('repeats every', 'repeat_frac', m.repeat_frac); }
    return out.length ? `<span>${out.map(esc).join(' · ')}</span>` : '';
  }
  async function openSet(sid) {
    const out = $('[data-p="sets"] .ag-tr-set');
    let r;
    try { r = await api('/api/agent/training/sets/' + sid); } catch (e) { note?.(e.message); return; }
    const presets = K.training?.light_presets || {};
    const prompt = Object.entries(r.prompt || {});
    out.hidden = false;
    out.innerHTML = `<div class="ag-tr-seth"><h4>${esc(r.domain)} › ${esc(pretty(r.category))} › ${esc(r.name)}</h4><button type="button" class="ag-vw-x" aria-label="Close">×</button></div>
      ${prompt.length ? `<table class="ag-tr-t">${prompt.map(([a, b]) => `<tr><td>${esc(pretty(a))}</td><td>${esc(b)}</td></tr>`).join('')}</table>` : ''}
      <div class="ag-tr-chans">${(r.channels || []).map(c => `<figure>${/\.(png|jpe?g|webp|tiff?|bmp|exr)$/i.test(c.file) ? `<a href="${fileUrl(r.key, c.file)}" target="_blank" rel="noopener"><img loading="lazy" alt="${esc(c.channel)}" src="${fileUrl(r.key, c.file, 300)}"></a>` : ''}<figcaption><b>${esc(pretty(c.channel))}</b> <small>${esc(c.kind.replace(/_/g, ' '))}${c.size ? ' · ' + c.size.join(' × ') : ''}</small>${chanFacts(c)}${c.m?.palette?.length ? `<div class="ag-sw">${c.m.palette.slice(0, 6).map(h => `<i style="background:${esc(h)}" title="${esc(h)}"></i>`).join('')}</div>` : ''}${c.text ? `<em>${esc(c.text.slice(0, 160))}</em>` : ''}</figcaption></figure>`).join('')}</div>
      ${r.errors?.length ? `<p class="ag-tr-err">${r.errors.map(esc).join('<br>')}</p>` : ''}`;
    out.querySelector('.ag-vw-x').onclick = () => { out.hidden = true; };
    out.scrollIntoView({ block: 'nearest' });
  }

  return {
    async show(opt = {}) {
      S.visible = true;
      await refresh();
      if (opt.q != null) S.setQ = opt.q;
      if (opt.pane === 'drive') { if (S.st.settings.source !== 'drive') await save({ source: 'drive' }); $('[data-sec="source"]').scrollIntoView({ block: 'nearest' }); $('[data-sec="source"]').classList.add('flash'); setTimeout(() => $('[data-sec="source"]').classList.remove('flash'), 1600); }
      showPane(opt.pane && opt.pane !== 'drive' ? opt.pane : S.pane);
      schedule();
    },
    hide() { S.visible = false; clearTimeout(S.timer); },
    refresh,
  };
}
