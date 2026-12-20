// Where a 3D model made from a sentence comes from (app/agent_model3d.py):
//   Agent      the program's own builder (recipes -> Sculta -> UVs -> the program's textures): free, offline, a fixed list of objects
//   3D API     a 3D AI model with your own key: Meshy, Tripo, Rodin, or a custom address; text -> 3D and picture -> 3D
//   Image API  an image model (the AI picture settings); the picture is turned into 3D when a 3D API is also set up
// The button next to the message box shows and changes the source. A click on “3D API” or “Image API” opens a window to type
// the key and choose the model (or type your own model name / address). Keys are typed only there; the page never gets them back.
import * as G from './genai.js';
import { importSceneFile } from '../model-upload.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

async function call(url, body) {
  const r = await fetch(url, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(typeof d.detail === 'string' ? d.detail : `The server answered ${r.status}.`);
  return d;
}
export const settings = () => call('/api/agent/model3d/settings');
export const save = body => call('/api/agent/model3d/settings', body);
export const test = body => call('/api/agent/model3d/test', body);
export const install = () => call('/api/agent/model3d/install', {});
export const tools = () => call('/api/agent/model3d/tools');

// the last settings read (skills match sentences without waiting for the server)
export let cache = null;
export async function refresh() {
  cache = await settings();
  dispatchEvent(new CustomEvent('model-source-changed', { detail: cache }));
  return cache;
}
export const SOURCE_NAMES = { agent: 'Agent', api3d: '3D API', image: 'Image API' };
// a source that needs a key says so on the button until the key is entered (then it is used at once, no restart)
const tail = w => !w ? '' : /key/.test(w) ? ' · waiting for key' : /address/.test(w) ? ' · needs address' : ' · set up';
export function sourceLabel(s = cache) {
  if (!s) return 'Agent';
  if (s.source === 'api3d') return (s.provider && s.provider !== 'none' ? `3D API · ${s.names[s.provider] || s.provider}` : '3D API') + tail(s.waiting?.api3d);
  if (s.source === 'image') return (s.image?.provider && s.image.provider !== 'none' ? `Image API · ${G.providerName(s.image.provider).replace(/ \(.*\)/, '')}` : 'Image API') + tail(s.waiting?.image);
  return s.ready?.agent === false ? 'Agent · install tools' : 'Agent';
}
export const waitingText = (s = cache) => (s?.source === 'api3d' ? s.waiting?.api3d : s?.source === 'image' ? s.waiting?.image : s && !s.ready?.agent ? 'The built-in Agent needs its tools: press Install Sculta' : null) || '';

// ------------------------------------------------------------------ running a job
const sleep = ms => new Promise(r => setTimeout(r, ms));
export async function makeModel(text, { image, source, progress } = {}) {
  const { id } = await call('/api/agent/model3d/jobs', { text, ...(image ? { image } : {}), ...(source ? { source } : {}) });
  for (;;) {
    const j = await call('/api/agent/model3d/jobs/' + id);
    progress?.(j.message, j.progress);
    if (j.state === 'done') return j.result;
    if (j.state === 'error') { const e = new Error(j.message); e.kind = j.kind; throw e; }
    await sleep(source === 'agent' || cache?.source === 'agent' ? 400 : 1500);
  }
}

// A generated model stays as a chat attachment until the user approves it.
import { reviewSceneImport } from '../imported-scene-editor.js';

async function chooseTargetScene() {
  const current = window.rtaSceneAPI?.current;
  if (current?.id) return current.id;
  const scenes = await call('/api/imported-scenes');
  const list = (scenes.scenes || []).filter(s => !s.attach);
  return new Promise(resolve => {
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;inset:0;z-index:12000;display:grid;place-items:center;background:#0009;padding:16px';
    const options = list.map(s => `<option value="${esc(s.id)}">${esc(s.name || s.id)}</option>`).join('');
    box.innerHTML = `<section style="width:min(460px,100%);background:var(--panel,#111a2e);color:var(--ink,#e2e8f0);border:1px solid var(--line,#334155);border-radius:12px;padding:18px;box-shadow:0 20px 60px #0008">
      <h3 style="margin:0 0 8px">Add model to a scene</h3><p style="color:var(--muted,#94a3b8);font-size:13px">There is no scene open. Open an existing scene or create a new one for this model.</p>
      <label style="display:block;margin:12px 0 6px;font-size:12px">Existing scene<select data-scene style="width:100%;padding:8px;background:var(--field,#0c1427);color:inherit;border:1px solid var(--line,#334155);border-radius:7px"><option value="">Choose a scene…</option>${options}</select></label>
      <label style="display:block;margin:12px 0 6px;font-size:12px">New scene name<input data-name value="My scene" maxlength="160" style="width:100%;box-sizing:border-box;padding:8px;background:var(--field,#0c1427);color:inherit;border:1px solid var(--line,#334155);border-radius:7px"></label>
      <div style="display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:16px">
       <button data-cancel>Cancel</button><button data-open>Open selected scene</button><button data-create class="primary">Create new scene</button>
      </div></section>`;
    document.body.append(box);
    const finish = value => { box.remove(); resolve(value); };
    box.querySelector('[data-cancel]').onclick = () => finish(null);
    box.querySelector('[data-open]').onclick = () => { const id = box.querySelector('[data-scene]').value; if (id) finish(id); };
    box.querySelector('[data-create]').onclick = async () => {
      const name = box.querySelector('[data-name]').value.trim() || 'My scene';
      const b = box.querySelector('[data-create]'); b.disabled = true; b.textContent = 'Creating…';
      try { const doc = await call('/api/imported-scenes', { name }); finish(doc.id); }
      catch (e) { b.disabled = false; b.textContent = 'Create new scene'; alert(e.message); }
    };
  });
}

export async function approveModelPreview(model, status = () => {}) {
  if (!model?.id || !model?.glb_url) throw new Error('This model preview is no longer available.');
  let sceneId = window.rtaSceneAPI?.current?.id || null;
  if (!sceneId) sceneId = await chooseTargetScene();
  if (!sceneId) return { cancelled: true };
  document.querySelector('.tabs .tab[data-tab="view3d"]')?.click();
  if (window.rtaSceneAPI?.current?.id !== sceneId) {
    document.querySelector('.tabs .tab[data-tab="view3d"]')?.click();
    for (let i = 0; i < 80 && !window.rtaSceneAPI?.open; i++) await new Promise(resolve => setTimeout(resolve, 100));
    if (!window.rtaSceneAPI?.open) throw new Error('The 3D scene editor did not finish opening.');
    await window.rtaSceneAPI.open(sceneId);
  }
  const blob = await (await fetch(model.glb_url)).blob();
  const file = new File([blob], (model.name || 'model').replace(/[^\\w.-]+/g, '_') + '.glb', { type: 'model/gltf-binary' });
  status('Preparing the model for scene import…');
  const staged = await importSceneFile(sceneId, file, { role: 'asset', scale: 1 }, status);
  status('Review the model parts before adding them…');
  const groups = await reviewSceneImport(staged, 'asset', 'environment');
  if (!groups?.length) return { cancelled: true };
  const fresh = await call('/api/imported-scenes/' + sceneId);
  const applied = await call('/api/imported-scenes/' + sceneId + '/imports/' + staged.id + '/apply', { revision: fresh.revision, groups });
  await window.rtaSceneAPI?.refresh?.();
  return { sceneId, added: (applied.layers || []).length, name: model.name };
}

export async function downloadModelPreview(model) {
  if (!model?.id) throw new Error('This model preview is no longer available.');
  const format = await new Promise(resolve => {
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;inset:0;z-index:12000;display:grid;place-items:center;background:#0009;padding:16px';
    box.innerHTML = `<section style="width:min(380px,100%);background:var(--panel,#111a2e);color:var(--ink,#e2e8f0);border:1px solid var(--line,#334155);border-radius:12px;padding:18px">
      <h3 style="margin:0 0 8px">Save 3D model to your PC</h3><p style="font-size:12px;color:var(--muted,#94a3b8)">Choose the model format. A ZIP will include the model and a textures folder.</p>
      <div style="display:grid;gap:7px;margin:14px 0"><label><input type="radio" name="rta-model-format" value="fbx" checked> FBX</label><label><input type="radio" name="rta-model-format" value="obj"> OBJ</label><label><input type="radio" name="rta-model-format" value="glb"> GLB</label></div>
      <div style="display:flex;justify-content:flex-end;gap:8px"><button data-cancel>Cancel</button><button data-save class="primary">Download ZIP</button></div></section>`;
    document.body.append(box);
    const finish = value => { box.remove(); resolve(value); };
    box.querySelector('[data-cancel]').onclick = () => finish(null);
    box.querySelector('[data-save]').onclick = () => finish(box.querySelector('input:checked')?.value || 'glb');
  });
  if (!format) return;
  const url = '/api/agent/model3d/download/' + encodeURIComponent(model.id) + '?format=' + encodeURIComponent(format) + '&name=' + encodeURIComponent(model.name || '3d-model');
  const response = await fetch(url);
  if (!response.ok) { const d = await response.json().catch(() => ({})); throw new Error(d.detail || 'The model ZIP could not be prepared.'); }
  const blob = await response.blob(), href = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = href;
  a.download = (model.name || '3d-model').replace(/[^\\w.-]+/g, '_') + '.zip';
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(href), 30000);
}

