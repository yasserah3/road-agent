// Skills · the daily training (phase 2). What the agent learned from the dataset, when it trains next,
// training now or stopping, the schedule, what a word of the prompts does to the pictures, finding sets.
// All of it goes through the server's /api/agent/training/* routes (app/agent_training.py).

const api = async (url, opt = {}) => {
  const r = await fetch(url, { ...opt, headers: { 'Content-Type': 'application/json', ...(opt.headers || {}) }, body: opt.body && typeof opt.body !== 'string' ? JSON.stringify(opt.body) : opt.body });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(typeof d.detail === 'string' ? d.detail : 'The server said no (' + r.status + ').');
  return d;
};

// ------------------------------------------------------------------ the measures in plain words
const PART = {
  beauty: 'the final picture', color: 'the colour map', preview: 'the material preview', lighting: 'the lighting pass', image: 'the picture',
  light: 'the light studies', ao: 'ambient occlusion', depth: 'depth', roughness: 'roughness', metallic: 'metalness', height: 'height',
  specular: 'specular', normal: 'the normal map', emission: 'emission', model: 'the model',
};
const MEAS = {
  brightness: 'brightness', luma: 'brightness', cct: 'colour temperature', warmth: 'warmth', contrast: 'contrast', saturation: 'saturation',
  colourfulness: 'colourfulness', shadow_share: 'share in shadow', highlight_share: 'share in bright light', grain: 'grain',
  grain_size: 'grain size', local_contrast: 'fine contrast', anisotropy: 'streaks in one direction', repeat_frac: 'repeat size',
  repeat_strength: 'how strongly it repeats', std: 'variation', ratio: 'light on the surfaces', bumpiness: 'bumpiness',
  share: 'glowing area', w_h: 'width ÷ height', d_h: 'depth ÷ height', fill: 'how much of its view it fills', p5: 'darkest tones', p95: 'brightest tones',
};
const pretty = s => String(s || '').replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/\b(\d+)k\b/gi, '$1K').replace(/\s+/g, ' ').trim();
const SPECIAL = { 'lighting.ratio': 'how lit the surfaces are', 'lighting.shadow_share': 'share of the surfaces in shadow' };
export function measureName(key, presets = {}) {
  if (SPECIAL[key]) return SPECIAL[key];
  const [a, b = 'mean'] = String(key).split('.');
  if (PART[a]) {
    if (b === 'mean') return PART[a].replace(/^the /, '');
    if (b === 'std') return PART[a].replace(/^the /, '') + ' variation';
    return `${MEAS[b] || pretty(b)} of ${PART[a]}`;
  }
  const st = presets[a]?.name || pretty(a);
  return `${MEAS[b] || pretty(b)} in “${pretty(st)}”`;
}
export function fmtMeasure(key, v) {
  if (v == null || !Number.isFinite(+v)) return '—';
  const b = String(key).split('.').pop();
  if (b === 'cct') return Math.round(v) + ' K';
  if (/share|fill|repeat_frac/.test(b)) return Math.round(v * 100) + ' %';
  return String(+(+v).toFixed(Math.abs(v) >= 10 ? 1 : 3));
}
// "warmer", "brighter" … for a word's effect
function direction(key, d) {
  const b = String(key).split('.').pop(), up = d > 0;
  const words = { brightness: ['brighter', 'darker'], cct: ['cooler', 'warmer'], warmth: ['warmer', 'cooler'], contrast: ['more contrast', 'less contrast'],
    saturation: ['more saturated', 'less saturated'], colourfulness: ['more colourful', 'less colourful'], shadow_share: ['more in shadow', 'less in shadow'],
    highlight_share: ['more bright areas', 'fewer bright areas'], grain: ['grainier', 'smoother'], mean: ['higher', 'lower'], std: ['more varied', 'more even'],
    ratio: ['more lit', 'less lit'], bumpiness: ['bumpier', 'flatter'], share: ['more glowing', 'less glowing'] };
  return (words[b] || ['higher', 'lower'])[up ? 0 : 1];
}

