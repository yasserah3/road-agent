// The phone file: the same scene as the desktop export, made lighter so a phone can hold it.
// Only the mobile HTML is built from this; the desktop file and the live scene are untouched.
//  * Large meshes are simplified (meshoptimizer) where that moves no surface by more than a few
//    millimetres; their outlines are locked so neighbouring pieces still meet. Plants and road
//    layers are kept as they are.
//  * Images larger than 1024 px are made 1024 px (JPEG and opaque PNG only: a PNG with
//    transparency may hold packed height data, and GPU-compressed images are already small).
//  * Plants leave out their full-detail level; the next level is shown up close instead.
import {MeshoptSimplifier} from './vendor/meshoptimizer/meshopt_simplifier.js';
import {packExportGeometry} from './mesh-pack-client.js';
import {defaultDistances} from './foliage-field.js';
import {protectedExportImageIds, lightMapImageIds} from './export-detail.js';

export const PHONE = {minVertices: 4000, errorMetres: 0.003, ratio: 0.25, minGain: 0.1, image: 1024, weldLimit: 3e6};

function positionsOf(geometry) {
  const a = geometry.attributes.position, out = new Float32Array(a.count * 3);
  for (let i = 0; i < a.count; i++) { out[i * 3] = a.getX(i); out[i * 3 + 1] = a.getY(i); out[i * 3 + 2] = a.getZ(i); }
  return out;
}
// One index for a mesh stored without one: vertices with every attribute the same are shared.
function weldedIndex(geometry) {
  const attributes = Object.values(geometry.attributes), n = geometry.attributes.position.count;
  if (n > PHONE.weldLimit) return null;
  const seen = new Map(), index = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    let key = '';
    for (const a of attributes) for (let c = 0; c < a.itemSize; c++) key += a.getComponent(i, c) + ',';
    let k = seen.get(key); if (k === undefined) seen.set(key, k = i); index[i] = k;
  }
  return index;
}


// Attribute-aware phone LODs: texture coordinates matter as much as the outline when a
// mesh is reduced. Meshoptimizer recommends UV weights in the 10–100 range, scaled by
// average UV triangle area. Normals/tangents protect shading; vertex colours protect decals.
function phoneSimplificationAttributes(geometry, indices) {
  const candidates = [];
  for (const [name, attribute] of Object.entries(geometry.attributes || {})) {
    const uv = /^uv\d*$/.test(name);
    const weight = uv ? null : name === 'normal' ? 0.5 : name === 'tangent' ? 0.5 : name === 'color' ? 1 : null;
    if ((!uv && weight === null) || attribute.itemSize < 2 || attribute.itemSize > 4) continue;
    if (candidates.reduce((sum, item) => sum + item.attribute.itemSize, 0) + attribute.itemSize > 32) continue;
    candidates.push({name, attribute, uv, weight});
  }
  if (!candidates.length) return null;
  const component = (attribute, vertex, c) => {
    const getter = ['getX', 'getY', 'getZ', 'getW'][c];
    return typeof attribute[getter] === 'function'
      ? attribute[getter](vertex)
      : attribute.array[vertex * attribute.itemSize + c];
  };
  const stride = candidates.reduce((sum, item) => sum + item.attribute.itemSize, 0);
  const values = new Float32Array(geometry.attributes.position.count * stride);
  const weights = [];
  let offset = 0;
  for (const item of candidates) {
    const {attribute, uv, weight} = item;
    for (let vertex = 0; vertex < attribute.count; vertex++) {
      for (let c = 0; c < attribute.itemSize; c++) {
        const value = component(attribute, vertex, c);
        if (!Number.isFinite(value)) return null;
        values[vertex * stride + offset + c] = value;
      }
    }
    let w = weight;
    if (uv) {
      let area = 0, triangles = 0;
      for (let i = 0; i + 2 < indices.length; i += 3) {
        const a = indices[i], b = indices[i + 1], c = indices[i + 2];
        const ax = attribute.getX(a), ay = attribute.getY(a);
        const bx = attribute.getX(b), by = attribute.getY(b);
        const cx = attribute.getX(c), cy = attribute.getY(c);
        area += Math.abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) * 0.5;
        triangles++;
      }
      const averageArea = triangles ? area / triangles : 0;
      w = Math.max(10, Math.min(100, 1 / Math.sqrt(Math.max(averageArea, 1e-8))));
    }
    for (let c = 0; c < attribute.itemSize; c++) weights.push(w);
    offset += attribute.itemSize;
  }
  return {values, stride, weights};
}