export { mountModelPreview } from './model-preview.js';

// ------------------------------------------------------------------ windows
const CSS = `
#rtaMSrc { position: fixed; inset: 0; z-index: 9000; display: grid; place-items: center; background: rgba(5,8,16,.55); }
#rtaMSrc .gx { width: min(560px, calc(100vw - 32px)); max-height: calc(100vh - 40px); overflow: auto; background: var(--panel, #111a2e); color: var(--ink, #e2e8f0);
  border: 1px solid var(--line, #243049); border-radius: 14px; box-shadow: 0 20px 60px rgba(0,0,0,.5); font-size: 13px; }
#rtaMSrc header { display: flex; align-items: center; gap: 8px; padding: 12px 16px; border-bottom: 1px solid var(--line, #243049); }
#rtaMSrc header h2 { margin: 0; font-size: 15px; flex: 1; }
#rtaMSrc .gx-body { padding: 14px 16px; display: grid; gap: 12px; }
#rtaMSrc label { display: grid; gap: 4px; color: var(--muted, #94a3b8); font-size: 12px; }
#rtaMSrc input, #rtaMSrc select { font: inherit; color: var(--ink, #e2e8f0); background: var(--field, #0c1427); border: 1px solid var(--line, #243049); border-radius: 8px; padding: 7px 9px; }
#rtaMSrc .gx-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
#rtaMSrc .gx-note { color: var(--muted, #94a3b8); font-size: 12px; line-height: 1.45; margin: 0; }
#rtaMSrc .gx-res { min-height: 18px; font-size: 12px; white-space: pre-wrap; }
#rtaMSrc .gx-res.ok { color: #86efac; } #rtaMSrc .gx-res.bad { color: #fca5a5; }
#rtaMSrc footer { display: flex; gap: 8px; justify-content: flex-end; padding: 12px 16px; border-top: 1px solid var(--line, #243049); }
#rtaMSrc button { font: inherit; color: inherit; background: var(--panel-2, #18223a); border: 1px solid var(--line, #243049); border-radius: 8px; padding: 6px 12px; cursor: pointer; }
#rtaMSrc button.primary { background: var(--grad, linear-gradient(135deg,#6366f1,#4f8cf0,#22d3ee)); border-color: transparent; color: #fff; font-weight: 600; }
#rtaMSrc button.x { padding: 2px 9px; }
#rtaMSrc [hidden] { display: none !important; }
#rtaMSrc .gx-key { display: flex; gap: 6px; } #rtaMSrc .gx-key input { flex: 1; }
#rtaMSrc .gx-chip { display: inline-block; padding: 1px 8px; border-radius: 99px; background: #1e2a46; margin: 2px 4px 2px 0; font-size: 11px; color: #cbd5e1; }
#rtaSrcMenu { position: absolute; bottom: calc(100% + 8px); left: 0; z-index: 50; width: min(360px, 92vw); background: var(--panel, #111a2e); border: 1px solid var(--line, #243049); border-radius: 12px; box-shadow: 0 14px 40px #0008; padding: 6px; }
#rtaSrcMenu button { display: grid; grid-template-columns: 18px 1fr; gap: 2px 8px; width: 100%; text-align: left; background: none; border: 0; border-radius: 8px; padding: 8px 10px; color: var(--ink, #e2e8f0); cursor: pointer; font: inherit; }
#rtaSrcMenu button:hover, #rtaSrcMenu button:focus-visible { background: #1e2a46; outline: 0; }
#rtaSrcMenu button[aria-checked="true"] { background: #1a2542; }
#rtaSrcMenu small { grid-column: 2; color: var(--muted, #94a3b8); font-size: 11.5px; line-height: 1.35; }
#rtaSrcMenu .dot { width: 9px; height: 9px; border-radius: 50%; margin-top: 4px; background: #64748b; } #rtaSrcMenu .dot.on { background: #4ade80; }
.ag-src { align-self: flex-end; height: 34px; flex: none; max-width: 260px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; }
@media (max-width: 520px) { #rtaMSrc .gx-row { grid-template-columns: 1fr; } }`;
function css() {
  if (document.getElementById('rtaMSrcCss')) return;
  const st = document.createElement('style'); st.id = 'rtaMSrcCss'; st.textContent = CSS; document.head.append(st);
}

