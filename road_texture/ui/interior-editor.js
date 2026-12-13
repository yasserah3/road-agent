// Interior window: what the interior objects of the open imported scene do while walking inside a
// unit. Four kinds, each a list of groups (layers) on the left and the chosen group's settings on the
// right: Lights (on/off with a key while looking at them, or a wall switch), Doors (turn about a
// hinge), Movable (pick up, put down on a free surface) and Seats (chair, sofa, bed); a Keys page holds
// the default keys. Saved with the scene (POST /api/imported-scenes/{id}/interior, app/interior.py);
// the walk itself is interior-runtime.js, in the 3D tab and the exported page alike.
import * as THREE from 'three';
import { sceneRequest } from './imported-scene-api.js';
import { KINDS, DEFAULT_KEYS, keyLabel, newEntry, nodesById, seatLayout, hingePoint, switchModel, placeSwitch, switchWorld, switchLocal } from './interior-runtime.js';

const KEY_RE = /^(Key[A-Z]|Digit[0-9]|Numpad[0-9]|F[1-9]|F1[0-2]|Space|Enter|Tab|Backquote|Minus|Equal|BracketLeft|BracketRight|Semicolon|Quote|Comma|Period|Slash|Backslash|ShiftLeft|ShiftRight|ControlLeft|ControlRight|AltLeft|AltRight|ArrowUp|ArrowDown|ArrowLeft|ArrowRight)$/;
const WALK_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight']);
const INFO = {
  lights: { label: 'Lights', one: 'light group', add: 'New light group', empty: 'No light groups yet', hint: 'Lamps that switch together, such as the kitchen, the bedside or the bathroom. Switch them with a key while looking at them, or with a switch on the wall.' },
  doors: { label: 'Doors', one: 'door', add: 'New door', empty: 'No doors yet', hint: 'Doors, cupboards and drawers that turn about a hinge.' },
  movables: { label: 'Movable', one: 'movable object', add: 'New movable object', empty: 'No movable objects yet', hint: 'Objects to pick up and put down on a free surface: the floor, a table, a shelf. Never in the air or in a wall.' },
  seats: { label: 'Seats', one: 'seat', add: 'New seat', empty: 'No seats yet', hint: 'Chairs, sofas and beds to sit on or lie back on.' },
};
const ICON = {
  lights: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.6.5 1.1 1.3 1.1 2.2h5c0-.9.5-1.7 1.1-2.2A6 6 0 0 0 12 3z"/>',
  doors: '<path d="M5 21V4a1 1 0 0 1 1-1h9l4 2v16M3 21h18M14 12h.01"/>',
  movables: '<path d="M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8"/>',
  seats: '<path d="M6 11V6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v5M4 11h16v5H4zM6 16v4M18 16v4"/>',
  keys: '<rect x="2" y="6" width="20" height="13" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 15h10"/>',
};
const svg = (d, s = 15) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = v => JSON.parse(JSON.stringify(v));
const blankSetup = () => ({ version: 1, keys: { ...DEFAULT_KEYS }, prompt: true, lights: [], doors: [], movables: [], seats: [] });

