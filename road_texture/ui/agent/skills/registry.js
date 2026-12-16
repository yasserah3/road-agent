// Skills: what the agent can do. Each skill is hard-coded for this program and says:
//   id, name, cat (its category in the Skills list and the node library), summary (one line), how (how it
//   works, shown when the skill is opened), acts (the parser acts that may call it), params (its inputs,
//   shown as the node's fields), match(frame, ctx) (how well a sentence fits it and the values it would use),
//   run(args, ctx) (doing it: returns text, changes [{what, from, to}], focus ids, an image, an undo function).
// The Skills view shows every skill with its summary, inputs and the code of match() and run().

// common things a sentence can name that the open scene may not hold: “make the table glossy” in a scene with no
// table is still about a table — the object skill says it found none, a setting that only shares a word with the
// sentence does not take it (words that are also the program's own, such as tree / window / plant, are left out)
export const THING_NOUNS = new Set(['chair', 'seat', 'stool', 'armchair', 'recliner', 'sofa', 'couch', 'settee', 'table', 'desk', 'bench', 'worktop', 'bed', 'mattress',
  'lamp', 'lantern', 'chandelier', 'sconce', 'rug', 'carpet', 'curtain', 'drape', 'cabinet', 'cupboard', 'wardrobe', 'closet', 'shelf', 'bookcase', 'dresser', 'drawer',
  'oven', 'fridge', 'refrigerator', 'stove', 'sink', 'microwave', 'dishwasher', 'toilet', 'bathtub', 'shower', 'basin', 'vase', 'painting', 'poster', 'sculpture', 'statue',
  'mirror', 'clock', 'book', 'pillow', 'cushion', 'car', 'truck', 'van', 'bus', 'taxi', 'bicycle', 'bike', 'motorbike', 'scooter', 'person', 'man', 'woman', 'child',
  'pedestrian', 'wall', 'fence', 'railing', 'balustrade', 'roof', 'chimney', 'door', 'gate', 'stair', 'staircase', 'column', 'pillar', 'bin', 'bollard', 'sign', 'signpost',
  'mailbox', 'kiosk', 'lamppost', 'screen', 'tv', 'television', 'monitor', 'computer', 'laptop', 'fountain', 'pot', 'building', 'house', 'tower', 'shop', 'garage', 'villa', 'apartment']);
export function thingNamed(frame) {
  return (frame?.target?.words || []).find(w => THING_NOUNS.has(w)) || null;
}
// a light colour in kelvin as a colour (“warm white” = 3000 K)
export function kelvinHex(k) {
  const t = k / 100; let r, g, b;
  if (t <= 66) { r = 255; g = 99.47 * Math.log(t) - 161.12; b = t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04; }
  else { r = 329.7 * Math.pow(t - 60, -0.1332); g = 288.12 * Math.pow(t - 60, -0.0755); b = 255; }
  const h = x => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0');
  return '#' + h(r) + h(g) + h(b);
}
// does a control's name or panel hold a word (“Lamp colour” holds lamp)
export function controlHas(ctl, word) {
  const t = ' ' + String(`${ctl?.label || ''} ${ctl?.panel || ''}`).toLowerCase().replace(/[^a-z0-9]+/g, ' ') + ' ';
  return t.includes(' ' + word + ' ') || t.includes(' ' + word + 's ') || t.includes(' ' + word + 'es ');
}

export const CATEGORIES = [
  { id: 'scenario',  name: 'Scenario',          color: '#a855f7', icon: '📜' },
  { id: 'directing', name: 'Directing',         color: '#818cf8', icon: '🎬' },
  { id: 'shooting',  name: 'Shooting',          color: '#38bdf8', icon: '🎥' },
  { id: 'render',    name: 'Rendering',         color: '#f472b6', icon: '✨' },
  { id: 'editing',   name: 'Editing',           color: '#22d3ee', icon: '✂' },
  { id: 'colorist',  name: 'Colorist',          color: '#fb7185', icon: '🎨' },
  { id: 'objects',   name: 'Objects',           color: '#38bdf8', icon: '▣' },
  { id: 'light',     name: 'Light & sky',       color: '#fbbf24', icon: '☀' },
  { id: 'camera',    name: 'Camera & view',     color: '#a78bfa', icon: '◎' },
  { id: 'video',     name: 'Video & editing',   color: '#22d3ee', icon: '▶' },
  { id: 'export',    name: 'Export',            color: '#f59e0b', icon: '⇪' },
  { id: 'color',     name: 'Color & image',     color: '#fb7185', icon: '◑' },
  { id: 'materials', name: 'Materials',         color: '#34d399', icon: '◆' },
  { id: 'settings',  name: 'Settings',          color: '#94a3b8', icon: '⚙' },
  { id: 'program',   name: 'Program',           color: '#a3e635', icon: '⌂' },
  { id: 'projects',  name: 'Projects',          color: '#60a5fa', icon: '▤' },
  { id: 'analysis',  name: 'Analysis',          color: '#f97316', icon: '⌁' },
  { id: 'training',  name: 'Training',          color: '#2dd4bf', icon: '✦' },
  { id: 'knowledge', name: 'Knowledge',         color: '#22d3ee', icon: '?' },
  { id: 'template',  name: 'Template',          color: '#818cf8', icon: '⧉' },
  { id: 'prompts',   name: 'Prompts',           color: '#c084fc', icon: '✎' },
  { id: 'variables', name: 'Variables',         color: '#4ade80', icon: 'x' },
  { id: 'logic',     name: 'Logic & math',      color: '#e879f9', icon: '∑' },
  { id: 'output',    name: 'Output',            color: '#10b981', icon: '⇥' },
  { id: 'chat',      name: 'Chat',              color: '#64748b', icon: '…' },
];

export class Skills {
  constructor() { this.map = new Map(); }
  add(...defs) {
    for (const d of defs) {
      if (!d.id || !d.name || !d.run) throw new Error('A skill needs an id, a name and run().');
      d.params = d.params || [];
      d.acts = d.acts || [];
      this.map.set(d.id, d);
    }
    return this;
  }
  get(id) { return this.map.get(id) || null; }
  list() { return [...this.map.values()]; }
  byCategory() {
    const out = new Map(CATEGORIES.map(c => [c.id, []]));
    for (const s of this.map.values()) { if (!out.has(s.cat)) out.set(s.cat, []); out.get(s.cat).push(s); }
    return out;
  }
  // the code of a skill as written (shown in the Skills view)
  source(id) {
    const s = this.get(id);
    if (!s) return '';
    const parts = [];
    if (s.match) parts.push('// how a sentence is matched to this skill\nmatch' + fnBody(s.match));
    parts.push('// what it does\nrun' + fnBody(s.run));
    for (const [k, v] of Object.entries(s.helpers || {})) parts.push(`// helper\n${k}` + fnBody(v));
    return parts.join('\n\n');
  }
}

function fnBody(fn) {
  const src = String(fn);
  const i = src.indexOf('(');
  return i >= 0 ? src.slice(i).replace(/^\(([^)]*)\)\s*=>\s*/, '($1) => ') : ' ' + src;
}

export const fmt = (v, d = 2) => v == null ? '—' : typeof v === 'number' ? String(+v.toFixed(d)) : Array.isArray(v) ? '(' + v.map(x => fmt(x, d)).join(', ') + ')' : String(v);
export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
