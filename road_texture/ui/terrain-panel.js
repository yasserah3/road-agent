// road_texture/ui/terrain-panel.js
// Real Terrain & Elevation Pipeline UI (World Creator / Gaea style):
// - Automatic global AWS Terrarium elevation tiles (no API key, Saudi Arabia & worldwide)
// - Custom GeoTIFF (.tif/.tiff) / 16-bit PNG DEM upload
// - Non-destructive Smooth (Bilateral) + Hydraulic & Thermal Erosion sculpting
// - 4-Layer Mask-Driven Multi-Material System (Height, Slope, Cliffs, Erosion Flow/Sediment)
//   with Global & Per-Layer Tiling + Custom Seamless Texture Upload (Triplanar)
// - Live 3D displaced terrain mesh + Auto-Drape roads/decals & building foundation skirts

const TERRAIN_CSS = `
.tr-seg{display:grid;grid-template-columns:1fr 1fr;gap:3px;padding:3px;background:var(--field);border:1px solid var(--line);border-radius:6px;margin-bottom:8px}
.tr-seg.three{grid-template-columns:1fr 1fr 1fr}
.tr-seg button{border:none;background:none;color:var(--muted);padding:5px 4px;border-radius:4px;font-size:11px;font-weight:500;cursor:pointer;white-space:nowrap}
.tr-seg button.active{background:var(--blue);color:#fff}
.tr-grid2{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:6px}
.tr-lbl{display:flex;flex-direction:column;gap:2px;font-size:11px;color:var(--muted)}
.tr-lbl input,.tr-lbl select{background:var(--field);border:1px solid var(--line);border-radius:4px;padding:4px 6px;color:var(--ink);font-size:12px;width:100%}
.tr-chk{display:flex;align-items:center;gap:6px;font-size:11.5px;color:var(--ink);margin:5px 0;cursor:pointer}
.tr-chk input{accent-color:var(--blue)}
.tr-stats{display:grid;grid-template-columns:1fr 1fr;gap:5px;margin:6px 0}
.tr-stat{background:var(--field);border:1px solid var(--line);border-radius:5px;padding:5px 7px}
.tr-stat small{display:block;font-size:10px;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}
.tr-stat b{font-size:12.5px;font-variant-numeric:tabular-nums;color:var(--ink)}
.tr-pills{display:grid;grid-template-columns:1fr 1fr;gap:4px;margin:6px 0}
.tr-pill{display:flex;align-items:center;justify-content:space-between;padding:4px 7px;border-radius:5px;background:var(--field);border:1px solid var(--line);font-size:11px}
.tr-pill i{width:8px;height:8px;border-radius:50%;display:inline-block;margin-right:5px}
.tr-prev-wrap{position:relative;border:1px solid var(--line);border-radius:6px;overflow:hidden;background:var(--field);margin:6px 0}
.tr-prev-wrap img{display:block;width:100%;height:145px;object-fit:cover}
.tr-levels{display:flex;flex-direction:column;gap:3px;margin:6px 0}
.tr-lvl-row{display:flex;justify-content:space-between;font-size:11px;color:var(--muted);padding:2px 6px;background:var(--field);border-radius:4px}
.tr-lvl-row b{color:var(--ink);font-weight:500}
.tr-status{font-size:11.5px;color:var(--muted);margin-top:6px;line-height:1.35}
.tr-status.ok{color:var(--green)}
.tr-status.err{color:var(--red)}
.tr-sl-row{display:flex;flex-direction:column;gap:2px;margin:6px 0;font-size:11px;color:var(--muted)}
.tr-sl-row .tr-sl-h{display:flex;justify-content:space-between;align-items:center}
.tr-sl-row .tr-sl-h b{color:var(--ink);font-family:'IBM Plex Mono',ui-monospace,monospace;font-size:11px}
.tr-sl-row input[type=range]{width:100%;accent-color:var(--blue)}
.tr-mat-list{display:flex;flex-direction:column;gap:7px;margin-top:6px}
.tr-mat-card{background:var(--field);border:1px solid var(--line);border-radius:6px;padding:7px 8px;display:flex;flex-direction:column;gap:5px;transition:opacity .15s}
.tr-mat-card.off{opacity:.52}
.tr-mat-h{display:flex;align-items:center;gap:6px;justify-content:space-between}
.tr-mat-h label{display:flex;align-items:center;gap:5px;font-size:11.5px;font-weight:600;color:var(--ink);cursor:pointer;min-width:0}
.tr-mat-role{font-size:9.5px;font-weight:600;padding:1px 5px;border-radius:3px;background:var(--panel);border:1px solid var(--line);color:var(--muted);text-transform:uppercase;letter-spacing:.03em;white-space:nowrap}
.tr-stack-hint{font-size:10.5px;line-height:1.35;color:var(--muted);background:var(--field);border:1px solid var(--line);border-radius:5px;padding:5px 7px;margin:4px 0 6px}
.tr-stack-hint b{color:var(--ink)}
.tr-mat-h input[type=color]{width:24px;height:20px;border:1px solid var(--line);border-radius:4px;background:none;padding:0;cursor:pointer;flex:0 0 24px}
.tr-mat-row{display:grid;grid-template-columns:1fr 1fr;gap:5px;align-items:center}
.tr-mat-row select{background:var(--panel);border:1px solid var(--line);border-radius:4px;padding:3px 5px;font-size:11px;color:var(--ink);width:100%}
.tr-tex-btn{display:inline-flex;align-items:center;justify-content:center;gap:4px;padding:3px 6px;border-radius:4px;border:1px solid var(--line);background:var(--panel);color:var(--ink);font-size:10.5px;cursor:pointer}
.tr-tex-btn:hover{border-color:var(--blue)}
.tr-tex-btn.has{border-color:var(--green);color:var(--green)}
.tr-pack-row{display:flex;align-items:center;gap:6px}
.tr-pack-thumb{width:26px;height:26px;border-radius:4px;border:1px solid var(--line);object-fit:cover;background:var(--panel);flex:0 0 26px}
.tr-pack-sel{flex:1;min-width:0;background:var(--panel);border:1px solid var(--line);border-radius:4px;padding:3px 5px;font-size:11px;color:var(--ink)}
.tr-cc0-note{font-size:10px;color:var(--muted);margin-top:4px;line-height:1.3}
`;

