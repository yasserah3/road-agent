// Plants drawn the way game engines keep forests fast (no Nanite in WebGL, so the same goal by
// the classic means):
//  * GPU instancing: every copy of a plant level is one draw call per material part, however many
//    copies there are (the old way drew each copy as its own mesh: one draw call per copy).
//  * Levels of detail: the full plant near the camera, simplified meshes further out
//    (ui/foliage-lod.js builds them with meshoptimizer), and beyond those an impostor: one
//    camera-facing card showing the plant pre-rendered from 8 directions at 2 heights, the two
//    nearest views blended, so a whole far forest is a few thousand triangles.
//  * Culling: copies sit in a grid of cells; cells outside the view are skipped, and the level
//    of every copy is chosen again only when the camera moves.
// One module for the 3D tab, the import preview and the exported HTML viewer (web-export.js
// embeds it). It never imports three: the caller passes it in.

export const FOLIAGE_VERSION = 1;

// How far each level reaches, in metres, from the plant's height: the full plant to 8 heights,
// the simplified ones to 20 and 45, the impostor to 250 heights (at least 1.5 km), then nothing.
export function defaultDistances(height, levels = 3, impostor = true) {
  const h = Math.max(0.5, Number(height) || 1), steps = [8, 20, 45, 90];
  const ends = Array.from({length: levels}, (_, i) => Math.round(h * steps[Math.min(i, steps.length - 1)] * 10) / 10);
  if (impostor) ends.push(Math.max(1500, Math.round(h * 250)));
  return ends;
}

// Copies: x, y, z, turn about the up axis (radians), scale; five floats each.
export const STRIDE = 5;
export function encodeInstances(values) {
  const bytes = new Uint8Array(Float32Array.from(values).buffer);
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(text);
}
export function decodeInstances(text) {
  const raw = atob(String(text || '')), bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return new Float32Array(bytes.buffer, 0, Math.floor(bytes.length / 4));
}

// A template: a hidden group holding the plant's levels ("LOD0", "LOD1", ... groups of meshes)
// and its "Impostor" card, with its settings in userData.rta_foliage. It travels in the exported
// scene as ordinary meshes, so the viewer rebuilds the same field from it.
export function templateFrom(node) {
  const info = node.userData?.rta_foliage || {}, levels = [];
  let impostor = null;
  for (const child of node.children) {
    const level = /^LOD(\d+)$/.exec(child.name);
    if (level) {
      const parts = [];
      child.traverse(n => { if (n.isMesh && n.geometry?.attributes?.position) parts.push({geometry: n.geometry, material: n.material, matrix: localMatrix(n, child)}); });
      if (parts.length) levels[+level[1]] = parts;
    } else if (child.name === 'Impostor' && child.isMesh && info.impostor) impostor = {...info.impostor, material: child.material};
  }
  return {name: info.name || node.name, levels: levels.filter(Boolean), impostor, distances: info.distances || [], height: info.height || 1, radius: info.radius || 1};
}
function localMatrix(mesh, root) {
  // a mesh's transform inside its level group (the GLB writes parts at the origin; kept general)
  const m = mesh.matrix.clone();
  for (let p = mesh.parent; p && p !== root; p = p.parent) m.premultiply(p.matrix);
  return m;
}

function levelTriangles(parts) {
  return parts.reduce((sum, p) => sum + (p.geometry.index ? p.geometry.index.count : p.geometry.attributes.position.count) / 3, 0);
}

