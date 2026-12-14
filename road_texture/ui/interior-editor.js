// Interior window: what the interior objects of the open imported scene do while walking inside a
// unit. Objects: the interior objects as a tree (a group from the file opens to its objects) with a
// 3D view beside it; each row's drop-down says what it is (a light, door, movable object or seat, in a
// new or an existing group), and that kind's tab follows at once. Four kinds, each a list of groups
// (layers) on the left and the chosen group's settings on the right: Lights (on/off with a key while looking at them, or a wall switch), Doors (turn about a
// hinge), Movable (pick up, put down on a free surface) and Seats (chair, sofa, bed); a Keys page holds
// the default keys. Saved with the scene (POST /api/imported-scenes/{id}/interior, app/interior.py);
// the walk itself is interior-runtime.js, in the 3D tab and the exported page alike.
import * as THREE from 'three';
import { sceneRequest } from './imported-scene-api.js';
import { KINDS, DEFAULT_KEYS, keyLabel, newEntry, nodesById, nodeOf, seatLayout, hingePoint, switchModel, placeSwitch, switchWorld, switchLocal } from './interior-runtime.js';

const KEY_RE = /^(Key[A-Z]|Digit[0-9]|Numpad[0-9]|F[1-9]|F1[0-2]|Space|Enter|Tab|Backquote|Minus|Equal|BracketLeft|BracketRight|Semicolon|Quote|Comma|Period|Slash|Backslash|ShiftLeft|ShiftRight|ControlLeft|ControlRight|AltLeft|AltRight|ArrowUp|ArrowDown|ArrowLeft|ArrowRight)$/;
const WALK_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight']);
const INFO = {
  objects: { label: 'Objects' },
  lights: { label: 'Lights', one: 'light group', add: 'New light group', empty: 'No light groups yet', hint: 'Lamps that switch together, such as the kitchen, the bedside or the bathroom. Switch them with a key while looking at them, or with a switch on the wall.' },
  doors: { label: 'Doors', one: 'door', add: 'New door', empty: 'No doors yet', hint: 'Doors, cupboards and drawers that turn about a hinge.' },
  movables: { label: 'Movable', one: 'movable object', add: 'New movable object', empty: 'No movable objects yet', hint: 'Objects to pick up and put down on a free surface: the floor, a table, a shelf. Never in the air or in a wall.' },
  seats: { label: 'Seats', one: 'seat', add: 'New seat', empty: 'No seats yet', hint: 'Chairs, sofas and beds to sit on or lie back on.' },
};
const ICON = {
  objects: '<path d="M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5"/>',
  lights: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.6.5 1.1 1.3 1.1 2.2h5c0-.9.5-1.7 1.1-2.2A6 6 0 0 0 12 3z"/>',
  doors: '<path d="M5 21V4a1 1 0 0 1 1-1h9l4 2v16M3 21h18M14 12h.01"/>',
  movables: '<path d="M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8"/>',
  seats: '<path d="M6 11V6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v5M4 11h16v5H4zM6 16v4M18 16v4"/>',
  keys: '<rect x="2" y="6" width="20" height="13" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 15h10"/>',
};
const svg = (d, s = 15) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = v => JSON.parse(JSON.stringify(v));
const TABS = ['objects', ...KINDS, 'keys'];
const isKind = k => KINDS.includes(k);
const TINT = { lights: '#E8B04B', doors: '#D9776A', movables: '#5CC98F', seats: '#B58CFF' };   // each kind's colour in the Objects view
const blankSetup = () => ({ version: 1, keys: { ...DEFAULT_KEYS }, prompt: true, lights: [], doors: [], movables: [], seats: [] });