const IMAGE_MODELS = { openai: ['gpt-image-1', 'dall-e-3', 'dall-e-2'], stability: ['core', 'ultra', 'sd3.5-large', 'sd3.5-large-turbo', 'sd3.5-medium'] };
const keyField = (name, label, saved) => `<label>${label}<span class="gx-key"><input type="password" autocomplete="off" spellcheck="false" data-key="${name}" placeholder="${saved ? 'Saved — type a new one to replace it' : 'Paste your key here'}">${saved ? `<button type="button" data-unkey="${name}">Remove</button>` : ''}</span></label>`;
// a model list with a “my own name” choice
const modelField = (id, label, list, current, own = 'My own model name…') => {
  const known = list.map(m => Array.isArray(m) ? m : [m, m]);
  const isOwn = current && !known.some(([v]) => v === current);
  return `<label>${label}<select data-msel="${id}">${known.map(([v, t]) => `<option value="${esc(v)}"${!isOwn && v === (current || '') ? ' selected' : ''}>${esc(t)}</option>`).join('')}<option value="__own"${isOwn ? ' selected' : ''}>${own}</option></select>
    <input data-mown="${id}" value="${esc(isOwn ? current : '')}" placeholder="Type the exact model name" ${isOwn ? '' : 'hidden'}></label>`;
};
const modelValue = (box, id) => { const s = box.querySelector(`[data-msel="${id}"]`); return s.value === '__own' ? box.querySelector(`[data-mown="${id}"]`).value.trim() : s.value; };

