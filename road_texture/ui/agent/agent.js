// The Agent tab (entry). It starts the first time the tab opens: the knowledge reads the program (every
// control, command, manual page, the code index, the projects and the open scene), the skills are put
// together, and the brain answers. window.rtaAgent: {ask(text), plan(text), open(), knowledge, skills, brain}.

import * as THREE from 'three';
import { Knowledge } from './knowledge.js';
import { Skills } from './skills/registry.js';
import { objectSkills } from './skills/objects.js';
import { viewSkills } from './skills/view.js';
import { systemSkills } from './skills/system.js';
import { renderSkills } from './skills/render.js';
import { materialSkills } from './skills/materials.js';
import { trainingSkills } from './skills/training.js';
import { templateSkills } from './skills/template.js';
import { featureSkills } from './skills/features.js';
import { datasetSkills } from './skills/dataset.js';
import { spatialSkills } from './skills/spatial.js';
import { cinemaVideoSkills } from './skills/cinema_video.js';
import { conversationSkills } from './skills/conversation.js';
import { mediaSceneSkills } from './skills/media_scene.js';
import { mediaPaintSkills } from './skills/media_paint.js';
import { mediaAiSkills } from './skills/media_ai.js';
import { model3dSkills } from './skills/model3d.js';
import { Brain } from './brain.js';
import { mountAgent } from './ui.js';

const link = document.createElement('link');
link.rel = 'stylesheet'; link.href = new URL('./agent.css', import.meta.url).href;
document.head.append(link);

const K = new Knowledge();
K.THREE = THREE;
const skills = new Skills().add(...objectSkills, ...viewSkills, ...renderSkills, ...materialSkills, ...trainingSkills, ...datasetSkills, ...spatialSkills, ...cinemaVideoSkills, ...mediaSceneSkills, ...mediaPaintSkills, ...mediaAiSkills, ...model3dSkills, ...templateSkills, ...featureSkills, ...conversationSkills, ...systemSkills);
const brain = new Brain({ K, skills });
let ui = null, starting = null;

async function start() {
  if (ui) return ui;
  if (starting) return starting;
  starting = (async () => {
    const pane = document.getElementById('pane-agent');
    pane.innerHTML = '<div class="ag-loading"><div class="ag-loading-blob"></div><p>Reading the program…</p></div>';
    await K.init();
    const u = mountAgent(pane, { K, skills, brain, THREE });
    await u.load();
    return (ui = u);
  })();
  try { return await starting; }
  catch (e) {
    console.error('Agent:', e);
    document.getElementById('pane-agent').innerHTML = `<div class="ag-loading"><p>The agent could not start: ${String(e.message || e).replace(/</g, '&lt;')}</p><button type="button" class="ag-btn" onclick="location.reload()">Reload</button></div>`;
    starting = null;
    throw e;
  }
}
const shown = () => !document.getElementById('pane-agent')?.hidden;
addEventListener('agent-tab', e => {
  if (e.detail) start().then(u => u.visible(shown())).catch(() => {});
  else ui?.visible(false);
});

window.rtaAgent = {
  async open() { document.querySelector('.tabs[role="tablist"] .tab[data-tab="agent"]')?.click(); return start(); },
  async ask(text) { const u = await start(); return u.send(text); },
  // what a sentence would do in the open chat, without doing it
  async plan(text) { const u = await start(); return u.plan(text); },
  get knowledge() { return K; }, get skills() { return skills; }, get brain() { return brain; }, get ui() { return ui; },
};
