// Plants in the 3D tab, drawn as instanced fields with levels of detail (ui/foliage-field.js):
//  * a generated scene: the copies of every optimised plant (its own mesh per copy in the
//    model file) are taken out and drawn by the plant's field instead;
//  * an imported scene: the plants (and objects) placed on its plan in the Generate tab
//    (app/scene_plants.py) are added, each set down on the surface below it.
// Each field sits in the world under a hidden template (the levels and the impostor, with the
// copies in userData.rta_foliage), which the HTML export carries; the viewer rebuilds the field.
import {GLTFLoader} from './gltf-loader.js';
import {assembleTemplate, createFoliageField, templateFrom, encodeInstances, decodeInstances, defaultDistances, STRIDE} from './foliage-field.js';

export function createScenePlants(THREE, {host, scene, onChange = () => {}}) {
  const fields = [], loader = new GLTFLoader(), lods = new Map();
  let bias = 1, enabled = true, token = 0;
  try { bias = Math.max(0.25, Math.min(4, +localStorage.getItem('rta-plant-detail') || 1)); } catch { /* storage off */ }
  // The panel: what the plants cost now, a detail slider and an on/off switch to compare.
  const panel = document.createElement('section');
  panel.className = 'panel'; panel.id = 'plantsPanel'; panel.hidden = true;
  panel.innerHTML = `<div class="panel-h">Plants <span data-count></span></div><div class="panel-b">
    <p class="note" data-stats></p>
    <label class="note">Detail distance <input type="range" data-bias min="0.25" max="3" step="0.05" value="${bias}" aria-label="Detail distance: how far plants keep their full detail"> <span data-biasv>×${bias.toFixed(2)}</span></label>
    <label class="note"><input type="checkbox" data-on checked> Levels of detail, impostors and culling</label>
    <p class="note">Optimise a plant in the Generate tab (Foliage, Optimise) to give it levels of detail. Plants placed on an imported scene's plan appear here, set on the surface below them.</p></div>`;
  host?.append(panel);
  const q = s => panel.querySelector(s);
  q('[data-bias]').oninput = e => {
    bias = +e.target.value; q('[data-biasv]').textContent = '×' + bias.toFixed(2);
    try { localStorage.setItem('rta-plant-detail', String(bias)); } catch { /* storage off */ }
    for (const f of fields) f.field.setBias(bias);
  };
  q('[data-on]').onchange = e => { enabled = e.target.checked; for (const f of fields) f.field.setEnabled(enabled); };

  async function objectList() {
    const r = await fetch('/api/objects'), d = await r.json();
    if (!r.ok) throw new Error(d.detail || 'Could not read the objects.');
    return new Map(d.objects.map(o => [o.id, o]));
  }
  async function lodModel(o) {
    // the plant's LOD file, or its source model as a single level (an object never optimised)
    const key = o.id + ':' + (o.lod ? o.lod.revision : 'src:' + (o.content_revision || '0'));
    if (!lods.has(key)) lods.set(key, loader.loadAsync(o.lod ? `/api/objects/${o.id}/foliage-lod.glb?v=${o.lod.revision}` : `/api/objects/${o.id}/foliage/source.glb?v=${o.content_revision || '0'}`).then(g => {
      if (!o.lod) g.scene.traverse(n => { if (n.isMesh && /^part_\d+/.test(n.name)) n.name = 'LOD0_' + n.name; });
      return g.scene;
    }));
    return lods.get(key);
  }
  function info(o, instances) {
    // a plant is seen as far as its height says; another object (a parking lot, a park's lawn:
    // wide and flat) as far as its whole size, so a flat one is not hidden a few metres away
    const flat = !o.lod && !o.foliage, size = Math.max(o.height_m || 1, o.width_m || 0, o.depth_m || 0);
    const height = o.lod?.height || (flat ? size : o.height_m || 1);
    return {object_id: o.id, name: o.name, object_group: o.object_group || '', height, radius: o.lod?.radius || (flat ? Math.hypot(o.width_m || 1, o.depth_m || 1, o.height_m || 1) / 2 : height),
            distances: o.lod?.distances || defaultDistances(height, 1, false),
            impostor: o.lod?.impostor || null, instances: encodeInstances(instances), count: instances.length / STRIDE,
            ...(o.properties?.collider ? {collider: o.properties.collider} : {})};
  }
  function add(parent, template) {
    const field = createFoliageField(THREE, {template: templateFrom(template), instances: decodeInstances(template.userData.rta_foliage.instances), name: template.userData.rta_foliage.name, bias});
    field.setEnabled(enabled);
    template.userData.rtaFieldBuilt = true;
    // the object's collider (Object editor) goes with its copies: the walk simulation reads it here
    if (template.userData.rta_foliage.collider) template.userData.rta_collider = {...template.userData.rta_foliage.collider};
    template.add(field.group); parent.add(template);
    fields.push({field, template});
    return field;
  }
  function clear() {
    // the templates' meshes, materials and textures go with them; the loaded LOD files too
    // (a replaced world disposes what it holds, so nothing is reused after it)
    token++;
    for (const f of fields) { f.field.dispose(); f.template.removeFromParent(); release(f.template); }
    fields.length = 0; lods.clear(); refresh();
  }
  function release(root) {
    const materials = new Set();
    root.traverse(n => { n.geometry?.dispose(); for (const m of [].concat(n.material || [])) materials.add(m); });
    for (const m of materials) { for (const v of Object.values(m)) if (v?.isTexture) v.dispose(); m.dispose(); }
  }
  function refresh() {
    panel.hidden = !fields.length;
    if (!fields.length) return;
    const copies = fields.reduce((n, f) => n + f.field.count, 0);
    q('[data-count]').textContent = copies.toLocaleString('en-US');
  }
  let shown = 0;
  function stats() {
    const now = performance.now();
    if (panel.hidden || now - shown < 500) return;
    shown = now;
    let tris = 0, calls = 0, near = 0, far = 0, copies = 0;
    for (const {field} of fields) {
      const s = field.stats(); tris += s.triangles; calls += s.drawCalls; copies += s.copies;
      s.drawn.forEach((c, i) => { if (s.levels[i].impostor) far += c; else near += c; });
    }
    q('[data-stats]').textContent = `${copies.toLocaleString('en-US')} copies of ${fields.length} plant${fields.length === 1 ? '' : 's'}: ${near.toLocaleString('en-US')} as meshes, ${far.toLocaleString('en-US')} as impostors, ${(copies - near - far).toLocaleString('en-US')} out of view · ${calls} draw calls · ${Math.round(tris).toLocaleString('en-US')} triangles.`;
  }

  // A generated scene: optimised plants' copies become their field.
  async function optimiseWorld(world) {
    const mine = ++token, objects = await objectList();
    if (mine !== token) return 0;
    const copies = new Map();
    world.updateWorldMatrix(true, true);
    const inverse = new THREE.Matrix4().copy(world.matrixWorld).invert(), m = new THREE.Matrix4(), p = new THREE.Vector3(), r = new THREE.Quaternion(), s = new THREE.Vector3();
    world.traverse(node => {
      const id = node.userData?.road_object?.object_id, o = id && objects.get(id);
      if (!o || !o.foliage || !o.lod || node.userData.rta_foliage) return;
      if (!copies.has(id)) copies.set(id, []);
      copies.get(id).push(node);
    });
    let made = 0;
    for (const [id, nodes] of copies) {
      const o = objects.get(id), model = await lodModel(o);
      if (mine !== token) return made;
      const values = new Float32Array(nodes.length * STRIDE);
      nodes.forEach((node, i) => {
        m.multiplyMatrices(inverse, node.matrixWorld).decompose(p, r, s);
        values.set([p.x, p.y, p.z, 2 * Math.atan2(r.y, r.w), s.x], i * STRIDE);
      });
      const geometries = new Set();
      for (const node of nodes) { node.traverse(n => { if (n.geometry) geometries.add(n.geometry); }); node.removeFromParent(); }
      geometries.forEach(g => g.dispose());
      add(world, assembleTemplate(THREE, model.clone(), info(o, values)));
      made += nodes.length;
    }
    refresh(); onChange();
    return made;
  }

  // An imported scene: its plan's placements, set on the surface below each copy.
  async function importedScene(world, sceneId) {
    const mine = ++token;
    const r = await fetch(`/api/imported-scenes/${sceneId}/plants`), d = await r.json();
    if (!r.ok) throw new Error(d.detail || 'Could not read the scene\'s plants.');
    if (mine !== token || !d.objects?.length) { refresh(); return 0; }
    const objects = await objectList();
    const surface = await surfaceOf(world);
    let made = 0;
    for (const entry of d.objects) {
      const o = objects.get(entry.id) || {...entry};
      const model = await lodModel(o);
      if (mine !== token) return made;
      let n, values;
      if (entry.stride === 5) {
        // imported from a file: exactly where it stood there (x, y, z, turn, scale)
        n = entry.instances.length / 5; values = new Float32Array(n * STRIDE);
        for (let i = 0; i < n; i++) values.set(entry.instances.slice(i * 5, i * 5 + 5), i * STRIDE);
      } else {
        n = entry.instances.length / 4; values = new Float32Array(n * STRIDE);
        for (let i = 0; i < n; i++) {
          const x = entry.instances[i * 4], z = entry.instances[i * 4 + 1];
          values.set([x, surface(x, z), z, entry.instances[i * 4 + 2], entry.instances[i * 4 + 3]], i * STRIDE);
        }
      }
      add(world, assembleTemplate(THREE, model.clone(), info(o, values)));
      made += n;
    }
    refresh(); onChange();
    return made;
  }
  // The height of the first surface below a point, from above the scene (BVH-indexed rays).
  async function surfaceOf(world) {
    const bvh = await import('three-mesh-bvh'), meshes = [], box = new THREE.Box3();
    world.updateWorldMatrix(true, true);
    world.traverse(n => {
      if (!n.isMesh || n.isInstancedMesh || !n.visible || hiddenAbove(n, world) || !n.geometry?.attributes?.position) return;
      if (!n.geometry.boundsTree) { n.geometry.computeBoundsTree = bvh.computeBoundsTree; n.geometry.computeBoundsTree(); n.raycast = bvh.acceleratedRaycast; }
      meshes.push(n); box.expandByObject(n);
    });
    const ray = new THREE.Raycaster(); ray.firstHitOnly = true;
    const top = box.isEmpty() ? 100 : box.max.y + 5, floor = box.isEmpty() ? 0 : box.min.y;
    return (x, z) => {
      ray.set(new THREE.Vector3(x, top, z), new THREE.Vector3(0, -1, 0));
      const hit = ray.intersectObjects(meshes, false)[0];
      return hit ? hit.point.y : floor;
    };
  }
  const hiddenAbove = (n, root) => { for (let p = n; p && p !== root; p = p.parent) if (!p.visible || p.userData?.rta_foliage) return true; return false; };

  function fieldWorldBounds(f) {
    const box = new THREE.Box3();
    if (!f?.template) return box;
    const tpl = f.template, meta = tpl.userData?.rta_foliage;
    tpl.updateWorldMatrix(true, false);
    if (!meta?.instances) return box.setFromObject(tpl);
    if (!f._decoded) f._decoded = decodeInstances(meta.instances);
    const arr = f._decoded, h = Math.max(0.5, Number(meta.height) || 1), r0 = Math.max(0.4, Number(meta.radius) || h * 0.5);
    const pMin = new THREE.Vector3(), pMax = new THREE.Vector3();
    for (let i = 0; i < arr.length; i += STRIDE) {
      const sc = Math.max(0.05, arr[i + 4] || 1), rad = Math.max(r0, h * 0.45) * sc;
      pMin.set(arr[i] - rad, arr[i + 1], arr[i + 2] - rad).applyMatrix4(tpl.matrixWorld);
      pMax.set(arr[i] + rad, arr[i + 1] + h * sc, arr[i + 2] + rad).applyMatrix4(tpl.matrixWorld);
      box.expandByPoint(pMin);
      box.expandByPoint(pMax);
    }
    return box;
  }

  function pick(ray) {
    if (!ray || !fields.length) return null;
    const rc = new THREE.Raycaster();
    rc.ray.copy(ray);
    let best = null;
    for (const f of fields) {
      const tpl = f.template;
      if (!tpl?.visible) continue;
      const meta = tpl.userData?.rta_foliage;
      if (!meta?.object_id || !meta.instances) continue;
      const grp = f.field?.group;
      if (!grp?.visible) continue;
      grp.updateWorldMatrix(true, true);
      // Raycast actual 3D InstancedMesh geometry (skip flat billboard impostor planes)
      // (the field's meshes turn their own raycast off so a scene-wide ray skips them: the instanced
      // test is called here, on a click, against the copies drawn now)
      const targets = [];let farCopies = false;
      grp.traverse(o => {
        if (!o.isMesh || !o.visible || o.count === 0) return;
        if (o.geometry?.type === 'PlaneGeometry') { farCopies = true; return; }
        targets.push(o);
      });
      if (targets.length) {
        const hits = [];
        for (const o of targets) (o.isInstancedMesh ? THREE.InstancedMesh : THREE.Mesh).prototype.raycast.call(o, rc, hits);
        hits.sort((a, b) => a.distance - b.distance);
        if (hits.length) {
          const h0 = hits[0];
          if (!best || h0.distance < best.distance) {
            best = {
              entry: f,
              object_id: meta.object_id,
              name: meta.name || 'Foliage',
              count: f.field.count || 1,
              distance: h0.distance,
              center: h0.point.clone(),
              radius: Math.max(0.4, Number(meta.radius) || 1),
              height: Math.max(0.5, Number(meta.height) || 1),
            };
          }
          continue;
        }
        // nothing near was hit: between the copies, nothing; far copies (billboards) by the sphere below
        if (!farCopies) continue;
      }
      // Fallback for far billboard-only fields: tight trunk/canopy sphere
      if (!f._decoded) f._decoded = decodeInstances(meta.instances);
      const arr = f._decoded, h = Math.max(0.5, Number(meta.height) || 1), r0 = Math.max(0.25, Math.min(Number(meta.radius) || h * 0.25, h * 0.25));
      const sphere = new THREE.Sphere(), hit = new THREE.Vector3(), mat = new THREE.Matrix4();
      tpl.updateWorldMatrix(true, false);
      mat.copy(tpl.matrixWorld);
      for (let i = 0; i < arr.length; i += STRIDE) {
        const sc = Math.max(0.05, arr[i + 4] || 1);
        sphere.center.set(arr[i], arr[i + 1] + h * 0.5 * sc, arr[i + 2]).applyMatrix4(mat);
        sphere.radius = r0 * sc;
        if (ray.intersectSphere(sphere, hit)) {
          const dist = ray.origin.distanceTo(hit);
          if (!best || dist < best.distance) {
            best = {
              entry: f,
              object_id: meta.object_id,
              name: meta.name || 'Foliage',
              count: f.field.count || (arr.length / STRIDE),
              distance: dist,
              center: sphere.center.clone(),
              radius: sphere.radius,
              height: h * sc,
            };
          }
        }
      }
    }
    if (best) best.bounds = fieldWorldBounds(best.entry);
    return best;
  }

  function fieldByObjectId(oid) {
    return fields.find(f => f.template?.userData?.rta_foliage?.object_id === oid) || null;
  }

  function applyMaterialOverride(oid, override) {
    const ov = override && typeof override === 'object' ? override : null;
    const on = !!ov?.enabled;
    for (const f of fields) {
      if (oid && f.template?.userData?.rta_foliage?.object_id !== oid) continue;
      f.template.traverse(n => {
        if (!n.isMesh && !n.isInstancedMesh) return;
        for (const m of [].concat(n.material || [])) {
          if (!m || m.userData?.impostor) continue;
          if (!m.userData._folBaseMat) {
            m.userData._folBaseMat = {
              roughness: m.roughness,
              metalness: m.metalness,
              specularIntensity: m.specularIntensity,
            };
          }
          const base = m.userData._folBaseMat;
          if ('roughness' in m) {
            m.roughness = (on && ov.roughness?.enabled && Number.isFinite(Number(ov.roughness.value)))
              ? Number(ov.roughness.value) : base.roughness;
          }
          if ('metalness' in m) {
            m.metalness = (on && ov.metalness?.enabled && Number.isFinite(Number(ov.metalness.value)))
              ? Number(ov.metalness.value) : base.metalness;
          }
          if ('specularIntensity' in m) {
            m.specularIntensity = (on && ov.specular?.enabled && Number.isFinite(Number(ov.specular.value)))
              ? Number(ov.specular.value) : base.specularIntensity;
          }
          m.needsUpdate = true;
        }
      });
    }
  }

  function setObjectVisibility(oid, visible) {
    const vis = !!visible;
    let changed = 0;
    for (const f of fields) {
      if (f.template?.userData?.rta_foliage?.object_id === oid) {
        f.template.visible = vis;
        if (f.field?.group) f.field.group.visible = vis;
        changed++;
      }
    }
    return changed;
  }

  function setAllVisibility(visible) {
    const vis = !!visible;
    for (const f of fields) {
      if (f.template) f.template.visible = vis;
      if (f.field?.group) f.field.group.visible = vis;
    }
    return fields.length;
  }

  return {
    optimiseWorld, importedScene, clear, pick, fieldByObjectId, fieldWorldBounds, applyMaterialOverride,
    setObjectVisibility, setAllVisibility,
    update(camera, moving = false) {
      // a field whose world was replaced (another scene opened) goes with it
      for (let i = fields.length - 1; i >= 0; i--) {
        let p = fields[i].template; while (p && p !== scene) p = p.parent;
        if (!p) { fields[i].field.dispose(); fields.splice(i, 1); lods.clear(); refresh(); }
      }
      for (const f of fields) {
        if (f.template && !f.template.visible) continue;
        f.field.update(camera, moving);
      }
      stats();
    },
    get fields() { return fields.map(f => f.field); },
    get count() { return fields.reduce((n, f) => n + f.field.count, 0); },
  };
}