function shell(title, body, footer) {
  css();
  document.getElementById('rtaMSrc')?.remove();
  const box = document.createElement('div');
  box.id = 'rtaMSrc';
  box.addEventListener('keydown', e => { if (e.key !== 'Escape') e.stopPropagation(); });
  box.innerHTML = `<div class="gx" role="dialog" aria-modal="true" aria-labelledby="rtaMSrcT"><header><h2 id="rtaMSrcT">${title}</h2><button type="button" class="x" data-close aria-label="Close">×</button></header>
    <div class="gx-body">${body}<div class="gx-res" role="status" aria-live="polite"></div></div><footer>${footer}</footer></div>`;
  document.body.append(box);
  return box;
}
function closing(box, resolve) {
  const close = v => { box.remove(); document.removeEventListener('keydown', onKey, true); resolve(v); };
  const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(null); } };
  document.addEventListener('keydown', onKey, true);
  box.addEventListener('click', e => { if (e.target === box || e.target.closest('[data-close]')) close(null); });
  box.querySelectorAll('[data-msel]').forEach(sel => sel.addEventListener('change', () => { box.querySelector(`[data-mown="${sel.dataset.msel}"]`).hidden = sel.value !== '__own'; }));
  return close;
}

// resolves with the saved settings, or null when closed without saving
export async function openWindow(kind) {
  const s = await refresh();
  if (kind === 'api3d') return window3d(s);
  if (kind === 'image') return windowImage(s);
  return windowAgent(s);
}

