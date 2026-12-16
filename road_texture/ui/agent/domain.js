// Brain · the program's world. Hard-coded meaning of the words that name what a request can be about:
//   a render     - a picture the agent made (render, screenshot, capture, picture, image, photo …);
//   a node       - the chat's Template (node, nodes, template, graph, wire …);
//   the view     - the live 3D view's own Look panel (look preset, LUT, live look …);
//   the light    - the scene's light (light, sun, sky, time of day, hour …);
//   objects      - things in the scene (named, typed, selected, “it” after an object step).
// Also the render looks and every word that names one (specific words such as “airy” or “cinematic”,
// generic ones such as “better”), the parameter words (“strength 1.5”, “look to airy”, “size 4k”), the
// phrases that ask to do the last thing again with a change, and which skill leaves which subject behind.

import { LOOKS } from './image-ops.js';

// ------------------------------------------------------------------ subjects: the nouns that name them
export const RENDER_NOUNS = new Set(['render', 'renders', 'rendering', 'screenshot', 'screenshots', 'capture', 'captures', 'snapshot', 'snapshots', 'picture', 'pictures',
  'image', 'images', 'photo', 'photos', 'photograph', 'shot', 'shots', 'beauty', 'pass', 'passes', 'jpg', 'png']);
export const NODE_NOUNS = new Set(['node', 'nodes', 'template', 'templates', 'graph', 'wire', 'wires', 'socket', 'sockets', 'port', 'ports', 'node editor', 'flow', 'prompt', 'prompts']);
export const VIEW_LOOK_WORDS = ['look preset', 'look panel', 'live look', 'view look', 'viewport look', 'look of the view', 'look of the live view', 'lut', 'luts', 'film look', 'look tab', 'look setting', 'look settings', 'grade of the view'];
export const LIGHT_NOUNS = new Set(['light', 'lights', 'lighting', 'sun', 'sunlight', 'sunshine', 'sky', 'skies', 'time', 'hour', 'daylight', 'atmosphere', 'weather']);
export const LOOK_NOUNS = new Set(['look', 'looks', 'style', 'styles', 'grade', 'grading', 'filter', 'filters', 'preset', 'presets', 'mood', 'vibe', 'feel', 'feeling', 'tone', 'toning', 'color grade', 'colour grade', 'treatment', 'effect']);

// ------------------------------------------------------------------ render looks and their words
// specific words name one look and nothing else; generic ones ("better", "bright", "warm") also mean other
// things, so they count only when no specific look is named
export const LOOK_NAMES = {
  enhance: { specific: ['enhance look', 'enhanced look', 'enhance preset'], generic: ['enhance', 'enhanced', 'improve', 'improved', 'better', 'nicer', 'prettier', 'polish', 'polished', 'beautify', 'beautiful', 'upgrade', 'fix', 'pretty', 'good', 'great', 'pop'] },
  photoreal: { specific: ['photoreal', 'photorealistic', 'photo realistic', 'photo real', 'realism', 'lifelike', 'life like', 'hyperreal', 'hyper realistic'], generic: ['realistic', 'real', 'natural', 'photo'] },
  cinematic: { specific: ['cinematic', 'filmic', 'teal and orange', 'teal orange', 'orange and teal', 'hollywood', 'blockbuster', 'movie look', 'film look'], generic: ['movie', 'film', 'cinema'] },
  warm: { specific: ['cozy', 'cosy', 'warm look', 'warm tone', 'warm tones'], generic: ['warm', 'warmer'] },
  cool: { specific: ['icy', 'cool look', 'cold look', 'cool tone', 'cool tones', 'bluish'], generic: ['cool', 'cooler', 'cold', 'colder', 'blue'] },
  golden: { specific: ['golden', 'golden hour', 'magic hour', 'sunset glow', 'sunset look', 'golden look', 'golden light'], generic: ['sunset', 'sunrise', 'amber', 'gold'] },
  moody: { specific: ['moody', 'gloomy', 'mysterious', 'brooding', 'somber', 'sombre', 'melancholic', 'dark and moody'], generic: ['dark', 'darker', 'dim'] },
  airy: { specific: ['airy', 'bright and airy', 'light and airy', 'breezy', 'airy look'], generic: ['bright', 'brighter', 'light', 'fresh', 'clean', 'white'] },
  dramatic: { specific: ['dramatic', 'punchy', 'contrasty', 'epic', 'high contrast'], generic: ['bold'] },
  foggy: { specific: ['foggy', 'misty', 'hazy', 'atmospheric', 'smoky'], generic: ['fog', 'mist', 'haze'] },
  night: { specific: ['night look', 'nighttime', 'night time', 'nocturnal', 'night'], generic: ['evening', 'midnight'] },
  bw: { specific: ['black and white', 'black & white', 'b&w', 'b w', 'bw', 'monochrome', 'grayscale', 'greyscale', 'noir', 'mono'], generic: ['gray', 'grey'] },
  vintage: { specific: ['vintage', 'retro', 'sepia', 'old photo', 'nostalgic', 'analog', 'analogue', 'polaroid'], generic: ['old', 'aged'] },
  soft: { specific: ['dreamy', 'ethereal', 'soft look', 'glowy', 'soft glow'], generic: ['soft', 'softer', 'gentle'] },
  crisp: { specific: ['crisp', 'crisper', 'high detail', 'tack sharp'], generic: ['sharp', 'sharper', 'detailed', 'clear', 'clearer'] },
};
export const LOOK_KEYS = Object.keys(LOOKS);
const LOOK_INDEX = (() => {
  const out = [];
  for (const [key, ws] of Object.entries(LOOK_NAMES)) {
    for (const w of ws.specific) out.push({ key, word: w, specific: true, rx: new RegExp(`(^|[^a-z])${w.replace(/[&]/g, '\\&').replace(/ /g, '\\s+')}(?![a-z])`, 'gi') });
    for (const w of ws.generic) out.push({ key, word: w, specific: false, rx: new RegExp(`(^|[^a-z])${w.replace(/ /g, '\\s+')}(?![a-z])`, 'gi') });
  }
  // the look's own label ("Bright & airy", "Golden hour") names it too
  for (const [key, l] of Object.entries(LOOKS)) out.push({ key, word: l.label.toLowerCase(), specific: true, rx: new RegExp(`(^|[^a-z])${l.label.toLowerCase().replace(/[&]/g, '\\&').replace(/ /g, '\\s+')}(?![a-z])`, 'gi') });
  return out;
})();
const LOOK_CUE_AFTER = /^\s*(look|looks|style|grade|grading|filter|preset|mood|vibe|feel|tone|toning|treatment|effect|version|edit)\b/i;
const LOOK_CUE_BEFORE = /\b(to|into|using|use|with|in|as|apply|try|make it|more|some)\s*$/i, LOOK_ARTICLE = /\b(a|an|the)\s*$/i;

