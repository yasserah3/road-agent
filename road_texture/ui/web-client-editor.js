// Standalone Client Editor for the exported HTML viewer. No editor dependencies.
import { LOOK_PRESETS, LOOK_NEUTRAL } from './web-look.js';

export function setupClientEditor({ THREE, scene, camera, lighting, getGrade, onGradeChange, home, levels = null, activeLevel = 'main', onLevelSwitch = null }) {
  const $ = id => document.getElementById(id) || window.__roadClientDoc?.getElementById(id);
  const panel = $('clientEditorPanel');
  const toggle = $('clientEditorToggle');
  if (!panel || !toggle) return null;
  const homeParent = panel.parentElement, homeNext = panel.nextSibling;
  const popBtn = $('clientEditorPopout');
  let popup = null;

  const dockBack = () => {
    window.__roadClientDoc = null;
    if (panel.ownerDocument !== document && homeParent) {
      document.adoptNode(panel);
      if (homeNext && homeNext.parentNode === homeParent) homeParent.insertBefore(panel, homeNext);
      else homeParent.appendChild(panel);
    }
    panel.classList.remove('ce-popped');
    panel.style.position = ''; panel.style.left = ''; panel.style.top = ''; panel.style.transform = '';
    panel.style.width = ''; panel.style.height = ''; panel.style.maxHeight = '';
    if (popBtn) { popBtn.textContent = '↗'; popBtn.title = 'Open in separate window (move to another screen)'; }
    popup = null;
  };

  const setOpen = open => {
    if (!open && popup && !popup.closed) { popup.close(); dockBack(); }
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open && $('lightingPanel')) $('lightingPanel').hidden = false;
  };
  toggle.onclick = () => {
    if (popup && !popup.closed) { popup.focus(); return; }
    setOpen(panel.hidden); toggle.blur();
  };
  $('clientEditorClose').onclick = () => setOpen(false);
  if (popBtn) {
    popBtn.onclick = () => {
      if (popup && !popup.closed) { popup.close(); dockBack(); return; }
      const w = window.open('', 'roadClientEditor', 'width=460,height=600,resizable=yes,scrollbars=yes');
      if (!w) return;
      popup = w;
      w.document.open();
      w.document.write('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Road Agent · Client Editor</title></head><body></body></html>');
      w.document.close();
      for (const s of document.querySelectorAll('style')) w.document.head.appendChild(w.document.importNode(s, true));
      const popStyle = w.document.createElement('style');
      popStyle.textContent = 'html,body{margin:0;height:100%;background:#0e1720;color:#f7f9fc;overflow:auto}#clientEditorPanel{position:static!important;transform:none!important;left:auto!important;top:auto!important;width:100%!important;max-width:none!important;height:100%!important;max-height:none!important;border:none!important;border-radius:0!important;box-shadow:none!important;box-sizing:border-box}#clientEditorPanel h2{cursor:default!important}';
      w.document.head.appendChild(popStyle);
      window.__roadClientDoc = w.document;
      w.document.adoptNode(panel);
      w.document.body.appendChild(panel);
      panel.hidden = false;
      panel.classList.add('ce-popped');
      if ($('lightingPanel')) $('lightingPanel').hidden = false;
      popBtn.textContent = '↙';
      popBtn.title = 'Dock back into scene window';
      toggle.setAttribute('aria-expanded', 'true');
      w.addEventListener('beforeunload', dockBack);
      window.addEventListener('beforeunload', () => { try { if (popup && !popup.closed) popup.close(); } catch (_) {} }, { once: true });
    };
  }
  const titleBar = panel.querySelector('h2');
  if (titleBar) {
    let drag = null;
    titleBar.addEventListener('pointerdown', e => {
      if (popup && !popup.closed) return;
      if (e.target.closest('button')) return;
      const r = panel.getBoundingClientRect();
      panel.style.left = r.left + 'px';
      panel.style.top = r.top + 'px';
      panel.style.transform = 'none';
      drag = { dx: e.clientX - r.left, dy: e.clientY - r.top };
      titleBar.style.cursor = 'grabbing';
      titleBar.setPointerCapture?.(e.pointerId);
    });
    titleBar.addEventListener('pointermove', e => {
      if (!drag) return;
      const x = Math.max(8, Math.min(window.innerWidth - panel.offsetWidth - 8, e.clientX - drag.dx));
      const y = Math.max(8, Math.min(window.innerHeight - panel.offsetHeight - 8, e.clientY - drag.dy));
      panel.style.left = x + 'px';
      panel.style.top = y + 'px';
    });
    const endDrag = () => { drag = null; titleBar.style.cursor = 'grab'; };
    titleBar.addEventListener('pointerup', endDrag);
    titleBar.addEventListener('pointercancel', endDrag);
  }

  // Section tabs inside Client Editor (one active section at a time keeps the UI clean & uncluttered)
  const tabs = [...panel.querySelectorAll('[data-ce-tab]')];
  const panes = [...panel.querySelectorAll('[data-ce-pane]')];
  let onMaterialsShown = null;
  const showTab = name => {
    for (const b of tabs) b.setAttribute('aria-pressed', String(b.dataset.ceTab === name));
    for (const p of panes) p.hidden = p.dataset.cePane !== name;
    if (name === 'materials') onMaterialsShown?.();
  };
  for (const b of tabs) b.onclick = () => showTab(b.dataset.ceTab);
  showTab('sky');

  // --- Project Levels ---
  let currentLevelId = activeLevel || (levels?.[0]?.id ?? 'main');
  const levelsTab = panel.querySelector('[data-ce-tab="levels"]');
  const levelsList = $('ceLevelsList'), levelsNote = $('ceLevelsNote');
  if (levelsTab && levelsList && Array.isArray(levels) && levels.length) {
    levelsTab.hidden = false;
    const renderLevels = () => {
      levelsList.replaceChildren(...levels.map(lv => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'ce-btn';
        b.style.cssText = 'margin-top:0;display:flex;justify-content:space-between;align-items:center;text-align:left;' + (lv.id === currentLevelId ? 'background:#4f46e5;border-color:#818cf8;color:#fff' : '');
        const times = Array.isArray(lv.lighting?.times) ? lv.lighting.times.join(', ') : 'All times';
        b.innerHTML = `<span><b>${lv.name || 'Level'}</b>${lv.is_main ? ' <small style="opacity:.8">(Main)</small>' : ''}</span><small style="opacity:.8">${times || 'HDRI only'}</small>`;
        b.onclick = async () => {
          currentLevelId = lv.id;
          renderLevels();
          await onLevelSwitch?.(lv);
          onGradeChange?.();
        };
        return b;
      }));
      const activeLv = levels.find(l => l.id === currentLevelId);
      if (levelsNote) levelsNote.textContent = activeLv ? `Active level: ${activeLv.name}. Only the times and HDRIs enabled for this level are shown in Sky & Time.` : '';
    };
    renderLevels();
  }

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

  // --- Materials & Per-Object Material Packages ---
  const matSelect = $('ceMatSelect'), matPkgRow = $('ceMatPackageRow'), matPkgSelect = $('ceMatPackage'),
    matColor = $('ceMatColor'), matRough = $('ceMatRoughness'),
    matMetal = $('ceMatMetalness'), matEmissive = $('ceMatEmissive'), matReset = $('ceMatReset');
  const materials = [];
  const originals = new WeakMap();
  const baseMeshes = new WeakMap();
  const origUVs = new WeakMap();
  const activePackageChoice = new Map();
  let packagesByObject = new Map();

  const findRoadObject = node => {
    for (let p = node; p; p = p.parent) {
      if (p.userData?.road_object) return p.userData.road_object;
    }
    return null;
  };
  const collectPackages = () => {
    packagesByObject = new Map();
    const pkgRoot = scene.getObjectByName('__rta_material_packages__');
    if (!pkgRoot) return;
    pkgRoot.traverse(n => {
      const oid = n.userData?.rta_package_for;
      const meta = n.userData?.rta_package_mat;
      const mat = Array.isArray(n.material) ? n.material[0] : n.material;
      if (!oid || !meta || !mat) return;
      if (!packagesByObject.has(oid)) packagesByObject.set(oid, []);
      packagesByObject.get(oid).push({ ...meta, mat });
    });
  };
  const collectMaterials = () => {
    collectPackages();
    materials.length = 0;
    const seen = new Set();
    const pkgRoot = scene.getObjectByName('__rta_material_packages__');
    scene.traverse(o => {
      if (!o.isMesh || o.userData?.webSelectionOverlay || o.name === 'WeatherRain') return;
      if (pkgRoot && (o === pkgRoot || pkgRoot.contains(o))) return;
      const ro = findRoadObject(o);
      const objectId = ro?.object_id || ro?.id || '';
      const objName = (ro?.properties?.name || ro?.name || o.name || '').trim();
      const arr = Array.isArray(o.material) ? o.material : [o.material];
      arr.forEach((m, slotIdx) => {
        if (!m || !(m.isMeshStandardMaterial || m.isMeshPhysicalMaterial || m.color)) return;
        const baseMat = baseMeshes.get(m) || m;
        const key = `${objectId}::${baseMat.uuid}`;
        if (!originals.has(m)) {
          originals.set(m, {
            color: m.color ? m.color.getHex() : 0xffffff,
            roughness: m.roughness ?? 0.5,
            metalness: m.metalness ?? 0,
            emissiveIntensity: m.emissiveIntensity ?? 0,
          });
        }
        let entry = seen.has(key) ? materials.find(x => x.key === key) : null;
        if (!entry) {
          const matName = (m.name || 'Material').trim();
          const label = objName && objName !== matName ? `${objName} · ${matName}` : matName;
          entry = { key, m, baseMat, objectId, label, refs: [] };
          seen.add(key);
          materials.push(entry);
        }
        entry.refs.push({ mesh: o, slotIdx, isArray: Array.isArray(o.material), originalMat: baseMat });
      });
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
  const applyPackageToEntry = (entry, pkgId) => {
    if (!entry) return;
    const pkgs = entry.objectId ? (packagesByObject.get(entry.objectId) || []) : [];
    const chosen = pkgId ? pkgs.find(p => p.id === pkgId) : null;
    const nextMat = chosen ? chosen.mat.clone() : entry.baseMat;
    if (!originals.has(nextMat)) {
      originals.set(nextMat, {
        color: nextMat.color ? nextMat.color.getHex() : 0xffffff,
        roughness: nextMat.roughness ?? 0.5,
        metalness: nextMat.metalness ?? 0,
        emissiveIntensity: nextMat.emissiveIntensity ?? 0,
      });
    }
    if (chosen) baseMeshes.set(nextMat, entry.baseMat);
    for (const ref of entry.refs) {
      const geo = ref.mesh.geometry;
      const uv = geo?.getAttribute?.('uv');
      if (uv) {
        if (!origUVs.has(geo)) origUVs.set(geo, new Float32Array(uv.array));
        const baseArr = origUVs.get(geo);
        if (chosen?.kind === 'udim' && chosen.columns && chosen.rows) {
          const groups = geo.groups?.length ? geo.groups : [{ start: 0, count: uv.count, materialIndex: 0 }];
          uv.array.set(baseArr);
          for (const g of groups) {
            if (g.materialIndex !== ref.slotIdx) continue;
            const end = Math.min(uv.count, g.start + g.count);
            for (let i = g.start; i < end; i++) {
              uv.setXY(i, baseArr[i * 2] / chosen.columns, (baseArr[i * 2 + 1] + chosen.rows - 1) / chosen.rows);
            }
          }
          uv.needsUpdate = true;
        } else {
          uv.array.set(baseArr);
          uv.needsUpdate = true;
        }
      }
      if (ref.isArray) ref.mesh.material[ref.slotIdx] = nextMat;
      else ref.mesh.material = nextMat;
    }
    entry.m = nextMat;
    activePackageChoice.set(entry.key, pkgId || '');
  };
  const syncMatUI = () => {
    const entry = materials[Number(matSelect?.value || 0)];
    const m = entry?.m;
    const disabled = !m;
    for (const el of [matColor, matRough, matMetal, matEmissive, matReset]) if (el) el.disabled = disabled;
    if (matPkgRow && matPkgSelect) {
      const pkgs = entry?.objectId ? (packagesByObject.get(entry.objectId) || []) : [];
      matPkgRow.hidden = !pkgs.length;
      if (pkgs.length) {
        matPkgSelect.replaceChildren(new Option('Original material', ''), ...pkgs.map(p => new Option(`${p.name} (${p.kind})`, p.id)));
        matPkgSelect.value = activePackageChoice.get(entry.key) || '';
      }
    }
    if (!m) return;
    if (matColor && m.color) matColor.value = '#' + m.color.getHexString();
    if (matRough) { matRough.value = m.roughness ?? 0.5; $('ceMatRoughnessVal').textContent = Number(matRough.value).toFixed(2); }
    if (matMetal) { matMetal.value = m.metalness ?? 0; $('ceMatMetalnessVal').textContent = Number(matMetal.value).toFixed(2); }
    if (matEmissive) { matEmissive.value = m.emissiveIntensity ?? 0; $('ceMatEmissiveVal').textContent = Number(matEmissive.value).toFixed(2); }
  };
  onMaterialsShown = () => { collectMaterials(); syncMatUI(); };
  if (matSelect) {
    collectMaterials();
    syncMatUI();
    matSelect.onchange = syncMatUI;
    if (matPkgSelect) {
      matPkgSelect.onchange = () => {
        const entry = materials[Number(matSelect.value)];
        if (!entry) return;
        applyPackageToEntry(entry, matPkgSelect.value);
        syncMatUI();
        onGradeChange?.();
      };
    }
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
      const entry = materials[Number(matSelect.value)];
      if (!entry) return;
      if (activePackageChoice.get(entry.key)) applyPackageToEntry(entry, '');
      const m = entry.m, orig = m && originals.get(m);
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