function window3d(s) {
  const p0 = s.provider !== 'none' ? s.provider : 'meshy';
  const list = n => s.model_lists[n] || [];
  const panel = n => `<div data-p="${n}">${keyField(n, `${esc(s.names[n])} API key`, s.keys_set[n])}${modelField('m_' + n, 'Model', list(n), s.models[n])}</div>`;
  const box = shell('3D AI model', `
    <p class="gx-note">The agent sends your sentence (or a picture) to the 3D model you choose and imports the textured result as layers. You pay the service directly with your own key; the key stays on this computer and is sent only to that service.</p>
    <label>Service<select data-f="provider">${['meshy', 'tripo', 'rodin', 'custom'].map(k => `<option value="${k}"${k === p0 ? ' selected' : ''}>${esc(k === 'custom' ? 'Custom model / address…' : s.names[k])}</option>`).join('')}</select></label>
    ${panel('meshy')}${panel('tripo')}${panel('rodin')}
    <div data-p="custom">
      <div class="gx-row"><label>It speaks the protocol of<select data-c="protocol">${['meshy', 'tripo', 'rodin'].map(k => `<option value="${k}"${k === s.custom.protocol ? ' selected' : ''}>${esc(s.names[k])}</option>`).join('')}</select></label>
        <label>Address<input data-c="url" value="${esc(s.custom.url)}" placeholder="https://my-gateway.example.com"></label></div>
      ${keyField('custom', 'Your key for this address', s.keys_set.custom)}
      <label>Model name<input data-m="custom" value="${esc(s.models.custom)}" placeholder="the exact model name the service expects"></label>
    </div>
    <div class="gx-row"><label>Longest wait (s)<input type="number" min="30" max="3600" data-o="timeout" value="${esc(s.options.timeout)}"></label>
      <label data-poly>Faces for “Smart topology” (0 = its default)<input type="number" min="0" max="300000" data-o="polycount" value="${esc(s.options.polycount)}"></label></div>`,
    `<button type="button" data-test>Test key</button><button type="button" data-close>Cancel</button><button type="button" class="primary" data-save>Save and use</button>`);
  const $ = q => box.querySelector(q), res = $('.gx-res'), sel = $('[data-f="provider"]');
  const show = () => { box.querySelectorAll('[data-p]').forEach(el => el.hidden = el.dataset.p !== sel.value); $('[data-poly]').hidden = sel.value !== 'meshy'; };
  sel.addEventListener('change', show); show();
  const unkeys = new Set();
  box.querySelectorAll('[data-unkey]').forEach(b => b.addEventListener('click', () => { unkeys.add(b.dataset.unkey); b.previousElementSibling.placeholder = 'Will be removed on Save'; b.remove(); }));
  const collect = (includeSource = true) => {
    const body = { ...(includeSource ? { source: 'api3d' } : {}), provider: sel.value, models: { meshy: modelValue(box, 'm_meshy'), tripo: modelValue(box, 'm_tripo'), rodin: modelValue(box, 'm_rodin'), custom: $('[data-m="custom"]').value.trim() },
      custom: { protocol: $('[data-c="protocol"]').value, url: $('[data-c="url"]').value.trim() }, options: {}, keys: {} };
    box.querySelectorAll('[data-o]').forEach(el => body.options[el.dataset.o] = el.value);
    box.querySelectorAll('[data-key]').forEach(el => { if (el.value.trim()) body.keys[el.dataset.key] = el.value.trim(); });
    for (const k of unkeys) if (!body.keys[k]) body.keys[k] = null;
    return body;
  };
  return new Promise(resolve => {
    const close = closing(box, resolve);
    $('[data-save]').addEventListener('click', async () => {
      res.className = 'gx-res'; res.textContent = 'Saving…';
      try { const saved = await save(collect(true)); await refresh(); close(saved); } catch (e) { res.className = 'gx-res bad'; res.textContent = e.message; }
    });
    $('[data-test]').addEventListener('click', async () => {
      res.className = 'gx-res'; res.textContent = 'Saving and testing…';
      try {
        await save(collect(false)); box.querySelectorAll('[data-key]').forEach(el => { if (el.value) { el.value = ''; el.placeholder = 'Saved — type a new one to replace it'; } });
        const r = await test({ source: 'api3d', provider: sel.value }); res.className = 'gx-res ' + (r.ok ? 'ok' : 'bad'); res.textContent = r.text;
      } catch (e) { res.className = 'gx-res bad'; res.textContent = e.message; }
    });
    sel.focus();
  });
}