const SAUDI_PRESETS = {
  '': null,
  'tuwaiq': { name: 'Tuwaiq Escarpment (Riyadh)', bounds: [46.395, 46.435, 24.735, 24.695], zoom: 14 },
  'alula': { name: 'AlUla Sandstone Cliffs', bounds: [37.905, 37.945, 26.645, 26.605], zoom: 14 },
  'abha': { name: 'Abha / Asir Mountains', bounds: [42.475, 42.515, 18.245, 18.205], zoom: 14 },
  'trojena': { name: 'NEOM / Trojena Peaks', bounds: [35.280, 35.330, 28.690, 28.640], zoom: 14 },
};

const CC0_TERRAIN_PACKS = [
  { id: 'desert_sand',    name: 'Desert Sand (CC0 PBR+Parallax)' },
  { id: 'gravelly_sand',  name: 'Desert Gravel Soil (CC0 PBR+Parallax)' },
  { id: 'cliff_rock',     name: 'Layered Cliff Rock (CC0 PBR+Parallax)' },
  { id: 'wadi_riverbed',  name: 'Wadi Riverbed & Silt (CC0 PBR+Parallax)' },
  { id: 'red_sandstone',  name: 'Sandstone Cliff (CC0 PBR+Parallax)' },
  { id: 'basalt_rock',    name: 'Basalt Mountain Rock (CC0 PBR+Parallax)' },
  { id: 'highland_grass', name: 'Highland Grass Rock (CC0 PBR+Parallax)' },
  { id: 'alpine_snow',    name: 'Alpine Snow (CC0 PBR+Parallax)' },
];

