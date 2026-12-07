// Standalone Client Editor for the exported HTML viewer. No editor dependencies.
import { LOOK_PRESETS, LOOK_NEUTRAL } from './web-look.js';

export function setupClientEditor({ THREE, scene, camera, controls = null, lighting, getGrade, onGradeChange, home, levels = null, activeLevel = 'main', onLevelSwitch = null }) {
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
    titleBar.style.touchAction = 'none';
    let drag = null;
    const onDragMove = e => {
      if (!drag) return;
      e.preventDefault();
      const x = Math.max(8, Math.min(window.innerWidth - panel.offsetWidth - 8, e.clientX - drag.dx));
      const y = Math.max(8, Math.min(window.innerHeight - panel.offsetHeight - 8, e.clientY - drag.dy));
      panel.style.left = x + 'px';
      panel.style.top = y + 'px';
    };
    const endDrag = () => {
      if (!drag) return;
      drag = null;
      titleBar.style.cursor = 'grab';
      window.removeEventListener('pointermove', onDragMove);
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
    };
    titleBar.addEventListener('pointerdown', e => {
      if (popup && !popup.closed) return;
      if (e.target.closest('button')) return;
      e.preventDefault();
      e.stopPropagation();
      const r = panel.getBoundingClientRect();
      panel.style.left = r.left + 'px';
      panel.style.top = r.top + 'px';
      panel.style.right = 'auto';
      panel.style.bottom = 'auto';
      panel.style.transform = 'none';
      drag = { dx: e.clientX - r.left, dy: e.clientY - r.top };
      titleBar.style.cursor = 'grabbing';
      window.addEventListener('pointermove', onDragMove);
      window.addEventListener('pointerup', endDrag);
      window.addEventListener('pointercancel', endDrag);
    });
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
        if (!m) return;
        const baseMat = baseMeshes.get(m) || m;
        const key = `${objectId || o.uuid}::${baseMat.uuid}`;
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

  // --- Client Editor: Edit Material Mode + Hierarchical Exported Preset Tree ---
  const editMatChk = $('ceEditMatMode');
  const editMatWrap = $('ceEditMatToggleWrap');
  const editMatStatus = $('ceEditMatStatus');
  const matSlotsBox = $('ceMatSlotsBox');
  const matObjTitle = $('ceMatObjTitle');
  const matSlotsList = $('ceMatSlotsList');
  const matBackObjBtn = $('ceMatBackObj');
  const matPresetTitle = $('ceMatPresetTitle');
  const matTreeEl = $('ceMatTree');

  let editMatActive = false;
  let editStage = 'idle'; // 'idle' | 'object' | 'slot'
  let selectedObjRoot = null;
  let selectedObjId = '';
  let selectedObjName = '';
  let selectedObjSlots = []; // array of entries from `materials` belonging to selectedObjRoot
  let activeSlotEntry = null;
  let selHighlightGroup = null;
  let hoverHighlightGroup = null;
  let lastHoverKey = '';
  const ceExpandedCats = new Set();
  const texLoader = new THREE.TextureLoader();
  const presetMatCache = new Map();

  const getExportedPreset = () => {
    const raw = window.__RTA_EXPORTED_MATERIALS__;
    if (!raw) return { preset: 'Main Preset', categories: [] };
    if (Array.isArray(raw)) return { preset: 'Main Preset', categories: raw };
    return { preset: raw.preset || 'Main Preset', categories: Array.isArray(raw.categories) ? raw.categories : [] };
  };

  const disposeHighlightGroup = grp => {
    if (!grp) return;
    grp.traverse(n => {
      if (n.geometry && n.userData?.rtaOwnGeo) n.geometry.dispose?.();
      if (n.material) n.material.dispose?.();
    });
    grp.parent?.remove(grp);
  };

  const clearHoverHighlight = () => {
    if (hoverHighlightGroup) {
      disposeHighlightGroup(hoverHighlightGroup);
      hoverHighlightGroup = null;
      lastHoverKey = '';
      onGradeChange?.();
    }
  };

  const clearSelectionHighlight = () => {
    if (selHighlightGroup) {
      disposeHighlightGroup(selHighlightGroup);
      selHighlightGroup = null;
      onGradeChange?.();
    }
  };

  const buildBlueHighlight = (obj, slotEntry, { name, colorHex = 0x3b82f6, opacity = 0.24, withBox = true } = {}) => {
    const grp = new THREE.Group();
    grp.name = name || '__rta_blue_selection__';
    grp.userData.webSelectionOverlay = true;
    if (withBox && THREE.BoxHelper) {
      const box = new THREE.BoxHelper(obj, colorHex);
      box.userData.webSelectionOverlay = true;
      box.userData.rtaOwnGeo = true;
      grp.add(box);
    }
    const blueMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const targetMeshes = slotEntry?.refs?.length
      ? [...new Set(slotEntry.refs.map(r => r.mesh))]
      : [];
    if (!targetMeshes.length) {
      obj.traverse(n => { if (n.isMesh && n.visible && !n.userData?.webSelectionOverlay) targetMeshes.push(n); });
    }
    obj.updateMatrixWorld(true);
    for (const m of targetMeshes.slice(0, 80)) {
      if (!m.geometry) continue;
      const ov = m.isInstancedMesh
        ? new THREE.InstancedMesh(m.geometry, blueMat, m.count)
        : new THREE.Mesh(m.geometry, blueMat);
      if (m.isInstancedMesh && m.instanceMatrix) {
        ov.instanceMatrix.copy(m.instanceMatrix);
      }
      ov.matrixAutoUpdate = false;
      ov.matrix.copy(m.matrixWorld);
      ov.matrixWorld.copy(m.matrixWorld);
      ov.renderOrder = 999;
      ov.userData.webSelectionOverlay = true;
      grp.add(ov);
    }
    return grp;
  };

  // Vivid Blue Selection Highlight (glowing blue bounding box + translucent blue surface tint)
  const setSelectionHighlight = (obj, slotEntry = null) => {
    clearSelectionHighlight();
    if (!obj) return;
    try {
      selHighlightGroup = buildBlueHighlight(obj, slotEntry, { name: '__rta_blue_selection__', colorHex: 0x3b82f6, opacity: 0.26, withBox: true });
      scene.add(selHighlightGroup);
      onGradeChange?.();
    } catch {}
  };

  // Live Blue Hover Outline across ALL 3D objects & slots while Edit Material is active
  const setHoverHighlight = (obj, slotEntry = null) => {
    const hKey = obj ? `${obj.uuid}::${slotEntry?.key || ''}` : '';
    if (hKey === lastHoverKey) return;
    clearHoverHighlight();
    if (!obj) return;
    lastHoverKey = hKey;
    try {
      hoverHighlightGroup = buildBlueHighlight(obj, slotEntry, { name: '__rta_blue_hover__', colorHex: 0x38bdf8, opacity: 0.16, withBox: !slotEntry });
      scene.add(hoverHighlightGroup);
      onGradeChange?.();
    } catch {}
  };

  // Match the exact snake_case userData keys written by web-export.js so buildings/objects return their FULL root group with all material slots!
  const findLogicalObject = mesh => {
    let cur = mesh;
    let roadObjAncestor = null;
    while (cur && cur.parent && cur.parent !== scene) {
      const ud = cur.userData;
      if (ud?.road_object || ud?.roadObject || ud?.rta_imported_asset || ud?.rta_foliage || ud?.rta_system_road) {
        roadObjAncestor = cur;
        break;
      }
      cur = cur.parent;
    }
    if (roadObjAncestor) return roadObjAncestor;
    // Fallback: if mesh is inside a named multi-part group directly under scene/World, return that group
    cur = mesh;
    while (cur && cur.parent && cur.parent !== scene) {
      if (cur.parent.name === 'World' || cur.parent.name === 'Scene' || cur.parent === scene) return cur;
      cur = cur.parent;
    }
    return mesh;
  };

  const buildPresetThreeMat = v => {
    const key = v.id || `${v.category}::${v.name}`;
    if (presetMatCache.has(key)) return presetMatCache.get(key).clone();
    const isPhys = (v.transmission > 0) || (v.clearcoat > 0) || (v.sheen > 0);
    const MatCtor = (isPhys && THREE.MeshPhysicalMaterial) ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
    const opts = {
      name: v.name || 'Preset Material',
      color: new THREE.Color(v.color || '#cccccc'),
      roughness: Number(v.roughness ?? 0.55),
      metalness: Number(v.metalness ?? 0.0),
    };
    if ((v.opacity ?? 1) < 0.99) {
      opts.transparent = true;
      opts.opacity = Number(v.opacity);
    }
    if (isPhys) {
      if (v.transmission) opts.transmission = Number(v.transmission);
      if (v.clearcoat) opts.clearcoat = Number(v.clearcoat);
      if (v.sheen) opts.sheen = Number(v.sheen);
    }
    const mat = new MatCtor(opts);
    const rep = Array.isArray(v.repeat) && v.repeat.length >= 2 ? v.repeat : [2, 2];
    const loadTex = (url, isColor) => {
      if (!url) return null;
      const t = texLoader.load(url, () => { mat.needsUpdate = true; onGradeChange?.(); });
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(rep[0], rep[1]);
      if (isColor && 'colorSpace' in t && THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    if (v.map) {
      mat.map = loadTex(v.map, true);
      mat.color.set('#ffffff');
    }
    if (v.normalMap) mat.normalMap = loadTex(v.normalMap, false);
    if (v.roughnessMap) mat.roughnessMap = loadTex(v.roughnessMap, false);
    presetMatCache.set(key, mat);
    return mat.clone();
  };

  const applyPresetVariantToEntry = (entry, variant) => {
    if (!entry || !variant) return;
    const nextMat = buildPresetThreeMat(variant);
    if (!originals.has(nextMat)) {
      originals.set(nextMat, {
        color: nextMat.color ? nextMat.color.getHex() : 0xffffff,
        roughness: nextMat.roughness ?? 0.5,
        metalness: nextMat.metalness ?? 0,
        emissiveIntensity: nextMat.emissiveIntensity ?? 0,
      });
    }
    baseMeshes.set(nextMat, entry.baseMat);
    for (const ref of entry.refs) {
      if (ref.isArray) ref.mesh.material[ref.slotIdx] = nextMat;
      else ref.mesh.material = nextMat;
    }
    entry.m = nextMat;
    activePackageChoice.set(entry.key, '');
    syncMatUI();
    onGradeChange?.();
  };

  const updateEditStatus = () => {
    if (!editMatStatus) return;
    if (!editMatActive) {
      editMatStatus.innerHTML = 'Check <b>Edit Material</b> to select an object and pick its material slots.';
    } else if (editStage === 'object') {
      editMatStatus.innerHTML = '<b>Step 1 — Select Object:</b> Click any 3D object in the scene to inspect its material slots.';
    } else if (editStage === 'slot') {
      const slotLbl = activeSlotEntry ? activeSlotEntry.label : 'choose a slot';
      editMatStatus.innerHTML = `<b>Step 2 — Material Slot:</b> Editing <b>${slotLbl.replace(/</g, '&lt;')}</b>. Click another surface on this object, pick a material below, or press <b>ESC</b> to choose another object.`;
    }
  };

  const renderObjectSlots = () => {
    if (!matSlotsBox || !matSlotsList) return;
    const show = editMatActive && editStage === 'slot' && selectedObjSlots.length > 0;
    matSlotsBox.hidden = !show;
    if (!show) return;
    if (matObjTitle) matObjTitle.textContent = `${selectedObjName || 'Object'} · ${selectedObjSlots.length} slot(s)`;
    matSlotsList.replaceChildren();
    selectedObjSlots.forEach((entry, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ce-slot-pill' + (entry === activeSlotEntry ? ' active' : '');
      const shortName = (entry.m?.name || entry.label || `Slot ${i + 1}`).split(' · ').pop();
      b.textContent = `${i + 1}. ${shortName}`;
      b.onclick = () => {
        activeSlotEntry = entry;
        const idx = materials.indexOf(entry);
        if (idx >= 0 && matSelect) matSelect.value = String(idx);
        setSelectionHighlight(selectedObjRoot, activeSlotEntry);
        renderObjectSlots();
        syncMatUI();
        updateEditStatus();
      };
      matSlotsList.append(b);
    });
  };

  const renderMaterialsTree = () => {
    if (!matTreeEl) return;
    const { preset, categories } = getExportedPreset();
    if (matPresetTitle) {
      matPresetTitle.textContent = selectedObjName
        ? `Preset: ${preset} · ${selectedObjName}`
        : `Exported Materials (${preset})`;
    }
    matTreeEl.replaceChildren();

    const displayCats = [];
    const objPkgs = selectedObjId ? (packagesByObject.get(selectedObjId) || []) : [];
    if (selectedObjRoot && objPkgs.length) {
      const spCatName = `★ ${selectedObjName || 'Object'} (Linked)`;
      ceExpandedCats.add(spCatName);
      displayCats.push({
        category: spCatName,
        special: true,
        variants: objPkgs.map(p => ({
          id: p.id,
          name: `${p.name} (${p.kind || 'pkg'})`,
          color: p.mat?.color ? '#' + p.mat.color.getHexString() : '#64748b',
          isPackage: true,
          pkgId: p.id,
        })),
      });
    }

    for (const c of categories) {
      if (c.variants?.length) displayCats.push({ ...c, special: false });
    }

    if (!displayCats.length) {
      const empty = document.createElement('p');
      empty.textContent = 'No exported preset materials found in this HTML.';
      matTreeEl.append(empty);
      return;
    }

    displayCats.forEach(cat => {
      const isOpen = ceExpandedCats.has(cat.category);
      const catEl = document.createElement('div');
      catEl.className = 'ce-mat-cat' + (cat.special ? ' special' : '');
      const firstV = cat.variants[0] || {};
      const cThumb = firstV.thumbnail
        ? `<img class="ce-mat-thumb" src="${firstV.thumbnail}" alt="">`
        : `<span class="ce-mat-thumb" style="display:inline-block;background:${firstV.color || '#475569'}"></span>`;
      const row = document.createElement('div');
      row.className = 'ce-mat-cat-row';
      row.innerHTML = `
        <button type="button" class="ce-mat-exp" aria-expanded="${isOpen}">${isOpen ? '−' : '+'}</button>
        ${cThumb}
        <span style="flex:1;font-size:12px;font-weight:600;color:#e2e8f0">${cat.category.replace(/</g, '&lt;')} <span style="color:var(--hud-muted);font-weight:400">(${cat.variants.length})</span></span>
      `;
      row.querySelector('.ce-mat-exp').onclick = () => {
        if (ceExpandedCats.has(cat.category)) ceExpandedCats.delete(cat.category);
        else ceExpandedCats.add(cat.category);
        renderMaterialsTree();
      };
      catEl.append(row);

      if (isOpen) {
        const ch = document.createElement('div');
        ch.className = 'ce-mat-children';
        cat.variants.forEach(v => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'ce-mat-var';
          const vThumb = v.thumbnail
            ? `<img class="ce-mat-thumb" src="${v.thumbnail}" alt="">`
            : `<span class="ce-mat-thumb" style="display:inline-block;background:${v.color || '#475569'}"></span>`;
          btn.innerHTML = `${vThumb}<span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${(v.name || 'Material').replace(/</g, '&lt;')}</span>`;
          btn.onclick = () => {
            const target = activeSlotEntry || materials[Number(matSelect?.value || 0)];
            if (!editMatActive || editStage !== 'slot' || !target) {
              if (editMatStatus) {
                editMatStatus.innerHTML = 'First check <b>Edit Material</b> and click an object in the 3D scene to choose a material slot.';
              }
              return;
            }
            if (v.isPackage) {
              applyPackageToEntry(target, v.pkgId);
              syncMatUI();
              onGradeChange?.();
            } else {
              applyPresetVariantToEntry(target, v);
            }
          };
          ch.append(btn);
        });
        catEl.append(ch);
      }
      matTreeEl.append(catEl);
    });
  };

  const returnToObjectSelection = () => {
    if (!editMatActive) return;
    editStage = 'object';
    selectedObjRoot = null;
    selectedObjId = '';
    selectedObjName = '';
    selectedObjSlots = [];
    activeSlotEntry = null;
    clearSelectionHighlight();
    renderObjectSlots();
    renderMaterialsTree();
    updateEditStatus();
  };

  const selectObjectForMaterialEdit = (hitMesh, faceMatIdx = 0) => {
    collectMaterials();
    const root = findLogicalObject(hitMesh);
    const ro = findRoadObject(hitMesh) || findRoadObject(root);
    selectedObjRoot = root;
    selectedObjId = ro?.object_id || ro?.id || '';
    selectedObjName = (ro?.properties?.name || ro?.name || root.name || hitMesh.name || 'Object').trim();

    const meshesInRoot = new Set();
    root.traverse(n => { if (n.isMesh && !n.userData?.webSelectionOverlay) meshesInRoot.add(n); });
    selectedObjSlots = materials.filter(entry => entry.refs.some(r => meshesInRoot.has(r.mesh)));
    if (!selectedObjSlots.length) {
      selectedObjSlots = materials.filter(entry => entry.refs.some(r => r.mesh === hitMesh));
    }
    if (!selectedObjSlots.length && hitMesh.material) {
      const mArr = Array.isArray(hitMesh.material) ? hitMesh.material : [hitMesh.material];
      mArr.forEach((m, idx) => {
        if (!m) return;
        const entry = {
          key: `${hitMesh.uuid}::${m.uuid}::${idx}`,
          m,
          baseMat: baseMeshes.get(m) || m,
          objectId: selectedObjId,
          label: `${selectedObjName} · ${m.name || `Slot ${idx + 1}`}`,
          refs: [{ mesh: hitMesh, slotIdx: idx, isArray: Array.isArray(hitMesh.material), originalMat: m }],
        };
        materials.push(entry);
        selectedObjSlots.push(entry);
      });
    }

    const clickedSlot = selectedObjSlots.find(entry =>
      entry.refs.some(r => r.mesh === hitMesh && (!r.isArray || r.slotIdx === faceMatIdx))
    ) || selectedObjSlots[0] || null;

    activeSlotEntry = clickedSlot;
    if (activeSlotEntry && matSelect) {
      const idx = materials.indexOf(activeSlotEntry);
      if (idx >= 0) matSelect.value = String(idx);
    }

    editStage = 'slot';
    setSelectionHighlight(root, activeSlotEntry);
    renderObjectSlots();
    renderMaterialsTree();
    syncMatUI();
    updateEditStatus();
  };

  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  let downPos = null;
  let hoverRaf = 0;
  let pendingHoverEvt = null;

  const isInsideSelectedRoot = mesh => {
    let cur = mesh;
    while (cur) {
      if (cur === selectedObjRoot) return true;
      cur = cur.parent;
    }
    return false;
  };

  const raycastSceneAt = (clientX, clientY) => {
    const canvas = document.querySelector('#viewport canvas') || document.querySelector('canvas');
    if (!canvas || !camera) return null;
    const rect = canvas.getBoundingClientRect();
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return null;
    pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    scene.updateMatrixWorld(false);
    raycaster.setFromCamera(pointerNdc, camera);

    const pkgRoot = scene.getObjectByName('__rta_material_packages__');
    const targets = [];
    scene.traverse(o => {
      if (!o.isMesh || !o.visible || o.userData?.webSelectionOverlay || o.name === 'WeatherRain') return;
      if (pkgRoot && (o === pkgRoot || pkgRoot.contains(o))) return;
      targets.push(o);
    });
    const hits = raycaster.intersectObjects(targets, false);
    return hits.length ? hits[0] : null;
  };

  const onCanvasPointerMove = e => {
    if (!editMatActive || downPos) { clearHoverHighlight(); return; }
    if (e.target.closest?.('#clientEditorPanel, nav, aside, dialog, button')) { clearHoverHighlight(); return; }
    pendingHoverEvt = e;
    if (hoverRaf) return;
    hoverRaf = requestAnimationFrame(() => {
      hoverRaf = 0;
      const ev = pendingHoverEvt;
      pendingHoverEvt = null;
      if (!ev || !editMatActive || downPos) { clearHoverHighlight(); return; }
      const hit = raycastSceneAt(ev.clientX, ev.clientY);
      if (!hit) { clearHoverHighlight(); return; }
      if (editStage === 'object') {
        setHoverHighlight(findLogicalObject(hit.object), null);
      } else if (editStage === 'slot' && isInsideSelectedRoot(hit.object)) {
        const matIdx = hit.face?.materialIndex ?? 0;
        const picked = selectedObjSlots.find(entry =>
          entry.refs.some(r => r.mesh === hit.object && (!r.isArray || r.slotIdx === matIdx))
        );
        if (picked && picked !== activeSlotEntry) setHoverHighlight(selectedObjRoot, picked);
        else clearHoverHighlight();
      } else {
        clearHoverHighlight();
      }
    });
  };

  const onCanvasPointerDown = e => {
    if (!editMatActive || e.button !== 0) return;
    if (e.target.closest?.('#clientEditorPanel, nav, aside, dialog, button')) return;
    downPos = [e.clientX, e.clientY];
  };

  const onCanvasPointerUp = e => {
    if (!editMatActive || !downPos || e.button !== 0) return;
    const dx = e.clientX - downPos[0], dy = e.clientY - downPos[1];
    downPos = null;
    if (Math.hypot(dx, dy) > 8) return; // orbit drag, not a click
    if (e.target.closest?.('#clientEditorPanel, nav, aside, dialog, button')) return;

    const hit = raycastSceneAt(e.clientX, e.clientY);
    if (!hit) return;
    const matIdx = hit.face?.materialIndex ?? 0;

    // Prevent normal HTML click handlers while Edit Material mode is active
    e.stopImmediatePropagation?.();
    e.preventDefault?.();

    if (editStage === 'object') {
      clearHoverHighlight();
      selectObjectForMaterialEdit(hit.object, matIdx);
    } else if (editStage === 'slot') {
      if (isInsideSelectedRoot(hit.object)) {
        const picked = selectedObjSlots.find(entry =>
          entry.refs.some(r => r.mesh === hit.object && (!r.isArray || r.slotIdx === matIdx))
        );
        if (picked) {
          clearHoverHighlight();
          activeSlotEntry = picked;
          const idx = materials.indexOf(picked);
          if (idx >= 0 && matSelect) matSelect.value = String(idx);
          setSelectionHighlight(selectedObjRoot, activeSlotEntry);
          renderObjectSlots();
          syncMatUI();
          updateEditStatus();
        }
      }
    }
  };

  window.addEventListener('pointermove', onCanvasPointerMove, true);
  window.addEventListener('pointerdown', onCanvasPointerDown, true);
  window.addEventListener('pointerup', onCanvasPointerUp, true);

  window.addEventListener('keydown', e => {
    if (e.key === 'Escape' && editMatActive && editStage === 'slot') {
      e.preventDefault();
      e.stopPropagation();
      clearHoverHighlight();
      returnToObjectSelection();
    }
  }, true);

  if (matBackObjBtn) matBackObjBtn.onclick = () => { clearHoverHighlight(); returnToObjectSelection(); };

  if (editMatChk) {
    editMatChk.onchange = () => {
      editMatActive = !!editMatChk.checked;
      editMatWrap?.classList.toggle('active', editMatActive);
      clearHoverHighlight();
      if (editMatActive) {
        editStage = 'object';
        selectedObjRoot = null;
        selectedObjId = '';
        selectedObjName = '';
        selectedObjSlots = [];
        activeSlotEntry = null;
        clearSelectionHighlight();
      } else {
        editStage = 'idle';
        selectedObjRoot = null;
        selectedObjId = '';
        selectedObjName = '';
        selectedObjSlots = [];
        activeSlotEntry = null;
        clearSelectionHighlight();
      }
      renderObjectSlots();
      renderMaterialsTree();
      updateEditStatus();
    };
  }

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
    const entry = activeSlotEntry || materials[Number(matSelect?.value || 0)];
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
  onMaterialsShown = () => { collectMaterials(); renderMaterialsTree(); renderObjectSlots(); syncMatUI(); updateEditStatus(); };
  if (matSelect) {
    collectMaterials();
    renderMaterialsTree();
    syncMatUI();
    updateEditStatus();
    matSelect.onchange = syncMatUI;
    if (matPkgSelect) {
      matPkgSelect.onchange = () => {
        const entry = activeSlotEntry || materials[Number(matSelect.value)];
        if (!entry) return;
        applyPackageToEntry(entry, matPkgSelect.value);
        syncMatUI();
        onGradeChange?.();
      };
    }
    matColor.oninput = () => {
      const m = (activeSlotEntry || materials[Number(matSelect.value)])?.m;
      if (m?.color) { m.color.set(matColor.value); m.needsUpdate = true; onGradeChange?.(); }
    };
    matRough.oninput = () => {
      const m = (activeSlotEntry || materials[Number(matSelect.value)])?.m;
      if (m) { m.roughness = Number(matRough.value); $('ceMatRoughnessVal').textContent = Number(matRough.value).toFixed(2); onGradeChange?.(); }
    };
    matMetal.oninput = () => {
      const m = (activeSlotEntry || materials[Number(matSelect.value)])?.m;
      if (m) { m.metalness = Number(matMetal.value); $('ceMatMetalnessVal').textContent = Number(matMetal.value).toFixed(2); onGradeChange?.(); }
    };
    matEmissive.oninput = () => {
      const m = (activeSlotEntry || materials[Number(matSelect.value)])?.m;
      if (m) { m.emissiveIntensity = Number(matEmissive.value); $('ceMatEmissiveVal').textContent = Number(matEmissive.value).toFixed(2); onGradeChange?.(); }
    };
    matReset.onclick = () => {
      const entry = activeSlotEntry || materials[Number(matSelect.value)];
      if (!entry) return;
      applyPackageToEntry(entry, '');
      const m = entry.m, orig = m && originals.get(m);
      if (!m || !orig) return;
      if (m.color) m.color.setHex(orig.color);
      m.roughness = orig.roughness; m.metalness = orig.metalness; m.emissiveIntensity = orig.emissiveIntensity;
      m.needsUpdate = true;
      syncMatUI();
      onGradeChange?.();
    };
  }

  // --- Measure (Top View + Animated White Building Glow + Layout/Streets Shortest Path) ---
  const mToggleBtn = $('ceMeasureToggle');
  const mStatusEl = $('ceMeasureStatus');
  const mResultBox = $('ceMeasureResult');
  const mAEl = $('ceMeasureA');
  const mBEl = $('ceMeasureB');
  const mDistEl = $('ceMeasureDist');
  const mMetaEl = $('ceMeasureMeta');
  const mDirectEl = $('ceMeasureDirect');
  const mClearBtn = $('ceMeasureClear');
  const mRestoreCamBtn = $('ceMeasureRestoreCam');

  let measureActive = false;
  let measureStartObj = null;
  let measureEndObj = null;
  let measureHoverObj = null;
  let measureHoverAlpha = 0;
  let measureHoverGlow = null;
  let measureStartGlow = null;
  let measureEndGlow = null;
  let measurePathGroup = null;
  let measurePathDrawStart = 0;
  let measurePathCurve = null;
  let measurePathOrb = null;
  let measurePathMeshes = [];
  let measureAnimRaf = 0;
  let measureDownPos = null;
  let savedCamPose = null;
  let camAnimRaf = 0;
  let cachedStreetGrid = null;

  const isBuildingNode = node => {
    let cur = node;
    while (cur && cur !== scene) {
      const ro = cur.userData?.road_object;
      if (ro) {
        if (ro.kind === 'building' || ro.scene_role === 'building' || /building/i.test(ro.object_group || '')) return cur;
      }
      cur = cur.parent;
    }
    return null;
  };

  const isStreetLayoutMesh = mesh => {
    let cur = mesh;
    while (cur && cur !== scene) {
      const ro = cur.userData?.road_object;
      if (ro) {
        const role = String(ro.scene_role || ro.kind || '').toLowerCase();
        const grp = String(ro.object_group || '').toLowerCase();
        if (role === 'layout' && /street|road/.test(grp)) return 1; // Tier 1: exact type=layout & group=streets
        if (/street|road/.test(grp)) return 2;
      }
      if (cur.userData?.rta_system_road === true) return 2; // Tier 2: system road mesh
      cur = cur.parent;
    }
    if (/street|road|asphalt|lane|avenue|boulevard/i.test(mesh.name || '')) return 3; // Tier 3: name fallback
    return 0;
  };

  const getObjDisplayName = obj => {
    const ro = findRoadObject(obj);
    return (ro?.properties?.name || ro?.name || obj?.name || 'Building').trim();
  };

  const animateCameraTo = (targetPos, targetLook, durationMs = 720) => {
    if (!camera) return;
    if (camAnimRaf) { cancelAnimationFrame(camAnimRaf); camAnimRaf = 0; }
    const p0 = camera.position.clone();
    const t0 = controls?.target ? controls.target.clone() : p0.clone().add(new THREE.Vector3(0, 0, -10).applyQuaternion(camera.quaternion));
    const startTs = performance.now();
    const step = now => {
      const raw = Math.min(1, (now - startTs) / durationMs);
      // Cubic ease-in-out
      const k = raw < 0.5 ? 4 * raw * raw * raw : 1 - Math.pow(-2 * raw + 2, 3) / 2;
      camera.position.lerpVectors(p0, targetPos, k);
      const curLook = new THREE.Vector3().lerpVectors(t0, targetLook, k);
      if (controls?.target) {
        controls.target.copy(curLook);
        controls.update?.();
      } else {
        camera.lookAt(curLook);
      }
      onGradeChange?.();
      if (raw < 1) camAnimRaf = requestAnimationFrame(step);
      else camAnimRaf = 0;
    };
    camAnimRaf = requestAnimationFrame(step);
  };

  const flyCameraToTopView = () => {
    if (!camera) return;
    if (!savedCamPose) {
      savedCamPose = {
        pos: camera.position.clone(),
        target: controls?.target ? controls.target.clone() : camera.position.clone().add(new THREE.Vector3(0, 0, -25).applyQuaternion(camera.quaternion)),
      };
    }
    const box = new THREE.Box3();
    scene.traverse(o => {
      if (!o.isMesh || !o.visible || o.userData?.webSelectionOverlay || o.name === 'WeatherRain') return;
      if (o.userData?.road_object?.kind === 'building' || isStreetLayoutMesh(o)) {
        box.expandByObject(o);
      }
    });
    if (box.isEmpty()) box.setFromObject(scene);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const span = Math.max(size.x, size.z, 60);
    const fovRad = THREE.MathUtils.degToRad(camera.fov || 50);
    const dist = Math.max(45, (span * 0.62) / Math.tan(fovRad * 0.5));
    // Slight +0.02 Z offset avoids gimbal lock when looking straight down
    animateCameraTo(new THREE.Vector3(center.x, box.max.y + dist, center.z + 0.02), new THREE.Vector3(center.x, center.y, center.z), 750);
  };

  const restorePrevCamera = () => {
    if (savedCamPose) {
      animateCameraTo(savedCamPose.pos, savedCamPose.target, 650);
      savedCamPose = null;
    } else if (home) {
      home();
    }
  };

  const buildWhiteGlowGroup = (obj, { name, baseOpacity = 0.25, ringColor = 0xffffff, withBeacon = false } = {}) => {
    const grp = new THREE.Group();
    grp.name = name || '__rta_measure_glow__';
    grp.userData.webSelectionOverlay = true;
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: baseOpacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    grp.userData.glowMat = mat;

    if (THREE.BoxHelper) {
      const box = new THREE.BoxHelper(obj, 0xffffff);
      box.material.transparent = true;
      box.material.opacity = Math.min(1, baseOpacity * 2.2);
      box.userData.webSelectionOverlay = true;
      box.userData.rtaOwnGeo = true;
      grp.userData.boxMat = box.material;
      grp.add(box);
    }

    obj.updateMatrixWorld(true);
    const meshes = [];
    obj.traverse(n => { if (n.isMesh && n.visible && !n.userData?.webSelectionOverlay) meshes.push(n); });
    for (const m of meshes.slice(0, 90)) {
      if (!m.geometry) continue;
      const ov = m.isInstancedMesh
        ? new THREE.InstancedMesh(m.geometry, mat, m.count)
        : new THREE.Mesh(m.geometry, mat);
      if (m.isInstancedMesh && m.instanceMatrix) ov.instanceMatrix.copy(m.instanceMatrix);
      ov.matrixAutoUpdate = false;
      ov.matrix.copy(m.matrixWorld);
      ov.matrixWorld.copy(m.matrixWorld);
      ov.renderOrder = 1000;
      ov.userData.webSelectionOverlay = true;
      grp.add(ov);
    }

    if (withBeacon) {
      const b = new THREE.Box3().setFromObject(obj);
      const c = b.getCenter(new THREE.Vector3());
      const rad = Math.max(2.5, Math.min(10, Math.max(b.max.x - b.min.x, b.max.z - b.min.z) * 0.28));
      const ringGeo = new THREE.RingGeometry(rad * 0.68, rad, 36);
      const ringMat = new THREE.MeshBasicMaterial({ color: ringColor, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthTest: false });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(c.x, b.max.y + 1.2, c.z);
      ring.renderOrder = 1005;
      ring.userData.webSelectionOverlay = true;
      ring.userData.rtaOwnGeo = true;
      grp.userData.beaconRing = ring;
      grp.add(ring);
    }
    return grp;
  };

  const clearMeasureVisuals = ({ keepHover = false } = {}) => {
    if (!keepHover && measureHoverGlow) { disposeHighlightGroup(measureHoverGlow); measureHoverGlow = null; measureHoverObj = null; measureHoverAlpha = 0; }
    if (measureStartGlow) { disposeHighlightGroup(measureStartGlow); measureStartGlow = null; }
    if (measureEndGlow) { disposeHighlightGroup(measureEndGlow); measureEndGlow = null; }
    if (measurePathGroup) { disposeHighlightGroup(measurePathGroup); measurePathGroup = null; }
    measurePathMeshes = [];
    measurePathCurve = null;
    measurePathOrb = null;
    onGradeChange?.();
  };

  const ensureMeasureAnimLoop = () => {
    if (measureAnimRaf) return;
    const tick = now => {
      const hasAny = measureActive || measureStartGlow || measureEndGlow || measurePathGroup;
      if (!hasAny) { measureAnimRaf = 0; return; }
      const tSec = now * 0.001;
      let dirty = false;

      // Smooth fade-in + gentle shimmer for hovered building white glow
      if (measureHoverGlow?.userData?.glowMat) {
        measureHoverAlpha = Math.min(1, measureHoverAlpha + 0.14);
        const pulse = 0.22 + 0.08 * Math.sin(tSec * 4.2);
        measureHoverGlow.userData.glowMat.opacity = pulse * measureHoverAlpha;
        if (measureHoverGlow.userData.boxMat) measureHoverGlow.userData.boxMat.opacity = Math.min(0.95, 0.75 * measureHoverAlpha);
        dirty = true;
      }

      // Smooth breathing white glow for Start (A) & End (B) buildings
      for (const grp of [measureStartGlow, measureEndGlow]) {
        if (!grp?.userData?.glowMat) continue;
        const p = 0.20 + 0.14 * (0.5 + 0.5 * Math.sin(tSec * 2.8));
        grp.userData.glowMat.opacity = p;
        if (grp.userData.boxMat) grp.userData.boxMat.opacity = 0.65 + 0.3 * (0.5 + 0.5 * Math.sin(tSec * 2.8));
        if (grp.userData.beaconRing) {
          const s = 1 + 0.14 * Math.sin(tSec * 3.2);
          grp.userData.beaconRing.scale.set(s, s, 1);
        }
        dirty = true;
      }

      // Progressive path draw-in animation (A -> B over 1.05s) + gliding luminous pulse orb
      if (measurePathGroup && measurePathMeshes.length) {
        const prog = Math.min(1, (now - measurePathDrawStart) / 1050);
        const eased = 1 - Math.pow(1 - prog, 3);
        for (const pm of measurePathMeshes) {
          const total = pm.userData.totalIndexCount || 0;
          if (total > 0) pm.geometry.setDrawRange(0, Math.floor(total * eased));
        }
        if (measurePathOrb && measurePathCurve) {
          const u = prog < 1 ? eased : ((tSec * 0.28) % 1);
          measurePathCurve.getPointAt(u, measurePathOrb.position);
        }
        dirty = true;
      }

      if (dirty) onGradeChange?.();
      measureAnimRaf = requestAnimationFrame(tick);
    };
    measureAnimRaf = requestAnimationFrame(tick);
  };

  // --- Street / Layout Navigation Grid + A* Shortest Path ---
  const buildStreetNavGrid = () => {
    if (cachedStreetGrid) return cachedStreetGrid;
    const tier1 = [], tier2 = [], tier3 = [];
    scene.updateMatrixWorld(true);
    scene.traverse(o => {
      if (!o.isMesh || !o.visible || o.userData?.webSelectionOverlay || !o.geometry) return;
      const tier = isStreetLayoutMesh(o);
      if (tier === 1) tier1.push(o);
      else if (tier === 2) tier2.push(o);
      else if (tier === 3) tier3.push(o);
    });
    const streetMeshes = tier1.length ? tier1 : (tier2.length ? tier2 : tier3);
    if (!streetMeshes.length) return null;

    const bounds = new THREE.Box3();
    for (const m of streetMeshes) bounds.expandByObject(m);
    if (bounds.isEmpty()) return null;

    // IMPORTANT: Never clamp cell size below span/GRID_MAX — otherwise large cities (>650m) get clipped!
    const spanX = Math.max(10, bounds.max.x - bounds.min.x);
    const spanZ = Math.max(10, bounds.max.z - bounds.min.z);
    const maxSpan = Math.max(spanX, spanZ);
    const GRID_MAX = 180;
    const cell = Math.max(1.5, maxSpan / GRID_MAX);
    const cols = Math.max(8, Math.ceil(spanX / cell) + 1);
    const rows = Math.max(8, Math.ceil(spanZ / cell) + 1);
    const walkable = new Uint8Array(cols * rows);
    const heightY = new Float32Array(cols * rows);
    const minX = bounds.min.x, minZ = bounds.min.z;

    const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3();
    const markPt = (x, y, z) => {
      const gx = Math.max(0, Math.min(cols - 1, Math.floor((x - minX) / cell)));
      const gz = Math.max(0, Math.min(rows - 1, Math.floor((z - minZ) / cell)));
      const idx = gx + gz * cols;
      if (!walkable[idx] || y > heightY[idx]) heightY[idx] = y;
      walkable[idx] = 1;
    };

    // Rasterize street mesh triangles into 2D XZ walkable grid
    for (const m of streetMeshes) {
      const pos = m.geometry.attributes?.position;
      if (!pos) continue;
      const index = m.geometry.index;
      const triCount = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);
      const step = triCount > 50000 ? Math.ceil(triCount / 50000) : 1;
      for (let t = 0; t < triCount; t += step) {
        const i0 = index ? index.getX(t * 3) : t * 3;
        const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
        vA.fromBufferAttribute(pos, i0).applyMatrix4(m.matrixWorld);
        vB.fromBufferAttribute(pos, i1).applyMatrix4(m.matrixWorld);
        vC.fromBufferAttribute(pos, i2).applyMatrix4(m.matrixWorld);
        const tx0 = Math.max(0, Math.floor((Math.min(vA.x, vB.x, vC.x) - minX) / cell));
        const tx1 = Math.min(cols - 1, Math.floor((Math.max(vA.x, vB.x, vC.x) - minX) / cell));
        const tz0 = Math.max(0, Math.floor((Math.min(vA.z, vB.z, vC.z) - minZ) / cell));
        const tz1 = Math.min(rows - 1, Math.floor((Math.max(vA.z, vB.z, vC.z) - minZ) / cell));
        const avgY = (vA.y + vB.y + vC.y) / 3;
        markPt(vA.x, vA.y, vA.z);
        markPt(vB.x, vB.y, vB.z);
        markPt(vC.x, vC.y, vC.z);
        const d0x = vB.x - vA.x, d0z = vB.z - vA.z;
        const d1x = vC.x - vA.x, d1z = vC.z - vA.z;
        const denom = d0x * d1z - d1x * d0z;
        if (Math.abs(denom) < 1e-6) continue;
        const invD = 1 / denom;
        for (let gz = tz0; gz <= tz1; gz++) {
          const pz = minZ + (gz + 0.5) * cell;
          for (let gx = tx0; gx <= tx1; gx++) {
            const px = minX + (gx + 0.5) * cell;
            const qx = px - vA.x, qz = pz - vA.z;
            const u = (qx * d1z - d1x * qz) * invD;
            const v = (d0x * qz - qx * d0z) * invD;
            if (u >= -0.08 && v >= -0.08 && (u + v) <= 1.08) {
              const idx = gx + gz * cols;
              if (!walkable[idx] || avgY > heightY[idx]) heightY[idx] = avgY;
              walkable[idx] = 1;
            }
          }
        }
      }
    }

    // Bridge tiny 1-cell seams/gaps between road segments without spilling across city blocks
    const rawWalk = new Uint8Array(walkable);
    for (let gz = 1; gz < rows - 1; gz++) {
      for (let gx = 1; gx < cols - 1; gx++) {
        const idx = gx + gz * cols;
        if (rawWalk[idx]) continue;
        if ((rawWalk[idx - 1] && rawWalk[idx + 1]) || (rawWalk[idx - cols] && rawWalk[idx + cols])) {
          walkable[idx] = 1;
          heightY[idx] = rawWalk[idx - 1] ? heightY[idx - 1] : heightY[idx - cols];
        }
      }
    }

    const walkableList = [];
    for (let i = 0; i < walkable.length; i++) if (walkable[i]) walkableList.push(i);
    if (!walkableList.length) return null;

    cachedStreetGrid = {
      cols, rows, cell, minX, minZ, maxSpan, walkable, heightY, walkableList,
      sourceLabel: tier1.length ? 'Layout / Streets' : (tier2.length ? 'Streets' : 'Road Surface'),
    };
    return cachedStreetGrid;
  };

  const findShortestStreetPath = (objA, objB) => {
    const boxA = new THREE.Box3().setFromObject(objA);
    const boxB = new THREE.Box3().setFromObject(objB);
    const cA = boxA.getCenter(new THREE.Vector3());
    const cB = boxB.getCenter(new THREE.Vector3());
    const directDist = Math.hypot(cB.x - cA.x, cB.z - cA.z);
    const grid = buildStreetNavGrid();
    if (!grid) {
      const y = Math.max(boxA.min.y, boxB.min.y) + 0.8;
      return { pts: [new THREE.Vector3(cA.x, y, cA.z), new THREE.Vector3(cB.x, y, cB.z)], dist: directDist, directDist, mode: 'Direct (no streets found)', span: directDist };
    }

    const { cols, rows, cell, minX, minZ, maxSpan, walkable, heightY, walkableList, sourceLabel } = grid;
    const cellToWorld = idx => {
      const gx = idx % cols, gz = (idx / cols) | 0;
      return new THREE.Vector3(minX + (gx + 0.5) * cell, heightY[idx] + 0.65, minZ + (gz + 0.5) * cell);
    };
    const nearestCell = pt => {
      let best = -1, bestD = Infinity;
      for (const idx of walkableList) {
        const gx = idx % cols, gz = (idx / cols) | 0;
        const wx = minX + (gx + 0.5) * cell, wz = minZ + (gz + 0.5) * cell;
        const d = (wx - pt.x) * (wx - pt.x) + (wz - pt.z) * (wz - pt.z);
        if (d < bestD) { bestD = d; best = idx; }
      }
      return best;
    };

    const startIdx = nearestCell(cA);
    const goalIdx = nearestCell(cB);
    if (startIdx < 0 || goalIdx < 0) {
      const y = Math.max(boxA.min.y, boxB.min.y) + 0.8;
      return { pts: [new THREE.Vector3(cA.x, y, cA.z), new THREE.Vector3(cB.x, y, cB.z)], dist: directDist, directDist, mode: 'Direct', span: maxSpan };
    }

    // If two adjacent buildings map to the same street cell, connect A -> streetPt -> B cleanly
    if (startIdx === goalIdx) {
      const sp = cellToWorld(startIdx);
      const pA = new THREE.Vector3(cA.x, sp.y, cA.z);
      const pB = new THREE.Vector3(cB.x, sp.y, cB.z);
      const pts = [pA, sp, pB];
      const dist = pA.distanceTo(sp) + sp.distanceTo(pB);
      return { pts, dist, directDist, mode: sourceLabel, span: maxSpan };
    }

    // 8-way A* over walkable street cells
    const n = cols * rows;
    const gScore = new Float32Array(n).fill(Infinity);
    const cameFrom = new Int32Array(n).fill(-1);
    const closed = new Uint8Array(n);
    const gxGoal = goalIdx % cols, gzGoal = (goalIdx / cols) | 0;
    const h = idx => Math.hypot((idx % cols) - gxGoal, ((idx / cols) | 0) - gzGoal);

    const heap = [];
    const push = (idx, f) => {
      heap.push([idx, f]);
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heap[p][1] <= heap[i][1]) break;
        [heap[p], heap[i]] = [heap[i], heap[p]];
        i = p;
      }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        while (true) {
          let l = i * 2 + 1, r = i * 2 + 2, s = i;
          if (l < heap.length && heap[l][1] < heap[s][1]) s = l;
          if (r < heap.length && heap[r][1] < heap[s][1]) s = r;
          if (s === i) break;
          [heap[i], heap[s]] = [heap[s], heap[i]];
          i = s;
        }
      }
      return top[0];
    };

    gScore[startIdx] = 0;
    push(startIdx, h(startIdx));
    const dirs = [[-1,0,1],[1,0,1],[0,-1,1],[0,1,1],[-1,-1,1.4142],[1,-1,1.4142],[-1,1,1.4142],[1,1,1.4142]];
    let found = false;

    while (heap.length) {
      const cur = pop();
      if (cur === goalIdx) { found = true; break; }
      if (closed[cur]) continue;
      closed[cur] = 1;
      const cx = cur % cols, cz = (cur / cols) | 0;
      for (const [dx, dz, cost] of dirs) {
        const nx = cx + dx, nz = cz + dz;
        if (nx < 0 || nx >= cols || nz < 0 || nz >= rows) continue;
        const ni = nx + nz * cols;
        if (closed[ni] || !walkable[ni]) continue;
        const ng = gScore[cur] + cost;
        if (ng < gScore[ni]) {
          gScore[ni] = ng;
          cameFrom[ni] = cur;
          push(ni, ng + h(ni));
        }
      }
    }

    if (!found) {
      const y = heightY[startIdx] + 0.8;
      return { pts: [new THREE.Vector3(cA.x, y, cA.z), new THREE.Vector3(cB.x, y, cB.z)], dist: directDist, directDist, mode: 'Direct (disconnected streets)', span: maxSpan };
    }

    const rawCells = [];
    for (let cur = goalIdx; cur !== -1; cur = cameFrom[cur]) rawCells.push(cur);
    rawCells.reverse();

    const hasWalkableLOS = (idx1, idx2) => {
      const x1 = idx1 % cols, z1 = (idx1 / cols) | 0;
      const x2 = idx2 % cols, z2 = (idx2 / cols) | 0;
      const steps = Math.max(Math.abs(x2 - x1), Math.abs(z2 - z1)) * 2;
      for (let s = 1; s < steps; s++) {
        const gx = Math.round(x1 + (x2 - x1) * (s / steps));
        const gz = Math.round(z1 + (z2 - z1) * (s / steps));
        if (!walkable[gx + gz * cols]) return false;
      }
      return true;
    };
    const smoothCells = [rawCells[0]];
    let anchor = 0;
    while (anchor < rawCells.length - 1) {
      let far = rawCells.length - 1;
      while (far > anchor + 1 && !hasWalkableLOS(rawCells[anchor], rawCells[far])) far--;
      smoothCells.push(rawCells[far]);
      anchor = far;
    }

    const pts = smoothCells.map(cellToWorld);
    let dist = 0;
    for (let i = 1; i < pts.length; i++) dist += pts[i].distanceTo(pts[i - 1]);
    return { pts, dist, directDist, mode: sourceLabel, span: maxSpan };
  };

  const renderAnimatedMeasurePath = (pts, span = 300) => {
    if (measurePathGroup) { disposeHighlightGroup(measurePathGroup); measurePathGroup = null; }
    measurePathMeshes = [];
    if (!pts || pts.length < 2) return;

    const grp = new THREE.Group();
    grp.name = '__rta_measure_path__';
    grp.userData.webSelectionOverlay = true;

    const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.12);
    measurePathCurve = curve;
    const segs = Math.max(64, Math.min(300, pts.length * 18));
    const rCore = Math.max(0.65, Math.min(2.2, span * 0.0032));
    const rHalo = rCore * 2.3;

    // Inner bright luminous white core tube
    const coreGeo = new THREE.TubeGeometry(curve, segs, rCore, 8, false);
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.98, depthTest: false });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    coreMesh.renderOrder = 1003;
    coreMesh.userData.webSelectionOverlay = true;
    coreMesh.userData.rtaOwnGeo = true;
    coreMesh.userData.totalIndexCount = coreGeo.index ? coreGeo.index.count : coreGeo.attributes.position.count;
    coreGeo.setDrawRange(0, 0);
    grp.add(coreMesh);

    // Outer soft cyan-white glow halo tube
    const haloGeo = new THREE.TubeGeometry(curve, segs, rHalo, 8, false);
    const haloMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false });
    const haloMesh = new THREE.Mesh(haloGeo, haloMat);
    haloMesh.renderOrder = 1002;
    haloMesh.userData.webSelectionOverlay = true;
    haloMesh.userData.rtaOwnGeo = true;
    haloMesh.userData.totalIndexCount = haloGeo.index ? haloGeo.index.count : haloGeo.attributes.position.count;
    haloGeo.setDrawRange(0, 0);
    grp.add(haloMesh);

    // Traveling luminous pulse orb gliding along the path from A -> B
    const orbGeo = new THREE.SphereGeometry(rCore * 2.1, 16, 16);
    const orbMat = new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false });
    const orb = new THREE.Mesh(orbGeo, orbMat);
    orb.position.copy(pts[0]);
    orb.renderOrder = 1006;
    orb.userData.webSelectionOverlay = true;
    orb.userData.rtaOwnGeo = true;
    grp.add(orb);

    measurePathMeshes = [coreMesh, haloMesh];
    measurePathOrb = orb;
    measurePathGroup = grp;
    measurePathDrawStart = performance.now();
    scene.add(grp);
    ensureMeasureAnimLoop();
  };

  const updateMeasureStatus = () => {
    if (!mStatusEl) return;
    if (!measureActive) {
      mStatusEl.innerHTML = 'Click <b>Start Measure</b> to switch to Top View and pick two buildings to measure the shortest street route.';
    } else if (!measureStartObj) {
      mStatusEl.innerHTML = '<b>Step 1:</b> Hover and click the <b>Start Building (A)</b>.';
    } else if (!measureEndObj) {
      mStatusEl.innerHTML = `<b>Step 2:</b> Start is <b>${getObjDisplayName(measureStartObj).replace(/</g, '&lt;')}</b>. Click the <b>Destination Building (B)</b>.`;
    } else {
      mStatusEl.innerHTML = 'Shortest street path measured! Click another building to start a new measurement, or click <b>Exit Measure</b>.';
    }
  };

  const setMeasureActive = on => {
    measureActive = !!on;
    if (mToggleBtn) {
      mToggleBtn.textContent = measureActive ? '✕ Exit Measure Mode' : '📐 Start Measure (Top View)';
      mToggleBtn.style.background = measureActive ? 'rgba(52,245,197,.18)' : '';
    }
    if (measureActive) {
      // Turn off Edit Material if it was active so pointer events never conflict
      if (editMatActive && editMatChk) { editMatChk.checked = false; editMatChk.onchange(); }
      cachedStreetGrid = null; // refresh street graph in case patches finished loading
      flyCameraToTopView();
      ensureMeasureAnimLoop();
    } else {
      if (measureHoverGlow) { disposeHighlightGroup(measureHoverGlow); measureHoverGlow = null; measureHoverObj = null; measureHoverAlpha = 0; }
    }
    updateMeasureStatus();
  };

  if (mToggleBtn) mToggleBtn.onclick = () => setMeasureActive(!measureActive);
  if (mClearBtn) mClearBtn.onclick = () => {
    measureStartObj = null;
    measureEndObj = null;
    clearMeasureVisuals();
    if (mResultBox) mResultBox.hidden = true;
    updateMeasureStatus();
  };
  if (mRestoreCamBtn) mRestoreCamBtn.onclick = () => {
    setMeasureActive(false);
    restorePrevCamera();
  };

  // Measure Hover (smooth white glow on hovered building) & Click (Select A -> Select B -> Shortest Street Path)
  let mHoverRaf = 0, mPendingEvt = null;
  window.addEventListener('pointermove', e => {
    if (!measureActive || measureDownPos) return;
    if (e.target.closest?.('#clientEditorPanel, nav, aside, dialog, button')) {
      if (measureHoverGlow) { disposeHighlightGroup(measureHoverGlow); measureHoverGlow = null; measureHoverObj = null; measureHoverAlpha = 0; onGradeChange?.(); }
      return;
    }
    mPendingEvt = e;
    if (mHoverRaf) return;
    mHoverRaf = requestAnimationFrame(() => {
      mHoverRaf = 0;
      const ev = mPendingEvt; mPendingEvt = null;
      if (!ev || !measureActive || measureDownPos) return;
      const hit = raycastSceneAt(ev.clientX, ev.clientY);
      const bldg = hit ? isBuildingNode(hit.object) : null;
      if (!bldg || bldg === measureStartObj || bldg === measureEndObj) {
        if (measureHoverGlow) { disposeHighlightGroup(measureHoverGlow); measureHoverGlow = null; measureHoverObj = null; measureHoverAlpha = 0; onGradeChange?.(); }
        return;
      }
      if (bldg !== measureHoverObj) {
        if (measureHoverGlow) disposeHighlightGroup(measureHoverGlow);
        measureHoverObj = bldg;
        measureHoverAlpha = 0.05;
        measureHoverGlow = buildWhiteGlowGroup(bldg, { name: '__rta_measure_hover__', baseOpacity: 0.05 });
        scene.add(measureHoverGlow);
        ensureMeasureAnimLoop();
      }
    });
  }, true);

  window.addEventListener('pointerdown', e => {
    if (!measureActive || e.button !== 0) return;
    if (e.target.closest?.('#clientEditorPanel, nav, aside, dialog, button')) return;
    measureDownPos = [e.clientX, e.clientY];
  }, true);

  window.addEventListener('pointerup', e => {
    if (!measureActive || !measureDownPos || e.button !== 0) return;
    const dx = e.clientX - measureDownPos[0], dy = e.clientY - measureDownPos[1];
    measureDownPos = null;
    if (Math.hypot(dx, dy) > 8) return;
    if (e.target.closest?.('#clientEditorPanel, nav, aside, dialog, button')) return;

    const hit = raycastSceneAt(e.clientX, e.clientY);
    const bldg = hit ? isBuildingNode(hit.object) : null;
    if (!bldg) return;
    e.stopImmediatePropagation?.();
    e.preventDefault?.();

    if (measureHoverGlow) { disposeHighlightGroup(measureHoverGlow); measureHoverGlow = null; measureHoverObj = null; measureHoverAlpha = 0; }

    if (!measureStartObj || (measureStartObj && measureEndObj)) {
      // Start fresh selection with Building A
      clearMeasureVisuals();
      measureStartObj = bldg;
      measureEndObj = null;
      measureStartGlow = buildWhiteGlowGroup(bldg, { name: '__rta_measure_start__', baseOpacity: 0.28, ringColor: 0xffffff, withBeacon: true });
      scene.add(measureStartGlow);
      if (mResultBox) mResultBox.hidden = false;
      if (mAEl) mAEl.textContent = getObjDisplayName(bldg);
      if (mBEl) mBEl.textContent = 'Select destination…';
      if (mDistEl) mDistEl.textContent = '—';
      if (mMetaEl) mMetaEl.textContent = '';
      if (mDirectEl) mDirectEl.textContent = '';
      ensureMeasureAnimLoop();
      updateMeasureStatus();
    } else if (bldg !== measureStartObj) {
      // Select Destination Building B & compute shortest street path!
      measureEndObj = bldg;
      measureEndGlow = buildWhiteGlowGroup(bldg, { name: '__rta_measure_end__', baseOpacity: 0.28, ringColor: 0x38bdf8, withBeacon: true });
      scene.add(measureEndGlow);

      const res = findShortestStreetPath(measureStartObj, measureEndObj);
      renderAnimatedMeasurePath(res.pts, res.span);

      const distStr = res.dist >= 1000 ? `${(res.dist / 1000).toFixed(2)} km` : `${res.dist.toFixed(1)} m`;
      const walkMin = Math.max(1, Math.round(res.dist / 80));
      const driveSec = Math.max(5, Math.round(res.dist / 8.33));
      if (mResultBox) mResultBox.hidden = false;
      if (mAEl) mAEl.textContent = getObjDisplayName(measureStartObj);
      if (mBEl) mBEl.textContent = getObjDisplayName(measureEndObj);
      if (mDistEl) mDistEl.textContent = distStr;
      if (mMetaEl) mMetaEl.textContent = `Route: ${res.mode} · 🚶 ~${walkMin} min · 🚗 ~${driveSec}s`;
      if (mDirectEl) mDirectEl.textContent = `Direct: ${res.directDist.toFixed(1)} m`;
      updateMeasureStatus();
    }
  }, true);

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
