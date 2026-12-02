// The plant optimiser: opens after a plant is imported (Generate tab, Foliage), or from its layer.
// It builds the plant's levels of detail and impostor (ui/foliage-lod.js), shows them, and lets
// you walk through a test forest of thousands of copies with the optimisation on or off, with
// the frame rate, draw calls and triangles drawn, before saving them for placing.
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createFoliageField, defaultDistances, STRIDE} from './foliage-field.js';
import {DEFAULT_RATIOS, sourceParts, simplifyLevels, levelGeometries, bakeImpostor, saveOptimization} from './foliage-lod.js';

const API = location.origin.startsWith('http') ? '' : 'http://127.0.0.1:8765';
const LEVEL_COLOURS = [0x5bd17a, 0xf2c94c, 0xf2994a, 0xeb5757];
const css = `
#foliageOpt{position:fixed;inset:0;z-index:70;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:14px}
#foliageOpt[hidden]{display:none}
#foliageOpt .fo-card{width:min(1180px,100%);height:min(760px,100%);background:var(--panel,#1c2126);border:1px solid var(--line,#383f46);border-radius:10px;display:grid;grid-template-columns:1fr 330px;grid-template-rows:auto 1fr;overflow:hidden;color:var(--ink,#e4e7ea)}
#foliageOpt header{grid-column:1/3;display:flex;align-items:center;justify-content:space-between;padding:10px 14px;border-bottom:1px solid var(--line,#383f46)}
#foliageOpt header b{font-size:15px}
#foliageOpt .fo-x{background:none;border:none;color:var(--muted,#9aa3ab);font-size:22px;cursor:pointer}
#foliageOpt .fo-view{position:relative;min-height:0;background:#0f1418}
#foliageOpt .fo-view canvas{width:100%;height:100%;display:block}
#foliageOpt .fo-hud{position:absolute;left:10px;top:10px;background:rgba(10,14,18,.78);border:1px solid rgba(255,255,255,.12);border-radius:7px;padding:8px 10px;font:12px/1.5 ui-monospace,monospace;pointer-events:none;white-space:pre}
#foliageOpt .fo-modes{position:absolute;left:10px;bottom:10px;display:flex;gap:6px;flex-wrap:wrap}
#foliageOpt .fo-modes .btn,#foliageOpt .fo-row .btn{width:auto;margin:0}
#foliageOpt .fo-row .btn{flex:1 1 auto}
#foliageOpt .fo-modes button[aria-pressed="true"]{background:var(--blue,#3b82f6);color:#fff}
#foliageOpt .fo-labels{position:absolute;inset:0;pointer-events:none}
#foliageOpt .fo-labels span{position:absolute;transform:translate(-50%,0);font:12px system-ui;background:rgba(10,14,18,.75);padding:2px 6px;border-radius:4px;white-space:nowrap}
#foliageOpt aside{border-left:1px solid var(--line,#383f46);padding:12px;overflow:auto;font-size:12.5px}
#foliageOpt aside h3{font-size:12.5px;margin:12px 0 6px;color:var(--muted,#9aa3ab);text-transform:uppercase;letter-spacing:.04em}
#foliageOpt table{width:100%;border-collapse:collapse}
#foliageOpt td,#foliageOpt th{padding:3px 4px;text-align:left;border-bottom:1px solid rgba(255,255,255,.06);font-weight:normal}
#foliageOpt th{color:var(--muted,#9aa3ab);font-size:11.5px}
#foliageOpt td input{width:64px;background:var(--field,#1a1e22);color:inherit;border:1px solid var(--line,#383f46);border-radius:4px;padding:2px 4px}
#foliageOpt .fo-dot{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:5px;vertical-align:middle}
#foliageOpt .fo-atlas{width:100%;image-rendering:auto;background:repeating-conic-gradient(#2a2f35 0 25%,#1f2429 0 50%) 0 0/16px 16px;border-radius:4px}
#foliageOpt .fo-row{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
#foliageOpt label.fo-l{display:flex;align-items:center;gap:6px;margin:6px 0}
#foliageOpt .fo-status{min-height:18px;color:var(--muted,#9aa3ab);margin-top:8px}
#foliageOpt .fo-status.bad{color:var(--red,#e5484d)}
#foliageOpt .note{color:var(--muted,#9aa3ab);line-height:1.45}
@media (max-width:760px){#foliageOpt .fo-card{grid-template-columns:1fr;grid-template-rows:auto 55% 1fr}#foliageOpt aside{border-left:none;border-top:1px solid var(--line,#383f46)}}
`;

