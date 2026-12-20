// The Agent tab. Top: project tabs (each linked to a project, + adds one, a double-click renames, × closes)
// and the views (Chats, Skills, Brain). Left: the tab's chats as a tree — “New chat” starts empty, “Child
// chat” under a chat knows everything of the chats above it (their messages, values, names and renders).
// Middle: the chosen chat with its Chat and Template sub-tabs. The paint blob lives on the chat bar.

import { Memory, resolveTargets } from './brain.js';
import { CATEGORIES } from './skills/registry.js';
import { NodeEditor, resultView, nodeTypeMap } from './nodes.js';
import { createBlob, blobAvatar } from './blob.js';
import { passUrl, PASS_INFO, PASS_ORDER } from './passes.js';
import { revealControl } from './skills/system.js';
import { mountTraining } from './training.js';
import { mountSourceButton, mountModelPreview, approveModelPreview, downloadModelPreview } from './model3d.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const api = async (url, opt = {}) => {
  const r = await fetch(url, { ...opt, headers: { 'Content-Type': 'application/json', ...(opt.headers || {}) }, body: opt.body && typeof opt.body !== 'string' ? JSON.stringify(opt.body) : opt.body });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(typeof d.detail === 'string' ? d.detail : 'The server said no (' + r.status + ').');
  return d;
};
const EXAMPLES = ['What can you do?', 'Golden hour', 'Make the chairs 20% bigger', 'Put the lamp on the table', 'Render with passes', 'Make the render cinematic', 'Why is it slow?', 'How do I export to HTML?', 'Set shadow quality to ultra', 'Let width = 3'];
const catOf = id => CATEGORIES.find(c => c.id === id) || { color: '#94a3b8', icon: '•', name: id };
const ago = t => { const s = (Date.now() / 1000 - t); return s < 60 ? 'now' : s < 3600 ? Math.round(s / 60) + ' min' : s < 86400 ? Math.round(s / 3600) + ' h' : Math.round(s / 86400) + ' d'; };