const BIOME_PRESETS = {
  tuwaiq: {
    tiling: 4.0, parallaxDepth: 0.0, normalStrength: 1.15,
    layers: [
      { enabled: true, name: 'Desert Sand', mask: 'base', materialId: 'desert_sand', color: '#cfa97a', min: 0.0, max: 1.0, strength: 1.0, tiling: 1.0 },
      { enabled: true, name: 'Desert Gravel Hills', mask: 'slope', materialId: 'gravelly_sand', color: '#a8845d', min: 0.08, max: 0.38, strength: 0.88, tiling: 1.3 },
      { enabled: true, name: 'Tuwaiq Cliff Rock', mask: 'cliff', materialId: 'cliff_rock', color: '#7c5e44', min: 0.22, max: 0.58, strength: 0.96, tiling: 1.8 },
      { enabled: true, name: 'Erosion Wadi Silt', mask: 'erosion', materialId: 'wadi_riverbed', color: '#b89c78', min: 0.14, max: 0.78, strength: 0.90, tiling: 2.0 },
    ],
  },
  alula: {
    tiling: 4.5, parallaxDepth: 0.075, normalStrength: 1.25,
    layers: [
      { enabled: true, name: 'Red Desert Sand', mask: 'base', materialId: 'desert_sand', color: '#e6b898', min: 0.0, max: 1.0, strength: 1.0, tiling: 1.0 },
      { enabled: true, name: 'Terracotta Gravel', mask: 'slope', materialId: 'gravelly_sand', color: '#d89b78', min: 0.12, max: 0.40, strength: 0.88, tiling: 1.4 },
      { enabled: true, name: 'Sandstone Canyon Cliff', mask: 'cliff', materialId: 'red_sandstone', color: '#d99878', min: 0.26, max: 0.66, strength: 0.96, tiling: 1.8 },
      { enabled: true, name: 'Wadi Alluvial Silt', mask: 'erosion', materialId: 'wadi_riverbed', color: '#e8c7a6', min: 0.12, max: 0.75, strength: 0.88, tiling: 2.2 },
    ],
  },
  asir: {
    tiling: 5.0, parallaxDepth: 0.065, normalStrength: 1.2,
    layers: [
      { enabled: true, name: 'Highland Grass', mask: 'base', materialId: 'highland_grass', color: '#ffffff', min: 0.0, max: 1.0, strength: 1.0, tiling: 1.1 },
      { enabled: true, name: 'Terraced Gravel Soil', mask: 'height', materialId: 'gravelly_sand', color: '#ded4be', min: 0.35, max: 0.82, strength: 0.78, tiling: 1.5 },
      { enabled: true, name: 'Granite Mountain Cliff', mask: 'cliff', materialId: 'cliff_rock', color: '#d8dad6', min: 0.30, max: 0.70, strength: 0.95, tiling: 2.0 },
      { enabled: true, name: 'Erosion Wadi Pebbles', mask: 'flow', materialId: 'wadi_riverbed', color: '#b8c4ae', min: 0.15, max: 0.78, strength: 0.88, tiling: 2.2 },
    ],
  },
  volcanic: {
    tiling: 5.5, parallaxDepth: 0.08, normalStrength: 1.35,
    layers: [
      { enabled: true, name: 'Volcanic Ash Gravel', mask: 'base', materialId: 'gravelly_sand', color: '#6e6a68', min: 0.0, max: 1.0, strength: 1.0, tiling: 1.2 },
      { enabled: true, name: 'Scoria Rock Slopes', mask: 'slope', materialId: 'basalt_rock', color: '#8a7a70', min: 0.10, max: 0.45, strength: 0.84, tiling: 1.6 },
      { enabled: true, name: 'Dark Basalt Cliff', mask: 'cliff', materialId: 'basalt_rock', color: '#5c5858', min: 0.28, max: 0.68, strength: 0.98, tiling: 2.1 },
      { enabled: true, name: 'Erosion Silt & Ash', mask: 'erosion', materialId: 'wadi_riverbed', color: '#9c9284', min: 0.14, max: 0.75, strength: 0.86, tiling: 2.2 },
    ],
  },
  alpine: {
    tiling: 5.0, parallaxDepth: 0.065, normalStrength: 1.2,
    layers: [
      { enabled: true, name: 'Alpine Meadow', mask: 'base', materialId: 'highland_grass', color: '#e8f0e2', min: 0.0, max: 1.0, strength: 1.0, tiling: 1.2 },
      { enabled: true, name: 'Snow Peaks', mask: 'height', materialId: 'alpine_snow', color: '#ffffff', min: 0.58, max: 0.86, strength: 0.96, tiling: 1.3 },
      { enabled: true, name: 'Crag Rock Cliff', mask: 'cliff', materialId: 'basalt_rock', color: '#c4c9d0', min: 0.30, max: 0.68, strength: 0.96, tiling: 2.0 },
      { enabled: true, name: 'Talus Scree', mask: 'sediment', materialId: 'wadi_riverbed', color: '#d0ccc4', min: 0.15, max: 0.75, strength: 0.86, tiling: 2.2 },
    ],
  },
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
        <label class="tr-lbl" style="margin-bottom:6px" title="Only mountains and cliffs rising above this height (m) are included; lower ground stays flat (0 = all)">Min Mountain Height (m)
          <input type="number" id="trMinHeight" min="0" max="1000" step="1" value="15">
        </label>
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

      <!-- Active Terrain Studio (Overview | Sculpt & Erosion | Materials & Masks) -->
      <div id="trActiveBox" hidden style="margin-top:10px;padding-top:10px;border-top:1px solid var(--line)">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:6px">
          <b id="trSourceLabel" style="font-size:12px;color:var(--blue-ink)"></b>
          <button type="button" class="btn secondary" id="trClearBtn" style="width:auto;margin:0;padding:3px 8px;font-size:11px">Clear</button>
        </div>

        <div class="tr-seg three" id="trStudioTabs">
          <button type="button" data-t="overview" class="active">Overview</button>
          <button type="button" data-t="sculpt">Smooth &amp; Erosion</button>
          <button type="button" data-t="materials">Materials &amp; Masks</button>
        </div>

        <!-- TAB 1: OVERVIEW -->
        <div id="trTabOverview">
          <div class="tr-stats" id="trStatsGrid"></div>
          <div class="tr-pills" id="trSlopePills"></div>

          <div class="tr-seg three" id="trPrevSeg" style="margin-top:6px">
            <button type="button" data-p="heightmap" class="active">Elevation</button>
            <button type="button" data-p="slopeCliffs">Cliffs</button>
            <button type="button" data-p="erosion">Erosion</button>
          </div>
          <div class="tr-prev-wrap"><img id="trPrevImg" alt="Terrain map preview"></div>
          <div class="tr-levels" id="trLevelsBox"></div>

          <label class="tr-chk"><input type="checkbox" id="trShow3d" checked> Show 3D Terrain Mesh</label>
          <label class="tr-chk"><input type="checkbox" id="trCliffShade" checked> Multi-Material &amp; Cliff Shading</label>
          <label class="tr-chk"><input type="checkbox" id="trAutoApply" checked> Auto-drape on Generate 3D scene</label>
          <div class="tr-sl-row">
            <div class="tr-sl-h"><span>Height Scale</span><b id="trScaleVal">1.0×</b></div>
            <input type="range" id="trScale" min="0.2" max="3.0" step="0.1" value="1.0">
          </div>
          <div class="btn-row" style="margin-top:6px">
            <button type="button" class="btn secondary" id="trSnapObjs" aria-pressed="false" title="Drape roads, sidewalks, kerbs & decals onto terrain and snap buildings with foundation skirts">Drape Roads &amp; Snap</button>
            <button type="button" class="btn secondary" id="trFrameBtn">Frame Terrain</button>
          </div>
        </div>

        <!-- TAB 2: SMOOTH & EROSION (World Creator / Gaea style) -->
        <div id="trTabSculpt" hidden>
          <div class="tr-sl-row">
            <div class="tr-sl-h"><span>Bilateral Smooth</span><b id="trScSmoothVal">1.4</b></div>
            <input type="range" id="trScSmooth" min="0" max="5" step="0.2" value="1.4">
          </div>
          <div style="font-size:11px;font-weight:600;color:var(--blue-ink);margin:8px 0 2px">Sharp Rock, Cliffs &amp; Ridged Erosion</div>
          <label class="tr-lbl" style="margin:4px 0 6px">Erosion Style
            <select id="trErosionStyle">
              <option value="classic" selected>Classic Smooth</option>
              <option value="sharp">Sharp Ridged (World Creator)</option>
              <option value="badlands">Badlands &amp; Fluted Cliffs</option>
            </select>
          </label>
          <div class="tr-sl-row">
            <div class="tr-sl-h"><span>Ridge Sharpness (Arêtes &amp; Spurs)</span><b id="trRidgeSharpVal">0%</b></div>
            <input type="range" id="trRidgeSharp" min="0" max="200" step="5" value="0">
          </div>
          <div class="tr-sl-row">
            <div class="tr-sl-h"><span>Sharp Gully Erosion (V-Channels)</span><b id="trGullySharpVal">0%</b></div>
            <input type="range" id="trGullySharp" min="0" max="200" step="5" value="0">
          </div>
          <div class="tr-sl-row">
            <div class="tr-sl-h"><span>Flank Fluting (Dendritic Ribs)</span><b id="trFlankFluteVal">0%</b></div>
            <input type="range" id="trFlankFlute" min="0" max="200" step="5" value="0">
          </div>
          <div class="tr-sl-row">
            <div class="tr-sl-h"><span>Cliff Edge Sharpness</span><b id="trCliffSharpVal">0%</b></div>
            <input type="range" id="trCliffSharp" min="0" max="200" step="5" value="0">
          </div>
          <div class="tr-sl-row">
            <div class="tr-sl-h"><span>Craggy Rock Detail</span><b id="trCragVal">0%</b></div>
            <input type="range" id="trCrag" min="0" max="200" step="5" value="0">
          </div>
          <div class="tr-sl-row">
            <div class="tr-sl-h"><span>Rock Terracing / Ledges</span><b id="trTerraceVal">0%</b></div>
            <input type="range" id="trTerrace" min="0" max="100" step="5" value="0">
          </div>
          <div class="tr-sl-row">
            <div class="tr-sl-h"><span>Micro-Erosion Detail (Per-Pixel)</span><b id="trRockFacetVal">0%</b></div>
            <input type="range" id="trRockFacet" min="0" max="100" step="5" value="0">
          </div>
          <div class="tr-sl-row">
            <div class="tr-sl-h"><span>Polygon Density (Low → High Poly)</span><b id="trGridResVal">160×160 (~51k tris)</b></div>
            <input type="range" id="trGridRes" min="48" max="512" step="16" value="160">
          </div>
          <div style="font-size:11px;font-weight:600;color:var(--blue-ink);margin:8px 0 2px">Hydraulic Erosion (Water Channels &amp; Flow)</div>
          <div class="tr-sl-row">
            <div class="tr-sl-h"><span>Hydraulic Iterations</span><b id="trHydItersVal">28</b></div>
            <input type="range" id="trHydIters" min="0" max="80" step="2" value="28">
          </div>
          <div class="tr-sl-row">
            <div class="tr-sl-h"><span>Hydraulic Strength</span><b id="trHydStrVal">65%</b></div>
            <input type="range" id="trHydStr" min="0" max="150" step="5" value="65">
          </div>
          <div style="font-size:11px;font-weight:600;color:var(--blue-ink);margin:8px 0 2px">Thermal Erosion (Cliff Talus &amp; Scree)</div>
          <div class="tr-sl-row">
            <div class="tr-sl-h"><span>Thermal Iterations</span><b id="trThItersVal">16</b></div>
            <input type="range" id="trThIters" min="0" max="60" step="2" value="16">
          </div>
          <div class="tr-sl-row">
            <div class="tr-sl-h"><span>Talus Angle</span><b id="trThAngleVal">40°</b></div>
            <input type="range" id="trThAngle" min="25" max="60" step="1" value="40">
          </div>
          <div class="tr-sl-row">
            <div class="tr-sl-h"><span>Thermal Strength</span><b id="trThStrVal">55%</b></div>
            <input type="range" id="trThStr" min="0" max="150" step="5" value="55">
          </div>
          <div class="btn-row" style="margin-top:8px;flex-wrap:wrap">
            <button type="button" class="btn" id="trWcSharpPreset" title="World Creator style: razor-sharp main ridges, deep dendritic V-gullies, parallel flank fluting & crisp cliff edges">World Creator Sharp</button>
            <button type="button" class="btn secondary" id="trSharpPreset" title="Applies crisp rocky ridges, radial spurs, crags & angular rock facets like Jabal Uhud">Uhud Sharp Rock</button>
            <button type="button" class="btn secondary" id="trApplySculpt">Apply Now</button>
            <button type="button" class="btn secondary" id="trResetSculpt">Reset Raw</button>
          </div>
          <div style="font-size:10.5px;color:var(--muted);margin-top:6px">
            Auto-applies live on change. Non-destructive: always sculpts from the raw DEM while keeping flat valleys &amp; roads level.
          </div>
        </div>

        <!-- TAB 3: MATERIALS & MASKS (World Creator / Gaea 4-Layer PBR + Parallax Splat Stack) -->
        <div id="trTabMaterials" hidden>
          <div class="tr-lbl" style="margin-bottom:6px">Biome Material Preset
            <select id="trBiomePreset">
              <option value="tuwaiq">Tuwaiq / Arabian Desert</option>
              <option value="alula">AlUla Red Sandstone</option>
              <option value="asir">Asir / Abha Green Highlands</option>
              <option value="volcanic">Volcanic Basalt &amp; Ash</option>
              <option value="alpine">Alpine Rock &amp; Snow</option>
            </select>
          </div>
          <div class="tr-sl-row">
            <div class="tr-sl-h"><span>Global Material Tiling</span><b id="trGlobalTileVal">4.0×</b></div>
            <input type="range" id="trGlobalTile" min="0.5" max="20" step="0.5" value="4.0">
          </div>
          <div class="tr-sl-row">
            <div class="tr-sl-h"><span>Randomize Tiles (Anti-Tiling)</span><b id="trTileRandVal">85%</b></div>
            <input type="range" id="trTileRand" min="0" max="100" step="5" value="85">
          </div>
          <div class="tr-grid2" style="margin:4px 0">
            <div class="tr-sl-row" style="margin:0">
              <div class="tr-sl-h"><span>Parallax Relief</span><b id="trPomDepthVal">0.06</b></div>
              <input type="range" id="trPomDepth" min="0" max="0.16" step="0.005" value="0.06">
            </div>
            <div class="tr-sl-row" style="margin:0">
              <div class="tr-sl-h"><span>Normal Bump</span><b id="trNorStrVal">1.15×</b></div>
              <input type="range" id="trNorStr" min="0" max="2.5" step="0.05" value="1.15">
            </div>
          </div>
          <div class="tr-stack-hint">
            <b>Layer Stack (Bottom → Top):</b> L1 Base → L2 Overlays L1 → L3 Overlays L1–L2 → L4 Top Overlay. Turn all 4 off for bare untextured clay.
          </div>
          <div class="tr-mat-list" id="trMatLayersHost"></div>
          <div class="tr-cc0-note">Built-in terrain PBR + Parallax maps (Diffuse, Normal, AO, Roughness, Height/ORH) — CC0 1.0 Public Domain (Poly Haven).</div>
          <button type="button" class="btn secondary" id="trResetMats" style="margin-top:8px">Reset Default Materials</button>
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
  let matState = structuredClone(BIOME_PRESETS.tuwaiq);

  const setStatus = (msg, cls = '') => {
    const el = panel.querySelector('#trStatus');
    if (el) { el.textContent = msg; el.className = 'tr-status ' + cls; }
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

  // Studio sub-tab switcher (Overview | Smooth & Erosion | Materials & Masks)
  panel.querySelectorAll('#trStudioTabs button').forEach(btn => {
    btn.onclick = () => {
      panel.querySelectorAll('#trStudioTabs button').forEach(b => b.classList.toggle('active', b === btn));
      const t = btn.dataset.t;
      panel.querySelector('#trTabOverview').hidden = t !== 'overview';
      panel.querySelector('#trTabSculpt').hidden = t !== 'sculpt';
      panel.querySelector('#trTabMaterials').hidden = t !== 'materials';
    };
  });

  // Live slider readouts + automatic debounced apply for Sculpt & Erosion
  let sculptTimer = null, sculptBusy = false, sculptQueued = false;
  const scheduleAutoSculpt = (delayMs = 260) => {
    if (!window.view3dControl?.terrain?.getState?.()?.active) return;
    if (sculptTimer) clearTimeout(sculptTimer);
    sculptTimer = setTimeout(() => {
      sculptTimer = null;
      runSculpt(false);
    }, delayMs);
  };
  const bindVal = (id, outId, fmt) => {
    const inp = panel.querySelector('#' + id);
    const out = panel.querySelector('#' + outId);
    if (!inp || !out) return;
    inp.oninput = () => {
      out.textContent = fmt(inp.value);
      scheduleAutoSculpt(260);
    };
    inp.onchange = () => {
      out.textContent = fmt(inp.value);
      scheduleAutoSculpt(0);
    };
  };
  bindVal('trScSmooth', 'trScSmoothVal', v => Number(v).toFixed(1));
  bindVal('trRidgeSharp', 'trRidgeSharpVal', v => `${v}%`);
  bindVal('trGullySharp', 'trGullySharpVal', v => `${v}%`);
  bindVal('trFlankFlute', 'trFlankFluteVal', v => `${v}%`);
  bindVal('trCliffSharp', 'trCliffSharpVal', v => `${v}%`);
  bindVal('trCrag', 'trCragVal', v => `${v}%`);
  bindVal('trTerrace', 'trTerraceVal', v => `${v}%`);
  bindVal('trHydIters', 'trHydItersVal', v => String(v));
  bindVal('trHydStr', 'trHydStrVal', v => `${v}%`);
  bindVal('trThIters', 'trThItersVal', v => String(v));
  bindVal('trThAngle', 'trThAngleVal', v => `${v}°`);
  bindVal('trThStr', 'trThStrVal', v => `${v}%`);
  const erosionStyleSel = panel.querySelector('#trErosionStyle');
  if (erosionStyleSel) erosionStyleSel.onchange = () => scheduleAutoSculpt(0);
  const fmtGridRes = (v) => {
    const n = Math.max(48, Math.min(512, Number(v) || 160));
    const trisK = Math.round((n * n * 2) / 1000);
    const tier = n <= 96 ? 'Low Poly' : n <= 192 ? 'Medium' : n <= 320 ? 'High' : 'Ultra';
    return `${n}×${n} (~${trisK}k tris · ${tier})`;
  };
  bindVal('trGridRes', 'trGridResVal', fmtGridRes);
  const rockFacetInp = panel.querySelector('#trRockFacet');
  const rockFacetVal = panel.querySelector('#trRockFacetVal');
  if (rockFacetInp && rockFacetVal) {
    rockFacetInp.oninput = () => {
      const v = Number(rockFacetInp.value) || 0;
      rockFacetVal.textContent = `${v}%`;
      window.view3dControl?.terrain?.setRockFacet?.(v / 100.0);
    };
  }

  // --- Materials & Masks 4-layer PBR + Parallax UI ---
  const pushMaterialsTo3D = () => {
    window.view3dControl?.terrain?.setMaterials?.({
      tiling: matState.tiling,
      parallaxDepth: matState.parallaxDepth ?? 0.06,
      normalStrength: matState.normalStrength ?? 1.15,
      tileRandom: matState.tileRandom ?? 0.85,
      layers: matState.layers,
    });
  };

  const LAYER_ROLES = ['Base', 'Overlay 2', 'Overlay 3', 'Top'];
  const renderMaterialLayers = () => {
    const host = panel.querySelector('#trMatLayersHost');
    if (!host) return;
    const gt = panel.querySelector('#trGlobalTile');
    const gtv = panel.querySelector('#trGlobalTileVal');
    if (gt) gt.value = String(matState.tiling);
    if (gtv) gtv.textContent = `${Number(matState.tiling).toFixed(1)}×`;
    const tr = panel.querySelector('#trTileRand');
    const trv = panel.querySelector('#trTileRandVal');
    const trPct = Math.round((matState.tileRandom ?? 0.85) * 100);
    if (tr) tr.value = String(trPct);
    if (trv) trv.textContent = `${trPct}%`;
    const pd = panel.querySelector('#trPomDepth');
    const pdv = panel.querySelector('#trPomDepthVal');
    if (pd) pd.value = String(matState.parallaxDepth ?? 0.06);
    if (pdv) pdv.textContent = Number(matState.parallaxDepth ?? 0.06).toFixed(2);
    const ns = panel.querySelector('#trNorStr');
    const nsv = panel.querySelector('#trNorStrVal');
    if (ns) ns.value = String(matState.normalStrength ?? 1.15);
    if (nsv) nsv.textContent = `${Number(matState.normalStrength ?? 1.15).toFixed(2)}×`;

    host.innerHTML = matState.layers.map((L, idx) => {
      const packId = L.materialId || '';
      const thumbSrc = packId ? `/terrain-materials/${encodeURIComponent(packId)}/thumb.jpg` : '';
      const packOpts = `<option value="" ${!packId ? 'selected' : ''}>Procedural / Color Only</option>` +
        CC0_TERRAIN_PACKS.map(p => `<option value="${esc(p.id)}" ${packId === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
      return `
      <div class="tr-mat-card ${L.enabled ? '' : 'off'}" data-lidx="${idx}">
        <div class="tr-mat-h">
          <label><input type="checkbox" class="tr-l-en" ${L.enabled ? 'checked' : ''}> L${idx + 1}: ${esc(L.name)}</label>
          <span class="tr-mat-role">${LAYER_ROLES[idx] || `L${idx + 1}`}</span>
          <input type="color" class="tr-l-col" value="${esc(L.color || '#ffffff')}" title="Layer tint / albedo color">
        </div>
        <div class="tr-pack-row">
          ${thumbSrc ? `<img class="tr-pack-thumb" src="${thumbSrc}" alt="">` : `<div class="tr-pack-thumb" style="background:${esc(L.color || '#888')}"></div>`}
          <select class="tr-pack-sel tr-l-pack" title="CC0 PBR + Parallax Map Pack (Diffuse + Normal + ORH)">${packOpts}</select>
        </div>
        <div class="tr-mat-row">
          <select class="tr-l-mask" title="Mask driving this material layer">
            <option value="base" ${L.mask === 'base' ? 'selected' : ''}>Mask: Base (All)</option>
            <option value="height" ${L.mask === 'height' ? 'selected' : ''}>Mask: Height Level</option>
            <option value="slope" ${L.mask === 'slope' ? 'selected' : ''}>Mask: Slope</option>
            <option value="cliff" ${L.mask === 'cliff' ? 'selected' : ''}>Mask: Cliffs (Triplanar)</option>
            <option value="flow" ${L.mask === 'flow' ? 'selected' : ''}>Mask: Erosion Flow</option>
            <option value="sediment" ${L.mask === 'sediment' ? 'selected' : ''}>Mask: Erosion Sediment</option>
            <option value="erosion" ${L.mask === 'erosion' ? 'selected' : ''}>Mask: All Erosion</option>
          </select>
          <div style="display:flex;gap:3px">
            <label class="tr-tex-btn ${L.hasTex && !packId ? 'has' : ''}" style="flex:1" title="Upload custom seamless texture">
              ${L.hasTex && !packId ? '✓ Custom' : 'Upload…'}
              <input type="file" class="tr-l-tex" accept="image/*" hidden>
            </label>
            ${L.hasTex && !packId ? `<button type="button" class="tr-tex-btn tr-l-tex-clr" title="Clear custom texture">×</button>` : ''}
          </div>
        </div>
        <div class="tr-grid2" style="margin:0">
          <div class="tr-sl-row" style="margin:0">
            <div class="tr-sl-h"><span>Mask Min</span><b class="tr-l-min-v">${Math.round((L.min || 0) * 100)}%</b></div>
            <input type="range" class="tr-l-min" min="0" max="0.95" step="0.02" value="${L.min ?? 0}">
          </div>
          <div class="tr-sl-row" style="margin:0">
            <div class="tr-sl-h"><span>Strength</span><b class="tr-l-str-v">${Math.round((L.strength ?? 1) * 100)}%</b></div>
            <input type="range" class="tr-l-str" min="0" max="1" step="0.05" value="${L.strength ?? 1}">
          </div>
        </div>
        <div class="tr-sl-row" style="margin:0">
          <div class="tr-sl-h"><span>Layer Tiling</span><b class="tr-l-tile-v">${Number(L.tiling || 1).toFixed(1)}×</b></div>
          <input type="range" class="tr-l-tile" min="0.4" max="10" step="0.2" value="${L.tiling ?? 1}">
        </div>
      </div>`;
    }).join('');

    host.querySelectorAll('.tr-mat-card').forEach(card => {
      const idx = Number(card.dataset.lidx);
      const L = matState.layers[idx];
      card.querySelector('.tr-l-en').onchange = (e) => {
        L.enabled = e.target.checked;
        card.classList.toggle('off', !L.enabled);
        pushMaterialsTo3D();
      };
      card.querySelector('.tr-l-col').oninput = (e) => { L.color = e.target.value; pushMaterialsTo3D(); };
      card.querySelector('.tr-l-pack').onchange = async (e) => {
        L.materialId = e.target.value || '';
        L.hasTex = !!L.materialId;
        await window.view3dControl?.terrain?.setLayerPack?.(idx, L.materialId);
        renderMaterialLayers();
        setStatus(L.materialId ? `Applied CC0 PBR + Parallax pack "${L.materialId}" to Layer ${idx + 1}.` : `Switched Layer ${idx + 1} to Procedural color.`, 'ok');
      };
      card.querySelector('.tr-l-mask').onchange = (e) => { L.mask = e.target.value; pushMaterialsTo3D(); };
      card.querySelector('.tr-l-min').oninput = (e) => {
        L.min = Number(e.target.value);
        L.max = Math.min(1.0, Math.max(L.min + 0.18, L.max || 0.75));
        card.querySelector('.tr-l-min-v').textContent = `${Math.round(L.min * 100)}%`;
        pushMaterialsTo3D();
      };
      card.querySelector('.tr-l-str').oninput = (e) => {
        L.strength = Number(e.target.value);
        card.querySelector('.tr-l-str-v').textContent = `${Math.round(L.strength * 100)}%`;
        pushMaterialsTo3D();
      };
      card.querySelector('.tr-l-tile').oninput = (e) => {
        L.tiling = Number(e.target.value);
        card.querySelector('.tr-l-tile-v').textContent = `${L.tiling.toFixed(1)}×`;
        pushMaterialsTo3D();
      };
      card.querySelector('.tr-l-tex').onchange = (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        const reader = new FileReader();
        reader.onload = async () => {
          const r = await window.view3dControl?.terrain?.setLayerTexture?.(idx, reader.result);
          if (r?.ok) {
            L.materialId = '';
            L.hasTex = true;
            renderMaterialLayers();
            setStatus(`Applied custom texture "${f.name}" to Layer ${idx + 1}.`, 'ok');
          }
        };
        reader.readAsDataURL(f);
      };
      const clr = card.querySelector('.tr-l-tex-clr');
      if (clr) {
        clr.onclick = async () => {
          await window.view3dControl?.terrain?.setLayerTexture?.(idx, null);
          L.materialId = '';
          L.hasTex = false;
          renderMaterialLayers();
        };
      }
    });
  };
  renderMaterialLayers();

  panel.querySelector('#trGlobalTile').oninput = (e) => {
    matState.tiling = Number(e.target.value) || 4.0;
    panel.querySelector('#trGlobalTileVal').textContent = `${matState.tiling.toFixed(1)}×`;
    pushMaterialsTo3D();
  };
  const tileRandInp = panel.querySelector('#trTileRand');
  if (tileRandInp) {
    tileRandInp.oninput = (e) => {
      const pct = Math.max(0, Math.min(100, Number(e.target.value) || 0));
      matState.tileRandom = pct / 100.0;
      const lbl = panel.querySelector('#trTileRandVal');
      if (lbl) lbl.textContent = `${pct}%`;
      pushMaterialsTo3D();
    };
  }
  panel.querySelector('#trPomDepth').oninput = (e) => {
    matState.parallaxDepth = Number(e.target.value) || 0;
    panel.querySelector('#trPomDepthVal').textContent = matState.parallaxDepth.toFixed(2);
    pushMaterialsTo3D();
  };
  panel.querySelector('#trNorStr').oninput = (e) => {
    matState.normalStrength = Number(e.target.value) || 0;
    panel.querySelector('#trNorStrVal').textContent = `${matState.normalStrength.toFixed(2)}×`;
    pushMaterialsTo3D();
  };
  panel.querySelector('#trBiomePreset').onchange = (e) => {
    const p = BIOME_PRESETS[e.target.value];
    if (!p) return;
    matState = structuredClone(p);
    renderMaterialLayers();
    pushMaterialsTo3D();
    setStatus(`Applied biome PBR + Parallax preset: ${e.target.options[e.target.selectedIndex].text}.`, 'ok');
  };
  panel.querySelector('#trResetMats').onclick = () => {
    matState = structuredClone(BIOME_PRESETS.tuwaiq);
    panel.querySelector('#trBiomePreset').value = 'tuwaiq';
    window.view3dControl?.terrain?.resetMaterials?.();
    renderMaterialLayers();
    setStatus('Reset terrain PBR + Parallax materials to default.', 'ok');
  };

  // Presets & Coordinates bounds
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

  const updatePreviewImg = () => {
    if (!activeTerrain?.previews) return;
    const url = previewMode === 'slopeCliffs'
      ? activeTerrain.previews.slopeCliffs
      : (previewMode === 'erosion' ? activeTerrain.previews.erosion : activeTerrain.previews.heightmap);
    const img = panel.querySelector('#trPrevImg');
    if (img && url) img.src = url;
  };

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
      <div class="tr-pill"><span><i style="background:#34e4f5"></i>Erosion Flow</span><b>${st.flowPct ?? 0}%</b></div>
      <div class="tr-pill"><span><i style="background:#ebb248"></i>Sediment</span><b>${st.sedimentPct ?? 0}%</b></div>
    `;
    updatePreviewImg();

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
          pushMaterialsTo3D();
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
      updatePreviewImg();
    };
  });

  // Sculpt & Erosion actions (auto-applies when sliders change, coalescing overlapping requests)
  const runSculpt = async (resetRaw = false) => {
    if (sculptTimer) { clearTimeout(sculptTimer); sculptTimer = null; }
    if (sculptBusy) {
      if (!resetRaw) { sculptQueued = true; return; }
    }
    sculptBusy = true;
    const btn = panel.querySelector('#trApplySculpt');
    if (btn) btn.disabled = true;
    setStatus(resetRaw ? 'Resetting terrain to raw DEM…' : 'Applying bilateral smooth & hydraulic/thermal erosion…');
    try {
      const payload = resetRaw ? {
        smooth: 0.0, hydraulicIters: 0, hydraulicStrength: 0, thermalIters: 0, thermalTalusDeg: 40, thermalStrength: 0,
        ridgeSharpness: 0.0, cragginess: 0.0, terracing: 0.0,
        erosionStyle: 'classic', gullySharpness: 0.0, flankFluting: 0.0, cliffSharpness: 0.0,
        gridRes: 160, minHeightM: 0.0,
        carveRoads: panel.querySelector('#trCarveRoads').checked,
      } : {
        smooth: Number(panel.querySelector('#trScSmooth').value) || 0,
        hydraulicIters: Number(panel.querySelector('#trHydIters').value) || 0,
        hydraulicStrength: (Number(panel.querySelector('#trHydStr').value) || 0) / 100.0,
        thermalIters: Number(panel.querySelector('#trThIters').value) || 0,
        thermalTalusDeg: Number(panel.querySelector('#trThAngle').value) || 40,
        thermalStrength: (Number(panel.querySelector('#trThStr').value) || 0) / 100.0,
        ridgeSharpness: (Number(panel.querySelector('#trRidgeSharp')?.value) || 0) / 100.0,
        cragginess: (Number(panel.querySelector('#trCrag')?.value) || 0) / 100.0,
        terracing: (Number(panel.querySelector('#trTerrace')?.value) || 0) / 100.0,
        erosionStyle: panel.querySelector('#trErosionStyle')?.value || 'classic',
        gullySharpness: (Number(panel.querySelector('#trGullySharp')?.value) || 0) / 100.0,
        flankFluting: (Number(panel.querySelector('#trFlankFlute')?.value) || 0) / 100.0,
        cliffSharpness: (Number(panel.querySelector('#trCliffSharp')?.value) || 0) / 100.0,
        minHeightM: Math.max(0, Number(panel.querySelector('#trMinHeight')?.value) || 0),
        gridRes: Number(panel.querySelector('#trGridRes')?.value) || 160,
        carveRoads: panel.querySelector('#trCarveRoads').checked,
      };
      const r = await fetch('/api/terrain/sculpt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const d = await r.json();
      if (!r.ok || !d.ok) throw new Error(d.detail || 'Sculpt failed');
      await renderActiveTerrain(d.terrain, true);
      setStatus(
        resetRaw
          ? 'Reset terrain to original raw DEM.'
          : `Terrain sculpted · Flow ${d.terrain.stats.flowPct}% · Sediment ${d.terrain.stats.sedimentPct}% · Max slope ${d.terrain.stats.maxSlopeDeg}°.`,
        'ok'
      );
    } catch (err) {
      setStatus(err.message || String(err), 'err');
    } finally {
      sculptBusy = false;
      if (btn) btn.disabled = false;
      if (sculptQueued) {
        sculptQueued = false;
        runSculpt(false);
      }
    }
  };
  panel.querySelector('#trApplySculpt').onclick = () => runSculpt(false);
  const setCtrl = (id, val, txtId, txt) => {
    const el = panel.querySelector('#' + id);
    if (el) el.value = String(val);
    if (txtId) {
      const t = panel.querySelector('#' + txtId);
      if (t) t.textContent = txt;
    }
  };
  const wcPresetBtn = panel.querySelector('#trWcSharpPreset');
  if (wcPresetBtn) {
    wcPresetBtn.onclick = () => {
      setCtrl('trErosionStyle', 'sharp');
      setCtrl('trScSmooth', 0.6, 'trScSmoothVal', '0.6');
      setCtrl('trRidgeSharp', 65, 'trRidgeSharpVal', '65%');
      setCtrl('trGullySharp', 85, 'trGullySharpVal', '85%');
      setCtrl('trFlankFlute', 80, 'trFlankFluteVal', '80%');
      setCtrl('trCliffSharp', 55, 'trCliffSharpVal', '55%');
      setCtrl('trCrag', 30, 'trCragVal', '30%');
      setCtrl('trTerrace', 0, 'trTerraceVal', '0%');
      setCtrl('trRockFacet', 55, 'trRockFacetVal', '55%');
      window.view3dControl?.terrain?.setRockFacet?.(0.55);
      setCtrl('trGridRes', 384, 'trGridResVal', fmtGridRes(384));
      setCtrl('trHydIters', 22, 'trHydItersVal', '22');
      setCtrl('trHydStr', 55, 'trHydStrVal', '55%');
      setCtrl('trThIters', 10, 'trThItersVal', '10');
      setCtrl('trThStr', 40, 'trThStrVal', '40%');
      runSculpt(false);
    };
  }
  const sharpPresetBtn = panel.querySelector('#trSharpPreset');
  if (sharpPresetBtn) {
    sharpPresetBtn.onclick = () => {
      setCtrl('trErosionStyle', 'sharp');
      setCtrl('trScSmooth', 0.6, 'trScSmoothVal', '0.6');
      setCtrl('trRidgeSharp', 60, 'trRidgeSharpVal', '60%');
      setCtrl('trGullySharp', 60, 'trGullySharpVal', '60%');
      setCtrl('trFlankFlute', 50, 'trFlankFluteVal', '50%');
      setCtrl('trCliffSharp', 55, 'trCliffSharpVal', '55%');
      setCtrl('trCrag', 45, 'trCragVal', '45%');
      setCtrl('trTerrace', 20, 'trTerraceVal', '20%');
      setCtrl('trRockFacet', 50, 'trRockFacetVal', '50%');
      window.view3dControl?.terrain?.setRockFacet?.(0.50);
      setCtrl('trGridRes', 320, 'trGridResVal', fmtGridRes(320));
      setCtrl('trHydIters', 20, 'trHydItersVal', '20');
      setCtrl('trThIters', 14, 'trThItersVal', '14');
      runSculpt(false);
    };
  }
  panel.querySelector('#trResetSculpt').onclick = () => {
    if (sculptTimer) { clearTimeout(sculptTimer); sculptTimer = null; }
    sculptQueued = false;
    setCtrl('trErosionStyle', 'classic');
    setCtrl('trScSmooth', 0, 'trScSmoothVal', '0.0');
    setCtrl('trRidgeSharp', 0, 'trRidgeSharpVal', '0%');
    setCtrl('trGullySharp', 0, 'trGullySharpVal', '0%');
    setCtrl('trFlankFlute', 0, 'trFlankFluteVal', '0%');
    setCtrl('trCliffSharp', 0, 'trCliffSharpVal', '0%');
    setCtrl('trCrag', 0, 'trCragVal', '0%');
    setCtrl('trTerrace', 0, 'trTerraceVal', '0%');
    setCtrl('trRockFacet', 0, 'trRockFacetVal', '0%');
    window.view3dControl?.terrain?.setRockFacet?.(0.0);
    setCtrl('trGridRes', 160, 'trGridResVal', fmtGridRes(160));
    setCtrl('trHydIters', 0, 'trHydItersVal', '0');
    setCtrl('trThIters', 0, 'trThItersVal', '0');
    runSculpt(true);
  };

  // Sync Min Mountain Height between Generate tab and 3D Terrain panel
  const trMinHInp = panel.querySelector('#trMinHeight');
  if (trMinHInp) {
    try {
      const savedMinH = localStorage.getItem('rta.coMinTerrainH');
      if (savedMinH != null) trMinHInp.value = savedMinH;
    } catch {}
    trMinHInp.onchange = () => {
      const v = Math.max(0, Number(trMinHInp.value) || 0);
      try { localStorage.setItem('rta.coMinTerrainH', String(v)); } catch {}
      const coMin = document.getElementById('coMinTerrainH');
      if (coMin) coMin.value = String(v);
      scheduleAutoSculpt(0);
    };
  }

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
          minHeightM: Math.max(0, Number(panel.querySelector('#trMinHeight')?.value) || 0),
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

  // Sync active terrain from server; only spawn the 3D mesh when explicitly requested
  // (Generate 3D scene, Generate Terrain, Fetch AWS, Upload DEM, or when a 3D scene already exists).
  let lastSyncedAt = '';
  const syncActiveTerrain = async (force = false, applyTo3d = true) => {
    pullCoordsBounds(true);
    try {
      const r = await fetch('/api/terrain/active', { cache: 'no-store' });
      if (!r.ok) return null;
      const d = await r.json();
      if (d.active && d.terrain) {
        const stamp = d.terrain.updatedAt || '1';
        const meshActive = !!window.view3dControl?.terrain?.getState?.()?.active;
        const shouldBuild3d = !!applyTo3d;
        if (force || stamp !== lastSyncedAt || (shouldBuild3d && !meshActive)) {
          lastSyncedAt = stamp;
          await renderActiveTerrain(d.terrain, shouldBuild3d);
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
    // Wait for "Generate 3D scene" unless a 3D world or terrain mesh is already active
    const hasWorld = !!window.view3dControl?.world?.();
    const hasMesh = !!window.view3dControl?.terrain?.getState?.()?.active;
    await syncActiveTerrain(false, hasWorld || hasMesh);
  });

  window.addEventListener('rta:terrain-updated', async (e) => {
    const det = e?.detail;
    if (det === null) {
      await syncActiveTerrain(true, false);
      return;
    }
    const explicit3d = !!(det && det.applyTo3d);
    const hasWorld = !!window.view3dControl?.world?.();
    await syncActiveTerrain(true, explicit3d || hasWorld);
  });

  window.addEventListener('scene3d', async () => {
    const autoChk = panel.querySelector('#trAutoApply');
    if (autoChk && !autoChk.checked) return;
    const tr = await syncActiveTerrain(true, true);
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
    refresh: () => syncActiveTerrain(true, !!window.view3dControl?.world?.() || !!window.view3dControl?.terrain?.getState?.()?.active),
    exportState: () => {
      const st = window.view3dControl?.terrain?.getState?.() || null;
      return {
        active: !!(activeTerrain || st?.active),
        meshActive: !!st?.active,
        state: st,
        materials: window.view3dControl?.terrain?.getMaterials?.() || structuredClone(matState),
        rockFacet: Number(panel.querySelector('#trRockFacet')?.value) || 0,
      };
    },
    restoreState: async (saved, applyTo3d = true) => {
      if (!saved || typeof saved !== 'object') return false;
      if (saved.materials && Array.isArray(saved.materials.layers)) {
        matState = structuredClone(saved.materials);
        renderMaterialLayers();
      }
      if (saved.state) {
        const showEl = panel.querySelector('#trShow3d');
        if (showEl && saved.state.visible != null) showEl.checked = !!saved.state.visible;
        const scEl = panel.querySelector('#trScale'), scVal = panel.querySelector('#trScaleVal');
        if (scEl && saved.state.scale != null) {
          scEl.value = String(saved.state.scale);
          if (scVal) scVal.textContent = `${Number(saved.state.scale).toFixed(1)}×`;
        }
        const clEl = panel.querySelector('#trCliffShade');
        if (clEl && saved.state.cliffShading != null) clEl.checked = !!saved.state.cliffShading;
      }
      if (saved.rockFacet != null) {
        const rf = panel.querySelector('#trRockFacet'), rfv = panel.querySelector('#trRockFacetVal');
        if (rf) rf.value = String(saved.rockFacet);
        if (rfv) rfv.textContent = `${saved.rockFacet}%`;
        window.view3dControl?.terrain?.setRockFacet?.(Number(saved.rockFacet) / 100.0);
      }
      const tr = await syncActiveTerrain(true, !!applyTo3d);
      pushMaterialsTo3D();
      if (tr && applyTo3d && saved.state?.snapped && window.view3dControl?.terrain?.snapObjects) {
        objectsSnapped = true;
        const snapBtn = panel.querySelector('#trSnapObjs');
        if (snapBtn) {
          snapBtn.setAttribute('aria-pressed', 'true');
          snapBtn.textContent = 'Restore Flat Y';
        }
        window.view3dControl.terrain.snapObjects(true);
      }
      return !!tr;
    },
  };
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initTerrainPanel);
} else {
  initTerrainPanel();
}