// every render look a text names, best first: [{key, word, specific, at, score}]
export function looksNamed(text) {
  const t = String(text || '').toLowerCase(), hits = [];
  for (const e of LOOK_INDEX) {
    e.rx.lastIndex = 0;
    let m;
    while ((m = e.rx.exec(t))) {
      const at = m.index + m[1].length, end = at + m[0].length - m[1].length;
      let score = e.specific ? 3 : 1;
      if (LOOK_CUE_AFTER.test(t.slice(end))) score += 2;
      if (LOOK_CUE_BEFORE.test(t.slice(0, at))) score += 1.5;
      else if (LOOK_ARTICLE.test(t.slice(0, at))) score += 0.5;
      score += Math.min(1, e.word.split(' ').length - 1) * 0.5;
      hits.push({ key: e.key, word: e.word, specific: e.specific, at, end, score });
    }
  }
  // a longer phrase covering a shorter one wins ("bright and airy" over "bright"); a look's label and word once
  const seen = new Set();
  const kept = hits.filter(h => !hits.some(o => o !== h && o.at <= h.at && o.end >= h.end && (o.end - o.at) > (h.end - h.at)))
    .filter(h => { const k = h.key + '@' + h.at; if (seen.has(k)) return false; seen.add(k); return true; });
  return kept.sort((a, b) => b.score - a.score || a.at - b.at);
}
// the one look a text asks for: a specific one if named, else a generic one only when it stands as a look
// ("a warm look", "make it better"), else null
export function lookNamed(text, { generic = true } = {}) {
  const hits = looksNamed(text);
  const best = hits[0];
  if (!best) return null;
  if (best.specific || best.score >= 3) return best;
  return generic ? best : null;
}