// A simplified copy sharing the original's vertex data (only the triangle list is new), or null
// when simplifying would not save much. The packer keeps only the vertices still used.
export function simplifiedForPhone(THREE, geometry, worldScale = 1) {
  const position = geometry.attributes.position;
  if (!position || position.count < PHONE.minVertices) return null;
  const index = geometry.index ? Uint32Array.from(geometry.index.array.subarray(0, geometry.index.count)) : weldedIndex(geometry);
  if (!index) return null;
  const positions = positionsOf(geometry), error = PHONE.errorMetres / Math.max(1e-9, worldScale);
  const ranges = geometry.groups.length ? geometry.groups.map(g => ({start: g.start, count: Math.min(index.length - g.start, Number.isFinite(g.count) ? g.count : index.length), materialIndex: g.materialIndex})) : [{start: 0, count: index.length}];
  const parts = [], groups = [];
  let total = 0;
  for (const r of ranges) {
    const slice = index.subarray(r.start, r.start + r.count);
    let out = slice;
    if (slice.length >= 300) {
      const target = Math.max(3, Math.floor(slice.length * PHONE.ratio / 3) * 3);
      const attributes = phoneSimplificationAttributes(geometry, slice);
      // A position-only simplification can save triangles by stretching a mapped surface.
      // Include every UV channel (including light-map/AO UVs), plus shading attributes, in
      // the error metric. If there are no usable attributes, retain the established fallback.
      [out] = attributes
        ? MeshoptSimplifier.simplifyWithAttributes(slice, positions, 3, attributes.values,
            attributes.stride, attributes.weights, null, target, error, ['LockBorder', 'ErrorAbsolute'])
        : MeshoptSimplifier.simplify(slice, positions, 3, target, error, ['LockBorder', 'ErrorAbsolute']);
    }
    parts.push(out); groups.push({start: total, count: out.length, materialIndex: r.materialIndex ?? 0}); total += out.length;
  }
  if (total > index.length * (1 - PHONE.minGain) || total < 3) return null;
  const joined = new Uint32Array(total); let at = 0; for (const p of parts) { joined.set(p, at); at += p.length; }
  const copy = new THREE.BufferGeometry(); copy.name = geometry.name;
  for (const [name, a] of Object.entries(geometry.attributes)) copy.setAttribute(name, a);
  copy.setIndex(new THREE.BufferAttribute(joined, 1));
  if (geometry.groups.length) for (const g of groups) copy.addGroup(g.start, g.count, g.materialIndex);
  copy.userData = {...geometry.userData};
  return copy;
}

// Phone versions of the meshes waiting to be packed (call before packWebMeshes clears them):
// {packs: {key: packed mesh}, before, after} in triangles, for the meshes that were simplified.
export async function packPhoneMeshes(THREE, pending, progress = () => {}) {
  await MeshoptSimplifier.ready;
  const packs = {}; let before = 0, after = 0, i = 0;
  const list = [...(pending || [])];
  for (const [key, {geometry, worldScale, reorder, keep}] of list) {
    progress(i++, list.length);
    if (keep) continue;
    let copy = null;
    try { copy = simplifiedForPhone(THREE, geometry, worldScale); } catch (_) { copy = null; }
    if (!copy) continue;
    const packed = await packExportGeometry(copy, worldScale, {reorder});
    if (!packed) continue;
    packs[key] = packed;
    before += (geometry.index ? geometry.index.count : geometry.attributes.position.count) / 3; after += copy.index.count / 3;
  }
  return {packs, before: Math.round(before), after: Math.round(after)};
}