const TRAIN_RX = /\b(train|trains|trained|training|trainings|dataset|data set|learn|learned|learnt|learning|study|studied|drive)\b/i;
const SCHEDULE_RX = /\b(schedule|scheduled|daily|every\s+(day|morning|evening|night|week|weekday|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|each day|weekdays?|weekends?|at\s+\d{1,2}(:\d{2})?\s*(am|pm|o'?clock)?|\d{1,2}:\d{2})\b/i;
const STATUS_RX = /\b(status|running|progress|how far|when|next|last|signed|connected|how many|how much|state|doing|done|finished|working|going on)\b/;
const whole = (frame, ctx) => (ctx.parsed?.text || frame.text || '').toLowerCase();
const rawWords = frame => (frame.tokens || []).filter(t => t.kind === 'word').map(t => t.w);

async function status() { return api('/api/agent/training/status'); }
const mb = n => n >= 1073741824 ? (n / 1073741824).toFixed(1) + ' GB' : (n / 1048576).toFixed(n >= 104857600 ? 0 : 1) + ' MB';
const when = iso => { if (!iso) return 'not planned'; const d = new Date(iso); const today = new Date(); const tm = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); const days = Math.round((new Date(d.toDateString()) - new Date(today.toDateString())) / 86400000); return days === 0 ? `today at ${tm}` : days === 1 ? `tomorrow at ${tm}` : `${d.toLocaleDateString([], { weekday: 'long' })} at ${tm}`; };
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const daysText = ds => ds.length === 7 ? 'every day' : ds.join() === '0,1,2,3,4' ? 'on weekdays' : ds.join() === '5,6' ? 'at weekends' : 'on ' + ds.map(d => DAY_NAMES[d]).join(', ');
const openOffer = { label: 'Open Training', skill: 'training.open', args: {} };

function sayDay(d, presets) {
  const runs = d.runs || [];
  const sum = k => runs.reduce((n, r) => n + (r[k] || 0), 0);
  const g = runs.map(r => r.gained || {});
  const words = [...new Set(g.flatMap(x => x.new_words || []))], cats = [...new Set(g.flatMap(x => x.new_categories || []))];
  const moved = g.flatMap(x => x.moved || []), effects = g.flatMap(x => x.new_effects || []);
  const errs = runs.reduce((n, r) => n + (r.errors || []).length, 0);
  const lines = [`${d.date}: ${runs.length} run${runs.length === 1 ? '' : 's'} — ${sum('new_sets')} new sets and ${sum('updated_sets')} changed, ${sum('files')} files fetched (${mb(sum('bytes'))}), ${sum('learned')} sets learned.`];
  if (words.length) lines.push(`New words (${g.reduce((n, x) => n + (x.new_word_count || 0), 0)}): ${words.slice(0, 20).join(', ')}${words.length > 20 ? '…' : ''}.`);
  if (cats.length) lines.push(`New categories: ${cats.join(', ')}.`);
  const byWord = new Map();
  for (const e of effects) { const k = e.word + ' · ' + e.domain; if (!byWord.has(k)) byWord.set(k, []); byWord.get(k).push(e); }
  // words that always came together ("golden", "hour", "warm") have the same effects: one line for them
  const groups = new Map();
  for (const list of byWord.values()) { const sg = list[0].domain + '|' + list.map(e => e.measure + e.with).join('|'); if (!groups.has(sg)) groups.set(sg, { words: [], list }); groups.get(sg).words.push(list[0].word); }
  for (const { words: ws, list } of [...groups.values()].slice(0, 6)) lines.push(`• ${ws.map(w => `“${w}”`).join(', ')} (${list[0].domain}): ` + list.slice(0, 3).map(e => `${measureName(e.measure, presets)} ${fmtMeasure(e.measure, e.without)} → ${fmtMeasure(e.measure, e.with)} (${direction(e.measure, e.d)})`).join('; ') + '.');
  for (const m of moved.slice(0, 4)) lines.push(`• ${m.domain} › ${m.category}: ${measureName(m.measure, presets)} moved ${fmtMeasure(m.measure, m.from)} → ${fmtMeasure(m.measure, m.to)}.`);
  if (errs) lines.push(`${errs} problem${errs === 1 ? '' : 's'} — the day’s log in Training lists them.`);
  return lines.join('\n');
}

// the training knowledge, from knowledge.js (loaded at start and again after each run)
const T = ctx => ctx.K.training || { sets: 0 };

export const trainingSkills = [
  {
    id: 'training.learned', name: 'What I learned', cat: 'training', kinds: ['question'], acts: ['learn', 'know', 'show', 'show_me', 'tell', 'train'],
    summary: 'Says what the daily training brought: new sets, new words, new categories and what the words do to the pictures — today, yesterday, this week or on a date.',
    how: 'Reads the day logs (agent/training/days/<date>.json) the training writes after each run, and joins the runs of the days asked for.',
    params: [{ name: 'period', type: 'text', label: 'Period', def: 'today', options: ['today', 'yesterday', 'week', 'last'] }],
    match(frame, ctx) {
      const t = whole(frame, ctx);
      if (!/\b(learn|learned|learnt|gain|gained|study|studied|train|trained|training)\b/.test(t) && !(/\bnew\b/.test(t) && TRAIN_RX.test(t))) return null;
      if (/\b(mean|means|meaning)\b/.test(t) || /\b(start|begin|now|again|stop|cancel|schedule|every|daily)\b/.test(t) && frame.kind !== 'question') return null;
      if (/\bhow (do|can|to)\b/.test(t) || /\b(when|next|status|running|progress|how far|how many|how much|signed|connected)\b/.test(t)) return null;
      const period = /\byesterday\b/.test(t) ? 'yesterday' : /\b(this|last|past) week\b|\bweek\b/.test(t) ? 'week' : /\btoday\b|\bthis morning\b|\btonight\b/.test(t) ? 'today' : (t.match(/\b(\d{4}-\d{2}-\d{2})\b/) || [])[1] || 'last';
      const asks = frame.kind === 'question' || ['tell', 'show', 'show_me'].includes(frame.act);
      return asks ? { score: 1.7, args: { period }, sure: true } : null;
    },
    async run(args, ctx) {
      const st = await status();
      if (!st.days.length) return { text: st.totals.learned ? `I have learned ${st.totals.learned} sets, but no day log is left.` : 'I have not trained yet. In Training, choose where the dataset is (Google Drive or a folder) and press Train now — or turn on the daily training.', answer: true, offer: openOffer };
      const iso = d => d.toISOString().slice(0, 10), now = new Date();
      let dates;
      if (args.period === 'today') dates = [iso(new Date(now - now.getTimezoneOffset() * 60000))];
      else if (args.period === 'yesterday') dates = [iso(new Date(now - now.getTimezoneOffset() * 60000 - 86400000))];
      else if (args.period === 'week') dates = st.days.map(d => d.date).filter(d => (now - new Date(d)) / 86400000 < 7.5);
      else if (/^\d{4}-/.test(args.period || '')) dates = [args.period];
      else dates = [st.days[0].date];
      const have = dates.filter(d => st.days.some(x => x.date === d));
      if (!have.length) return { text: `I did not train ${args.period === 'today' ? 'today' : args.period === 'yesterday' ? 'yesterday' : 'then'}. My last training was on ${st.days[0].date}${st.next_run ? `; the next one is ${when(st.next_run)}` : ''}.`, answer: true, offer: { label: `What I learned on ${st.days[0].date}`, skill: 'training.learned', args: { period: st.days[0].date } } };
      const presets = T(ctx).light_presets || {};
      const parts = [];
      for (const d of have.slice(0, 7)) parts.push(sayDay(await api('/api/agent/training/days/' + d), presets));
      parts.push(`In all I know ${st.totals.learned} sets, ${st.totals.words.toLocaleString('en-US')} words from their texts and ${st.totals.effects} things words do to the pictures.`);
      return { text: parts.join('\n\n'), answer: true, offer: openOffer };
    },
  },
  {
    id: 'training.status', name: 'Training status', cat: 'training', kinds: ['question'], acts: ['show', 'show_me', 'check', 'tell', 'train', 'learn', 'know'],
    summary: 'Says whether the training runs now (and how far it is), when it runs next, the last run, how much is learned and where the dataset comes from.',
    match(frame, ctx) {
      const t = whole(frame, ctx);
      if (!TRAIN_RX.test(t) && !/\bsets\b/.test(t)) return null;
      if (!STATUS_RX.test(t) && frame.qword !== 'when' && frame.qword !== 'count') return null;
      if (frame.kind !== 'question' && /\b(start|begin|now|again|stop|cancel|every|daily|schedule)\b/.test(t)) return null;
      return { score: /\b(when|next|status|progress|how far|running)\b/.test(t) ? 1.8 : 1.65, args: {}, sure: true };
    },
    async run(args, ctx) {
      const st = await status(), j = st.job, s = st.settings;
      const lines = [];
      if (j && j.state === 'running') lines.push(`Training now: ${j.step}${j.total ? ` — ${j.done} of ${j.total}` : ''}${j.current ? ` (${j.current})` : ''}. So far ${j.new_sets} new sets, ${j.files} files (${mb(j.bytes)}), ${j.learned} learned.`);
      else if (st.last) lines.push(`The last training ${st.last.state === 'done' ? 'finished' : st.last.state === 'stopped' ? 'was stopped' : 'failed'} ${new Date(st.last.finished * 1000).toLocaleString()}: ${st.last.new_sets || 0} new sets, ${st.last.learned || 0} learned${st.last.errors ? `, ${st.last.errors} problems` : ''}${st.last.state === 'error' ? ' — ' + st.last.step : ''}.`);
      else lines.push('I have not trained yet.');
      lines.push(s.schedule.on ? `The daily training is on: ${daysText(s.schedule.days)} at ${s.schedule.time}; next ${when(st.next_run)}.` : 'The daily training is off.');
      lines.push(s.source === 'drive' ? (st.drive.signed_in ? `The dataset comes from Google Drive (signed in as ${st.drive.email || st.drive.name}${st.root_name ? ', folder “' + st.root_name + '”' : ''}).` : st.drive.client ? 'The dataset comes from Google Drive, but I am not signed in.' : 'The dataset comes from Google Drive; the Google sign-in is not set up yet.') : `The dataset comes from the folder ${s.folder || '(not chosen yet)'}.`);
      lines.push(`I know ${st.totals.learned} sets in ${st.totals.categories} categories (${st.totals.files} files, ${mb(st.totals.bytes)} on this computer), ${st.totals.words.toLocaleString('en-US')} words and ${st.totals.effects} word effects.`);
      return { text: lines.join('\n'), answer: true, offer: openOffer };
    },
  },
  {
    id: 'training.run', name: 'Train now', cat: 'training', acts: ['train', 'learn', 'start', 'run', 'update', 'export', 'fetch', 'sync', 'begin'],
    summary: 'Starts a training now: fetches the new and changed sets of the dataset and learns from them (or only fetches, or learns again).',
    how: 'POST /api/agent/training/run {what: all | fetch | learn}. The work runs on the server; the Training view shows its progress and the day log keeps what it brought.',
    params: [{ name: 'what', type: 'text', label: 'What', def: 'all', options: ['all', 'fetch', 'learn'] }],
    match(frame, ctx) {
      if (frame.kind !== 'command' || frame.negated) return null;
      const t = whole(frame, ctx);
      if (!TRAIN_RX.test(t) && !/\bnew sets\b/.test(t)) return null;
      if (SCHEDULE_RX.test(t) || /\b(stop|cancel|pause|abort|off|disable)\b/.test(t)) return null;
      if (STATUS_RX.test(t) && !/\b(start|begin|now)\b/.test(t)) return null;
      if (/\b(open|show|view|page|settings?)\b/.test(t) && !/\b(now|start|begin)\b/.test(t)) return null;
      const what = /\b(only|just)\b.*\b(fetch|download|sync|get)\b|\b(fetch|download|sync)\b(?!.*\blearn)/.test(t) ? 'fetch' : /\b(again|relearn|re-learn|anew)\b/.test(t) && !/\b(fetch|download)\b/.test(t) ? 'learn' : 'all';
      return { score: ['train', 'learn', 'start', 'begin'].includes(frame.act) ? 1.7 : 1.35, args: { what }, sure: true };
    },
    async run(args, ctx) {
      try { await api('/api/agent/training/run', { method: 'POST', body: { what: args.what || 'all' } }); }
      catch (e) { return { ok: false, text: e.message, offer: openOffer }; }
      return { text: args.what === 'fetch' ? 'I am fetching the new sets now (no learning yet). Training shows the progress.' : args.what === 'learn' ? 'I am learning again from the sets I have. Training shows the progress.' : 'Training started: I fetch the new and changed sets, then learn from them. Training shows the progress; ask “what did you learn today?” when it is done.', offer: openOffer };
    },
  },
  {
    id: 'training.stop', name: 'Stop training', cat: 'training', acts: ['stop', 'cancel', 'pause', 'end', 'disable'],
    summary: 'Stops a training that is running. What it fetched and learned so far is kept; the next run goes on from there.',
    match(frame, ctx) {
      const t = whole(frame, ctx);
      if (!TRAIN_RX.test(t) || SCHEDULE_RX.test(t)) return null;
      return frame.kind === 'command' && ['stop', 'cancel', 'pause', 'end'].includes(frame.act) ? { score: 1.7, args: {}, sure: true } : null;
    },
    async run() {
      const st = await status();
      if (st.job?.state !== 'running') return { text: 'No training is running.', answer: true };
      await api('/api/agent/training/stop', { method: 'POST', body: {} });
      return { text: 'Stopping the training. What it fetched and learned so far is kept.' };
    },
  },
  {
    id: 'training.schedule', name: 'Daily training', cat: 'training', acts: [], anyAct: true,
    summary: 'Turns the daily training on or off and sets its time and days (“train every day at 3 am”, “train on weekdays at 22:30”, “turn off the daily training”).',
    how: 'Changes the schedule in the training settings. It runs while the program runs; a day missed while it was closed runs at the next start.',
    params: [{ name: 'on', type: 'bool', label: 'On', def: true }, { name: 'time', type: 'text', label: 'Time (HH:MM)', def: '03:00' }, { name: 'days', type: 'text', label: 'Days (0 = Monday)', def: '0,1,2,3,4,5,6' }],
    match(frame, ctx) {
      const t = whole(frame, ctx);
      if (frame.kind === 'question' && !/\b(can|could|would|will) you\b/.test(t)) return null;
      const about = TRAIN_RX.test(t) || /\bschedule\b/.test(t) && /\b(train|learn|dataset)/.test(t);
      if (!about || !SCHEDULE_RX.test(t)) return null;
      const args = {};
      if (/\b(off|stop|disable|no more|don'?t|do not|never)\b/.test(t) || frame.act === 'disable' || frame.negated) args.on = false;
      else args.on = true;
      const m = t.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.|o'?clock)?(?=\s|$|[,.!?])/);
      if (m && (m[2] || m[3] || /\bat\s+\d/.test(t))) {
        let h = +m[1]; const mi = +(m[2] || 0), ap = (m[3] || '').replace(/\./g, '');
        if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0;
        if (h <= 23 && mi <= 59) args.time = String(h).padStart(2, '0') + ':' + String(mi).padStart(2, '0');
      } else if (/\b(midnight)\b/.test(t)) args.time = '00:00';
      else if (/\bmorning\b/.test(t)) args.time = '07:00';
      else if (/\b(night|evening)\b/.test(t)) args.time = '22:00';
      if (/\bweekdays?\b/.test(t)) args.days = [0, 1, 2, 3, 4];
      else if (/\bweekends?\b/.test(t)) args.days = [5, 6];
      else if (/\bevery\s+day\b|\bdaily\b|\beach day\b/.test(t)) args.days = [0, 1, 2, 3, 4, 5, 6];
      else { const ds = DAY_NAMES.map((n, i) => new RegExp('\\b' + n.toLowerCase() + 's?\\b').test(t) ? i : -1).filter(i => i >= 0); if (ds.length) args.days = ds; }
      return { score: 1.75, args, sure: true };
    },
    async run(args) {
      const before = (await status()).settings.schedule;
      const sch = { on: args.on !== false && args.on !== 'false' };
      if (args.time) sch.time = args.time;
      if (args.days) sch.days = Array.isArray(args.days) ? args.days : String(args.days).split(/[ ,]+/).map(Number).filter(n => n >= 0 && n <= 6);
      let st;
      try { st = await api('/api/agent/training/settings', { method: 'POST', body: { schedule: sch } }); }
      catch (e) { return { ok: false, text: e.message }; }
      const after = st.settings.schedule, changes = [];
      if (before.on !== after.on) changes.push({ what: 'Daily training', from: before.on ? 'on' : 'off', to: after.on ? 'on' : 'off' });
      if (before.time !== after.time) changes.push({ what: 'Training time', from: before.time, to: after.time });
      if (before.days.join() !== after.days.join()) changes.push({ what: 'Training days', from: daysText(before.days), to: daysText(after.days) });
      const warn = after.on && !st.ready ? ' I cannot reach the dataset yet: set it up in Training first.' : '';
      return {
        text: after.on ? `I will train ${daysText(after.days)} at ${after.time} while the program runs; next ${when(st.next_run)}.${warn}` : 'The daily training is off. “Train now” still works.',
        changes, undo: async () => { await api('/api/agent/training/settings', { method: 'POST', body: { schedule: before } }); }, offer: warn ? openOffer : null,
      };
    },
  },
  {
    id: 'training.word', name: 'What the dataset taught', cat: 'training', kinds: ['question'], acts: ['explain', 'tell', 'describe', 'know', 'show', 'show_me'],
    summary: 'Says what a word of the prompts does to the pictures (“what does golden do?”), what a category looks like (“what do you know about concrete?”) or a light study (“how does golden hour look?”).',
    how: 'From the training knowledge: how often the word is in the texts, the measures that differ most between the sets with it and without it (Cohen’s d), and for a category its measures, palette and usual words.',
    params: [{ name: 'words', type: 'text', label: 'Word(s)' }],
    match(frame, ctx) {
      const k = T(ctx);
      if (!k.sets || !k.vocabulary) return null;
      const t = whole(frame, ctx);
      const toks = (frame.tokens || []).filter(x => x.kind === 'word'), raw = toks.map(x => x.w.toLowerCase()), lem = toks.map(x => String(x.lem || x.w).toLowerCase());
      const ignore = new Set(['what', 'does', 'do', 'did', 'is', 'are', 'mean', 'means', 'word', 'words', 'you', 'know', 'about', 'tell', 'me', 'the', 'a', 'an', 'in', 'of', 'dataset', 'training', 'learned', 'learn', 'look', 'looks', 'like', 'how', 'prompt', 'prompts', 'make', 'makes', 'to', 'pictures', 'picture', 'renders', 'thing', 'things', 'show', 'explain', 'describe', 'when', 'it', 'say', 'said', 'from', 'have', 'has', 'with', 'for', 'say', 'set', 'sets', 'there', 'anything', 'else']);
      // each word as written, else its plain form ("weathered" is learned as written; "chairs" as "chair")
      const isHit = w => k.vocabulary[w] || ctx.K.trainingCategory?.(w) || ctx.K.trainingPreset?.(w);
      const hits = []; let content = 0;
      raw.forEach((w, i) => {
        if (ignore.has(w) || ignore.has(lem[i]) || w.length < 2) return;
        content++;
        const h = isHit(w) ? w : isHit(lem[i]) ? lem[i] : null;
        if (h && !hits.includes(h)) hits.push(h);
      });
      if (!hits.length) return null;
      const cover = hits.length / Math.max(1, content);
      const hint = /\b(dataset|training|trained|learn|learned|learnt|prompts?|word|mean|means|look like|looks like|know about)\b/.test(t) || /\bhow (does|do|did|would|will)\b.*\blooks?\b/.test(t) && hits.some(w => ctx.K.trainingPreset?.(w) || ctx.K.trainingCategory?.(w));
      const strong = hits.some(w => ctx.K.effectsOf?.(w)?.length || ctx.K.trainingCategory?.(w));
      if (cover < 0.6) return null;
      // "what do you know about X" beats "what can you do" (1.8); a control of the program with these words is
      // still explained by help.explain unless the sentence speaks of the dataset
      const ctl = !hint && ctx.K.controlsFor ? ctx.K.controlsFor(hits, { concepts: frame.concepts, limit: 1 })[0] : null;
      const program = ctl && ctl.cover >= 0.6 && hits.some(w => ctl.ctl.label.toLowerCase().includes(w));
      // a word the dataset changes the pictures with: the answer also says what the program's control of that name does
      const score = (/\bknow about\b/.test(t) ? 1.9 : hint ? 1.5 : strong ? 1.12 : program ? 0.85 : 0.6) + 0.05 * cover;
      return frame.kind === 'question' || ['explain', 'tell', 'describe', 'show', 'show_me'].includes(frame.act) ? { score, args: { words: hits.join(' '), controlId: program ? ctl.ctl.id : null } } : null;
    },
    async run(args, ctx) {
      const K = ctx.K;
      await K.loadTraining?.();
      const k = T(ctx), presets = k.light_presets || {};
      const words = String(args.words || '').toLowerCase().split(/[ ,]+/).filter(Boolean);
      if (!k.sets) return { text: 'I have not trained yet, so I know nothing from the dataset.', answer: true, offer: openOffer };
      const out = [], swatches = [];
      const done = new Set();
      // a light study ("golden hour", "noon", "2700k")
      const preset = K.trainingPreset?.(words.join(' ')) || words.map(w => K.trainingPreset?.(w)).find(Boolean);
      if (preset) {
        out.push(`☀ The light study “${pretty(preset.name)}” (${preset.n} pictures): colour temperature ${fmtMeasure('cct', preset.cct)}, brightness ${fmtMeasure('b', preset.brightness)}, contrast ${fmtMeasure('c', preset.contrast)}, warmth ${fmtMeasure('w', preset.warmth)}, saturation ${fmtMeasure('s', preset.saturation)}, ${fmtMeasure('shadow_share', preset.shadow_share)} in shadow.`);
        if (preset.colour) swatches.push(preset.colour);
      }
      const sig = w => (K.effectsOf?.(w) || []).map(e => e.domain + e.measure + e.with).join('|');
      for (const w of words) {
        if (done.has(w)) continue; done.add(w);
        // words that are always together ("golden" and "hour") have the same effects: say them once
        const together = sig(w) ? words.filter(x => x !== w && !done.has(x) && sig(x) === sig(w)) : [];
        together.forEach(x => done.add(x));
        const label = [w, ...together].join(' ');
        const cat = K.trainingCategory?.(w);
        if (cat) {
          const c = cat.c, ms = c.measures || {};
          const keyOrder = c.kind === 'material' ? ['roughness.mean', 'metallic.mean', 'height.std', 'normal.bumpiness', 'color.grain', 'color.repeat_frac', 'color.warmth']
            : c.kind === 'model' ? ['model.w_h', 'model.d_h', 'model.fill'] : c.kind === 'light' ? ['light.brightness', 'light.cct', 'light.contrast']
            : ['beauty.brightness', 'beauty.cct', 'beauty.contrast', 'beauty.saturation', 'beauty.shadow_share', 'lighting.ratio'];
          const facts = keyOrder.filter(m => ms[m]).map(m => `${measureName(m, presets)} ${fmtMeasure(m, ms[m].mean)}${ms[m].n > 2 ? ` (${fmtMeasure(m, ms[m].min)}–${fmtMeasure(m, ms[m].max)})` : ''}`);
          out.push(`▦ ${cat.domain} › ${cat.name}: ${c.sets} sets from ${c.days?.length || 0} days. ${facts.length ? 'Usually ' + facts.join(', ') + '.' : ''}${c.words?.length ? ` Its texts say: ${c.words.slice(0, 10).join(', ')}.` : ''}`);
          swatches.push(...(c.palette || []).slice(0, 6));
          continue;
        }
        const v = k.vocabulary?.[w];
        if (!v) continue;
        const eff = (K.effectsOf?.(w) || []).slice(0, 6);
        let line = `“${label}” is in ${v[1]} set${v[1] === 1 ? '' : 's'} (${v[0]} times).`;
        if (eff.length) line += ' Sets with it, against those without: ' + eff.map(e => `${measureName(e.measure, presets)} ${fmtMeasure(e.measure, e.without)} → ${fmtMeasure(e.measure, e.with)} (${direction(e.measure, e.d)}${e.domain ? ', ' + e.domain : ''})`).join('; ') + '.';
        else line += ' I have not seen it change the pictures in a way I can measure yet.';
        const phrases = Object.entries(k.phrases || {}).filter(([p]) => p.split(' ').includes(w)).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([p]) => p);
        if (phrases.length) line += ` Often in: ${phrases.join(', ')}.`;
        out.push(line);
      }
      if (args.controlId) {
        const c = K.scanControls().find(x => x.id === args.controlId);
        if (c) out.push(`⚙ In the program, “${c.label}” (${K.where(c)})${c.desc ? ': ' + c.desc : ''}`);
      }
      if (!out.length) return { text: `I have not met “${words.join(' ')}” in the dataset.`, answer: true };
      return { text: out.join('\n\n'), answer: true, swatches: swatches.slice(0, 12) };
    },
  },
  {
    id: 'training.sets', name: 'Find sets in the dataset', cat: 'training', acts: ['find', 'show', 'show_me', 'search', 'list', 'open'], kinds: ['question'],
    summary: 'Finds sets of the dataset by their words, category or domain (“show me golden hour sets”, “which sets have concrete?”) and opens them in Training.',
    params: [{ name: 'q', type: 'text', label: 'Words' }],
    match(frame, ctx) {
      const t = whole(frame, ctx);
      if (!/\b(sets?|examples?|samples?)\b/.test(t) || !(TRAIN_RX.test(t) || /\b(find|show|search|list|which|any)\b/.test(t))) return null;
      if (/\bhow many\b|\bstatus\b/.test(t)) return null;
      const skip = new Set(['set', 'sets', 'example', 'examples', 'sample', 'samples', 'show', 'me', 'find', 'search', 'list', 'which', 'what', 'any', 'have', 'has', 'with', 'the', 'a', 'in', 'of', 'dataset', 'training', 'from', 'all', 'do', 'you', 'are', 'there', 'open', 'is']);
      const q = rawWords(frame).filter(w => !skip.has(w)).join(' ');
      return { score: 1.55, args: { q }, sure: true };
    },
    async run(args, ctx) {
      const r = await api('/api/agent/training/sets?limit=0&q=' + encodeURIComponent(args.q || ''));
      if (!r.total) return { text: args.q ? `No set has “${args.q}”.` : 'I have no sets yet.', answer: true, offer: openOffer };
      const list = r.sets.slice(0, 8).map(s => `• ${s.domain} › ${s.category} › ${s.name}${s.desc ? ' — ' + s.desc.slice(0, 90) : ''}`);
      return { text: `${r.total} set${r.total === 1 ? '' : 's'}${args.q ? ` with “${args.q}”` : ''}:\n${list.join('\n')}${r.total > 8 ? `\n… and ${r.total - 8} more.` : ''}`, answer: true, offer: { label: 'Show them in Training', skill: 'training.open', args: { pane: 'sets', q: args.q || '' } } };
    },
  },
  {
    id: 'training.open', name: 'Open Training', cat: 'training', acts: ['open', 'show', 'show_me', 'go', 'login', 'connect', 'set'], kinds: [],
    summary: 'Opens the Training view: where the dataset is, the Google sign-in, the daily schedule, the day logs, what was learned and the sets.',
    params: [{ name: 'pane', type: 'text', label: 'Part', def: 'days', options: ['days', 'knowledge', 'sets', 'drive'] }],
    match(frame, ctx) {
      const t = whole(frame, ctx);
      if (/\b(sign|log)\s*(in|into|on)\b|\bconnect\b.*\b(google|drive)\b|\bgoogle drive\b/.test(t) && frame.kind === 'command') return { score: 1.6, args: { pane: 'drive' }, sure: true };
      if (!/\btraining\b|\btrain view\b/.test(t)) return null;
      // (“open training”: the Training view, not the Train tab — unless “tab” is said)
      if (['open', 'show', 'show_me', 'go'].includes(frame.act) && !/\bsets?\b/.test(t)) return { score: /\btab\b/.test(t) ? 1.6 : 1.85, args: { pane: /\bknow|learned|knowledge\b/.test(t) ? 'knowledge' : /\blogs?\b|\bdays?\b/.test(t) ? 'days' : '' }, sure: true };
      return null;
    },
    async run(args, ctx) {
      if (!ctx.showView) return { text: 'The Training view is in the Agent tab, beside Brain.' };
      ctx.showView('training', { pane: args.pane, q: args.q });
      return { text: args.pane === 'drive' ? 'Here is the Google Drive sign-in (Training › Where the dataset is). Press “Sign in with Google”: Google opens in a new window.' : 'Training is open.' };
    },
  },
];
