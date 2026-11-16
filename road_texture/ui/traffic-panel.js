// The 3D tab's Traffic section: switch traffic on, set how many cars and people, their speed,
// the light timing and each junction's lights, show the lane system as glowing arrows, place
// cars and people by hand, and draw lanes on roads that have none (imported scenes, linked
// HTML). Settings, drawn lanes and placed cars/people are kept per scene on the server.
import {createTraffic, DEFAULTS, DEFAULT_FLEET, CAR_TYPES, PEOPLE_TYPES} from './traffic.js';

const FIELD = 'style="justify-self:start;accent-color:var(--blue)"';
const html = `<div class="panel-h">Traffic <small id="trafficStats"></small></div><div class="panel-b">
 <div class="field"><label for="trafficOn">Traffic running</label><input type="checkbox" id="trafficOn" ${FIELD}></div>
 <div class="field"><label for="trafficLanes">Show lane system</label><input type="checkbox" id="trafficLanes" ${FIELD} title="Glowing arrows: how and which way the cars drive. Cyan along a street, pink against it; at junctions yellow left turns, green right turns."></div>
 <div class="field"><label for="trafficCars">Cars <span id="trafficCarsVal" class="mono" style="color:var(--faint)"></span></label><input type="range" id="trafficCars" min="0" max="300" step="1"></div>
 <div class="field"><label for="trafficPeople">People <span id="trafficPeopleVal" class="mono" style="color:var(--faint)"></span></label><input type="range" id="trafficPeople" min="0" max="400" step="1"></div>
 <div class="field"><label for="trafficSpeed">Speed limit <span id="trafficSpeedVal" class="mono" style="color:var(--faint)"></span></label><input type="range" id="trafficSpeed" min="10" max="120" step="5"></div>
 <div class="field"><label for="trafficSim">Simulation speed <span id="trafficSimVal" class="mono" style="color:var(--faint)"></span></label><input type="range" id="trafficSim" min="0" max="4" step="0.25"></div>
 <details><summary>Traffic lights</summary>
  <div class="field"><label for="trafficSignals">Lights at junctions</label><input type="checkbox" id="trafficSignals" ${FIELD}></div>
  <div class="field"><label for="trafficGreen">Green (s)</label><input type="number" id="trafficGreen" min="3" max="120" step="1"></div>
  <div class="field"><label for="trafficYellow">Yellow (s)</label><input type="number" id="trafficYellow" min="1" max="10" step="0.5"></div>
  <div class="field"><label for="trafficAllRed">All red (s)</label><input type="number" id="trafficAllRed" min="0" max="10" step="0.5"></div>
  <div class="field"><label for="trafficJunction">Junction</label><select id="trafficJunction"></select></div>
  <div class="field"><label for="trafficMode">Its lights</label><select id="trafficMode">
   <option value="auto">Automatic cycle</option><option value="A">Hold green for direction A</option><option value="B">Hold green for direction B</option>
   <option value="red">All red</option><option value="flash">Flashing yellow</option><option value="off">Lights off (give way)</option></select></div>
  <div class="btn-row"><button class="btn secondary" id="trafficFrameJunction">Frame junction</button><button class="btn secondary" id="trafficAllAuto">All automatic</button></div>
 </details>
 <details><summary>Place by hand</summary>
  <div class="field"><label for="trafficCarType">Car</label><select id="trafficCarType"></select></div>
  <div class="field"><label for="trafficPersonType">Person</label><select id="trafficPersonType"></select></div>
  <div class="btn-row"><button class="btn secondary" id="trafficPlaceCar" aria-pressed="false">Place car</button><button class="btn secondary" id="trafficPlacePerson" aria-pressed="false">Place person</button></div>
  <button class="btn secondary" id="trafficClearPlaced">Remove placed</button>
 </details>
 <details><summary>Draw lanes</summary>
  <div class="field"><label for="trafficDrawLanes">Lanes</label><select id="trafficDrawLanes"><option value="1,1">1 each way</option><option value="2,2">2 each way</option><option value="1,0">One way, 1 lane</option><option value="2,0">One way, 2 lanes</option></select></div>
  <div class="field"><label for="trafficDrawWidth">Road width (m)</label><input type="number" id="trafficDrawWidth" min="3" max="40" step="0.5" value="7"></div>
  <div class="btn-row"><button class="btn secondary" id="trafficDraw" aria-pressed="false">Draw a road lane</button><button class="btn secondary" id="trafficDrawUndo">Remove last</button></div>
  <div class="note">Click along the middle of a road, double-click or press Enter to finish (Esc cancels). Ends within 3 m of another drawn road join it, and three or more roads meeting make a junction with lights.</div>
 </details>
 <div class="note" id="trafficNote">Generated roads get lanes, junctions and lights automatically. In imported or linked HTML scenes, draw the lanes along the roads.</div>
</div>`;