const dataURL = blob => new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = () => reject(r.error); r.readAsDataURL(blob); });
function pngHasAlpha(bytes) { return bytes[25] === 4 || bytes[25] === 6 || (bytes[25] === 3 && findChunk(bytes, 'tRNS')); }
function findChunk(bytes, name) {
  for (let at = 8; at + 8 <= bytes.length;) {
    const length = (bytes[at] << 24 | bytes[at + 1] << 16 | bytes[at + 2] << 8 | bytes[at + 3]) >>> 0;
    if (String.fromCharCode(bytes[at + 4], bytes[at + 5], bytes[at + 6], bytes[at + 7]) === name) return true;
    if (bytes[at + 4] === 73 && bytes[at + 5] === 68 && bytes[at + 6] === 65 && bytes[at + 7] === 84) return false;   // IDAT: no tRNS before it
    at += 12 + length;
  }
  return false;
}
// An image data URL no larger than max px on its longer side (the same URL when it already is,
// or when it is a kind that is kept as it is).
export function phoneImageLimit(compression, maxSize = PHONE.image) {
  if (compression === 'off') return Infinity;
  const value = Number(maxSize);
  return Number.isFinite(value) && value > 0 ? value : PHONE.image;
}

export async function smallerImage(url, max = PHONE.image) {
  const m = typeof url === 'string' && /^data:(image\/(?:jpeg|png));base64,/.exec(url);
  if (!m || typeof createImageBitmap !== 'function' || typeof OffscreenCanvas !== 'function') return url;
  const blob = await (await fetch(url)).blob(), head = new Uint8Array(await blob.slice(0, 1 << 16).arrayBuffer());
  if (m[1] === 'image/png' && pngHasAlpha(head)) return url;
  const full = await createImageBitmap(blob, {colorSpaceConversion: 'none', premultiplyAlpha: 'none'});
  const longest = Math.max(full.width, full.height);
  if (longest <= max) { full.close(); return url; }
  const k = max / longest, width = Math.max(1, Math.round(full.width * k)), height = Math.max(1, Math.round(full.height * k));
  full.close();
  const small = await createImageBitmap(blob, {resizeWidth: width, resizeHeight: height, resizeQuality: 'high', colorSpaceConversion: 'none', premultiplyAlpha: 'none'});
  const canvas = new OffscreenCanvas(width, height); canvas.getContext('2d').drawImage(small, 0, 0); small.close();
  const out = await canvas.convertToBlob(m[1] === 'image/jpeg' ? {type: 'image/jpeg', quality: 0.9} : {type: 'image/png'});
  return out.size < blob.size ? dataURL(out) : url;
}

// Plants without their full-detail level (when they have more than one): the next level from
// close up, and the same distances for the levels after it.
function lighterPlants(object, removed) {
  let dropped = 0;
  (function walk(node) {
    const info = node.userData?.rta_foliage;
    if (info && Array.isArray(node.children)) {
      const levels = node.children.filter(c => /^LOD\d+$/.test(c.name || '')).sort((a, b) => +a.name.slice(3) - +b.name.slice(3));
      if (levels.length > 1) {
        const ends = Array.isArray(info.distances) && info.distances.length ? info.distances : defaultDistances(info.height || 1, levels.length, !!info.impostor);
        for (const g of geometriesUsed(levels[0])) removed.add(g);
        node.children = node.children.filter(c => c !== levels[0]);
        node.userData = {...node.userData, rta_foliage: {...info, distances: ends.slice(1)}};
        dropped++;
      }
    }
    for (const c of node.children || []) walk(c);
  })(object);
  return dropped;
}
function geometriesUsed(object) {
  const used = new Set();
  (function walk(node) { if (typeof node.geometry === 'string') used.add(node.geometry); for (const c of node.children || []) walk(c); })(object);
  return used;
}