// ------------------------------------------------------------------ words that say how a thing is
// after “it” / “them” these describe it (“make it glossy”, “make them golden”), they do not name a thing
export const COMPLEMENT_ADJ = new Set([
  'glossy', 'shiny', 'polished', 'satin', 'matte', 'matt', 'rough', 'smooth', 'metallic', 'chrome', 'glass', 'transparent', 'translucent', 'opaque', 'plastic', 'rubber',
  'see-through', 'reflective', 'mirror', 'wooden', 'concrete', 'marble', 'brass', 'copper', 'steel', 'aluminium', 'aluminum', 'gold', 'golden', 'silver', 'bronze',
  'visible', 'invisible', 'hidden', 'bigger', 'smaller', 'taller', 'shorter', 'wider', 'narrower', 'thicker', 'thinner', 'larger', 'brighter', 'darker', 'warmer', 'cooler',
  'strong', 'stronger', 'weak', 'weaker', 'intense', 'subtle', 'mild', 'heavy', 'harsh', 'gentle', 'softer', 'sharper', 'crisper',
  'airy', 'cinematic', 'filmic', 'moody', 'dramatic', 'foggy', 'misty', 'hazy', 'vintage', 'retro', 'sepia', 'dreamy', 'crisp', 'photoreal', 'photorealistic', 'realistic',
  'cozy', 'cosy', 'icy', 'gloomy', 'punchy', 'contrasty', 'monochrome', 'grayscale', 'greyscale', 'noir', 'nicer', 'better', 'prettier', 'pop',
  'warm', 'cool', 'cold', 'colder', 'soft', 'sharp', 'bright', 'dark', 'vivid', 'vibrant', 'colorful', 'colourful', 'muted', 'faded', 'dull', 'flat', 'clearer',
]);

// ------------------------------------------------------------------ parameter words
// a word naming a parameter, with what it stands for ("intensity 1.5" is the strength)
export const PARAM_WORDS = {
  strength: 'strength', intensity: 'strength', amount: 'strength', power: 'strength', mix: 'strength', weight: 'strength', level: 'strength', force: 'strength', opacity: 'opacity',
  size: 'size', resolution: 'size', res: 'size', pixels: 'size', px: 'size', width: 'width', height: 'height',
  look: 'look', style: 'look', grade: 'look', preset: 'look', filter: 'look', mood: 'look', vibe: 'look', tone: 'look',
  pass: 'passes', passes: 'passes', channel: 'passes', channels: 'passes', aov: 'passes', aovs: 'passes',
  text: 'text', prompt: 'text', sentence: 'text', message: 'text', instruction: 'text', instructions: 'text',
  exposure: 'exposure', contrast: 'contrast', saturation: 'saturation', vibrance: 'vibrance', warmth: 'temperature', temperature: 'temperature', tint: 'tint',
  brightness: 'exposure', sharpness: 'sharpen', sharpen: 'sharpen', clarity: 'clarity', bloom: 'bloom', glow: 'bloom', vignette: 'vignette', grain: 'grain', haze: 'haze', blur: 'blur',
  roughness: 'roughness', metalness: 'metalness', angle: 'angle', radius: 'radius', speed: 'speed', distance: 'distance', count: 'count', copies: 'count', times: 'times', seconds: 's',
  value: 'value', number: 'value', mode: 'mode', op: 'op', operation: 'op', name: 'name', color: 'color', colour: 'color', min: 'min', max: 'max', minimum: 'min', maximum: 'max',
};

