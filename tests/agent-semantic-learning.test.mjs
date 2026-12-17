import test from 'node:test';
import assert from 'node:assert/strict';
import { Brain, Memory } from '../road_texture/ui/agent/brain.js';
import { Skills } from '../road_texture/ui/agent/skills/registry.js';
import { systemSkills } from '../road_texture/ui/agent/skills/system.js';
import { objectSkills } from '../road_texture/ui/agent/skills/objects.js';
import { viewSkills } from '../road_texture/ui/agent/skills/view.js';
import { cinemaVideoSkills } from '../road_texture/ui/agent/skills/cinema_video.js';
import { conversationSkills } from '../road_texture/ui/agent/skills/conversation.js';
import { baseVocabulary } from '../road_texture/ui/agent/vocab.js';
import {
  SemanticBank,
  HypothesisReplyGenerator,
  extractMeaning,
  meaningSimilarity,
  CONFIDENCE_THRESHOLD,
} from '../road_texture/ui/agent/semantic_memory.js';

function createLongStore() {
  const store = {
    system: {
      userName: null,
      facts: [],
      preferences: {},
      variables: {},
      recentActions: [],
      topics: [],
      semanticMeanings: [],
    },
    projects: {},
    getProject: () => ({ id: 'proj_city', name: 'Downtown Demo', kind: 'scene' }),
    recordEvent(ev) {
      if (ev.kind === 'semanticMeaning' && ev.entry) {
        const idx = store.system.semanticMeanings.findIndex(x => x.id === ev.entry.id);
        if (idx >= 0) store.system.semanticMeanings[idx] = ev.entry;
        else store.system.semanticMeanings.push(ev.entry);
      } else if (ev.kind === 'forgetSemanticMeaning') {
        const q = String(ev.match || '').toLowerCase();
        if (!q || q === 'all' || q === 'everything') store.system.semanticMeanings = [];
        else store.system.semanticMeanings = store.system.semanticMeanings.filter(x => !x.utterance.toLowerCase().includes(q));
      }
    },
    async clear() {
      store.system.semanticMeanings = [];
      return store;
    },
  };
  return store;
}

function createHarness(longStore = createLongStore()) {
  const vocab = baseVocabulary();
  vocab.addText('exposure lighting sunset golden hour trailer cinema video render delete clutter cleanup tower box', 3, 'domain');
  const layers = [
    { id: 'obj_tower', name: 'Main Tower', role: 'building', visible: true, color: '#cccccc' },
    { id: 'obj_plaza', name: 'Central Plaza', role: 'ground', visible: true, color: '#999999' },
  ];
  const K = {
    known: w => vocab.has(w),
    vocab,
    sceneWords: new Set(['main', 'tower', 'central', 'plaza']),
    layers: () => layers,
    selected: () => [],
    isName: w => ['tower', 'plaza', 'main', 'central'].includes(String(w || '').toLowerCase()),
    controlsFor: () => [],
    labelsSaidIn: () => [],
    commandsFor: () => [],
    scanControls: () => [],
    scanObjects: () => layers,
    manualFor: () => [],
    explain: () => null,
    describeScene: () => '2 objects (Main Tower, Central Plaza)',
    summary: () => ({ controls: 12, vocabulary: vocab.size, layers: layers.length }),
    commands: [],
  };

  // Add test-safe stub execution skills alongside real system/conversation/object/cinema skills
  const extraSkills = [
    {
      id: 'light.warm_glow',
      name: 'Boost Golden Sunset Glow',
      cat: 'light',
      acts: ['warm', 'brighten'],
      summary: 'Applies a warm amber sunset glow and cozy golden hour atmosphere to scene lighting.',
      match() { return null; }, // Intentionally no exact regex match so initial novel phrasing <=80% confidence
      async run(args) { return { text: `Applied golden amber atmosphere (${args?.preset || 'warm sunset'}).`, glow: true }; },
    },
    {
      id: 'scene.purge_junk',
      name: 'Purge Clutter & Junk Objects',
      cat: 'objects',
      acts: ['cleanup', 'delete'],
      summary: 'Removes messy leftover junk, clutter objects, and temporary trash meshes cleanly.',
      match() { return null; },
      async run() { return { text: 'Cleared leftover clutter and junk meshes.', cleaned: true }; },
    },
    {
      id: 'video.hype_teaser',
      name: 'Shoot Promo Teaser Reel',
      cat: 'shooting',
      acts: ['record', 'create'],
      summary: 'Produces a fast-paced promotional movie clip and hype teaser trailer around the scene.',
      match() { return null; },
      async run() { return { text: 'Generated promotional teaser reel preview.', video: { label: 'Teaser Reel' } }; },
    },
  ];

  const skills = new Skills().add(...extraSkills, ...conversationSkills, ...systemSkills, ...objectSkills, ...viewSkills, ...cinemaVideoSkills);
  const brain = new Brain({ K, skills });
  const memory = new Memory({}, [], longStore);
  const ctx = {
    K,
    skills,
    brain,
    memory,
    mood: () => {},
    say: () => {},
    undoLast: async () => 0,
    pushUndo: () => 'u1',
  };
  return { K, skills, brain, memory, longStore, ctx };
}

test('Semantic meaning extractor captures concept meaning independent of word-by-word phrasing', () => {
  const s1 = extractMeaning('crank up the cozy amber glow');
  const s2 = extractMeaning('dial up warm golden candlelight radiance');
  const unrelated = extractMeaning('delete all boxes in the scene');

  const simRelated = meaningSimilarity(s1, s2);
  const simUnrelated = meaningSimilarity(s1, unrelated);

  assert.ok(simRelated >= 0.70, `Expected high meaning similarity between paraphrases, got ${simRelated}`);
  assert.ok(simUnrelated < 0.25, `Expected low similarity for unrelated command, got ${simUnrelated}`);
});