const STYLE = `
#interiorEditor{position:fixed;z-index:160;top:78px;left:340px;width:900px;max-width:calc(100vw - 24px);height:min(640px,calc(100vh - 100px));min-width:560px;min-height:400px;resize:both;overflow:hidden;box-sizing:border-box;display:flex;flex-direction:column;background:var(--panel,#262B30);color:var(--ink,#E4E7EA);border:1px solid var(--line,#383F46);border-radius:10px;box-shadow:0 18px 60px rgba(0,0,0,.55);font-size:13px;line-height:1.4}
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
#interiorEditor .ie-n.warn{background:color-mix(in srgb,var(--amber,#E0A33D) 22%,transparent);color:var(--amber,#E0A33D)}
#interiorEditor .ie-body.objects{grid-template-columns:minmax(0,1fr)}
#interiorEditor .ie-body.objects .ie-list{display:none}
#interiorEditor .ie-body.objects .ie-props{padding:0;overflow:hidden}
#interiorEditor .ie-ob{display:grid;grid-template-columns:minmax(300px,380px) minmax(0,1fr);height:100%}
#interiorEditor .ie-ob-side{display:flex;flex-direction:column;min-height:0;border-right:1px solid var(--line,#383F46)}
#interiorEditor .ie-ob-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;padding:10px 12px 6px}
#interiorEditor .ie-ob-add{padding:0 12px 8px}
#interiorEditor .ie-ob-add .btn{width:100%}
#interiorEditor .ie-ob-head strong{font-size:12.5px}
#interiorEditor .ie-ob-head span{font-size:11.5px;color:var(--muted,#98A0A8)}
#interiorEditor .ie-ob-head span.warn{color:var(--amber,#E0A33D)}
#interiorEditor .ie-tree{flex:1;min-height:0;overflow:auto;padding:2px 6px 8px}
#interiorEditor .ie-tr{display:grid;grid-template-columns:18px 10px minmax(0,1fr) minmax(112px,46%);align-items:center;gap:6px;min-height:32px;padding:2px 4px 2px calc(4px + var(--d,0) * 16px);border:1px solid transparent;border-radius:6px;cursor:pointer;user-select:none}
#interiorEditor .ie-tr:hover{background:var(--panel-2,#2E343A)}
#interiorEditor .ie-tr[aria-selected=true]{background:color-mix(in srgb,var(--blue,#3D7BE0) 18%,transparent);border-color:color-mix(in srgb,var(--blue,#3D7BE0) 50%,transparent)}
#interiorEditor .ie-tr:focus-visible{outline:2px solid var(--blue,#3D7BE0);outline-offset:-1px}
#interiorEditor .ie-tw{width:18px;height:18px;padding:0;margin:0;display:grid;place-items:center;border:0;border-radius:4px;background:none;color:var(--muted,#98A0A8);cursor:pointer;transition:transform .12s ease}
#interiorEditor .ie-tw:hover{color:var(--ink,#E4E7EA);background:var(--panel-2,#2E343A)}
#interiorEditor .ie-tr[aria-expanded=true] .ie-tw{transform:rotate(90deg)}
#interiorEditor .ie-dot{width:10px;height:10px;border-radius:50%;border:1.5px solid var(--faint,#6C747C)}
#interiorEditor .ie-dot.on{border-color:transparent}
#interiorEditor .ie-dot.via{opacity:.45}
#interiorEditor .ie-tn{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:12.5px}
#interiorEditor .ie-tn small{color:var(--faint,#6C747C);font-size:11px;margin-left:5px}
#interiorEditor .ie-tr select{height:26px;font-size:12px;max-width:none;width:100%}
#interiorEditor .ie-tr select.unset{color:var(--muted,#98A0A8)}
#interiorEditor .ie-ob-foot{padding:8px 12px 10px;border-top:1px solid var(--line,#383F46);font-size:11.5px;color:var(--muted,#98A0A8)}
#interiorEditor .ie-vp{position:relative;min-width:0;min-height:0;background:#15191d;overflow:hidden}
#interiorEditor .ie-vp canvas{position:absolute;inset:0;width:100%!important;height:100%!important;display:block;outline:none}
#interiorEditor .ie-vp-legend{position:absolute;left:10px;bottom:10px;display:flex;flex-wrap:wrap;gap:4px 12px;padding:6px 10px;border-radius:7px;background:rgba(15,18,22,.78);font-size:11px;color:var(--muted,#98A0A8);pointer-events:none}
#interiorEditor .ie-vp-legend i{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:5px;vertical-align:0}
#interiorEditor .ie-vp-tip{position:absolute;right:10px;top:8px;font-size:11px;color:var(--faint,#6C747C);pointer-events:none}
#interiorEditor .ie-vp-msg{position:absolute;inset:0;display:grid;place-items:center;padding:24px;text-align:center;color:var(--muted,#98A0A8);font-size:12.5px}
#interiorEditor .ie-pane{animation:ie-in .16s ease-out}
@keyframes ie-in{from{opacity:0;transform:translateY(3px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){#interiorEditor .ie-pane,#interiorEditor .ie-key.listening{animation:none}}
`;

let win = null;

export function openInteriorEditor(options = {}) {
  const api = window.rtaSceneAPI, doc = api?.current;
  if (!doc) throw new Error('Open a scene first.');
  if (!win) win = build();
  win.open(doc, options || {});
  return win;
}

