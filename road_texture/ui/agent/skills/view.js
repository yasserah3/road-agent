// Light, sky and camera skills: the time of day (dawn, golden hour, day, night; an hour like "5 pm" puts the
// sun where it is then), the sun (on/off, stronger/weaker, from a direction, higher/lower), the weather
// (clear, haze, fog …), the camera (frame, views from a side or the top, zoom, orbit, orthographic /
// perspective), the walk simulation, and switching tabs.

import { wordFit, changeOf } from '../brain.js';
import { fmt } from './registry.js';
import { senseOf, viewLookNamed } from '../senses.js';
import { lookNamed } from '../domain.js';

const ctrl = () => window.view3dControl;
export const timeNow = () => document.querySelector('[data-time3d][aria-pressed="true"]')?.dataset.time3d || 'day';
// the presets as view3d.js starts them (for undoing a sun move made here)
const SUN_DEFAULT = { dawn: { elev: 4, azim: 100 }, golden: { elev: 10, azim: 255 }, day: { elev: 52, azim: 215 }, night: { elev: 38, azim: 300 } };
const sunSet = {};      // what this agent last set per preset
export const sunOf = p => ({ ...(SUN_DEFAULT[p] || SUN_DEFAULT.day), ...(sunSet[p] || {}) });
export function tuneSun(preset, patch) { if (!ctrl()?.tune) return false; sunSet[preset] = { ...sunOf(preset), ...patch }; ctrl().tune(preset, { ...patch }); return true; }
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

// a render look's nearest preset of the 3D tab's Look panel
const LOOK_TO_PRESET = { cinematic: 'cinematic', warm: 'warm', cool: 'cool', vintage: 'faded', bw: 'bw', golden: 'dusk', night: 'bluehour', photoreal: 'natural', dramatic: 'vivid', crisp: 'archviz', enhance: 'archviz' };
const VIEW_WORDS_RX = /\b(look preset|look panel|live look|view(port)? look|look of the (live )?view(port)?|look tab|look settings?|presets?|viewport|view|look)\b/gi;

