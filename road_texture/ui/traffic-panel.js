// The 3D tab's Traffic section: switch traffic on, set how many cars and people, their speed,
// the light timing and each junction's lights, show the lane system as glowing arrows, place
// cars and people by hand, and draw lanes on roads that have none (imported scenes, linked
// HTML). Settings, drawn lanes and placed cars/people are kept per scene on the server.
import {createTraffic, DEFAULTS, DEFAULT_FLEET, CAR_TYPES, PEOPLE_TYPES, normaliseSettings} from './traffic.js';
import {findRoads} from './road-finder.js';

const FIELD = 'style="justify-self:start;accent-color:var(--blue)"';
const html = `<div class="panel-h">Traffic <small id="trafficStats"></small></div><div class="panel-b">
 <div class="field"><label for="trafficOn">Traffic running</label><input type="checkbox" id="trafficOn" ${FIELD}></div>
 <div class="field"><label for="trafficLanes">Show lane system</label><input type="checkbox" id="trafficLanes" ${FIELD} title="Glowing arrows: how and which way the cars drive. Cyan along a street, pink against it; at junctions yellow left turns, green right turns."></div>
 <div class="field"><label for="trafficCars">Cars <span id="trafficCarsVal" class="mono" style="color:var(--faint)"></span></label><input type="range" id="trafficCars" min="0" max="300" step="1"></div>
 <div class="field"><label for="trafficPeople">People <span id="trafficPeopleVal" class="mono" style="color:var(--faint)"></span></label><input type="range" id="trafficPeople" min="0" max="400" step="1"></div>
 <div class="field"><label for="trafficSpeed">Speed limit <span id="trafficSpeedVal" class="mono" style="color:var(--faint)"></span></label><input type="range" id="trafficSpeed" min="10" max="120" step="5"></div>
 <div class="field"><label for="trafficSim">Simulation speed <span id="trafficSimVal" class="mono" style="color:var(--faint)"></span></label><input type="range" id="trafficSim" min="0" max="4" step="0.25"></div>
 <details open><summary>Traffic lights</summary>
  <div class="field"><label for="trafficLights">Lights at</label><select id="trafficLights"><option value="all">Every junction</option><option value="major">Main roads only (12 m and wider)</option><option value="none">No lights</option></select></div>
  <div class="note" id="trafficLightsHelp"></div>
  <div data-lights>
  <div class="field"><label for="trafficPlan">Who goes together</label><select id="trafficPlan"><option value="split">Each road in turn</option><option value="paired">Opposite roads together</option></select></div>
  <div class="note" id="trafficPlanHelp"></div>
  <div class="field"><label for="trafficTiming">Green time</label><select id="trafficTiming"><option value="smart">Smart: follows the traffic</option><option value="fixed">Fixed: same every time</option></select></div>
  <div class="field" data-smart><label for="trafficMinGreen">Shortest green (s)</label><input type="number" id="trafficMinGreen" min="3" max="60" step="1"></div>
  <div class="field" data-smart><label for="trafficMaxGreen">Longest green (s)</label><input type="number" id="trafficMaxGreen" min="5" max="180" step="1"></div>
  <div class="field" data-fixed><label for="trafficGreen">Green (s)</label><input type="number" id="trafficGreen" min="3" max="180" step="1"></div>
  <div class="note" id="trafficTimingHelp"></div>
  <div class="field"><label for="trafficAutoClear">Yellow and all-red set automatically</label><input type="checkbox" id="trafficAutoClear" ${FIELD}></div>
  <div class="field" data-manual><label for="trafficYellow">Yellow (s)</label><input type="number" id="trafficYellow" min="1" max="10" step="0.5"></div>
  <div class="field" data-manual><label for="trafficAllRed">All red (s)</label><input type="number" id="trafficAllRed" min="0" max="10" step="0.5"></div>
  <div class="note" id="trafficClearHelp"></div>
  <div class="field"><label for="trafficRightOnRed">Right turn on red</label><input type="checkbox" id="trafficRightOnRed" ${FIELD}></div>
  <div class="note">On: a car turning right may go on red after stopping, when the way is clear. Off: it waits for green.</div>
  </div>
  <div class="field"><label for="trafficJunction">One junction</label><select id="trafficJunction"></select></div>
  <div class="field"><label for="trafficMode">Its lights</label><select id="trafficMode"></select></div>
  <div class="note" id="trafficNow" role="status"></div>
  <div class="btn-row"><button class="btn secondary" id="trafficFrameJunction">Show this junction</button><button class="btn secondary" id="trafficAllAuto">All back to normal</button></div>
 </details>
 <details><summary>Place by hand</summary>
  <div class="field"><label for="trafficCarType">Car</label><select id="trafficCarType"></select></div>
  <div class="field"><label for="trafficPersonType">Person</label><select id="trafficPersonType"></select></div>
  <div class="btn-row"><button class="btn secondary" id="trafficPlaceCar" aria-pressed="false">Place car</button><button class="btn secondary" id="trafficPlacePerson" aria-pressed="false">Place person</button></div>
  <button class="btn secondary" id="trafficClearPlaced">Remove placed</button>
 </details>
 <details id="trafficFindBox" hidden><summary>Roads found in the scene</summary>
  <div class="field"><label for="trafficFind">Use the roads found</label><input type="checkbox" id="trafficFind" ${FIELD}></div>
  <button class="btn secondary" id="trafficFindAgain">Find roads again</button>
  <div class="note" id="trafficFindNote" role="status"></div>
  <div class="note">Objects named road or street (also asphalt, highway, carriageway), and Layout objects in the Street group, become lanes: their middle line, their width, and lanes each way from the width. Sidewalks, kerbs, markings, lamps and ground are left out. After moving or changing road objects, find them again.</div>
 </details>
 <details><summary>Draw lanes</summary>
  <div class="field"><label for="trafficDrawLanes">Lanes</label><select id="trafficDrawLanes"><option value="1,1">1 each way</option><option value="2,2">2 each way</option><option value="1,0">One way, 1 lane</option><option value="2,0">One way, 2 lanes</option></select></div>
  <div class="field"><label for="trafficDrawWidth">Road width (m)</label><input type="number" id="trafficDrawWidth" min="3" max="40" step="0.5" value="7"></div>
  <div class="btn-row"><button class="btn secondary" id="trafficDraw" aria-pressed="false">Draw a road lane</button><button class="btn secondary" id="trafficDrawUndo">Remove last</button></div>
  <div class="note">Click along the middle of a road, double-click or press Enter to finish (Esc cancels). Ends within 3 m of another drawn road join it. A road that ends on, or crosses, another road makes a junction there.</div>
 </details>
 <div class="note" id="trafficNote">Generated roads get lanes, junctions and lights automatically. In imported scenes the road and street objects are found; in linked HTML scenes, draw the lanes along the roads.</div>
</div>`;