function build() {
  if (!document.getElementById('interiorEditorStyle')) { const st = document.createElement('style'); st.id = 'interiorEditorStyle'; st.textContent = STYLE; document.head.append(st); }
  const host = document.createElement('section');
  host.id = 'interiorEditor'; host.hidden = true; host.setAttribute('role', 'dialog'); host.setAttribute('aria-label', 'Interior');
  host.innerHTML = `<header data-drag><div class="ie-title"><strong>Interior</strong><span data-scene></span></div><button class="btn" data-save type="button" title="Save the interior setup with the scene">Save</button><button class="ie-x" data-close type="button" aria-label="Close Interior" title="Close">×</button></header>
<nav class="ie-tabs" role="tablist" aria-label="Interior kinds">${TABS.map(k => `<button type="button" class="ie-tab" role="tab" data-tab="${k}" aria-selected="false">${svg(ICON[k])}<span>${k === 'keys' ? 'Keys' : INFO[k].label}</span>${k === 'keys' ? '' : '<span class="ie-n" data-n></span>'}</button>`).join('')}</nav>
<div class="ie-body"><aside class="ie-list"><div class="ie-items" data-items role="listbox" aria-label="Groups"></div><div class="ie-loose" data-loose hidden></div><button class="btn secondary ie-new" data-new type="button"></button></aside><div class="ie-props" data-props role="tabpanel"></div></div>
<footer><span data-status role="status"></span><div class="ie-ask" data-ask hidden><span>Save the changes?</span><button class="btn" type="button" data-ask-save>Save</button><button class="btn secondary" type="button" data-ask-discard>Discard</button><button class="btn secondary" type="button" data-ask-cancel>Cancel</button></div></footer>`;
  document.body.append(host);
  const $ = s => host.querySelector(s);

  let doc = null, cfg = blankSetup(), tab = 'objects', chosen = {}, dirty = false, saving = false;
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
  const current = () => !isKind(tab) ? null : entries(tab).find(e => e.id === chosen[tab]) || null;
  // an object inside a layer is named "<layer id>/<name>/<name>" (nodeOf in interior-runtime.js)
  const refLayer = ref => String(ref).split('/')[0];
  const refName = ref => { const s = String(ref), at = s.indexOf('/'), n = layerName(at < 0 ? s : s.slice(0, at)); return n == null ? null : at < 0 ? n : n + ' › ' + s.slice(at + 1).split('/').join(' › '); };
  // the scene's layer objects by id (looked up again at most twice a second: sliders ask on every move)
  let nodeCache = null, nodeAt = 0;
  const nodes = () => { const v = view(); if (!v?.scene) return new Map(); const t = performance.now(); if (!nodeCache || t - nodeAt > 500 || nodeCache.scene !== v.scene) { nodeCache = { scene: v.scene, map: nodesById(v.scene) }; nodeAt = t; } return nodeCache.map; };
  const own = entry => { const map = nodes(); return (entry?.objects || []).map(id => nodeOf(map, id)).filter(n => n?.parent); };
  const invalidate = () => view()?.invalidate?.();

  const setDirty = (on = true) => {
    dirty = on; const b = $('[data-save]');
    b.textContent = on ? 'Save *' : 'Save'; b.classList.toggle('dirty', on);
    b.title = on ? 'Unsaved changes: save the interior setup with the scene' : 'Saved';
  };
  const guard = e => { if (dirty && !host.hidden) { e.preventDefault(); e.returnValue = ''; } };
  addEventListener('beforeunload', guard);

  // ---- tabs and the group list
  // interior layers with nothing set (neither the layer nor any object inside it)
  const freeLayers = () => {
    const used = new Set(KINDS.flatMap(k => entries(k).flatMap(e => (e.objects || []).map(refLayer))));
    return layers().filter(l => l.role === 'interior' && !used.has(l.id));
  };
  const counts = () => {
    for (const k of KINDS) { const n = host.querySelector(`[data-tab="${k}"] [data-n]`); if (n) n.textContent = entries(k).length; }
    const n = host.querySelector('[data-tab="objects"] [data-n]'), free = freeLayers().length;
    if (n) { n.textContent = free ? free + ' not set' : layers().filter(l => l.role === 'interior').length; n.classList.toggle('warn', !!free); }
  };
  const loose = () => {
    const free = freeLayers();
    const box = $('[data-loose]'); box.hidden = !free.length || !isKind(tab);
    box.innerHTML = free.length ? `<span>${free.length} interior object${free.length === 1 ? ' is' : 's are'} not set yet</span><span><button type="button" class="ie-link" data-to-objects>Objects</button> · <button type="button" class="ie-link" data-select-loose>Select</button></span>` : '';
    box.querySelector('[data-to-objects]')?.addEventListener('click', () => setTab('objects'));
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
    $('[data-new]').textContent = isKind(tab) ? '+ ' + INFO[tab].add : '';
    if (!isKind(tab)) return;
    for (const e of entries(tab)) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'ie-item' + (e.enabled === false ? ' off' : '');
      b.setAttribute('role', 'option'); b.setAttribute('aria-selected', String(e.id === chosen[tab])); b.dataset.id = e.id;
      const missing = (e.objects || []).filter(id => !refName(id)).length;
      const usesSwitch = tab === 'lights' && e.control === 'switch';
      b.innerHTML = `<span><b>${esc(e.name)}</b><small class="${(!e.objects?.length && !usesSwitch) || missing ? 'warn' : ''}">${esc(!e.objects?.length && !usesSwitch ? 'No objects yet' : missing ? missing + ' object(s) missing' : summary(tab, e))}</small></span><kbd title="Key">${esc(keyLabel(e.key))}</kbd>`;
      b.addEventListener('click', () => choose(e.id));
      box.append(b);
    }
  };
  const updateItem = () => {
    const e = current(); if (!e) return;
    const b = host.querySelector(`.ie-item[data-id="${CSS.escape(e.id)}"]`); if (!b) return renderList();
    const usesSwitch = tab === 'lights' && e.control === 'switch', missing = (e.objects || []).filter(id => !refName(id)).length;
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
    $('.ie-body').classList.toggle('keys', k === 'keys'); $('.ie-body').classList.toggle('objects', k === 'objects');
    if (isKind(k) && !entries(k).some(e => e.id === chosen[k])) chosen[k] = entries(k)[0]?.id || null;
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
    if (!isKind(tab)) return;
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
    const items = (e.objects || []).map(id => { const n = refName(id); return `<div class="ie-obj${n ? '' : ' gone'}"><span title="${esc(n || 'This object is no longer in the scene')}">${esc(n || 'Missing object')}</span><button type="button" data-remove="${esc(id)}" aria-label="Remove ${esc(n || 'missing object')}" title="Remove from this group">×</button></div>`; }).join('');
    return `<div class="ie-objs">${items || '<p class="ie-note">No objects yet. Select them in the 3D view or the Scene layers window.</p>'}</div><div class="ie-btns"><button type="button" class="btn secondary" data-add>Add selected objects</button><button type="button" class="btn secondary" data-select ${e.objects?.length ? '' : 'disabled'}>Select in 3D view</button></div>`;
  };

  const renderProps = () => {
    const box = $('[data-props]');
    if (tab === 'keys') { box.innerHTML = keysHTML(); wire(box, null); return; }
    if (tab === 'objects') { objectsPage(box); marksFor(null); return; }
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
      const ids = [...new Set((e.objects || []).filter(refName).map(refLayer))]; window.rtaSceneAPI?.selectIds?.(ids);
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

  // ---- Objects: the interior objects as a tree, what each one is, and a 3D view of them
  let treeOpen = new Map(), treeSel = new Set(), vp = null, vpStale = true, vpBuilding = null;
  const kindOf = ref => { for (const k of KINDS) { const e = entries(k).find(x => (x.objects || []).includes(ref)); if (e) return { kind: k, entry: e }; } return null; };
  // the rows: each interior layer, and the named objects inside it (a node without a name passes its
  // children up; a layer that holds one object only shows no children)
  // a mesh with several materials comes from the file as a group of meshes, one per material, named
  // Name, Name_1, Name_2… with no place of their own (three's glTF loader): one object, so its parts get
  // no rows, unless a part was given a kind before
  const isPart = c => c.isMesh && !c.children.length && c.position.lengthSq() < 1e-12 && Math.abs(c.quaternion.w) > 1 - 1e-9 && Math.abs(c.scale.x - 1) + Math.abs(c.scale.y - 1) + Math.abs(c.scale.z - 1) < 1e-9;
  const materialParts = (node, base) => {
    const ch = node.children.filter(c => !c.userData?.interiorMark && !c.userData?.rtaOverlay && !c.userData?.road_object);
    if (ch.length < 2 || !ch.every(isPart)) return false;
    const stem = String(ch[0].name || '').replace(/_\d+$/, '');
    if (!stem || ch.some(c => String(c.name || '').replace(/_\d+$/, '') !== stem)) return false;
    if (new Set(ch.map(c => c.material)).size !== ch.length) return false;
    return !ch.some(c => kindOf(base + '/' + c.name));
  };
  const treeRows = () => {
    const map = nodes(), rows = [];
    const kidsOf = (node, base, depth) => {
      const out = [];
      if (materialParts(node, base)) return out;
      for (const c of node.children) {
        if (c.userData?.interiorMark || c.userData?.rtaOverlay || c.userData?.road_object) continue;
        if (!c.name) { out.push(...kidsOf(c, base, depth)); continue; }
        const ref = base + '/' + c.name;
        out.push({ ref, name: c.name, node: c, depth, kids: kidsOf(c, ref, depth + 1) });
      }
      return out;
    };
    for (const l of layers().filter(x => x.role === 'interior')) {
      const node = map.get(l.id) || null;
      let kids = node ? kidsOf(node, l.id, 1) : [];
      while (kids.length === 1 && kids[0].kids.length > 1) kids = kids[0].kids.map(function lift(r) { return { ...r, depth: r.depth - 1, kids: r.kids.map(lift) }; });
      if (kids.length === 1 && !kids[0].kids.length) kids = [];
      rows.push({ ref: l.id, name: l.name || 'Object', node, depth: 0, kids, layer: true });
    }
    return rows;
  };
  const flat = (rows, out = []) => { for (const r of rows) { out.push(r); if (r.kids.length && treeOpen.get(r.ref) !== false) flat(r.kids, out); } return out; };
  const ancestorKind = ref => { const p = String(ref).split('/'); for (let i = p.length - 1; i > 0; i--) { const at = kindOf(p.slice(0, i).join('/')); if (at) return at; } return null; };
  const kindSelect = (r, at) => {
    let html = `<option value="">${at || !ancestorKind(r.ref) ? 'Not set' : 'Same as its group'}</option>`;
    for (const k of KINDS) {
      html += `<optgroup label="${INFO[k].label}">` + entries(k).map(e => `<option value="${k}:${esc(e.id)}"${at?.entry === e ? ' selected' : ''}>${esc(e.name)}</option>`).join('') + `<option value="${k}:new">+ ${esc(INFO[k].add)}</option></optgroup>`;
    }
    return `<select data-kind-for="${esc(r.ref)}" class="${at ? '' : 'unset'}" data-no-undo aria-label="What “${esc(r.name)}” is">${html}</select>`;
  };
  const rowHTML = r => {
    const at = kindOf(r.ref), via = at ? null : ancestorKind(r.ref), tint = TINT[(at || via)?.kind];
    const open = r.kids.length ? treeOpen.get(r.ref) !== false : null;
    const note = r.layer && r.kids.length ? `<small>${r.kids.length}</small>` : '';
    return `<div class="ie-tr" role="treeitem" tabindex="0" data-ref="${esc(r.ref)}" aria-level="${r.depth + 1}" aria-selected="${treeSel.has(r.ref)}"${open == null ? '' : ` aria-expanded="${open}"`} style="--d:${r.depth}">`
      + (r.kids.length ? `<button type="button" class="ie-tw" data-twist tabindex="-1" aria-label="${open ? 'Close' : 'Open'} ${esc(r.name)}">${svg('<path d="M9 6l6 6-6 6"/>', 13)}</button>` : '<span></span>')
      + `<span class="ie-dot${tint ? ' on' : ''}${via ? ' via' : ''}" style="${tint ? 'background:' + tint : ''}" title="${esc(at ? INFO[at.kind].one + ': ' + at.entry.name : via ? 'With its group: ' + via.entry.name : 'Not set')}"></span>`
      + `<span class="ie-tn" title="${esc(r.name)}">${esc(r.name)}${note}</span>${kindSelect(r, at)}</div>`;
  };
  const objectsPage = box => {
    const rows = treeRows(), list = flat(rows), free = freeLayers().length;
    let side = box.querySelector('.ie-ob');
    if (!side) {
      box.innerHTML = `<div class="ie-ob"><div class="ie-ob-side"><div class="ie-ob-head"><strong>Interior objects</strong><span data-ob-count></span></div><div class="ie-ob-add"><button type="button" class="btn secondary" data-ob-add>+ Add selected objects</button></div><div class="ie-tree" role="tree" aria-label="Interior objects" aria-multiselectable="true" data-tree></div>`
        + `<p class="ie-ob-foot">Choose what each object is. A group from the file opens to its objects; give the group one kind, or each object its own. Ctrl or Shift click picks several rows: the drop-down then sets them all.</p></div>`
        + `<div class="ie-vp" data-vp><div class="ie-vp-msg" data-vp-msg>Loading the 3D view…</div><span class="ie-vp-tip">Drag to turn · wheel to zoom · click an object</span><div class="ie-vp-legend">${KINDS.map(k => `<span><i style="background:${TINT[k]}"></i>${INFO[k].label}</span>`).join('')}<span><i style="border:1.5px solid #6C747C"></i>Not set</span></div></div></div>`;
      side = box.querySelector('.ie-ob');
      wireTree(box);
      box.querySelector('[data-ob-add]').addEventListener('click', addToInterior);
    }
    const c = box.querySelector('[data-ob-count]');
    c.textContent = !rows.length ? '' : free ? free + ' of ' + rows.length + ' not set' : 'All ' + rows.length + ' set'; c.classList.toggle('warn', !!free);
    const tree = box.querySelector('[data-tree]');
    const focused = document.activeElement?.closest?.('.ie-tr')?.dataset.ref;
    tree.innerHTML = rows.length ? list.map(rowHTML).join('') : `<div class="ie-empty"><strong>No interior objects</strong><p>Import objects as Interior, or select objects in the 3D view and press Add selected objects.</p></div>`;
    if (focused) tree.querySelector(`.ie-tr[data-ref="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
    showViewport(box.querySelector('[data-vp]'), rows);
    syncAdd(box);
  };
  // scene objects selected in the 3D view or Scene layers that are not in the interior yet: the button
  // makes them interior objects (their type in Scene layers), so they get a row here
  const outside = () => picked().filter(id => layers().find(l => l.id === id)?.role !== 'interior');
  const syncAdd = box => {
    const b = box?.querySelector?.('[data-ob-add]'); if (!b || b.dataset.busy) return;
    const n = outside().length;
    b.textContent = n ? '+ Add ' + n + ' selected object' + (n === 1 ? '' : 's') : '+ Add selected objects';
    b.title = n ? 'Make the objects selected in the 3D view part of this interior' : 'Select objects in the 3D view or the Scene layers window first';
  };
  const addToInterior = async () => {
    const api = window.rtaSceneAPI, box = $('[data-props]'), b = box?.querySelector('[data-ob-add]');
    const ids = picked(), fresh = outside();
    if (!ids.length) { status('Select objects in the 3D view (or the Scene layers window) first, then press Add selected objects.', true); return; }
    if (!fresh.length) { status((ids.length === 1 ? '“' + layerName(ids[0]) + '” is' : 'The selected objects are') + ' in the interior already.'); return; }
    if (!api?.changeSelectedType || !api.selectIds) { status('Open the scene in the 3D tab first.', true); return; }
    if (b) { b.disabled = true; b.dataset.busy = '1'; b.textContent = 'Adding…'; }
    try {
      api.selectIds(fresh);
      const r = await api.changeSelectedType('interior');
      vpStale = true;
      if (tab === 'objects') objectsPage($('[data-props]'));
      status(r?.count ? 'Added ' + r.count + ' object' + (r.count === 1 ? '' : 's') + ' to the interior. Choose in each row what ' + (r.count === 1 ? 'it is.' : 'they are.') : 'Nothing was added.');
    } catch (err) { status('Could not add the objects: ' + (err?.message || err), true); }
    finally { if (b) { b.disabled = false; delete b.dataset.busy; } syncAdd($('[data-props]')); }
  };
  const selectRows = (ref, add, range, toggle) => {
    const order = [...host.querySelectorAll('.ie-tr')].map(r => r.dataset.ref);
    if (range && treeSel.size) {
      const last = [...treeSel].pop(), a = order.indexOf(last), b = order.indexOf(ref);
      if (a >= 0 && b >= 0) for (let i = Math.min(a, b); i <= Math.max(a, b); i++) treeSel.add(order[i]);
    } else if (add) { if (treeSel.has(ref)) treeSel.delete(ref); else treeSel.add(ref); }
    else treeSel = ref == null || (toggle && treeSel.size === 1 && treeSel.has(ref)) ? new Set() : new Set([ref]);
    for (const r of host.querySelectorAll('.ie-tr')) r.setAttribute('aria-selected', String(treeSel.has(r.dataset.ref)));
    vp?.paint();
  };
  // set what the objects are: out of the group they were in (of the kind shown), into the chosen one
  const assign = (refs, value) => {
    const before = KINDS.map(k => clone(entries(k)));
    let kind = null, target = null;
    if (value) {
      kind = value.slice(0, value.indexOf(':')); const id = value.slice(kind.length + 1);
      target = id === 'new' ? null : entries(kind).find(e => e.id === id) || null;
      if (!target) {
        target = newEntry(kind, entries(kind).length, cfg.keys);
        if (refs.length === 1) target.name = (String(refs[0]).includes('/') ? String(refs[0]).split('/').pop() : layerName(refs[0]) || target.name).slice(0, 80);
        entries(kind).push(target); chosen[kind] = target.id;
      }
    }
    for (const ref of refs) {
      const at = kindOf(ref);
      if (at && at.entry !== target) at.entry.objects = at.entry.objects.filter(x => x !== ref);
      if (!target) continue;
      for (const other of entries(kind)) if (other !== target) other.objects = (other.objects || []).filter(x => x !== ref);
      if (!target.objects.includes(ref)) target.objects.push(ref);
    }
    setDirty(); counts();
    window.__rtaUndo?.push?.(() => { KINDS.forEach((k, i) => { cfg[k] = before[i]; }); setDirty(); counts(); if (tab === 'objects') objectsPage($('[data-props]')); else { renderList(); renderProps(); } }, { tag: 'interior-editor', label: 'What the object is' });
    objectsPage($('[data-props]'));
    const what = refs.length === 1 ? '“' + (refName(refs[0]) || 'The object') + '”' : refs.length + ' objects';
    status(target ? what + (refs.length === 1 ? ' is' : ' are') + ' in ' + INFO[kind].one + ' “' + target.name + '”. Its settings are in the ' + INFO[kind].label + ' tab.' : what + (refs.length === 1 ? ' is' : ' are') + ' not set now.');
  };
  const wireTree = box => {
    const tree = box.querySelector('[data-tree]');
    tree.addEventListener('click', ev => {
      const row = ev.target.closest('.ie-tr');
      if (!row) { if (!ev.ctrlKey && !ev.metaKey && !ev.shiftKey && treeSel.size) selectRows(null, false, false, true); return; }   // an empty place: nothing chosen
      if (ev.target.closest('select')) return;
      if (ev.target.closest('[data-twist]')) { treeOpen.set(row.dataset.ref, row.getAttribute('aria-expanded') !== 'true'); objectsPage(box); return; }
      if (ev.detail > 1) return;                                     // the second click of a double click (it frames the row)
      selectRows(row.dataset.ref, ev.ctrlKey || ev.metaKey, ev.shiftKey, true);   // a click on the only chosen row unchooses it
    });
    tree.addEventListener('dblclick', ev => { const row = ev.target.closest('.ie-tr'); if (row && !ev.target.closest('select,[data-twist]')) vp?.frame([row.dataset.ref]); });
    tree.addEventListener('keydown', ev => {
      const row = ev.target.closest('.ie-tr'); if (!row || ev.target !== row) return;
      const all = [...tree.querySelectorAll('.ie-tr')], i = all.indexOf(row);
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') all[i + (ev.key === 'ArrowDown' ? 1 : -1)]?.focus();
      else if ((ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') && row.hasAttribute('aria-expanded')) { treeOpen.set(row.dataset.ref, ev.key === 'ArrowRight'); objectsPage(box); }
      else if (ev.key === 'Enter' || ev.key === ' ') selectRows(row.dataset.ref, ev.ctrlKey || ev.metaKey, ev.shiftKey);
      else return;
      ev.preventDefault(); ev.stopPropagation();   // the tree's keys, not the app's shortcuts
    });
    tree.addEventListener('change', ev => {
      const sel = ev.target.closest('select[data-kind-for]'); if (!sel) return;
      const ref = sel.dataset.kindFor;
      assign(treeSel.has(ref) && treeSel.size > 1 ? [...treeSel] : [ref], sel.value);
    });
  };

  // the 3D view: copies of the interior objects (their geometry, simple materials of their colour and
  // picture) in a small renderer of its own, drawn only when something changes
  const dropViewport = () => {
    if (!vp) return;
    vp.observer.disconnect(); vp.controls.dispose(); vp.canvas.remove();
    vp.root.traverse(m => { if (m.isMesh) [].concat(m.material).forEach(x => x.dispose()); });
    if (vp.grid) { vp.grid.geometry.dispose(); vp.grid.material.dispose(); } vp.renderer.dispose(); vp.renderer.forceContextLoss?.();
    vp = null; vpStale = true;
  };
  const showViewport = (el, rows) => {
    if (!el) return;
    const msg = el.querySelector('[data-vp-msg]');
    if (!rows.length) { if (vp) el.prepend(vp.canvas); msg.hidden = false; msg.textContent = 'No interior objects to show.'; return; }
    if (!nodes().size) { msg.hidden = false; msg.textContent = 'Open the 3D tab to see the objects here.'; return; }
    const ready = () => { if (!vp) return; if (vp.canvas.parentElement !== el) el.prepend(vp.canvas); if (vpStale) { vp.build(rows); vpStale = false; vp.fit(); } else vp.rows(rows); msg.hidden = true; vp.resize(); };
    if (vp) return ready();
    if (!vpBuilding) vpBuilding = import('three/addons/controls/OrbitControls.js').then(({ OrbitControls }) => { vp = makeViewport(OrbitControls); }).catch(err => { msg.textContent = 'The 3D view could not start: ' + err.message; }).finally(() => { vpBuilding = null; });
    vpBuilding?.then(() => { const live = host.querySelector('[data-vp]'); if (vp && live && tab === 'objects' && !host.hidden) showViewport(live, treeRows()); });
  };
  const makeViewport = OrbitControls => {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1)); renderer.setClearColor('#15191d');
    const canvas = renderer.domElement; canvas.tabIndex = 0; canvas.setAttribute('aria-label', '3D view of the interior objects');
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(45, 1, 0.01, 2000);
    scene.add(new THREE.HemisphereLight('#ffffff', '#3a4048', 0.75)); const sun = new THREE.DirectionalLight('#ffffff', 1.1); sun.position.set(0.4, 1, 0.6); camera.add(sun); scene.add(camera);
    const root = new THREE.Group(); scene.add(root);
    const controls = new OrbitControls(camera, canvas); controls.enableDamping = false; controls.screenSpacePanning = true;
    let copies = [], byRef = new Map(), grid = null, frame = 0;
    const all = new THREE.Sphere(new THREE.Vector3(), 1);
    // near and far from where the camera is now: everything (objects and grid) fits at any zoom
    const planes = () => {
      const d = camera.position.distanceTo(all.center), t = camera.position.distanceTo(controls.target);
      const far = Math.max(d + all.radius * 1.2, t * 2, 1), near = THREE.MathUtils.clamp(t / 200, 0.001, far / 1000);
      if (camera.near !== near || camera.far !== far) { camera.near = near; camera.far = far; camera.updateProjectionMatrix(); }
    };
    const draw = () => { if (frame) return; frame = requestAnimationFrame(() => { frame = 0; planes(); renderer.render(scene, camera); }); };
    controls.addEventListener('change', draw);
    const look = src => {
      const one = s => {
        const m = new THREE.MeshStandardMaterial({ color: s?.color?.isColor ? s.color.clone() : new THREE.Color('#c4cad1'), roughness: 0.8, metalness: 0, side: s?.side ?? THREE.FrontSide, transparent: !!s?.transparent, opacity: s?.opacity ?? 1, alphaTest: s?.alphaTest || 0, vertexColors: !!s?.vertexColors });
        const map = s?.map; if (map?.isTexture && !map.isRenderTargetTexture && !map.isCompressedTexture && !map.isDataTexture && map.image?.width > 0) m.map = map;
        m.userData.base = m.color.clone(); return m;
      };
      return Array.isArray(src) ? src.map(one) : one(src);
    };
    // each row's copies: a mesh counts for its own row and every row above it
    const build = rows => {
      root.traverse(m => { if (m.isMesh) [].concat(m.material).forEach(x => x.dispose()); });
      root.clear(); copies = []; byRef = new Map();
      const rowOf = new Map(); const walk = r => { if (r.node) rowOf.set(r.node, r.ref); r.kids.forEach(walk); }; rows.forEach(walk);
      for (const r of rows) {
        if (!r.node) continue;
        r.node.updateWorldMatrix(true, true);
        r.node.traverse(m => {
          if (!m.isMesh || m.userData?.interiorMark || m.userData?.rtaOverlay) return;
          for (let p = m; p && p !== r.node.parent; p = p.parent) if (p.visible === false) return;
          const c = m.isInstancedMesh ? new THREE.InstancedMesh(m.geometry, look(m.material), m.count) : new THREE.Mesh(m.geometry, look(m.material));
          if (m.isInstancedMesh) c.instanceMatrix = m.instanceMatrix;
          c.matrixAutoUpdate = false; c.matrix.copy(m.matrixWorld); c.matrixWorldNeedsUpdate = true;
          const refs = []; for (let p = m; p && p !== r.node.parent; p = p.parent) if (rowOf.has(p)) refs.push(rowOf.get(p));
          c.userData.refs = refs; root.add(c); copies.push(c);
          for (const ref of refs) { if (!byRef.has(ref)) byRef.set(ref, []); byRef.get(ref).push(c); }
        });
      }
      const box = new THREE.Box3(); for (const c of copies) box.expandByObject(c);
      if (grid) { grid.removeFromParent(); grid.geometry.dispose(); grid.material.dispose(); grid = null; }
      if (!box.isEmpty()) { const s = box.getSize(new THREE.Vector3()), size = Math.max(1, Math.ceil(Math.max(s.x, s.z) * 1.4)); grid = new THREE.GridHelper(size, Math.min(60, size * 2), '#3a4048', '#2a2f35'); grid.position.set((box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2); scene.add(grid); box.expandByObject(grid); }
      if (box.isEmpty()) all.set(new THREE.Vector3(), 1); else box.getBoundingSphere(all);
      api.paint();
    };
    const fitTo = list => {
      const box = new THREE.Box3(); for (const c of list) box.expandByObject(c);
      if (box.isEmpty()) return;
      const centre = box.getCenter(new THREE.Vector3()), r = Math.max(0.3, box.getSize(new THREE.Vector3()).length() / 2);
      const dir = camera.position.clone().sub(controls.target); if (dir.lengthSq() < 1e-6 || !list.length) dir.set(1, 0.8, 1.2);
      dir.normalize(); if (dir.y < 0.25) { dir.y = 0.25; dir.normalize(); }
      controls.target.copy(centre); camera.position.copy(centre).addScaledVector(dir, r / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.05);
      controls.update(); draw();
    };
    const api = {
      canvas,
      build,
      rows: () => api.paint(),
      fit: () => fitTo(copies),
      frame: refs => fitTo(refs.flatMap(ref => byRef.get(ref) || [])),
      // the kind's colour on what is set (from the object itself or its group), blue on the chosen rows
      paint: () => {
        const blue = new THREE.Color('#3D7BE0');
        for (const c of copies) {
          let at = null, hot = false;
          for (const ref of c.userData.refs) { hot ||= treeSel.has(ref); at ||= kindOf(ref); }
          for (const m of [].concat(c.material)) {
            m.color.copy(m.userData.base); if (at) m.color.lerp(new THREE.Color(TINT[at.kind]), 0.7);
            if (hot) { m.color.lerp(blue, 0.55); m.emissive.copy(blue); m.emissiveIntensity = 0.35; } else m.emissive.set(0x000000);
          }
        }
        draw();
      },
      resize: () => { const el = canvas.parentElement; if (!el) return; const w = el.clientWidth, h = el.clientHeight; if (w < 2 || h < 2) return; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); draw(); },
      observer: new ResizeObserver(() => api.resize()),
      controls, renderer, root, get grid() { return grid; },
    };
    api.observer.observe(host);
    // a click (not a drag) picks the object under it: its own row, else its group's
    let down = null; const ray = new THREE.Raycaster();
    canvas.addEventListener('pointerdown', ev => { down = { x: ev.clientX, y: ev.clientY }; });
    canvas.addEventListener('pointerup', ev => {
      if (!down || Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 4) { down = null; return; }
      down = null; const r = canvas.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), camera);
      const hit = ray.intersectObjects(copies, false)[0], ref = hit?.object.userData.refs[0];
      if (!ref) { if (!ev.ctrlKey && !ev.metaKey && !ev.shiftKey && treeSel.size) selectRows(null, false, false, true); return; }   // empty place: nothing chosen
      // show the row: open the groups above it
      const parts = ref.split('/'); let opened = false;
      for (let i = 1; i < parts.length; i++) { const up = parts.slice(0, i).join('/'); if (treeOpen.get(up) === false) { treeOpen.set(up, true); opened = true; } }
      if (opened) objectsPage($('[data-props]'));
      selectRows(ref, ev.ctrlKey || ev.metaKey, false);
      host.querySelector(`.ie-tr[data-ref="${CSS.escape(ref)}"]`)?.scrollIntoView({ block: 'nearest' });
    });
    canvas.addEventListener('dblclick', () => { if (treeSel.size) api.frame([...treeSel]); else api.fit(); });
    return api;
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
    $('[data-ask]').hidden = true; host.hidden = true; clearInterval(poll); poll = 0; dropViewport();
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
    if (tab === 'objects') syncAdd($('[data-props]'));
    const sig = (live?.layers || []).map(l => l.id + ':' + l.name + ':' + l.role).join('|');
    if (sig !== seen) { const first = !seen; seen = sig; if (tab === 'objects') { counts(); if (!first) { vpStale = true; objectsPage($('[data-props]')); } } else if (isKind(tab)) { renderList(); updateItem(); } else loose(); }
  };

  return {
    open(d, options = {}) {
      if (host.hidden || !doc || doc.id !== d.id) { if (!dirty || doc?.id !== d.id) { load(d); vpStale = true; } }
      host.hidden = false; $('[data-ask]').hidden = true;
      setTab(TABS.includes(options.tab) ? options.tab : host.dataset.opened ? tab : 'objects'); host.dataset.opened = '1';
      seen = ''; clearInterval(poll); poll = setInterval(watch, 1000);
      const free = layers().filter(l => l.role === 'interior').length;
      status(!free ? 'Import objects as Interior, or add any scene object to a group.' : tab === 'objects' ? 'Choose in each row what the object is. Its tab follows.' : 'Choose a kind, then add groups of objects to it.');
      host.querySelector('.ie-tab[aria-selected=true]')?.focus({ preventScroll: true });
    },
    close: askClose,
    save,
    get dirty() { return dirty; },
    get setup() { return cfg; },
    el: host,
  };
}
