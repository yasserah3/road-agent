// road_texture/ui/terrain-panel.js
// Real Terrain & Elevation Pipeline UI:
// - Automatic global AWS Terrarium elevation tiles (no API key, Saudi Arabia & worldwide)
// - Custom GeoTIFF (.tif/.tiff) / 16-bit PNG DEM upload
// - Mountain levels & cliff slope recognition + road corridor carving
// - Live 3D displaced terrain mesh + object elevation snapping + HTML export

const TERRAIN_CSS = `
.tr-seg{display:grid;grid-template-columns:1fr 1fr;gap:3px;padding:3px;background:var(--field);border:1px solid var(--line);border-radius:6px;margin-bottom:8px}
.tr-seg button{border:none;background:none;color:var(--muted);padding:5px 6px;border-radius:4px;font-size:11.5px;font-weight:500;cursor:pointer}
.tr-seg button.active{background:var(--blue);color:#fff}
.tr-grid2{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:6px}
.tr-lbl{display:flex;flex-direction:column;gap:2px;font-size:11px;color:var(--muted)}
.tr-lbl input,.tr-lbl select{background:var(--field);border:1px solid var(--line);border-radius:4px;padding:4px 6px;color:var(--ink);font-size:12px;width:100%}
.tr-chk{display:flex;align-items:center;gap:6px;font-size:11.5px;color:var(--ink);margin:6px 0;cursor:pointer}
.tr-chk input{accent-color:var(--blue)}
.tr-stats{display:grid;grid-template-columns:1fr 1fr;gap:5px;margin:8px 0}
.tr-stat{background:var(--field);border:1px solid var(--line);border-radius:5px;padding:5px 7px}
.tr-stat small{display:block;font-size:10px;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}
.tr-stat b{font-size:13px;font-variant-numeric:tabular-nums;color:var(--ink)}
.tr-pills{display:grid;grid-template-columns:1fr 1fr;gap:4px;margin:6px 0}
.tr-pill{display:flex;align-items:center;justify-content:space-between;padding:4px 7px;border-radius:5px;background:var(--field);border:1px solid var(--line);font-size:11px}
.tr-pill i{width:8px;height:8px;border-radius:50%;display:inline-block;margin-right:5px}
.tr-prev-wrap{position:relative;border:1px solid var(--line);border-radius:6px;overflow:hidden;background:var(--field);margin:6px 0}
.tr-prev-wrap img{display:block;width:100%;height:150px;object-fit:cover}
.tr-levels{display:flex;flex-direction:column;gap:3px;margin:6px 0}
.tr-lvl-row{display:flex;justify-content:space-between;font-size:11px;color:var(--muted);padding:2px 6px;background:var(--field);border-radius:4px}
.tr-lvl-row b{color:var(--ink);font-weight:500}
.tr-status{font-size:11.5px;color:var(--muted);margin-top:6px;line-height:1.35}
.tr-status.ok{color:var(--green)}
.tr-status.err{color:var(--red)}
`;

const SAUDI_PRESETS = {
  '': null,
  'tuwaiq': { name: 'Tuwaiq Escarpment (Riyadh)', bounds: [46.395, 46.435, 24.735, 24.695], zoom: 14 },
  'alula': { name: 'AlUla Sandstone Cliffs', bounds: [37.905, 37.945, 26.645, 26.605], zoom: 14 },
  'abha': { name: 'Abha / Asir Mountains', bounds: [42.475, 42.515, 18.245, 18.205], zoom: 14 },
  'trojena': { name: 'NEOM / Trojena Peaks', bounds: [35.280, 35.330, 28.690, 28.640], zoom: 14 },
};

