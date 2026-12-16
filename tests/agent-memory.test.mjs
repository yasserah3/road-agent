import test from 'node:test';
import assert from 'node:assert/strict';
import { Brain, Memory, HISTORY_WINDOW, FOCUS_WINDOW } from '../road_texture/ui/agent/brain.js';
import { Skills } from '../road_texture/ui/agent/skills/registry.js';
import { systemSkills } from '../road_texture/ui/agent/skills/system.js';
import { conversationSkills } from '../road_texture/ui/agent/skills/conversation.js';
import { baseVocabulary } from '../road_texture/ui/agent/vocab.js';

function createLongStore(activeProjRef) {
  const store = {
    system: { userName: null, facts: [], preferences: {}, variables: {}, recentActions: [], topics: [] },
    projects: {},
    getProject: () => activeProjRef.current,
    recordEvent(ev) {
      const pid = ev.projectId || activeProjRef.current?.id || null;
      const pname = ev.projectName || activeProjRef.current?.name || pid || '';
      const ensureProj = () => {
        if (!pid) return null;
        store.projects[pid] = store.projects[pid] || {
          id: pid, name: pname, lastOpened: Date.now() / 1000,
          facts: [], aliases: {}, variables: {}, preferences: {}, recentActions: [], snapshot: null,
        };
        if (pname) store.projects[pid].name = pname;
        return store.projects[pid];
      };
      if (ev.kind === 'userName') store.system.userName = ev.value || null;
      else if (ev.kind === 'fact' && ev.text) {
        const isProj = ev.scope === 'project' && pid;
        const arr = isProj ? ensureProj().facts : store.system.facts;
        const cap = isProj ? 200 : 300;
        if (!arr.some(f => String(f?.text || f).toLowerCase() === ev.text.toLowerCase())) {
          arr.push({ text: ev.text, ts: Date.now() / 1000 });
          if (arr.length > cap) arr.splice(0, arr.length - cap);
        }
      } else if (ev.kind === 'alias' && ev.name && pid) {
        ensureProj().aliases[ev.name.toLowerCase()] = [...(ev.ids || [])];
      } else if (ev.kind === 'variable' && ev.name) {
        const holder = ev.scope === 'project' && pid ? ensureProj().variables : store.system.variables;
        holder[ev.name.toLowerCase()] = ev.value;
      } else if (ev.kind === 'action' && ev.summary) {
        const e = { ts: Date.now() / 1000, skill: ev.skill || '', summary: ev.summary, projectId: pid, projectName: pname };
        store.system.recentActions.push(e);
        if (store.system.recentActions.length > 120) store.system.recentActions.splice(0, store.system.recentActions.length - 120);
        if (pid) {
          const pa = ensureProj().recentActions;
          pa.push(e);
          if (pa.length > 80) pa.splice(0, pa.length - 80);
        }
      } else if (ev.kind === 'topic' && ev.user) {
        store.system.topics.push({ ts: Date.now() / 1000, user: ev.user, reply: ev.reply || '', projectId: pid, projectName: pname });
        if (store.system.topics.length > 80) store.system.topics.splice(0, store.system.topics.length - 80);
      } else if (ev.kind === 'snapshot' && pid && ev.snapshot) {
        ensureProj().snapshot = { ...ev.snapshot, updated: Date.now() / 1000 };
      }
    },
    async clear({ scope = 'all', projectId = null, match = null } = {}) {
      const m = String(match || '').trim().toLowerCase();
      if (m) {
        store.system.facts = store.system.facts.filter(f => !String(f?.text || f).toLowerCase().includes(m));
        for (const p of Object.values(store.projects)) {
          p.facts = (p.facts || []).filter(f => !String(f?.text || f).toLowerCase().includes(m));
        }
        return store;
      }
      if (scope === 'system') store.system = { userName: null, facts: [], preferences: {}, variables: {}, recentActions: [], topics: [] };
      else if (scope === 'project' && projectId) delete store.projects[projectId];
      else {
        store.system = { userName: null, facts: [], preferences: {}, variables: {}, recentActions: [], topics: [] };
        store.projects = {};
      }
      return store;
    },
  };
  return store;
}

function createHarness(layers = []) {
  const vocab = baseVocabulary();
  vocab.addText('remember recall forget project system memory variable lobby chair tower', 3, 'domain');
  const K = {
    known: w => vocab.has(w),
    vocab,
    vocabulary: vocab,
    sceneWords: new Set(layers.map(l => l.name?.toLowerCase()).filter(Boolean)),
    layers: () => layers,
    isName: w => layers.some(l => l.name?.toLowerCase().includes(String(w || '').toLowerCase())),
    controlsFor: () => [],
    scanControls: () => [],
    scanObjects: () => layers,
    selected: () => [],
    skillsFor: () => [],
    manualFor: () => [],
    explain: () => null,
    describeScene: () => '',
  };
  const skills = new Skills().add(...conversationSkills, ...systemSkills);
  const brain = new Brain({ K, skills });
  return { K, brain };
}

