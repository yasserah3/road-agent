// Goal-oriented multi-step playbook planner for the Agent:
// Decomposes high-level user goals ("optimize the scene for 60 fps", "stage a golden hour hero shot",
// "prepare the scene for web export", "audit the scene") into ordered concrete skill steps based on
// live scene & control state, skipping redundant work and bundling composite Undo.
//
// Zero DOM requirements for planGoal(); usable directly in Node CI tests as well as the browser.

export const GOALS = {
  optimize_fps: {
    id: 'optimize_fps',
    name: 'Optimize scene speed & web export readiness',
    summary: 'Inspects speed switches and geometry cost, turns on only missing lossless speed options (occlusion culling, draw-call batching, LOD, meshlets when heavy), and summarizes gains.',
    patterns: [
      /\boptimi[sz]e\b.*\b(scene|fps|performance|speed|frame\s*rate|web\s*export|export|render)\b/i,
      /\bprepare\b.*\bscene\b.*\b(web\s*export|fast|smooth|60\s*fps)\b/i,
      /\bmake\b.*\bscene\b.*\b(60\s*fps|smooth|ready for (web )?export)\b/i,
    ],
  },
  stage_hero_shot: {
    id: 'stage_hero_shot',
    name: 'Stage a hero architectural shot',
    summary: 'Sets the requested time of day lighting, enables lamps for evening/night, moves the camera to an unobstructed three-quarter vantage, renders with passes, and applies a finishing grade.',
    patterns: [
      /\b(stage|prepare|setup|set up|compose|create)\b.*\b(hero|showcase|presentation|marketing|portfolio)\s*(shot|render|view|package)?\b/i,
      /\b(golden hour|twilight|sunset|night)\s+(hero|showcase)\s*(shot|render|view)?\b/i,
    ],
  },
  audit_scene: {
    id: 'audit_scene',
    name: 'Full scene spatial & performance audit',
    summary: 'Checks for overlapping or floating objects, counts hidden/visible layers, and runs a performance bottleneck check.',
    patterns: [
      /\b(full|complete)?\s*(scene\s+)?(audit|health\s*check|sanity\s*check|inspect\s+everything)\b/i,
      /\bcheck\s+(everything|all problems|issues)\s+in\s+the\s+scene\b/i,
    ],
  },
};

export function matchGoal(text) {
  const t = String(text || '').trim();
  if (!t) return null;
  for (const g of Object.values(GOALS)) {
    if (g.patterns.some(rx => rx.test(t))) {
      return g;
    }
  }
  return null;
}

// State snapshot shape expected by planGoal (all fields optional so unit tests stay concise):
// { timeNow: 'day', selectedIds: [], triCount: 0, speedFlags: { culling: bool, batching: bool, meshlets: bool }, look: 'photoreal', heroIds: [] }
export function planGoal(goalId, text = '', state = {}) {
  const t = String(text || '').toLowerCase();
  const steps = [];

  if (goalId === 'optimize_fps') {
    const flags = state.speedFlags || {};
    if (!flags.speedUpApplied) {
      steps.push({
        skill: 'view.speed',
        args: { ids: ['viewSkipHidden', 'viewSkipSunHidden', 'viewMergeLooks', 'viewHeavyLod'], on: true, faster: true },
        why: 'Enable lossless viewport speed options (culling, batching, LOD).',
      });
    }
    if ((state.triCount || 0) >= 20000 && !flags.meshlets) {
      steps.push({ skill: 'view.meshlets', args: { command: 'meshlet on' }, why: `Enable meshlet LOD (${state.triCount} tris).` });
    }
    if (/\bexport\b/.test(t)) {
      steps.push({ skill: 'info.stats', args: {}, why: 'Review scene count & weight before export.' });
    } else {
      steps.push({ skill: 'analyze.performance', args: {}, why: 'Measure resulting frame timing & draw calls.' });
    }
    return { goal: GOALS.optimize_fps, steps };
  }

  if (goalId === 'stage_hero_shot') {
    const timePreset = /\b(night|midnight|blue)\b/.test(t) ? 'night'
      : /\b(dawn|sunrise|morning)\b/.test(t) ? 'dawn'
      : /\b(day|noon|midday)\b/.test(t) ? 'day'
      : 'golden';
    if (state.timeNow !== timePreset) {
      steps.push({ skill: 'light.time', args: { preset: timePreset, word: timePreset }, why: `Set lighting to ${timePreset}.` });
    }
    if (timePreset === 'night' || timePreset === 'dawn' || /\blamps?\b/.test(t)) {
      steps.push({ skill: 'light.lamps', args: { strength: timePreset === 'night' ? 140 : 100 }, why: 'Turn street lamps on for evening accents.' });
    }
    steps.push({ skill: 'spatial.sightline', args: { ids: state.heroIds || [], move: true }, why: 'Choose an unobstructed hero camera angle.' });
    if (/\brender|shot|capture|showcase\b/.test(t)) {
      steps.push({ skill: 'render.passes', args: { size: 1600, label: `Hero (${timePreset})` }, why: 'Render hero beauty + passes.' });
      const look = /\bcinematic\b/.test(t) ? 'cinematic' : timePreset === 'golden' ? 'golden' : 'photoreal';
      steps.push({ skill: 'render.enhance', args: { look, strength: 1 }, why: `Apply ${look} finishing grade.` });
    }
    return { goal: GOALS.stage_hero_shot, steps };
  }

  if (goalId === 'audit_scene') {
    steps.push({ skill: 'spatial.overlaps', args: {}, why: 'Check object overlaps, clearances, and floating items.' });
    steps.push({ skill: 'info.stats', args: {}, why: 'Summarize objects by type and group.' });
    steps.push({ skill: 'analyze.performance', args: {}, why: 'Check FPS, draw calls, and heavy objects.' });
    return { goal: GOALS.audit_scene, steps };
  }

  return null;
}