// Keep paired representations only for selectable objects with a complete, unambiguous
// object root. The full subtree remains byte-for-byte the source geometry; the low subtree
// points at separately packed simplified geometry. Objects with nested selectable roots
// are left alone rather than risking their selection identity.
function hasNestedRoadObject(node) {
  let found = false;
  const walk = parent => { for (const child of parent.children || []) { if (child.userData?.road_object) { found = true; return; } walk(child); if (found) return; } };
  walk(node); return found;
}
function geometryRefs(node, refs = new Set()) {
  if (typeof node.geometry === 'string') refs.add(node.geometry);
  for (const child of node.children || []) geometryRefs(child, refs);
  return refs;
}
function hasUnsupportedLodNode(node) {
  let unsupported = false;
  const walk = current => {
    if (['SkinnedMesh', 'InstancedMesh', 'Bone'].includes(current.type) || current.skeleton || (Array.isArray(current.animations) && current.animations.length)) { unsupported = true; return; }
    for (const child of current.children || []) { walk(child); if (unsupported) return; }
  };
  walk(node); return unsupported;
}
function pairedLodVariants(object, geometryRecords, phone) {
  const packs = phone?.packs || {}, byUuid = new Map((geometryRecords || []).map(g => [g.uuid, g]));
  const lowGeometryIds = new Map(), lowGeometries = [], lowPacks = {}, pairedKeys = new Set();
  const makeLowGeometry = (uuid, key) => {
    if (lowGeometryIds.has(uuid)) return lowGeometryIds.get(uuid);
    const source = byUuid.get(uuid), lowUuid = uuid + '__rta_lod_low', lowKey = key + '__rta_lod_low';
    if (!source || !packs[key]) return null;
    lowGeometryIds.set(uuid, lowUuid);
    lowGeometries.push({...structuredClone(source), uuid: lowUuid, userData: {...(source.userData || {}), rtaMesh: lowKey}});
    lowPacks[lowKey] = packs[key]; pairedKeys.add(key);
    return lowUuid;
  };
  let objects = 0;
  const walk = parent => {
    parent.children = (parent.children || []).map(child => {
      const info = child.userData?.road_object;
      if (info && !hasNestedRoadObject(child) && !hasUnsupportedLodNode(child)) {
        const refs = geometryRefs(child), replacements = new Map();
        for (const uuid of refs) {
          const key = byUuid.get(uuid)?.userData?.rtaMesh;
          if (key && packs[key]) {
            const lowUuid = makeLowGeometry(uuid, key);
            if (lowUuid) replacements.set(uuid, lowUuid);
          }
        }
        if (replacements.size) {
          const rootName = child.name || 'Object';
          const rootData = structuredClone(child.userData || {});
          const transformData = {};
          for (const key of ['matrix', 'matrixAutoUpdate', 'position', 'rotation', 'quaternion', 'scale']) {
            if (child[key] !== undefined) transformData[key] = structuredClone(child[key]);
          }
          const rootVisible = child.visible !== false;
          const identity = [1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
          const full = child;
          full.userData = {...(full.userData || {})};
          delete full.userData.road_object;
          full.matrix = identity.slice();
          full.matrixAutoUpdate = true;
          delete full.position; delete full.rotation; delete full.quaternion; delete full.scale;
          full.visible = true;
          full.name = rootName;
          const low = structuredClone(full);
          const renameLow = node => {
            if (node.uuid) node.uuid += '__rta_lod_low';
            if (typeof node.geometry === 'string' && replacements.has(node.geometry)) node.geometry = replacements.get(node.geometry);
            if (node.userData?.road_object) { node.userData = {...node.userData}; delete node.userData.road_object; }
            for (const nested of node.children || []) renameLow(nested);
          };
          renameLow(low);
          low.name = rootName + ' · Low detail';
          low.visible = false;
          const wrapper = {
            uuid: child.uuid + '__rta_lod_pair', type: 'Group', name: rootName,
            ...transformData,
            visible: rootVisible,
            userData: {...rootData, rta_lod_pair: {full: full.uuid, low: low.uuid}},
            children: [full, low]
          };
          objects++;
          return wrapper;
        }
      }
      walk(child);
      return child;
    });
  };
  walk(object);
  return {lowGeometries, lowPacks, pairedKeys, objects, meshes: pairedKeys.size};
}

// The phone state: a new object sharing what it does not change with the desktop state.
// phone: the result of packPhoneMeshes (or null). progress(text) reports what it is doing.
export async function lightenForPhone(state, phone, progress = () => {}, {maxImageSize = PHONE.image} = {}) {
  const scene = state.scene, object = structuredClone(scene.object);
  // Keep paired full/low geometry for eligible selectable objects. Other phone meshes
  // retain the existing single simplified representation, so this is additive and scoped.
  const removed = new Set(), plants = lighterPlants(object, removed);
  const paired = pairedLodVariants(object, scene.geometries || [], phone);
  const allGeometries = [...(scene.geometries || []), ...paired.lowGeometries];
  const used = geometriesUsed(object);
  const geometries = allGeometries.filter(g => !removed.has(g.uuid) || used.has(g.uuid));
  const keys = new Set(geometries.map(g => g.userData?.rtaMesh).filter(Boolean));
  const gone = new Set((scene.geometries || []).filter(g => !geometries.includes(g)).map(g => g.userData?.rtaMesh).filter(k => k && !keys.has(k)));
  const rtaMeshes = scene.rtaMeshes ? Object.fromEntries(Object.entries(scene.rtaMeshes).filter(([k]) => !gone.has(k)).map(([k, v]) => [k, paired.pairedKeys.has(k) ? v : (phone?.packs?.[k] || v)])) : {};
  Object.assign(rtaMeshes, paired.lowPacks);
  const hasPackedMeshes = !!scene.rtaMeshes || Object.keys(paired.lowPacks).length > 0;
  // light maps keep their size: they are the bake's detail, and already counted in its budget
  const protectedImages = new Set([...protectedExportImageIds(scene), ...lightMapImageIds(scene)]);
  const images = [];
  let resized = 0;
  for (let i = 0; i < (scene.images || []).length; i++) {
    const image = scene.images[i];
    if (i % 4 === 0) progress(`Making images lighter for the phone (${i + 1} of ${scene.images.length})…`);
    if (typeof image.url !== 'string' || protectedImages.has(image.uuid)) { images.push(image); continue; }
    let url = image.url; try { url = await smallerImage(image.url, maxImageSize); } catch (_) { url = image.url; }
    if (url !== image.url) resized++;
    images.push(url === image.url ? image : {...image, url});
  }
  const propertyImages = {};
  for (const [id, url] of Object.entries(state.propertyImages || {})) { let small = url; try { small = await smallerImage(url); } catch (_) {} if (small !== url) resized++; propertyImages[id] = small; }
  const lite = {...state, scene: {...scene, object, geometries, images, ...(hasPackedMeshes ? {rtaMeshes} : {})}, ...(state.propertyImages ? {propertyImages} : {})};
  lite.phone = {simplifiedMeshes: Object.keys(phone?.packs || {}).length, trianglesBefore: phone?.before || 0, trianglesAfter: phone?.after || 0,
    pairedLodObjects: paired.objects, pairedLodMeshes: paired.meshes, imagesResized: resized, plantsLighter: plants,
    geometriesLeftOut: (scene.geometries || []).length - geometries.filter(g => (scene.geometries || []).includes(g)).length};
  return lite;
}

// What a phone needs to open a mobile file of this size, measured on exported scenes: the page
// holds about this many times the file, plus the browser itself. Phones close a page from about
// 1 to 1.5 GB (older or 3 GB phones sooner).
export const PHONE_MEMORY = {perFileByte: 7, baseMB: 200, comfortableMB: 900};
export function phoneMemoryMB(fileBytes) { return Math.round(PHONE_MEMORY.baseMB + fileBytes * PHONE_MEMORY.perFileByte / 1048576); }
