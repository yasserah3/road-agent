import { scatterArray } from './asset-scatter.js';

// Manual individual & array placement of Generate-tab decals inside the 3D tab.
export function createSceneDecals3D(THREE, {
  host,
  scene,
  camera,
  renderer,
  world,
  sceneKey = () => 'default',
  onChange = () => {},
} = {}) {
  const panel = document.createElement('section');
  panel.className = 'panel';
  panel.id = 'sceneDecals3DPanel';
  panel.innerHTML = `
    <div class="panel-h">Decals <small>3D placement</small></div>
    <div class="panel-b">
      <div class="btn-row" style="margin-bottom:6px">
        <button type="button" class="btn secondary" data-refresh>Refresh decals</button>
        <button type="button" class="btn secondary" data-import>Import decal…</button>
        <input type="file" data-file accept=".png,.webp,.jpg,.jpeg" hidden>
      </div>
      <div class="field"><label>Decal</label>
        <select data-decal-choice class="select-full" aria-label="Choose decal"></select>
      </div>
      <div data-preview-row style="display:flex;align-items:center;gap:8px;margin:6px 0">
        <img data-thumb alt="" style="width:42px;height:42px;object-fit:contain;background:#101820;border:1px solid var(--line);border-radius:5px;padding:2px">
        <span class="note" data-decal-info style="margin:0">Loading decals…</span>
      </div>
      <div class="btn-row" style="margin:6px 0">
        <button type="button" class="btn secondary toggle" data-mode="single" aria-pressed="true">Individual</button>
        <button type="button" class="btn secondary toggle" data-mode="array" aria-pressed="false">Array</button>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">
        <label class="note">Width (m)<input type="number" data-width min="0.1" max="200" step="0.2" value="3"></label>
        <label class="note">Rotation (°)<input type="number" data-rot min="-360" max="360" step="5" value="0"></label>
      </div>
      <div data-array-opts hidden style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:4px">
        <label class="note">Count<input type="number" data-count min="2" max="200" step="1" value="5"></label>
        <label class="note">Spacing (m)<input type="number" data-gap min="0" max="500" step="0.5" value="0" title="0 = evenly spaced between start and end"></label>
      </div>
      <div class="btn-row" style="margin-top:8px">
        <button type="button" class="btn" data-place>Place in 3D</button>
        <button type="button" class="btn secondary" data-clear>Clear all</button>
      </div>
      <p class="note" data-status role="status" style="margin-top:6px">Choose a decal and click Place in 3D.</p>
      <div data-placed-list style="display:flex;flex-direction:column;gap:4px;max-height:170px;overflow:auto;margin-top:6px"></div>
    </div>
  `;
  if (host) host.append(panel);

  const $ = s => panel.querySelector(s);
  const status = t => { $('[data-status]').textContent = t; };
  const group = new THREE.Group();
  group.name = '_decals3D';
  scene.add(group);

  let decals = [];
  let entries = [];
  let mode = 'single'; // 'single' | 'array'
  let placing = false;
  let arrayStart = null;
  let pickStart = null;

  // Shared texture & material cache per decal ID (loaded once, reused by all placed copies)
  const matCache = new Map();
  const texLoader = new THREE.TextureLoader();

  function getDecalMaterial(decal) {
    if (matCache.has(decal.id)) return matCache.get(decal.id);
    const tex = texLoader.load(decal.url, () => { tex.needsUpdate = true; });
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      transparent: true,
      alphaTest: 0.04,
      roughness: 0.85,
      metalness: 0,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    matCache.set(decal.id, mat);
    return mat;
  }

  function storageKey() {
    return 'rta.decals3d.' + (sceneKey() || 'default');
  }

  function saveEntries() {
    try { localStorage.setItem(storageKey(), JSON.stringify(entries)); } catch {}
  }

  function loadEntries() {
    try {
      const raw = localStorage.getItem(storageKey());
      entries = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(entries)) entries = [];
    } catch { entries = []; }
    rebuildMeshes();
    renderList();
  }

  const presetUrlCache = new Map();
  async function loadPresetDecalEntry(key, spec) {
    const P = spec.presets?.[key];
    if (!P) return null;
    const id = 'preset:' + key;
    if (presetUrlCache.has(id)) return presetUrlCache.get(id);
    const values = {};
    for (const f of P.fields || []) {
      values[f.key] = typeof f.guide === 'number' ? f.guide : (f.min ?? 1);
    }
    const opts = {};
    for (const o of P.opts || []) opts[o.key] = o.default;
    const layer = { preset: key, values, opts };
    try {
      const r = await fetch('/api/marks/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ layer, colours: 'guide' }),
      });
      if (!r.ok) return null;
      const url = URL.createObjectURL(await r.blob());
      const dims = await new Promise(resolve => {
        const im = new Image();
        im.onload = () => resolve({ width: im.naturalWidth || 256, height: im.naturalHeight || 256 });
        im.onerror = () => resolve({ width: 256, height: 256 });
        im.src = url;
      });
      const entry = { id, name: P.label || key, url, width: dims.width, height: dims.height, isPreset: true };
      presetUrlCache.set(id, entry);
      return entry;
    } catch {
      return null;
    }
  }

  function syncPreview() {
    const d = decals.find(x => x.id === $('[data-decal-choice]').value);
    if (!d) {
      $('[data-thumb]').hidden = true;
      $('[data-decal-info]').textContent = decals.length ? 'Select a decal.' : 'No decals yet. Import one above or in Generate tab.';
      $('[data-place]').disabled = true;
      return;
    }
    $('[data-thumb]').hidden = false;
    $('[data-thumb]').src = d.url;
    $('[data-decal-info]').textContent = `${d.name} (${d.width}×${d.height}px)`;
    $('[data-place]').disabled = false;
  }

  async function refreshDecals() {
    try {
      const [decRes, specRes] = await Promise.all([
        fetch('/api/decals').then(r => r.ok ? r.json() : { decals: [] }).catch(() => ({ decals: [] })),
        fetch('/api/marks/spec').then(r => r.ok ? r.json() : null).catch(() => null),
      ]);
      const imported = decRes.decals || [];
      let presets = [];
      if (specRes?.order?.length) {
        presets = (await Promise.all(specRes.order.map(k => loadPresetDecalEntry(k, specRes)))).filter(Boolean);
      }
      decals = [...imported, ...presets];
      const sel = $('[data-decal-choice]');
      const prev = sel.value;
      sel.replaceChildren(...decals.map(x => new Option(x.isPreset ? `${x.name} (Preset)` : x.name, x.id)));
      if (decals.some(x => x.id === prev)) sel.value = prev;
      syncPreview();
      rebuildMeshes();
      renderList();
    } catch (e) {
      status('Could not load decals: ' + e.message);
    }
  }

  function clearGroup() {
    while (group.children.length) {
      const ch = group.children.pop();
      ch.geometry?.dispose();
    }
  }

  function rebuildMeshes() {
    clearGroup();
    for (const entry of entries) {
      if (entry.visible === false) continue;
      const d = decals.find(x => x.id === entry.decalId);
      if (!d) continue;
      const mat = getDecalMaterial(d);
      const w = Math.max(0.1, Number(entry.width_m) || 3);
      const h = w * ((d.height || 1) / (d.width || 1));
      const geo = new THREE.PlaneGeometry(w, h);
      geo.rotateX(-Math.PI / 2);
      for (const pt of entry.points || []) {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(pt.x, pt.y + 0.025, pt.z);
        m.rotation.y = THREE.MathUtils.degToRad(pt.rotDeg ?? entry.rotDeg ?? 0);
        m.renderOrder = 3;
        group.add(m);
      }
    }
    onChange();
  }

  function renderList() {
    const box = $('[data-placed-list]');
    box.replaceChildren();
    if (!entries.length) {
      const empty = document.createElement('span');
      empty.className = 'note';
      empty.textContent = 'No 3D decals placed yet.';
      box.append(empty);
      return;
    }
    for (const entry of entries) {
      const d = decals.find(x => x.id === entry.decalId);
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;align-items:center;gap:6px;padding:4px 6px;border:1px solid var(--line);border-radius:5px;font-size:12px';
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = entry.visible !== false;
      chk.title = 'Show/hide';
      chk.onchange = () => { entry.visible = chk.checked; saveEntries(); rebuildMeshes(); };
      const label = document.createElement('span');
      label.style.cssText = 'flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap';
      const cnt = (entry.points || []).length;
      label.textContent = `${d?.name || 'Decal'} (${cnt === 1 ? '1' : `${cnt} array`}, ${entry.width_m}m)`;
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'btn secondary';
      del.textContent = '×';
      del.style.cssText = 'padding:2px 7px;min-width:0';
      del.onclick = () => {
        entries = entries.filter(x => x.id !== entry.id);
        saveEntries(); rebuildMeshes(); renderList();
      };
      row.append(chk, label, del);
      box.append(row);
    }
  }

  function setMode(next) {
    mode = next;
    arrayStart = null;
    panel.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === next)));
    $('[data-array-opts]').hidden = next !== 'array';
    $('[data-array-opts]').style.display = next === 'array' ? 'grid' : 'none';
    if (placing) status(next === 'array' ? 'Click start point in 3D viewport…' : 'Click on any surface in 3D viewport to place decal…');
  }

  function setPlacing(active) {
    placing = active;
    arrayStart = null;
    $('[data-place]').textContent = active ? 'Cancel placing' : 'Place in 3D';
    $('[data-place]').classList.toggle('attention', active);
    if (renderer?.domElement) renderer.domElement.style.cursor = active ? 'crosshair' : '';
    if (active) {
      status(mode === 'array' ? 'Click start point in 3D viewport…' : 'Click on any surface in 3D viewport to place decal…');
    } else {
      status('Choose a decal and click Place in 3D.');
    }
  }

  function raycastSurface(ndc) {
    const wRoot = typeof world === 'function' ? world() : world;
    if (!wRoot || !camera) return null;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObject(wRoot, true);
    return hits[0] || null;
  }

  function snapY(x, z, fallbackY) {
    const wRoot = typeof world === 'function' ? world() : world;
    if (!wRoot) return fallbackY;
    const ray = new THREE.Raycaster(new THREE.Vector3(x, fallbackY + 200, z), new THREE.Vector3(0, -1, 0));
    const hit = ray.intersectObject(wRoot, true)[0];
    return hit ? hit.point.y : fallbackY;
  }

  // Listen for clicks on the 3D canvas while placing decals
  if (renderer?.domElement) {
    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', e => {
      if (placing && e.button === 0) pickStart = [e.clientX, e.clientY];
    });
    dom.addEventListener('pointerup', e => {
      if (!placing || !pickStart || e.button !== 0) return;
      const [sx, sy] = pickStart;
      pickStart = null;
      if (Math.hypot(e.clientX - sx, e.clientY - sy) > 5) return;
      e.stopPropagation();
      const r = dom.getBoundingClientRect();
      const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      const hit = raycastSurface(ndc);
      if (!hit) { status('Click on a ground, road, or building surface.'); return; }

      const decalId = $('[data-decal-choice]').value;
      const width_m = Math.max(0.1, Number($('[data-width]').value) || 3);
      const rotDeg = Number($('[data-rot]').value) || 0;

      if (mode === 'single') {
        entries.push({
          id: 'd3d_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
          decalId,
          width_m,
          rotDeg,
          visible: true,
          points: [{ x: hit.point.x, y: hit.point.y, z: hit.point.z, rotDeg }],
        });
        saveEntries(); rebuildMeshes(); renderList();
        status('Placed decal. Click again to place another or press Cancel placing.');
      } else {
        if (!arrayStart) {
          arrayStart = hit.point.clone();
          status('Start point set. Now click the end point for the decal array…');
          return;
        }
        const end = hit.point.clone();
        const count = Math.max(2, Math.min(200, Math.round(Number($('[data-count]').value) || 5)));
        const gap = Math.max(0, Number($('[data-gap]').value) || 0);
        const dx = end.x - arrayStart.x, dz = end.z - arrayStart.z;
        const pts = [];
        if (gap > 0) {
          const placed = scatterArray([arrayStart.x, arrayStart.z], [dx, dz], { count, gap, y: arrayStart.y });
          const baseYaw = Math.atan2(dx, dz) * 180 / Math.PI;
          for (const p of placed) {
            pts.push({ x: p.x, y: snapY(p.x, p.z, arrayStart.y), z: p.z, rotDeg: rotDeg + baseYaw });
          }
        } else {
          const baseYaw = Math.atan2(dx, dz) * 180 / Math.PI;
          for (let i = 0; i < count; i++) {
            const t = count === 1 ? 0 : i / (count - 1);
            const px = arrayStart.x + dx * t;
            const pz = arrayStart.z + dz * t;
            pts.push({ x: px, y: snapY(px, pz, arrayStart.y), z: pz, rotDeg: rotDeg + baseYaw });
          }
        }
        entries.push({
          id: 'd3d_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
          decalId,
          width_m,
          rotDeg,
          visible: true,
          points: pts,
        });
        arrayStart = null;
        saveEntries(); rebuildMeshes(); renderList();
        status(`Placed ${pts.length}-decal array. Click a new start point or Cancel placing.`);
      }
    }, true);
  }

  $('[data-decal-choice]').onchange = syncPreview;
  $('[data-refresh]').onclick = refreshDecals;
  $('[data-import]').onclick = () => $('[data-file]').click();
  $('[data-file]').onchange = async () => {
    const f = $('[data-file]').files[0];
    $('[data-file]').value = '';
    if (!f) return;
    const fd = new FormData();
    fd.append('file', f);
    try {
      status('Importing decal…');
      const r = await fetch('/api/decals/import', { method: 'POST', body: fd });
      const d = await r.json();
      if (!r.ok) throw new Error(d.detail || r.statusText);
      await refreshDecals();
      $('[data-decal-choice]').value = d.id;
      syncPreview();
      status(`Imported ${d.name}.`);
    } catch (e) { status(e.message); }
  };
  panel.querySelectorAll('[data-mode]').forEach(b => { b.onclick = () => setMode(b.dataset.mode); });
  $('[data-place]').onclick = () => setPlacing(!placing);
  $('[data-clear]').onclick = () => {
    entries = [];
    saveEntries(); rebuildMeshes(); renderList();
    status('Cleared all 3D decals for this scene.');
  };

  setMode('single');
  refreshDecals().then(loadEntries);

  return {
    reload: () => { loadEntries(); },
    refresh: refreshDecals,
    isPlacing: () => placing,
    cancel: () => setPlacing(false),
  };
}
