// Dynamic creation > Assets > Cars & people: the low-poly cars and people the traffic system uses.
// Tick the models to include; the 3D tab's Traffic section runs them (and places them by hand).
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {CAR_TYPES, PEOPLE_TYPES, DEFAULT_FLEET, carGeometry, personGeometry} from './traffic.js';

export async function openTrafficFleet(kind = 'cars') {
 let fleet = {...DEFAULT_FLEET};
 try { const saved = await (await fetch('/api/traffic/fleet')).json(); fleet = {cars: saved.cars?.length ? saved.cars : DEFAULT_FLEET.cars, people: saved.people?.length ? saved.people : DEFAULT_FLEET.people}; } catch (_) {}
 const dialog = document.createElement('dialog'); dialog.className = 'studio-dialog'; dialog.style.width = 'min(1100px,94vw)';
 dialog.innerHTML = `<header><h2>Cars &amp; people for traffic</h2><button data-close aria-label="Close">×</button></header>
  <div class="studio-body"><section class="studio-controls">
   <div class="studio-actions"><button data-tab="cars">Cars</button><button data-tab="people">People</button></div>
   <div data-list class="studio-list"></div>
   <p class="hint">Ticked models drive and walk when traffic runs. Turn traffic on, set how many and place them by hand in the 3D tab's Traffic section. Each car or person gets one of its model's colours.</p>
   <button data-save class="primary">Save</button><p data-status role="status"></p>
  </section><section class="studio-view"><div data-viewport class="studio-canvas" aria-label="Model preview"></div></section></div>`;
 document.body.append(dialog); dialog.showModal();
 const $ = s => dialog.querySelector(s);
 const renderer = new THREE.WebGLRenderer({antialias: true}), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(35, 1, .1, 200);
 scene.background = new THREE.Color('#1c2a33'); scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 2)); const sun = new THREE.DirectionalLight(0xffffff, 2.5); sun.position.set(6, 10, 4); scene.add(sun);
 const ground = new THREE.Mesh(new THREE.CircleGeometry(8, 48), new THREE.MeshStandardMaterial({color: '#39434c'})); ground.rotation.x = -Math.PI / 2; scene.add(ground);
 const host = $('[data-viewport]'); host.append(renderer.domElement);
 const controls = new OrbitControls(camera, renderer.domElement); controls.autoRotate = true; controls.autoRotateSpeed = 1.5;
 const resize = new ResizeObserver(() => { if (!host.clientWidth || !host.clientHeight) return; renderer.setSize(host.clientWidth, host.clientHeight); camera.aspect = host.clientWidth / host.clientHeight; camera.updateProjectionMatrix(); }); resize.observe(host);
 renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });
 let shown = null;
 function preview(type, list, geometryOf) {
  if (shown) { scene.remove(shown); shown.traverse(n => { n.geometry?.dispose(); n.material?.dispose?.(); }); }
  shown = new THREE.Group();
  const mat = c => new THREE.MeshStandardMaterial({vertexColors: true, roughness: .55, metalness: .15, color: c});
  // The model in each of its colours, side by side.
  type.colours.forEach((c, i) => { const m = new THREE.Mesh(geometryOf(THREE, type.id), mat(c)); const gap = kind === 'cars' ? type.width + .8 : .9; m.position.x = (i - (type.colours.length - 1) / 2) * gap; shown.add(m); });
  scene.add(shown);
  const box = new THREE.Box3().setFromObject(shown), c = box.getCenter(new THREE.Vector3()), r = box.getSize(new THREE.Vector3()).length();
  controls.target.copy(c); camera.position.copy(c).add(new THREE.Vector3(r * .9, r * .55, r * .9)); controls.update();
 }
 function render() {
  const types = kind === 'cars' ? CAR_TYPES : PEOPLE_TYPES, chosen = new Set(fleet[kind]), list = $('[data-list]');
  for (const b of dialog.querySelectorAll('[data-tab]')) b.setAttribute('aria-pressed', String(b.dataset.tab === kind));
  list.replaceChildren();
  for (const t of types) {
   const row = document.createElement('label'), box = document.createElement('input'), name = document.createElement('button');
   row.style.cssText = 'display:flex;gap:8px;align-items:center'; box.type = 'checkbox'; box.checked = chosen.has(t.id);
   box.onchange = () => { if (box.checked) chosen.add(t.id); else chosen.delete(t.id); fleet[kind] = types.filter(x => chosen.has(x.id)).map(x => x.id); };
   name.type = 'button'; name.textContent = t.name + (kind === 'cars' ? ` · ${t.length} m` : ''); name.onclick = () => preview(t, types, kind === 'cars' ? carGeometry : personGeometry);
   row.append(box, name); list.append(row);
  }
  preview(types[0], types, kind === 'cars' ? carGeometry : personGeometry);
 }
 for (const b of dialog.querySelectorAll('[data-tab]')) b.onclick = () => { kind = b.dataset.tab; render(); };
 $('[data-save]').onclick = async () => {
  if (!fleet.cars.length || !fleet.people.length) { $('[data-status]').textContent = 'Keep at least one car and one person model.'; return; }
  const r = await fetch('/api/traffic/fleet', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(fleet)});
  $('[data-status]').textContent = r.ok ? 'Saved. The 3D tab’s traffic uses these models.' : 'Could not save.';
  if (r.ok) dispatchEvent(new Event('traffic-fleet-changed'));
 };
 const close = () => { renderer.setAnimationLoop(null); resize.disconnect(); controls.dispose(); renderer.dispose(); renderer.forceContextLoss(); dialog.close(); dialog.remove(); };
 $('[data-close]').onclick = close; dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
 render();
}