let open = null;
// note: a line under the title (e.g. which plant of an import); onClosed: when the window closes
export async function openFoliageOptimizer(object, {onSaved = () => {}, afterImport = false, note = '', onClosed = () => {}} = {}) {
  if (open) open.close();
  if (!document.getElementById('foliageOptCss')) { const s = document.createElement('style'); s.id = 'foliageOptCss'; s.textContent = css; document.head.append(s); }
  const root = document.createElement('div');
  root.id = 'foliageOpt'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-labelledby', 'foTitle');
  root.innerHTML = `<div class="fo-card">
  <header><b id="foTitle">Optimise plant · ${esc(object.name)}${note ? `<small style="display:block;font-weight:normal;color:var(--muted,#9aa3ab);margin-top:2px">${esc(note)}</small>` : ''}</b><button type="button" class="fo-x" data-close title="Close (Esc)">×</button></header>
  <div class="fo-view"><canvas></canvas><div class="fo-labels"></div><div class="fo-hud">Preparing…</div>
    <div class="fo-modes" role="group" aria-label="Preview">
      <button type="button" class="btn secondary" data-mode="levels" aria-pressed="true">Levels side by side</button>
      <button type="button" class="btn secondary" data-mode="forest" aria-pressed="false">Forest test</button>
    </div></div>
  <aside>
    <p class="note">Browsers have no Nanite (it needs desktop GPU features WebGL lacks), so the plant gets the same result the classic way: <b>levels of detail</b> (simplified copies of the mesh for distance), an <b>impostor</b> (a card with the plant pre-rendered from 16 views, for far away), <b>GPU instancing</b> (one draw call for all copies of a level) and <b>culling</b> (copies out of view are skipped).</p>
    <h3>Levels</h3>
    <table><thead><tr><th>Level</th><th>Share</th><th>Triangles</th><th>Up to (m)</th></tr></thead><tbody data-levels></tbody></table>
    <div class="fo-row"><button type="button" class="btn secondary" data-rebuild disabled>Rebuild levels</button><button type="button" class="btn secondary" data-auto disabled>Default distances</button></div>
    <h3>Impostor</h3>
    <canvas class="fo-atlas" data-atlas width="256" height="256" aria-label="The impostor atlas: the plant from 8 directions at 2 heights"></canvas>
    <p class="note" data-impnote></p>
    <h3>Forest test</h3>
    <label class="fo-l">Copies <input type="range" data-count min="200" max="40000" step="200" value="5000"> <span data-countv>5000</span></label>
    <label class="fo-l"><input type="checkbox" data-on checked> Optimisation on</label>
    <label class="fo-l"><input type="checkbox" data-tint> Colour each level</label>
    <p class="note">With optimisation off every copy is drawn in full, one draw call each, as plants were drawn before (capped at 8,000 copies so the page stays usable). Drag to orbit, right-drag to pan, scroll to zoom.</p>
    <div class="fo-row"><button type="button" class="btn secondary" data-skip>${afterImport ? 'Skip for now' : 'Close'}</button><button type="button" class="btn secondary" data-remove hidden>Remove optimisation</button><button type="button" class="btn" data-save disabled>Save &amp; use for placing</button></div>
    <div class="fo-status" role="status" data-status></div>
  </aside></div>`;
  document.body.append(root);
  const $ = s => root.querySelector(s), status = (text, bad) => { $('[data-status]').textContent = text; $('[data-status]').classList.toggle('bad', !!bad); };
  const canvas = $('canvas'), view = $('.fo-view');
  const renderer = new THREE.WebGLRenderer({canvas, antialias: true});
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1)); renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x9fb8cc); scene.fog = null;
  scene.add(new THREE.HemisphereLight(0xdfefff, 0x4a5a3a, 1.3));
  const sun = new THREE.DirectionalLight(0xfff2dd, 2.2); sun.position.set(60, 100, 40); scene.add(sun);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({color: 0x6f7f52})); ground.scale.setScalar(4000); scene.add(ground);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 6000);
  const fitSceneClip = span => {
    const far = Math.max(6000, span * 4);
    camera.near = Math.max(0.1, far / 20000);
    camera.far = far;
    camera.updateProjectionMatrix();
    ground.scale.setScalar(Math.max(4000, span * 2.5));
  };
  const controls = new OrbitControls(camera, canvas); controls.enableDamping = true;
  let raf = 0, closed = false, mode = 'levels', field = null, brute = null, previews = [], parts = [], levels = [], impostor = null, impTexture = null, template = null;
  let height = object.height_m || 1, width = Math.max(object.width_m || 1, object.depth_m || 1);
  let ratios = object.lod?.levels?.map(l => l.ratio) || DEFAULT_RATIOS.slice();
  let distances = object.lod?.distances?.slice() || null;
  const tintMaterials = LEVEL_COLOURS.map(c => new THREE.MeshLambertMaterial({color: c}));
  const originalMaterial = new WeakMap();

  const close = () => {
    if (closed) return; closed = true; cancelAnimationFrame(raf); clearScene();
    impTexture?.dispose(); tintMaterials.forEach(m => m.dispose()); renderer.dispose(); controls.dispose(); root.remove(); removeEventListener('keydown', key); open = null;
    try { onClosed(); } catch (error) { console.error(error); }
  };
  const key = e => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
  addEventListener('keydown', key);
  root.addEventListener('pointerdown', e => { if (e.target === root) close(); });
  $('[data-close]').onclick = close; $('[data-skip]').onclick = close;
  open = {close};

  function resize() {
    const r = view.getBoundingClientRect();
    renderer.setSize(Math.max(1, r.width), Math.max(1, r.height), false);
    camera.aspect = Math.max(1, r.width) / Math.max(1, r.height); camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(view);

  function clearScene() {
    for (const p of previews) { p.userData.field?.dispose(); p.removeFromParent(); }
    previews = [];
    field?.dispose(); field = null;
    if (brute) { brute.removeFromParent(); brute = null; }
    $('.fo-labels').replaceChildren();
  }
  // The levels side by side, each labelled with its triangles; the impostor card turns with the view.
  function showLevels() {
    clearScene();
    const gap = width * 1.6, all = [...template.levels.map((parts, i) => ({parts, i})), ...(template.impostor ? [{impostor: true, i: template.levels.length}] : [])];
    all.forEach((entry, k) => {
      const x = (k - (all.length - 1) / 2) * gap, instances = new Float32Array([x, 0, 0, 0, 1]);
      if (entry.impostor) {
        // one copy, impostor only: a field whose only level is the card
        const f = createFoliageField(THREE, {template: {...template, levels: []}, instances, name: 'impostor'});
        f.setDistances([1e9]); f.group.userData.label = 'Impostor · 2 triangles'; scene.add(f.group); previews.push(f.group); f.group.userData.field = f;
      } else {
        const g = new THREE.Group();
        for (const p of entry.parts) { const m = new THREE.Mesh(p.geometry, p.material); if (p.matrix) { m.matrixAutoUpdate = false; m.matrix.copy(p.matrix); } g.add(m); }
        g.position.x = x; g.userData.label = `LOD${entry.i} · ${fmt(levels[entry.i].triangles)} triangles`; scene.add(g); previews.push(g);
      }
    });
    fitSceneClip(Math.max(gap * all.length, height * 2));
    camera.position.set(0, height * 0.9, gap * all.length * 0.75 + height); controls.target.set(0, height * 0.45, 0); controls.update();
  }
  function forestInstances(count) {
    // a natural-looking stand: copies on a jittered grid, turned and scaled at random
    const spacing = Math.max(1.2, width * 0.9), side = Math.ceil(Math.sqrt(count)), values = new Float32Array(count * STRIDE);
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < count; i++) {
      const gx = i % side, gz = Math.floor(i / side);
      values.set([(gx - side / 2 + rnd() * 0.8) * spacing, 0, (gz - side / 2 + rnd() * 0.8) * spacing, rnd() * Math.PI * 2, 0.8 + rnd() * 0.45], i * STRIDE);
    }
    return {values, extent: side * spacing};
  }
  function showForest() {
    clearScene();
    const on = $('[data-on]').checked;
    let count = +$('[data-count]').value;
    if (!on && count > 8000) { count = 8000; status('Optimisation off: the test is capped at 8,000 copies.'); }
    const {values, extent} = forestInstances(count);
    fitSceneClip(Math.max(extent, height * 4));
    if (on) {
      field = createFoliageField(THREE, {template, instances: values, name: object.name, castShadow: false});
      scene.add(field.group); applyTint();
    } else {
      // as before: every copy its own full-detail mesh, one draw call per part per copy
      brute = new THREE.Group();
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
      for (let i = 0; i < count; i++) {
        const o = i * STRIDE, holder = new THREE.Group();
        holder.position.set(values[o], values[o + 1], values[o + 2]); holder.quaternion.copy(q.setFromAxisAngle(up, values[o + 3])); holder.scale.setScalar(values[o + 4]);
        for (const p of template.levels[0]) { const mesh = new THREE.Mesh(p.geometry, p.material); if (p.matrix) { mesh.matrixAutoUpdate = false; mesh.matrix.copy(p.matrix); } holder.add(mesh); }
        brute.add(holder);
      }
      scene.add(brute); m.identity();
    }
    if (!forestShown) {
      camera.position.set(-extent * 0.55, height * 1.8, -extent * 0.55); controls.target.set(0, height * 0.5, 0); controls.update(); forestShown = true;
    }
  }
  let forestShown = false;
  function applyTint() {
    if (!field) return;
    const tint = $('[data-tint]').checked;
    field.group.traverse(n => {
      if (!n.isInstancedMesh) return;
      const level = n.userData.plantLevel, imp = n.material?.userData?.impostor;
      if (imp) { n.material.color.set(tint ? LEVEL_COLOURS[3] : 0xffffff); return; }
      if (!originalMaterial.has(n)) originalMaterial.set(n, n.material);
      n.material = tint ? tintMaterials[Math.min(level, 2)] : originalMaterial.get(n);
    });
  }
  function setMode(next) {
    mode = next;
    root.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
    if (!template) return;
    mode === 'forest' ? showForest() : showLevels();
  }
  root.querySelectorAll('[data-mode]').forEach(b => { b.onclick = () => setMode(b.dataset.mode); });
  $('[data-count]').oninput = () => { $('[data-countv]').textContent = fmt(+$('[data-count]').value); };
  $('[data-count]').onchange = () => { if (mode === 'forest') showForest(); else setMode('forest'); };
  $('[data-on]').onchange = () => { if (mode === 'forest') showForest(); else setMode('forest'); };
  $('[data-tint]').onchange = () => { if (mode !== 'forest') setMode('forest'); else applyTint(); };

  // ---- frame loop and the numbers
  let frames = 0, since = performance.now(), fps = 0;
  function loop() {
    if (closed) return;
    raf = requestAnimationFrame(loop);
    controls.update();
    field?.update(camera);
    for (const p of previews) p.userData.field?.update(camera);
    renderer.render(scene, camera);
    frames++;
    const now = performance.now();
    if (now - since > 500) { fps = frames * 1000 / (now - since); frames = 0; since = now; hud(); }
    labels();
  }
  function hud() {
    const info = renderer.info.render;
    let text = `${fps.toFixed(0)} fps · ${fmt(info.calls)} draw calls · ${fmt(info.triangles)} triangles`;
    if (mode === 'forest' && field) {
      const s = field.stats();
      text += `\n${fmt(s.copies)} copies: ` + s.drawn.map((c, i) => `${i < template.levels.length ? 'LOD' + i : 'impostor'} ${fmt(c)}`).join(' · ') + ` · culled ${fmt(s.copies - s.drawn.reduce((a, b) => a + b, 0))}`;
    } else if (mode === 'forest' && brute) text += `\n${fmt(brute.children.length)} copies, all full detail (optimisation off)`;
    $('.fo-hud').textContent = text;
  }
  const projected = new THREE.Vector3();
  function labels() {
    const host = $('.fo-labels');
    if (mode !== 'levels') { if (host.childElementCount) host.replaceChildren(); return; }
    const r = canvas.getBoundingClientRect();
    previews.forEach((p, i) => {
      let span = host.children[i];
      if (!span) { span = document.createElement('span'); host.append(span); }
      span.textContent = p.userData.label || '';
      const x = p.position.x || (p.userData.field ? p.userData.field.bounds.getCenter(projected).x : 0);
      projected.set(x, -0.2, 0).project(camera);
      span.style.left = ((projected.x + 1) / 2 * r.width) + 'px'; span.style.top = ((1 - projected.y) / 2 * r.height + 6) + 'px';
    });
  }

  // ---- the levels table
  function renderTable() {
    const rows = [...levels.map((l, i) => ({name: 'LOD' + i, share: l.ratio, tris: l.triangles, i})), {name: 'Impostor', share: null, tris: 2, i: levels.length}];
    $('[data-levels]').innerHTML = rows.map(r => `<tr><td><span class="fo-dot" style="background:#${LEVEL_COLOURS[Math.min(r.i, 3)].toString(16).padStart(6, '0')}"></span>${r.name}</td>
      <td>${r.share === null ? '—' : r.i === 0 ? '100%' : `<input type="number" min="1" max="99" step="1" value="${Math.round(r.share * 100)}" data-share="${r.i}" aria-label="${r.name} share of triangles, percent">%`}</td>
      <td>${fmt(r.tris)}</td><td><input type="number" min="1" step="1" value="${Math.round(distances[r.i])}" data-dist="${r.i}" aria-label="${r.name} drawn up to, metres"></td></tr>`).join('');
    root.querySelectorAll('[data-dist]').forEach(input => input.onchange = () => {
      const next = distances.slice(); next[+input.dataset.dist] = Math.max(1, +input.value || 1);
      for (let i = 1; i < next.length; i++) next[i] = Math.max(next[i], next[i - 1] + 1);
      distances = next; template.distances = distances; field?.setDistances(distances); renderTable();
    });
    root.querySelectorAll('[data-share]').forEach(input => input.onchange = () => { ratios[+input.dataset.share] = Math.min(.99, Math.max(.01, (+input.value || 10) / 100)); $('[data-rebuild]').disabled = false; status('Press Rebuild levels to apply the new shares.'); });
  }

  async function build() {
    status('Simplifying the plant into levels of detail…');
    levels = await simplifyLevels(parts, ratios, () => new Promise(r => setTimeout(r)));
    if (closed) return;
    const geoms = levels.map(l => levelGeometries(THREE, parts, l));
    status('Rendering the impostor views…');
    await new Promise(r => setTimeout(r, 20));
    impostor = bakeImpostor(THREE, geoms[0]);
    impTexture?.dispose();
    impTexture = new THREE.CanvasTexture(impostor.canvas); impTexture.flipY = false; impTexture.colorSpace = THREE.SRGBColorSpace; impTexture.anisotropy = 4;
    distances = distances?.length === levels.length + 1 ? distances : defaultDistances(height, levels.length, true);
    template = {name: object.name, levels: geoms, impostor: {...impostor, material: {map: impTexture}}, distances, height, radius: impostor.radius};
    const atlas = $('[data-atlas]'); atlas.width = impostor.canvas.width; atlas.height = impostor.canvas.height; atlas.getContext('2d').drawImage(impostor.canvas, 0, 0);
    $('[data-impnote]').textContent = `${impostor.frames} directions × ${impostor.elevations.length} heights, ${impostor.tile} px each (${impostor.canvas.width} × ${impostor.canvas.height} atlas). The two nearest views are blended as the camera turns.`;
    renderTable();
    const saving = levels[0].triangles * 5000;
    status(`Ready. Full detail ${fmt(levels[0].triangles)} triangles a copy; the last mesh level ${fmt(levels.at(-1).triangles)}. A forest of 5,000 was ${fmt(saving)} triangles; far copies now cost 2.`);
    $('[data-save]').disabled = false; $('[data-rebuild]').disabled = true; $('[data-auto]').disabled = false;
    setMode(mode);
  }
  $('[data-rebuild]').onclick = () => build().catch(e => status(e.message, true));
  $('[data-auto]').onclick = () => { distances = defaultDistances(height, levels.length, true); template.distances = distances; field?.setDistances(distances); renderTable(); };
  $('[data-save]').onclick = async () => {
    $('[data-save]').disabled = true; status('Saving the levels with the plant…');
    try {
      const saved = await saveOptimization(API, object.id, {levels, impostor, distances});
      status('Saved. Every placement of this plant now draws with these levels, in the 3D tab and the HTML export.');
      onSaved(saved); $('[data-remove]').hidden = false;
    } catch (e) { status(e.message, true); }
    $('[data-save]').disabled = false;
  };
  $('[data-remove]').hidden = !object.lod;
  $('[data-remove]').onclick = async () => {
    const r = await fetch(API + '/api/objects/' + object.id + '/foliage-lod', {method: 'DELETE'}), res = await r.json().catch(() => ({}));
    if (!r.ok) { status(res.detail || 'Could not remove it.', true); return; }
    onSaved(res); $('[data-remove]').hidden = true; status('Removed: the plant draws in full detail again.');
  };

  resize(); loop();
  try {
    const gltf = await new GLTFLoader().loadAsync(API + '/api/objects/' + object.id + '/foliage/source.glb?v=' + encodeURIComponent(object.content_revision || '0'));
    if (closed) return;
    parts = sourceParts(gltf.scene);
    if (!parts.length) throw new Error('This plant has no meshes.');
    const box = new THREE.Box3().setFromObject(gltf.scene), size = box.getSize(new THREE.Vector3());
    height = Math.max(0.2, size.y); width = Math.max(0.2, size.x, size.z);
    await build();
  } catch (e) { status('Could not prepare the plant: ' + e.message, true); $('.fo-hud').textContent = 'Not available'; }
  return open;
}

const fmt = n => Math.round(n || 0).toLocaleString('en-US');
const esc = t => String(t).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
window.openFoliageOptimizer = openFoliageOptimizer;
