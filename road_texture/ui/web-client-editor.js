// Standalone Client Editor for the exported HTML viewer. No editor dependencies.
import { LOOK_PRESETS, LOOK_NEUTRAL } from './web-look.js';

export function setupClientEditor({ THREE, scene, camera, lighting, getGrade, onGradeChange, home }) {
  const $ = id => document.getElementById(id);
  const panel = $('clientEditorPanel');
  const toggle = $('clientEditorToggle');
  if (!panel || !toggle) return null;

  const setOpen = open => {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open && $('lightingPanel')) $('lightingPanel').hidden = false;
  };
  toggle.onclick = () => { setOpen(panel.hidden); toggle.blur(); };
  $('clientEditorClose').onclick = () => setOpen(false);

  // Section tabs inside Client Editor (one active section at a time keeps the UI clean & uncluttered)
  const tabs = [...panel.querySelectorAll('[data-ce-tab]')];
  const panes = [...panel.querySelectorAll('[data-ce-pane]')];
  const showTab = name => {
    for (const b of tabs) b.setAttribute('aria-pressed', String(b.dataset.ceTab === name));
    for (const p of panes) p.hidden = p.dataset.cePane !== name;
  };
  for (const b of tabs) b.onclick = () => showTab(b.dataset.ceTab);
  showTab('sky');

  // --- Weather ---
  const wMode = $('ceWeatherMode'), wDensity = $('ceWeatherDensity'), wVal = $('ceWeatherDensityVal');
  if (lighting && wMode && wDensity) {
    const syncWeather = () => {
      const w = lighting.getWeather();
      wMode.value = w.mode;
      wDensity.value = w.density;
      wVal.textContent = Math.round(w.density) + '%';
      wDensity.disabled = w.mode === 'clear';
    };
    wMode.onchange = () => { lighting.setWeather({ mode: wMode.value }); syncWeather(); onGradeChange?.(); };
    wDensity.oninput = () => { lighting.setWeather({ density: Number(wDensity.value) }); syncWeather(); onGradeChange?.(); };
    syncWeather();
  }

  // --- Street Lamps (Strength + Kelvin 2000 K – 10000 K) ---
  const lampTemp = $('ceLampTemp'), lampTempVal = $('ceLampTempVal'), lampSwatch = $('ceLampSwatch');
  const syncTempUI = k => {
    if (!lampTemp) return;
    lampTemp.value = k;
    lampTempVal.textContent = Math.round(k) + ' K';
    if (lampSwatch && lighting?.kelvinToRGB) {
      const [r, g, b] = lighting.kelvinToRGB(k);
      lampSwatch.style.background = `rgb(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)})`;
    }
  };
  if (lighting && lampTemp) {
    syncTempUI(lighting.getLampTemp());
    lampTemp.oninput = () => {
      const k = lighting.setLampTemp(Number(lampTemp.value));
      syncTempUI(k);
      onGradeChange?.();
    };
  }

  // --- Look & LUT ---
  const lookSelect = $('ceLookPreset'), lookExp = $('ceLookExposure'), lookCon = $('ceLookContrast'),
    lookSat = $('ceLookSaturation'), lookWarm = $('ceLookWarmth'), lookVig = $('ceLookVignette'),
    lookMix = $('ceLookLutMix'), lookReset = $('ceLookReset');
  const initialLook = { ...(getGrade?.()?.settings || LOOK_NEUTRAL) };
  if (lookSelect) {
    for (const [key, entry] of Object.entries(LOOK_PRESETS)) {
      const o = document.createElement('option'); o.value = key; o.textContent = entry.label;
      lookSelect.append(o);
    }
  }
  const syncLookUI = () => {
    const s = getGrade?.()?.settings || LOOK_NEUTRAL;
    const set = (el, valId, v, fmt = x => x.toFixed(2)) => {
      if (!el) return;
      el.value = v;
      const out = $(valId);
      if (out) out.textContent = fmt(Number(v));
    };
    set(lookExp, 'ceLookExposureVal', s.exposure ?? 0, x => (x >= 0 ? '+' : '') + x.toFixed(2) + ' EV');
    set(lookCon, 'ceLookContrastVal', s.contrast ?? 0);
    set(lookSat, 'ceLookSaturationVal', s.saturation ?? 1);
    set(lookWarm, 'ceLookWarmthVal', s.warmth ?? 0);
    set(lookVig, 'ceLookVignetteVal', s.vignette ?? 0);
    set(lookMix, 'ceLookLutMixVal', s.lut_mix ?? 1, x => Math.round(x * 100) + '%');
  };
  const applyLookPatch = patch => {
    const g = getGrade?.();
    if (!g?.update) return;
    g.update(patch);
    syncLookUI();
    onGradeChange?.();
  };
  if (lookSelect) {
    lookSelect.onchange = () => {
      const preset = LOOK_PRESETS[lookSelect.value];
      if (preset) applyLookPatch(preset.settings);
    };
  }
  for (const [el, key] of [[lookExp, 'exposure'], [lookCon, 'contrast'], [lookSat, 'saturation'], [lookWarm, 'warmth'], [lookVig, 'vignette'], [lookMix, 'lut_mix']]) {
    if (el) el.oninput = () => applyLookPatch({ [key]: Number(el.value) });
  }
  if (lookReset) lookReset.onclick = () => { if (lookSelect) lookSelect.value = 'neutral'; applyLookPatch(initialLook); };
  syncLookUI();

  // --- Materials ---
  const matSelect = $('ceMatSelect'), matColor = $('ceMatColor'), matRough = $('ceMatRoughness'),
    matMetal = $('ceMatMetalness'), matEmissive = $('ceMatEmissive'), matReset = $('ceMatReset');
  const materials = [];
  const originals = new WeakMap();
  const collectMaterials = () => {
    materials.length = 0;
    const seen = new Set();
    scene.traverse(o => {
      if (!o.isMesh || o.userData?.webSelectionOverlay || o.name === 'WeatherRain') return;
      for (const m of [].concat(o.material || [])) {
        if (!m || seen.has(m) || !(m.isMeshStandardMaterial || m.isMeshPhysicalMaterial)) continue;
        seen.add(m);
        if (!originals.has(m)) {
          originals.set(m, {
            color: m.color ? m.color.getHex() : 0xffffff,
            roughness: m.roughness ?? 0.5,
            metalness: m.metalness ?? 0,
            emissiveIntensity: m.emissiveIntensity ?? 0,
          });
        }
        const label = (m.name || o.name || 'Material').trim();
        materials.push({ m, label });
      }
    });
    if (matSelect) {
      const prev = matSelect.value;
      matSelect.replaceChildren();
      materials.forEach((entry, idx) => {
        const o = document.createElement('option');
        o.value = String(idx);
        o.textContent = `${entry.label} (${idx + 1})`;
        matSelect.append(o);
      });
      if (prev && Number(prev) < materials.length) matSelect.value = prev;
    }
  };
  const syncMatUI = () => {
    const entry = materials[Number(matSelect?.value || 0)];
    const m = entry?.m;
    const disabled = !m;
    for (const el of [matColor, matRough, matMetal, matEmissive, matReset]) if (el) el.disabled = disabled;
    if (!m) return;
    if (matColor && m.color) matColor.value = '#' + m.color.getHexString();
    if (matRough) { matRough.value = m.roughness ?? 0.5; $('ceMatRoughnessVal').textContent = Number(matRough.value).toFixed(2); }
    if (matMetal) { matMetal.value = m.metalness ?? 0; $('ceMatMetalnessVal').textContent = Number(matMetal.value).toFixed(2); }
    if (matEmissive) { matEmissive.value = m.emissiveIntensity ?? 0; $('ceMatEmissiveVal').textContent = Number(matEmissive.value).toFixed(2); }
  };
  if (matSelect) {
    collectMaterials();
    syncMatUI();
    matSelect.onchange = syncMatUI;
    matColor.oninput = () => {
      const m = materials[Number(matSelect.value)]?.m;
      if (m?.color) { m.color.set(matColor.value); m.needsUpdate = true; onGradeChange?.(); }
    };
    matRough.oninput = () => {
      const m = materials[Number(matSelect.value)]?.m;
      if (m) { m.roughness = Number(matRough.value); $('ceMatRoughnessVal').textContent = Number(matRough.value).toFixed(2); onGradeChange?.(); }
    };
    matMetal.oninput = () => {
      const m = materials[Number(matSelect.value)]?.m;
      if (m) { m.metalness = Number(matMetal.value); $('ceMatMetalnessVal').textContent = Number(matMetal.value).toFixed(2); onGradeChange?.(); }
    };
    matEmissive.oninput = () => {
      const m = materials[Number(matSelect.value)]?.m;
      if (m) { m.emissiveIntensity = Number(matEmissive.value); $('ceMatEmissiveVal').textContent = Number(matEmissive.value).toFixed(2); onGradeChange?.(); }
    };
    matReset.onclick = () => {
      const m = materials[Number(matSelect.value)]?.m, orig = m && originals.get(m);
      if (!m || !orig) return;
      if (m.color) m.color.setHex(orig.color);
      m.roughness = orig.roughness; m.metalness = orig.metalness; m.emissiveIntensity = orig.emissiveIntensity;
      m.needsUpdate = true;
      syncMatUI();
      onGradeChange?.();
    };
  }

  // --- Camera ---
  const camFov = $('ceCamFov'), camFovVal = $('ceCamFovVal'), camReset = $('ceCamReset');
  if (camFov && camera) {
    camFov.value = Math.round(camera.fov);
    camFovVal.textContent = Math.round(camera.fov) + '°';
    camFov.oninput = () => {
      camera.fov = Number(camFov.value);
      camera.updateProjectionMatrix();
      camFovVal.textContent = Math.round(camera.fov) + '°';
      onGradeChange?.();
    };
  }
  if (camReset && home) camReset.onclick = () => { home(); onGradeChange?.(); };

  return {
    open: () => setOpen(true),
    close: () => setOpen(false),
    showTab,
    refreshMaterials: () => { collectMaterials(); syncMatUI(); },
  };
}