// The impostor's material: the card turns to the camera and shows the two nearest baked views.
export function impostorMaterial(THREE, source, imp) {
  const map = source?.map || null;
  const material = new THREE.MeshLambertMaterial({map, color: 0xffffff, alphaTest: imp.alphaTest ?? 0.4, side: THREE.DoubleSide});
  material.name = 'Plant impostor';
  const elev = [0, 0, 0, 0];
  (imp.elevations || [0]).slice(0, 4).forEach((e, i) => { elev[i] = e; });
  const uniforms = {
    impCenter: {value: new THREE.Vector3().fromArray(imp.center || [0, 1, 0])},
    impRadius: {value: imp.radius || 1},
    impGrid: {value: new THREE.Vector4(imp.frames || 8, Math.min(4, (imp.elevations || [0]).length), imp.cols || 4, imp.rows || 4)},
    impElev: {value: elev},
  };
  material.userData.impostor = uniforms;
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
uniform vec3 impCenter; uniform float impRadius; uniform vec4 impGrid; uniform float impElev[4];
varying vec2 vImpA; varying vec2 vImpB; varying float vImpT;
vec2 impCell(float index, vec2 at) {
  float c = mod(index, impGrid.z), r = floor(index / impGrid.z);
  return vec2((c + at.x) / impGrid.z, (r + 1.0 - at.y) / impGrid.w);
}`)
      .replace('#include <beginnormal_vertex>', `
#ifdef USE_INSTANCING
  mat4 impModel = modelMatrix * instanceMatrix;
#else
  mat4 impModel = modelMatrix;
#endif
  vec3 impDir = (inverse(impModel) * vec4(cameraPosition, 1.0)).xyz - impCenter;
  float impLen = length(impDir);
  impDir = impLen > 1e-5 ? impDir / impLen : vec3(0.0, 0.0, 1.0);
  vec3 impRight = cross(vec3(0.0, 1.0, 0.0), impDir);
  impRight = length(impRight) > 1e-4 ? normalize(impRight) : vec3(1.0, 0.0, 0.0);
  vec3 impUp = cross(impDir, impRight);
  float impF = impGrid.x;
  float impFa = mod(atan(impDir.x, impDir.z) / 6.28318530718 * impF + impF, impF);
  float impA0 = floor(impFa);
  vImpT = impFa - impA0;
  float impA1 = mod(impA0 + 1.0, impF);
  float impEl = asin(clamp(impDir.y, -1.0, 1.0)), impE = 0.0, impBest = 1e9;
  for (int i = 0; i < 4; i++) {
    if (float(i) >= impGrid.y) break;
    float d = abs(impElev[i] - impEl);
    if (d < impBest) { impBest = d; impE = float(i); }
  }
  vImpA = impCell(impE * impF + impA0, uv);
  vImpB = impCell(impE * impF + impA1, uv);
  vec3 objectNormal = normalize(mix(impDir, vec3(0.0, 1.0, 0.0), 0.55));
#ifdef USE_TANGENT
  vec3 objectTangent = impRight;
#endif`)
      .replace('#include <begin_vertex>', 'vec3 transformed = impCenter + (impRight * position.x + impUp * position.y) * (2.0 * impRadius);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vImpA; varying vec2 vImpB; varying float vImpT;')
      .replace('#include <map_fragment>', `#ifdef USE_MAP
  // a card lit as one surface looks brighter than the crown it stands for (its leaves shade
  // each other): darkened to match the meshes it follows
  diffuseColor *= mix(texture2D(map, vImpA), texture2D(map, vImpB), vImpT) * vec4(vec3(0.72), 1.0);
#endif`);
  };
  material.customProgramCacheKey = () => 'rta-plant-impostor-' + FOLIAGE_VERSION;
  return material;
}