export const viewSkills = [
  {
    id: 'view.look', name: 'Live view look', cat: 'camera', acts: ['set', 'change', 'make', 'apply', 'use', 'give', 'look', 'time', 'turn', 'switch', 'try', 'go', 'paint', 'enhance', 'grade'],
    summary: 'Sets the Look preset of the live 3D view (3D tab › Look): Natural, Warm evening, Cool morning, Cinematic, Faded film, Vivid, Archviz clean, Warm dusk, Blue hour, Black and white (“make the viewport look cinematic”, “change the look preset to warm dusk”).',
    how: 'Only when the sentence is about the 3D view’s own Look (look preset, Look panel, the viewport’s look); a picture the agent made is graded by “Enhance a render” instead. A preset is found by its name, or by the render look it is nearest to (golden → Warm dusk, night → Blue hour, vintage → Faded film).',
    params: [{ name: 'value', type: 'text', label: 'Preset' }],
    match(frame, ctx) {
      const sn = ctx ? senseOf(frame, ctx) : null;
      if (sn?.sense !== 'view' || frame.kind === 'question') return null;
      const sel = document.getElementById('lookPreset');
      if (!sel) return null;
      // (“set the LUT / look preset to archviz warm”: another tab's control said by its whole, longer name)
      const said = ctx?.K?.labelsSaidIn?.(frame.text)?.[0];
      if (said && said.ctl.el !== sel && !/^lk_/.test(said.ctl.id || '') && said.n >= 3) return null;
      const t = frame.text.toLowerCase();
      let opt = viewLookNamed(t);
      if (!opt) {
        const l = lookNamed(t.replace(VIEW_WORDS_RX, ' '));
        const o = l && LOOK_TO_PRESET[l.key] && [...sel.options].find(x => x.value === 'p:' + LOOK_TO_PRESET[l.key]);
        if (o) opt = { value: o.value, label: o.textContent.trim() };
      }
      const presets = [...sel.options].filter(o => o.value.startsWith('p:')).map(o => ({ label: o.textContent.trim(), value: o.value }));
      if (!opt) return presets.length && /\b(preset|look)\b/.test(t) && ['set', 'change', 'apply', 'use', 'switch', 'try'].includes(frame.act) ? { score: 1.2, args: { controlId: 'lookPreset', label: 'Look preset' }, ask: { question: 'Which Look preset?', options: presets, slot: 'value' } } : null;
      return { score: 1.9, args: { controlId: 'lookPreset', label: 'Look preset', value: opt.value, valueLabel: opt.label }, sure: true, why: `${sn.why} Preset “${opt.label}”.` };
    },
    async run(args, ctx) { ensure3D(); return ctx.skills.get('settings.set').run({ ...args, controlId: 'lookPreset' }, ctx); },
  },
  {
    id: 'light.time', name: 'Time of day', cat: 'light', acts: ['time', 'set', 'change', 'make', 'look', 'apply', 'go'],
    summary: 'Sets the light to dawn, golden hour, day or night — or an hour (“5 pm”), which also places the sun where it is then.',
    how: 'Words like sunrise, noon, sunset, blue hour, magic hour are mapped to the 3D view’s four presets; noon, morning, afternoon and an hour also move the sun (height and direction). The sky, lamps and bakes follow the preset as when you press its button.',
    params: [{ name: 'preset', type: 'choice', options: ['dawn', 'golden', 'day', 'night'], def: 'golden', label: 'Time' }, { name: 'elev', type: 'number', label: 'Sun height (°, empty: keep)' }, { name: 'azim', type: 'number', label: 'Sun direction (°, empty: keep)' }],
    match(frame, ctx) {
      // “golden” said of a picture, a Template node, the Look panel or an object is a look or a colour there,
      // not the time of day (“make the render golden”, “change the look node to golden”, “make the house golden”)
      const sn = ctx ? senseOf(frame, ctx) : { sense: null };
      const elsewhere = sn.sense === 'render' || sn.sense === 'node' || sn.sense === 'view' || sn.sense === 'objects' && /\b(golden|gold|amber)\b/i.test(frame.text);
      if (frame.hour != null) { const s = sunForHour(frame.hour); return { score: sn.sense === 'node' ? 0.5 : frame.act === 'time' && /\b(sun|time|light|sky|clock)\b/.test(frame.target?.text || '') ? 1.95 : 1.6, args: s, why: `${Math.floor(frame.hour)}:${String(Math.round((frame.hour % 1) * 60)).padStart(2, '0')} → ${s.preset}, sun ${s.elev}° high from ${s.azim}°.`, sure: sn.sense !== 'node' }; }
      if (!frame.time) return null;
      const args = { preset: frame.time.preset, elev: frame.time.elev, azim: frame.time.azim, word: frame.time.word };
      if (elsewhere) return { score: 0.55, args, why: `“${frame.time.word}” could be the ${frame.time.preset} light, but ${sn.why ? sn.why.charAt(0).toLowerCase() + sn.why.slice(1) : 'this is about something else.'}` };
      return { score: frame.act === 'time' ? 1.7 : 1.3, args, why: `“${frame.time.word}” → the ${frame.time.preset} light.`, sure: true };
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
    id: 'light.sun', name: 'Sun light', cat: 'light', acts: ['enable', 'disable', 'increase', 'decrease', 'set', 'adjust', 'add', 'change', 'move', 'rotate', 'raise', 'lower', 'make', 'place', 'put', 'turn'],
    summary: 'Turns the sun on or off, makes it stronger or weaker, sets its strength, or moves it (“sun from the east”, “sun higher”, “turn the sun 30°”).',
    how: 'Strength is the Light panel’s “Sun strength” (0–200 %). “Add sun light” at night first switches to day. Height and direction change the current time preset’s sun.',
    params: [{ name: 'strength', type: 'number', label: 'Strength (%)', min: 0, max: 200 }, { name: 'elev', type: 'number', label: 'Height (°)' }, { name: 'azim', type: 'number', label: 'Direction (°, 0 = north)' }],
    match(frame) {
      const sun = frame.concepts.includes('sun') || /\bsun(light|shine)?\b/.test(frame.text);
      if (!sun) return null;
      // (“set the sun to quarter past seven”: an hour is the time of day, which places the sun)
      if (frame.hour != null && frame.act === 'time') return null;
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
      // the thing named is the sun itself (“turn the sun off”), not a setting that mentions it
      const own = (frame.target?.words || []).filter(w => !['the', 'a', 'an'].includes(w));
      const itself = own.length > 0 && own.every(w => /^sun(light|shine|s)?$/.test(w));
      return { score: itself ? 1.8 : 1.55, args, why: 'The sun.', sure: true };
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
    id: 'light.lamps', name: 'Street lamps', cat: 'light', acts: ['enable', 'disable', 'turn', 'switch', 'increase', 'decrease', 'set', 'adjust', 'make', 'change', 'dim', 'brighten'],
    summary: 'Turns the street lamps on or off, or makes them brighter or dimmer (“turn the lights on”, “lamps at 150 %”, “dim the street lights”). They light at dawn and at night.',
    how: 'The Light panel’s “Street lamps” slider (0–300 %, 0 = off). Turning them on by day says so and offers to switch to night, since the lamps light only at dawn and at night.',
    params: [{ name: 'strength', type: 'number', label: 'Strength (%)', min: 0, max: 300 }],
    match(frame, ctx) {
      const t = String(frame.text || '').toLowerCase();
      const lamps = /\b(street ?lamps?|lamps?|street ?lights?|lamp ?posts?|bollards?)\b/.test(t), lights = /\b(the |all )?lights\b/.test(t);
      if (!lamps && !lights) return null;
      // the colour, the sun, a bake, a room's lights, a Template node or a finish (“the lamp 50% transparent”) are not the lamps' strength
      if (/\b(colou?r|sun|sky|bake[ds]?|baking|interior|room|indoor|node|template|transparent|translucent|opaque|glossy|matte|shiny|metallic|chrome|rough|roughness|metalness|opacity|reflective|glow|glowing)\b/.test(t) || frame.color) return null;
      const sn = ctx ? senseOf(frame, ctx).sense : null;
      if (sn === 'node' || sn === 'render') return null;
      const args = {};
      const pct = frame.values.find(v => v.unit === '%' || !v.unit && v.num <= 300);
      if (frame.act === 'disable' || frame.onoff === false) args.on = false;
      else if (['enable', 'turn', 'switch'].includes(frame.act) || frame.onoff === true) args.on = true;
      if (pct && (frame.mode === 'to' || frame.act === 'set' || pct.unit === '%')) { args.strength = pct.num; delete args.on; }
      else if (['increase', 'decrease', 'adjust', 'dim', 'brighten'].includes(frame.act) || frame.comparatives.length) {
        const ch = changeOf(frame, { dir: frame.act === 'decrease' || frame.act === 'dim' ? -1 : frame.comparatives[0]?.dir });
        args.factor = ch.factor;
      }
      if (!Object.keys(args).length) return null;
      return { score: lamps ? 1.75 : 1.6, args, sure: lamps, why: lamps ? 'The street lamps.' : '“The lights” of the scene are its street lamps.' };
    },
    async run(args, ctx) {
      ensure3D();
      const K = ctx.K, ctl = K.scanControls().find(c => c.id === 'lampStrength');
      if (!ctl) return { ok: false, text: 'I could not find the Street lamps slider (3D tab › Light).' };
      const now = K.valueOf(ctl);
      let to = null;
      if (args.strength != null) to = +args.strength;
      else if (args.factor) to = now > 0 ? now * args.factor : 100;
      else if (args.on === true) to = now > 0 ? now : 100;
      else if (args.on === false) to = 0;
      to = Math.max(0, Math.min(300, Math.round(to ?? now)));
      const lit = ['dawn', 'night'].includes(timeNow());
      const note = to > 0 && !lit ? ' They light at dawn and at night; it is day now.' : '';
      const offer = note ? { label: 'Switch to night', skill: 'light.time', args: { preset: 'night', word: 'night' } } : null;
      if (to === now) return { text: (to > 0 ? `The street lamps are already on (${now} %).` : 'The street lamps are already off.') + note, offer };
      const r = K.setValue(ctl, to);
      return { text: `Street lamps: ${now} % → ${r.to} %${to === 0 ? ' (off)' : ''}.${note}`, changes: [{ what: 'Street lamps', from: now + ' %', to: r.to + ' %' }],
        undo: () => K.setValue(ctl, now, { raw: true }), offer, verify: () => K.valueOf(ctl) === r.to || `it reads ${K.valueOf(ctl)} %` };
    },
  },
  {
    id: 'light.weather', name: 'Weather and haze', cat: 'light', acts: ['set', 'change', 'make', 'add', 'enable', 'disable', 'remove', 'delete', 'clear', 'increase', 'decrease'],
    summary: 'Clear air, light haze, dust or fog (and how dense), as in the Weather panel.',
    params: [{ name: 'mode', type: 'choice', options: ['sky', 'clear', 'haze', 'dust', 'fog', 'dense'], def: 'haze', label: 'Weather' }, { name: 'density', type: 'number', label: 'Density', min: 0, max: 200 }],
    match(frame) {
      const t = frame.text;
      const mode = /\bdense fog|thick fog|heavy fog\b/.test(t) ? 'dense' : /\bfog|foggy|mist|misty\b/.test(t) ? 'fog' : /\bhaze|hazy\b/.test(t) ? 'haze' : /\bdust|dusty|sand ?storm\b/.test(t) ? 'dust' : /\bclear (?:the |a )?(sky|skies|air|weather)|\b(sky|air|weather) (?:is |to be |to |look )?clear\b|no fog|no haze|without fog|clean air\b/.test(t) ? 'clear' : null;
      // (“make the sky clear”: the weather, not the Clear button of the Generate tab)
      const skyClear = mode === 'clear' && /\b(sky|skies|air|weather)\b/.test(t);
      if (!mode && !frame.concepts.includes('fog')) return null;
      const off = ['disable', 'remove', 'clear', 'delete'].includes(frame.act) || frame.onoff === false;
      // (“clear the sky”: no haze; “clear the selection” is not the weather)
      const v = frame.values.find(x => !x.unit || x.unit === '%');
      return { score: skyClear ? 2.2 : 1.5, args: { mode: off ? 'clear' : mode || 'haze', density: v ? v.num : undefined, factor: ['increase', 'decrease'].includes(frame.act) ? changeOf(frame).factor : undefined }, sure: true };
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
      const m = /\b(front|back|rear|behind|left|right|top|above|bird'?s?[- ]eye|plan|iso(metric)?|three[- ]quarter|side)\b.*\b(view|side)?\b/.exec(frame.text);
      if (!m || !/\b(view|camera|look|from|see|show)\b/.test(frame.text)) return null;
      const w = m[1].toLowerCase(), side = /top|above|bird|plan/.test(w) ? 'top' : /iso|three/.test(w) ? 'iso' : w === 'rear' || w === 'behind' ? 'back' : w === 'side' ? 'right' : w;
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
      if (!/\b(walk|walking|play|first person|walk ?through|simulation)\b/.test(frame.text)) return null;
      // (“start walking”, “stop the walk”: said with what to do, it is the walk)
      const plain = ['play', 'start', 'stop', 'walk'].includes(frame.act) && /\b(walk(ing|through)?|walk simulation|first person)\b/.test(frame.text);
      return { score: plain ? 1.75 : 1.4, args: { on: !(frame.act === 'stop' || frame.act === 'disable' || frame.onoff === false) } };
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
      // (“the 3d tab” is read as “3 d”)
      const t = frame.text.toLowerCase().replace(/\b3\s+d\b/g, '3d');
      if (/\b(panel|section)s?\b/.test(t)) return null;
      const hit = tabs.find(x => new RegExp('\\b' + x.name.replace(/[^a-z0-9 ]/g, '') + '\\b').test(t) && /\btab\b|\bgo to\b|\bopen\b|\bswitch\b/.test(t)) || (/\b3d\b/.test(t) && /\b(tab|view)\b/.test(t) ? { id: 'view3d', name: '3d' } : null);
      if (!hit) return null;
      // (“open the generate tab”: the tab said by its name and “tab” — not a button that has the same name)
      const said = new RegExp('\\b' + String(hit.name).replace(/[^a-z0-9 ]/g, '') + '\\s+tab\\b').test(t);
      return { score: said ? 1.9 : 1.45, args: { tab: hit.id }, sure: true };
    },
    async run(args) {
      const btn = document.querySelector(`.tabs[role="tablist"] .tab[data-tab="${args.tab}"]`);
      if (!btn) return { ok: false, text: 'There is no such tab.' };
      btn.click();
      return { text: `Opened the ${btn.textContent.trim()} tab.` };
    },
  },
  {
    id: 'view.panel', name: 'Open a panel', cat: 'camera', acts: ['open', 'go', 'show', 'show_me', 'switch', 'expand', 'unfold', 'close', 'fold', 'collapse', 'hide', 'find'],
    summary: 'Opens a side panel by its title (“open the light panel”, “show me the look section”): its tab, its group in the filter chips, unfolded and scrolled into view; or folds it (“close the weather panel”).',
    params: [{ name: 'title', type: 'text', label: 'Panel title' }],
    match(frame, ctx) {
      const t = String(frame.text || '').toLowerCase();
      if (!/\b(panel|section|box)s?\b/.test(t)) return null;
      const want = (frame.target?.words || frame.words || []).map(w => String(w).toLowerCase()).filter(w => !PANEL_FILLER.has(w));
      if (!want.length) return null;
      let best = null;
      for (const p of panelsOf()) {
        const tw = p.title.toLowerCase().split(/[^a-z0-9]+/).filter(w => w && !PANEL_FILLER.has(w));
        if (!tw.length) continue;
        const hit = tw.filter(w => want.some(x => x === w || x.replace(/s$/, '') === w.replace(/s$/, ''))).length;
        if (!hit) continue;
        const share = hit / tw.length + hit / want.length;
        if (!best || share > best.share || share === best.share && p.inView3D && !best.inView3D) best = { ...p, share };
      }
      const fold = ['close', 'fold', 'collapse', 'hide'].includes(frame.act);
      // no panel has that title (“the fog panel”): the panel that holds a setting of that name (Weather)
      if (!best) {
        // (the program's own control search: label, help text and panel; every word said must be found)
        const panels = panelsOf(), found = new Map();
        for (const r of ctx?.K?.controlsFor?.(want, { limit: 16 }) || []) {
          if (r.cover < 1) continue;
          const el = r.ctl.el?.closest?.('.panel'), p = el && panels.find(q => q.el === el);
          if (!p) continue;
          const f = found.get(p.key) || { p, best: 0, label: r.ctl.label };
          if (r.score > f.best) { f.best = r.score; f.label = r.ctl.label; }
          found.set(p.key, f);
        }
        const list = [...found.values()].sort((a, b) => b.best * (b.p.inView3D ? 1.3 : 1) - a.best * (a.p.inView3D ? 1.3 : 1));
        if (!list.length) return null;
        const p = list[0].p;
        return { score: 1.6, args: { key: p.key, title: p.title, fold }, why: `No panel is called that; the “${p.title}” panel (${p.tabName} tab) holds “${list[0].label}”.` };
      }
      return { score: 1.55 + Math.min(0.35, best.share * 0.2), args: { key: best.key, title: best.title, fold }, sure: best.share >= 1.5, why: `The “${best.title}” panel (${best.tabName} tab).` };
    },
    async run(args) {
      const p = panelsOf().find(x => x.key === args.key) || panelsOf().find(x => x.title === args.title);
      if (!p) return { ok: false, text: `I could not find the “${args.title}” panel any more.` };
      const panel = p.el, wasFolded = panel.classList.contains('rta-folded-panel');
      if (args.fold) { window.roadSections?.fold?.(panel, true); return { text: `Folded the “${p.title}” panel (${p.tabName} tab).`, undo: () => window.roadSections?.fold?.(panel, wasFolded) }; }
      const tabBtn = p.tab && document.querySelector(`.tabs[role="tablist"] .tab[data-tab="${p.tab}"]`);
      const tabWas = document.querySelector('.tabs[role="tablist"] .tab[aria-selected="true"]')?.dataset.tab;
      if (tabBtn && tabWas !== p.tab) tabBtn.click();
      window.roadSections?.showPanel?.(panel);
      window.roadSections?.fold?.(panel, false);
      panel.scrollIntoView({ block: 'start', behavior: 'smooth' });
      return { text: `Opened the “${p.title}” panel (${p.tabName} tab).`, undo: () => { if (wasFolded) window.roadSections?.fold?.(panel, true); } };
    },
  },
  {
    id: 'camera.fov', name: 'Field of view', cat: 'camera', acts: ['set', 'change', 'make', 'increase', 'decrease', 'adjust', 'use', 'widen', 'narrow', 'scale'],
    summary: 'Sets the camera’s field of view by choosing the nearest Lens (3D tab › Camera: 25 mm as it was, 18, 35, 50, 85, 135 mm): “set the field of view to 50”, “a wider field of view”.',
    how: 'The live camera’s field of view comes from its Lens on a 35 mm frame; a number of degrees picks the lens whose view is nearest (worked out for the view’s width and height), wider/narrower the next lens.',
    params: [{ name: 'deg', type: 'number', label: 'Field of view (°)', min: 5, max: 120 }],
    match(frame) {
      const t = String(frame.text || '').toLowerCase();
      // “make the view wider”, “widen the camera”, “a narrower view”: the view itself named, nothing else
      const tw = (frame.target?.words || []).map(w => String(w).toLowerCase());
      const viewWide = tw.length > 0 && tw.every(w => FOV_VIEW_WORDS.has(w)) && (/\b(wider|narrower|widen|narrow|tighter)\b/.test(t) || ['widen', 'narrow'].includes(frame.act));
      if (!/\b(field of view|fov|view angle|angle of view)\b/.test(t) && !viewWide) return null;
      const ang = frame.values.find(v => v.unit === 'angle' || !v.unit);
      const args = {};
      if (ang) args.deg = ang.num;
      else if (/\b(wider|wide|bigger|larger|more)\b/.test(t) || frame.act === 'increase') args.step = 1;
      else if (/\b(narrower|narrow|smaller|less|tighter)\b/.test(t) || frame.act === 'decrease') args.step = -1;
      else return null;
      return { score: 1.8, args, sure: true, why: 'The camera’s field of view (its Lens).' };
    },
    async run(args, ctx) {
      ensure3D();
      const K = ctx.K, ctl = K.scanControls(true).find(c => c.id === 'camLens');
      const cam = window.rta3DView?.camera;
      if (!ctl || !cam) return { ok: false, text: 'I could not find the camera’s Lens (3D tab › Camera).' };
      if (cam.isOrthographicCamera) return { ok: false, text: 'The view is orthographic: it has no field of view. Say “view perspective” first.' };
      const aspect = cam.aspect || 1.6, filmH = 35 / Math.max(aspect, 1);
      const fovOf = mm => +mm ? 2 * Math.atan(0.5 * filmH / +mm) * 180 / Math.PI : 45;
      const lenses = ctl.options.map(o => ({ value: o.value, label: o.label, fov: fovOf(o.value) })).sort((a, b) => b.fov - a.fov);
      const now = K.valueOf(ctl), i = Math.max(0, lenses.findIndex(l => String(l.value) === String(now)));
      let pick;
      if (args.deg != null) pick = lenses.reduce((a, b) => Math.abs(b.fov - args.deg) < Math.abs(a.fov - args.deg) ? b : a);
      else pick = lenses[Math.max(0, Math.min(lenses.length - 1, i - (args.step || 0)))];
      const r = await ctx.skills.get('settings.set').run({ controlId: 'camLens', label: ctl.label, value: pick.value }, ctx);
      const asked = args.deg != null && Math.abs(pick.fov - args.deg) > 1 ? ` The nearest lens to ${fmt(args.deg, 0)}° gives about ${fmt(pick.fov, 0)}°.` : ` About ${fmt(pick.fov, 0)}° high.`;
      return { ...r, text: `${r.text}${asked}` };
    },
  },
];

// the words that name only the view (“make the view wider” is its field of view)
const FOV_VIEW_WORDS = new Set(['view', 'camera', 'lens', 'shot', 'viewport', '3d', 'live']);
// the side panels of every tab: {el, title, key, tab, tabName, inView3D}
const PANEL_FILLER = new Set(['panel', 'panels', 'section', 'sections', 'box', 'the', 'a', 'an', 'of', 'in', 'on', 'to', 'me', 'my', 'please', 'tab', 'settings', 'setting', 'options', 'open', 'show', 'go', 'up']);
function panelsOf() {
  const out = [];
  document.querySelectorAll('.tabpane .panel').forEach((el, n) => {
    const h = el.querySelector(':scope > .panel-h');
    if (!h) return;
    const c = h.cloneNode(true); c.querySelectorAll('small,button,select,input,.rta-bang').forEach(x => x.remove());
    const title = c.textContent.replace(/\s+/g, ' ').trim();
    if (!title) return;
    const pane = el.closest('.tabpane'), tab = pane?.id?.replace(/^pane-/, '') || '';
    const tabName = document.querySelector(`.tabs[role="tablist"] .tab[data-tab="${tab}"]`)?.textContent.trim() || tab;
    out.push({ el, title, key: (pane?.id || '') + '|' + (el.id || title) + '|' + n, tab, tabName, inView3D: tab === 'view3d' });
  });
  return out;
}
