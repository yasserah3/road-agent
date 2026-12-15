// Light, sky and camera skills: the time of day (dawn, golden hour, day, night; an hour like "5 pm" puts the
// sun where it is then), the sun (on/off, stronger/weaker, from a direction, higher/lower), the weather
// (clear, haze, fog …), the camera (frame, views from a side or the top, zoom, orbit, orthographic /
// perspective), the walk simulation, and switching tabs.

import { wordFit, changeOf } from '../brain.js';
import { fmt } from './registry.js';

const ctrl = () => window.view3dControl;
const timeNow = () => document.querySelector('[data-time3d][aria-pressed="true"]')?.dataset.time3d || 'day';
// the presets as view3d.js starts them (for undoing a sun move made here)
const SUN_DEFAULT = { dawn: { elev: 4, azim: 100 }, golden: { elev: 10, azim: 255 }, day: { elev: 52, azim: 215 }, night: { elev: 38, azim: 300 } };
const sunSet = {};      // what this agent last set per preset
const sunOf = p => ({ ...(SUN_DEFAULT[p] || SUN_DEFAULT.day), ...(sunSet[p] || {}) });
function tuneSun(preset, patch) { if (!ctrl()?.tune) return false; sunSet[preset] = { ...sunOf(preset), ...patch }; ctrl().tune(preset, { ...patch }); return true; }
function ensure3D() { if (!window.rta3DView?.renderer) document.querySelector('.tabs .tab[data-tab="view3d"]')?.click(); }

// an hour of the day -> the preset and the sun (a mid-latitude summer day: up at 6, highest at 13, down at 20)
export function sunForHour(h) {
  h = ((+h % 24) + 24) % 24;
  const t = (h - 6) / 14;                        // 0 at sunrise, 1 at sunset
  const elev = t <= 0 || t >= 1 ? 30 : Math.max(2, 68 * Math.sin(Math.PI * t));
  const azim = 90 + Math.min(1, Math.max(0, t)) * 180;
  const preset = h < 5.5 || h >= 20.5 ? 'night' : h < 7.5 ? 'dawn' : h >= 17.5 ? 'golden' : 'day';
  return { preset, elev: +elev.toFixed(1), azim: +azim.toFixed(1) };
}
const AZIM_WORDS = { north: 0, northeast: 45, east: 90, southeast: 135, south: 180, southwest: 225, west: 270, northwest: 315 };