const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function initTerrainPanel() {
  if (window.__rtaTerrainPanelInit) return;
  const leftAside = document.querySelector('#pane-view3d aside.left');
  if (!leftAside) return;
  window.__rtaTerrainPanelInit = true;

  const st = document.createElement('style');
  st.textContent = TERRAIN_CSS;
  document.head.append(st);

  const panel = document.createElement('section');
  panel.className = 'panel';
  panel.id = 'terrainPanel';
  panel.innerHTML = `
    <div class="panel-h">Terrain &amp; Elevation <small id="trBadge">Flat</small></div>
    <div class="panel-b">
      <div class="tr-seg" id="trSrcSeg">
        <button type="button" data-src="aws" class="active">AWS Terrarium</button>
        <button type="button" data-src="dem">Upload GeoTIFF / DEM</button>
      </div>

      <!-- AWS Terrarium Source -->
      <div id="trAwsBox">
        <div class="tr-lbl" style="margin-bottom:6px">Quick Region Preset (Global / KSA)
          <select id="trPreset">
            <option value="">Custom / Active Coordinates</option>
            <option value="tuwaiq">Tuwaiq Escarpment · Riyadh, KSA</option>
            <option value="alula">AlUla Sandstone Cliffs · KSA</option>
            <option value="abha">Abha / Asir Mountains · KSA</option>
            <option value="trojena">NEOM / Trojena Peaks · KSA</option>
          </select>
        </div>
        <button type="button" class="btn secondary" id="trUseCoords" style="margin-bottom:6px">Use Coordinates Tab Bounds</button>
        <div class="tr-grid2">
          <label class="tr-lbl">West Lon<input type="number" id="trWest" step="0.0001" placeholder="46.395"></label>
          <label class="tr-lbl">East Lon<input type="number" id="trEast" step="0.0001" placeholder="46.435"></label>
          <label class="tr-lbl">North Lat<input type="number" id="trNorth" step="0.0001" placeholder="24.735"></label>
          <label class="tr-lbl">South Lat<input type="number" id="trSouth" step="0.0001" placeholder="24.695"></label>
        </div>
        <div class="tr-grid2">
          <label class="tr-lbl">Zoom
            <select id="trZoom">
              <option value="13">z13 (~19 m/px)</option>
              <option value="14" selected>z14 (~9.5 m/px)</option>
              <option value="15">z15 (~4.7 m/px)</option>
            </select>
          </label>
          <label class="tr-lbl">Smoothing
            <input type="number" id="trSmooth" min="0" max="5" step="0.2" value="1.4">
          </label>
        </div>
        <label class="tr-chk"><input type="checkbox" id="trCarveRoads" checked> Carve &amp; flatten road corridors</label>
        <button type="button" class="btn" id="trFetchAws">Fetch Real Terrain (AWS)</button>
      </div>

      <!-- Custom GeoTIFF / DEM Upload -->
      <div id="trDemBox" hidden>
        <label class="tr-lbl" style="margin-bottom:6px">GeoTIFF (.tif/.tiff) or 16-bit PNG DEM
          <input type="file" id="trDemFile" accept=".tif,.tiff,.png,.jpg,.jpeg,.webp">
        </label>
        <div class="tr-grid2">
          <label class="tr-lbl">Min Elev m (PNG)<input type="number" id="trDemMin" step="1" placeholder="Auto (GeoTIFF)"></label>
          <label class="tr-lbl">Max Elev m (PNG)<input type="number" id="trDemMax" step="1" placeholder="Auto (GeoTIFF)"></label>
          <label class="tr-lbl">Width m (opt)<input type="number" id="trDemW" step="10" placeholder="Auto"></label>
          <label class="tr-lbl">Depth m (opt)<input type="number" id="trDemD" step="10" placeholder="Auto"></label>
        </div>
        <label class="tr-chk"><input type="checkbox" id="trDemCarve" checked> Carve &amp; flatten road corridors</label>
        <button type="button" class="btn" id="trUploadDem">Upload &amp; Apply DEM</button>
      </div>

      <div class="tr-status" id="trStatus">Global 30m AWS Terrarium (free, no key) or upload a custom survey GeoTIFF/DEM.</div>

      <!-- Active Terrain Analysis & 3D Controls -->
      <div id="trActiveBox" hidden style="margin-top:10px;padding-top:10px;border-top:1px solid var(--line)">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:6px">
          <b id="trSourceLabel" style="font-size:12px;color:var(--blue-ink)"></b>
          <button type="button" class="btn secondary" id="trClearBtn" style="width:auto;margin:0;padding:3px 8px;font-size:11px">Clear</button>
        </div>

        <div class="tr-stats" id="trStatsGrid"></div>
        <div class="tr-pills" id="trSlopePills"></div>

        <div class="tr-seg" id="trPrevSeg" style="margin-top:6px">
          <button type="button" data-p="heightmap" class="active">Elevation &amp; Contours</button>
          <button type="button" data-p="slopeCliffs">Cliffs &amp; Slopes</button>
        </div>
        <div class="tr-prev-wrap"><img id="trPrevImg" alt="Terrain map preview"></div>
        <div class="tr-levels" id="trLevelsBox"></div>

        <label class="tr-chk"><input type="checkbox" id="trShow3d" checked> Show 3D Terrain Mesh</label>
        <label class="tr-chk"><input type="checkbox" id="trCliffShade" checked> Cliff &amp; Mountain Rock Shading</label>
        <label class="tr-chk"><input type="checkbox" id="trAutoApply" checked> Auto-drape on Generate 3D scene</label>
        <div class="field" style="margin-top:4px">
          <label for="trScale">Height Scale <span id="trScaleVal" class="mono">1.0×</span></label>
          <input type="range" id="trScale" min="0.2" max="3.0" step="0.1" value="1.0">
        </div>
        <div class="btn-row" style="margin-top:6px">
          <button type="button" class="btn secondary" id="trSnapObjs" aria-pressed="false" title="Drape roads, sidewalks, kerbs & decals onto terrain and snap buildings with foundation skirts">Drape Roads &amp; Snap</button>
          <button type="button" class="btn secondary" id="trFrameBtn">Frame Terrain</button>
        </div>
      </div>
    </div>
  `;

  // Insert right before Ground plane (grouped with Ground & Sea level) in #pane-view3d
  const groundH = [...document.querySelectorAll('#pane-view3d .panel-h')].find(h => /Ground plane/i.test(h.textContent || ''));
  const groundPanel = groundH?.closest('section.panel');
  if (groundPanel && groundPanel.parentElement) {
    groundPanel.parentElement.insertBefore(panel, groundPanel);
  } else {
    leftAside.prepend(panel);
  }

  let activeTerrain = null;
  let previewMode = 'heightmap';
  let objectsSnapped = false;

  const setStatus = (msg, cls = '') => {
    const el = panel.querySelector('#trStatus');
    el.textContent = msg;
    el.className = 'tr-status ' + cls;
  };

  // Source tab switcher
  panel.querySelectorAll('#trSrcSeg button').forEach(btn => {
    btn.onclick = () => {
      panel.querySelectorAll('#trSrcSeg button').forEach(b => b.classList.toggle('active', b === btn));
      const isAws = btn.dataset.src === 'aws';
      panel.querySelector('#trAwsBox').hidden = !isAws;
      panel.querySelector('#trDemBox').hidden = isAws;
    };
  });

  // Presets
  panel.querySelector('#trPreset').onchange = (e) => {
    const p = SAUDI_PRESETS[e.target.value];
    if (!p) return;
    panel.querySelector('#trWest').value = p.bounds[0];
    panel.querySelector('#trEast').value = p.bounds[1];
    panel.querySelector('#trNorth').value = p.bounds[2];
    panel.querySelector('#trSouth').value = p.bounds[3];
    panel.querySelector('#trZoom').value = String(p.zoom);
    setStatus(`Loaded bounds for ${p.name}. Click Fetch Real Terrain.`);
  };

  // Copy bounds from Coordinates tab (#coLeft, #coRight, #coTop, #coBottom)
  const pullCoordsBounds = (silent = false) => {
    const lp = window.LargeRoadAreas?.project?.();
    if (lp?.kind === 'coords' && Array.isArray(lp.bounds) && lp.bounds.length === 4) {
      panel.querySelector('#trWest').value = lp.bounds[0];
      panel.querySelector('#trEast').value = lp.bounds[1];
      panel.querySelector('#trNorth').value = lp.bounds[2];
      panel.querySelector('#trSouth').value = lp.bounds[3];
      if (!silent) setStatus('Pulled bounds from Large Areas coordinates.');
      return true;
    }
    const vals = ['coLeft', 'coRight', 'coTop', 'coBottom'].map(id => document.getElementById(id)?.value?.trim() || '');
    if (vals.every(v => v !== '' && Number.isFinite(Number(v)))) {
      panel.querySelector('#trWest').value = vals[0];
      panel.querySelector('#trEast').value = vals[1];
      panel.querySelector('#trNorth').value = vals[2];
      panel.querySelector('#trSouth').value = vals[3];
      if (!silent) setStatus('Pulled bounds from Generate → Coordinates.');
      return true;
    }
    if (!silent) setStatus('No coordinates set in Generate tab yet. Enter bounds or pick a preset.', 'err');
    return false;
  };
  panel.querySelector('#trUseCoords').onclick = () => pullCoordsBounds(false);

  const renderActiveTerrain = async (summary, applyTo3d = true) => {
    activeTerrain = summary;
    const box = panel.querySelector('#trActiveBox');
    const badge = panel.querySelector('#trBadge');
    if (!summary) {
      if (box) box.hidden = true;
      if (badge) badge.textContent = 'Flat';
      return;
    }
    if (box) box.hidden = false;
    const st = summary.stats || {};
    if (badge) badge.textContent = `Δ ${st.reliefM ?? 0} m`;
    const srcEl = panel.querySelector('#trSourceLabel');
    if (srcEl) srcEl.textContent = summary.sourceLabel || 'Active Terrain';

    panel.querySelector('#trStatsGrid').innerHTML = `
      <div class="tr-stat"><small>Elevation Range</small><b>${st.minElevM ?? 0} → ${st.maxElevM ?? 0} m</b></div>
      <div class="tr-stat"><small>Relief / Max Slope</small><b>Δ ${st.reliefM ?? 0} m · ${st.maxSlopeDeg ?? 0}°</b></div>
    `;
    panel.querySelector('#trSlopePills').innerHTML = `
      <div class="tr-pill"><span><i style="background:#34a876"></i>Flat (&lt;8°)</span><b>${st.flatPct ?? 0}%</b></div>
      <div class="tr-pill"><span><i style="background:#d9a441"></i>Hills (8–25°)</span><b>${st.hillsPct ?? 0}%</b></div>
      <div class="tr-pill"><span><i style="background:#e0703a"></i>Mountain</span><b>${st.mountainPct ?? 0}%</b></div>
      <div class="tr-pill"><span><i style="background:#dc3048"></i>Cliffs (&gt;45°)</span><b>${st.cliffPct ?? 0}%</b></div>
    `;
    const imgUrl = previewMode === 'slopeCliffs' ? summary.previews?.slopeCliffs : summary.previews?.heightmap;
    if (imgUrl) panel.querySelector('#trPrevImg').src = imgUrl;

    const lvls = summary.levels || [];
    panel.querySelector('#trLevelsBox').innerHTML = lvls.map(lv => `
      <div class="tr-lvl-row"><span>${esc(lv.name)}</span><b>${lv.minM}–${lv.maxM} m (${lv.coveragePct}%)</b></div>
    `).join('');

    if (applyTo3d && summary.gridUrl && window.view3dControl?.terrain) {
      try {
        const gr = await fetch(summary.gridUrl);
        if (gr.ok) {
          const grid = await gr.json();
          window.view3dControl.terrain.setGrid(grid, {
            visible: panel.querySelector('#trShow3d').checked,
            scale: Number(panel.querySelector('#trScale').value) || 1.0,
            cliffShading: panel.querySelector('#trCliffShade').checked,
          });
        }
      } catch (e) {
        console.error('[Terrain] 3D grid load failed:', e);
      }
    }
  };

  panel.querySelectorAll('#trPrevSeg button').forEach(btn => {
    btn.onclick = () => {
      panel.querySelectorAll('#trPrevSeg button').forEach(b => b.classList.toggle('active', b === btn));
      previewMode = btn.dataset.p;
      if (activeTerrain?.previews) {
        panel.querySelector('#trPrevImg').src = previewMode === 'slopeCliffs'
          ? activeTerrain.previews.slopeCliffs
          : activeTerrain.previews.heightmap;
      }
    };
  });

  // Fetch AWS Terrarium
  panel.querySelector('#trFetchAws').onclick = async () => {
    const w = parseFloat(panel.querySelector('#trWest').value);
    const e = parseFloat(panel.querySelector('#trEast').value);
    const n = parseFloat(panel.querySelector('#trNorth').value);
    const s = parseFloat(panel.querySelector('#trSouth').value);
    if (![w, e, n, s].every(Number.isFinite)) {
      setStatus('Enter valid West, East, North, South coordinates (or pick a preset).', 'err');
      return;
    }
    const btn = panel.querySelector('#trFetchAws');
    btn.disabled = true;
    setStatus('Downloading AWS Terrarium elevation tiles & analyzing cliffs/mountains…');
    try {
      const r = await fetch('/api/terrain/fetch-aws', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bounds: [w, e, n, s],
          zoom: Number(panel.querySelector('#trZoom').value) || 14,
          smooth: Number(panel.querySelector('#trSmooth').value) || 1.4,
          exaggerate: 1.0,
          carveRoads: panel.querySelector('#trCarveRoads').checked,
        }),
      });
      const d = await r.json();
      if (!r.ok || !d.ok) throw new Error(d.detail || 'Fetch failed');
      await renderActiveTerrain(d.terrain, true);
      setStatus(`Loaded ${d.terrain.sourceLabel} (${d.terrain.tilesFetched} tiles · Δ ${d.terrain.stats.reliefM} m).`, 'ok');
    } catch (err) {
      setStatus(err.message || String(err), 'err');
    } finally {
      btn.disabled = false;
    }
  };

  // Upload Custom GeoTIFF / DEM
  panel.querySelector('#trUploadDem').onclick = async () => {
    const inp = panel.querySelector('#trDemFile');
    if (!inp.files || !inp.files[0]) {
      setStatus('Select a GeoTIFF (.tif/.tiff) or PNG heightmap file first.', 'err');
      return;
    }
    const btn = panel.querySelector('#trUploadDem');
    btn.disabled = true;
    setStatus('Uploading & analyzing custom DEM…');
    try {
      const fd = new FormData();
      fd.append('file', inp.files[0]);
      fd.append('min_elev_m', panel.querySelector('#trDemMin').value.trim());
      fd.append('max_elev_m', panel.querySelector('#trDemMax').value.trim());
      fd.append('width_m', panel.querySelector('#trDemW').value.trim());
      fd.append('depth_m', panel.querySelector('#trDemD').value.trim());
      fd.append('carve_roads', panel.querySelector('#trDemCarve').checked ? 'true' : 'false');
      const r = await fetch('/api/terrain/upload-dem', { method: 'POST', body: fd });
      const d = await r.json();
      if (!r.ok || !d.ok) throw new Error(d.detail || 'Upload failed');
      await renderActiveTerrain(d.terrain, true);
      setStatus(`Applied ${d.terrain.sourceLabel} (Δ ${d.terrain.stats.reliefM} m).`, 'ok');
    } catch (err) {
      setStatus(err.message || String(err), 'err');
    } finally {
      btn.disabled = false;
    }
  };

  // 3D Controls
  panel.querySelector('#trShow3d').onchange = (e) => window.view3dControl?.terrain?.setVisible(e.target.checked);
  panel.querySelector('#trCliffShade').onchange = (e) => window.view3dControl?.terrain?.setCliffShading(e.target.checked);
  panel.querySelector('#trScale').oninput = (e) => {
    const v = Number(e.target.value) || 1.0;
    panel.querySelector('#trScaleVal').textContent = `${v.toFixed(1)}×`;
    window.view3dControl?.terrain?.setScale(v);
  };
  panel.querySelector('#trSnapObjs').onclick = (e) => {
    objectsSnapped = !objectsSnapped;
    e.target.setAttribute('aria-pressed', String(objectsSnapped));
    e.target.textContent = objectsSnapped ? 'Restore Flat Y' : 'Drape Roads & Snap';
    const n = window.view3dControl?.terrain?.snapObjects(objectsSnapped) ?? 0;
    setStatus(objectsSnapped ? `Draped roads/decals & snapped ${n} item(s) onto terrain (with foundation skirts).` : 'Restored roads & objects to flat elevation.', 'ok');
  };
  panel.querySelector('#trFrameBtn').onclick = () => window.view3dControl?.terrain?.frame();
  panel.querySelector('#trClearBtn').onclick = async () => {
    try { await fetch('/api/terrain/active', { method: 'DELETE' }); } catch {}
    window.view3dControl?.terrain?.clear();
    objectsSnapped = false;
    panel.querySelector('#trSnapObjs').setAttribute('aria-pressed', 'false');
    panel.querySelector('#trSnapObjs').textContent = 'Drape Roads & Snap';
    await renderActiveTerrain(null, false);
    setStatus('Cleared active terrain (back to flat ground).');
  };

  // Sync active terrain from server whenever updatedAt changes
  let lastSyncedAt = '';
  const syncActiveTerrain = async (force = false) => {
    pullCoordsBounds(true);
    try {
      const r = await fetch('/api/terrain/active', { cache: 'no-store' });
      if (!r.ok) return null;
      const d = await r.json();
      if (d.active && d.terrain) {
        const stamp = d.terrain.updatedAt || '1';
        if (force || stamp !== lastSyncedAt) {
          lastSyncedAt = stamp;
          await renderActiveTerrain(d.terrain, true);
        }
        return d.terrain;
      } else if (force) {
        lastSyncedAt = '';
        await renderActiveTerrain(null, false);
      }
    } catch (e) {
      console.error('[Terrain] syncActiveTerrain failed:', e);
    }
    return null;
  };

  window.addEventListener('view3d', async (e) => {
    if (!e.detail) return;
    await syncActiveTerrain(false);
  });

  // Automatically sync when Generate -> Coordinates finishes downloading an area with terrain
  window.addEventListener('rta:terrain-updated', async () => {
    await syncActiveTerrain(true);
  });

  // Automatically align terrain & drape generated 3D roads/sidewalks/kerbs/buildings on Generate 3D scene
  window.addEventListener('scene3d', async () => {
    const autoChk = panel.querySelector('#trAutoApply');
    if (autoChk && !autoChk.checked) return;
    const tr = await syncActiveTerrain(true);
    if (!tr || !window.view3dControl?.terrain) return;
    objectsSnapped = true;
    const snapBtn = panel.querySelector('#trSnapObjs');
    if (snapBtn) {
      snapBtn.setAttribute('aria-pressed', 'true');
      snapBtn.textContent = 'Restore Flat Y';
    }
    const n = window.view3dControl.terrain.snapObjects(true) ?? 0;
    setStatus(`Auto-applied terrain & draped ${n} road/scene item(s) onto ${tr.sourceLabel}.`, 'ok');
  });

  window.rtaTerrain = {
    getActive: () => activeTerrain,
    refresh: () => syncActiveTerrain(true),
  };
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initTerrainPanel);
} else {
  initTerrainPanel();
}