test('Low confidence (<= 80%) evaluates >3 candidates and returns top 3 ranked guesses, then learns from choice', async () => {
  const h = createHarness();

  // Verify generator internally evaluates >3 candidates and selects only top 3
  const parsed = h.brain.understand('make the atmosphere look cozy amber');
  const f = parsed.clauses[0];
  const rawCands = h.brain.candidates(f, h.ctx);
  const gen = HypothesisReplyGenerator.generate({
    text: f.text,
    frame: f,
    rawCands,
    bankMatches: [],
    ctx: h.ctx,
    confidence: 0.45,
  });
  assert.ok(gen.allEvaluated.length > 3, `Expected >3 candidates evaluated internally, got ${gen.allEvaluated.length}`);
  assert.equal(gen.options.length, 3, 'Agent must pick only the top 3 highest-confidence options');
  assert.ok(gen.options[0].confidence >= gen.options[1].confidence && gen.options[1].confidence >= gen.options[2].confidence);

  // Full turn via Brain.respond triggers <= 80% confidence clarification on novel phrasing
  const step1 = await h.brain.respond('crank the cozy amber radiance', h.ctx);
  assert.ok(step1.ask, 'Expected clarification prompt when confidence <= 80%');
  assert.equal(step1.ask.options.length, 3, 'Should offer exactly 3 guesses');
  assert.match(step1.ask.question, /%|sure|confidence|confident/i);

  // Pick whichever option corresponds to Boost Golden Sunset Glow (or option 1)
  const targetIdx = step1.ask.choices.findIndex(c => c.skill === 'light.warm_glow');
  assert.ok(targetIdx >= 0, `Expected Boost Golden Sunset Glow among top 3 guesses, got: ${JSON.stringify(step1.ask.choices.map(c => c.skill))}`);

  const pickRes = await h.brain.respond(String(targetIdx + 1), h.ctx);
  assert.equal(pickRes.ask, null, 'Selecting a guess executes immediately without re-asking');
  assert.equal(pickRes.results[0].skill, 'light.warm_glow');
  assert.ok(pickRes.thoughts.brain.some(t => /Learned semantic meaning/i.test(t)));

  // Verify saved in SemanticBank & longStore
  const learned = h.memory.learnedMeanings();
  assert.equal(learned.length, 1);
  assert.equal(learned[0].skillId, 'light.warm_glow');
  assert.equal(h.longStore.system.semanticMeanings.length, 1);
});

test('Learned meaning resolves completely different words with the same meaning above 80% confidence across chats', async () => {
  const longStore = createLongStore();
  const h1 = createHarness(longStore);

  // Train phrasing A -> light.warm_glow (novel phrasing <= 80% confidence)
  const askRes = await h1.brain.respond('crank the cozy amber radiance', h1.ctx);
  assert.ok(askRes.ask && askRes.ask.options.length === 3);
  const idx = askRes.ask.choices.findIndex(c => c.skill === 'light.warm_glow');
  assert.ok(idx >= 0, `Expected light.warm_glow in top 3 guesses, got: ${askRes.ask.choices.map(c => c.skill).join(', ')}`);
  const chosen = await h1.brain.respond(`the ${['first', 'second', 'third'][idx]} one`, h1.ctx);
  assert.equal(chosen.results[0].skill, 'light.warm_glow');

  // Simulate brand new chat session loading from longStore
  const h2 = createHarness(longStore);

  // Phrasing B uses DIFFERENT words ("dial up warm golden candlelight atmosphere") with same meaning
  const pl = h2.brain.plan(h2.brain.understand('dial up warm golden candlelight'), h2.ctx);
  assert.equal(pl.steps[0].skill.id, 'light.warm_glow');
  assert.ok(pl.steps[0].confidence > CONFIDENCE_THRESHOLD, `Expected learned confidence > 80%, got ${pl.steps[0].confidence}`);
  assert.equal(pl.steps[0].ask, undefined, 'Should execute directly without asking again');

  const execRes = await h2.brain.respond('dial up warm golden candlelight', h2.ctx);
  assert.equal(execRes.ask, null);
  assert.equal(execRes.results[0].skill, 'light.warm_glow');
});

test('Verbal correction teaches semantic bank, plus explicit teach/list/forget meaning skills work', async () => {
  const h = createHarness();

  // Trigger low-confidence ask on slangy purge request
  const res1 = await h.brain.respond('nuke all this useless clutter', h.ctx);
  assert.ok(res1.ask && res1.ask.options.length === 3);

  // User manually corrects instead of picking 1/2/3
  const resCorr = await h.brain.respond('no, what can you do?', h.ctx);
  assert.equal(resCorr.results[0].skill, 'help.capabilities');
  assert.ok(h.memory.learnedMeanings().some(m => m.skillId === 'help.capabilities'));

  // Explicit teaching: "when I say <X> I mean <Y>"
  const resTeach = await h.brain.respond('when I say clean up the messy trash I mean help capabilities', h.ctx);
  assert.equal(resTeach.results[0].skill, 'memory.teach_meaning');

  // Check learned_meanings and forgetMeaning
  const listed = await h.brain.respond('what meanings have you learned?', h.ctx);
  assert.equal(listed.results[0].skill, 'memory.learned_meanings');
  assert.match(listed.results[0].text, /nuke all this useless clutter/i);

  const forgot = await h.brain.respond('forget meaning nuke', h.ctx);
  assert.equal(forgot.results[0].skill, 'memory.forget');
  assert.ok(!h.memory.learnedMeanings().some(m => m.utterance.includes('nuke')));
});