async function windowImage(s) {
  const g = await G.settings();
  const keep = ['none', 'openai', 'stability', 'custom', 'a1111', 'comfyui'];
  const p0 = g.provider && g.provider !== 'none' ? g.provider : 'openai';
  const box = shell('Image model', `
    <p class="gx-note">The agent first makes a picture of what you ask for with this image model${s.ready.api3d ? `, then turns it into a 3D model with ${esc(s.names[s.provider])}` : ' (set up a 3D API too and the picture is turned into 3D)'}. 3D results appear as an interactive chat preview before you approve import or save. Online services need your own key; a model on this PC (Automatic1111 / Forge, ComfyUI) is free.</p>
    <label>Service<select data-f="provider">${keep.map(k => `<option value="${k}"${k === p0 ? ' selected' : ''}>${esc(k === 'custom' ? 'Custom model / address…' : G.PROVIDER_NAMES[k])}</option>`).join('')}</select></label>
    <div data-p="openai">${keyField('openai', 'OpenAI API key', g.keys_set.openai)}${modelField('im_openai', 'Model', IMAGE_MODELS.openai, g.models.openai)}</div>
    <div data-p="stability">${keyField('stability', 'Stability AI API key', g.keys_set.stability)}${modelField('im_stability', 'Model', IMAGE_MODELS.stability, g.models.stability)}</div>
    <div data-p="custom"><p class="gx-note">Any service that answers like OpenAI’s image API (<code>/v1/images/generations</code>): your own gateway, a local server, or another provider.</p>
      <label>Address<input data-u="custom" value="${esc(g.urls.custom)}" placeholder="https://my-gateway.example.com"></label>
      ${keyField('custom', 'Your key for this address', g.keys_set.custom)}<label>Model name<input data-m="custom" value="${esc(g.models.custom)}" placeholder="the exact model name the service expects"></label></div>
    <div data-p="a1111"><div class="gx-row"><label>Address<input data-u="a1111" value="${esc(g.urls.a1111)}"></label><label>Checkpoint (empty = the loaded one)<input data-m="a1111_checkpoint" value="${esc(g.models.a1111_checkpoint)}"></label></div></div>
    <div data-p="comfyui"><div class="gx-row"><label>Address<input data-u="comfyui" value="${esc(g.urls.comfyui)}"></label><label>Checkpoint (empty = the first one)<input data-m="comfyui_checkpoint" value="${esc(g.models.comfyui_checkpoint)}"></label></div></div>
    <p class="gx-note" data-b3d></p>`,
    `<button type="button" data-test>Test connection</button><button type="button" data-close>Cancel</button><button type="button" class="primary" data-save>Save and use</button>`);
  const $ = q => box.querySelector(q), res = $('.gx-res'), sel = $('[data-f="provider"]');
  const show = () => box.querySelectorAll('[data-p]').forEach(el => el.hidden = el.dataset.p !== sel.value);
  sel.addEventListener('change', show); show();
  $('[data-b3d]').innerHTML = s.ready.api3d ? '' : 'Tip: without a 3D API the result is a picture only. Press the model button → “3D API” to add one.';
  const unkeys = new Set();
  box.querySelectorAll('[data-unkey]').forEach(b => b.addEventListener('click', () => { unkeys.add(b.dataset.unkey); b.previousElementSibling.placeholder = 'Will be removed on Save'; b.remove(); }));
  const collect = () => {
    const body = { provider: sel.value, urls: {}, models: { openai: modelValue(box, 'im_openai'), stability: modelValue(box, 'im_stability') }, keys: {} };
    box.querySelectorAll('[data-u]').forEach(el => body.urls[el.dataset.u] = el.value.trim());
    box.querySelectorAll('[data-m]').forEach(el => body.models[el.dataset.m] = el.value.trim());
    box.querySelectorAll('[data-key]').forEach(el => { if (el.value.trim()) body.keys[el.dataset.key] = el.value.trim(); });
    for (const k of unkeys) if (!body.keys[k]) body.keys[k] = null;
    return body;
  };
  return new Promise(resolve => {
    const close = closing(box, resolve);
    $('[data-save]').addEventListener('click', async () => {
      res.className = 'gx-res'; res.textContent = 'Saving…';
      try { await G.saveSettings(collect()); const saved = await save({ source: 'image' }); await refresh(); close(saved); } catch (e) { res.className = 'gx-res bad'; res.textContent = e.message; }
    });
    $('[data-test]').addEventListener('click', async () => {
      res.className = 'gx-res'; res.textContent = 'Saving and testing…';
      try {
        await G.saveSettings(collect()); box.querySelectorAll('[data-key]').forEach(el => { if (el.value) { el.value = ''; el.placeholder = 'Saved — type a new one to replace it'; } });
        const r = await G.test(sel.value); res.className = 'gx-res ' + (r.ok ? 'ok' : 'bad'); res.textContent = r.text;
      } catch (e) { res.className = 'gx-res bad'; res.textContent = e.message; }
    });
    sel.focus();
  });
}

