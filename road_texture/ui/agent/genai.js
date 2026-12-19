// Agent media phase 3: AI picture models. The prompt writer, the server calls (app/agent_genai.py) and the
// AI settings window. Nothing is sent to any model until a provider is chosen in the window; keys are typed
// only there (never in the chat) and the page never gets them back.
const lower = s => String(s || '').toLowerCase();

async function call(url, body) {
  const r = await fetch(url, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(typeof d.detail === 'string' ? d.detail : `The server answered ${r.status}.`);
  return d;
}
export const settings = () => call('/api/agent/genai/settings');
export const saveSettings = body => call('/api/agent/genai/settings', body);
export const test = provider => call('/api/agent/genai/test', provider ? { provider } : {});
export const generate = job => call('/api/agent/genai/generate', job);
export const generateVideo = job => call('/api/agent/genai/video', job);
export const PROVIDER_NAMES = { none: 'Not set up', a1111: 'Automatic1111 / Forge (this PC)', comfyui: 'ComfyUI (this PC)', openai: 'OpenAI images (your key)', stability: 'Stability AI (your key)', custom: 'Custom endpoint (your key)' };
export const providerName = p => PROVIDER_NAMES[p] || p;

// ------------------------------------------------------------------ the prompt writer
const STYLES = [
  ['watercolour', /\bwater ?colou?rs?\b/, 'watercolor painting, soft washes, paper texture'],
  ['oil painting', /\boil (painting|paint)\b/, 'oil painting, visible brush strokes, rich colours'],
  ['anime', /\banime|manga|ghibli[- ]?like\b/, 'anime style illustration, clean lines, vibrant colours'],
  ['pencil sketch', /\b(pencil|charcoal|sketch|line drawing)\b/, 'detailed pencil sketch, graphite, cross hatching'],
  ['3d render', /\b(3d render|octane|unreal engine|cgi)\b/, 'high quality 3d render, global illumination, octane render'],
  ['cinematic', /\b(cinematic|movie still|film still|film look)\b/, 'cinematic film still, anamorphic lens, shallow depth of field, color graded'],
  ['concept art', /\bconcept art\b/, 'concept art, matte painting, highly detailed'],
  ['pixel art', /\bpixel art\b/, 'pixel art, 16-bit'],
  ['drone photo', /\b(drone|aerial|bird'?s[- ]eye)\b/, 'aerial drone photograph, wide angle, high detail'],
];
const ARCH = /\b(house|villa|building|tower|garage|interior|room|kitchen|living room|bedroom|office|facade|apartment|cabin|cottage|architecture|architectural|skyscraper|street|courtyard|garden|pool|patio|lobby)\b/;
const TIME_TAGS = [
  [/\b(golden hour|sunset|sundown)\b/, 'golden hour, warm low sunlight, long shadows'],
  [/\b(sunrise|dawn|early morning)\b/, 'sunrise, soft pink morning light'],
  [/\b(blue hour|dusk|twilight)\b/, 'blue hour, twilight, warm windows glowing'],
  [/\b(night|midnight|at night)\b/, 'night, artificial lights, moody'],
  [/\b(noon|midday|bright day|sunny)\b/, 'bright daylight, clear sky'],
  [/\b(overcast|cloudy)\b/, 'overcast sky, soft diffuse light'],
  [/\b(rain|rainy|raining)\b/, 'rain, wet reflective surfaces'],
  [/\b(snow|snowy|winter)\b/, 'snow, winter'],
  [/\b(fog|foggy|mist|misty)\b/, 'fog, atmospheric haze'],
];
const COMMAND = /^(?:(?:please|can you|could you|would you|i want you to|i want|i need|let'?s)\s+)*(?:make|create|generate|draw|paint|render|give|show|produce|imagine|design|get|do|turn|convert|transform|restyle|change|redo)\s+(?:me\s+|us\s+)?/;
const NOUN = /^(?:(?:a|an|the|some|\d+|one|two|three|four)\s+)?(?:(?:new|nice|beautiful|good|high[- ]quality|hq|detailed|realistic|photo[- ]?realistic|photoreal|ai|a\.i\.|stable diffusion|sdxl|dall[- ]?e|openai|comfy ?ui|ai[- ]generated|real|true[- ]to[- ]life|lifelike|square|wide|tall|portrait|landscape|4k|8k|hd|full hd)\s+)*(?:pictures?|images?|photos?|photographs?|renders?|renderings?|illustrations?|art(?:works?)?|paintings?|wallpapers?|posters?|shots?|visuali[sz]ations?|versions?|videos?|clips?|animations?|movies?|films?)\s*(?:of|showing|with|that shows)?\s*/;
const TAIL = /\s*(?:\b(?:with|using|in|by|on|through|via)\s+(?:the\s+)?(?:ai|a\.i\.|stable diffusion|sdxl|comfy ?ui|automatic1111|a1111|forge|openai|dall[- ]?e|stability(?: ai)?|flux)\b(?:\s+model)?|\bplease\b|\bfor me\b|\bin (?:4k|8k|hd|full hd|1080p|720p|square|portrait|landscape|16:9|9:16|1:1|4:3|3:2)( format)?\b|\b\d{3,4}\s*[x×]\s*\d{3,4}\b|\b\d{1,2}\s*:\s*\d{1,2}\b|\b(?:with )?(?:seed|steps|strength|cfg)\s*[:=]?\s*\d+(?:\.\d+)?\b)/g;

export function subjectOf(text) {
  const quoted = [...String(text || '').replace(/[“”]/g, '"').matchAll(/"([^"]+)"/g)].map(m => m[1]);
  let t = lower(text).replace(/[“”]/g, '"').trim();
  t = t.replace(/"[^"]*"/g, ' ').replace(TAIL, ' ').replace(/\s+/g, ' ').trim();
  t = t.replace(COMMAND, '').replace(NOUN, '').replace(/^(?:of|showing)\s+/, '').replace(/[.!?]+$/, '').trim();
  // what only says “this one, made real” is no part of the subject: the view / the render, realistic, a length
  t = t.replace(/\b(?:the |this |my |our |that )?(?:3d )?(?:view|viewport|scene|last render|latest render|render|rendering|picture|image|screenshot)\b/g, ' ')
    .replace(/^\s*(?:it|this|that|them)\b/, ' ')
    .replace(/\b(?:look(?:s|ing)?\s+)?(?:more\s+)?(?:photo ?realistic|photoreal|realistic|real[- ]life|lifelike|true[- ]to[- ]life|hyper ?realistic|ultra ?realistic|real looking|like a (?:real )?photo(?:graph)?|(?:a |an )?(?:real|actual) photo(?:graph)?)\b/g, ' ')
    .replace(/\b(?:without|with no|no more)\s+[a-z ,]+?(?=$|,|\b(?:and|with|in|at)\b)/g, ' ')
    .replace(/\b(?:into|as|like)\s+(?:a |an )?(?=\s|$)/g, ' ').replace(/\b(?:into|as|like)\s*$/g, ' ')
    .replace(/,?\s*\b\d+(?:\.\d+)?\s*(?:s|sec|secs|seconds?|min|minutes?)\b(?:\s+long)?/g, ' ')
    .replace(/\b(?:video|videos|clip|animation|movie)\b/g, ' ').replace(/^\s*(?:look|looks)\b/, ' ')
    .replace(/\s+(?:in|at|with|of|for|as)\s*$/, ' ')
    .replace(/\s*,\s*(?:,\s*)*/g, ', ').replace(/\s+/g, ' ').replace(/^[\s,]+|[\s,]+$/g, '').trim();
  return { subject: t, quoted };
}
// {prompt, negative, style, photo}: from the sentence; `scene` adds what the 3D view shows (restyle)
export function writePrompt(text, { scene = null } = {}) {
  const t = lower(text);
  const { subject, quoted } = subjectOf(text);
  const style = STYLES.find(([, rx]) => rx.test(t));
  const photo = !style || style[0] === 'drone photo' || style[0] === 'cinematic';
  const parts = [];
  if (scene) parts.push(scene.what);
  if (subject && !(scene && /^(it|this|that|the (scene|view|render|picture|image|last render|3d view|viewport))$/.test(subject))) parts.push(subject.replace(/^(?:the |a |an )?(?:scene|view|render|picture|last render)\s+(?:as|into|like)\s+/, ''));
  if (quoted.length) parts.push(`with the text "${quoted.join(' ')}"`);
  if (style) parts.push(style[2]);
  else parts.push(ARCH.test(t + ' ' + (scene?.what || '')) ? 'professional architectural photography, photorealistic, natural light, sharp focus, high detail' : 'photorealistic photograph, natural light, sharp focus, high detail, 35mm');
  for (const [rx, tag] of TIME_TAGS) if (rx.test(t) && !parts.some(p => p.includes(tag))) parts.push(tag);
  if (scene?.time && !TIME_TAGS.some(([rx]) => rx.test(t))) parts.push(scene.time);
  const negative = ['blurry', 'low quality', 'jpeg artifacts', 'distorted', 'deformed', 'watermark', 'signature',
    ...(quoted.length ? [] : ['text', 'logo']), ...(photo ? ['cartoon', 'drawing', 'painting', 'cgi', 'plastic look'] : []),
    ...(ARCH.test(t) || scene ? ['warped lines', 'crooked walls'] : []), ...(/\b(people|person|man|woman|child|family|crowd)\b/.test(t) ? ['extra fingers', 'bad hands', 'extra limbs'] : [])];
  const said = /\bwithout ([a-z ,]+?)(?:$|\b(?:and|with|in|at)\b)/.exec(t);
  if (said) negative.push(...said[1].split(/,| and /).map(s => s.trim()).filter(Boolean));
  // night, blue hour or rain light is not “natural light”
  if (parts.some(p => /\b(night|blue hour|rain)\b/.test(p))) for (let i = 0; i < parts.length; i++) parts[i] = parts[i].replace(/, natural light|natural light, /, '');
  return { prompt: parts.filter(Boolean).join(', ').replace(/\s+/g, ' ').replace(/, ,/g, ','), negative: [...new Set(negative)].join(', '), style: style ? style[0] : 'photo', photo, subject };
}

// ------------------------------------------------------------------ the AI settings window
const CSS = `
#rtaGenai { position: fixed; inset: 0; z-index: 9000; display: grid; place-items: center; background: rgba(5,8,16,.55); }
#rtaGenai .gx { width: min(560px, calc(100vw - 32px)); max-height: calc(100vh - 40px); overflow: auto; background: var(--panel, #111a2e); color: var(--ink, #e2e8f0);
  border: 1px solid var(--line, #243049); border-radius: 14px; box-shadow: 0 20px 60px rgba(0,0,0,.5); font-size: 13px; }
#rtaGenai header { display: flex; align-items: center; gap: 8px; padding: 12px 16px; border-bottom: 1px solid var(--line, #243049); }
#rtaGenai header h2 { margin: 0; font-size: 15px; flex: 1; }
#rtaGenai .gx-body { padding: 14px 16px; display: grid; gap: 12px; }
#rtaGenai label { display: grid; gap: 4px; color: var(--muted, #94a3b8); font-size: 12px; }
#rtaGenai input, #rtaGenai select, #rtaGenai textarea { font: inherit; color: var(--ink, #e2e8f0); background: var(--field, #0c1427); border: 1px solid var(--line, #243049); border-radius: 8px; padding: 7px 9px; }
#rtaGenai textarea { min-height: 70px; font-family: ui-monospace, monospace; font-size: 11px; }
#rtaGenai .gx-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
#rtaGenai .gx-note { color: var(--muted, #94a3b8); font-size: 12px; line-height: 1.45; margin: 0; }
#rtaGenai .gx-res { min-height: 18px; font-size: 12px; }
#rtaGenai .gx-res.ok { color: #86efac; } #rtaGenai .gx-res.bad { color: #fca5a5; }
#rtaGenai footer { display: flex; gap: 8px; justify-content: flex-end; padding: 12px 16px; border-top: 1px solid var(--line, #243049); }
#rtaGenai button { font: inherit; color: inherit; background: var(--panel-2, #18223a); border: 1px solid var(--line, #243049); border-radius: 8px; padding: 6px 12px; cursor: pointer; }
#rtaGenai button.primary { background: var(--grad, linear-gradient(135deg,#6366f1,#4f8cf0,#22d3ee)); border-color: transparent; color: #fff; font-weight: 600; }
#rtaGenai button.x { padding: 2px 9px; }
#rtaGenai [hidden] { display: none !important; }
#rtaGenai .gx-key { display: flex; gap: 6px; } #rtaGenai .gx-key input { flex: 1; }
@media (max-width: 520px) { #rtaGenai .gx-row { grid-template-columns: 1fr; } }`;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// opens the window; resolves with the saved settings (or null when closed without saving)
export async function openSettings({ provider } = {}) {
  document.getElementById('rtaGenai')?.remove();
  if (!document.getElementById('rtaGenaiCss')) { const st = document.createElement('style'); st.id = 'rtaGenaiCss'; st.textContent = CSS; document.head.append(st); }
  const s = await settings();
  if (provider && PROVIDER_NAMES[provider]) s.provider = provider;
  const box = document.createElement('div');
  box.id = 'rtaGenai';
  // keys pressed in the window stay in it (the program's shortcuts listen on the window)
  box.addEventListener('keydown', e => { if (e.key !== 'Escape') e.stopPropagation(); });
  const keyField = (name, label) => `<label>${label}<span class="gx-key"><input type="password" autocomplete="off" spellcheck="false" data-key="${name}" placeholder="${s.keys_set[name] ? 'Saved — type a new one to replace it' : 'Paste your key here'}">${s.keys_set[name] ? `<button type="button" data-unkey="${name}">Remove</button>` : ''}</span></label>`;
  box.innerHTML = `<div class="gx" role="dialog" aria-modal="true" aria-labelledby="rtaGenaiT">
    <header><h2 id="rtaGenaiT">AI pictures &amp; video</h2><button type="button" class="x" data-close aria-label="Close">×</button></header>
    <div class="gx-body">
      <p class="gx-note">Choose where realistic pictures are made. A model on this PC (Automatic1111 / Forge or ComfyUI) is free and keeps everything here; an online service needs your own key and sends the prompt (and the view's picture, when you ask to make the view realistic) only to that service.</p>
      <label>Provider<select data-f="provider">${Object.entries(PROVIDER_NAMES).map(([k, v]) => `<option value="${k}"${k === s.provider ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
      <div data-p="a1111">
        <div class="gx-row"><label>Address<input data-u="a1111" value="${esc(s.urls.a1111)}" placeholder="http://127.0.0.1:7860"></label>
        <label>Checkpoint (empty = the loaded one)<input data-m="a1111_checkpoint" value="${esc(s.models.a1111_checkpoint)}"></label></div>
        <label>ControlNet depth model (keeps the buildings in place; empty = none)<input data-m="a1111_controlnet" value="${esc(s.models.a1111_controlnet)}" placeholder="e.g. control_v11f1p_sd15_depth"></label>
        <p class="gx-note">Start it with <code>--api</code> (webui-user.bat: <code>set COMMANDLINE_ARGS=--api</code>).</p>
      </div>
      <div data-p="comfyui">
        <div class="gx-row"><label>Address<input data-u="comfyui" value="${esc(s.urls.comfyui)}" placeholder="http://127.0.0.1:8188"></label>
        <label>Checkpoint (empty = the first one)<input data-m="comfyui_checkpoint" value="${esc(s.models.comfyui_checkpoint)}"></label></div>
        <label>Your picture workflow (optional; ComfyUI → Save (API), with {{prompt}}, {{negative}}, {{seed}}, {{width}}, {{height}}, {{image}} …)<textarea data-w="comfyui_image">${esc(s.workflows.comfyui_image)}</textarea></label>
        <label>Your video workflow (for AI videos: AnimateDiff / Stable Video Diffusion …, same placeholders + {{frames}}, {{fps}})<textarea data-w="comfyui_video">${esc(s.workflows.comfyui_video)}</textarea></label>
      </div>
      <div data-p="openai">${keyField('openai', 'OpenAI API key')}<label>Model<input data-m="openai" value="${esc(s.models.openai)}" placeholder="gpt-image-1"></label></div>
      <div data-p="stability">${keyField('stability', 'Stability AI API key')}<label>Model<select data-m="stability">${['core', 'ultra', 'sd3.5-large', 'sd3.5-large-turbo', 'sd3.5-medium'].map(m => `<option${m === s.models.stability ? ' selected' : ''}>${m}</option>`).join('')}</select></label></div>
      <div class="gx-row" data-local><label>Steps<input type="number" min="1" max="150" data-o="steps" value="${esc(s.options.steps)}"></label>
        <label>Guidance (CFG)<input type="number" min="0" max="30" step="0.5" data-o="cfg" value="${esc(s.options.cfg)}"></label></div>
      <div class="gx-row"><label>How much a picture may change (0–1)<input type="number" min="0.05" max="1" step="0.05" data-o="strength" value="${esc(s.options.strength)}"></label>
        <label>Longest wait (s)<input type="number" min="10" max="1800" data-o="timeout" value="${esc(s.options.timeout)}"></label></div>
      <div class="gx-res" role="status" aria-live="polite"></div>
    </div>
    <footer><button type="button" data-test>Test connection</button><button type="button" data-close>Cancel</button><button type="button" class="primary" data-save>Save</button></footer></div>`;
  document.body.append(box);
  const $ = q => box.querySelector(q), res = $('.gx-res'), sel = $('[data-f="provider"]');
  const show = () => { for (const el of box.querySelectorAll('[data-p]')) el.hidden = el.dataset.p !== sel.value; $('[data-local]').hidden = !['a1111', 'comfyui'].includes(sel.value); };
  sel.addEventListener('change', show); show();
  const unkeys = new Set();
  box.querySelectorAll('[data-unkey]').forEach(b => b.addEventListener('click', () => { unkeys.add(b.dataset.unkey); b.previousElementSibling.placeholder = 'Will be removed on Save'; b.remove(); }));
  const collect = () => {
    const body = { provider: sel.value, urls: {}, models: {}, workflows: {}, options: {}, keys: {} };
    box.querySelectorAll('[data-u]').forEach(el => body.urls[el.dataset.u] = el.value);
    box.querySelectorAll('[data-m]').forEach(el => body.models[el.dataset.m] = el.value);
    box.querySelectorAll('[data-w]').forEach(el => body.workflows[el.dataset.w] = el.value);
    box.querySelectorAll('[data-o]').forEach(el => body.options[el.dataset.o] = el.value);
    box.querySelectorAll('[data-key]').forEach(el => { if (el.value.trim()) body.keys[el.dataset.key] = el.value.trim(); });
    for (const k of unkeys) if (!body.keys[k]) body.keys[k] = null;
    return body;
  };
  return new Promise(resolve => {
    const close = v => { box.remove(); document.removeEventListener('keydown', onKey, true); resolve(v); };
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(null); } };
    document.addEventListener('keydown', onKey, true);
    box.addEventListener('click', e => { if (e.target === box || e.target.closest('[data-close]')) close(null); });
    $('[data-save]').addEventListener('click', async () => {
      res.className = 'gx-res'; res.textContent = 'Saving…';
      try { const saved = await saveSettings(collect()); close(saved); }
      catch (e) { res.className = 'gx-res bad'; res.textContent = e.message; }
    });
    $('[data-test]').addEventListener('click', async () => {
      res.className = 'gx-res'; res.textContent = 'Saving and testing…';
      try { await saveSettings(collect()); box.querySelectorAll('[data-key]').forEach(el => { if (el.value) { el.value = ''; el.placeholder = 'Saved — type a new one to replace it'; } }); const r = await test(sel.value); res.className = 'gx-res ' + (r.ok ? 'ok' : 'bad'); res.textContent = r.text; }
      catch (e) { res.className = 'gx-res bad'; res.textContent = e.message; }
    });
    sel.focus();
  });
}