// ------------------------------------------------------------------ "do the same thing but …"
// a clause that asks for the last request again, with what to change after it (may be empty)
// "same" must stand alone (“make the same chair red” is not a repeat): it ends the clause or a joining word follows
const CONNECT = '(?:but|with|and|except|only|using|in|at|for|to|on|this time|now|though|however|instead)';
const SAME = '(?:the\\s+|that\\s+|this\\s+)?same(?:\\s+(?:thing|things|one|again|steps?|as before|request|command|way))*';
const REDO_RX = [
  new RegExp(`^(?:please\\s+)?(?:do|try|make|run|give me|repeat|apply|redo)\\s+${SAME}(?:\\s+again)?\\s*(?:$|,?\\s*${CONNECT}\\b\\s*(.*)$|,\\s*(.+)$)`, 'i'),
  new RegExp(`^${SAME}(?:\\s+again)?\\s*(?:$|,?\\s*${CONNECT}\\b\\s*(.+)$|,\\s*(.+)$)`, 'i'),
  /^(?:please\s+)?(?:do|try|run|repeat|redo)\s+(?:it|that|this)\s+again\s*(?:$|,?\s*(?:but|with|using|in|at|for|on|to|this time|and|now)\b\s*(.*)$)/i,
  /^(?:please\s+)?(?:repeat|redo)(?:\s+(?:it|that|this|the last one|the last step|the last request|the last thing|what you did))?\s*(?:$|,?\s*(?:but|with|using|in|at|for|on|to|this time|and)\b\s*(.+)$)/i,
  /^(?:again|once more|one more time)\s*(?:$|,?\s*(?:but|with|using|in|at|for|on|to|and)\b\s*(.+)$)/i,
  /^(?:and\s+)?(?:now|this time|next time)\s*,?\s*(?:with|using|in|at)\s+(.+)$/i,
  /^(?:and\s+)?this time\s*,?\s*(?:make it|use|try|go with|with)?\s*(.+)$/i,
  /^(?:but|only)\s+(?:with|using|in|at|for)\s+(.+)$/i,
];
const INSTEAD_RX = /^(?:(?:no|nah)\s*,?\s*)?(?:please\s+)?(?:try|use|make it|go with|give me|do|apply)?\s*(.+?)\s+instead(?:\s+of\s+.+)?\s*[.!]?$/i;
const INSTEAD_FIRST_RX = /^(?:(?:no|nah)\s*,?\s*)?instead\s*,?\s*(?:try|use|make it|go with|give me|do|apply)?\s*(.+)$/i;
// returns {change: text} when the clause asks to repeat the last request, else null
const REDO_FRAMING = /^(?:(?:ok|okay|so|please|can you|could you|would you|will you|i want you to|let us|lets|let's|alright|good|great|nice|cool|thanks|now please)\s*,?\s+)+/i;
export function redoOf(text) {
  const t = String(text || '').trim().replace(/[.!]+$/, '').replace(/\s+/g, ' ').replace(/\s+,/g, ',').replace(REDO_FRAMING, '');
  if (!t) return null;
  for (const rx of REDO_RX) {
    const m = rx.exec(t);
    if (m) return { change: (m[1] || m[2] || '').trim() };
  }
  const m = INSTEAD_RX.exec(t) || INSTEAD_FIRST_RX.exec(t);
  if (m && m[1] && m[1].split(' ').length <= 8) return { change: m[1].trim(), instead: true };
  return null;
}

// ------------------------------------------------------------------ what a skill leaves behind
// the subject a step makes the conversation be about: “it” in the next part or message means this
export function producedBy(skillId, result = null) {
  const id = String(skillId || '');
  if (id === 'render.passes' || id === 'render.enhance') return 'render';
  if (id.startsWith('template.')) return result?.nodeId ? 'node' : 'template';
  if (id.startsWith('object.') || id.startsWith('material.')) return id === 'object.deselect' ? null : 'objects';
  if (id.startsWith('light.')) return 'light';
  if (id.startsWith('camera.')) return 'view';
  if (id === 'settings.set' || id === 'settings.command' || id === 'settings.action') return 'setting';
  return null;
}

// the words of a noun phrase (with its “and …” parts)
export function npWords(np) {
  if (!np) return [];
  return [...(np.words || []), ...(np.raw || []).map(r => String(r).toLowerCase()), ...(np.also || []).flatMap(npWords)];
}
// which subject a noun phrase names by its own words: 'render' | 'node' | 'light' | null
export function subjectNamedBy(np) {
  const ws = npWords(np);
  if (ws.some(w => NODE_NOUNS.has(w))) return 'node';
  if (ws.some(w => RENDER_NOUNS.has(w))) return 'render';
  if (ws.some(w => LIGHT_NOUNS.has(w))) return 'light';
  return null;
}

// the program's words the agent must never "correct" into something else
export const DOMAIN_VOCAB = [
  ...RENDER_NOUNS, ...NODE_NOUNS, ...LIGHT_NOUNS, ...LOOK_NOUNS, ...Object.keys(PARAM_WORDS),
  ...Object.values(LOOK_NAMES).flatMap(l => [...l.specific, ...l.generic]),
  'viewport', 'airy', 'enhance', 'enhanced', 'grade', 'regrade', 'retouch', 'redo', 'again', 'instead', 'same', 'starter', 'tidy', 'albedo', 'normal', 'depth', 'ao', 'clay', 'wireframe', 'ids', 'mask', 'lighting',
  // the program's features (skills/features.js), so spelling keeps them (“publish” is no “polish”, “bindings” no “buildings”)
  'publish', 'published', 'binding', 'bindings', 'keybinding', 'keybindings', 'keybind', 'hotkey', 'hotkeys', 'shortcut', 'shortcuts', 'info', 'information', 'meshlet', 'meshlets', 'nanite',
  'cluster', 'clusters', 'decal', 'decals', 'fbx', 'glb', 'gltf', 'stl', 'obj', 'wavefront', 'tracer', 'tracing', 'traced', 'trace', 'probe', 'stats', 'statistics', 'occlusion', 'culling', 'cull',
  'batching', 'lod', 'lods', 'manual', 'documentation', 'docs', 'updates', 'upgrade', 'cleanup', 'trash', 'purge', 'interior', 'movable', 'movables', 'spawn', 'palms', 'bushes', 'shrubs',
  'hedges', 'vegetation', 'greenery', 'foliage', 'webpage', 'website', 'html', 'mobile', 'smartphone', 'zip', 'portable', 'fps', 'framerate', 'heatmap', 'palette', 'ctrl', 'version', 'blender',
  'simplify', 'decimate', 'decimation', 'bake', 'baked', 'baking', 'lightmap', 'lightmaps', 'export', 'exports', 'exported', 'exporting', 'printing', 'printer', 'sidewalks', 'pavement', 'paving', 'vehicles',
];