const STYLE = `
#interiorEditor{position:fixed;z-index:160;top:78px;left:340px;width:780px;max-width:calc(100vw - 24px);height:min(640px,calc(100vh - 100px));min-width:560px;min-height:400px;resize:both;overflow:hidden;box-sizing:border-box;display:flex;flex-direction:column;background:var(--panel,#262B30);color:var(--ink,#E4E7EA);border:1px solid var(--line,#383F46);border-radius:10px;box-shadow:0 18px 60px rgba(0,0,0,.55);font-size:13px;line-height:1.4}
#interiorEditor[hidden]{display:none}
#interiorEditor *{box-sizing:border-box}
#interiorEditor header{display:flex;align-items:center;gap:10px;padding:10px 10px 10px 14px;border-bottom:1px solid var(--line,#383F46);cursor:move;user-select:none;touch-action:none}
#interiorEditor .ie-title{display:flex;flex-direction:column;min-width:0;flex:1}
#interiorEditor .ie-title strong{font-size:14px;font-weight:650;letter-spacing:.01em}
#interiorEditor .ie-title span{font-size:11.5px;color:var(--muted,#98A0A8);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#interiorEditor .ie-x{width:30px;height:30px;display:grid;place-items:center;border-radius:6px;border:1px solid transparent;background:transparent;color:var(--muted,#98A0A8);cursor:pointer;font-size:18px;line-height:1}
#interiorEditor .ie-x:hover{background:var(--panel-2,#2E343A);color:var(--ink,#E4E7EA)}
#interiorEditor [data-save]{width:auto;min-width:86px;margin:0}
#interiorEditor [data-save].dirty{background:var(--red,#D9534F);border-color:var(--red,#D9534F)}
#interiorEditor .ie-tabs{display:flex;gap:2px;padding:0 10px;border-bottom:1px solid var(--line,#383F46);overflow-x:auto;scrollbar-width:none}
#interiorEditor .ie-tab{display:flex;align-items:center;gap:7px;padding:10px 11px 9px;margin:0;background:none;border:0;border-bottom:2px solid transparent;border-radius:0;color:var(--muted,#98A0A8);font:inherit;font-weight:600;cursor:pointer;white-space:nowrap}
#interiorEditor .ie-tab:hover{color:var(--ink,#E4E7EA)}
#interiorEditor .ie-tab[aria-selected=true]{color:var(--ink,#E4E7EA);border-bottom-color:var(--blue,#3D7BE0)}
#interiorEditor .ie-tab[aria-selected=true] svg{color:var(--blue-ink,#8FB6F2)}
#interiorEditor .ie-n{min-width:20px;padding:0 6px;border-radius:9px;background:var(--field,#1A1E22);color:var(--muted,#98A0A8);font-size:11px;font-weight:600;text-align:center}
#interiorEditor .ie-body{flex:1;min-height:0;display:grid;grid-template-columns:236px minmax(0,1fr)}
#interiorEditor .ie-body.keys{grid-template-columns:minmax(0,1fr)}
#interiorEditor .ie-body.keys .ie-list{display:none}
#interiorEditor .ie-list{display:flex;flex-direction:column;min-height:0;border-right:1px solid var(--line,#383F46);background:color-mix(in srgb,var(--field,#1A1E22) 45%,transparent)}
#interiorEditor .ie-items{flex:1;min-height:0;overflow:auto;padding:8px;display:flex;flex-direction:column;gap:2px}
#interiorEditor .ie-item{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:8px;width:100%;margin:0;padding:7px 8px 7px 10px;background:transparent;border:1px solid transparent;border-radius:7px;color:inherit;font:inherit;text-align:left;cursor:pointer}
#interiorEditor .ie-item:hover{background:var(--panel-2,#2E343A)}
#interiorEditor .ie-item[aria-selected=true]{background:color-mix(in srgb,var(--blue,#3D7BE0) 20%,transparent);border-color:color-mix(in srgb,var(--blue,#3D7BE0) 55%,transparent)}
#interiorEditor .ie-item.off{opacity:.55}
#interiorEditor .ie-item b{display:block;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#interiorEditor .ie-item small{display:block;color:var(--muted,#98A0A8);font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#interiorEditor .ie-item small.warn{color:var(--amber,#E0A33D)}
#interiorEditor kbd,#interiorEditor .ie-kbd{display:inline-grid;place-items:center;min-width:24px;height:22px;padding:0 6px;border:1px solid var(--line,#383F46);border-bottom-width:2px;border-radius:5px;background:var(--field,#1A1E22);color:var(--ink,#E4E7EA);font:600 11px/1 ui-monospace,SFMono-Regular,Menlo,monospace}
#interiorEditor .ie-new{margin:8px;width:calc(100% - 16px)}
#interiorEditor .ie-loose{margin:0 8px 8px;padding:8px 10px;border:1px dashed var(--line,#383F46);border-radius:7px;font-size:11.5px;color:var(--muted,#98A0A8);display:flex;align-items:center;justify-content:space-between;gap:8px}
#interiorEditor .ie-loose[hidden]{display:none}
#interiorEditor .ie-link{padding:0;margin:0;width:auto;background:none;border:0;color:var(--blue-ink,#8FB6F2);font:inherit;font-weight:600;cursor:pointer;white-space:nowrap}
#interiorEditor .ie-link:hover{text-decoration:underline}
#interiorEditor .ie-props{min-height:0;overflow:auto;padding:14px 18px 18px}
#interiorEditor .ie-empty{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:10px;padding:24px;color:var(--muted,#98A0A8)}
#interiorEditor .ie-empty svg{color:var(--faint,#6C747C)}
#interiorEditor .ie-empty strong{color:var(--ink,#E4E7EA);font-size:14px}
#interiorEditor .ie-empty p{max-width:340px;margin:0}
#interiorEditor .ie-empty .btn{width:auto;margin-top:4px}
#interiorEditor .ie-sec{margin:0 0 16px}
#interiorEditor .ie-sec>h3{margin:0 0 8px;font-size:11px;font-weight:650;letter-spacing:.07em;text-transform:uppercase;color:var(--muted,#98A0A8)}
#interiorEditor .ie-row{display:grid;grid-template-columns:132px minmax(0,1fr);align-items:center;gap:12px;min-height:32px;margin:0 0 4px}
#interiorEditor .ie-row[hidden]{display:none}
#interiorEditor .ie-row>div:has(>.ie-note){flex-wrap:wrap}
#interiorEditor .ie-row>span{color:var(--muted,#98A0A8);font-size:12.5px}
#interiorEditor .ie-row>div{display:flex;align-items:center;gap:8px;min-width:0;flex-wrap:nowrap}
#interiorEditor .ie-row .rta-ctrl-row{flex:1 1 auto;width:auto;min-width:80px}
#interiorEditor input[type=text],#interiorEditor input[type=number],#interiorEditor select{height:30px;padding:0 8px;margin:0;background:var(--field,#1A1E22);color:var(--ink,#E4E7EA);border:1px solid var(--line,#383F46);border-radius:6px;font:inherit;min-width:0}
#interiorEditor input[type=text]{flex:1;width:100%}
#interiorEditor input[type=number]{width:72px;flex:0 0 72px;text-align:right}
#interiorEditor select{flex:1;max-width:280px}
#interiorEditor input:focus-visible,#interiorEditor select:focus-visible,#interiorEditor button:focus-visible{outline:2px solid var(--blue,#3D7BE0);outline-offset:1px}
#interiorEditor input[type=range]{flex:1 1 auto;width:auto;min-width:60px;accent-color:var(--blue,#3D7BE0);margin:0}
#interiorEditor input[type=color]{width:42px;height:30px;padding:2px;margin:0;border:1px solid var(--line,#383F46);border-radius:6px;background:var(--field,#1A1E22);cursor:pointer}
#interiorEditor input[type=checkbox]{width:16px;height:16px;margin:0;accent-color:var(--blue,#3D7BE0)}
#interiorEditor .ie-unit{color:var(--faint,#6C747C);font-size:11.5px;flex:0 0 22px}
#interiorEditor .ie-seg{display:inline-flex;border:1px solid var(--line,#383F46);border-radius:7px;overflow:hidden;background:var(--field,#1A1E22)}
#interiorEditor .ie-seg label{position:relative;margin:0;cursor:pointer}
#interiorEditor .ie-seg input{position:absolute;opacity:0;pointer-events:none}
#interiorEditor .ie-seg span{display:block;padding:6px 12px;font-size:12.5px;color:var(--muted,#98A0A8);border-right:1px solid var(--line,#383F46)}
#interiorEditor .ie-seg label:last-child span{border-right:0}
#interiorEditor .ie-seg input:checked+span{background:color-mix(in srgb,var(--blue,#3D7BE0) 26%,transparent);color:var(--ink,#E4E7EA)}
#interiorEditor .ie-seg input:focus-visible+span{outline:2px solid var(--blue,#3D7BE0);outline-offset:-2px}
#interiorEditor .ie-key{min-width:64px;height:30px;padding:0 12px;margin:0;width:auto;border:1px solid var(--line,#383F46);border-bottom-width:2px;border-radius:6px;background:var(--field,#1A1E22);color:var(--ink,#E4E7EA);font:600 12px/1 ui-monospace,SFMono-Regular,Menlo,monospace;cursor:pointer}
#interiorEditor .ie-key:hover{border-color:var(--blue,#3D7BE0)}
#interiorEditor .ie-key.listening{border-color:var(--blue,#3D7BE0);color:var(--blue-ink,#8FB6F2);animation:ie-pulse 1s ease-in-out infinite}
@keyframes ie-pulse{50%{box-shadow:0 0 0 3px color-mix(in srgb,var(--blue,#3D7BE0) 30%,transparent)}}
#interiorEditor .ie-note{margin:2px 0 0;font-size:11.5px;color:var(--muted,#98A0A8)}
#interiorEditor .ie-note.warn{color:var(--amber,#E0A33D)}
#interiorEditor .ie-objs{display:flex;flex-direction:column;gap:3px;margin:0 0 8px;max-height:168px;overflow:auto}
#interiorEditor .ie-obj{display:flex;align-items:center;gap:8px;padding:5px 6px 5px 10px;border:1px solid var(--line,#383F46);border-radius:6px;background:var(--field,#1A1E22);font-size:12.5px}
#interiorEditor .ie-obj span{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#interiorEditor .ie-obj.gone span{color:var(--faint,#6C747C);font-style:italic}
#interiorEditor .ie-obj button{width:22px;height:22px;padding:0;margin:0;display:grid;place-items:center;border:0;border-radius:4px;background:transparent;color:var(--muted,#98A0A8);cursor:pointer;font-size:15px;line-height:1}
#interiorEditor .ie-obj button:hover{background:var(--panel-2,#2E343A);color:var(--red,#D9534F)}
#interiorEditor .ie-btns{display:flex;gap:6px;flex-wrap:wrap}
#interiorEditor .ie-btns .btn{width:auto;margin:0;padding:6px 12px;font-size:12.5px}
#interiorEditor .ie-danger{color:var(--red,#D9534F)!important}
#interiorEditor .ie-head{display:flex;align-items:center;gap:10px;margin:0 0 14px}
#interiorEditor .ie-head input[type=text]{font-size:14px;font-weight:600;height:34px}
#interiorEditor .ie-active{display:flex;align-items:center;gap:6px;margin:0;font-size:12.5px;color:var(--muted,#98A0A8);white-space:nowrap;cursor:pointer}
#interiorEditor footer{display:flex;align-items:center;gap:10px;min-height:42px;padding:8px 14px;border-top:1px solid var(--line,#383F46);font-size:12px;color:var(--muted,#98A0A8)}
#interiorEditor footer [data-status]{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#interiorEditor footer [data-status].bad{color:var(--red,#D9534F)}
#interiorEditor footer .ie-ask{display:flex;align-items:center;gap:6px}
#interiorEditor footer .ie-ask[hidden]{display:none}
#interiorEditor footer .ie-ask .btn{width:auto;margin:0;padding:5px 12px;font-size:12px}
#interiorEditor .ie-pane{animation:ie-in .16s ease-out}
@keyframes ie-in{from{opacity:0;transform:translateY(3px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){#interiorEditor .ie-pane,#interiorEditor .ie-key.listening{animation:none}}
`;