export function createTrafficPanel({THREE, scene, camera, renderer, controls, world, sceneKey, host}) {
 const section = document.createElement('section'); section.className = 'panel'; section.id = 'trafficPanel'; section.innerHTML = html;
 host.append(section);
 const $ = id => section.querySelector('#' + id);
 const traffic = createTraffic(THREE, {scene, settings: {...DEFAULTS}, fleet: DEFAULT_FLEET});
 let auto = [], drawn = [], key = null, tool = null, draft = [], draftLine = null, saveTimer = null, loading = null;
 $('trafficCarType').append(...CAR_TYPES.map(t => new Option(t.name, t.id)));
 $('trafficPersonType').append(...PEOPLE_TYPES.map(t => new Option(t.name, t.id)));
 const note = text => { $('trafficNote').textContent = text; };
 const streets = () => [...auto, ...drawn];
 function show() {
  const s = traffic.settings, st = traffic.stats();
  $('trafficOn').checked = !!s.enabled; $('trafficLanes').checked = !!s.show_lanes; $('trafficSignals').checked = !!s.signals;
  for (const [id, k, f] of [['trafficCars', 'cars', v => v], ['trafficPeople', 'people', v => v], ['trafficSpeed', 'speed_kmh', v => v + ' km/h'], ['trafficSim', 'sim_speed', v => v + '×']]) { $(id).value = s[k]; $(id + 'Val').textContent = f(s[k]); }
  $('trafficGreen').value = s.green_s; $('trafficYellow').value = s.yellow_s; $('trafficAllRed').value = s.allred_s;
  const junctions = traffic.signals(), current = $('trafficJunction').value;
  $('trafficJunction').replaceChildren(...junctions.map((j, i) => new Option(`Junction ${i + 1} · ${j.approaches} roads${j.mode !== 'auto' ? ' · ' + j.mode : ''}`, j.id)));
  if (junctions.some(j => j.id === current)) $('trafficJunction').value = current;
  $('trafficMode').value = s.signal_modes?.[$('trafficJunction').value] || 'auto';
  for (const id of ['trafficJunction', 'trafficMode', 'trafficFrameJunction', 'trafficAllAuto']) $(id).disabled = !junctions.length;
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
 bind('trafficOn', 'enabled', Boolean); bind('trafficLanes', 'show_lanes', Boolean); bind('trafficSignals', 'signals', Boolean);
 bind('trafficCars', 'cars'); bind('trafficPeople', 'people'); bind('trafficSpeed', 'speed_kmh'); bind('trafficSim', 'sim_speed');
 bind('trafficGreen', 'green_s'); bind('trafficYellow', 'yellow_s'); bind('trafficAllRed', 'allred_s');
 $('trafficJunction').onchange = show;
 $('trafficMode').onchange = () => { const id = $('trafficJunction').value; if (id) set({signal_modes: {...traffic.settings.signal_modes, [id]: $('trafficMode').value}}); };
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

 async function setScene(nextKey, generated = [], fallback = {}) {
  auto = Array.isArray(generated) ? generated : [];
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
   traffic.setSettings({...DEFAULTS, ...(saved.settings || {})});
  }
  traffic.setNetwork(streets()); traffic.setSettings({}); show();
  note(streets().length ? (auto.length ? 'Lanes come from the generated roads' + (drawn.length ? ' and your drawn roads.' : '.') : 'Lanes come from your drawn roads.') : 'This scene has no lanes yet: draw them along the roads (Draw lanes).');
 }
 async function loadFleet() { try { const f = await (await fetch('/api/traffic/fleet')).json(); if (f.cars || f.people) traffic.setFleet({cars: f.cars?.length ? f.cars : DEFAULT_FLEET.cars, people: f.people?.length ? f.people : DEFAULT_FLEET.people}); } catch (_) {} show(); }
 addEventListener('traffic-fleet-changed', loadFleet); loadFleet();
 show();
 return {
  traffic, setScene,
  tick(dt) { traffic.update(dt); if (traffic.settings.enabled && Math.random() < .02) $('trafficStats').textContent = (s => `${s.lanes} lanes · ${s.junctions} junctions · ${s.cars} cars · ${s.people} people`)(traffic.stats()); },
  // For the HTML export: the network and options; the viewer builds the same traffic.
  exportState() { const s = streets(); return s.length ? {streets: s, settings: {...traffic.settings}, placed: traffic.placed, fleet: traffic.fleet || null} : null; },
 };
}
