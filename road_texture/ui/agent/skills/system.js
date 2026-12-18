// Settings, knowledge, analysis, projects, variables and chat skills.
// Settings: any control of any tab by its label or meaning ("set shadow quality to ultra", "turn on faster
// while moving", "exposure +20%", "press Export HTML"), console commands, shortcut actions.
// Knowledge: what the agent can do, how to do something (manual + controls + its own skills), what a
// control or feature is, where it is (tab › panel, or file:line in the code), the scene, the selection.
// Analysis: frame speed and what costs most, the scene's size, the program's code.

import * as L from '../lexicon.js';
import { wordFit, changeOf, resolveTargets } from '../brain.js';
import { contentWords } from '../language.js';
import { describeNP } from '../parser.js';
import { fmt, plural, thingNamed, controlHas, kelvinHex } from './registry.js';
import { senseOf } from '../senses.js';
import { phraseOf } from '../knowledge.js';
import { readStatement, checkStatement, findLayers, layerSize, colorFamily, toHex, boxGap } from '../conditions.js';
import { isPersonalChatText } from './conversation.js';

// controls the agent never presses by itself
const NO_PRESS = '#cleanupBtn, [data-up-go], [data-up-yes]';

const SET_ACTS = ['set', 'change', 'adjust', 'paint', 'color', 'colour', 'increase', 'decrease', 'enable', 'disable', 'toggle', 'switch', 'apply', 'make', 'press', 'run', 'start', 'stop', 'add', 'remove', 'use', 'reset', 'open', 'close', 'show', 'hide', 'check'];

// are all the words of a control's label in the sentence? (“set the LUT strength to 0.5”)
// the changes a plain “make it …” with nothing named makes to the live view's Look
const VIEW_CONCEPTS = new Set(['brightness', 'warmth', 'saturation', 'contrast', 'exposure']);
// words that say only “the light” / “the colours” and not which control
const GENERIC_SETTING_WORDS = new Set(['light', 'lighting', 'lights', 'colour', 'colours', 'color', 'colors', 'tone', 'tones', 'scene', 'view', 'viewport', 'everything', 'image', 'look', 'overall']);
// one-word labels many controls have: said alone they do not pick a control over the other words
const GENERIC_LABELS = new Set(['strength', 'quality', 'intensity', 'size', 'amount', 'speed', 'colour', 'color', 'height', 'width', 'rotation', 'scale', 'mode', 'type', 'opacity', 'radius', 'resolution', 'value', 'level', 'camera', 'preset', 'style', 'shape', 'length', 'depth', 'angle', 'distance', 'count', 'position', 'offset', 'spacing', 'density', 'detail', 'softness', 'scale', 'samples', 'format', 'source', 'target', 'name', 'time', 'light', 'look', 'view']);
function labelSaid(ctl, frame) {
  const t = String(frame.text || '').toLowerCase();
  const ws = String(ctl.label || '').toLowerCase().replace(/\(.*?\)/g, ' ').split(/[^a-z0-9]+/).filter(w => w.length > 1 && !L.STOP.has(w));
  return ws.length > 0 && ws.every(w => new RegExp(`\\b${w}`).test(t));
}
// the words of a frame that name a setting
function settingWords(frame) {
  const ws = [...(frame.target?.words || []), ...(frame.words || [])];
  return [...new Set(ws.filter(w => !L.STOP.has(w) && !['value', 'setting', 'option', 'button', 'control', 'slider', 'checkbox', 'toggle', 'switch', 'thing'].includes(w)))];
}

// a control whose whole name is said word for word when the parser read those words as something else (“set
// the shortest green to 20” — a colour, “press the day button” — a time of day, “press the left button” — a
// side): a name of two words or more, or one followed by “button” / “switch” …, of a kind the sentence can set
function namedControl(frame, K) {
  const t = ' ' + phraseOf(frame.text) + ' ';
  const press = ['press', 'run', 'open', 'close', 'click', 'hit', 'tap'].includes(frame.act) || /^(press|click|hit|tap|push)\b/.test(frame.verb || '');
  const bool = ['enable', 'disable', 'toggle', 'switch', 'start', 'stop'].includes(frame.act) || frame.onoff != null;
  for (const x of K.labelsSaidIn(frame.text)) {
    const marked = t.includes(' ' + x.phrase + ' button ') || t.includes(' ' + x.phrase + ' switch ') || t.includes(' ' + x.phrase + ' checkbox ') || t.includes(' ' + x.phrase + ' toggle ') || t.includes(' ' + x.phrase + ' slider ') || t.includes(' ' + x.phrase + ' tab ') || t.includes(' ' + x.phrase + ' setting ');
    if (x.n < 2 && !marked) continue;
    const k = x.ctl.kind;
    const fits = k === 'button' || k === 'tab' ? press || ['run', 'start', 'apply', 'enable'].includes(frame.act)
      : k === 'checkbox' || k === 'toggle' || k === 'radio' ? bool || press
      : k === 'range' || k === 'number' ? frame.values.length > 0 || ['increase', 'decrease'].includes(frame.act)
      : k === 'select' ? !!(frame.toText || (frame.toWords || []).length)
      : k === 'color' ? !!frame.color : false;
    if (fits) return x;
  }
  return null;
}

// does a question name anything of this program (a control's word, the manual's, a skill's)? With no words
// at all it does (“what is it?” is asked about what we talk about)
function explainable(frame, ctx) {
  const K = ctx.K;
  const ws = [...new Set([...(frame.target?.words || []), ...(frame.words || [])])].filter(w => !['do', 'does', 'mean', 'work', 'thing', 'you', 'your'].includes(w) && !L.STOP.has(w));
  if (!ws.length) return true;
  K._agSkillWords ??= new Set([...(ctx.skills?.list?.() || []).flatMap(s => contentWords(s.name, K.known)),
    ...Object.entries(L.CONCEPTS || {}).flatMap(([k, list]) => [k, ...list.flatMap(x => String(x).toLowerCase().split(/[^a-z0-9]+/))]).filter(w => w.length > 2)]);
  return ws.some(w => K.idf?.has?.(w) || K.manualIdf?.has?.(w) || K._agSkillWords.has(w) || (K.commands || []).some(c => String(c.cmd || '').split(' ').includes(w)));
}