export function mountAgent(pane, { K, skills, brain, THREE }) {
  pane.innerHTML = `
  <div class="ag-root">
    <header class="ag-top">
      <div class="ag-ptabs" role="tablist" aria-label="Agent project tabs"></div>
      <button type="button" class="ag-ptab-add" title="A new project tab with its own chats" aria-label="New project tab">+</button>
      <div class="ag-link"></div>
      <div class="ag-views" role="tablist" aria-label="Agent views">
        <button type="button" role="tab" data-view="chats" aria-selected="true">Chats</button>
        <button type="button" role="tab" data-view="skills" aria-selected="false">Skills</button>
        <button type="button" role="tab" data-view="brain" aria-selected="false">Brain</button>
        <button type="button" role="tab" data-view="training" aria-selected="false" title="The daily training from the dataset">Training</button>
      </div>
    </header>
    <div class="ag-body">
      <section class="ag-v-chats">
        <aside class="ag-tree">
          <div class="ag-tree-h"><b>Chats</b><button type="button" class="ag-btn small" data-new-chat title="A new chat that starts empty">+ New chat</button></div>
          <div class="ag-tree-b" role="tree" aria-label="Chats of this project tab"></div>
          <p class="ag-tree-note">A <b>child chat</b> (⤷) knows everything in the chats above it. A <b>new chat</b> starts empty.</p>
        </aside>
        <main class="ag-chat">
          <div class="ag-chat-h">
            <button type="button" class="ag-tree-tog" aria-label="Show the chats" title="Chats" aria-expanded="false">☰</button>
            <div class="ag-chat-title"><input class="ag-title-in" aria-label="Chat name" data-no-undo><span class="ag-lineage"></span></div>
            <div class="ag-sub" role="tablist" aria-label="Chat views">
              <button type="button" role="tab" data-sub="chat" aria-selected="true">Chat</button>
              <button type="button" role="tab" data-sub="template" aria-selected="false">Template</button>
            </div>
          </div>
          <div class="ag-chat-v">
            <div class="ag-msgs" aria-live="polite"></div>
            <div class="ag-suggest"></div>
            <div class="ag-composer">
              <div class="ag-blob-host"></div>
              <div class="ag-bar">
                <textarea class="ag-in" rows="1" placeholder="Ask the agent… (Enter sends, Shift+Enter: new line)" aria-label="Message to the agent" data-no-undo></textarea>
                <button type="button" class="ag-send" title="Send (Enter)" aria-label="Send">➤</button>
              </div>
            </div>
          </div>
          <div class="ag-tpl-v" hidden></div>
        </main>
      </section>
      <section class="ag-v-skills" hidden></section>
      <section class="ag-v-brain" hidden></section>
      <section class="ag-v-training" hidden></section>
    </div>
    <div class="ag-viewer" hidden role="dialog" aria-modal="true" aria-label="Render passes"></div>
  </div>`;
  const $ = s => pane.querySelector(s), $$ = s => [...pane.querySelectorAll(s)];
  const S = { tabs: [], active: null, chats: [], chat: null, lineage: [], memory: null, long: null, editor: null, busy: false, saveT: 0, view: 'chats', sub: 'chat', showParents: false, stick: true, training: null };
  const undoMap = new Map(); let undoSeq = 0;
  // undo ids are kept with the chat (“… instead” undoes the last request): unique per page load, so an id saved
  // before a reload never names a newer step
  const undoPage = Date.now().toString(36);
  const blob = createBlob($('.ag-blob-host'), {
    onClick: () => {},
    onSuggest: t => { if (input && t) { input.value = t; grow(); input.focus(); } },
  });
  window.rtaAgentBlob = blob;

  function activeProject() {
    const t = S.tabs.find(x => x.id === S.active);
    if (t?.project?.id) return t.project;
    if (K.scene?.id) return { id: K.scene.id, name: K.scene.name || K.scene.id, kind: 'scene' };
    return null;
  }
  function emptyLong() {
    return { system: { userName: null, facts: [], preferences: {}, variables: {}, recentActions: [], topics: [], semanticMeanings: [] }, projects: {}, getProject: activeProject, recordEvent: recordLongEvent, clear: clearLongMemory };
  }
  function applyLocalLongEvent(L, ev) {
    if (!L || !ev) return;
    const now = ev.ts || Date.now() / 1000;
    const pid = ev.projectId || activeProject()?.id || null;
    const pname = ev.projectName || activeProject()?.name || pid || '';
    const ensureProj = () => {
      if (!pid) return null;
      L.projects[pid] = L.projects[pid] || { id: pid, name: pname, lastOpened: now, facts: [], aliases: {}, variables: {}, preferences: {}, recentActions: [], snapshot: null };
      if (pname) L.projects[pid].name = pname;
      L.projects[pid].lastOpened = now;
      return L.projects[pid];
    };
    if (ev.kind === 'userName') L.system.userName = ev.value || null;
    else if (ev.kind === 'fact' && ev.text) {
      const isProj = ev.scope === 'project' && pid;
      const arr = isProj ? ensureProj().facts : L.system.facts;
      const cap = isProj ? 200 : 300;
      if (!arr.some(f => String(f?.text || f).toLowerCase() === ev.text.toLowerCase())) {
        arr.push({ text: ev.text, ts: now });
        if (arr.length > cap) arr.splice(0, arr.length - cap);
      }
    } else if (ev.kind === 'alias' && ev.name && pid) {
      ensureProj().aliases[ev.name.toLowerCase()] = [...(ev.ids || [])];
    } else if (ev.kind === 'variable' && ev.name) {
      const holder = ev.scope === 'project' && pid ? ensureProj().variables : L.system.variables;
      holder[ev.name.toLowerCase()] = ev.value;
    } else if (ev.kind === 'preference' && ev.key) {
      const holder = ev.scope === 'project' && pid ? ensureProj().preferences : L.system.preferences;
      holder[ev.key] = ev.value;
    } else if (ev.kind === 'action' && ev.summary) {
      const e = { ts: now, skill: ev.skill || '', summary: ev.summary, projectId: pid, projectName: pname };
      L.system.recentActions.push(e);
      if (L.system.recentActions.length > 120) L.system.recentActions.splice(0, L.system.recentActions.length - 120);
      if (pid) {
        const pa = ensureProj().recentActions;
        pa.push(e);
        if (pa.length > 80) pa.splice(0, pa.length - 80);
      }
    } else if (ev.kind === 'topic' && ev.user) {
      L.system.topics.push({ ts: now, user: ev.user, reply: ev.reply || '', projectId: pid, projectName: pname });
      if (L.system.topics.length > 80) L.system.topics.splice(0, L.system.topics.length - 80);
    } else if (ev.kind === 'snapshot' && pid && ev.snapshot) {
      ensureProj().snapshot = { ...ev.snapshot, updated: now };
    } else if (ev.kind === 'semanticMeaning' && ev.entry) {
      L.system.semanticMeanings = L.system.semanticMeanings || [];
      const idx = L.system.semanticMeanings.findIndex(x => x?.id === ev.entry.id);
      if (idx >= 0) L.system.semanticMeanings[idx] = ev.entry;
      else L.system.semanticMeanings.push(ev.entry);
      if (L.system.semanticMeanings.length > 160) L.system.semanticMeanings.splice(0, L.system.semanticMeanings.length - 160);
    } else if (ev.kind === 'forgetSemanticMeaning') {
      const q = String(ev.match || '').trim().toLowerCase();
      if (!q || q === 'all' || q === 'everything') L.system.semanticMeanings = [];
      else {
        L.system.semanticMeanings = (L.system.semanticMeanings || []).filter(x =>
          !String(x?.utterance || '').toLowerCase().includes(q)
          && !String(x?.label || '').toLowerCase().includes(q)
          && !String(x?.skillId || '').toLowerCase().includes(q)
        );
      }
    }
  }
  function recordLongEvent(ev) {
    if (!S.long) S.long = emptyLong();
    applyLocalLongEvent(S.long, ev);
    api('/api/agent/memory/event', { method: 'POST', body: ev }).catch(() => {});
  }
  async function clearLongMemory({ scope = 'all', projectId = null, match = null } = {}) {
    const q = new URLSearchParams({ scope });
    if (projectId) q.set('projectId', projectId);
    if (match) q.set('match', match);
    const updated = await api('/api/agent/memory?' + q.toString(), { method: 'DELETE' }).catch(() => null);
    if (updated && S.long) {
      S.long.system = updated.system;
      S.long.projects = updated.projects;
    }
    return S.long;
  }
  let lastSnapKey = '';
  function captureProjectSnapshot(force = false) {
    const p = K.scene?.id ? { id: K.scene.id, name: K.scene.name || K.scene.id } : activeProject();
    if (!p?.id) return;
    const layers = K.layers() || [];
    const groups = {};
    const buildings = [];
    for (const l of layers) {
      const r = l.role || l.object_group || 'object';
      groups[r] = (groups[r] || 0) + 1;
      if ((l.role === 'building' || l.object_group === 'main_building') && buildings.length < 30 && l.name) buildings.push(l.name);
    }
    const timeBtn = document.querySelector('[data-time3d][aria-pressed="true"]')?.textContent?.trim() || null;
    const shadowQ = document.getElementById('shadowQuality')?.value || null;
    const key = `${p.id}|${layers.length}|${buildings.slice(0, 6).join(',')}|${timeBtn}|${shadowQ}`;
    if (!force && key === lastSnapKey) return;
    lastSnapKey = key;
    recordLongEvent({
      kind: 'snapshot',
      projectId: p.id,
      projectName: p.name,
      snapshot: { objectCount: layers.length, buildings, groups, lighting: { time: timeBtn, shadowQuality: shadowQ } },
    });
  }

  // ---------------------------------------------------------------- state
  async function load() {
    const [st, lm] = await Promise.all([
      api('/api/agent/state'),
      api('/api/agent/memory').catch(() => null),
    ]);
    S.long = Object.assign(emptyLong(), lm || {});
    S.long.getProject = activeProject;
    S.long.recordEvent = recordLongEvent;
    S.long.clear = clearLongMemory;
    S.tabs = st.tabs; S.active = st.active || st.tabs[0]?.id; S.chats = st.chats;
    drawTabs();
    const inTab = S.chats.filter(c => c.tab === S.active);
    const last = localGet('chat.' + S.active);
    await openChat((inTab.find(c => c.id === last) || inTab[inTab.length - 1])?.id);
    captureProjectSnapshot();
  }
  function localGet(k) { try { return localStorage.getItem('rta.agent.' + k); } catch (e) { return null; } }
  function localSet(k, v) { try { localStorage.setItem('rta.agent.' + k, v); } catch (e) { /* private window */ } }
  async function refreshList() { const st = await api('/api/agent/state'); S.tabs = st.tabs; S.chats = st.chats; drawTabs(); drawTree(); }

  // ---------------------------------------------------------------- project tabs
  function drawTabs() {
    const box = $('.ag-ptabs'); box.replaceChildren();
    for (const t of S.tabs) {
      const b = document.createElement('div'); b.className = 'ag-ptab'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(t.id === S.active)); b.tabIndex = 0;
      b.innerHTML = `<span class="ag-ptab-n">${esc(t.name)}</span>${t.project ? `<small title="Linked project">▤ ${esc(t.project.name)}</small>` : ''}<button type="button" class="ag-ptab-x" title="Close this tab and its chats" aria-label="Close ${esc(t.name)}">×</button>`;
      b.onclick = e => { if (e.target.closest('.ag-ptab-x')) return; if (t.id !== S.active) switchTab(t.id); };
      b.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); switchTab(t.id); } if (e.key === 'F2') rename(); };
      const rename = () => { const n = prompt('Name of this project tab', t.name); if (n && n.trim()) api('/api/agent/tabs/' + t.id, { method: 'PATCH', body: { name: n.trim() } }).then(refreshList).catch(err => note(err.message)); };
      b.ondblclick = rename;
      b.querySelector('.ag-ptab-x').onclick = async () => {
        const n = S.chats.filter(c => c.tab === t.id).length;
        if (S.tabs.length === 1) { note('This is the only tab. Rename it with a double-click.'); return; }
        if (!confirm(`Close “${t.name}” and delete its ${n} chat${n === 1 ? '' : 's'} with their renders?`)) return;
        const r = await api('/api/agent/tabs/' + t.id, { method: 'DELETE' });
        await refreshList();
        if (S.active === t.id) { S.active = r.active; await openChat(lastChatOf(S.active)); }
      };
      box.append(b);
    }
    drawLink();
  }
  function lastChatOf(tid) { const inTab = S.chats.filter(c => c.tab === tid); const l = localGet('chat.' + tid); return (inTab.find(c => c.id === l) || inTab[inTab.length - 1])?.id; }
  async function switchTab(tid) {
    await flushSave();
    S.active = tid; api('/api/agent/tabs/' + tid, { method: 'PATCH', body: { active: true } }).catch(() => {});
    drawTabs();
    await openChat(lastChatOf(tid));
  }
  $('.ag-ptab-add').onclick = async () => {
    await flushSave();
    const r = await api('/api/agent/tabs', { method: 'POST', body: { name: `Project ${S.tabs.length + 1}`, project: K.scene ? { id: K.scene.id, name: K.scene.name, kind: 'scene' } : null } });
    S.active = r.tab.id; await refreshList(); await openChat(r.chat.id);
  };
  async function drawLink() {
    const t = S.tabs.find(x => x.id === S.active), box = $('.ag-link');
    const ps = await K.loadProjects();
    box.innerHTML = `<label>Project <select aria-label="Project linked to this tab" data-no-undo><option value="">— none —</option>${ps.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select></label><button type="button" class="ag-btn small" data-open-proj title="Open the linked project in the 3D tab">Open</button>`;
    const sel = box.querySelector('select'); sel.value = t?.project?.id || '';
    sel.onchange = async () => { const p = ps.find(x => x.id === sel.value); await api('/api/agent/tabs/' + S.active, { method: 'PATCH', body: { project: p ? { id: p.id, name: p.name, kind: 'scene' } : null } }); await refreshList(); };
    box.querySelector('[data-open-proj]').onclick = async () => { const id = sel.value; if (!id) { note('Choose a project first.'); return; } document.querySelector('.tabs .tab[data-tab="view3d"]')?.click(); await window.rtaSceneAPI?.open?.(id); };
  }
  async function linkProject(p) { await api('/api/agent/tabs/' + S.active, { method: 'PATCH', body: { project: p ? { ...p, kind: 'scene' } : null } }); await refreshList(); }

  // ---------------------------------------------------------------- the chat tree
  function drawTree() {
    const box = $('.ag-tree-b'); box.replaceChildren();
    const list = S.chats.filter(c => c.tab === S.active), kids = new Map();
    for (const c of list) { const p = list.some(x => x.id === c.parent) ? c.parent : null; if (!kids.has(p)) kids.set(p, []); kids.get(p).push(c); }
    const row = (c, depth) => {
      const r = document.createElement('div'); r.className = 'ag-node-row' + (c.id === S.chat?.id ? ' on' : ''); r.setAttribute('role', 'treeitem'); r.tabIndex = 0;
      r.setAttribute('aria-selected', String(c.id === S.chat?.id)); r.style.setProperty('--d', depth);
      r.innerHTML = `<span class="ag-tw">${depth ? '⤷' : '◆'}</span><span class="ag-tn">${esc(c.title)}</span><small>${c.count || ''}</small>
        <span class="ag-ta"><button type="button" data-a="child" title="A child chat: it knows everything in this one" aria-label="Child chat of ${esc(c.title)}">⤷</button><button type="button" data-a="ren" title="Rename" aria-label="Rename ${esc(c.title)}">✎</button><button type="button" data-a="del" title="Delete with the chats under it" aria-label="Delete ${esc(c.title)}">🗑</button></span>`;
      r.onclick = e => { const a = e.target.closest('[data-a]')?.dataset.a; if (a === 'child') newChat(c.id); else if (a === 'ren') renameChat(c); else if (a === 'del') deleteChat(c); else if (c.id !== S.chat?.id) openChat(c.id); };
      r.onkeydown = e => { if (e.key === 'Enter') openChat(c.id); if (e.key === 'F2') renameChat(c); if (e.key === 'Delete') deleteChat(c); };
      box.append(r);
      for (const k of kids.get(c.id) || []) row(k, depth + 1);
    };
    for (const c of kids.get(null) || []) row(c, 0);
    if (!list.length) box.innerHTML = '<p class="ag-muted">No chats yet.</p>';
  }
  $('[data-new-chat]').onclick = () => newChat(null);
  async function newChat(parent) {
    await flushSave();
    const c = await api('/api/agent/chats', { method: 'POST', body: { tab: S.active, parent, title: parent ? 'Child of ' + (S.chats.find(x => x.id === parent)?.title || 'chat') : 'New chat' } });
    await refreshList(); await openChat(c.id);
    $('.ag-in').focus();
  }
  function renameChat(c) { const n = prompt('Name of this chat', c.title); if (n && n.trim()) api('/api/agent/chats/' + c.id, { method: 'PUT', body: { title: n.trim() } }).then(async () => { if (S.chat?.id === c.id) { S.chat.title = n.trim(); $('.ag-title-in').value = n.trim(); } await refreshList(); }); }
  async function deleteChat(c) {
    const under = S.chats.filter(x => x.tab === S.active && lineageOf(x.id).includes(c.id) && x.id !== c.id).length;
    if (!confirm(`Delete “${c.title}”${under ? ` and the ${under} chat${under === 1 ? '' : 's'} under it` : ''}, with ${under ? 'their' : 'its'} renders?`)) return;
    await api('/api/agent/chats/' + c.id, { method: 'DELETE' });
    if (S.chat?.id === c.id || lineageOf(S.chat?.id).includes(c.id)) S.chat = null;
    await refreshList();
    if (!S.chat) { const rest = S.chats.filter(x => x.tab === S.active); if (rest.length) await openChat(rest[rest.length - 1].id); else await newChat(null); }
  }
  function lineageOf(id) { const out = []; let cur = id, n = 0; while (cur && n++ < 64) { out.push(cur); cur = S.chats.find(x => x.id === cur)?.parent; } return out; }

  // ---------------------------------------------------------------- one chat
  async function openChat(cid) {
    if (!cid) { await newChat(null); return; }
    const lin = (await api('/api/agent/chats/' + cid + '/lineage')).chats;
    S.lineage = lin; S.chat = lin[lin.length - 1];
    S.memory = new Memory(S.chat.memory || {}, lin.slice(0, -1).reverse().map(c => c.memory || {}), S.long);
    captureProjectSnapshot();
    localSet('chat.' + S.active, cid);
    $('.ag-root').classList.remove('tree-open'); $('.ag-tree-tog').setAttribute('aria-expanded', 'false');
    $('.ag-title-in').value = S.chat.title;
    const parents = lin.slice(0, -1);
    $('.ag-lineage').innerHTML = parents.length ? `continues from ${parents.map(p => `<a href="#" data-goto="${p.id}">${esc(p.title)}</a>`).join(' › ')} <button type="button" class="ag-link-btn" data-show-parents>${S.showParents ? 'hide' : 'show'} their messages</button>` : '';
    $('.ag-lineage').querySelectorAll('[data-goto]').forEach(a => a.onclick = e => { e.preventDefault(); openChat(a.dataset.goto); });
    $('.ag-lineage').querySelector('[data-show-parents]')?.addEventListener('click', () => { S.showParents = !S.showParents; openChat(S.chat.id); });
    drawTree(); drawMessages();
    if (S.editor) { S.editor.load(S.chat.template); S.editor.chatId = S.chat.id; }
    suggest();
  }
  // narrow screens: the chat list opens over the chat
  const treeOpen = on => { $('.ag-root').classList.toggle('tree-open', on); $('.ag-tree-tog').setAttribute('aria-expanded', String(on)); };
  $('.ag-tree-tog').onclick = () => treeOpen(!$('.ag-root').classList.contains('tree-open'));
  $('.ag-title-in').addEventListener('change', () => { const v = $('.ag-title-in').value.trim(); if (v && S.chat) { S.chat.title = v; api('/api/agent/chats/' + S.chat.id, { method: 'PUT', body: { title: v } }).then(refreshList); } });
  function saveSoon() { clearTimeout(S.saveT); S.saveT = setTimeout(flushSave, 700); }
  async function flushSave() {
    clearTimeout(S.saveT);
    if (!S.chat) return;
    const c = S.chat;
    c.memory = S.memory?.toJSON() || c.memory;
    if (S.editor && S.editor.chatId === c.id) c.template = S.editor.toJSON();
    try { await api('/api/agent/chats/' + c.id, { method: 'PUT', body: { messages: c.messages, memory: c.memory, template: c.template } }); }
    catch (e) { note('Saving the chat failed: ' + e.message); }
  }
  // a last save when the page goes (a small chat fits a keep-alive request)
  addEventListener('pagehide', () => {
    if (!S.chat || !S.saveT) return;
    const c = S.chat; c.memory = S.memory?.toJSON() || c.memory;
    if (S.editor && S.editor.chatId === c.id) c.template = S.editor.toJSON();
    const body = JSON.stringify({ messages: c.messages, memory: c.memory, template: c.template });
    if (body.length < 60000) try { fetch('/api/agent/chats/' + c.id, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }); } catch (e) { /* gone */ }
  });

  // ---------------------------------------------------------------- messages
  function drawMessages() {
    const box = $('.ag-msgs'); box.replaceChildren();
    if (S.showParents) for (const p of S.lineage.slice(0, -1)) { const h = document.createElement('div'); h.className = 'ag-parent-h'; h.textContent = '— from “' + p.title + '” —'; box.append(h); for (const m of p.messages || []) box.append(messageEl(m, true)); }
    const msgs = S.chat.messages || [];
    if (!msgs.length) {
      const inh = S.lineage.length > 1;
      box.innerHTML += `<div class="ag-hello">${inh ? `<p>This child chat knows the chats above it: ${S.lineage.slice(0, -1).reduce((n, c) => n + (c.messages || []).length, 0)} messages, ${Object.keys(S.memory.allVariables()).length} values, ${Object.keys(S.memory.allAliases()).length} names, ${S.memory.inherited.reduce((n, m) => n + (m.renders || []).length, 0)} renders.</p>` : ''}<p><b>Hi! I’m your paint blob.</b> I know every control, command and page of this program and the open scene. Tell me what to change, ask me how something works, or open <b>Template</b> to build it with nodes.</p></div>`;
    }
    for (const m of msgs) box.append(messageEl(m));
    scrollDown();
  }
  function messageEl(m, faded = false) {
    const d = document.createElement('div'); d.className = 'ag-msg ' + m.role + (faded ? ' faded' : ''); d.dataset.id = m.id;
    if (m.role === 'user') { d.innerHTML = `<div class="ag-bub">${esc(m.text)}</div>`; return d; }
    d.append(blobAvatar(blob.hue, m.mood || 'idle'));
    const b = document.createElement('div'); b.className = 'ag-bub'; d.append(b);
    if (m.text) b.insertAdjacentHTML('beforeend', `<p class="ag-say">${esc(m.text)}</p>`);
    for (const r of m.results || []) b.append(resultCard(r, m, faded));
    if (m.ask && !faded) {
      const a = document.createElement('div'); a.className = 'ag-ask';
      a.innerHTML = `<p>${esc(m.ask.question)}</p>`;
      for (const [i, o] of (m.ask.options || []).entries()) { const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'ag-btn small'; btn.textContent = o.label; btn.disabled = !!m.answered; btn.onclick = () => { m.answered = true; send(String(i + 1), { label: o.label }); }; a.append(btn); }
      b.append(a);
    }
    if (m.thoughts && !faded) {
      const det = document.createElement('details'); det.className = 'ag-think';
      det.innerHTML = `<summary>How I understood it${m.ms != null ? ` · ${m.ms} ms` : ''}</summary>
        <div class="ag-think-g"><h5>Understanding</h5><ul>${(m.thoughts.understanding || []).map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>
        <div class="ag-think-g"><h5>Brain</h5><ul>${(m.thoughts.brain || []).map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>
        <div class="ag-think-g"><h5>Processing</h5><ul>${(m.thoughts.processing || []).map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>`;
      b.append(det);
    }
    if (!faded && m.steps?.some(s => s.skill && !/^(chat|help)\./.test(s.skill))) {
      const f = document.createElement('div'); f.className = 'ag-msg-f';
      const nb = document.createElement('button'); nb.type = 'button'; nb.className = 'ag-link-btn'; nb.textContent = 'Open as nodes'; nb.title = 'Lay out what this answer did as nodes in the Template';
      nb.onclick = () => { showSub('template'); const n = S.editor.fromSteps(m.steps.filter(s => s.skill && !/^(chat|help)\./.test(s.skill))); note(`${n} node${n === 1 ? '' : 's'} added to the template.`); };
      f.append(nb); b.append(f);
    }
    return d;
  }
  function resultCard(r, m, faded) {
    const c = document.createElement('div'); c.className = 'ag-card' + (r.ok === false ? ' bad' : '') + (r.state === 'running' ? ' running' : '');
    const sk = skills.get(r.skill), cat = catOf(sk?.cat);
    c.style.setProperty('--cat', cat.color);
    if (r.answer && !r.changes?.length && !r.image && !r.video && !r.offer && !r.actions?.length) { c.classList.add('plain'); }
    c.innerHTML = `<div class="ag-card-h"><span class="ag-card-ic">${esc(cat.icon)}</span><b>${esc(r.name || sk?.name || 'Step')}</b><span class="ag-card-st">${r.state === 'running' ? '…' : r.ok === false ? '✗' : '✓'}</span>${r.ms != null ? `<small>${r.ms} ms</small>` : ''}</div>
      ${r.state === 'running' ? `<div class="ag-prog"><i style="width:${Math.round((r.p || 0.08) * 100)}%"></i></div><p class="ag-muted">${esc(r.msg || 'Working…')}</p>` : ''}
      ${r.text ? `<p class="ag-card-t">${esc(r.text)}</p>` : ''}
      ${(r.changes || []).length ? `<table class="ag-chg"><tr><th>Changed</th><th>From</th><th></th><th>To</th></tr>${r.changes.map(x => `<tr><td>${esc(x.what)}</td><td>${esc(x.from)}</td><td>→</td><td><b>${esc(x.to)}</b></td></tr>`).join('')}</table>` : ''}
      ${(r.swatches || []).length ? `<div class="ag-sw">${r.swatches.map(h => `<i style="background:${esc(h)}" title="${esc(h)}"></i>`).join('')}</div>` : ''}`;
    if (r.modelPreview) {
      const preview = document.createElement('div'); preview.className = 'ag-model-preview';
      c.append(preview);
      mountModelPreview(preview, r.modelPreview);
    }
    if (r.image) c.append(renderThumb(r.image));
    if (r.video) c.append(renderVideoCard(r.video));
    const acts = document.createElement('div'); acts.className = 'ag-card-a';
    if (r.undoId && !faded) {
      const u = document.createElement('button'); u.type = 'button'; u.className = 'ag-btn small'; u.textContent = r.undone ? 'Undone' : 'Undo'; u.disabled = !!r.undone || !undoMap.has(r.undoId);
      if (!undoMap.has(r.undoId) && !r.undone) u.title = 'Undo is kept until the page reloads.';
      u.onclick = async () => { await undoOne(r.undoId); r.undone = true; saveSoon(); u.textContent = 'Undone'; u.disabled = true; };
      acts.append(u);
    }
    if (r.modelPreview && !faded) {
      const approve = document.createElement('button'); approve.type = 'button'; approve.className = 'ag-btn small primary'; approve.textContent = 'Approve & add to scene';
      approve.onclick = async () => {
        approve.disabled = true; approve.textContent = 'Adding…';
        try { const out = await approveModelPreview(r.modelPreview, t => { approve.textContent = t || 'Adding…'; }); if (out.cancelled) { approve.disabled = false; approve.textContent = 'Approve & add to scene'; return; } approve.textContent = 'Added to scene'; note('Added “' + (out.name || r.modelPreview.name) + '” to the scene.'); }
        catch (e) { approve.disabled = false; approve.textContent = 'Approve & add to scene'; note('Import failed: ' + e.message); }
      };
      const dl = document.createElement('button'); dl.type = 'button'; dl.className = 'ag-btn small'; dl.textContent = 'Save to PC';
      dl.onclick = async () => {
        dl.disabled = true; dl.textContent = 'Choose format…';
        try { await downloadModelPreview(r.modelPreview); dl.textContent = 'Save to PC'; }
        catch (e) { dl.textContent = 'Save to PC'; note(e.message); }
        finally { dl.disabled = false; }
      };
      acts.append(approve, dl);
    }
    if (r.offer && !faded) { const o = document.createElement('button'); o.type = 'button'; o.className = 'ag-btn small primary'; o.textContent = r.offer.label; o.onclick = () => runDirect(r.offer.skill, r.offer.args, r.offer.label); acts.append(o); }
    if (!faded && Array.isArray(r.actions)) {
      for (const act of r.actions) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'ag-btn small' + (act.primary ? ' primary' : '');
        b.textContent = act.label;
        if (act.title) b.title = act.title;
        b.onclick = () => {
          if (typeof act.onClick === 'function') return act.onClick();
          runDirect(act.skill, act.args || {}, act.chatLabel || act.label);
        };
        acts.append(b);
      }
    }
    if (r.focus?.length && !faded) { const f = document.createElement('button'); f.type = 'button'; f.className = 'ag-btn small'; f.textContent = 'Show in 3D'; f.title = 'Select them and frame them in the 3D tab'; f.onclick = () => { window.rtaSceneAPI?.selectIds?.(r.focus); document.querySelector('.tabs .tab[data-tab="view3d"]')?.click(); setTimeout(() => window.rta3DView?.focusLayers?.(r.focus), 120); }; acts.append(f); }
    if (acts.children.length) c.append(acts);
    return c;
  }
  function renderVideoCard(vid) {
    const box = document.createElement('div'); box.className = 'ag-vid-card';
    const live = vid.draftId && window.rtaVideoDrafts?.get?.(vid.draftId);
    const srcUrl = live?.url || vid.url || '';
    const dur = vid.duration ? `${Number(vid.duration).toFixed(1)}s` : '';
    const mb = vid.sizeBytes ? `${(vid.sizeBytes / (1024 * 1024)).toFixed(2)} MB` : '';
    const dims = (vid.width && vid.height) ? `${vid.width}×${vid.height}` : '';
    const fps = vid.fps ? `${vid.fps}fps` : '';
    const specs = [dims, fps, dur, mb].filter(Boolean).join(' · ');
    if (live?.url || (srcUrl && !srcUrl.startsWith('blob:')) || (srcUrl && live)) {
      const v = document.createElement('video');
      v.controls = true; v.playsInline = true; v.preload = 'metadata'; v.src = srcUrl;
      v.onloadeddata = () => { if (S.stick) scrollDown(); };
      box.append(v);
    } else if (srcUrl) {
      const v = document.createElement('video');
      v.controls = true; v.playsInline = true; v.preload = 'metadata'; v.src = srcUrl;
      v.onerror = () => { v.replaceWith(Object.assign(document.createElement('div'), { className: 'ag-vid-expired', textContent: 'Video preview expired after page reload — shoot or render again to regenerate.' })); };
      box.append(v);
    }
    const meta = document.createElement('div'); meta.className = 'ag-vid-meta';
    meta.innerHTML = `<span class="ag-vid-badge">${esc(vid.status || 'Draft Preview')}</span><b>${esc(vid.label || 'Video')}</b>${specs ? `<small>${esc(specs)}</small>` : ''}`;
    box.append(meta);
    return box;
  }
  function renderThumb(img) {
    const f = document.createElement('button'); f.type = 'button'; f.className = 'ag-render'; f.title = 'Open with its passes';
    const p = (img.passes || []).find(x => x.name === 'beauty') || img.passes?.[0];
    f.innerHTML = `<img alt="${esc(img.label || 'Render')}" loading="lazy" src="${p ? passUrl(p.rid, p.name) : ''}"><span>${esc(img.label || 'Render')} · ${(img.passes || []).length} passes</span>`;
    f.onclick = () => openViewer(img);
    f.querySelector('img').onload = () => { if (S.stick) scrollDown(); };   // a picture arriving later keeps the newest message in view
    return f;
  }

  // ---------------------------------------------------------------- the render viewer
  const passLabel = n => ({ ao: 'AO', ids: 'IDs', image: 'Picture' })[n] || n.charAt(0).toUpperCase() + n.slice(1).replace(/_/g, ' ');
  function openViewer(img) {
    const v = $('.ag-viewer');
    let passes = img.passes ? [...img.passes] : [];
    let mem = null;
    if (!passes.length && img.data) { const c = document.createElement('canvas'); c.width = img.data.width; c.height = img.data.height; c.getContext('2d').putImageData(img.data, 0, 0); mem = c.toDataURL('image/png'); passes = [{ name: 'image', url: mem }]; if (img.basis?.passes) passes.push(...img.basis.passes.filter(p => p.name !== 'beauty')); }
    // (a picture made of other pictures — a sheet, a series — keeps its own order and names: meta.order / meta.labels)
    const order = Array.isArray(img.meta?.order) ? img.meta.order : null, names = img.meta?.labels || {};
    if (order) passes.sort((a, b) => ((order.indexOf(a.name) + 1 || 999) - (order.indexOf(b.name) + 1 || 999)));
    else passes.sort((a, b) => ((PASS_ORDER.indexOf(a.name) + 1 || (a.name === 'before' ? 1.5 : a.name === 'image' ? 0.5 : 99)) - (PASS_ORDER.indexOf(b.name) + 1 || (b.name === 'before' ? 1.5 : b.name === 'image' ? 0.5 : 99))));
    const url = p => p.url || passUrl(p.rid, p.name);
    const before = passes.find(p => p.name === 'before');
    v.innerHTML = `<div class="ag-vw">
      <div class="ag-vw-h"><b>${esc(img.label || 'Render')}</b><div class="ag-vw-tabs" role="tablist">${passes.map((p, i) => `<button type="button" role="tab" data-i="${i}" data-pass="${esc(p.name)}" aria-selected="${i === 0}">${esc(names[p.name] || passLabel(p.name))}</button>`).join('')}</div>
        ${before ? '<label class="ag-vw-cmp"><input type="checkbox" data-cmp> Compare with before</label>' : ''}
        <a class="ag-btn small" data-dl download>Download</a><button type="button" class="ag-vw-x" aria-label="Close (Esc)" title="Close (Esc)">×</button></div>
      <div class="ag-vw-img"><img alt=""><div class="ag-vw-before" hidden><img alt=""></div><div class="ag-vw-split" hidden></div></div>
      <p class="ag-vw-info"></p></div>`;
    v.hidden = false;
    const im = v.querySelector('.ag-vw-img > img'), info = v.querySelector('.ag-vw-info'), dl = v.querySelector('[data-dl]');
    const show = i => {
      const p = passes[i]; im.src = url(p); dl.href = url(p); dl.download = `${img.label || 'render'}_${p.name}.png`.replace(/[^\w.-]+/g, '_');
      v.querySelectorAll('.ag-vw-tabs button').forEach(b => b.setAttribute('aria-selected', String(+b.dataset.i === i)));
      info.textContent = (PASS_INFO[p.name] || (p.name === 'before' ? 'The picture before it was enhanced' : p.name === 'image' ? 'The picture' : '')) + (img.meta?.steps?.length && (p.name === 'beauty' || p.name === 'image') ? ' — ' + img.meta.steps.join(' · ') : '') + (img.w ? ` — ${img.w} × ${img.h}` : '');
    };
    v.querySelectorAll('.ag-vw-tabs button').forEach(b => b.onclick = () => show(+b.dataset.i));
    show(0);
    const cmp = v.querySelector('[data-cmp]');
    if (cmp) {
      const bw = v.querySelector('.ag-vw-before'), split = v.querySelector('.ag-vw-split'), box = v.querySelector('.ag-vw-img');
      bw.querySelector('img').src = url(before);
      let at = 0.5;
      const place = () => { bw.style.clipPath = `inset(0 ${(1 - at) * 100}% 0 0)`; split.style.left = at * 100 + '%'; };
      cmp.onchange = () => { bw.hidden = split.hidden = !cmp.checked; show(passes.findIndex(p => p.name === 'beauty') >= 0 ? passes.findIndex(p => p.name === 'beauty') : 0); place(); };
      // the line follows the mouse, or a finger dragging over the picture
      box.onpointermove = box.onpointerdown = e => { if (!cmp.checked) return; const r = im.getBoundingClientRect(); at = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); place(); };
    }
    const close = () => { v.hidden = true; v.replaceChildren(); removeEventListener('keydown', esc2, true); };
    const esc2 = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const cur = [...v.querySelectorAll('.ag-vw-tabs button')].findIndex(b => b.getAttribute('aria-selected') === 'true'); show((cur + (e.key === 'ArrowRight' ? 1 : passes.length - 1)) % passes.length); } };
    addEventListener('keydown', esc2, true);
    v.querySelector('.ag-vw-x').onclick = close;
    v.onclick = e => { if (e.target === v) close(); };
  }

  // ---------------------------------------------------------------- talking
  function ctxBase() {
    const ctx = {
      K, THREE, skills, brain, memory: S.memory, frame: null, _targets: new Map(), _undoIds: [],
      targets(frame) { if (!ctx._targets.has(frame)) ctx._targets.set(frame, resolveTargets(frame.target || null, frame, ctx)); return ctx._targets.get(frame); },
      resolve(np, frame) { return resolveTargets(np, frame, ctx); },
      pushUndo(fn, name) {
        const id = 'u' + undoPage + '.' + (++undoSeq);
        const wrapped = async () => { undoMap.delete(id); try { await Promise.resolve(window.rtaSceneAPI?.whenSaved?.()).catch(() => {}); await fn(); } finally { markUndone(id); } };
        wrapped._rtaUndoMeta = { tag: 'agent', label: name };
        undoMap.set(id, wrapped);
        window.__rtaUndo?.push?.(wrapped, { tag: 'agent', label: name });
        ctx._undoIds.push(id);
        return id;
      },
      progress: () => {}, mood: m => blob.setMood(m, 1600), linkProject, saveSoon, showView: (v, opt) => showView(v, opt),
      template: templateApi,
      undoLast: async n => { let k = 0; const ids = [...undoMap.keys()].reverse(); for (const id of ids.slice(0, n)) { await undoOne(id); k++; } return k; },
      // undo these steps (newest first); those already undone or from before a reload are skipped
      undoIds: async ids => { let k = 0; for (const id of [...(ids || [])].reverse()) if (await undoOne(id)) k++; return k; },
      say: text => { pushMessage({ role: 'agent', text }); },
      ask: (text, o) => talk(text, { fromNode: true, ...o }),
      runSkill: (id, args) => runSkillDirect(id, args, ctx),
      afterRun: () => saveSoon(),
    };
    return ctx;
  }
  async function undoOne(id) {
    const fn = undoMap.get(id); if (!fn) return false;
    window.__rtaUndo?.remove?.(fn);
    await fn();
    return true;
  }
  function markUndone(id) {
    let hit = false;
    for (const m of S.chat?.messages || []) for (const r of m.results || []) if (r.undoId === id && !r.undone) { r.undone = true; hit = true; }
    if (hit) { const keepScroll = $('.ag-msgs').scrollTop; drawMessages(); $('.ag-msgs').scrollTop = keepScroll; }
    saveSoon();
  }
  function pushMessage(m) { m.id = m.id || 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); m.t = m.t || Date.now() / 1000; S.chat.messages.push(m); $('.ag-msgs').append(messageEl(m)); $('.ag-msgs').querySelector('.ag-hello')?.remove(); scrollDown(); saveSoon(); return m; }
  function scrollDown() { const b = $('.ag-msgs'); b.scrollTop = b.scrollHeight; S.stick = true; }
  // follow new messages while the list is at its end; reading further up stays put
  $('.ag-msgs').addEventListener('scroll', () => { const b = $('.ag-msgs'); S.stick = b.scrollHeight - b.scrollTop - b.clientHeight < 60; }, { passive: true });
  // a result as it is kept in the chat (no functions, no pixels)
  function keep(r, undoId) {
    const o = { skill: r.skill, name: r.name, ok: r.ok !== false, text: r.text || '', ms: r.ms, answer: !!r.answer };
    if (r.changes?.length) o.changes = r.changes.map(c => ({ what: String(c.what), from: String(c.from ?? '—'), to: String(c.to ?? '—') }));
    if (r.image?.rid) o.image = { rid: r.image.rid, label: r.image.label, w: r.image.w, h: r.image.h, passes: r.image.passes, meta: { steps: r.image.meta?.steps || [], ...(r.image.meta?.order ? { order: r.image.meta.order, labels: r.image.meta.labels || {} } : {}) } };
    if (r.video) o.video = { draftId: r.video.draftId, url: r.video.url, label: r.video.label, width: r.video.width, height: r.video.height, fps: r.video.fps, duration: r.video.duration, mime: r.video.mime, sizeBytes: r.video.sizeBytes, source: r.video.source, status: r.video.status };
    // Keep the generated model reference with the chat result so the preview can render now and after reopening the chat.
    if (r.modelPreview?.id && r.modelPreview?.glb_url) o.modelPreview = {
      id: String(r.modelPreview.id), name: String(r.modelPreview.name || '3D model'),
      glb_url: String(r.modelPreview.glb_url), source: String(r.modelPreview.source || ''),
      provider_name: String(r.modelPreview.provider_name || ''),
      size: Array.isArray(r.modelPreview.size) ? r.modelPreview.size.slice(0, 3).map(Number) : null,
    };
    if (r.swatches?.length) o.swatches = r.swatches.slice(0, 12);
    if (r.focus?.length) o.focus = r.focus.slice(0, 400);
    if (r.offer) o.offer = { label: r.offer.label, skill: r.offer.skill, args: clean(r.offer.args) };
    if (Array.isArray(r.actions) && r.actions.length) o.actions = r.actions.map(a => ({ label: a.label, chatLabel: a.chatLabel, skill: a.skill, primary: !!a.primary, title: a.title, args: clean(a.args) }));
    if (undoId) o.undoId = undoId;
    return o;
  }
  const clean = a => { const o = {}; for (const [k, v] of Object.entries(a || {})) if (k !== 'frame' && typeof v !== 'function') o[k] = v; return o; };

  async function talk(text, opt = {}) {
    if (!S.chat) return null;
    const ctx = ctxBase();
    const agentMsg = { role: 'agent', results: [], thoughts: null, mood: 'thinking' };
    if (!opt.silent) pushMessage({ role: 'user', text: opt.label ? `${opt.label}` : text, fromNode: !!opt.fromNode });
    const live = pushMessage(agentMsg);
    const liveEl = () => $('.ag-msgs').querySelector(`.ag-msg[data-id="${live.id}"]`);
    blob.setMood('thinking'); blob.work(false);
    let running = null;
    ctx.progress = (msg, p) => { if (running) { running.msg = msg; running.p = p ?? running.p; redraw(); } };
    const redraw = () => { const e = liveEl(); if (e) e.replaceWith(messageEl(live)); scrollDown(); };
    const hooks = {
      step(i, info) {
        if (info.state === 'running') { blob.work(true); running = { skill: null, name: info.name, state: 'running', p: 0.08, msg: '' }; live.results.push(running); redraw(); }
        else if (running) { live.results.splice(live.results.indexOf(running), 1); running = null; }
      },
    };
    let res;
    try { res = await brain.respond(text, ctx, hooks); }
    catch (e) { res = { results: [{ skill: 'chat.say', name: 'Error', ok: false, text: e.message }], thoughts: { understanding: [], brain: [], processing: [String(e.stack || e)] }, steps: [] }; }
    blob.work(false);
    live.results = res.results.map(r => keep(r));
    // undo ids: brain.runSteps pushed them in order through ctx.pushUndo; tie them to the results that had one
    let k = 0; res.results.forEach((r, i) => { if (r.undo && ctx._undoIds[k]) live.results[i].undoId = ctx._undoIds[k++]; });
    live.thoughts = res.thoughts; live.ms = res.ms; live.mood = res.results.some(r => r.ok === false) ? 'sad' : 'happy';
    live.steps = (res.steps || []).filter(s => s.skill).map(s => ({ skill: s.skill.id, args: clean(s.args) }));
    if (res.ask) live.ask = { question: res.ask.question, options: (res.ask.options || []).map(o => ({ label: o.label })) };
    if (!live.results.length && !res.ask) live.text = 'Done.';
    redraw();
    const bad = res.results.some(r => r.ok === false);
    blob.setMood(res.ask ? 'confused' : bad ? 'sad' : res.results.some(r => r.skill === 'help.unknown') ? 'confused' : 'happy', 1800);
    if (res.ask) blob.say('Which one?', 2000);
    saveSoon(); refreshCounts();
    return res;
  }
  async function send(text, opt = {}) {
    text = String(text || '').trim();
    if (!text || S.busy) return;
    S.busy = true; $('.ag-send').disabled = true;
    try { await talk(text, opt); } finally { S.busy = false; $('.ag-send').disabled = false; suggest(); }
  }
  // a skill run straight from a button or a node
  async function runSkillDirect(id, args, ctx = ctxBase()) {
    const sk = skills.get(id); if (!sk) throw new Error('No skill ' + id);
    await Promise.resolve(window.rtaSceneAPI?.whenSaved?.()).catch(() => {});
    const r = await sk.run(args || {}, ctx) || {};
    if (r.focus?.length) { ctx.memory.focus = r.focus; ctx.memory.own.focusLabel = r.focusLabel || ''; }
    if (r.undo) r.undoId = ctx.pushUndo(r.undo, sk.name);
    if (sk.remember !== false && r.ok !== false) ctx.memory.last = { skill: id, args: clean(args) };
    saveSoon();
    return { skill: id, name: sk.name, ok: r.ok !== false, ...r };
  }
  async function runDirect(id, args, label) {
    if (S.busy) return;
    S.busy = true; blob.work(true);
    try {
      pushMessage({ role: 'user', text: label });
      const t0 = performance.now(), r = await runSkillDirect(id, args);
      r.ms = Math.round(performance.now() - t0);
      pushMessage({ role: 'agent', results: [keep(r, r.undoId)], mood: 'happy', steps: [{ skill: id, args: clean(args) }] });
      blob.setMood(r.ok === false ? 'sad' : 'happy', 1500);
    } catch (e) { pushMessage({ role: 'agent', results: [{ name: 'Error', ok: false, text: e.message }] }); blob.setMood('sad', 1500); }
    finally { S.busy = false; blob.work(false); }
  }
  function refreshCounts() { const c = S.chats.find(x => x.id === S.chat?.id); if (c) { c.count = S.chat.messages.length; drawTree(); } }

  const input = $('.ag-in');
  input.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); const t = input.value; input.value = ''; grow(); send(t); }
    if (e.key === 'ArrowUp' && !input.value) { const mine = (S.chat?.messages || []).filter(m => m.role === 'user'); if (mine.length) { e.preventDefault(); input.value = mine[mine.length - 1].text; grow(); } }
  });
  const grow = () => { input.style.height = 'auto'; input.style.height = Math.min(160, input.scrollHeight) + 'px'; };
  input.addEventListener('input', () => { grow(); blob.setMood(input.value ? 'listening' : 'idle'); });
  input.addEventListener('blur', () => { if (blob.mood === 'listening') blob.setMood('idle'); });
  mountSourceButton($('.ag-bar'), input);      // where 3D models come from: the built-in Agent, a 3D API or an image API
  $('.ag-send').onclick = () => { const t = input.value; input.value = ''; grow(); send(t); };
  function suggest() {
    const box = $('.ag-suggest'); box.replaceChildren();
    const has = (S.chat?.messages || []).length;
    const list = has ? suggestions() : EXAMPLES.slice(0, 6);
    for (const t of list) { const b = document.createElement('button'); b.type = 'button'; b.className = 'ag-chip'; b.textContent = t; b.onclick = () => send(t); box.append(b); }
  }
  function suggestions() {
    const last = S.memory?.last?.skill || '';
    if (last.startsWith('video.')) return ['Save it to PC', 'Save as Content', 'Save to System', 'Apply Teal & Orange grade', 'Speed up 1.5x', 'Add vignette & title'];
    if (last.startsWith('camera.')) return ['Shoot an orbit video', 'Set 85mm shallow DoF', 'Look through camera', 'Dolly push-in shot'];
    if (last.startsWith('render.')) return ['Make it cinematic', 'Warmer', 'Photoreal with the server', 'Analyze the render', 'Download the render'];
    if (last.startsWith('object.')) return ['Undo', 'Do it again', 'Frame them', 'Render with passes'];
    if (last.startsWith('light.')) return ['A bit brighter', 'Night', 'Render with passes', 'Undo'];
    if (last.startsWith('training.')) return ['What did you learn today?', 'Training status', 'What does golden do?', 'Open training'];
    return ['What can you do?', 'Create a 35mm cinema camera', 'Shoot a 360 orbit video', 'Render with passes'];
  }

  // ---------------------------------------------------------------- views and sub-tabs
  function showView(v, opt = {}) {
    S.view = v;
    $$('.ag-views [data-view]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.view === v)));
    $('.ag-v-chats').hidden = v !== 'chats'; $('.ag-v-skills').hidden = v !== 'skills'; $('.ag-v-brain').hidden = v !== 'brain'; $('.ag-v-training').hidden = v !== 'training';
    if (v === 'skills') drawSkills(); if (v === 'brain') drawBrain();
    if (v === 'training') { S.training ??= mountTraining($('.ag-v-training'), { K, note }); S.training.show(opt); } else S.training?.hide();
    blob.setActive(v === 'chats' && S.sub === 'chat' && !pane.hidden);
  }
  $$('.ag-views [data-view]').forEach(b => b.onclick = () => showView(b.dataset.view));
  function showSub(s) {
    S.sub = s;
    $$('.ag-sub [data-sub]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.sub === s)));
    $('.ag-chat-v').hidden = s !== 'chat'; $('.ag-tpl-v').hidden = s !== 'template';
    if (s === 'template') {
      ensureEditor();
      requestAnimationFrame(() => { if (S.editor.fitLater) { S.editor.fitLater = false; S.editor.fit(); } else S.editor.applyView(); });
    }
    blob.setActive(S.view === 'chats' && s === 'chat' && !pane.hidden);
  }
  $$('.ag-sub [data-sub]').forEach(b => b.onclick = () => showSub(b.dataset.sub));
  // the chat's Template editor (made on first use, also while the Template tab is not shown)
  function ensureEditor() {
    if (!S.editor) S.editor = new NodeEditor($('.ag-tpl-v'), { skills, ctxFor: () => ctxBase(), onChange: tpl => { if (S.chat) { S.chat.template = tpl; saveSoon(); } }, openImage: openViewer });
    if (S.editor.chatId !== S.chat?.id) { S.editor.load(S.chat?.template); S.editor.chatId = S.chat?.id; }
    return S.editor;
  }
  let typeCache = null;
  // what the Template skills use: the graph (read without making the editor), the editor, the node types,
  // a copy of the graph for undo, and showing it
  const templateApi = {
    types: () => (typeCache ??= nodeTypeMap(skills)),
    graph() {
      if (S.editor && S.editor.chatId === S.chat?.id) return S.editor.graph;
      const tpl = S.chat?.template || {}, types = templateApi.types();
      const nodes = (tpl.nodes || []).filter(n => types.has(n.type)), ids = new Set(nodes.map(n => n.id));
      return {
        nodes,
        wires: (tpl.wires || []).filter(w => ids.has(w.from?.[0]) && ids.has(w.to?.[0])),
        groups: Array.isArray(tpl.groups) ? tpl.groups : [],
      };
    },
    editor: () => ensureEditor(),
    editorIfMade: () => (S.editor && S.editor.chatId === S.chat?.id ? S.editor : null),
    snapshot: () => JSON.parse(JSON.stringify(ensureEditor().toJSON())),
    restore(snap) { const e = ensureEditor(); e.load(snap); e.changed(); if (S.sub !== 'template') e.fitLater = true; },
    // after a change made while the Template is not shown: fit the view when it is opened
    touched() { const e = ensureEditor(); e.render(); e.changed(); if (S.sub !== 'template' || S.view !== 'chats') e.fitLater = true; },
    show() { showView('chats'); showSub('template'); },
    shown: () => S.view === 'chats' && S.sub === 'template',
  };

  // ---------------------------------------------------------------- the Skills view
  function drawSkills(sel = S.skillSel) {
    const box = $('.ag-v-skills');
    if (!box.firstChild) box.innerHTML = `<aside class="ag-sk-list"><input type="search" placeholder="Find a skill…" aria-label="Find a skill" data-no-undo><div class="ag-sk-cats"></div></aside><article class="ag-sk-detail"></article>`;
    const q = box.querySelector('input').value.trim().toLowerCase(), cats = box.querySelector('.ag-sk-cats');
    box.querySelector('input').oninput = () => drawSkills();
    cats.replaceChildren();
    let total = 0;
    for (const [cid, list] of skills.byCategory()) {
      const items = list.filter(s => !q || (s.name + ' ' + s.summary + ' ' + s.id).toLowerCase().includes(q));
      if (!items.length) continue;
      const c = catOf(cid), h = document.createElement('h5'); h.style.setProperty('--cat', c.color); h.innerHTML = `<span>${esc(c.icon)}</span>${esc(c.name)} <small>${items.length}</small>`; cats.append(h);
      for (const s of items) { total++; const b = document.createElement('button'); b.type = 'button'; b.className = 'ag-sk-i' + (s.id === sel ? ' on' : ''); b.innerHTML = `${esc(s.name)}<small>${esc(s.id)}</small>`; b.onclick = () => { S.skillSel = s.id; drawSkills(s.id); }; cats.append(b); }
    }
    if (!total) cats.innerHTML = '<p class="ag-muted">No skill matches.</p>';
    const s = skills.get(sel) || skills.list()[0];
    if (!s) return;
    const c = catOf(s.cat);
    box.querySelector('.ag-sk-detail').innerHTML = `<div class="ag-sk-h" style="--cat:${c.color}"><span>${esc(c.icon)}</span><div><h3>${esc(s.name)}</h3><small>${esc(s.id)} · ${esc(c.name)}</small></div></div>
      <p class="ag-sk-sum">${esc(s.summary || '')}</p>${s.how ? `<h5>How it works</h5><p>${esc(s.how)}</p>` : ''}
      ${s.params?.length ? `<h5>Inputs</h5><table class="ag-sk-p">${s.params.map(p => `<tr><td>${esc(p.label || p.name)}</td><td><code>${esc(p.name)}</code></td><td>${esc(p.type)}</td><td>${p.def !== undefined ? 'default ' + esc(p.def) : ''}${p.options ? ' · ' + esc(p.options.join(', ')) : ''}</td></tr>`).join('')}</table>` : ''}
      ${s.acts?.length ? `<h5>Words that call it</h5><p class="ag-sk-acts">${s.acts.map(a => `<code>${esc(a)}</code>`).join(' ')}${s.kinds?.length ? ' · questions' : ''}</p>` : ''}
      <h5>Code</h5><pre class="ag-code">${highlight(skills.source(s.id))}</pre>`;
  }
  function highlight(src) {
    return esc(src).replace(/(\/\/[^\n]*)/g, '<i class="c">$1</i>').replace(/\b(const|let|return|if|else|for|of|in|await|async|new|throw|try|catch|finally|function|null|true|false|undefined)\b/g, '<b class="k">$1</b>').replace(/(&quot;[^&]*?&quot;|'[^'\n]*'|`[^`]*`)/g, '<span class="s">$1</span>');
  }

  // ---------------------------------------------------------------- the Brain view
  async function drawBrain() {
    const box = $('.ag-v-brain');
    if (!K.code) await K.loadCode().catch(() => {});
    if (!K.training) await K.loadTraining?.().catch(() => {});
    captureProjectSnapshot();
    const k = K.summary(), code = k.code;
    const ms = S.memory?.contextStats?.() || {
      chatTurns: 0, historyWindow: 50, focusWindow: 12, maxLineageDepth: 64, maxChatMB: 24,
      systemFacts: 0, systemActions: 0, projectsRemembered: 0, activeProjectName: null, projectFacts: 0, projectAliases: 0, projectActions: 0,
    };
    const memFacts = S.memory?.facts?.() || [];
    box.innerHTML = `<div class="ag-br">
      <div class="ag-br-cards">
        <div class="ag-br-c"><b>${k.vocabulary.toLocaleString('en-US')}</b><span>words known</span></div>
        <div class="ag-br-c"><b>${k.controls.toLocaleString('en-US')}</b><span>controls in ${k.tabs.length} tabs</span></div>
        <div class="ag-br-c"><b>${k.actions + k.commands}</b><span>shortcut actions &amp; console commands</span></div>
        <div class="ag-br-c"><b>${k.manual}</b><span>manual passages in ${k.chapters} chapters</span></div>
        <div class="ag-br-c"><b>${code ? code.code.toLocaleString('en-US') : '…'}</b><span>lines of code read (${code ? code.files : '…'} files)</span></div>
        <div class="ag-br-c"><b>${code ? code.symbols.toLocaleString('en-US') : '…'}</b><span>functions &amp; classes, ${k.routes} server routes</span></div>
        <div class="ag-br-c"><b>${skills.list().length}</b><span>skills in ${[...skills.byCategory()].filter(([, l]) => l.length).length} categories</span></div>
        <div class="ag-br-c"><b>${k.layers}</b><span>objects in the open scene · ${k.projects} projects</span></div>
        <div class="ag-br-c"><b>${ms.systemFacts + ms.projectFacts}</b><span>long-term facts (${ms.projectsRemembered} projects)</span></div>
        <div class="ag-br-c"><b>${ms.semanticMeanings || 0}</b><span>learned phrase meanings</span></div>
        <div class="ag-br-c tr"><b>${k.trainingSets.toLocaleString('en-US')}</b><span>dataset sets learned · ${k.trainingWords.toLocaleString('en-US')} words, ${k.trainingEffects} word effects</span></div>
      </div>
      <div class="ag-br-two">
        <section><h4>Try my understanding</h4><p class="ag-muted">Type a sentence: I show how I read it and which skill I would choose, without doing anything.</p>
          <div class="ag-br-try"><input type="text" placeholder="e.g. make the two biggest chairs 20% smaller" aria-label="A sentence to read" data-no-undo><button type="button" class="ag-btn primary small">Read it</button></div><div class="ag-br-out"></div>
          <h4>Memory &amp; Context Window</h4>
          <p><b>Context window:</b> ${ms.historyWindow} recent chat turns + ${ms.focusWindow} recent object groups per chat, child inheritance up to ${ms.maxLineageDepth} parent chats (${ms.maxChatMB} MB/chat on disk).</p>
          <p><b>Long-term system memory:</b> ${S.long?.system?.userName ? `user “${esc(S.long.system.userName)}” · ` : ''}${ms.systemFacts} facts · ${ms.systemActions} actions · ${ms.systemTopics || 0} chat topics · ${ms.semanticMeanings || 0} learned meanings (saved in <code>agent/long_memory.json</code>).</p>
          <p><b>Project memory (${esc(ms.activeProjectName || 'none active')}):</b> ${ms.projectFacts} facts · ${ms.projectAliases} named groups · ${ms.projectActions} actions · ${ms.projectsRemembered} total project snapshots stored.</p>
          ${memFacts.length ? `<p class="ag-muted"><b>Recent notes:</b> ${memFacts.slice(-4).map(esc).join(' · ')}</p>` : ''}
          ${(S.memory?.learnedMeanings?.() || []).length ? `<p class="ag-muted"><b>Learned meanings:</b> ${S.memory.learnedMeanings().slice(-4).map(m => `“${esc(m.utterance)}” → ${esc(m.skillName || m.label)}`).join(' · ')}</p>` : ''}
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">
            ${ms.activeProjectName ? `<button type="button" class="ag-btn small" data-clr-proj>Clear project memory</button>` : ''}
            <button type="button" class="ag-btn small" data-clr-sys>Clear system memory</button>
          </div>
        </section>
        <section><h4>What I read</h4>
          <p><b>Controls by kind:</b> ${Object.entries(k.controlKinds).map(([a, b]) => `${esc(a)} ${b}`).join(' · ')}</p>
          <p><b>Tabs:</b> ${k.tabs.map(esc).join(', ')}</p>
          ${k.languages ? `<p><b>Code by language:</b> ${Object.entries(k.languages).sort((a, b) => b[1].code - a[1].code).map(([l, v]) => `${esc(l)} ${v.code.toLocaleString('en-US')}`).join(' · ')}</p>` : ''}
          <p class="ag-muted">I read the program again whenever it changes; this button makes me read everything now.</p>
          <button type="button" class="ag-btn small" data-reread>Read the program again</button>
          <h4>The three parts</h4>
          <p><b>Understanding</b> — words are split, misspellings fixed against the ${k.vocabulary.toLocaleString('en-US')} words I know (the program’s labels, the manual, the code, the scene’s names), numbers and units read (“twenty five cm”, “2.5 m”, “20 %”), sentences split into parts and each part into an act, its objects, values, directions and colours.</p>
          <p><b>Brain</b> — each part is matched to scene objects (by name, type, group, colour, size, place, what we talked about) and to every skill, scored; when two readings are close or something is missing, I ask.</p>
          <p><b>Processing</b> — the chosen skills run one after another through the program’s own functions, each reporting what changed, checked afterwards, with an undo step.</p>
        </section>
      </div></div>`;
    const inp = box.querySelector('.ag-br-try input'), out = box.querySelector('.ag-br-out');
    const read = () => {
      const t = inp.value.trim(); if (!t) return;
      const p = brain.understand(t), ctx = ctxBase();
      const html = p.clauses.map((f, i) => {
        ctx.frame = f; ctx._targets = new Map();
        const cands = brain.candidates(f, ctx).slice(0, 5);
        const tg = f.target ? ctx.targets(f) : null;
        return `<div class="ag-br-f"><h5>Part ${i + 1}: “${esc(f.text)}”</h5><ul>${f.trace.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
          ${tg ? `<p><b>Objects:</b> ${esc(tg.label)} (${esc(tg.how)})</p>` : ''}
          <p><b>Skills:</b> ${cands.map((c, j) => `<span class="${j ? '' : 'top'}">${esc(c.skill.name)} ${c.score.toFixed(2)}</span>`).join(' · ') || 'none fits'}</p></div>`;
      }).join('');
      // the whole plan, as the chat would run it (parts joined, “do the same …” filled in, steps added before/after)
      const pl = planOnly(t);
      const plan = `<div class="ag-br-f"><h5>The plan</h5><ol>${pl.steps.map(st => `<li><b>${esc(st.name)}</b>${st.ask ? ` — would ask: ${esc(st.ask)}` : ''}${st.why ? ` <small>${esc(st.why)}</small>` : ''}</li>`).join('') || '<li>nothing to do</li>'}</ol>
        <ul>${pl.thoughts.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
      out.innerHTML = (p.corrections.length ? `<p><b>Read as:</b> ${p.corrections.map(c => `${esc(c.from)} → ${esc(c.to)}`).join(', ')}</p>` : '') + html + plan;
    };
    box.querySelector('.ag-br-try button').onclick = read;
    inp.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') read(); };
    box.querySelector('[data-reread]').onclick = async () => { K.scanControls(true); K.readCommands(); await Promise.allSettled([K.loadManual(), K.loadCode(), K.loadProjects(true)]); captureProjectSnapshot(true); drawBrain(); };
    box.querySelector('[data-clr-proj]')?.addEventListener('click', async () => { const p = activeProject(); if (p?.id) await clearLongMemory({ scope: 'project', projectId: p.id }); drawBrain(); });
    box.querySelector('[data-clr-sys]')?.addEventListener('click', async () => { await clearLongMemory({ scope: 'system' }); drawBrain(); });
  }

  // what a sentence would do in this chat, without doing it: the parts, the steps and the thinking
  function planOnly(text) {
    const ctx = ctxBase(), parsed = brain.understand(String(text || ''));
    const { steps, thoughts } = brain.plan(parsed, ctx);
    return { parts: parsed.clauses.map(f => ({ text: f.text, kind: f.kind, act: f.act, trace: f.trace, params: f.params, change: f.change || null })),
      steps: steps.filter(st => st.skill).map(st => ({ skill: st.skill.id, name: st.skill.name, args: clean(st.args), why: st.why || '', ask: st.ask?.question || null })), thoughts, corrections: parsed.corrections };
  }

  // ---------------------------------------------------------------- small things
  function note(t) { let n = pane.querySelector('.ag-note'); if (!n) { n = document.createElement('div'); n.className = 'ag-note'; n.setAttribute('role', 'status'); pane.querySelector('.ag-root').append(n); } n.textContent = t; n.classList.add('on'); clearTimeout(note.t); note.t = setTimeout(() => n.classList.remove('on'), 3200); }
  // the agent's pane keeps its keys (shortcuts.js leaves keys typed in fields alone; the canvas keeps its own)
  pane.addEventListener('keydown', e => { if (e.target.closest('textarea, input, select')) e.stopPropagation(); });

  const visible = on => {
    blob.setActive(on && S.view === 'chats' && S.sub === 'chat');
    if (on) { K.scanControls(); captureProjectSnapshot(); if (S.view === 'brain') drawBrain(); if (S.view === 'training') S.training?.show(); } else S.training?.hide();
  };
  return { plan: planOnly, load, visible, send, openViewer, get state() { return S; }, flushSave, blob };
}