// The field: every copy of one plant, as instanced levels. instances: Float32Array, STRIDE each.
export function createFoliageField(THREE, {template, instances, name = 'Plants', castShadow = true, bias = 1}) {
  const group = new THREE.Group();
  group.name = 'Plants · ' + name + ' (instanced)';
  group.userData.rta_runtime = true;          // rebuilt from the template: never exported
  const n = Math.floor(instances.length / STRIDE), matrices = new Float32Array(n * 16), positions = new Float32Array(n * 3);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  let maxScale = 0;
  for (let i = 0; i < n; i++) {
    const o = i * STRIDE, k = instances[o + 4] || 1;
    p.set(instances[o], instances[o + 1], instances[o + 2]); q.setFromAxisAngle(up, instances[o + 3]); s.setScalar(k);
    m.compose(p, q, s).toArray(matrices, i * 16); p.toArray(positions, i * 3); maxScale = Math.max(maxScale, Math.abs(k));
  }
  const radius = Math.max(0.25, (template.radius || 1) * (maxScale || 1));
  // The field's bounds, set once: three never re-measures them (the counts change every move).
  const box = new THREE.Box3();
  for (let i = 0; i < n; i++) box.expandByPoint(p.fromArray(positions, i * 3));
  if (n) { box.min.subScalar(radius); box.max.addScalar(radius); box.max.y += radius; }
  const sphere = box.isEmpty() ? new THREE.Sphere() : box.getBoundingSphere(new THREE.Sphere());

  // Levels: one matrix buffer per level, shared by that level's parts.
  const levels = template.levels.map((parts, li) => {
    const attribute = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, n) * 16), 16);
    attribute.setUsage(THREE.DynamicDrawUsage);
    const meshes = parts.map(part => {
      let geometry = part.geometry;
      if (part.matrix && !part.matrix.equals(new THREE.Matrix4())) { geometry = geometry.clone(); geometry.applyMatrix4(part.matrix); }
      const mesh = new THREE.InstancedMesh(geometry, part.material, Math.max(1, n));
      mesh.instanceMatrix = attribute; mesh.count = 0; mesh.frustumCulled = false;
      mesh.castShadow = castShadow; mesh.receiveShadow = true; mesh.name = `${name} · LOD${li}`;
      mesh.boundingBox = box.clone(); mesh.boundingSphere = sphere.clone(); mesh.userData.plantLevel = li;
      mesh.raycast = () => {};     // not picked: a click would test every copy
      if (geometry !== part.geometry) mesh.userData.ownGeometry = true;
      group.add(mesh);
      return mesh;
    });
    return {attribute, meshes, count: 0, triangles: levelTriangles(parts)};
  });
  let impostor = null;
  if (template.impostor) {
    const attribute = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, n) * 16), 16);
    attribute.setUsage(THREE.DynamicDrawUsage);
    const material = impostorMaterial(THREE, template.impostor.material, template.impostor);
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, Math.max(1, n));
    mesh.instanceMatrix = attribute; mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = true;
    mesh.raycast = () => {};
    mesh.name = name + ' · impostor'; mesh.boundingBox = box.clone(); mesh.boundingSphere = sphere.clone(); mesh.userData.plantLevel = levels.length;
    group.add(mesh);
    impostor = {attribute, meshes: [mesh], count: 0, triangles: 2, material};
  }
  const buckets = impostor ? [...levels, impostor] : levels;

  // Cells of the ground grid, a few plants wide.
  const cellSize = Math.max(8, radius * 6), cells = new Map();
  for (let i = 0; i < n; i++) {
    const key = Math.floor(positions[i * 3] / cellSize) + ',' + Math.floor(positions[i * 3 + 2] / cellSize);
    let c = cells.get(key);
    if (!c) cells.set(key, c = {ids: [], box: new THREE.Box3()});
    c.ids.push(i); c.box.expandByPoint(p.fromArray(positions, i * 3));
  }
  const cellList = [...cells.values()].map(c => {
    c.box.min.subScalar(radius); c.box.max.addScalar(radius); c.box.max.y += radius;
    const sph = c.box.getBoundingSphere(new THREE.Sphere());
    return {ids: Uint32Array.from(c.ids), center: sph.center, radius: sph.radius};
  });

  let ends = (template.distances?.length ? template.distances : defaultDistances(template.height, levels.length, !!impostor)).slice(0, buckets.length);
  while (ends.length < buckets.length) ends.push((ends.at(-1) || 50) * 2);
  let scaled = ends.map(d => d * bias), enabled = true, dirty = true, frozen = false;
  const last = new Float64Array(32), frustum = new THREE.Frustum(), screen = new THREE.Matrix4(), local = new THREE.Matrix4(), eye = new THREE.Vector3();
  const levelOf = d => { for (let i = 0; i < scaled.length; i++) if (d < scaled[i]) return i; return -1; };

  function write(bucket, i) {
    bucket.attribute.array.set(matrices.subarray(i * 16, i * 16 + 16), bucket.count * 16);
    bucket.count++;
  }
  function moved(camera) {
    const a = camera.matrixWorld.elements, b = camera.projectionMatrix.elements, g = group.matrixWorld.elements;
    let changed = dirty;
    for (let i = 0; i < 16; i++) {
      const v = a[i] + g[i] * 0.37;
      if (Math.abs(last[i] - v) > 1e-5) { last[i] = v; changed = true; }
      if (Math.abs(last[16 + i] - b[i]) > 1e-7) { last[16 + i] = b[i]; changed = true; }
    }
    return changed;
  }
  // moving: the view moves and this runs every other frame, so the view test keeps a wider margin
  function update(camera, moving = false) {
    if (!camera || frozen) return false;
    camera.updateMatrixWorld(); group.updateWorldMatrix(true, false);
    if (!moved(camera)) return false;
    dirty = false;
    for (const b of buckets) b.count = 0;
    if (!enabled) {
      // optimisation off: every copy at full detail, nothing culled (to compare)
      for (let i = 0; i < n; i++) write(buckets[0], i);
    } else {
      local.copy(group.matrixWorld).invert();
      eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(local);
      screen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(group.matrixWorld);
      frustum.setFromProjectionMatrix(screen);
      const near = scaled[0];
      for (const c of cellList) {
        const d = c.center.distanceTo(eye), lo = Math.max(0, d - c.radius), hi = d + c.radius;
        if (lo >= scaled.at(-1)) continue;
        // near cells stay in, seen or not: their shadows fall into the view
        if (lo > near && !frustum.intersectsSphere({center: c.center, radius: c.radius + (moving ? d * 0.15 : 0)})) continue;
        const a = levelOf(lo), b = levelOf(hi);
        if (a === b && a >= 0) { for (const i of c.ids) write(buckets[a], i); continue; }
        for (const i of c.ids) {
          const dx = positions[i * 3] - eye.x, dy = positions[i * 3 + 1] - eye.y, dz = positions[i * 3 + 2] - eye.z;
          const l = levelOf(Math.sqrt(dx * dx + dy * dy + dz * dz));
          if (l >= 0) write(buckets[l], i);
        }
      }
    }
    for (const b of buckets) {
      b.attribute.clearUpdateRanges?.();
      if (b.count) { b.attribute.addUpdateRange?.(0, b.count * 16); b.attribute.needsUpdate = true; }
      for (const mesh of b.meshes) { mesh.count = b.count; mesh.visible = b.count > 0; }
    }
    return true;
  }
  return {
    group, count: n, radius, bounds: box,
    get distances() { return ends.slice(); },
    setDistances(next) { ends = next.slice(0, buckets.length); while (ends.length < buckets.length) ends.push((ends.at(-1) || 50) * 2); scaled = ends.map(d => d * bias); dirty = true; },
    setBias(value) { bias = Math.max(0.05, Number(value) || 1); scaled = ends.map(d => d * bias); dirty = true; },
    setEnabled(value) { enabled = !!value; dirty = true; },
    get enabled() { return enabled; },
    freeze(value) { frozen = !!value; },
    invalidate() { dirty = true; },
    update,
    stats() {
      const drawn = buckets.map(b => b.count), calls = buckets.reduce((sum, b) => sum + (b.count ? b.meshes.length : 0), 0);
      return {copies: n, drawn, triangles: buckets.reduce((sum, b) => sum + b.count * b.triangles, 0), drawCalls: calls,
              levels: buckets.map((b, i) => ({triangles: b.triangles, impostor: b === impostor, end: ends[i]}))};
    },
    dispose() {
      for (const b of buckets) for (const mesh of b.meshes) { if (mesh.userData.ownGeometry || b === impostor) mesh.geometry.dispose(); mesh.dispose?.(); }
      impostor?.material.dispose();
      group.removeFromParent();
    },
  };
}