// the command in “run the console command show all”, “type 'fps on' in the console”, “execute fps heat”
function commandText(text) {
  let t = String(text || '').trim().replace(/[.!?]+$/, '');
  const q = t.match(/[“"'`]([^”"'`]+)[”"'`]/);
  if (q) return q[1].trim();
  t = t.replace(/^(please\s+|can you\s+|could you\s+|would you\s+)+/i, '');
  t = t.replace(/^(run|execute|type|enter)\s+/i, '');
  t = t.replace(/^(the\s+)?(console\s+)?command\s+(called\s+|named\s+)?/i, '');
  t = t.replace(/^(command|console)\s+/i, '');
  t = t.replace(/\s+(in|on|into)\s+(the\s+)?console(\s+tab)?$/i, '').replace(/\s+please$/i, '');
  return t.trim();
}

export const systemSkills = [
  // ---------------------------------------------------------------- settings
  {
    id: 'settings.set', name: 'Change a setting', cat: 'settings', acts: SET_ACTS,
    summary: 'Changes any control of the program by its name or meaning: sliders and numbers (to a value, or up/down by an amount), on/off switches, choice lists, colours, and buttons.',
    how: 'Every control of every tab is read with its label, help text, panel and range (Knowledge). The words of the sentence (and its concepts: “brighter” → exposure/brightness) are matched against them by tf-idf; the best fitting control of the right kind is set the way a person would set it, so the program reacts as usual. Percentages on a 0–1 slider are read as a share of its range.',
    params: [{ name: 'control', type: 'control', label: 'Control' }, { name: 'value', type: 'any', label: 'Value' }],
    match(frame, ctx) {
      const K = ctx.K, words = settingWords(frame);
      const spoken = !words.length || frame.color ? namedControl(frame, K) : null;
      // (“make it brighter” with nothing else named: the live view's own Look)
      if (!words.length && !spoken && !frame.concepts.length && !frame.comparatives.some(c => VIEW_CONCEPTS.has(c.concept))) return null;
      const wantBool = ['enable', 'disable', 'toggle', 'switch', 'start', 'stop'].includes(frame.act) || frame.onoff != null;
      const wantPress = ['press', 'run', 'open', 'close'].includes(frame.act);
      const hasNum = frame.values.length > 0 || frame.factor != null || ['increase', 'decrease'].includes(frame.act) || frame.comparatives.some(c => c.act === 'adjust');
      const kinds = wantBool ? ['checkbox', 'toggle', 'radio'] : wantPress ? ['button', 'toggle', 'tab'] : frame.color ? ['color'] : frame.toWords ? ['select', 'toggle', 'radio', 'text'] : hasNum ? ['range', 'number'] : null;
      const concepts = [...frame.concepts, ...frame.comparatives.map(c => c.concept).filter(Boolean)];
      let res = K.controlsFor(words, { concepts, kinds, phrase: frame.target?.text || '' });
      if (!res.length && kinds) res = K.controlsFor(words, { concepts });
      // a slider whose whole name is said wins over a switch that only shares a word (“turn on wet roads”)
      else if (kinds && words.length && res.length && !labelSaid(res[0].ctl, frame)) {
        const any = K.controlsFor(words, { concepts });
        if (any.length && labelSaid(any[0].ctl, frame) && ['range', 'number', 'select', 'color'].includes(any[0].ctl.kind)) res = any;
      }
      let top = res[0] || null;
      if (spoken && (!top || !labelSaid(top.ctl, frame))) top = { ctl: spoken.ctl, score: 6, cover: 1 };
      // a control whose whole label is said word for word wins over one that only shares words with it (“remove
      // last” → Remove last, not Remove placed; “render 4k” → Render 4K; “download” → Download, not Download
      // 3D model). A one-word label that many controls could have (“strength”, “quality”) does not take a value
      // away from the control the other words name.
      {
        const said = K.labelsSaidIn(frame.text, kinds && res.length ? kinds : null);
        const best = said[0];
        if (best) {
          const topN = top ? (K.labelsSaidIn(frame.text).find(x => x.ctl === top.ctl)?.n || 0) : 0;
          const generic = best.n === 1 && !best.withPanel && ['range', 'number', 'select', 'color'].includes(best.ctl.kind) && GENERIC_LABELS.has(best.phrase);
          if (best.n > topN && !generic) {
            // (the same label in several panels: the one the ranking liked best)
            const same = said.filter(x => x.phrase === best.phrase && x.n === best.n).map(x => x.ctl);
            const pick = res.find(r => same.includes(r.ctl))?.ctl || same[0];
            top = { ctl: pick, score: Math.max(top?.score || 0, 6), cover: 1 };
          }
        }
      }
      // “make the light warmer”: when the words only say “the light”, the change's own concept names the control (Warmth)
      const cc = frame.comparatives.map(c => c.concept).filter(Boolean);
      if (cc.length && (words.length ? words.every(w => GENERIC_SETTING_WORDS.has(w)) : cc.some(c => VIEW_CONCEPTS.has(c)))) {
        const fit = K.scanControls().filter(c => (c.kind === 'range' || c.kind === 'number') && cc.includes(String(c.label || '').toLowerCase().trim()));
        const named = fit.find(c => /^lk_/.test(c.id || '')) || fit[0];
        if (named) top = { ctl: named, score: Math.max(6, top?.score || 0), cover: 1 };
      }
      if (!top) return null;
      const ctl = top.ctl;
      // (Clean up empties the session trash and Update restarts the program: their own skills ask or leave them to you)
      if (ctl.el?.matches?.(NO_PRESS)) return null;
      let score = 0.55 + Math.min(1, top.score / 6) * 0.8 + top.cover * 0.3;
      if (res[1] && res[1].score > top.score * 0.92 && res[1].ctl.label !== ctl.label) score -= 0.15;
      // a part about a Template node is the Template's; one about a picture the agent made (“make it golden”,
      // “strength 1.5” after a render) is the picture's — a control only when its own name is said
      const sn = senseOf(frame, ctx).sense;
      if (sn === 'node') return null;
      // (“set exposure to 1” names the control and a value: the control; “add some vignette” is the picture's)
      if (sn === 'render' && !(labelSaid(ctl, frame) && (frame.values.length || frame.toText || frame.onoff != null))) score -= 0.7;
      // (“make the house golden” names a scene object: its own skills, unless the control's whole name is said)
      if (sn === 'objects' && !labelSaid(ctl, frame)) score -= 0.5;
      // (“make the table glossy”, “make the sign glow red”: a thing is named that the control is not about — even
      // with no such thing in the scene the object's own skill answers)
      { const th = thingNamed(frame); if (th && !controlHas(ctl, th)) score -= 0.6; }
      // (“the walls warm white”: a colour is no value for a switch or a button)
      if ((frame.color || frame.kelvin) && ['checkbox', 'toggle', 'radio', 'button', 'tab'].includes(ctl.kind)) score -= 0.7;
      // (“the lamp 50% transparent”: a finish is said that the control is not about)
      { const fin = /\b(transparent|translucent|opaque|see-through|glossy|matte|matt|shiny|metallic|chrome|reflective|polished)\b/i.exec(frame.text); if (fin && !controlHas(ctl, fin[1].toLowerCase())) score -= 0.5; }
      // (“change the lamp colour to white” is the control; “paint it white” paints objects)
      if (['paint', 'color', 'colour'].includes(frame.act) && !labelSaid(ctl, frame)) score -= 0.4;
      // what value
      const args = { controlId: ctl.id, label: ctl.label, where: K.where(ctl) };
      const v = frame.values[0];
      if (ctl.kind === 'checkbox' || ctl.kind === 'toggle' || ctl.kind === 'radio') {
        args.value = frame.onoff != null ? frame.onoff : frame.act === 'disable' || frame.act === 'stop' || frame.act === 'remove' || frame.act === 'hide' ? false : frame.act === 'toggle' ? !K.valueOf(ctl) : true;
      } else if (ctl.kind === 'select') {
        const o = K.optionFor(ctl, frame.toWords || words, frame.toText || '');
        if (o) { args.value = o.value; args.valueLabel = o.label; }
        else if (['increase', 'decrease'].includes(frame.act) || frame.comparatives.length) { const i = ctl.options.findIndex(x => x.value === K.valueOf(ctl)); const d = (frame.comparatives[0]?.dir ?? (frame.act === 'decrease' ? -1 : 1)); const o2 = ctl.options[Math.max(0, Math.min(ctl.options.length - 1, i + d))]; args.value = o2.value; args.valueLabel = o2.label; }
        else return { score: score - 0.2, args, ask: { question: `${ctl.label}: which one?`, options: ctl.options.slice(0, 10).map(o => ({ label: o.label, value: o.value })), slot: 'value' } };
      } else if (ctl.kind === 'color') {
        // (“change the lamp colour to warm white”: a light colour by its name)
        if (!frame.color && frame.kelvin) args.value = kelvinHex(frame.kelvin), args.how = `${frame.kelvin} K`;
        else if (!frame.color) return { score: score - 0.3, args, why: 'No colour given.' };
        else args.value = frame.color;
      } else if (ctl.kind === 'range' || ctl.kind === 'number') {
        // worked out in the unit the slider shows (a Look slider keeps hundredths)
        const us = K.userScale(ctl), lo = ctl.min != null ? ctl.min / us : null, hi = ctl.max != null ? ctl.max / us : null;
        const now = (K.valueOf(ctl) ?? 0) / us, span = (hi ?? 100) - (lo ?? 0);
        if (v && (v.mode === 'to' || (!v.mode && !['increase', 'decrease'].includes(frame.act) && !frame.comparatives.length && v.unit !== '%'))) {
          let n = v.num;
          if (v.unit === 'percent' || v.unit === '%') { if (hi != null && hi <= 10 && !/%/.test(ctl.label)) n = (lo ?? 0) + span * v.num / 100; }
          // (“contrast to 0.2” on a slider that shows whole numbers −100…+100 or a %: a share, +20)
          else if (!v.unit && Math.abs(n) < 1 && n !== 0 && !Number.isInteger(n) && hi != null && hi - (lo ?? 0) >= 50 && /^\s*[+−-]?\d+\s*%?\s*$/.test(K.shownOf?.(ctl)?.textContent || '')) { n = n * 100; args.how = `${v.num} read as ${fmt(n, 0)}`; }
          args.value = n;
        } else if (!v && !frame.comparatives.length && (frame.onoff != null || frame.act === 'disable' || /^(turn on|switch on|enable|activate)$/.test(frame.verb || ''))) {
          // a slider turned on or off (“turn on wet roads”): half way up when it is off, back to none when off
          const on = frame.onoff ?? frame.act !== 'disable', none = lo != null && lo < 0 ? 0 : (lo ?? 0);
          args.value = on ? (now > none ? now : none + ((hi ?? 100) - none) * 0.5) : none;
          args.how = on ? (now > none ? 'already on' : 'on: half way') : 'off';
        } else if (frame.act === 'set' && !v && !frame.comparatives.length) {
          return { score: score - 0.25, args, ask: null, why: `${ctl.label}: no value given.` , need: 'value' };
        } else {
          const ch = changeOf(frame, { dir: frame.act === 'decrease' ? -1 : frame.comparatives[0]?.dir });
          if (ch.absolutePct != null) args.value = /%/.test(ctl.label) || (hi ?? 0) > 10 ? ch.absolutePct : (lo ?? 0) + span * ch.absolutePct / 100;
          else if (v && !v.unit && v.mode === 'by') args.value = now + v.num * (frame.act === 'decrease' ? -1 : 1);
          // (a slider that goes below zero, Warmth −100…+100: a step along it, so “warmer” is warmer from any value)
          else if (lo != null && lo < 0) args.value = now + span * (ch.factor - 1) * 0.5;
          else args.value = Math.abs(now) > 1e-6 ? now * ch.factor : (lo ?? 0) + span * (ch.factor - 1) * 0.5;
          if (typeof args.value === 'number') args.value = Math.max(lo ?? -Infinity, Math.min(hi ?? Infinity, args.value));
          args.how = ch.how;
        }
      } else if (ctl.kind === 'button' || ctl.kind === 'tab') {
        args.press = true; if (!wantPress && !['run', 'start', 'apply', 'make', 'enable'].includes(frame.act)) score -= 0.25;
      } else if (ctl.kind === 'text') {
        if (frame.name || frame.quote || frame.toText) args.value = frame.quote || frame.name || frame.toText; else score -= 0.4;
      }
      // a control said by its whole name with what it is (“press the create camera button”, “turn on the sharp when
      // still switch”), or by a name of three words or more that it can take (“turn on the render when still”, “set
      // the dash saudi 2 to 9.2”): the person points at that control, so another skill sharing a word gives way
      {
        const x = K.labelsSaidIn(frame.text).find(y => y.ctl === ctl), tt = ' ' + phraseOf(frame.text) + ' ';
        const marked = x && / (button|switch|checkbox|toggle|slider|tab|setting) /.test(tt.slice(tt.indexOf(' ' + x.phrase + ' ') + x.phrase.length + 1, tt.indexOf(' ' + x.phrase + ' ') + x.phrase.length + 12));
        const takes = ctl.kind === 'button' || ctl.kind === 'tab' ? false : args.value !== undefined;
        if (x && x.n >= 2 && (marked && (args.press || args.value !== undefined) || x.n >= 3 && takes)) score = Math.max(score, 2.3);
      }
      return { score, args, why: `Best control: “${ctl.label}” (${K.where(ctl)}), match ${top.score.toFixed(2)}${res[1] ? `; next “${res[1].ctl.label}” ${res[1].score.toFixed(2)}` : ''}.` };
    },
    async run(args, ctx) {
      const K = ctx.K;
      const ctl = K.scanControls(true).find(c => (args.controlId && c.id === args.controlId) || (!args.controlId && c.label === args.label));
      if (!ctl) return { ok: false, text: `I could not find “${args.label}” any more.` };
      if (args.press && ctl.el?.matches?.(NO_PRESS)) return { ok: false, text: `I do not press “${ctl.label}” myself: ${ctl.el.id === 'cleanupBtn' ? 'it frees disk space at once, the session trash too (say “clean up” and I ask first)' : 'it closes the program to update it'}.` };
      if (args.press) { ctl.el.click(); return { text: `Pressed “${ctl.label}” (${K.where(ctl)}).` }; }
      if (args.value === undefined) return { ok: false, text: `What should “${ctl.label}” be?` };
      const before = K.valueOf(ctl);
      const r = await K.setValueChecked(ctl, args.value);
      const show = x => K.displayValue(ctl, x);
      return { text: `${ctl.label}: ${show(r.from)} → ${show(r.to)}${args.how ? ' (' + args.how + ')' : ''}. (${K.where(ctl)})`, changes: [{ what: ctl.label, from: show(r.from), to: show(r.to) }],
        undo: () => K.setValue(ctl, before, { raw: true }), value: r.to, verify: () => K.valueOf(ctl) === r.to || `it reads ${show(K.valueOf(ctl))}` };
    },
  },
  {
    id: 'settings.command', name: 'Run a console command', cat: 'settings', acts: ['run', 'execute', 'enable', 'disable', 'set', 'find', 'press'], anyAct: true,
    summary: 'Runs one of the console’s commands (fps, meshlet …, occlusion …, frame, isolate, view ortho …) — typed as is, or found by its description.',
    params: [{ name: 'command', type: 'text', label: 'Command' }],
    match(frame, ctx) {
      const raw = commandText(frame.text);
      const first = raw.split(/\s+/)[0]?.toLowerCase();
      const cmds = (typeof window !== 'undefined' ? window.RTA_CONSOLE_COMMANDS : null) || [];
      const exact = cmds.find(c => c.cmd && (raw.toLowerCase() === c.cmd.toLowerCase() || raw.toLowerCase().startsWith(c.cmd.toLowerCase() + ' ')));
      // "clear the console" is the command "clear": words that only name the console are not its arguments
      const cmdText = exact && /^\S+\s+(the\s+)?(console|console'?s? output|log|output|command (line|tab))\s*[.!]?$/i.test(raw) ? exact.cmd : raw;
      // (“run the console command …”, “type fps on in the console”: said to be a command, it beats a control)
      const said = /^(please\s+|can you\s+|could you\s+)*(run|execute|command|type|enter)\b/i.test(frame.text) || /\b(console|command)\b/i.test(frame.text) && raw !== frame.text.trim();
      if (exact && exact.cmd === 'cleanup') return null;      // (asked first by Clean up's own skill)
      if (exact) return { score: said ? (/\b(console|command)\b/i.test(frame.text) ? 1.95 : 1.9) : 1.25, args: { command: cmdText }, why: `A console command: ${exact.cmd}.` };
      if ((/^(run|execute)\b/i.test(frame.text) || said) && first) {
        const best = ctx.K.commandsFor(contentWords(raw, ctx.K.known)).find(x => x.kind === 'command');
        if (best) return { score: 0.9, args: { command: best.item.cmd }, why: `Closest command: ${best.item.cmd}.` };
      }
      return null;
    },
    async run(args) {
      if (!window.rtaRunConsoleCommand) return { ok: false, text: 'The console is not ready.' };
      const out = await window.rtaRunConsoleCommand(args.command);
      const text = typeof out === 'string' ? out : Array.isArray(out) ? out.join('\n') : '';
      return { text: `Ran “${args.command}”.${text ? '\n' + text.slice(0, 1200) : ' (Its answer is in the console’s Command tab.)'}` };
    },
  },
  {
    id: 'settings.action', name: 'Run a shortcut action', cat: 'settings', acts: SET_ACTS.filter(a => !['paint', 'color', 'colour'].includes(a)).concat(['frame', 'go', 'play', 'undo', 'redo']),
    summary: 'Runs any action of the Shortcuts list by its name (the same as pressing its key).',
    params: [{ name: 'action', type: 'text', label: 'Action id' }],
    match(frame, ctx) {
      const words = settingWords(frame).concat(frame.verb ? [frame.verb] : []);
      const best = ctx.K.commandsFor(words).find(x => x.kind === 'action');
      if (!best || best.score < 0.5 || best.item.id === 'win.cleanup') return null;
      return { score: 0.4 + Math.min(0.7, best.score * 0.6), args: { action: best.item.id, label: best.item.label }, why: `Shortcut action “${best.item.label}”.` };
    },
    async run(args) { window.rtaShortcuts?.runAction?.(args.action); return { text: `Ran “${args.label || args.action}”.` }; },
  },
  {
    id: 'settings.show', name: 'Show where a setting is', cat: 'settings', acts: ['show_me', 'find', 'open', 'go'],
    summary: 'Opens the tab and the panel of a control and points at it.',
    params: [{ name: 'controlId', type: 'text', label: 'Control id' }],
    match(frame, ctx) {
      const words = settingWords(frame);
      if (!words.length) return null;
      const res = ctx.K.controlsFor(words, { concepts: frame.concepts });
      if (!res.length) return null;
      return { score: 0.55 + Math.min(0.6, res[0].score / 8), args: { controlId: res[0].ctl.id, label: res[0].ctl.label } };
    },
    async run(args, ctx) {
      const ctl = ctx.K.scanControls(true).find(c => c.id === args.controlId || c.label === args.label);
      if (!ctl) return { ok: false, text: 'I lost that control.' };
      revealControl(ctl);
      return { text: `Here it is: “${ctl.label}” — ${ctx.K.where(ctl)}.` };
    },
  },

  // ---------------------------------------------------------------- knowledge
  {
    id: 'help.capabilities', name: 'What I can do', cat: 'knowledge', kinds: ['question'], acts: ['help', 'know'],
    summary: 'Lists what the agent can do, by category, with examples.',
    match(frame) { return frame.qword === 'capabilities' || /^(help|what can you do|what do you do|what (?:are|is) your (?:skills?|abilities|commands)|which skills|what skills|list (?:your|all|the) skills|show (?:me )?(?:your|all|the) skills|skills|commands)\b/i.test(frame.text) ? { score: 1.8, args: {}, sure: true } : null; },
    async run(args, ctx) {
      const cats = ctx.skills.byCategory();
      const lines = [];
      for (const [cat, list] of cats) if (list.length) lines.push(`• ${cat[0].toUpperCase() + cat.slice(1)}: ${list.slice(0, 6).map(s => s.name).join(', ')}${list.length > 6 ? '…' : ''}`);
      return { text: `I know ${ctx.K.summary().controls} controls, ${ctx.K.commands.length} console commands and ${ctx.skills.list().length} skills. Things I can do:\n${lines.join('\n')}\n\nTry: “make the chairs 20% bigger”, “put the lamp on the table”, “golden hour”, “render with passes”, “why is it slow?”, “how do I export to HTML?”. The Skills view lists all of them with their code.`, answer: true };
    },
  },
  {
    id: 'help.howto', name: 'How do I …', cat: 'knowledge', kinds: ['question'], acts: [],
    summary: 'Answers “how do I …” from the manual and the program’s controls, and offers to do it when a skill can.',
    match(frame) { return frame.kind === 'question' && (frame.qword === 'howto' || frame.qword === 'how') ? { score: 1.3, args: { frame } } : null; },
    async run(args, ctx) {
      const f = args.frame, K = ctx.K, words = [...new Set([...(f.words || []), ...(f.target?.words || []), ...(f.verb ? [f.verb] : []), ...(f.act ? [f.act] : [])])];
      const man = K.manualFor(words, 2), ctls = K.controlsFor(words, { concepts: f.concepts, limit: 3 });
      const parts = [];
      for (const m of man) parts.push(`📖 ${m.p.chapter}${m.p.sub ? ' › ' + m.p.sub : ''}: ${m.p.text}`);
      if (ctls.length) parts.push('Controls: ' + ctls.map(c => `“${c.ctl.label}” (${K.where(c.ctl)})`).join('; ') + '.');
      // can a skill do it? the same words as a command
      const cmd = { ...f, kind: 'command', act: f.act || f.verb || 'set', question: false };
      ctx.frame = cmd; ctx._targets = new Map();
      const best = ctx.brain.candidates(cmd, ctx).find(c => c.skill.cat !== 'knowledge' && c.score >= 1);
      const offer = best ? { label: `Do it: ${best.skill.name}`, skill: best.skill.id, args: best.args } : null;
      if (!parts.length && !offer) return { text: 'I did not find that in the manual or the controls. Try other words, or ask “what can you do?”.', answer: true };
      return { text: parts.join('\n\n') || 'I can do that for you:', answer: true, offer };
    },
  },
  {
    id: 'help.explain', name: 'Explain a feature', cat: 'knowledge', kinds: ['question'], acts: ['explain', 'tell', 'describe'],
    summary: 'Explains what a control, feature or piece of code is: its help text, the manual, and the code it lives in.',
    match(frame, ctx) {
      // (“what is the meaning of life”, “tell me a joke”: nothing of this program is named — not mine to explain)
      if (ctx?.K && !explainable(frame, ctx)) return null;
      if (frame.kind === 'question' && ['what', 'which', 'why', 'who', 'yesno'].includes(frame.qword) && !/\bselected\b|\bin the scene\b|\btime is it\b/.test(frame.text)) return { score: 1.05, args: { frame } };
      if (['explain', 'tell', 'describe'].includes(frame.act) && !/\bscene\b/.test(frame.text)) return { score: 1.2, args: { frame } };
      return null;
    },
    async run(args, ctx) {
      const f = args.frame, K = ctx.K, words = [...new Set([...(f.target?.words || []), ...(f.words || [])])].filter(w => !['do', 'does', 'mean', 'work', 'thing'].includes(w));
      if (!words.length) return { text: 'What should I explain? Name a feature, a control or a part of the program.', answer: true };
      const parts = [];
      const ctl = K.controlsFor(words, { concepts: f.concepts, limit: 1 })[0];
      if (ctl && ctl.cover >= 0.5) parts.push(`⚙ “${ctl.ctl.label}” (${K.where(ctl.ctl)})${ctl.ctl.desc ? ': ' + ctl.ctl.desc : ''}${ctl.ctl.kind === 'range' || ctl.ctl.kind === 'number' ? ` — now ${K.valueText(ctl.ctl)}` : ctl.ctl.kind === 'checkbox' || ctl.ctl.kind === 'toggle' ? ` — now ${K.valueOf(ctl.ctl) ? 'on' : 'off'}` : ''}`);
      for (const m of K.manualFor(words, 2)) parts.push(`📖 ${m.p.chapter}${m.p.sub ? ' › ' + m.p.sub : ''}: ${m.p.text}`);
      const sk = ctx.skills.list().filter(s => contentWords(s.name, K.known).some(w => words.includes(w)) || contentWords(s.summary, K.known).filter(w => words.includes(w)).length >= 2)[0];
      if (sk) parts.push(`🧠 My skill “${sk.name}”: ${sk.summary}`);
      const code = K.codeFor(words, 2).filter(c => c.hit >= Math.min(2, words.length) && c.e.doc);
      for (const c of code) parts.push(`⌨ ${c.e.name} — ${c.e.file}:${c.e.line}: ${c.e.doc}`);
      if (!parts.length) return { text: `I don’t know “${words.join(' ')}” yet. I read every control, the manual and the code; nothing matched closely.`, answer: true };
      return { text: parts.join('\n\n'), answer: true };
    },
  },
  {
    id: 'help.where', name: 'Where is …', cat: 'knowledge', kinds: ['question'], acts: ['find'],
    summary: 'Says where a control is (tab › panel) and opens it, or where something is in the code (file:line).',
    match(frame) { return frame.kind === 'question' && frame.qword === 'where' ? { score: 1.35, args: { frame } } : null; },
    async run(args, ctx) {
      const f = args.frame, K = ctx.K, words = [...new Set([...(f.target?.words || []), ...(f.words || [])])];
      if (/\b(code|file|function|implemented|written|source)\b/.test(f.text)) {
        const hits = K.codeFor(words.filter(w => !['code', 'file', 'function', 'implement', 'write', 'source'].includes(w)), 5);
        if (!hits.length) return { text: 'I did not find it in the code index.', answer: true };
        return { text: 'In the code:\n' + hits.map(h => `• ${h.e.name} (${h.e.kind}) — ${h.e.file}:${h.e.line}${h.e.doc ? ' — ' + h.e.doc.slice(0, 140) : ''}`).join('\n'), answer: true };
      }
      const t = ctx.resolve(f.target, f);
      if (t.ids.length && t.how !== 'selection') {
        const b = K.boxOf(t.ids[0]), c = b?.getCenter(new ctx.THREE.Vector3());
        window.rta3DView?.focusLayers?.(t.ids);
        return { text: `${t.label} — ${c ? `at (${fmt(c.x)}, ${fmt(c.y)}, ${fmt(c.z)})` : 'in the scene'}. I put the camera on ${t.ids.length === 1 ? 'it' : 'them'}.`, answer: true, focus: t.ids };
      }
      const ctl = K.controlsFor(words, { concepts: f.concepts, limit: 1 })[0];
      if (!ctl) return { text: 'I could not find it.', answer: true };
      revealControl(ctl.ctl);
      return { text: `“${ctl.ctl.label}” is in ${K.where(ctl.ctl)}. I opened it for you.`, answer: true };
    },
  },
  {
    id: 'info.count', name: 'Count objects', cat: 'knowledge', kinds: ['question'], acts: ['count', 'list'],
    summary: 'How many objects of a kind there are (“how many chairs?”), or lists them.',
    match(frame) { return frame.qword === 'count' || frame.act === 'count' || frame.act === 'list' && !/project|scene|skill|command/.test(frame.text) ? { score: 1.4, args: { frame } } : null; },
    async run(args, ctx) {
      const f = args.frame, layers = ctx.K.layers();
      if (!ctx.K.scene) return { text: 'No scene is open.', answer: true };
      if (!f.target || !f.target.words.filter(w => !['object', 'thing', 'item', 'layer'].includes(w)).length) {
        const vis = layers.filter(l => l.visible !== false).length, types = {};
        for (const l of layers) types[l.role || 'other'] = (types[l.role || 'other'] || 0) + 1;
        return { text: `The scene “${ctx.K.scene.name}” has ${plural(layers.length, 'object')} (${vis} visible): ${Object.entries(types).map(([k, n]) => `${n} ${window.rtaSceneAPI?.roleNames?.[k] || k}`).join(', ')}.`, answer: true };
      }
      const np = { ...f.target, all: true };
      const r = ctx.resolve(np, f);
      const names = r.ids.map(id => layers.find(l => l.id === id)?.name).filter(Boolean);
      return { text: r.ids.length ? `${plural(r.ids.length, describeNP(f.target).replace(/^all /, ''))}: ${names.slice(0, 12).join(', ')}${names.length > 12 ? '…' : ''}.` : `There are no ${describeNP(f.target)} in this scene.`, answer: true, focus: r.ids, focusLabel: describeNP(f.target) };
    },
  },
  {
    id: 'info.selection', name: 'What is selected', cat: 'knowledge', kinds: ['question'], acts: [],
    summary: 'Says what is selected, with names, types and sizes.',
    match(frame) { return frame.kind === 'question' && (/\bselect(ed|ion)\b/.test(frame.text) || ['what', 'which'].includes(frame.qword) && /\b(did|have|has)\s+(i|we|you)\s+select\b/.test(frame.text)) ? { score: 1.5, args: {} } : null; },
    async run(args, ctx) {
      const ids = window.rtaSceneAPI?.selectedIds || [], layers = ctx.K.layers();
      if (!ids.length) return { text: 'Nothing is selected.', answer: true };
      const lines = ids.slice(0, 10).map(id => { const l = layers.find(x => x.id === id), b = ctx.K.boxOf(id), s = b?.getSize(new ctx.THREE.Vector3()); return `• ${l?.name || id}${l?.role ? ' (' + (window.rtaSceneAPI?.roleNames?.[l.role] || l.role) + ')' : ''}${s ? ` — ${fmt(s.x)} × ${fmt(s.y)} × ${fmt(s.z)} m` : ''}`; });
      return { text: `${plural(ids.length, 'object')} selected:\n${lines.join('\n')}${ids.length > 10 ? '\n…' : ''}`, answer: true, focus: ids };
    },
  },
  {
    id: 'info.scene', name: 'Describe the scene', cat: 'knowledge', kinds: ['question'], acts: ['explain', 'describe', 'tell', 'analyze'],
    summary: 'Describes the open scene: objects by type and group, its size, the light, the camera.',
    match(frame) { return /\b(scene|project)\b/.test(frame.text) && (frame.kind === 'question' && ['what', 'how', 'which', 'yesno'].includes(frame.qword) || ['explain', 'describe', 'tell'].includes(frame.act)) ? { score: 1.45, args: {} } : null; },
    async run(args, ctx) {
      const K = ctx.K, doc = K.scene;
      if (!doc) return { text: 'No scene is open right now.', answer: true };
      const layers = K.layers(), types = {}, groups = {};
      for (const l of layers) { types[l.role || 'other'] = (types[l.role || 'other'] || 0) + 1; if (l.object_group) groups[l.object_group] = (groups[l.object_group] || 0) + 1; }
      const box = window.rta3DView?.world ? new ctx.THREE.Box3().setFromObject(window.rta3DView.world) : null, s = box && !box.isEmpty() ? box.getSize(new ctx.THREE.Vector3()) : null;
      const st = window.view3dControl?.stats?.();
      const time = document.querySelector('[data-time3d][aria-pressed="true"]')?.textContent?.trim();
      const lines = [`“${doc.name}”: ${plural(layers.length, 'object')} — ${Object.entries(types).map(([k, n]) => `${n} ${window.rtaSceneAPI?.roleNames?.[k] || k}`).join(', ')}.`];
      if (Object.keys(groups).length) lines.push('Groups: ' + Object.entries(groups).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([g, n]) => `${g} (${n})`).join(', ') + '.');
      if (s) lines.push(`About ${fmt(s.x, 0)} × ${fmt(s.z, 0)} m, ${fmt(s.y, 0)} m high.`);
      if (st) lines.push(`${st.triangles.toLocaleString('en-US')} triangles in ${st.meshes} meshes, ${st.textures} textures.`);
      if (time) lines.push(`Light: ${time}.`);
      return { text: lines.join('\n'), answer: true };
    },
  },
  {
    id: 'info.state', name: 'Current state', cat: 'knowledge', kinds: ['question'], acts: [],
    summary: 'Answers “is X on?”, “what is the exposure?”, “what time is it?” from the program’s current values.',
    match(frame, ctx) {
      if (frame.kind !== 'question') return null;
      if (isPersonalChatText(frame.raw || frame.text)) return null;
      if (/\btime\b/.test(frame.text) && /\b(what|which)\b/.test(frame.text)) return { score: 1.4, args: { time: true } };
      // "what does X do?" / "what is X for?" asks for an explanation (help.explain), not the value
      if (/\b(do|does|did|mean|means|meant|purpose|works?)\b|\bfor\s*\??\s*$/.test(frame.text)) return null;
      // (“what is a decal?”: what a thing is, not a value)
      if (/^\s*what\s+(is|are)\s+(a|an)\b/.test(frame.text)) return null;
      const res = ctx.K.controlsFor(settingWords(frame), { concepts: frame.concepts, limit: 1 });
      if (!res.length || res[0].cover < 0.6) return null;
      // (“what is the walk simulation?”: a switch or a button has no value to tell — “is it on?” asks its state)
      if (frame.qword !== 'yesno' && ['button', 'toggle', 'checkbox', 'tab'].includes(res[0].ctl.kind) && !/\b(on|off|enabled|disabled|active)\s*\??\s*$/.test(frame.text)) return null;
      return { score: 1.15 + (frame.qword === 'yesno' ? 0.15 : 0), args: { controlId: res[0].ctl.id, label: res[0].ctl.label } };
    },
    async run(args, ctx) {
      if (args.time) return { text: `The scene’s light is ${document.querySelector('[data-time3d][aria-pressed="true"]')?.textContent?.trim() || 'day'}.`, answer: true };
      const ctl = ctx.K.scanControls().find(c => c.id === args.controlId || c.label === args.label);
      if (!ctl) return { text: 'I lost that control.', answer: true };
      return { text: `${ctl.label} is ${ctx.K.displayValue(ctl)} (${ctx.K.where(ctl)}).`, answer: true };
    },
  },
  {
    id: 'info.check', name: 'Check or measure', cat: 'knowledge', kinds: ['question'], acts: [], remember: false,
    summary: 'Answers yes/no questions (“is it night?”, “is the garage red?”, “is the tower taller than the house?”) and measures (“how tall is the tower?”, “how far is X from Y?”, “what colour is X?”, “which object is next to X?”, “which is the tallest?”).',
    match(frame, ctx) {
      if (frame.kind !== 'question') return null;
      const t = String(frame.text || '').trim();
      // yield meshlet status/enabled questions to view.meshlets
      if (/\b(meshlets?|nanite|cluster(ed)? (lod|dag))\b/i.test(t) && !/\bhow (tall|high|wide|big|far)\b/i.test(t)) return null;
      // 1. Measures: size, distance, colour, superlative, near/next to
      const mSize = t.match(/\bhow\s+(tall|high|wide|narrow|long|deep|big|large|small)\s+(?:is|are)\s+(.+?)\s*\??$/i);
      if (mSize) return { score: 1.85, args: { mode: 'size', dim: mSize[1].toLowerCase(), target: mSize[2].trim() }, sure: true, why: `Measure ${mSize[1]}.` };
      const mDist = t.match(/\bhow\s+(?:far|close)(?:\s+apart)?\s+(?:is|are)\s+(.+?)\s+(?:from|to|and)\s+(.+?)\s*\??$/i)
        || t.match(/\bdistance\s+(?:between|from)\s+(.+?)\s+(?:and|to)\s+(.+?)\s*\??$/i);
      if (mDist) return { score: 1.85, args: { mode: 'distance', a: mDist[1].trim(), b: mDist[2].trim() }, sure: true, why: 'Measure distance.' };
      // (“what is the height of the tower?”, “what are the dimensions of the garage?”)
      const mSizeOf = t.match(/^(?:what|tell me)\s+(?:is|are|was)\s+the\s+(height|width|length|depth|size|dimensions?|measurements?)\s+of\s+(.+?)\s*\??$/i);
      if (mSizeOf) {
        const w = mSizeOf[1].toLowerCase(), dim = { height: 'tall', width: 'wide', length: 'long', depth: 'deep' }[w] || 'big';
        return { score: 1.85, args: { mode: 'size', dim, target: mSizeOf[2].trim() }, sure: true, why: `Measure ${w}.` };
      }
      // (“how far away is the tower?”: from where the camera is)
      const mAway = t.match(/^how\s+far(?:\s+away)?\s+(?:is|are)\s+(.+?)(?:\s+(?:away|from\s+(?:me|here|the\s+camera|the\s+view)))?\s*\??$/i);
      if (mAway && !/\s(?:from|to|and)\s/i.test(mAway[1])) return { score: 1.85, args: { mode: 'away', target: mAway[1].trim() }, sure: true, why: 'Measure distance from the camera.' };
      const mCol = t.match(/\bwhat\s+colou?rs?\s+(?:is|are)\s+(.+?)\s*\??$/i) || t.match(/^what\s+(?:is|are)\s+the\s+colou?rs?\s+of\s+(.+?)\s*\??$/i);
      if (mCol) return { score: 1.85, args: { mode: 'color', target: mCol[1].trim() }, sure: true, why: 'Read colour.' };
      if (frame.target?.near && /\b(which|what)\b/i.test(t)) {
        return { score: 1.85, args: { mode: 'near', np: frame.target }, sure: true, why: 'Find nearby objects.' };
      }
      // (“what is near the tower?”, “what is next to the house?”: any object near it)
      const mNearQ = t.match(/^(?:what|which\s+objects?|which\s+things?|what\s+objects?)\s+(?:is|are)\s+(near(?:\s+to)?|close\s+to|next\s+to|beside|by)\s+(.+?)\s*\??$/i);
      if (mNearQ) {
        const ref = frame.target?.near?.np || frame.object2 || frame.target;
        if (ref?.words?.length) return { score: 1.85, args: { mode: 'near', np: { words: ['object'], raw: ['objects'], all: true, near: { np: ref, rel: /^(next|beside|by)/i.test(mNearQ[1]) ? 'beside' : 'near', dist: null } } }, sure: true, why: 'Find nearby objects.' };
      }
      // (“is it day or night?”: which one it is)
      if (/^is\s+it\s+(?:day|night|dawn|morning|evening|golden\s+hour)(?:\s*,)?\s+or\s+(?:day|night|dawn|morning|evening|golden\s+hour)\s*\??$/i.test(t)) {
        return { score: 1.85, args: { mode: 'time' }, sure: true, why: 'Say the time of day.' };
      }
      const sup = frame.target?.superlative || frame.superlative;
      if (sup && /\b(which|what)\b/i.test(t)) {
        const np = frame.target?.superlative ? frame.target : { ...(frame.target || { words: [], raw: [] }), superlative: sup };
        if (!np.words?.length) np.words = ['object'];
        return { score: 1.8, args: { mode: 'superlative', np, sup }, sure: true, why: `Find the ${sup.word}.` };
      }
      // 2. Yes/no checks from readStatement (yield plain control switch checks to info.state)
      const st = readStatement(t, ctx);
      if (st && st.kind !== 'ctlBool') {
        return { score: st.kind === 'ctlNum' ? 1.5 : 1.8, args: { mode: 'yesno', st }, sure: true, why: 'Check current state.' };
      }
      return null;
    },
    async run(args, ctx) {
      if (args.mode === 'yesno') {
        const r = checkStatement(args.st, ctx);
        if (!r.known) return { text: r.says, answer: true };
        return { text: `${r.value ? 'Yes' : 'No'} — ${r.says}.`, answer: true, focus: r.ids?.length ? r.ids : undefined };
      }
      if (args.mode === 'size') {
        const ls = findLayers(args.target, ctx, { includeHidden: true });
        if (!ls.length) return { text: `I could not find “${args.target}”.`, answer: true };
        const sz = layerSize(ls[0], ctx);
        if (!sz) return { text: `I could not measure ${ls[0].name}.`, answer: true };
        const ids = [ls[0].id];
        if (['big', 'large', 'small'].includes(args.dim)) {
          return { text: `${ls[0].name} is ${fmt(sz.width, 2)} × ${fmt(sz.height, 2)} × ${fmt(sz.depth, 2)} m (W × H × D).`, answer: true, focus: ids };
        }
        const wordMap = { tall: 'tall', high: 'high', wide: 'wide', narrow: 'wide', long: 'long', deep: 'deep' };
        return { text: `${ls[0].name} is ${fmt(sz[args.dim], 2)} m ${wordMap[args.dim] || args.dim}.`, answer: true, focus: ids };
      }
      if (args.mode === 'distance') {
        const la = findLayers(args.a, ctx, { includeHidden: true });
        const lb = findLayers(args.b, ctx, { includeHidden: true });
        if (!la.length) return { text: `I could not find “${args.a}”.`, answer: true };
        if (!lb.length) return { text: `I could not find “${args.b}”.`, answer: true };
        const ba = ctx.K.boxOf(la[0].id), bb = ctx.K.boxOf(lb[0].id);
        if (!ba || !bb || !ctx.THREE) return { text: 'I could not read their positions yet.', answer: true };
        const ca = ba.getCenter(new ctx.THREE.Vector3()), cb = bb.getCenter(new ctx.THREE.Vector3());
        const gap = boxGap(ba, bb), center = ca.distanceTo(cb);
        return {
          text: `${la[0].name} and ${lb[0].name} are ${gap <= 0.01 ? 'touching (0 m gap' : `${fmt(gap, 2)} m apart (${fmt(gap, 2)} m gap`}, ${fmt(center, 2)} m center-to-center).`,
          answer: true,
          focus: [la[0].id, lb[0].id],
        };
      }
      if (args.mode === 'time') {
        return { text: `It is ${document.querySelector('[data-time3d][aria-pressed="true"]')?.textContent?.trim() || 'day'} in the scene now.`, answer: true };
      }
      if (args.mode === 'away') {
        const ls = findLayers(args.target, ctx, { includeHidden: true });
        if (!ls.length) return { text: `I could not find “${args.target}”.`, answer: true };
        const b = ctx.K.boxOf(ls[0].id), cam = window.rta3DView?.camera;
        if (!b || !cam || !ctx.THREE) return { text: 'I could not read where it is yet.', answer: true };
        const p = b.clampPoint(cam.position, new ctx.THREE.Vector3()), d = p.distanceTo(cam.position);
        return { text: d <= 0.01 ? `The camera is inside ${ls[0].name}.` : `${ls[0].name} is ${fmt(d, 2)} m from the camera (to its nearest side; ${fmt(b.getCenter(new ctx.THREE.Vector3()).distanceTo(cam.position), 2)} m to its centre).`, answer: true, focus: [ls[0].id] };
      }
      if (args.mode === 'color') {
        const ls = findLayers(args.target, ctx, { includeHidden: true });
        if (!ls.length) return { text: `I could not find “${args.target}”.`, answer: true };
        const raw = ctx.K.colorOf(ls[0].id);
        const hex = toHex(raw) || raw;
        if (!hex) return { text: `${ls[0].name} has no colour I can read.`, answer: true };
        const fam = colorFamily(hex);
        return { text: `${ls[0].name} is ${fam ? `${fam} (${hex})` : hex}.`, answer: true, focus: [ls[0].id] };
      }
      if (args.mode === 'near' || args.mode === 'superlative') {
        const res = resolveTargets(args.np, null, ctx);
        if (!res.ids.length) return { text: res.label || 'Nothing matched.', answer: true };
        const names = res.ids.map(id => ctx.K.layers().find(l => l.id === id)?.name).filter(Boolean);
        return {
          text: `${names.join(', ')}${args.mode === 'superlative' ? ` (${res.label})` : ` — ${res.label}`}.`,
          answer: true,
          focus: res.ids,
          focusLabel: res.label,
        };
      }
      return { text: 'I could not check that.', answer: true };
    },
  },

  // ---------------------------------------------------------------- analysis
  {
    id: 'analyze.performance', name: 'Analyze speed', cat: 'analysis', acts: ['analyze', 'measure'], kinds: ['question'],
    summary: 'Measures how long a frame takes, what the view holds (triangles, draw calls, textures) and says what costs most and what would help.',
    how: 'Draws the view several times and takes the median time (view3dControl.timeDraw), reads the renderer’s counts, and lists the heaviest objects by triangles. For a full split by object use “fps heat”; for the split by feature, “fps probe”.',
    params: [{ name: 'frames', type: 'number', label: 'Frames to time', def: 5 }],
    match(frame) {
      if ((/\b(slow|lag|laggy|fps|frame ?rate|performance|speed|heavy|stutter|smooth)\b/.test(frame.text) || frame.kind === 'question' && /\bhow (fast|quick|smooth)\b/.test(frame.text)) && (frame.kind === 'question' || ['analyze', 'measure', 'check', 'find', 'explain'].includes(frame.act) || frame.qword === 'why')) return { score: 1.6, args: { frames: 5 }, sure: true };
      if (frame.act === 'analyze' && !/\b(image|render|picture|code|program)\b/.test(frame.text)) return { score: 1.1, args: { frames: 5 } };
      return null;
    },
    async run(args, ctx) {
      const c = window.view3dControl;
      if (!window.rta3DView?.renderer || !c?.stats) return { ok: false, text: 'Open the 3D tab once so I can measure the view.' };
      const ms = c.timeDraw?.(Math.max(3, Math.min(15, args.frames || 5)));
      const st = c.stats();
      const heavy = [];
      for (const l of ctx.K.layers()) {
        let tris = 0;
        for (const n of ctx.K.nodesOf(l.id)) n.traverse(o => { if (o.isMesh && o.visible) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position?.count || 0) / 3 * (o.isInstancedMesh ? o.count : 1); });
        if (tris) heavy.push({ name: l.name, tris });
      }
      heavy.sort((a, b) => b.tris - a.tris);
      const fps = ms ? Math.round(1000 / Math.max(1, ms)) : null;
      const tips = [];
      if (st.triangles > 8e6) tips.push('Many triangles: View › “Simplify far detail” or meshlets (console “meshlet on”) draw far objects lighter.');
      if (st.calls > 1500) tips.push('Many draw calls: View › “Draw look-alike materials together” groups them.');
      if (heavy[0] && heavy[0].tris > st.triangles * 0.25) tips.push(`“${heavy[0].name}” alone is ${Math.round(heavy[0].tris / st.triangles * 100)} % of the triangles.`);
      tips.push('For the cost of every object (and shadows) run “fps heat” and move around; “fps probe” splits it by feature.');
      return { text: `A frame takes about ${ms ?? '?'} ms${fps ? ` (≈ ${fps} fps)` : ''}. The view has ${st.triangles.toLocaleString('en-US')} triangles, ${st.meshes} meshes, ${st.calls} draw calls, ${st.textures} textures.\nHeaviest objects: ${heavy.slice(0, 5).map(h => `${h.name} (${Math.round(h.tris).toLocaleString('en-US')})`).join(', ') || '—'}.\n${tips.map(t => '• ' + t).join('\n')}`, answer: true, value: { ms, ...st } };
    },
  },
  {
    id: 'analyze.code', name: 'Analyze the program', cat: 'analysis', acts: ['analyze', 'count', 'explain'], kinds: ['question'],
    summary: 'Tells how big the program is (files, lines of code by language, functions, routes) from the code index the agent learned.',
    match(frame) { return /\b(program|code ?base|codebase|source|lines of code|system)\b/.test(frame.text) && (frame.kind === 'question' || ['analyze', 'count', 'explain'].includes(frame.act)) && !/\bwhere\b/.test(frame.text) ? { score: 1.45, args: {} } : null; },
    async run(args, ctx) {
      const code = ctx.K.code || await ctx.K.loadCode().catch(() => null);
      if (!code) return { ok: false, text: 'The code index is not available (is the server running?).' };
      const t = code.totals, langs = Object.entries(code.languages).sort((a, b) => b[1].code - a[1].code);
      const big = [...code.files].sort((a, b) => b.code - a.code).slice(0, 5);
      return { text: `I have read ${t.files} files: ${t.lines.toLocaleString('en-US')} lines (${t.code.toLocaleString('en-US')} of code), ${t.symbols.toLocaleString('en-US')} functions and classes, ${t.apis} window APIs and ${t.routes} server routes.\nBy language: ${langs.map(([l, v]) => `${l} ${v.code.toLocaleString('en-US')}`).join(', ')}.\nLargest: ${big.map(f => `${f.path} (${f.code.toLocaleString('en-US')})`).join(', ')}.`, answer: true };
    },
  },

  // ---------------------------------------------------------------- projects
  {
    id: 'project.list', name: 'List projects', cat: 'projects', acts: ['list', 'show', 'show_me', 'find', 'count'], kinds: ['question'],
    summary: 'Lists the projects (imported scenes) on this computer.',
    match(frame) { return /\b(projects?|scenes)\b/.test(frame.text) && !/\bopen\b|\bload\b/.test(frame.text) && (frame.kind === 'question' || ['list', 'show', 'show_me', 'find', 'count'].includes(frame.act)) ? { score: /\b(my|all|the|our)\s+(projects|scenes)\b/.test(frame.text) ? 1.75 : 1.5, args: {} } : null; },
    async run(args, ctx) {
      const ps = await ctx.K.loadProjects(true);
      return { text: ps.length ? `${plural(ps.length, 'project')}:\n${ps.map(p => '• ' + p.name).join('\n')}\nSay “open <name>” to open one.` : 'There are no projects yet.', answer: true };
    },
  },
  {
    id: 'project.open', name: 'Open a project', cat: 'projects', acts: ['open', 'load', 'go', 'switch'],
    summary: 'Opens a project (imported scene) by its name and links this Agent tab to it.',
    params: [{ name: 'project', type: 'project', label: 'Project' }],
    match(frame, ctx) {
      if (!/\b(project|scene)\b/.test(frame.text) && frame.act !== 'open') return null;
      const words = [...(frame.target?.words || []), ...(frame.words || [])].filter(w => !['project', 'scene', 'open', 'load'].includes(w));
      const name = (frame.quote || '').toLowerCase();
      const ps = ctx.K.projects;
      let best = null, bs = 0;
      for (const p of ps) {
        let s = name && p.name.toLowerCase() === name ? 5 : 0;
        for (const w of words) if (p.words.includes(w)) s += 1; else if (p.name.toLowerCase().includes(w)) s += 0.6;
        if (s > bs) { bs = s; best = p; }
      }
      if (!best) return /\bproject\b/.test(frame.text) ? { score: 0.6, args: {}, ask: ps.length ? { question: 'Which project?', options: ps.slice(0, 8).map(p => ({ label: p.name, value: p.id })), slot: 'project' } : null } : null;
      return { score: 1.2 + Math.min(0.6, bs * 0.2), args: { project: best.id, name: best.name } };
    },
    async run(args, ctx) {
      const p = ctx.K.projects.find(x => x.id === args.project) || (await ctx.K.loadProjects(true)).find(x => x.id === args.project);
      if (!p) return { ok: false, text: 'I could not find that project.' };
      document.querySelector('.tabs .tab[data-tab="view3d"]')?.click();
      await window.rtaSceneAPI?.open?.(p.id);
      ctx.linkProject?.({ id: p.id, name: p.name });
      document.querySelector('.tabs .tab[data-tab="agent"]')?.click();
      return { text: `Opened “${p.name}” and linked this tab to it.` };
    },
  },

  // ---------------------------------------------------------------- variables and memory
  {
    id: 'var.set', name: 'Store a value', cat: 'variables', kinds: ['assign'], acts: ['store'],
    summary: 'Keeps a value under a name (“let width = 3”, “width = 2 * 1.5”, “let speed = 5 globally”); remembered across chats in the project or system.',
    params: [{ name: 'name', type: 'text', label: 'Name' }, { name: 'value', type: 'any', label: 'Value' }],
    match(frame) {
      if (frame.kind !== 'assign') return null;
      const glob = /\b(?:globally|on\s+system|across\s+projects|everywhere)\b/i.test(frame.raw || frame.text || '');
      const cleanExpr = String(frame.expr || '').replace(/\b(?:globally|on\s+system|across\s+projects|everywhere)\b/ig, '').trim();
      return { score: 2, args: { name: frame.name, expr: cleanExpr || frame.expr, scope: glob ? 'system' : null }, sure: true };
    },
    async run(args, ctx) {
      const v = args.value !== undefined ? args.value : evaluate(args.expr, ctx.memory.allVariables());
      const before = ctx.memory.variable(args.name);
      if (ctx.memory.setVariable) ctx.memory.setVariable(args.name, v, { scope: args.scope || null });
      else if (ctx.memory.own?.variables) ctx.memory.own.variables[String(args.name).toLowerCase()] = v;
      const scopeNote = args.scope === 'system' ? ' (saved to system memory)' : '';
      return {
        text: `${args.name} = ${typeof v === 'object' ? JSON.stringify(v) : v}${scopeNote}`,
        value: v,
        changes: [{ what: 'Variable ' + args.name, from: before === undefined ? '—' : String(before), to: String(v) }],
        undo: () => {
          if (before === undefined) delete ctx.memory.own.variables[String(args.name).toLowerCase()];
          else if (ctx.memory.setVariable) ctx.memory.setVariable(args.name, before, { scope: args.scope || null });
        },
      };
    },
  },
  {
    id: 'var.calc', name: 'Calculate', cat: 'variables', kinds: ['question', 'command'],
    summary: 'Works out a sum with numbers and stored values (“what is width * 2?”, “calculate (3 + 4) / 2”, “sqrt(2)”).',
    params: [{ name: 'expr', type: 'text', label: 'Sum' }],
    match(frame, ctx) {
      const e = calcExpr(frame.text, ctx.memory.allVariables());
      return e ? { score: 1.95, args: { expr: e }, sure: true, why: `A sum: ${e}` } : null;
    },
    async run(args, ctx) {
      const v = evaluate(args.expr, ctx.memory.allVariables());
      if (typeof v !== 'number') return { ok: false, text: `I could not work out ${args.expr}.` };
      return { text: `${args.expr} = ${v}`, value: v, answer: true };
    },
  },
  {
    id: 'var.list', name: 'Show stored values', cat: 'variables', kinds: ['question', 'command'], acts: ['list', 'show'],
    summary: 'Lists the values, named object groups, and facts stored across this chat, the active project, and system memory.',
    match(frame, ctx) {
      const raw = frame.raw || frame.text || '';
      if (/\b(?:what\s+do\s+you\s+remember|what\s+did\s+we\s+do|recent(?:ly)?\s+actions?|remembered\s+projects?|context\s+window|memory\s+limit)\b/i.test(raw)) return null;
      if (/\b(variables?|values?|stored)\b/i.test(frame.text)) return { score: 1.85, args: {} };
      const name = frame.target?.words?.join('_');
      if (frame.kind === 'question' && name && ctx.memory.variable(name) !== undefined) return { score: 1.7, args: { name } };
      return null;
    },
    async run(args, ctx) {
      if (args.name) return { text: `${args.name} = ${JSON.stringify(ctx.memory.variable(args.name))}`, answer: true };
      const vars = ctx.memory.allVariables();
      const al = ctx.memory.allAliases ? ctx.memory.allAliases() : {};
      const sysFacts = ctx.memory.systemFacts ? ctx.memory.systemFacts() : [];
      const projFacts = ctx.memory.projectFacts ? ctx.memory.projectFacts() : [];
      const chatFacts = ctx.memory.facts ? ctx.memory.facts() : [];
      const lines = [];
      if (ctx.memory.userName) lines.push(`User: ${ctx.memory.userName}`);
      if (Object.keys(vars).length) lines.push('Values: ' + Object.entries(vars).map(([k, v]) => `${k} = ${JSON.stringify(v)}`).join(', '));
      if (Object.keys(al).length) lines.push('Names: ' + Object.entries(al).map(([k, v]) => `“${k}” (${v.length} objects)`).join(', '));
      if (sysFacts.length) lines.push('System facts: ' + sysFacts.slice(-6).join(' · '));
      if (projFacts.length) lines.push('Project facts: ' + projFacts.slice(-6).join(' · '));
      else if (chatFacts.length && !sysFacts.length) lines.push('Facts: ' + chatFacts.slice(-8).join(' · '));
      const projs = ctx.memory.allProjects ? ctx.memory.allProjects() : [];
      if (projs.length) lines.push(`Remembered projects: ${projs.map(p => p.name || p.id).slice(0, 8).join(', ')}`);
      return { text: lines.join('\n') || 'Nothing is stored yet. Try “let width = 3”, “remember that the lobby uses warm lights”, or “remember these as the lobby chairs”.', answer: true };
    },
  },
  {
    id: 'memory.name', name: 'Name a group of objects', cat: 'variables', acts: ['rename', 'store', 'remember'],
    summary: 'Remembers objects under a name for this chat and project (“call these the lobby chairs”, “remember them as the old lamps”), without renaming them.',
    params: [{ name: 'name', type: 'text', label: 'Name' }, { name: 'ids', type: 'objects', label: 'Objects' }],
    match(frame, ctx) {
      if (!/\b(these|those|them|they|this group)\b/.test(frame.text) || frame.quote) return null;
      const m = /\b(?:call|name|remember)\s+(?:these|those|them|this group)\s+(?:as\s+)?(?:the\s+)?(.+)$/i.exec(frame.text);
      if (!m) return null;
      const t = ctx.targets(frame);
      return { score: 1.55, args: { name: m[1].trim().toLowerCase().replace(/[.!]$/, ''), ids: t.ids } };
    },
    async run(args, ctx) {
      if (!args.ids?.length) return { ok: false, text: 'Select or name the objects first, then say what to call them.' };
      if (ctx.memory.setAlias) ctx.memory.setAlias(args.name, args.ids);
      else if (ctx.memory.own?.aliases) ctx.memory.own.aliases[args.name] = [...args.ids];
      return { text: `I’ll remember these ${args.ids.length} objects as “${args.name}” across chats in this project.`, focus: args.ids, focusLabel: args.name };
    },
  },
  {
    id: 'memory.fact', name: 'Remember a fact', cat: 'variables', anyAct: true,
    summary: 'Saves a fact to the active project or globally to system memory (“remember that …”, “remember globally that …”).',
    params: [{ name: 'fact', type: 'text', label: 'Fact' }],
    match(frame) {
      const raw = String(frame.raw || frame.text || '').trim();
      const m = /^(?:please\s+)?(?:remember|note|keep in mind)(?:\s+(globally|on\s+(?:the\s+)?system|across\s+projects|everywhere|always|in\s+this\s+project|for\s+this\s+project))?\s*(?:that\s+)?(.{3,})$/i.exec(raw);
      if (!m || /\b(?:these|those|them)\b/i.test(m[2])) return null;
      let scopeMod = (m[1] || '').toLowerCase();
      let fact = m[2].replace(/[.!]+$/, '').trim();
      if (/^(?:what|which|who|where|when|why|how|anything|everything)\b/i.test(fact) || /\?$/.test(raw)) return null;
      if (!scopeMod && /\b(globally|on\s+(?:the\s+)?system|across\s+projects|everywhere|always)\s*$/i.test(fact)) {
        scopeMod = RegExp.$1.toLowerCase();
        fact = fact.replace(/\s*(?:globally|on\s+(?:the\s+)?system|across\s+projects|everywhere|always)\s*$/i, '').trim();
      }
      if (fact.length < 3) return null;
      const scope = /global|system|across|everywhere|always/.test(scopeMod) ? 'system' : (/project/.test(scopeMod) ? 'project' : null);
      return { score: 1.9, args: { fact, scope }, sure: true };
    },
    async run(args, ctx) {
      if (ctx.memory.addFact) ctx.memory.addFact(args.fact, { scope: args.scope || null });
      else if (ctx.memory.own?.facts) ctx.memory.own.facts.push(args.fact);
      const active = ctx.memory._project?.();
      const where = (args.scope === 'system' || !active) ? 'system memory (all projects)' : `project “${active.name || active.id}”`;
      return { text: `Saved to ${where}: “${args.fact}”.` };
    },
  },
  {
    id: 'memory.recall', name: 'Recall memory', cat: 'variables', anyAct: true,
    summary: 'Recalls saved facts, recent actions, recent conversation topics, and saved project snapshots (“what do you remember?”, “what do you remember about City?”, “what did we do recently?”).',
    match(frame) {
      const raw = String(frame.raw || frame.text || '').trim();
      if (/what(?:'s| is)\s+my\s+name|\b(?:context\s+window|memory\s+(?:limit|capacity))\b/i.test(raw)) return null;
      const projQ = /(?:what\s+do\s+you\s+remember\s+about|what\s+do\s+you\s+know\s+about|recall\s+(?:project|about)|show\s+memory\s+(?:of|for))\s+(?:the\s+)?(?:project\s+)?(.+?)[?!.]*$/i.exec(raw);
      if (projQ) return { score: 2.0, args: { mode: 'project', query: projQ[1].trim() }, sure: true };
      if (/\b(?:what\s+did\s+we\s+do(?:\s+recently)?|recent(?:ly)?\s+(?:actions?|work|changes?|topics?)|history\s+of\s+actions?)\b/i.test(raw)) {
        return { score: 1.95, args: { mode: 'actions' }, sure: true };
      }
      if (/\b(?:what\s+do\s+you\s+remember|what\s+do\s+you\s+know(?:\s+about\s+(?:me|system|the\s+system|projects?))?|show\s+(?:all\s+)?(?:memory|remembered\s+projects?)|list\s+remembered\s+projects?)\b/i.test(raw)) {
        return { score: 1.95, args: { mode: 'all' }, sure: true };
      }
      return null;
    },
    async run(args, ctx) {
      const mem = ctx.memory;
      if (args.mode === 'project') {
        const q = args.query;
        if (/^(?:the\s+)?system$/i.test(q)) {
          const sf = mem.systemFacts ? mem.systemFacts() : [];
          const sa = mem.long?.system?.recentActions || [];
          const out = [`System memory:`];
          if (mem.userName) out.push(`• User name: ${mem.userName}`);
          out.push(`• Global facts (${sf.length}): ${sf.length ? sf.slice(-10).join(' · ') : 'none yet'}`);
          out.push(`• Recent actions (${sa.length}): ${sa.slice(-5).map(a => a.summary).join(' | ') || 'none yet'}`);
          out.push(`• Remembered projects: ${(mem.allProjects?.() || []).map(p => p.name || p.id).join(', ') || 'none yet'}`);
          return { text: out.join('\n'), answer: true };
        }
        const pm = mem.findProject?.(q);
        if (!pm) {
          const known = (mem.allProjects?.() || []).map(p => p.name || p.id);
          return {
            text: known.length
              ? `I don’t have a project matching “${q}” in memory yet. Projects I remember: ${known.join(', ')}.`
              : `I haven’t stored any project named “${q}” yet — open it once or save facts there so I remember it.`,
            answer: true,
          };
        }
        const out = [`Project “${pm.name || pm.id}”:`];
        if (pm.snapshot) {
          const g = Object.entries(pm.snapshot.groups || {}).map(([k, v]) => `${v} ${k}`).join(', ');
          out.push(`• Scene snapshot: ${pm.snapshot.objectCount ?? 0} objects${g ? ` (${g})` : ''}`);
          if (pm.snapshot.buildings?.length) out.push(`• Buildings: ${pm.snapshot.buildings.slice(0, 12).join(', ')}`);
          if (pm.snapshot.lighting?.time || pm.snapshot.lighting?.shadowQuality) {
            out.push(`• Lighting: ${[pm.snapshot.lighting.time, pm.snapshot.lighting.shadowQuality && `shadows=${pm.snapshot.lighting.shadowQuality}`].filter(Boolean).join(', ')}`);
          }
        }
        const pf = (pm.facts || []).map(f => typeof f === 'string' ? f : f.text).filter(Boolean);
        if (pf.length) out.push(`• Facts (${pf.length}): ${pf.slice(-8).join(' · ')}`);
        const pa = pm.recentActions || [];
        if (pa.length) out.push(`• Recent actions (${pa.length}): ${pa.slice(-5).map(a => a.summary).join(' | ')}`);
        return { text: out.join('\n'), answer: true };
      }
      if (args.mode === 'actions') {
        const acts = mem.recentActions?.() || [];
        const topics = mem.recentTopics?.() || [];
        const lines = [];
        if (acts.length) lines.push('Recent actions:\n' + acts.slice(-8).map(a => `• ${a.projectName ? `[${a.projectName}] ` : ''}${a.summary}`).join('\n'));
        if (topics.length) lines.push('Recent topics:\n' + topics.slice(-5).map(t => `• “${t.user}”`).join('\n'));
        return { text: lines.join('\n') || 'I haven’t logged any recent actions yet.', answer: true };
      }
      const out = [];
      if (mem.userName) out.push(`User: ${mem.userName}`);
      const sf = mem.systemFacts ? mem.systemFacts() : [];
      if (sf.length) out.push(`System facts (${sf.length}): ${sf.slice(-8).join(' · ')}`);
      const pf = mem.projectFacts ? mem.projectFacts() : [];
      const active = mem._project?.();
      if (pf.length) out.push(`Active project “${active?.name || active?.id || 'current'}” facts (${pf.length}): ${pf.slice(-8).join(' · ')}`);
      const pm = mem.findProject?.();
      if (pm?.snapshot) out.push(`Active snapshot: ${pm.snapshot.objectCount ?? 0} objects${pm.snapshot.buildings?.length ? ` · buildings: ${pm.snapshot.buildings.slice(0, 6).join(', ')}` : ''}`);
      const projs = mem.allProjects ? mem.allProjects() : [];
      if (projs.length) {
        out.push(`Remembered projects (${projs.length}): ` + projs.map(p => `${p.name || p.id} (${p.snapshot?.objectCount ?? '?'} objs, ${(p.facts || []).length} facts)`).join(' · '));
      }
      const sa = mem.recentActions?.() || [];
      if (sa.length) out.push(`Recent actions (${sa.length}): ${sa.slice(-4).map(a => a.summary).join(' | ')}`);
      const lm = mem.learnedMeanings?.() || [];
      if (lm.length) out.push(`Learned phrase meanings (${lm.length}): ${lm.slice(-4).map(m => `“${m.utterance}” → ${m.skillName || m.label}`).join(' · ')}`);
      return { text: out.join('\n') || 'My long-term memory is empty so far — say “remember that …” or work in any project and I’ll keep track!', answer: true };
    },
  },
  {
    id: 'memory.learned_meanings', name: 'Show learned phrase meanings', cat: 'variables', anyAct: true, kinds: ['question'],
    summary: 'Lists the phrase meanings the agent has learned from your 3-guess choices and explicit teachings.',
    match(frame) {
      const raw = String(frame.raw || frame.text || '').trim().toLowerCase();
      if (/\b(?:what\s+(?:meanings?|phrases?)\s+(?:have\s+you|did\s+you)\s+learn(?:ed)?|(?:show|list)\s+(?:my\s+|all\s+|the\s+)?(?:learned\s+)?(?:meanings?|phrases?|semantic\s+(?:bank|memory)))\b/.test(raw)) {
        return { score: 2.08, args: {}, sure: true };
      }
      return null;
    },
    async run(_args, ctx) {
      const list = ctx.memory?.learnedMeanings?.() || [];
      if (!list.length) return { text: 'I haven’t saved any learned phrase meanings yet. Whenever my confidence is 80% or lower and you pick one of my 3 guesses (or say “when I say X I mean Y”), I’ll store it here.', answer: true };
      const lines = list.slice(-12).reverse().map((m, i) => `${i + 1}. “${m.utterance}” → ${m.skillName || m.label} (concepts: ${(m.meaning?.concepts || []).slice(0, 4).join(', ') || 'lexical'}, hits: ${m.hits || 1})`);
      return { text: `I remember ${list.length} learned meaning${list.length === 1 ? '' : 's'}:\n${lines.join('\n')}`, answer: true };
    },
  },
  {
    id: 'memory.teach_meaning', name: 'Teach phrase meaning', cat: 'variables', anyAct: true,
    summary: 'Explicitly teaches a phrase-to-meaning mapping (“when I say <phrase> I mean <action>”).',
    match(frame) {
      const raw = String(frame.raw || frame.text || '').trim();
      const m = /^(?:when\s+i\s+say|whenever\s+i\s+say|teach\s+(?:meaning|phrase)?)\s+[“"']?(.+?)[”"']?\s*(?:,|=>|->|\bi\s+mean|\bmeans?)\s+[“"']?(.+?)[”"']?\s*[.!]*$/i.exec(raw);
      if (m) return { score: 2.05, args: { phrase: m[1].trim(), targetAction: m[2].trim() }, sure: true };
      return null;
    },
    async run(args, ctx) {
      const phrase = args.phrase, targetAction = args.targetAction;
      if (!phrase || !targetAction) return { ok: false, text: 'Tell me both what phrase you say and what action you mean.' };
      const pFrame = ctx.K ? { raw: targetAction, text: targetAction, values: [], colors: [] } : null;
      let chosenSkill = null, chosenArgs = {}, chosenLabel = targetAction;
      if (ctx.skills?.list) {
        const { parse } = await import('../parser.js');
        const parsed = parse(targetAction, { vocab: ctx.K?.vocab, isName: w => ctx.K?.isName?.(w), names: ctx.K?.sceneWords });
        const f = parsed.clauses?.[0] || pFrame;
        const hits = [];
        for (const s of ctx.skills.list()) {
          if (!s.match || s.id === 'memory.teach_meaning' || s.id === 'chat.conversation') continue;
          if (s.acts && !s.acts.includes(f.act) && !(f.altActs || []).some(a => s.acts.includes(a)) && !(s.kinds || []).includes(f.kind) && !s.anyAct) continue;
          try { const hit = s.match(f, ctx); if (hit && hit.score > 0) hits.push({ skill: s, ...hit }); } catch {}
        }
        hits.sort((a, b) => b.score - a.score);
        if (hits[0]) {
          chosenSkill = hits[0].skill;
          chosenArgs = hits[0].args || {};
          chosenLabel = chosenSkill.name;
        }
      }
      if (!chosenSkill) return { ok: false, text: `I couldn’t map “${targetAction}” to a known skill yet. Try describing the concrete action.` };
      const saved = ctx.memory?.learnMeaning?.({
        utterance: phrase,
        skillId: chosenSkill.id,
        skillName: chosenSkill.name,
        label: chosenLabel,
        args: chosenArgs,
        known: ctx.K?.known,
      });
      return {
        text: saved
          ? `Got it! Saved meaning: “${phrase}” ≈ ${chosenSkill.name} (semantic concepts: ${saved.meaning.concepts.slice(0, 5).join(', ') || 'lexical'}). Future similar phrasings will match automatically.`
          : 'Could not save that meaning.',
        answer: true,
      };
    },
  },
  {
    id: 'memory.forget', name: 'Forget memory', cat: 'variables', anyAct: true,
    summary: 'Removes a saved fact, learned phrase meaning, or clears system/project long-term memory.',
    match(frame) {
      const raw = String(frame.raw || frame.text || '').trim();
      if (/^(?:please\s+)?(?:clear|wipe|reset|erase)\s+(?:all\s+)?(?:my\s+|the\s+)?(system|global|project|all)?\s*memory\b/i.test(raw)
          || /^(?:please\s+)?forget\s+(everything|all)(?:\s+in\s+(?:this\s+)?(project|system))?[.!]*$/i.test(raw)) {
        const low = raw.toLowerCase();
        const scope = /system|global/.test(low) ? 'system' : (/project/.test(low) ? 'project' : 'all');
        return { score: 2.0, args: { mode: 'clear', scope }, sure: true };
      }
      const mMeaning = /^(?:please\s+)?(?:forget|clear|remove)\s+(?:learned\s+)?meaning(?:s)?(?:\s+(.+))?$/i.exec(raw);
      if (mMeaning) return { score: 1.98, args: { mode: 'meaning', match: (mMeaning[1] || 'all').replace(/[.!]+$/, '').trim() }, sure: true };
      const m = /^(?:please\s+)?forget\s+(?:that\s+)?(.{3,})$/i.exec(raw);
      if (m) return { score: 1.9, args: { mode: 'fact', match: m[1].replace(/[.!]+$/, '').trim() }, sure: true };
      return null;
    },
    async run(args, ctx) {
      const mem = ctx.memory;
      if (args.mode === 'meaning') {
        const removed = mem.forgetMeaning?.(args.match || 'all') || 0;
        return { text: removed ? `Forgot ${removed} learned meaning${removed === 1 ? '' : 's'} matching “${args.match || 'all'}”.` : `No learned meanings matched “${args.match || 'all'}”.` };
      }
      if (args.mode === 'clear') {
        const pid = mem._project?.()?.id || null;
        if (args.scope === 'all' && mem.own) {
          mem.own.facts = [];
          mem.own.variables = {};
          mem.own.aliases = {};
          mem.forgetMeaning?.('all');
        } else if (args.scope === 'system') {
          mem.forgetMeaning?.('all');
        }
        await mem.long?.clear?.({ scope: args.scope, projectId: pid });
        return {
          text: args.scope === 'project'
            ? 'Cleared remembered data for the active project.'
            : (args.scope === 'system' ? 'Cleared global system memory.' : 'Cleared all long-term system and project memory.'),
        };
      }
      const q = args.match.toLowerCase();
      if (mem.own?.facts) mem.own.facts = mem.own.facts.filter(f => !String(f).toLowerCase().includes(q));
      mem.forgetMeaning?.(args.match);
      await mem.long?.clear?.({ scope: 'fact', match: args.match });
      return { text: `Forgot any facts or learned meanings matching “${args.match}”.` };
    },
  },
  {
    id: 'chat.undo', name: 'Undo', cat: 'chat', acts: ['undo', 'revert', 'go', 'take', 'back'],
    summary: 'Undoes what the agent did last in this chat (each step can also be undone from its card).',
    match(frame) { return frame.act === 'undo' || /^(undo|revert)\b|^(go back|take (it|that|this) back|put (it|that) back)( (one|a|the last) (step|change))?( please)?\s*[.!]?$/i.test(frame.text) ? { score: 1.8, args: { n: frame.values[0]?.num || (frame.target?.raw || []).map(Number).find(x => Number.isInteger(x) && x > 0) || (/^(step|change|thing|action|edit)s?$/.test(frame.target?.words?.[0] || '') && Number.isInteger(frame.target.count) && frame.target.count > 0 ? frame.target.count : 0) || 1 }, sure: true } : null; },
    remember: false,
    async run(args, ctx) { const n = await ctx.undoLast(Math.max(1, Math.min(20, args.n || 1))); return { text: n ? `Undid ${plural(n, 'step')}.` : 'There is nothing of mine to undo.' }; },
  },
  {
    // “… instead”: what the last request changed is undone before it is done again with the change
    id: 'chat.undoSteps', name: 'Undo the last request', cat: 'chat', acts: [], remember: false,
    summary: 'Undoes the changes of the last request first, when you say “… instead”.',
    match() { return null; },
    async run(args, ctx) {
      const n = await ctx.undoIds?.(args.ids || []) || 0;
      return { text: n ? `First undid the last request (${plural(n, 'change')}).` : 'The last request left nothing to undo.' };
    },
  },
  {
    id: 'chat.repeat', name: 'Do it again', cat: 'chat', acts: ['repeat', 'continue'],
    summary: 'Repeats the last thing the agent did (“again”, “do it again”, “once more”).',
    match(frame, ctx) { return (/^(again|do it again|once more|repeat( that)?|same again)\b/i.test(frame.text)) && ctx.memory.last ? { score: 1.8, args: {} } : null; },
    remember: false,
    async run(args, ctx) {
      const last = ctx.memory.last, sk = last && ctx.skills.get(last.skill);
      if (!sk) return { text: 'There is nothing to repeat yet.' };
      return sk.run({ ...last.args }, ctx);
    },
  },
  {
    id: 'chat.greet', name: 'Hello', cat: 'chat', kinds: ['greeting', 'thanks'], acts: [],
    summary: 'Answers hello and thank you.', remember: false,
    match(frame) { return frame.kind === 'greeting' || frame.kind === 'thanks' ? { score: 2, args: { thanks: frame.kind === 'thanks' } } : null; },
    async run(args, ctx) {
      const hi = ['Hi! What shall we make?', 'Hello! Ready when you are.', 'Hey! Tell me what to change.'], ty = ['You’re welcome!', 'Any time!', 'Glad it helped.', 'My pleasure — what next?'];
      const list = args.thanks ? ty : hi;
      ctx.mood?.(args.thanks ? 'happy' : 'wave');
      return { text: list[(ctx.memory.own.turns || 0) % list.length], answer: true };
    },
  },
  {
    id: 'chat.say', name: 'Say', cat: 'chat', acts: [], summary: 'A plain reply.', remember: false,
    match() { return null; },
    async run(args) { return { text: args.text || '', answer: true }; },
  },
  {
    id: 'chat.when', name: 'Check condition', cat: 'chat', acts: [], summary: 'Evaluates an if/when/unless condition before deciding which steps to run.', remember: false,
    match() { return null; },
    async run(args, ctx) {
      const cond = args.cond || {};
      const st = (cond.text ? readStatement(cond.text, ctx) : null) || args.st;
      const res = checkStatement(st, ctx);
      if (!res.known) return { ok: false, branch: '__none__', text: `${res.says}, so I did nothing.`, answer: true };
      const passed = cond.negate ? !res.value : !!res.value;
      const branch = passed ? 'then' : 'else';
      const text = passed
        ? `✓ ${res.says}`
        : cond.elseCount > 0
          ? `${res.says}, so I did the other part.`
          : `${res.says}, so I left “${cond.thenText || 'it'}”.`;
      return { text, branch, focus: res.ids?.length ? res.ids : undefined, answer: true };
    },
  },
  {
    id: 'help.unknown', name: 'Not understood', cat: 'chat', acts: [], summary: 'When nothing fits: says what was read and suggests the closest skills and controls.', remember: false,
    match() { return null; },
    async run(args, ctx) {
      const f = args.frame || {}, words = [...new Set([...(f.words || []), ...(f.target?.words || [])])];
      const ctl = words.length ? ctx.K.controlsFor(words, { concepts: f.concepts || [], limit: 3 }) : [];
      const sug = [];
      if (ctl.length) sug.push('Controls that sound close: ' + ctl.map(c => `“${c.ctl.label}” (${ctx.K.where(c.ctl)})`).join('; ') + '.');
      const sk = ctx.skills.list().filter(s => s.summary && words.some(w => contentWords(s.name + ' ' + s.summary, ctx.K.known).includes(w))).slice(0, 3);
      if (sk.length) sug.push('Skills that may fit: ' + sk.map(s => s.name).join(', ') + '.');
      ctx.mood?.('confused');
      return { ok: true, text: `I didn’t understand “${f.text || ''}”${f.act ? ` (I read the act “${f.act}”${f.target ? ' on ' + describeNP(f.target) : ''})` : ''}.${sug.length ? '\n' + sug.join('\n') : ' Try “what can you do?”.'}`, answer: true };
    },
  },
];

// a tiny safe expression reader for "let w = 2 * (x + 1)"
// the sum in “what is width * 2?” / “calculate (3+4)/2”: only numbers, stored values, operators and Math functions,
// with at least one operator or function (so “what is width?” stays a question about the value)
export function calcExpr(text, vars = {}) {
  const t = String(text || '').trim().replace(/\s*\?+\s*$/, '')
    .replace(/^(what\s+is|what's|whats|how\s+much\s+is|calculate|compute|evaluate|work\s+out|solve)\s+/i, '');
  if (!t || !/^[\w\s.+\-*/%^()]+$/.test(t)) return null;
  const ids = t.match(/[A-Za-z_]\w*/g) || [];
  const isFn = w => typeof Math[w] === 'function';
  if (!ids.every(w => isFn(w) || typeof vars[w.toLowerCase()] === 'number')) return null;
  if (!/[-+*/%^]/.test(t.replace(/^\s*-/, '')) && !ids.some(isFn)) return null;
  if (!/\d|[A-Za-z_]/.test(t)) return null;
  return t.replace(/\s+/g, ' ').replace(/\( /g, '(').replace(/ \)/g, ')');
}

export function evaluate(expr, vars = {}) {
  const s = String(expr ?? '').trim();
  if (!s) return '';
  if (/^["'].*["']$/.test(s)) return s.slice(1, -1);
  if (/^(true|yes|on)$/i.test(s)) return true;
  if (/^(false|no|off)$/i.test(s)) return false;
  if (/^#[0-9a-f]{6}$/i.test(s)) return s.toLowerCase();
  const toks = s.match(/\d+(?:\.\d+)?|[A-Za-z_]\w*|[-+*/%^()]/g) || [];
  let i = 0;
  const peek = () => toks[i], next = () => toks[i++];
  const prim = () => {
    const t = next();
    if (t === '(') { const v = add(); next(); return v; }
    if (t === '-') return -prim();
    if (/^\d/.test(t)) return +t;
    if (/^[A-Za-z_]/.test(t)) { const v = vars[t.toLowerCase()]; if (typeof v === 'number') return v; if (v !== undefined && toks.length === 1) return v; if (Math[t] && typeof Math[t] === 'function' && peek() === '(') { next(); const a = add(); next(); return Math[t](a); } if (toks.length === 1) return s; return NaN; }
    return NaN;
  };
  const pow = () => { let v = prim(); while (peek() === '^') { next(); v = Math.pow(v, prim()); } return v; };
  const mul = () => { let v = pow(); while (['*', '/', '%'].includes(peek())) { const o = next(), r = pow(); v = o === '*' ? v * r : o === '/' ? v / r : v % r; } return v; };
  const add = () => { let v = mul(); while (['+', '-'].includes(peek())) { const o = next(), r = mul(); v = o === '+' ? v + r : v - r; } return v; };
  try { const v = add(); return Number.isFinite(v) ? +v.toFixed(10) : (toks.length === 1 ? s : s); } catch (e) { return s; }
}

export function revealControl(ctl) {
  if (ctl.tab) document.querySelector(`.tabs[role="tablist"] .tab[data-tab="${ctl.tab}"]`)?.click();
  const panel = ctl.el.closest('.panel');
  if (panel) { window.roadSections?.showPanel?.(panel); if (panel.classList.contains('rta-folded')) panel.querySelector(':scope > .panel-h')?.click(); }
  const sub = ctl.el.closest('.rta-sub'); if (sub?.classList.contains('rta-sub-off')) sub.querySelector('.rta-sub-h')?.click();
  setTimeout(() => {
    ctl.el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    ctl.el.classList.add('ag-pointed');
    setTimeout(() => ctl.el.classList.remove('ag-pointed'), 2400);
  }, 120);
}