function windowAgent(s) {
  const t = s.tools;
  const box = shell('Built-in model agent', `
    <p class="gx-note">The agent builds the model itself from a sentence, with the Sculta modeling engine and the program’s own textures: free, offline, no key. It can build:</p>
    <div>${s.objects.map(o => `<span class="gx-chip">${esc(o.name)}</span>`).join('')}</div>
    <p class="gx-note">Say sizes, counts and colours: “a modern 3-seater sofa 2.4 m wide in grey”, “a modern two storey villa with a pool”. For anything else choose a 3D API.</p>
    <p class="gx-note" data-state>${t.ready ? `The tools are installed${t.sculta_version ? ' (' + esc(t.sculta_version) + ')' : ''}.` : `Not installed yet: ${esc(t.missing.join(', '))}. ${t.node ? 'Press Install Sculta (no restart needed).' : esc(t.how)}`}</p>`,
    `${t.ready ? '' : '<button type="button" class="primary" data-install>Install Sculta</button>'}<button type="button" data-close>Close</button>`);
  return new Promise(resolve => {
    const close = closing(box, resolve), res = box.querySelector('.gx-res'), state = box.querySelector('[data-state]');
    const btn = box.querySelector('[data-install]');
    const watch = async () => {
      for (let i = 0; i < 600 && box.isConnected; i++) {
        await sleep(1000);
        const cur = await tools().catch(() => null);
        if (!cur) continue;
        res.className = 'gx-res'; res.textContent = cur.install.text || 'Installing…';
        if (cur.install.state !== 'running') {
          await refresh();
          const ok = cur.install.state === 'done' && cur.ready;
          res.className = 'gx-res ' + (ok ? 'ok' : 'bad'); res.textContent = ok ? 'Installed: the Agent can build models now.' : cur.install.text;
          if (ok) { state.textContent = `The tools are installed${cur.sculta_version ? ' (' + cur.sculta_version + ')' : ''}.`; btn?.remove(); } else if (btn) btn.disabled = false;
          return;
        }
      }
    };
    btn?.addEventListener('click', async () => {
      btn.disabled = true; res.className = 'gx-res'; res.textContent = 'Starting the install…';
      try { await install(); watch(); } catch (e) { res.className = 'gx-res bad'; res.textContent = e.message; btn.disabled = false; }
    });
    if (t.install?.state === 'running') { btn && (btn.disabled = true); watch(); }
  });
}