let win = null;

export function openInteriorEditor() {
  const api = window.rtaSceneAPI, doc = api?.current;
  if (!doc) throw new Error('Open a scene first.');
  if (!win) win = build();
  win.open(doc);
  return win;
}

function build() {
  if (!document.getElementById('interiorEditorStyle')) { const st = document.createElement('style'); st.id = 'interiorEditorStyle'; st.textContent = STYLE; document.head.append(st); }
  const host = document.createElement('section');
  host.id = 'interiorEditor'; host.hidden = true; host.setAttribute('role', 'dialog'); host.setAttribute('aria-label', 'Interior');
  host.innerHTML = `<header data-drag><div class="ie-title"><strong>Interior</strong><span data-scene></span></div><button class="btn" data-save type="button" title="Save the interior setup with the scene">Save</button><button class="ie-x" data-close type="button" aria-label="Close Interior" title="Close">×</button></header>
<nav class="ie-tabs" role="tablist" aria-label="Interior kinds">${[...KINDS, 'keys'].map(k => `<button type="button" class="ie-tab" role="tab" data-tab="${k}" aria-selected="false">${svg(ICON[k])}<span>${k === 'keys' ? 'Keys' : INFO[k].label}</span>${k === 'keys' ? '' : '<span class="ie-n" data-n></span>'}</button>`).join('')}</nav>
<div class="ie-body"><aside class="ie-list"><div class="ie-items" data-items role="listbox" aria-label="Groups"></div><div class="ie-loose" data-loose hidden></div><button class="btn secondary ie-new" data-new type="button"></button></aside><div class="ie-props" data-props role="tabpanel"></div></div>
<footer><span data-status role="status"></span><div class="ie-ask" data-ask hidden><span>Save the changes?</span><button class="btn" type="button" data-ask-save>Save</button><button class="btn secondary" type="button" data-ask-discard>Discard</button><button class="btn secondary" type="button" data-ask-cancel>Cancel</button></div></footer>`;
  document.body.append(host);
  const $ = s => host.querySelector(s);

  let doc = null, cfg = blankSetup(), tab = 'lights', chosen = {}, dirty = false, saving = false;
  let listening = null, placing = null, preview = null, marks = null, poll = 0;

  // ---- moving the window by its title bar (kept inside the page)
  {
    let drag = null;
    $('[data-drag]').addEventListener('pointerdown', e => {
      if (e.button !== 0 || e.target.closest('button')) return;
      const r = host.getBoundingClientRect(); drag = { x: e.clientX - r.left, y: e.clientY - r.top };
      $('[data-drag]').setPointerCapture(e.pointerId); e.preventDefault();
    });
    $('[data-drag]').addEventListener('pointermove', e => {
      if (!drag) return;
      host.style.left = Math.max(0, Math.min(innerWidth - 80, e.clientX - drag.x)) + 'px';
      host.style.top = Math.max(0, Math.min(innerHeight - 40, e.clientY - drag.y)) + 'px';
    });
    const stop = () => { drag = null; };
    $('[data-drag]').addEventListener('pointerup', stop); $('[data-drag]').addEventListener('pointercancel', stop);
  }

  const status = (text = '', bad = false) => { const s = $('[data-status]'); s.textContent = text; s.classList.toggle('bad', !!bad); s.title = text; };
  const view = () => window.rta3DView || null;
  const layers = () => window.rtaSceneAPI?.layers || [];
  const layerName = id => layers().find(l => l.id === id)?.name || null;
  const entries = kind => (cfg[kind] ||= []);
  const current = () => tab === 'keys' ? null : entries(tab).find(e => e.id === chosen[tab]) || null;
  // the scene's layer objects by id (looked up again at most twice a second: sliders ask on every move)
  let nodeCache = null, nodeAt = 0;
  const nodes = () => { const v = view(); if (!v?.scene) return new Map(); const t = performance.now(); if (!nodeCache || t - nodeAt > 500 || nodeCache.scene !== v.scene) { nodeCache = { scene: v.scene, map: nodesById(v.scene) }; nodeAt = t; } return nodeCache.map; };
  const own = entry => { const map = nodes(); return (entry?.objects || []).map(id => map.get(id)).filter(n => n?.parent); };
  const invalidate = () => view()?.invalidate?.();

  const setDirty = (on = true) => {
    dirty = on; const b = $('[data-save]');
    b.textContent = on ? 'Save *' : 'Save'; b.classList.toggle('dirty', on);
    b.title = on ? 'Unsaved changes: save the interior setup with the scene' : 'Saved';
  };
  const guard = e => { if (dirty && !host.hidden) { e.preventDefault(); e.returnValue = ''; } };
  addEventListener('beforeunload', guard);

  // ---- tabs and the group list
  const counts = () => { for (const k of KINDS) { const n = host.querySelector(`[data-tab="${k}"] [data-n]`); if (n) n.textContent = entries(k).length; } };
  const loose = () => {
    const used = new Set(KINDS.flatMap(k => entries(k).flatMap(e => e.objects || [])));
    const free = layers().filter(l => l.role === 'interior' && !used.has(l.id));
    const box = $('[data-loose]'); box.hidden = !free.length || tab === 'keys';
    box.innerHTML = free.length ? `<span>${free.length} interior object${free.length === 1 ? ' is' : 's are'} not set yet</span><button type="button" class="ie-link" data-select-loose>Select</button>` : '';
    box.querySelector('[data-select-loose]')?.addEventListener('click', () => { window.rtaSceneAPI?.selectIds?.(free.map(l => l.id)); status('Selected ' + free.length + ' interior object(s). Use “' + INFO[tab].add + '” or “Add selected objects”.'); });
  };
  const summary = (kind, e) => {
    const n = (e.objects || []).length, objs = n + ' object' + (n === 1 ? '' : 's');
    if (kind === 'lights') return e.control === 'switch' ? (e.switch?.position ? 'Wall switch · ' : 'Switch not placed · ') + objs : objs;
    if (kind === 'seats') return ({ chair: 'Chair', sofa: 'Sofa', bed: 'Bed' }[e.type] || 'Seat') + (e.type !== 'chair' ? ' · ' + e.spots + ' spots' : '') + ' · ' + objs;
    if (kind === 'doors') return (e.angle > 0 ? '+' : '') + Math.round(e.angle) + '° about ' + e.axis.toUpperCase() + ' · ' + objs;
    return objs;
  };
  const renderList = () => {
    counts(); loose();
    const box = $('[data-items]'); box.replaceChildren();
    $('[data-new]').textContent = tab === 'keys' ? '' : '+ ' + INFO[tab].add;
    if (tab === 'keys') return;
    for (const e of entries(tab)) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'ie-item' + (e.enabled === false ? ' off' : '');
      b.setAttribute('role', 'option'); b.setAttribute('aria-selected', String(e.id === chosen[tab])); b.dataset.id = e.id;
      const missing = (e.objects || []).filter(id => !layerName(id)).length;
      const usesSwitch = tab === 'lights' && e.control === 'switch';
      b.innerHTML = `<span><b>${esc(e.name)}</b><small class="${(!e.objects?.length && !usesSwitch) || missing ? 'warn' : ''}">${esc(!e.objects?.length && !usesSwitch ? 'No objects yet' : missing ? missing + ' object(s) missing' : summary(tab, e))}</small></span><kbd title="Key">${esc(keyLabel(e.key))}</kbd>`;
      b.addEventListener('click', () => choose(e.id));
      box.append(b);
    }
  };
  const updateItem = () => {
    const e = current(); if (!e) return;
    const b = host.querySelector(`.ie-item[data-id="${CSS.escape(e.id)}"]`); if (!b) return renderList();
    const usesSwitch = tab === 'lights' && e.control === 'switch', missing = (e.objects || []).filter(id => !layerName(id)).length;
    b.classList.toggle('off', e.enabled === false);
    b.querySelector('b').textContent = e.name;
    const s = b.querySelector('small'); s.textContent = !e.objects?.length && !usesSwitch ? 'No objects yet' : missing ? missing + ' object(s) missing' : summary(tab, e);
    s.classList.toggle('warn', (!e.objects?.length && !usesSwitch) || !!missing);
    b.querySelector('kbd').textContent = keyLabel(e.key);
  };
  const setTab = k => {
    stopPreview(); stopPlacing(); stopListening();
    tab = k;
    for (const t of host.querySelectorAll('.ie-tab')) t.setAttribute('aria-selected', String(t.dataset.tab === k));
    $('.ie-body').classList.toggle('keys', k === 'keys');
    if (k !== 'keys' && !entries(k).some(e => e.id === chosen[k])) chosen[k] = entries(k)[0]?.id || null;
    renderList(); renderProps();
  };
  const choose = id => { stopPreview(); stopPlacing(); stopListening(); chosen[tab] = id; for (const b of host.querySelectorAll('.ie-item')) b.setAttribute('aria-selected', String(b.dataset.id === id)); renderProps(); };
  for (const t of host.querySelectorAll('.ie-tab')) t.addEventListener('click', () => setTab(t.dataset.tab));

  // ---- selected scene objects
  const picked = () => (window.rtaSceneAPI?.selectedIds || []).filter(id => id && !String(id).startsWith('foliage:') && layerName(id));
  // an object is in one group of a kind at a time: adding it to a group takes it out of the others
  const addObjects = (e, ids) => {
    const moved = [];
    for (const other of entries(tab)) if (other !== e) { const before = other.objects.length; other.objects = other.objects.filter(id => !ids.includes(id)); if (other.objects.length !== before) moved.push(other.name); }
    const had = new Set(e.objects); let added = 0;
    for (const id of ids) if (!had.has(id)) { e.objects.push(id); added++; }
    return { added, moved };
  };
  $('[data-new]').addEventListener('click', () => {
    if (tab === 'keys') return;
    const ids = picked(), e = newEntry(tab, entries(tab).length, cfg.keys);
    if (ids.length === 1) e.name = (layerName(ids[0]) || e.name).slice(0, 80);
    let note = '';
    if (ids.length) { const r = addObjects(e, ids); if (r.moved.length) note = ' (moved from ' + r.moved.join(', ') + ')'; }
    entries(tab).push(e); chosen[tab] = e.id; setDirty();
    renderList(); renderProps();
    status(ids.length ? 'Added ' + INFO[tab].one + ' “' + e.name + '” with ' + ids.length + ' object(s)' + note + '.' : 'Added ' + INFO[tab].one + ' “' + e.name + '”. Select its objects in the 3D view, then “Add selected objects”.');
    host.querySelector('[data-f="name"]')?.select();
  });

  // ---- the settings of the chosen group
  const row = (label, inner, attrs = '') => `<label class="ie-row" ${attrs}><span>${label}</span><div>${inner.replace(/aria-label="([\w.]+)( \([^)]*\))?"/g, (m, f, u) => `aria-label="${esc(label)}${u || ''}"`)}</div></label>`;
  const rowDiv = (label, inner, attrs = '') => `<div class="ie-row" ${attrs}><span>${label}</span><div>${inner}</div></div>`;
  // a slider and its number box; the slider's reset (↺) goes back to the setting's default
  const DEFAULTS = { distance: 2.5, intensity: 40, range: 8, glow: 2, 'switch.roughness': 0.45, 'switch.chamfer': 6, angle: 90, hold: 1.1, reach: 3, slope: 20, spots: 2 };
  const fallback = f => f === 'seconds' ? (tab === 'seats' ? 1.2 : 0.8) : f === 'eye' ? (current()?.type === 'bed' ? 0.62 : 0.72) : DEFAULTS[f];
  const slider = (f, min, max, step, value, unit = '', label = '') => `<input type="range" data-f="${f}" min="${min}" max="${max}" step="${step}" value="${value}" data-default="${fallback(f) ?? value}" aria-label="${esc(label || f)}"><input type="number" data-f="${f}" data-no-reset="true" min="${min}" max="${max}" step="${step}" value="${value}" aria-label="${esc(label || f)}${unit ? ' (' + unit + ')' : ''}"><span class="ie-unit">${unit}</span>`;
  const seg = (f, value, options) => `<div class="ie-seg" role="radiogroup">${options.map(([v, t]) => `<label><input type="radio" name="ie-${f}" data-f="${f}" value="${v}" ${String(value) === v ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div>`;
  const select = (f, value, options) => `<select data-f="${f}">${options.map(([v, t]) => `<option value="${v}" ${String(value) === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
  const keyBtn = (f, code) => `<button type="button" class="ie-key" data-key="${f}" title="Click, then press the key">${esc(keyLabel(code))}</button>`;
  const get = (e, f) => f.split('.').reduce((o, k) => o?.[k], e);
  const set = (e, f, v) => { const p = f.split('.'), last = p.pop(); let o = e; for (const k of p) o = (o[k] ||= {}); o[last] = v; };

  const objectsHTML = e => {
    const items = (e.objects || []).map(id => { const n = layerName(id); return `<div class="ie-obj${n ? '' : ' gone'}"><span title="${esc(n || 'This object is no longer in the scene')}">${esc(n || 'Missing object')}</span><button type="button" data-remove="${esc(id)}" aria-label="Remove ${esc(n || 'missing object')}" title="Remove from this group">×</button></div>`; }).join('');
    return `<div class="ie-objs">${items || '<p class="ie-note">No objects yet. Select them in the 3D view or the Scene layers window.</p>'}</div><div class="ie-btns"><button type="button" class="btn secondary" data-add>Add selected objects</button><button type="button" class="btn secondary" data-select ${e.objects?.length ? '' : 'disabled'}>Select in 3D view</button></div>`;
  };

  const renderProps = () => {
    const box = $('[data-props]');
    if (tab === 'keys') { box.innerHTML = keysHTML(); wire(box, null); return; }
    const e = current();
    if (!e) {
      box.innerHTML = `<div class="ie-empty ie-pane">${svg(ICON[tab], 34)}<strong>${INFO[tab].empty}</strong><p>${INFO[tab].hint}</p><button type="button" class="btn" data-empty-new>+ ${INFO[tab].add}</button><p class="ie-note">Select the objects first to add them at once.</p></div>`;
      box.querySelector('[data-empty-new]').addEventListener('click', () => $('[data-new]').click());
      marksFor(null); return;
    }
    let html = `<div class="ie-pane"><div class="ie-head"><input type="text" data-f="name" value="${esc(e.name)}" maxlength="80" aria-label="Name"><label class="ie-active" title="Off: the walk leaves this group as it is"><input type="checkbox" data-f="enabled" ${e.enabled !== false ? 'checked' : ''}>Active</label></div>`;
    html += `<div class="ie-sec"><h3>Objects</h3>${objectsHTML(e)}</div>`;
    const keyNote = `<p class="ie-note warn" data-key-warn hidden>W A S D, the arrows and Shift walk: this key will also walk.</p>`;
    if (tab === 'lights') {
      html += `<div class="ie-sec"><h3>Control</h3>${rowDiv('Switched by', seg('control', e.control, [['key', 'Look + key'], ['switch', 'Wall switch']]))}${rowDiv('Key', keyBtn('key', e.key) + keyNote)}${row('Prompt distance', slider('distance', 0.5, 15, 0.1, e.distance, 'm'))}
${rowDiv('Switch', `<button type="button" class="btn secondary" data-place style="width:auto;margin:0">${e.switch?.position ? 'Move the switch' : 'Place on a wall'}</button><span class="ie-note" data-place-note>${e.switch?.position ? 'Placed' : 'Not placed yet'}</span>`, 'data-when="control=switch"')}
${row('Switch colour', `<input type="color" data-f="switch.colour" value="${esc(e.switch?.colour || '#f4f4f2')}">`, 'data-when="control=switch"')}${row('Roughness', slider('switch.roughness', 0, 1, 0.01, e.switch?.roughness ?? 0.45), 'data-when="control=switch"')}${row('Chamfer', slider('switch.chamfer', 0, 20, 0.5, Math.round((e.switch?.chamfer ?? 0.006) * 2000) / 2, 'mm'), 'data-when="control=switch"')}</div>
<div class="ie-sec"><h3>Light</h3>${row('Light from', select('source', e.source, [['each', 'A light at each object'], ['one', 'One light for the group'], ['glow', 'Glow only (no light)']]))}${row('Colour', `<input type="color" data-f="colour" value="${esc(e.colour)}">`)}${row('Intensity', slider('intensity', 0, 400, 1, e.intensity, 'cd'), 'data-when="source!=glow"')}${row('Range', slider('range', 0.5, 60, 0.5, e.range, 'm'), 'data-when="source!=glow"')}${row('Lamp glow', slider('glow', 0, 20, 0.1, e.glow))}${row('Shadows', `<input type="checkbox" data-f="shadows" ${e.shadows ? 'checked' : ''}><span class="ie-note">Sharper light, slower walk</span>`, 'data-when="source!=glow"')}${row('Starts', `<input type="checkbox" data-f="on" ${e.on ? 'checked' : ''}><span class="ie-note">On when the walk begins</span>`)}</div>`;
    } else if (tab === 'doors') {
      html += `<div class="ie-sec"><h3>Control</h3>${rowDiv('Key', keyBtn('key', e.key) + keyNote)}${row('Prompt distance', slider('distance', 0.5, 15, 0.1, e.distance, 'm'))}</div>
<div class="ie-sec"><h3>Opening</h3>${row('Hinge', select('hinge', e.hinge, [['pivot', 'The object’s pivot'], ['min-x', 'Edge at −X'], ['max-x', 'Edge at +X'], ['min-z', 'Edge at −Z'], ['max-z', 'Edge at +Z'], ['min-y', 'Bottom edge'], ['max-y', 'Top edge']]))}${rowDiv('Turn axis', seg('axis', e.axis, [['y', 'Y (up)'], ['x', 'X'], ['z', 'Z']]))}${row('Angle', slider('angle', -180, 180, 1, e.angle, '°'))}${row('Open time', slider('seconds', 0.1, 5, 0.05, e.seconds, 's'))}${row('Starts', `<input type="checkbox" data-f="open" ${e.open ? 'checked' : ''}><span class="ie-note">Open when the walk begins</span>`)}
${rowDiv('Preview', `<button type="button" class="btn secondary" data-preview style="width:auto;margin:0" aria-pressed="false">Open in 3D view</button><span class="ie-note">The amber line is the hinge</span>`)}</div>`;
    } else if (tab === 'movables') {
      html += `<div class="ie-sec"><h3>Control</h3>${rowDiv('Key', keyBtn('key', e.key) + keyNote)}<p class="ie-note" style="margin:-2px 0 6px 144px">Press to pick up, look at a free spot, press again to put down.</p>${row('Prompt distance', slider('distance', 0.5, 15, 0.1, e.distance, 'm'))}</div>
<div class="ie-sec"><h3>Carrying</h3>${row('Held at', slider('hold', 0.4, 3, 0.05, e.hold, 'm'))}${row('Put down within', slider('reach', 1, 8, 0.1, e.reach, 'm'))}${row('Steepest surface', slider('slope', 0, 45, 1, e.slope, '°'))}<p class="ie-note">It goes down only on an upward surface (the floor, a table, a shelf) with room for it, never in the air or in a wall.</p></div>`;
    } else {
      html += `<div class="ie-sec"><h3>Seat</h3>${rowDiv('Type', seg('type', e.type, [['chair', 'Chair'], ['sofa', 'Sofa'], ['bed', 'Bed']]))}${row('Places', slider('spots', 1, 8, 1, e.spots), 'data-when="type!=chair"')}${row('Facing', select('front', e.front, [['auto', 'Automatic (away from the back)'], ['+x', '+X'], ['-x', '−X'], ['+z', '+Z'], ['-z', '−Z']]))}${row('Eye height', slider('eye', 0.3, 1.4, 0.01, e.eye, 'm'))}${row('Sit-down time', slider('seconds', 0.3, 4, 0.05, e.seconds, 's'))}<p class="ie-note" data-bed-note>A bed is lain back on, half sitting, as when watching TV.</p></div>
<div class="ie-sec"><h3>Keys</h3>${rowDiv('Sit', keyBtn('key', e.key) + keyNote)}${row('Prompt distance', slider('distance', 0.5, 15, 0.1, e.distance, 'm'))}${rowDiv('Move left', keyBtn('left_key', e.left_key), 'data-when="type!=chair"')}${rowDiv('Move right', keyBtn('right_key', e.right_key), 'data-when="type!=chair"')}${rowDiv('Stand up', keyBtn('stand_key', e.stand_key))}<p class="ie-note">The place sat on is the one looked at. The blue marks in the 3D view show the places and the way they face.</p></div>`;
    }
    html += `<div class="ie-sec"><div class="ie-btns"><button type="button" class="btn secondary" data-dup>Duplicate</button><button type="button" class="btn secondary ie-danger" data-del>Delete ${esc(INFO[tab].one)}</button></div></div></div>`;
    box.innerHTML = html; wire(box, e);
    marksFor(e);
  };

  const keysHTML = () => {
    const k = cfg.keys || {};
    return `<div class="ie-pane" style="max-width:560px"><div class="ie-sec"><h3>Default keys</h3><p class="ie-note" style="margin:0 0 10px">New groups take these keys. Each group can have its own.</p>${rowDiv('Lights', keyBtn('keys.lights', k.lights))}${rowDiv('Doors', keyBtn('keys.doors', k.doors))}${rowDiv('Movable', keyBtn('keys.movables', k.movables))}${rowDiv('Sit / lie', keyBtn('keys.seats', k.seats))}${rowDiv('Move left (seated)', keyBtn('keys.seat_left', k.seat_left))}${rowDiv('Move right (seated)', keyBtn('keys.seat_right', k.seat_right))}${rowDiv('Stand up', keyBtn('keys.stand', k.stand))}
<div class="ie-btns" style="margin:10px 0 0 144px"><button type="button" class="btn secondary" data-apply-keys>Use for every group</button><button type="button" class="btn secondary" data-reset-keys>Reset to defaults</button></div></div>
<div class="ie-sec"><h3>On screen</h3>${row('Action names', `<input type="checkbox" data-f="prompt" ${cfg.prompt !== false ? 'checked' : ''}><span class="ie-note">Show “Turn on Kitchen”, “Sit”… beside the key</span>`)}<p class="ie-note">Walking keys: W A S D or the arrows, Shift to go faster, Esc to leave the unit.</p></div></div>`;
  };

  // which rows show for the chosen options (data-when="field=value" / "field!=value")
  const deps = (box, e) => {
    for (const r of box.querySelectorAll('[data-when]')) {
      const [, f, not, v] = r.dataset.when.match(/^([\w.]+)(!?)=(.+)$/) || [];
      const value = String(get(e, f)); r.hidden = not ? value === v : value !== v;
    }
    const bed = box.querySelector('[data-bed-note]'); if (bed) bed.hidden = e?.type !== 'bed';
    for (const w of box.querySelectorAll('[data-key-warn]')) w.hidden = !WALK_KEYS.has(e?.key);
  };

  const wire = (box, e) => {
    const target = e || cfg;
    if (e) deps(box, e);
    const onField = (el, commit) => {
      const f = el.dataset.f; let v;
      if (el.type === 'checkbox') v = el.checked;
      else if (el.type === 'radio') { if (!el.checked) return; v = el.value; }
      else if (el.type === 'range' || el.type === 'number') {
        v = Number(el.value); if (!Number.isFinite(v)) return;
        const min = Number(el.min), max = Number(el.max);
        if (commit) v = Math.min(max, Math.max(min, v));
        for (const twin of box.querySelectorAll(`[data-f="${f}"]`)) if (twin !== el && String(twin.value) !== String(v)) twin.value = v;
        if (f === 'switch.chamfer') v = v / 1000;
        if (f === 'spots') v = Math.round(v);
      } else v = el.value;
      if (f === 'name') { v = String(v).slice(0, 80); if (commit && !v.trim()) { v = INFO[tab].one.replace(/^./, c => c.toUpperCase()); el.value = v; } }
      if (get(target, f) === v) return;
      set(target, f, v);
      if (f === 'type' && v === 'chair') target.spots = 1;
      if (f === 'type' && v !== 'chair' && (target.spots || 1) < 2) { target.spots = 2; for (const t of box.querySelectorAll('[data-f="spots"]')) t.value = 2; }
      if (f === 'type') { const eye = v === 'bed' ? 0.62 : 0.72; if (Math.abs((target.eye || 0) - 0.62) < 1e-6 || Math.abs((target.eye || 0) - 0.72) < 1e-6) { target.eye = eye; for (const t of box.querySelectorAll('[data-f="eye"]')) t.value = eye; } }
      setDirty();
      if (e) { deps(box, e); updateItem(); marksFor(e); if (preview) showPreview(e); }
    };
    for (const el of box.querySelectorAll('[data-f]')) {
      el.addEventListener('input', () => onField(el, false));
      el.addEventListener('change', () => onField(el, true));
    }
    for (const b of box.querySelectorAll('[data-key]')) b.addEventListener('click', () => listen(b, target, b.dataset.key, e));
    if (!e) {
      box.querySelector('[data-apply-keys]')?.addEventListener('click', () => {
        const k = cfg.keys; let n = 0;
        for (const kind of KINDS) for (const x of entries(kind)) { x.key = k[kind]; if (kind === 'seats') { x.left_key = k.seat_left; x.right_key = k.seat_right; x.stand_key = k.stand; } n++; }
        if (n) setDirty(); counts(); status(n ? 'Every group (' + n + ') now uses the default keys.' : 'There are no groups yet.');
      });
      box.querySelector('[data-reset-keys]')?.addEventListener('click', () => { cfg.keys = { ...DEFAULT_KEYS }; setDirty(); renderProps(); status('Default keys reset.'); });
      return;
    }
    box.querySelector('[data-add]')?.addEventListener('click', () => {
      const ids = picked();
      if (!ids.length) { status('Select objects in the 3D view or the Scene layers window first.', true); return; }
      const r = addObjects(e, ids);
      if (!r.added && !r.moved.length) { status('The selected objects are already in “' + e.name + '”.'); return; }
      setDirty(); renderList(); renderProps();
      status('Added ' + r.added + ' object(s) to “' + e.name + '”' + (r.moved.length ? ' (moved from ' + r.moved.join(', ') + ')' : '') + '.');
    });
    box.querySelector('[data-select]')?.addEventListener('click', () => {
      const ids = (e.objects || []).filter(layerName); window.rtaSceneAPI?.selectIds?.(ids);
      status(ids.length ? 'Selected ' + ids.length + ' object(s) of “' + e.name + '”.' : 'None of its objects are in the scene.');
    });
    for (const b of box.querySelectorAll('[data-remove]')) b.addEventListener('click', () => {
      e.objects = e.objects.filter(id => id !== b.dataset.remove); setDirty(); stopPreview(); renderList(); renderProps();
    });
    box.querySelector('[data-place]')?.addEventListener('click', () => startPlacing(e));
    box.querySelector('[data-preview]')?.addEventListener('click', () => { if (preview) stopPreview(); else showPreview(e); });
    box.querySelector('[data-dup]')?.addEventListener('click', () => {
      const copy = clone(e); copy.id = tab + '_' + Date.now().toString(36) + entries(tab).length; copy.name = (e.name + ' copy').slice(0, 80); copy.objects = [];
      if (copy.switch) copy.switch.position = null;
      entries(tab).splice(entries(tab).indexOf(e) + 1, 0, copy); chosen[tab] = copy.id; setDirty(); renderList(); renderProps();
      status('Duplicated the settings of “' + e.name + '”. Add the objects of the copy.');
    });
    box.querySelector('[data-del]')?.addEventListener('click', () => {
      const list = entries(tab), i = list.indexOf(e); if (i < 0) return;
      stopPreview(); list.splice(i, 1); chosen[tab] = list[Math.min(i, list.length - 1)]?.id || null; setDirty(); renderList(); renderProps();
      const undo = () => { list.splice(Math.min(i, list.length), 0, e); chosen[tab] = e.id; setDirty(); renderList(); renderProps(); };
      window.__rtaUndo?.push?.(undo, { tag: 'interior-editor', label: 'Delete ' + INFO[tab].one });
      status('Deleted “' + e.name + '”. Ctrl+Z brings it back.');
    });
  };

  // ---- key capture: click the key button, then press a key (Esc cancels)
  const stopListening = () => {
    if (!listening) return;
    removeEventListener('keydown', listening.handler, true);
    listening.button.classList.remove('listening'); listening.button.textContent = keyLabel(get(listening.target, listening.field));
    listening = null;
  };
  const listen = (button, target, field, e) => {
    if (listening?.button === button) return stopListening();
    stopListening();
    button.classList.add('listening'); button.textContent = 'Press a key…';
    const handler = ev => {
      ev.preventDefault(); ev.stopImmediatePropagation();
      if (ev.code === 'Escape') return stopListening();
      if (!KEY_RE.test(ev.code)) { status('“' + (ev.key || ev.code) + '” cannot be used. Choose a letter, number, Space, the arrows or a function key.', true); return; }
      const before = get(target, field);
      set(target, field, ev.code); stopListening();
      if (before !== ev.code) {
        setDirty();
        window.__rtaUndo?.push?.(() => { set(target, field, before); setDirty(); renderList(); renderProps(); }, { tag: 'interior-editor', label: 'Key' });
      }
      if (e) { deps($('[data-props]'), e); updateItem(); }
      status((field.startsWith('keys.') ? 'Default key' : 'Key') + ' set to ' + keyLabel(ev.code) + '.');
    };
    listening = { button, target, field, handler };
    addEventListener('keydown', handler, true);
    status('Press the key to use. Esc cancels.');
  };

  // ---- the wall switch: click a wall in the 3D view
  const swallow = ev => { ev.preventDefault(); ev.stopImmediatePropagation(); };
  const stopPlacing = () => {
    if (!placing) return;
    removeEventListener('pointerdown', placing.down, true); removeEventListener('pointerup', placing.up, true); removeEventListener('click', placing.click, true); removeEventListener('keydown', placing.key, true);
    const c = view()?.renderer?.domElement; if (c) c.style.cursor = placing.cursor || '';
    placing = null; const b = host.querySelector('[data-place]'); if (b) b.removeAttribute('aria-pressed');
  };
  const startPlacing = e => {
    const v = view(), canvas = v?.renderer?.domElement;
    if (!canvas) { status('Open the 3D tab to place the switch.', true); return; }
    stopPlacing();
    let eat = false;
    const down = ev => {
      if (ev.target !== canvas || ev.button !== 0) return;
      swallow(ev); eat = true;
      const r = canvas.getBoundingClientRect(), ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), v.camera);
      const shown = o => { for (let n = o; n; n = n.parent) if (n.visible === false) return false; return true; };
      const hit = ray.intersectObject(v.world || v.scene, true).find(h => h.face && h.object.isMesh && !h.object.isInstancedMesh && shown(h.object) && !h.object.userData.interiorMark);
      if (!hit) { status('Nothing there. Click a wall.', true); return; }
      const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
      if (n.dot(ray.ray.direction) > 0) n.negate();
      if (Math.abs(n.y) > 0.5) { status('That surface is not upright. Click a wall.', true); return; }
      const saved = switchLocal(THREE, v.scene, hit.point, n), before = clone(e.switch || {});
      e.switch = { ...(e.switch || {}), ...saved };
      setDirty(); stopPlacing(); updateItem(); marksFor(e);
      window.__rtaUndo?.push?.(() => { e.switch = before; setDirty(); renderList(); renderProps(); }, { tag: 'interior-editor', label: 'Place switch' });
      const b = host.querySelector('[data-place]'); if (b) b.textContent = 'Move the switch';
      const note = host.querySelector('[data-place-note]'); if (note) note.textContent = 'Placed';
      status('Switch placed. Walk up to it and press ' + keyLabel(e.key) + ' to switch “' + e.name + '”.');
    };
    const up = ev => { if (eat && ev.target === canvas) swallow(ev); };
    const click = ev => { if (eat && ev.target === canvas) { swallow(ev); eat = false; } };
    const key = ev => { if (ev.code === 'Escape') { swallow(ev); stopPlacing(); status('Switch placing cancelled.'); } };
    placing = { down, up, click, key, cursor: canvas.style.cursor };
    addEventListener('pointerdown', down, true); addEventListener('pointerup', up, true); addEventListener('click', click, true); addEventListener('keydown', key, true);
    canvas.style.cursor = 'crosshair';
    const b = host.querySelector('[data-place]'); if (b) b.setAttribute('aria-pressed', 'true');
    status('Click a wall in the 3D view where the switch goes. Esc cancels.');
  };

  // ---- door preview: the door opened in the 3D view, put back on any other step
  const stopPreview = () => {
    if (!preview) return;
    for (const [n, s] of preview.saved) { n.position.copy(s.position); n.quaternion.copy(s.quaternion); n.scale.copy(s.scale); n.updateMatrix(); n.updateMatrixWorld(true); }
    removeEventListener('pointerdown', preview.stop, true);
    preview = null; invalidate();
    const b = host.querySelector('[data-preview]'); if (b) { b.setAttribute('aria-pressed', 'false'); b.textContent = 'Open in 3D view'; }
  };
  const showPreview = e => {
    const list = own(e), v = view();
    if (!list.length || !v) { status(list.length ? 'Open the 3D tab to preview.' : 'Add the door’s objects first.', true); return; }
    if (!preview) {
      const saved = new Map(list.map(n => [n, { position: n.position.clone(), quaternion: n.quaternion.clone(), scale: n.scale.clone() }]));
      const stop = ev => { if (ev.target === v.renderer?.domElement) stopPreview(); };
      preview = { saved, entry: e, stop }; addEventListener('pointerdown', stop, true);
    } else for (const [n, s] of preview.saved) { n.position.copy(s.position); n.quaternion.copy(s.quaternion); n.scale.copy(s.scale); n.updateMatrix(); n.updateMatrixWorld(true); }
    for (const n of list) n.updateWorldMatrix(true, true);
    const box = new THREE.Box3(); for (const n of list) box.expandByObject(n);
    const pivot = hingePoint(THREE, list, e.hinge, box); if (!pivot) return;
    const axis = new THREE.Vector3(e.axis === 'x' ? 1 : 0, e.axis === 'y' ? 1 : 0, e.axis === 'z' ? 1 : 0);
    const turn = new THREE.Matrix4().makeTranslation(pivot.x, pivot.y, pivot.z).multiply(new THREE.Matrix4().makeRotationAxis(axis, THREE.MathUtils.degToRad(e.angle))).multiply(new THREE.Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z));
    for (const n of list) {
      const world = turn.clone().multiply(n.matrixWorld);
      n.parent?.updateWorldMatrix(true, false);
      const local = n.parent ? n.parent.matrixWorld.clone().invert().multiply(world) : world;
      local.decompose(n.position, n.quaternion, n.scale); n.updateMatrix(); n.updateMatrixWorld(true);
    }
    invalidate();
    const b = host.querySelector('[data-preview]'); if (b) { b.setAttribute('aria-pressed', 'true'); b.textContent = 'Close again'; }
  };

  // ---- marks in the 3D view for the chosen group: hinge, seat places, light points, the switch
  const clearMarks = () => {
    if (!marks) return;
    marks.removeFromParent();
    marks.traverse(m => { if (m.isMesh || m.isLine) { m.geometry.dispose(); [].concat(m.material).forEach(x => x.dispose()); } });
    marks = null; invalidate();
  };
  const tone = (name, fallback) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
  const marksFor = e => {
    clearMarks();
    const v = view(); if (!v?.scene || !e || host.hidden) return;
    const list = own(e), group = new THREE.Group(); group.name = 'Interior marks'; group.userData.interiorMark = true;
    const mat = c => new THREE.MeshBasicMaterial({ color: c, depthTest: false, transparent: true, opacity: 0.92, toneMapped: false });
    const dot = (p, c, r) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 10), mat(c)); m.position.copy(p); m.renderOrder = 999; m.userData.interiorMark = true; group.add(m); return m; };
    const line = (a, b, c) => { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), new THREE.LineBasicMaterial({ color: c, depthTest: false, transparent: true, toneMapped: false })); l.renderOrder = 999; l.userData.interiorMark = true; group.add(l); };
    const box = new THREE.Box3(); for (const n of list) { n.updateWorldMatrix(true, true); box.expandByObject(n); }
    const size = box.isEmpty() ? 1 : Math.max(0.2, box.getSize(new THREE.Vector3()).length());
    if (tab === 'doors' && list.length) {
      const amber = tone('--amber', '#E0A33D'), p = hingePoint(THREE, list, e.hinge, box);
      if (p) {
        const axis = new THREE.Vector3(e.axis === 'x' ? 1 : 0, e.axis === 'y' ? 1 : 0, e.axis === 'z' ? 1 : 0), half = box.getSize(new THREE.Vector3())[e.axis] * 0.6 || size * 0.5;
        dot(p, amber, size * 0.02); line(p.clone().addScaledVector(axis, -half), p.clone().addScaledVector(axis, half), amber);
      }
    } else if (tab === 'seats' && list.length) {
      const blue = tone('--blue-ink', '#8FB6F2'), lay = seatLayout(THREE, list, e, 1, v.camera?.position);
      for (const s of lay?.spots || []) { dot(s.seat, blue, size * 0.018); dot(s.eye, blue, size * 0.012); line(s.eye, s.eye.clone().addScaledVector(lay.facing, size * 0.18), blue); }
    } else if (tab === 'lights') {
      const warm = e.colour || '#ffd9a8';
      if (e.source !== 'glow' && list.length) for (const p of e.source === 'one' ? [box.getCenter(new THREE.Vector3())] : list.map(n => new THREE.Box3().setFromObject(n).getCenter(new THREE.Vector3()))) dot(p, warm, size * 0.015);
      const wall = e.control === 'switch' ? switchWorld(THREE, v.scene, e.switch) : null;
      if (wall) { const sw = placeSwitch(THREE, switchModel(THREE, e.switch), wall.position, wall.normal, 1); sw.traverse(m => { m.userData.interiorMark = true; }); group.add(sw); }
    }
    if (!group.children.length) return;
    v.scene.add(group); marks = group; invalidate();
  };

  // ---- open, save, close
  const load = d => {
    doc = d; cfg = d.interior ? clone(d.interior) : blankSetup();
    cfg.keys = { ...DEFAULT_KEYS, ...(cfg.keys || {}) }; for (const k of KINDS) cfg[k] = Array.isArray(cfg[k]) ? cfg[k] : [];
    chosen = {}; setDirty(false);
    $('[data-scene]').textContent = d.name || 'Imported scene';
  };
  const save = async () => {
    const api = window.rtaSceneAPI, live = api?.current;
    if (saving) return false;
    if (!live || live.id !== doc?.id) { status('Another scene is open now. Reopen this window from that scene.', true); return false; }
    stopListening(); stopPlacing();
    saving = true; $('[data-save]').disabled = true; status('Saving…');
    try {
      const res = await sceneRequest('/api/imported-scenes/' + encodeURIComponent(live.id) + '/interior', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision: live.revision, interior: cfg }) });
      live.revision = res.revision; live.interior = res.interior; doc = live;
      const keep = { ...chosen }; cfg = clone(res.interior); chosen = keep; setDirty(false);
      window.__rtaUndo?.clearTag?.('interior-editor');
      view()?.setInterior?.(res.interior);
      renderList(); renderProps();
      const n = KINDS.reduce((s, k) => s + cfg[k].length, 0);
      status('Saved ' + n + ' group' + (n === 1 ? '' : 's') + '. Walk into a unit to try them.');
      return true;
    } catch (err) { status('Not saved: ' + err.message, true); return false; }
    finally { saving = false; $('[data-save]').disabled = false; }
  };
  const close = () => {
    stopPreview(); stopPlacing(); stopListening(); clearMarks();
    $('[data-ask]').hidden = true; host.hidden = true; clearInterval(poll); poll = 0;
    window.__rtaUndo?.clearTag?.('interior-editor');
  };
  const askClose = () => {
    if (!dirty) return close();
    $('[data-ask]').hidden = false; status('');
    $('[data-ask-save]').focus();
  };
  $('[data-save]').addEventListener('click', save);
  $('[data-close]').addEventListener('click', askClose);
  $('[data-ask-save]').addEventListener('click', async () => { if (await save()) close(); });
  $('[data-ask-discard]').addEventListener('click', () => { setDirty(false); close(); });
  $('[data-ask-cancel]').addEventListener('click', () => { $('[data-ask]').hidden = true; });

  // names and counts follow the scene (objects renamed, deleted or added while the window is open)
  let seen = '';
  const watch = () => {
    const live = window.rtaSceneAPI?.current; if (host.hidden) return;
    if (live && doc && live.id !== doc.id) {
      if (!dirty) { load(live); setTab(tab); status('Showing the interior of “' + (live.name || 'the open scene') + '”.'); }
      else status('Another scene is open now. Save or discard these changes first.', true);
      return;
    }
    const sig = (live?.layers || []).map(l => l.id + ':' + l.name + ':' + l.role).join('|');
    if (sig !== seen) { seen = sig; if (tab !== 'keys') { renderList(); updateItem(); } else loose(); }
  };

  return {
    open(d) {
      if (host.hidden || !doc || doc.id !== d.id) { if (!dirty || doc?.id !== d.id) load(d); }
      host.hidden = false; $('[data-ask]').hidden = true;
      const first = KINDS.find(k => entries(k).length) || 'lights';
      setTab(host.dataset.opened ? tab : first); host.dataset.opened = '1';
      seen = ''; clearInterval(poll); poll = setInterval(watch, 1000);
      const free = layers().filter(l => l.role === 'interior').length;
      status(free ? 'Choose a kind, then add groups of objects to it.' : 'Import objects as Interior, or add any scene object to a group.');
      host.querySelector('.ie-tab[aria-selected=true]')?.focus({ preventScroll: true });
    },
    close: askClose,
    save,
    get dirty() { return dirty; },
    get setup() { return cfg; },
    el: host,
  };
}