export function createTrafficPanel({THREE, scene, camera, renderer, controls, world, sceneKey, host}) {
 const section = document.createElement('section'); section.className = 'panel'; section.id = 'trafficPanel'; section.innerHTML = html;
 host.append(section);
 const $ = id => section.querySelector('#' + id);
 const traffic = createTraffic(THREE, {scene, settings: {...DEFAULTS}, fleet: DEFAULT_FLEET});
 let auto = [], found = [], finding = null, canFind = false, drawn = [], key = null, tool = null, draft = [], draftLine = null, saveTimer = null, loading = null, statusAt = 0;
 // A glowing ring marks the junction chosen under "One junction".
 const marker = new THREE.Mesh(new THREE.RingGeometry(5.2, 6, 48), new THREE.MeshBasicMaterial({color: new THREE.Color(2.6, 2, .3), toneMapped: false, fog: false, transparent: true, opacity: .9, side: THREE.DoubleSide, depthWrite: false}));
 marker.rotation.x = -Math.PI / 2; marker.visible = false; marker.renderOrder = 6; marker.userData.trafficRoot = true; scene.add(marker);
 $('trafficCarType').append(...CAR_TYPES.map(t => new Option(t.name, t.id)));
 $('trafficPersonType').append(...PEOPLE_TYPES.map(t => new Option(t.name, t.id)));
 const note = text => { $('trafficNote').textContent = text; };
 const streets = () => [...auto, ...(canFind && traffic.settings.find_roads ? found : []), ...drawn];
 function show() {
  const s = traffic.settings, st = traffic.stats();
  $('trafficOn').checked = !!s.enabled; $('trafficLanes').checked = !!s.show_lanes;
  for (const [id, k, f] of [['trafficCars', 'cars', v => v], ['trafficPeople', 'people', v => v], ['trafficSpeed', 'speed_kmh', v => v + ' km/h'], ['trafficSim', 'sim_speed', v => v + '×']]) { $(id).value = s[k]; $(id + 'Val').textContent = f(s[k]); }
  const setValue = (id, v) => { if (document.activeElement !== $(id)) $(id).value = v; };
  $('trafficLights').value = s.lights; $('trafficPlan').value = s.plan; $('trafficTiming').value = s.timing;
  setValue('trafficMinGreen', s.min_green_s); setValue('trafficMaxGreen', s.max_green_s); setValue('trafficGreen', s.green_s); setValue('trafficYellow', s.yellow_s); setValue('trafficAllRed', s.allred_s);
  $('trafficAutoClear').checked = !!s.auto_clearance; $('trafficRightOnRed').checked = !!s.right_on_red;
  // Only the options that apply are shown, each with what it does.
  section.querySelector('[data-lights]').hidden = s.lights === 'none';
  for (const el of section.querySelectorAll('[data-smart]')) el.hidden = s.timing !== 'smart';
  for (const el of section.querySelectorAll('[data-fixed]')) el.hidden = s.timing !== 'fixed';
  for (const el of section.querySelectorAll('[data-manual]')) el.hidden = !!s.auto_clearance;
  const junctions = traffic.signals(), lit = junctions.filter(j => j.lit).length;
  $('trafficLightsHelp').textContent = s.lights === 'none' ? 'No lights anywhere: at every junction drivers give way, the wider road first.' : `${lit} of ${junctions.length} junction${junctions.length === 1 ? '' : 's'} ha${lit === 1 ? 's' : 've'} lights. Without lights, drivers give way, the wider road first.`;
  $('trafficPlanHelp').textContent = s.plan === 'split' ? 'One road has green at a time, so nobody crosses another car\u2019s path. Safest; each road waits for all the others.' : 'The two roads facing each other have green together, so the wait is shorter. Cars turning left give way to oncoming cars. Roads with 3 or more lanes each way still go one at a time: a left turn across that many lanes needs its own green.';
  $('trafficTimingHelp').textContent = s.timing === 'smart' ? `Green lasts at least ${s.min_green_s} s, stays while cars keep arriving, and ends when no car comes for about 3.5 s or at ${s.max_green_s} s. A road with nobody waiting is skipped.` : `Every road gets ${s.green_s} s of green in turn, even when it is empty.`;
  const current = $('trafficJunction').value, chosen = junctions.find(j => j.id === current) || junctions[0];
  const clear = chosen?.clearance;
  $('trafficClearHelp').textContent = s.auto_clearance ? `From the speed limit and the junction\u2019s size${clear ? `: here yellow ${clear.yellow} s, all red ${clear.allred} s` : ''}. A faster road gets a longer yellow, a wider junction a longer all-red.` : 'After green: yellow (stop if you can), then all red (the junction empties), then the next road\u2019s green.';
  const label = (j, i) => `Junction ${i + 1} \u00b7 ${j.approaches.length} roads${!j.lit ? ' \u00b7 no lights' : j.mode !== 'auto' ? ' \u00b7 changed' : ''}`;
  const ids = junctions.map((j, i) => j.id + label(j, i)).join('|');
  if ($('trafficJunction').dataset.ids !== ids) { $('trafficJunction').replaceChildren(...junctions.map((j, i) => new Option(label(j, i), j.id))); $('trafficJunction').dataset.ids = ids; }
  if (chosen) $('trafficJunction').value = chosen.id;
  const modes = chosen ? [['auto', 'Normal cycle'], ...chosen.approaches.map(a => ['hold:' + a.key, 'Keep green for traffic ' + a.name]), ['red', 'All red (stop everyone)'], ['flash', 'Flashing yellow (give way)'], ['off', 'Switched off (give way)']] : [];
  const modeIds = (chosen?.id || '') + modes.map(m => m[0]).join('|');
  if ($('trafficMode').dataset.ids !== modeIds) { $('trafficMode').replaceChildren(...modes.map(([v, t]) => new Option(t, v))); $('trafficMode').dataset.ids = modeIds; }
  $('trafficMode').value = chosen ? (modes.some(m => m[0] === chosen.mode) ? chosen.mode : 'auto') : '';
  $('trafficNow').textContent = chosen ? 'Now: ' + chosen.now : 'No junctions yet: three or more roads meeting make one.';
  for (const id of ['trafficJunction', 'trafficFrameJunction', 'trafficAllAuto']) $(id).disabled = !junctions.length;
  $('trafficMode').disabled = !chosen?.lit;
  marker.visible = !!chosen && section.querySelector('details').open && (s.enabled || s.show_lanes); if (chosen) marker.position.set(chosen.centre[0], chosen.centre[1] + .12, chosen.centre[2]);
  $('trafficFindBox').hidden = !canFind; $('trafficFind').checked = !!s.find_roads; $('trafficFindAgain').disabled = !s.find_roads;
  $('trafficStats').textContent = st.lanes ? `${st.lanes} lanes · ${st.junctions} junctions · ${st.cars} cars · ${st.people} people` : 'no lanes yet';
  $('trafficPlaceCar').setAttribute('aria-pressed', String(tool === 'car')); $('trafficPlacePerson').setAttribute('aria-pressed', String(tool === 'person')); $('trafficDraw').setAttribute('aria-pressed', String(tool === 'draw'));
 }
 function save() {
  clearTimeout(saveTimer);
  if (!key) return;
  saveTimer = setTimeout(() => fetch('/api/traffic/' + key, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({settings: traffic.settings, drawn, placed: traffic.placed})}).catch(() => {}), 500);
 }
 function set(patch) { traffic.setSettings(patch); show(); save(); }
 const bind = (id, k, parse = Number) => { $(id).addEventListener('input', () => { const v = parse($(id).type === 'checkbox' ? $(id).checked : $(id).value); if ($(id).type !== 'checkbox' && !Number.isFinite(v)) return; set({[k]: v}); }); };
 bind('trafficOn', 'enabled', Boolean); bind('trafficLanes', 'show_lanes', Boolean); bind('trafficAutoClear', 'auto_clearance', Boolean); bind('trafficRightOnRed', 'right_on_red', Boolean);
 for (const [id, k] of [['trafficLights', 'lights'], ['trafficPlan', 'plan'], ['trafficTiming', 'timing']]) $(id).addEventListener('change', () => set({[k]: $(id).value}));
 bind('trafficCars', 'cars'); bind('trafficPeople', 'people'); bind('trafficSpeed', 'speed_kmh'); bind('trafficSim', 'sim_speed');
 for (const [id, k] of [['trafficGreen', 'green_s'], ['trafficYellow', 'yellow_s'], ['trafficAllRed', 'allred_s'], ['trafficMinGreen', 'min_green_s'], ['trafficMaxGreen', 'max_green_s']]) $(id).addEventListener('change', () => { const v = Number($(id).value); if (Number.isFinite(v)) set({[k]: v}); });
 $('trafficJunction').onchange = show;
 $('trafficMode').onchange = () => { const id = $('trafficJunction').value; if (!id) return; const modes = {...traffic.settings.signal_modes}; if ($('trafficMode').value === 'auto') delete modes[id]; else modes[id] = $('trafficMode').value; set({signal_modes: modes}); };
 section.querySelector('details').addEventListener('toggle', show);
 $('trafficAllAuto').onclick = () => set({signal_modes: {}});
 $('trafficFrameJunction').onclick = () => { const j = traffic.signals().find(x => x.id === $('trafficJunction').value); if (!j) return; const c = new THREE.Vector3(...j.centre), off = camera.position.clone().sub(controls.target); controls.target.copy(c); camera.position.copy(c).add(off.setLength(Math.min(off.length(), 60))); controls.update(); };

 // Clicks in the 3D view: place a car/person, or add a point to the lane being drawn.
 const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
 function hit(e) {
  const r = renderer.domElement.getBoundingClientRect(); mouse.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(mouse, camera);
  const root = world(), meshes = [];
  root?.traverseVisible(n => { if (n.isMesh && !n.userData.trafficRoot) meshes.push(n); });
  const h = ray.intersectObjects(meshes, false)[0];
  if (h) return [h.point.x, h.point.y, h.point.z];
  const t = -ray.ray.origin.y / ray.ray.direction.y;
  return t > 0 ? ray.ray.at(t, new THREE.Vector3()).toArray() : null;
 }
 function setTool(next) { tool = tool === next ? null : next; if (tool !== 'draw') endDraft(false); renderer.domElement.style.cursor = tool ? 'crosshair' : ''; show(); note(tool === 'car' ? 'Click a road lane to place the car. Click Place car again or press Esc to stop.' : tool === 'person' ? 'Click a sidewalk to place the person. Esc stops.' : tool === 'draw' ? 'Click along the middle of the road; double-click or Enter finishes.' : ''); }
 $('trafficPlaceCar').onclick = () => setTool('car'); $('trafficPlacePerson').onclick = () => setTool('person'); $('trafficDraw').onclick = () => setTool('draw');
 $('trafficClearPlaced').onclick = () => { traffic.clearPlaced(); show(); save(); };
 $('trafficDrawUndo').onclick = () => { if (!drawn.length) return; drawn.pop(); traffic.setNetwork(streets()); show(); save(); note('Removed the last drawn road.'); };
 function showDraft() {
  draftLine?.geometry.dispose(); draftLine?.removeFromParent(); draftLine = null;
  if (draft.length < 1) return;
  const g = new THREE.BufferGeometry().setFromPoints(draft.map(p => new THREE.Vector3(p[0], p[1] + .15, p[2])));
  draftLine = new THREE.Line(g, new THREE.LineBasicMaterial({color: new THREE.Color(2, 1.6, .2), toneMapped: false, depthTest: false})); draftLine.renderOrder = 50; scene.add(draftLine);
 }
 function endDraft(keep) {
  // A double-click also adds its own clicks: drop points closer than 0.5 m to the previous one.
  draft = draft.filter((p, i) => !i || Math.hypot(p[0] - draft[i - 1][0], p[2] - draft[i - 1][2]) >= .5);
  if (keep && draft.length >= 2) {
   const [a, b] = $('trafficDrawLanes').value.split(',').map(Number);
   drawn.push({id: 'drawn' + Date.now().toString(36), pts: draft.map(p => p.map(v => Math.round(v * 100) / 100)), width_m: Number($('trafficDrawWidth').value) || 7, lanes: [a, b], drawn: true});
   traffic.setNetwork(streets()); save(); note(`Road lane added (${drawn.length} drawn). Turn on Show lane system to check its arrows.`);
  }
  draft = []; showDraft(); show();
 }
 const canvas = renderer.domElement;
 let downAt = null;
 canvas.addEventListener('pointerdown', e => { if (!tool || e.button !== 0) return; downAt = [e.clientX, e.clientY]; e.stopPropagation(); }, true);
 canvas.addEventListener('pointerup', e => {
  if (!tool || e.button !== 0 || !downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5) return;
  downAt = null; const p = hit(e); if (!p) return;
  if (tool === 'draw') {
   // Snap to the end of another drawn road, so they join.
   for (const s of drawn) for (const end of [s.pts[0], s.pts.at(-1)]) if (Math.hypot(end[0] - p[0], end[2] - p[2]) < 3) { p[0] = end[0]; p[1] = end[1]; p[2] = end[2]; }
   draft.push(p); showDraft(); return;
  }
  const made = tool === 'car' ? traffic.place('car', p, $('trafficCarType').value) : traffic.place('person', p, $('trafficPersonType').value);
  note(made ? (tool === 'car' ? 'Car placed on the nearest lane.' : 'Person placed on the nearest sidewalk.') : 'Too far from any lane or sidewalk (12 m). Show the lane system to see where they are.');
  if (made && !traffic.settings.enabled) set({enabled: true});
  show(); save();
 }, true);
 canvas.addEventListener('dblclick', e => { if (tool === 'draw') { e.stopPropagation(); endDraft(true); } }, true);
 addEventListener('keydown', e => {
  if (!tool || e.target.closest?.('input,select,textarea')) return;
  if (e.key === 'Escape') { e.preventDefault(); if (tool === 'draw' && draft.length) endDraft(false); else setTool(tool); }
  if (e.key === 'Enter' && tool === 'draw') { e.preventDefault(); endDraft(true); }
 });

 // Roads of an imported scene, found from its road and street objects (ui/road-finder.js).
 function findInScene(again = false) {
  clearTimeout(finding);
  if (!canFind || !traffic.settings.find_roads) { $('trafficFindNote').textContent = canFind ? 'Off: only your drawn roads are used.' : ''; return; }
  $('trafficFindNote').textContent = 'Looking for roads\u2026';
  // a moment later, so the scene shows first
  finding = setTimeout(() => {
   const from = key; let r;
   try { r = findRoads(THREE, world?.()); } catch (e) { r = {streets: [], reason: e.message}; }
   if (from !== key) return;
   found = r.streets; traffic.setNetwork(streets()); show();
   const st = traffic.stats();
   $('trafficFindNote').textContent = found.length ? `${found.length} road piece${found.length === 1 ? '' : 's'} found in ${r.meshes} object part${r.meshes === 1 ? '' : 's'}: ${st.lanes} lanes, ${st.junctions} junction${st.junctions === 1 ? '' : 's'}${again ? ' (found again)' : ''}.` : 'No roads found: ' + r.reason + '.';
   noteSources();
  }, again ? 0 : 400);
 }
 function noteSources() {
  const parts = [auto.length && 'the generated roads', canFind && traffic.settings.find_roads && found.length && 'the roads found in the scene', drawn.length && 'your drawn roads'].filter(Boolean);
  note(parts.length ? 'Lanes come from ' + parts.join(' and ') + '.' : canFind && traffic.settings.find_roads ? 'No lanes yet: no road objects were found. Draw them along the roads (Draw lanes), or name the road objects road / street.' : 'This scene has no lanes yet: draw them along the roads (Draw lanes).');
 }
 $('trafficFind').addEventListener('change', () => { set({find_roads: $('trafficFind').checked}); if (traffic.settings.find_roads) findInScene(true); else { traffic.setNetwork(streets()); show(); findInScene(); noteSources(); } });
 $('trafficFindAgain').onclick = () => findInScene(true);
 // opts.find: an imported scene, whose roads are found from its objects.
 async function setScene(nextKey, generated = [], fallback = {}, opts = {}) {
  auto = Array.isArray(generated) ? generated : [];
  canFind = !!opts.find; found = []; clearTimeout(finding);
  if (nextKey !== key) {
   key = nextKey; drawn = []; traffic.placed = [];
   const token = loading = Symbol();
   let saved = {};
   try { if (key) saved = await (await fetch('/api/traffic/' + key)).json(); } catch (_) {}
   if (token !== loading) return;
   // A linked HTML brings its own drawn roads and options the first time.
   if (!saved.settings && fallback.settings) saved = {drawn: fallback.drawn || [], placed: fallback.placed || [], settings: fallback.settings};
   drawn = Array.isArray(saved.drawn) ? saved.drawn : [];
   traffic.placed = Array.isArray(saved.placed) ? saved.placed : [];
   traffic.setSettings(normaliseSettings({...DEFAULTS, ...(saved.settings || {})}));
  }
  traffic.setNetwork(streets()); traffic.setSettings({}); show();
  noteSources();
  if (canFind) findInScene();
 }
 async function loadFleet() { try { const f = await (await fetch('/api/traffic/fleet')).json(); if (f.cars || f.people) traffic.setFleet({cars: f.cars?.length ? f.cars : DEFAULT_FLEET.cars, people: f.people?.length ? f.people : DEFAULT_FLEET.people}); } catch (_) {} show(); }
 addEventListener('traffic-fleet-changed', loadFleet); loadFleet();
 show();
 return {
  traffic, setScene, findRoads: () => findInScene(true),
  // The chosen junction's "Now:" line follows the lights twice a second.
  tick(dt) { traffic.update(dt); if (!traffic.settings.enabled) return; const now = performance.now(); if (now - statusAt < 500) return; statusAt = now; const j = traffic.signals().find(x => x.id === $('trafficJunction').value); if (j) $('trafficNow').textContent = 'Now: ' + j.now; },
  // For the HTML export: the network and options; the viewer builds the same traffic.
  exportState() { const s = streets(); return s.length ? {streets: s, settings: {...traffic.settings}, placed: traffic.placed, fleet: traffic.fleet || null} : null; },
 };
}