// Every template under root: its field, built once; update() each frame with the camera.
export function createFoliageFields(THREE, root, options = {}) {
  const fields = [];
  root.traverse(node => {
    const info = node.userData?.rta_foliage;
    if (!info || node.userData.rta_runtime || node.userData.rtaFieldBuilt) return;
    const template = templateFrom(node);
    if (!template.levels.length) return;
    const field = createFoliageField(THREE, {template, instances: decodeInstances(info.instances), name: template.name, ...options});
    node.userData.rtaFieldBuilt = true;
    node.add(field.group);
    fields.push(field);
  });
  return {
    fields,
    update(camera) { let changed = false; for (const f of fields) changed = f.update(camera) || changed; return changed; },
    setBias(v) { for (const f of fields) f.setBias(v); },
    stats() { return fields.reduce((t, f) => { const s = f.stats(); t.copies += s.copies; t.triangles += s.triangles; t.drawCalls += s.drawCalls; return t; }, {copies: 0, triangles: 0, drawCalls: 0}); },
    dispose() { for (const f of fields) f.dispose(); fields.length = 0; root.traverse(n => { delete n.userData.rtaFieldBuilt; }); },
  };
}

// A template node from the plant's LOD file (app/foliage_lod.py writes meshes named
// "LOD<level>_part_<part>" and "Impostor"), hidden, with its settings: what the 3D tab adds to
// the world for each plant, and what the HTML export carries.
export function assembleTemplate(THREE, root, info) {
  const node = new THREE.Group(), groups = new Map();
  node.name = 'Plant template · ' + (info.name || 'plant');
  const meshes = [];
  root.traverse(n => { if (n.isMesh) meshes.push(n); });
  for (const mesh of meshes) {
    const named = /^LOD(\d+)_part_(\d+)/.exec(mesh.name) || /^LOD(\d+)_part_(\d+)/.exec(mesh.parent?.name || '');
    if (named) {
      const level = +named[1];
      if (!groups.has(level)) { const g = new THREE.Group(); g.name = 'LOD' + level; g.visible = false; groups.set(level, g); }
      mesh.updateWorldMatrix(true, false);
      const copy = new THREE.Mesh(mesh.geometry, mesh.material); copy.name = 'part_' + named[2];
      copy.matrix.copy(mesh.matrixWorld); copy.matrix.decompose(copy.position, copy.quaternion, copy.scale);
      groups.get(level).add(copy);
    } else if (/^Impostor/.test(mesh.name) || /^Impostor/.test(mesh.parent?.name || '')) {
      const card = new THREE.Mesh(mesh.geometry, mesh.material); card.name = 'Impostor'; card.visible = false; node.add(card);
    }
  }
  for (const level of [...groups.keys()].sort((a, b) => a - b)) node.add(groups.get(level));
  node.userData.rta_foliage = {v: FOLIAGE_VERSION, ...info};
  return node;
}