// ------------------------------------------------------------------ the button and its menu
// One menu at a time, however fast the button is pressed; a switch that fails says why on the button instead of doing nothing.
export function mountSourceButton(bar, beforeEl) {
  css();
  const wrap = document.createElement('span');
  // above the agent's animated blob, which lies over the top of the message bar and would take the clicks
  wrap.style.cssText = 'position:relative;z-index:3;display:inline-flex;align-self:flex-end;flex:none';
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'ag-btn small ag-src'; btn.setAttribute('aria-haspopup', 'menu'); btn.setAttribute('aria-expanded', 'false');
  btn.dataset.noUndo = '';
  let note = '', noteTimer = 0, busy = false, opening = false;
  const paint = () => {
    btn.textContent = '⬡ ' + (busy ? 'Switching…' : sourceLabel()) + ' ▾';
    btn.title = note || waitingText() || 'Where 3D models come from: the built-in Agent, a 3D API or an image API';
    btn.style.outline = note ? '1px solid #f87171' : '';
  };
  const flash = msg => { note = msg; paint(); clearTimeout(noteTimer); noteTimer = setTimeout(() => { note = ''; paint(); }, 9000); };
  paint();
  wrap.append(btn);
  bar.insertBefore(wrap, beforeEl);
  addEventListener('model-source-changed', paint);
  addEventListener('model-tools-changed', () => refresh().then(paint).catch(() => {}));      // Sculta was installed in About → Update
  const menus = () => document.querySelectorAll('#rtaSrcMenu');
  const closeMenu = () => { menus().forEach(m => m.remove()); btn.setAttribute('aria-expanded', 'false'); document.removeEventListener('pointerdown', away, true); };
  const away = e => { if (menus().length && !wrap.contains(e.target)) closeMenu(); };

  function menuItemsData(s) {
    return [
      { k: 'agent', name: 'Agent (built-in)', desc: `Builds ${s.objects.map(o => o.name).join(', ')} — free, offline, no key.`, ready: !!s.ready.agent, waiting: s.ready.agent ? '' : 'Tools not installed: press Install Sculta.' },
      { k: 'api3d', name: '3D API…', desc: 'Meshy, Tripo, Rodin or your own: any object from text or a picture. Key and model in the next window.', ready: !!s.ready.api3d, waiting: s.waiting?.api3d || '' },
      { k: 'image', name: 'Image API…', desc: 'OpenAI, Stability, your own address…: makes a picture, then 3D when a 3D API is set.', ready: !!s.ready.image, waiting: s.waiting?.image || '' },
    ];
  }

  function buildMenuRows(menu, s) {
    const items = menuItemsData(s);
    menu.innerHTML = items.map(it =>
      `<button type="button" role="menuitemradio" aria-checked="${s.source === it.k}" data-k="${it.k}">`
      + `<span class="dot${it.ready ? ' on' : ''}" title="${it.ready ? 'Ready' : 'Needs setup'}"></span>`
      + `<b>${esc(it.name)}</b>`
      + `<small><span data-desc>${esc(it.desc)}</span><b data-wait style="color:#fbbf24;margin-left:4px"${it.waiting ? '' : ' hidden'}>${esc(it.waiting)}</b></small>`
      + `</button>`
    ).join('');
    menu.dataset.built = '1';
    menu.querySelector('[aria-checked="true"]')?.focus();
  }

  // Update existing menu rows in place so keyboard focus and hover state are never interrupted.
  function patchMenuRows(menu, s) {
    for (const it of menuItemsData(s)) {
      const row = menu.querySelector(`button[data-k="${it.k}"]`);
      if (!row) continue;
      const checked = String(s.source === it.k);
      if (row.getAttribute('aria-checked') !== checked) row.setAttribute('aria-checked', checked);
      const dot = row.querySelector('.dot');
      if (dot) {
        const wantTitle = it.ready ? 'Ready' : 'Needs setup';
        if (dot.classList.contains('on') !== it.ready) dot.classList.toggle('on', it.ready);
        if (dot.getAttribute('title') !== wantTitle) dot.setAttribute('title', wantTitle);
      }
      const descEl = row.querySelector('[data-desc]');
      if (descEl && descEl.textContent !== it.desc) descEl.textContent = it.desc;
      const waitEl = row.querySelector('[data-wait]');
      if (waitEl) {
        if (waitEl.textContent !== it.waiting) waitEl.textContent = it.waiting;
        if (waitEl.hidden !== !it.waiting) waitEl.hidden = !it.waiting;
      }
    }
  }

  async function pick(k) {
    if (busy) return;
    // Key-based sources only commit once the user clicks "Save and use" in the modal, so Cancel never switches sources.
    if (k === 'api3d' || k === 'image') {
      try { await openWindow(k); } catch (err) { console.error('Model source:', err); flash(`Could not open ${SOURCE_NAMES[k]}: ${err.message || err}`); }
      paint();
      return;
    }
    busy = true; paint(); note = '';
    try {
      await save({ source: 'agent' });
      await refresh();
      busy = false; paint();
      if (!(cache?.ready.agent)) await openWindow('agent');
    } catch (err) {
      console.error('Model source:', err);
      busy = false;
      flash(`Could not switch to ${SOURCE_NAMES[k]}: ${err.message || err}`);
      await refresh().catch(() => {});
    }
    busy = false; paint();
  }

  // The menu appears at once from the last settings read, then updates changed fields in place when the server answers.
  function open() {
    if (opening || busy) return;
    opening = true;
    try {
      closeMenu();
      const hadCache = Boolean(cache);
      const menu = document.createElement('div'); menu.id = 'rtaSrcMenu'; menu.setAttribute('role', 'menu');
      wrap.append(menu); btn.setAttribute('aria-expanded', 'true');
      if (hadCache) buildMenuRows(menu, cache);
      else menu.innerHTML = '<small style="display:block;padding:8px 10px;color:#94a3b8">Reading the model settings…</small>';
      document.addEventListener('pointerdown', away, true);
      menu.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); closeMenu(); btn.focus(); } });
      menu.addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (!b) return; closeMenu(); pick(b.dataset.k); });
      refresh().then(s => {
        if (!menu.isConnected) return;
        if (menu.dataset.built) patchMenuRows(menu, s);
        else buildMenuRows(menu, s);
      }).catch(() => {
        if (menu.isConnected && !hadCache) { closeMenu(); flash('Could not read the model settings: is the server running?'); }
      });
    } finally { opening = false; }
  }
  btn.addEventListener('click', () => { if (menus().length) closeMenu(); else open(); });
  refresh().then(paint).catch(() => {});
  return { button: btn, paint };
}
