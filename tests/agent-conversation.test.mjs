import test from 'node:test';
import assert from 'node:assert/strict';
import { Brain } from '../road_texture/ui/agent/brain.js';
import { Skills } from '../road_texture/ui/agent/skills/registry.js';
import { systemSkills } from '../road_texture/ui/agent/skills/system.js';
import { conversationSkills } from '../road_texture/ui/agent/skills/conversation.js';
import { baseVocabulary } from '../road_texture/ui/agent/vocab.js';

function createMockKnowledge() {
  const nameCtl = { id: 'layoutName', label: 'Name', kind: 'text', tab: 'Layout', panel: 'Layout surface' };
  const exposureCtl = { id: 'exposureSlider', label: 'Exposure', kind: 'range', min: 0, max: 3, value: 1.2, tab: 'Light', panel: 'Tone mapping' };
  const controls = [nameCtl, exposureCtl];
  const vocab = baseVocabulary();
  vocab.addText('exposure layout surface name tower house', 3, 'domain');
  return {
    known: w => vocab.has(w),
    vocab,
    vocabulary: vocab,
    sceneWords: new Set(['tower', 'house']),
    layers: () => [],
    isName: w => ['tower', 'house'].includes(String(w || '').toLowerCase()),
    controlsFor(words) {
      const ws = (words || []).map(w => String(w).toLowerCase());
      if (ws.includes('name')) return [{ ctl: nameCtl, cover: 1.0, score: 1.0 }];
      if (ws.includes('exposure')) return [{ ctl: exposureCtl, cover: 1.0, score: 1.0 }];
      return [];
    },
    scanControls() { return controls; },
    scanObjects() { return []; },
    displayValue(ctl) { return ctl === nameCtl ? 'Layout surface' : String(ctl.value); },
    where(ctl) { return `${ctl.tab} tab › ${ctl.panel}`; },
    skillsFor: () => [],
    manualFor: () => [],
    explain: () => null,
    describeScene: () => '',
  };
}

function createHarness() {
  const K = createMockKnowledge();
  const skills = new Skills().add(...conversationSkills, ...systemSkills);
  const brain = new Brain({ K, skills });
  const memory = {
    own: { turns: 0, history: [], aliases: {} },
    scene: {},
    allVariables: () => ({}),
    variable: () => undefined,
  };
  const moods = [];
  const ctx = {
    K,
    skills,
    memory,
    mood: m => moods.push(m),
    say: () => {},
  };
  return { K, skills, brain, memory, moods, ctx };
}

async function ask(h, text) {
  const parsed = h.brain.understand(text);
  const plan = h.brain.plan(parsed, h.ctx);
  assert.ok(plan.steps.length >= 1, `Expected plan step for "${text}"`);
  const step = plan.steps[0];
  const out = await step.skill.run(step.args, h.ctx);
  h.memory.own.turns++;
  return { parsed, plan, step, out };
}

test('Conversational fixes resolve "are you clever ?" and "what is your name?" naturally', async () => {
  const h = createHarness();

  const clever = await ask(h, 'are you clever ?');
  assert.equal(clever.step.skill.id, 'chat.conversation');
  assert.ok(!clever.out.text.includes('didn’t understand'));
  assert.match(clever.out.text, /clever|smart|chat|3D/i);

  const name = await ask(h, 'what is your name?');
  assert.equal(name.step.skill.id, 'chat.conversation');
  assert.ok(!name.out.text.includes('Layout surface'), 'Must not mistake personal name for UI control');
  assert.match(name.out.text, /Road Agent/i);
});

test('Everyday conversation covers identity, mood, greetings, games, memory, and open small talk', async () => {
  const h = createHarness();

  const cases = [
    ['how are you?', /great|good|mind|nominal/i],
    ['who made you?', /Road Agent|built/i],
    ['are you an AI?', /virtual assistant|JavaScript|blob/i],
    ['do you have feelings?', /feelings|moods|creating/i],
    ['good morning', /morning/i],
    ['good night', /later|bye|soon|day|night/i],
    ['tell me a joke', /mesh|light|vertices|spline|GPU|raymarcher/i],
    ['give me a fun fact', /Fun fact:/i],
    ['flip a coin', /Heads|Tails/],
    ['roll a dice', /Rolled a \d+ \(out of 6\)/],
    ['rock paper scissors', /Rock|Paper|Scissors/],
    ['i am feeling tired', /water|breather|hard/i],
    ['awesome!', /thank|team|happy/i],
    ['haha', /glad|vibes|Hehe/i],
    ['do a flip', /flip|spin/i],
    ['the rain outside sounds very peaceful today', /hear you|chat|mind|curious/i],
  ];

  for (const [prompt, re] of cases) {
    const res = await ask(h, prompt);
    assert.equal(res.step.skill.id, 'chat.conversation', `Failed skill selection for "${prompt}" (got ${res.step.skill.id})`);
    assert.match(res.out.text, re, `Unexpected reply for "${prompt}": ${res.out.text}`);
  }

  // Name introduction & recall
  const intro = await ask(h, 'my name is Yasser');
  assert.match(intro.out.text, /Yasser/);
  const recall = await ask(h, 'what is my name?');
  assert.match(recall.out.text, /Yasser/);
});

test('3D/control skills still handle technical queries without being hijacked by conversation fallback', async () => {
  const h = createHarness();

  const exp = h.brain.plan(h.brain.understand('what is the exposure?'), h.ctx);
  assert.equal(exp.steps[0].skill.id, 'info.state');

  const scene = h.brain.plan(h.brain.understand('what is in the scene?'), h.ctx);
  assert.notEqual(scene.steps[0].skill.id, 'chat.conversation');

  const caps = h.brain.plan(h.brain.understand('what can you do?'), h.ctx);
  assert.equal(caps.steps[0].skill.id, 'help.capabilities');
});