test('HISTORY_WINDOW and FOCUS_WINDOW enforce expected short-term caps', () => {
  assert.equal(HISTORY_WINDOW, 50);
  assert.equal(FOCUS_WINDOW, 12);

  const activeProj = { current: { id: 'p1', name: 'Project 1' } };
  const long = createLongStore(activeProj);
  const mem = new Memory({}, [], long);

  for (let i = 0; i < 65; i++) {
    mem.own.turns = i + 1;
    mem.recordTurn({ user: `turn ${i}`, results: [{ text: `reply ${i}` }], steps: [] });
  }
  assert.equal(mem.own.history.length, HISTORY_WINDOW);
  assert.equal(mem.own.history[0].user, 'turn 15');

  for (let i = 0; i < 20; i++) {
    mem.focus = [`obj_${i}`];
  }
  assert.equal(mem.own.focusStack.length, FOCUS_WINDOW);
  assert.deepEqual(mem.own.focusStack[0].ids, ['obj_8']);
});

test('system and project facts, variables, aliases, and snapshots persist across new chats and projects', async () => {
  const activeProj = { current: { id: 'city', name: 'City Tower' } };
  const long = createLongStore(activeProj);
  const layers = [
    { id: 'c1', name: 'Lobby Chair 1', role: 'prop', _agWords: ['lobby', 'chair'] },
    { id: 'c2', name: 'Lobby Chair 2', role: 'prop', _agWords: ['lobby', 'chair'] },
  ];
  const { K, brain } = createHarness(layers);
  const makeCtx = mem => ({
    K,
    memory: mem,
    brain,
    targets: () => ({ ids: mem.focus || [] }),
    pushUndo: () => 'u1',
  });

  // Chat 1 inside City Tower
  const mem1 = new Memory({}, [], long);
  const ctx1 = makeCtx(mem1);

  await brain.respond('my name is Yasser', ctx1);
  await brain.respond('remember globally that units are always meters', ctx1);
  await brain.respond('remember that the lobby ceiling is 5m high', ctx1);
  await brain.respond('let speed = 9 globally', ctx1);
  await brain.respond('let bay_width = 4.5', ctx1);

  mem1.focus = ['c1', 'c2'];
  await brain.respond('call these the lobby chairs', ctx1);

  long.recordEvent({
    kind: 'snapshot',
    projectId: 'city',
    projectName: 'City Tower',
    snapshot: { objectCount: 14, buildings: ['Main Tower', 'Annex'], groups: { building: 2, prop: 12 }, lighting: { time: 'Golden hour', shadowQuality: 'high' } },
  });

  // Switch to a brand new project & brand new chat (empty `own`, empty `inherited`)
  activeProj.current = { id: 'harbor', name: 'Harbor Bridge' };
  const mem2 = new Memory({}, [], long);
  const ctx2 = makeCtx(mem2);

  assert.equal(mem2.userName, 'Yasser');
  assert.equal(mem2.variable('speed'), 9);
  assert.equal(mem2.variable('bay_width'), undefined);
  assert.deepEqual(mem2.systemFacts(), ['units are always meters']);
  assert.deepEqual(mem2.projectFacts(), []);

  // Recall City Tower from Harbor Bridge
  const projRecall = await brain.respond('what do you remember about City Tower?', ctx2);
  const recallText = projRecall.results?.[0]?.text || '';
  assert.match(recallText, /City Tower/);
  assert.match(recallText, /14 objects/);
  assert.match(recallText, /Main Tower/);
  assert.match(recallText, /lobby ceiling is 5m high/);

  // Same project in a new chat sees project alias & project facts
  activeProj.current = { id: 'city', name: 'City Tower' };
  const mem3 = new Memory({}, [], long);
  assert.deepEqual(mem3.alias('lobby chairs'), ['c1', 'c2']);
  assert.equal(mem3.variable('bay_width'), 4.5);

  // Forget specific fact & clear project memory
  const ctx3 = makeCtx(mem3);
  await brain.respond('forget that lobby ceiling', ctx3);
  assert.deepEqual(mem3.projectFacts(), []);
  assert.deepEqual(mem3.systemFacts(), ['units are always meters']);

  await brain.respond('clear project memory', ctx3);
  assert.equal(long.projects.city, undefined);
});

test('context window question reports accurate limits and live memory stats', async () => {
  const activeProj = { current: { id: 'city', name: 'City Tower' } };
  const long = createLongStore(activeProj);
  const { K, brain } = createHarness();
  const mem = new Memory({}, [], long);
  mem.addFact('global preference A', { scope: 'system' });
  mem.addFact('project detail B', { scope: 'project' });
  const ctx = { K, memory: mem, brain, targets: () => ({ ids: [] }), pushUndo: () => 'u1' };

  const res = await brain.respond('what is your context window?', ctx);
  const text = res.results?.[0]?.text || '';
  assert.match(text, /50 recent turns/);
  assert.match(text, /12 recent object groups/);
  assert.match(text, /64 chats in chain/);
  assert.match(text, /24 MB/);
  assert.match(text, /1 facts \(cap 300\)/);
  assert.match(text, /1 facts \(cap 200\)/);
});
