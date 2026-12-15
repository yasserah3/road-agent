// Skills: what the agent can do. Each skill is hard-coded for this program and says:
//   id, name, cat (its category in the Skills list and the node library), summary (one line), how (how it
//   works, shown when the skill is opened), acts (the parser acts that may call it), params (its inputs,
//   shown as the node's fields), match(frame, ctx) (how well a sentence fits it and the values it would use),
//   run(args, ctx) (doing it: returns text, changes [{what, from, to}], focus ids, an image, an undo function).
// The Skills view shows every skill with its summary, inputs and the code of match() and run().

export const CATEGORIES = [
  { id: 'objects', name: 'Objects', color: '#38bdf8', icon: '▣' },
  { id: 'light', name: 'Light & sky', color: '#fbbf24', icon: '☀' },
  { id: 'camera', name: 'Camera & view', color: '#a78bfa', icon: '◎' },
  { id: 'render', name: 'Render', color: '#f472b6', icon: '▦' },
  { id: 'color', name: 'Color & image', color: '#fb7185', icon: '◑' },
  { id: 'materials', name: 'Materials', color: '#34d399', icon: '◆' },
  { id: 'settings', name: 'Settings', color: '#94a3b8', icon: '⚙' },
  { id: 'projects', name: 'Projects', color: '#60a5fa', icon: '▤' },
  { id: 'analysis', name: 'Analysis', color: '#f97316', icon: '⌁' },
  { id: 'training', name: 'Training', color: '#2dd4bf', icon: '✦' },
  { id: 'knowledge', name: 'Knowledge', color: '#22d3ee', icon: '?' },
  { id: 'template', name: 'Template', color: '#818cf8', icon: '⧉' },
  { id: 'prompts', name: 'Prompts', color: '#c084fc', icon: '✎' },
  { id: 'variables', name: 'Variables', color: '#4ade80', icon: 'x' },
  { id: 'logic', name: 'Logic & math', color: '#e879f9', icon: '∑' },
  { id: 'output', name: 'Output', color: '#f43f5e', icon: '⇥' },
  { id: 'chat', name: 'Chat', color: '#64748b', icon: '…' },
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