export const viewSkills = [
  {
    id: 'light.time', name: 'Time of day', cat: 'light', acts: ['time', 'set', 'change', 'make', 'look', 'apply', 'go'],
    summary: 'Sets the light to dawn, golden hour, day or night — or an hour (“5 pm”), which also places the sun where it is then.',
    how: 'Words like sunrise, noon, sunset, blue hour, magic hour are mapped to the 3D view’s four presets; noon, morning, afternoon and an hour also move the sun (height and direction). The sky, lamps and bakes follow the preset as when you press its button.',
    params: [{ name: 'preset', type: 'choice', options: ['dawn', 'golden', 'day', 'night'], def: 'golden', label: 'Time' }, { name: 'elev', type: 'number', label: 'Sun height (°, empty: keep)' }, { name: 'azim', type: 'number', label: 'Sun direction (°, empty: keep)' }],
    match(frame) {
      if (frame.hour != null) { const s = sunForHour(frame.hour); return { score: 1.6, args: s, why: `${frame.hour}:00 → ${s.preset}, sun ${s.elev}° high from ${s.azim}°.`, sure: true }; }
      if (!frame.time) return null;
      return { score: frame.act === 'time' ? 1.7 : 1.3, args: { preset: frame.time.preset, elev: frame.time.elev, azim: frame.time.azim, word: frame.time.word }, why: `“${frame.time.word}” → the ${frame.time.preset} light.`, sure: true };
    },
    async run(args) {
      ensure3D();
      const before = timeNow(), sunBefore = sunOf(args.preset);
      const patch = {};
      if (args.elev != null && args.elev !== '') patch.elev = +args.elev;
      if (args.azim != null && args.azim !== '') patch.azim = +args.azim;
      if (Object.keys(patch).length) tuneSun(args.preset, patch);
      const btn = document.querySelector(`[data-time3d="${args.preset}"]`);
      if (btn) btn.click(); else ctrl()?.setTime?.(args.preset);
      const names = { dawn: 'dawn', golden: 'golden hour', day: 'day', night: 'night (blue hour)' };
      const changes = [{ what: 'Time of day', from: names[before] || before, to: names[args.preset] }];
      if (patch.elev != null) changes.push({ what: 'Sun height', from: fmt(sunBefore.elev, 1) + '°', to: fmt(patch.elev, 1) + '°' });
      if (patch.azim != null) changes.push({ what: 'Sun direction', from: fmt(sunBefore.azim, 1) + '°', to: fmt(patch.azim, 1) + '°' });
      return { text: `The light is ${names[args.preset]} now${args.word && names[args.preset] !== args.word ? ` (for “${args.word}”)` : ''}.`, changes,
        undo: () => { if (Object.keys(patch).length) tuneSun(args.preset, { elev: sunBefore.elev, azim: sunBefore.azim }); document.querySelector(`[data-time3d="${before}"]`)?.click(); },
        verify: () => timeNow() === args.preset || 'the time buttons did not change' };
    },
  },
  {
    id: 'light.sun', name: 'Sun light', cat: 'light', acts: ['enable', 'disable', 'increase', 'decrease', 'set', 'adjust', 'add', 'change', 'move', 'rotate', 'raise', 'lower', 'make'],
    summary: 'Turns the sun on or off, makes it stronger or weaker, sets its strength, or moves it (“sun from the east”, “sun higher”, “turn the sun 30°”).',
    how: 'Strength is the Light panel’s “Sun strength” (0–200 %). “Add sun light” at night first switches to day. Height and direction change the current time preset’s sun.',
    params: [{ name: 'strength', type: 'number', label: 'Strength (%)', min: 0, max: 200 }, { name: 'elev', type: 'number', label: 'Height (°)' }, { name: 'azim', type: 'number', label: 'Direction (°, 0 = north)' }],
    match(frame) {
      const sun = frame.concepts.includes('sun') || /\bsun(light|shine)?\b/.test(frame.text);
      if (!sun) return null;
      const args = {};
      const pct = frame.values.find(v => v.unit === '%' || !v.unit && v.num <= 200);
      const ang = frame.values.find(v => v.unit === 'angle');
      const dirWord = Object.keys(AZIM_WORDS).find(w => new RegExp('\\b' + w + '\\b').test(frame.text));
      if (dirWord) args.azim = AZIM_WORDS[dirWord];
      if (/\b(higher|up|raise|overhead)\b/.test(frame.text)) args.elevBy = ang ? ang.num : 15;
      if (/\b(lower|down|sink)\b/.test(frame.text)) args.elevBy = -(ang ? ang.num : 15);
      if ((frame.act === 'rotate' || frame.act === 'move') && ang && args.elevBy == null) args.azimBy = ang.num * (frame.spin || 1);
      if (/\bheight|elevation\b/.test(frame.text) && ang && frame.mode === 'to') { args.elev = ang.num; delete args.elevBy; }
      if (['enable', 'add'].includes(frame.act)) args.on = true;
      if (frame.act === 'disable' || frame.onoff === false) args.on = false;
      if (pct && frame.mode === 'to' && !ang) args.strength = pct.num;
      else if (['increase', 'decrease', 'adjust'].includes(frame.act) || frame.comparatives.some(c => ['strength', 'brightness', 'value'].includes(c.concept))) {
        const ch = changeOf(frame, { dir: frame.act === 'decrease' ? -1 : frame.comparatives[0]?.dir });
        args.factor = ch.factor;
      }
      if (!Object.keys(args).length) args.on = true;
      return { score: 1.55, args, why: 'The sun.', sure: true };
    },
    async run(args, ctx) {
      ensure3D();
      const K = ctx.K, ctl = K.scanControls().find(c => c.id === 'sunStrength');
      const changes = [], undos = [];
      if (args.on === true && timeNow() === 'night') {
        document.querySelector('[data-time3d="day"]')?.click();
        changes.push({ what: 'Time of day', from: 'night', to: 'day' }); undos.push(() => document.querySelector('[data-time3d="night"]')?.click());
      }
      if (ctl) {
        const now = K.valueOf(ctl);
        let to = null;
        if (args.strength != null) to = +args.strength;
        else if (args.factor) to = Math.max(now > 0 ? now * args.factor : 20, 0);
        else if (args.on === true && now <= 0) to = 100;
        else if (args.on === false) to = 0;
        if (to != null) { const r = K.setValue(ctl, Math.round(to)); changes.push({ what: 'Sun strength', from: now + ' %', to: r.to + ' %' }); undos.push(() => K.setValue(ctl, now, { raw: true })); }
      }
      const preset = timeNow(), s = sunOf(preset), patch = {};
      if (args.elev != null) patch.elev = +args.elev;
      if (args.elevBy) patch.elev = Math.max(1, Math.min(89, s.elev + args.elevBy));
      if (args.azim != null) patch.azim = +args.azim;
      if (args.azimBy) patch.azim = ((s.azim + args.azimBy) % 360 + 360) % 360;
      if (Object.keys(patch).length) {
        tuneSun(preset, patch);
        if (patch.elev != null) changes.push({ what: 'Sun height', from: fmt(s.elev, 1) + '°', to: fmt(patch.elev, 1) + '°' });
        if (patch.azim != null) changes.push({ what: 'Sun direction', from: fmt(s.azim, 1) + '°', to: fmt(patch.azim, 1) + '°' });
        undos.push(() => tuneSun(preset, { elev: s.elev, azim: s.azim }));
      }
      if (!changes.length) return { text: 'The sun is already like that.' };
      return { text: 'Sun: ' + changes.map(c => `${c.what.toLowerCase()} ${c.to}`).join(', ') + '.', changes, undo: () => undos.reverse().forEach(f => f()) };
    },
  },
  {
    id: 'light.weather', name: 'Weather and haze', cat: 'light', acts: ['set', 'change', 'make', 'add', 'enable', 'disable', 'remove', 'clear', 'increase', 'decrease'],
    summary: 'Clear air, light haze, dust or fog (and how dense), as in the Weather panel.',
    params: [{ name: 'mode', type: 'choice', options: ['sky', 'clear', 'haze', 'dust', 'fog', 'dense'], def: 'haze', label: 'Weather' }, { name: 'density', type: 'number', label: 'Density', min: 0, max: 200 }],
    match(frame) {
      const t = frame.text;
      const mode = /\bdense fog|thick fog|heavy fog\b/.test(t) ? 'dense' : /\bfog|foggy|mist|misty\b/.test(t) ? 'fog' : /\bhaze|hazy\b/.test(t) ? 'haze' : /\bdust|dusty|sand ?storm\b/.test(t) ? 'dust' : /\bclear (sky|air|weather)|no fog|no haze|without fog\b/.test(t) ? 'clear' : null;
      if (!mode && !frame.concepts.includes('fog')) return null;
      const off = ['disable', 'remove', 'clear', 'delete'].includes(frame.act) || frame.onoff === false;
      const v = frame.values.find(x => !x.unit || x.unit === '%');
      return { score: 1.5, args: { mode: off ? 'clear' : mode || 'haze', density: v ? v.num : undefined, factor: ['increase', 'decrease'].includes(frame.act) ? changeOf(frame).factor : undefined }, sure: true };
    },
    async run(args) {
      ensure3D();
      const c = ctrl(); if (!c?.weather) return { ok: false, text: 'The weather is not ready yet (open the 3D tab once).' };
      const before = { ...(c.weather({}) || {}) };
      const patch = { mode: args.mode };
      if (args.density != null) patch.density = +args.density;
      else if (args.factor && before.density != null) patch.density = Math.round(before.density * args.factor);
      const now = c.weather(patch);
      return { text: `Weather: ${now.mode}${now.density != null ? ', density ' + now.density : ''}.`, changes: [{ what: 'Weather', from: `${before.mode}${before.density != null ? ' ' + before.density : ''}`, to: `${now.mode}${now.density != null ? ' ' + now.density : ''}` }], undo: () => c.weather(before) };
    },
  },
  {
    id: 'camera.view', name: 'View from a side', cat: 'camera', acts: ['look', 'go', 'set', 'show', 'show_me', 'frame', 'change', 'switch', 'view'],
    summary: 'Puts the camera in front of, behind, left or right of, above (top view) or at three-quarters (iso) to the selection or the whole scene.',
    params: [{ name: 'side', type: 'choice', options: ['front', 'back', 'left', 'right', 'top', 'iso'], def: 'front', label: 'From' }],
    match(frame) {
      const m = /\b(front|back|rear|left|right|top|above|bird'?s?[- ]eye|plan|iso(metric)?|three[- ]quarter|side)\b.*\b(view|side)?\b/.exec(frame.text);
      if (!m || !/\b(view|camera|look|from|see|show)\b/.test(frame.text)) return null;
      const w = m[1].toLowerCase(), side = /top|above|bird|plan/.test(w) ? 'top' : /iso|three/.test(w) ? 'iso' : w === 'rear' ? 'back' : w === 'side' ? 'right' : w;
      return { score: 1.5, args: { side }, sure: true };
    },
    async run(args, ctx) {
      ensure3D();
      const THREE = ctx.THREE, K = ctx.K, cam = window.rta3DView?.camera, controls = window.rta3DView?.controls;
      if (!cam || !controls) return { ok: false, text: 'The 3D view is not open yet.' };
      const ids = window.rtaSceneAPI?.selectedIds || [];
      let box = null;
      for (const id of ids) { const b = K.boxOf(id); if (b) box = box ? box.union(b) : b.clone(); }
      if (!box) { box = new THREE.Box3().setFromObject(window.rta3DView.world); }
      if (box.isEmpty()) return { ok: false, text: 'There is nothing in the scene to look at.' };
      const c = box.getCenter(new THREE.Vector3()), r = Math.max(0.5, box.getSize(new THREE.Vector3()).length() / 2);
      const dist = r / Math.sin(THREE.MathUtils.degToRad((cam.fov || 50) / 2)) * 1.05;
      const dir = { front: [0, 0.18, 1], back: [0, 0.18, -1], left: [-1, 0.18, 0], right: [1, 0.18, 0], top: [0.001, 1, 0.001], iso: [1, 0.8, 1] }[args.side] || [0, 0.2, 1];
      const v = new THREE.Vector3(...dir).normalize().multiplyScalar(dist);
      const p0 = cam.position.toArray(), t0 = controls.target.toArray();
      ctrl().view(c.clone().add(v).toArray(), c.toArray());
      window.rta3DView.invalidate?.();
      return { text: `Looking from the ${args.side === 'iso' ? 'three-quarter corner' : args.side}${ids.length ? ' at the selection' : ''}.`, undo: () => ctrl().view(p0, t0) };
    },
  },
  {
    id: 'camera.zoom', name: 'Zoom the camera', cat: 'camera', acts: ['zoomin', 'zoomout', 'zoom', 'move', 'go'],
    summary: 'Moves the camera closer to or further from what it looks at.',
    params: [{ name: 'factor', type: 'number', label: 'Distance ×', def: 0.6 }],
    match(frame) {
      if (!/\b(zoom|closer|further|farther|camera|back up|step back)\b/.test(frame.text) || frame.target && frame.target.words.some(w => !['camera', 'view', 'in', 'out'].includes(w)) && !/\bcamera\b/.test(frame.text)) return null;
      const out = frame.act === 'zoomout' || /\b(out|further|farther|back)\b/.test(frame.text);
      const ch = changeOf(frame, { base: 0.4 });
      return { score: 1.35, args: { factor: out ? Math.max(ch.factor, 1 / ch.factor) : Math.min(ch.factor, 1 / ch.factor) } };
    },
    async run(args) {
      const cam = window.rta3DView?.camera, controls = window.rta3DView?.controls;
      if (!cam || !controls) return { ok: false, text: 'The 3D view is not open yet.' };
      const p0 = cam.position.toArray(), t = controls.target.clone();
      const np = t.clone().add(cam.position.clone().sub(t).multiplyScalar(+args.factor || 0.6));
      ctrl().view(np.toArray(), t.toArray());
      return { text: `Camera ${args.factor < 1 ? 'closer' : 'further away'} (×${fmt(args.factor)} the distance).`, undo: () => ctrl().view(p0, t.toArray()) };
    },
  },
  {
    id: 'camera.orbit', name: 'Orbit the camera', cat: 'camera', acts: ['orbit', 'rotate', 'turn', 'move'],
    summary: 'Turns the camera round what it looks at, left/right by an angle (or up/down).',
    params: [{ name: 'deg', type: 'number', label: 'Angle (°)', def: 45 }, { name: 'vertical', type: 'bool', label: 'Up / down', def: false }],
    match(frame) {
      if (!/\b(camera|view|orbit|around the scene)\b/.test(frame.text) || frame.act !== 'orbit' && !/\bcamera|view\b/.test(frame.text)) return null;
      const ang = frame.values.find(v => v.unit === 'angle' || !v.unit);
      const vertical = /\b(up|down|above|below)\b/.test(frame.text);
      let deg = ang ? ang.num : 45;
      if (frame.dir?.word === 'right' || frame.spin === -1 || frame.dir?.word === 'down') deg = -deg;
      return { score: 1.3, args: { deg, vertical } };
    },
    async run(args, ctx) {
      const THREE = ctx.THREE, cam = window.rta3DView?.camera, controls = window.rta3DView?.controls;
      if (!cam || !controls) return { ok: false, text: 'The 3D view is not open yet.' };
      const p0 = cam.position.toArray(), t = controls.target.clone(), off = cam.position.clone().sub(t);
      const sph = new THREE.Spherical().setFromVector3(off);
      if (args.vertical) sph.phi = THREE.MathUtils.clamp(sph.phi - THREE.MathUtils.degToRad(args.deg), 0.05, Math.PI / 2 - 0.02);
      else sph.theta += THREE.MathUtils.degToRad(args.deg);
      ctrl().view(t.clone().add(new THREE.Vector3().setFromSpherical(sph)).toArray(), t.toArray());
      return { text: `Orbited the camera ${fmt(Math.abs(args.deg), 0)}° ${args.vertical ? (args.deg > 0 ? 'up' : 'down') : (args.deg > 0 ? 'left' : 'right')}.`, undo: () => ctrl().view(p0, t.toArray()) };
    },
  },
  {
    id: 'camera.projection', name: 'Orthographic / perspective', cat: 'camera', acts: ['switch', 'set', 'change', 'make', 'enable', 'disable', 'toggle', 'go', 'look'],
    summary: 'Switches the 3D view between orthographic (no perspective, like a plan) and perspective.',
    params: [{ name: 'ortho', type: 'bool', label: 'Orthographic', def: true }],
    match(frame) {
      if (!/\b(ortho(graphic)?|perspective|parallel projection)\b/.test(frame.text)) return null;
      const ortho = /\bortho/.test(frame.text) && !(frame.act === 'disable' || frame.onoff === false);
      return { score: 1.6, args: { ortho }, sure: true };
    },
    async run(args) {
      ensure3D();
      const cam = window.rta3DView?.camera, was = !!cam?.isOrthographicCamera;
      window.setViewportProjectionMode?.(!!args.ortho);
      return { text: `The view is ${args.ortho ? 'orthographic' : 'in perspective'} now.`, changes: [{ what: 'Projection', from: was ? 'orthographic' : 'perspective', to: args.ortho ? 'orthographic' : 'perspective' }], undo: () => window.setViewportProjectionMode?.(was) };
    },
  },
  {
    id: 'camera.walk', name: 'Walk simulation', cat: 'camera', acts: ['play', 'start', 'walk', 'stop', 'run', 'go', 'enable', 'disable'],
    summary: 'Starts the walk simulation (first person from the scene’s start point) or stops it.',
    params: [{ name: 'on', type: 'bool', label: 'Walking', def: true }],
    match(frame) {
      if (!/\b(walk|play|first person|walkthrough|simulation)\b/.test(frame.text)) return null;
      return { score: 1.4, args: { on: !(frame.act === 'stop' || frame.act === 'disable' || frame.onoff === false) } };
    },
    async run(args) {
      ensure3D();
      document.querySelector('.tabs .tab[data-tab="view3d"]')?.click();
      const playing = document.body.hasAttribute('data-rta-play');
      if (!!args.on !== playing) window.rtaShortcuts?.runAction?.('view.walk_sim');
      return { text: args.on ? 'Walk simulation started — W A S D to walk, Esc to stop. (The 3D tab is open.)' : 'Walk simulation stopped.' };
    },
  },
  {
    id: 'view.tab', name: 'Open a tab', cat: 'camera', acts: ['open', 'go', 'show', 'show_me', 'switch'],
    summary: 'Opens one of the program’s tabs (Train, Generate, 3D, Dynamic creation, Layout, Memory, Video Edit, Image Edit, Agent).',
    params: [{ name: 'tab', type: 'choice', options: ['train', 'generate', 'view3d', 'create', 'layout', 'memory', 'videoedit', 'imageedit', 'agent'], label: 'Tab' }],
    match(frame) {
      const tabs = [...document.querySelectorAll('.tabs[role="tablist"] .tab[data-tab]')].map(t => ({ id: t.dataset.tab, name: t.textContent.trim().toLowerCase() }));
      const t = frame.text.toLowerCase();
      const hit = tabs.find(x => new RegExp('\\b' + x.name.replace(/[^a-z0-9 ]/g, '') + '\\b').test(t) && /\btab\b|\bgo to\b|\bopen\b|\bswitch\b/.test(t)) || (/\b3d\b/.test(t) && /\b(tab|view)\b/.test(t) ? { id: 'view3d', name: '3d' } : null);
      if (!hit) return null;
      return { score: 1.45, args: { tab: hit.id }, sure: true };
    },
    async run(args) {
      const btn = document.querySelector(`.tabs[role="tablist"] .tab[data-tab="${args.tab}"]`);
      if (!btn) return { ok: false, text: 'There is no such tab.' };
      btn.click();
      return { text: `Opened the ${btn.textContent.trim()} tab.` };
    },
  },
];
