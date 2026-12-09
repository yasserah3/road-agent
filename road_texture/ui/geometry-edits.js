// Mesh edits from the Object editor (Edit mode / UV), saved per object on the server and put
// back on every copy of the object whenever the 3D tab loads it.
//
// Each edited mesh is kept in its object's frame (see objectFrame),
// so it fits any copy, wherever that copy stands, and however the meshes under it are nested.
// File: 4-byte header length, a JSON header, then the typed arrays (each 4-byte aligned).
import * as THREE from 'three';

export function editableMeshes(root){
  const meshes = [];
  root.traverse(n => { if(n.isMesh && n.geometry?.attributes?.position) meshes.push(n); });
  return meshes;
}

// The object's own frame: its scene node, times the pose its meshes were placed with when that
// node was built (road_object.floor_pose; every way the 3D tab loads an object records it)
function objectFrame(root){
  root.updateMatrixWorld(true);
  const m = root.matrixWorld.clone(), ro = root.userData?.road_object, p = ro?.floor_pose;
  if(p?.position && p?.quaternion){
    const s = ro.floor_scale || [1, 1, 1];
    m.multiply(new THREE.Matrix4().compose(new THREE.Vector3().fromArray(p.position), new THREE.Quaternion().fromArray(p.quaternion), new THREE.Vector3(+s[0] || 1, +s[1] || 1, +s[2] || 1)));
  }
  return m;
}

const TYPES = { Float32Array, Uint32Array, Uint16Array, Uint8Array, Int32Array, Int16Array, Int8Array };

function plainAttribute(a){
  if(!a.isInterleavedBufferAttribute) return a;
  const out = new a.array.constructor(a.count * a.itemSize);
  for(let i = 0; i < a.count; i++) for(let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a.getComponent ? a.getComponent(i, k) : a.array[a.offset + i * a.data.stride + k];
  return new THREE.BufferAttribute(out, a.itemSize, a.normalized);
}

// geometries: one per editable mesh of `root` (the same order), in each mesh's own frame
export function packEdits(root, geometries){
  const toRoot = objectFrame(root).invert();
  const meshes = editableMeshes(root);
  const header = { version: 1, meshes: [] }, chunks = [];
  let offset = 0;
  const add = array => {
    const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
    const start = offset; chunks.push(bytes); offset += bytes.byteLength;
    const pad = (4 - (offset % 4)) % 4; if(pad){ chunks.push(new Uint8Array(pad)); offset += pad; }
    return { type: array.constructor.name, offset: start, length: array.length };
  };
  geometries.forEach((g, i) => {
    const mesh = meshes[i];
    if(!g || !mesh) return;
    const local = g.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(toRoot, mesh.matrixWorld));
    const entry = { i, name: mesh.name || '', attributes: {}, groups: local.groups.map(x => ({ ...x })) };
    for(const [name, attr] of Object.entries(local.attributes)){
      const a = plainAttribute(attr);
      entry.attributes[name] = { ...add(a.array), itemSize: a.itemSize, normalized: !!a.normalized };
    }
    if(local.index) entry.index = add(local.index.array);
    header.meshes.push(entry);
    local.dispose();
  });
  header.count = meshes.length;
  const json = new TextEncoder().encode(JSON.stringify(header));
  const pad = (4 - ((4 + json.byteLength) % 4)) % 4;
  const lead = new Uint8Array(4); new DataView(lead.buffer).setUint32(0, json.byteLength + pad, true);
  const head = new Uint8Array(json.byteLength + pad); head.set(json); head.fill(32, json.byteLength);
  return new Blob([lead, head, ...chunks]);
}

export function unpackEdits(buffer){
  const n = new DataView(buffer).getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, n)));
  const base = 4 + n;
  const view = d => { const T = TYPES[d.type]; if(!T) throw new Error('Unknown array type ' + d.type); return new T(buffer.slice(base + d.offset, base + d.offset + d.length * T.BYTES_PER_ELEMENT)); };
  return {
    count: header.count,
    meshes: header.meshes.map(m => {
      const g = new THREE.BufferGeometry();
      for(const [name, d] of Object.entries(m.attributes)) g.setAttribute(name, new THREE.BufferAttribute(view(d), d.itemSize, d.normalized));
      if(m.index) g.setIndex(new THREE.BufferAttribute(view(m.index), 1));
      for(const x of m.groups || []) g.addGroup(x.start, x.count, x.materialIndex);
      return { i: m.i, name: m.name, geometry: g };
    })
  };
}

const cache = new Map();   // object id -> { revision, promise }
export function fetchEdits(oid, revision){
  const hit = cache.get(oid);
  if(hit && hit.revision === revision) return hit.promise;
  const promise = fetch('/api/objects/' + encodeURIComponent(oid) + '/geometry-edits?revision=' + encodeURIComponent(revision))
    .then(r => r.ok ? r.arrayBuffer() : null).then(b => b ? unpackEdits(b) : null).catch(() => null);
  cache.set(oid, { revision, promise });
  return promise;
}
export function rememberEdits(oid, revision, buffer){ cache.set(oid, { revision, promise: Promise.resolve(unpackEdits(buffer)) }); }

// Put saved edits on one copy of an object (root: its scene node). Returns how many meshes changed
export function applyEdits(root, edits){
  if(!root || !edits) return 0;
  const meshes = editableMeshes(root);
  if(edits.count != null && edits.count !== meshes.length) return 0;   // a different model now: leave it
  const frame = objectFrame(root);
  let changed = 0;
  for(const m of edits.meshes){
    const mesh = meshes[m.i];
    if(!mesh) continue;
    const toMesh = new THREE.Matrix4().copy(mesh.matrixWorld).invert().multiply(frame);
    const g = m.geometry.clone().applyMatrix4(toMesh);
    g.computeBoundingBox(); g.computeBoundingSphere();
    mesh.geometry = g;   // the old one may be shared with other copies: not disposed here
    changed++;
  }
  return changed;
}

// Every node under `world` that is a copy of an object with saved edits (layers: the scene's layers)
export async function applySceneEdits(world, layers){
  if(!world) return 0;
  const revisions = new Map();
  for(const l of layers || []) if(l?.object?.geometry_edits) revisions.set(l.object_id || l.object.id, l.object.geometry_edits);
  if(!revisions.size) return 0;
  const roots = [];
  const outer = n => { for(let p = n.parent; p; p = p.parent) if(p.userData?.road_object?.object_id === n.userData.road_object.object_id) return false; return true; };
  world.traverse(n => { const oid = n.userData?.road_object?.object_id; if(oid && revisions.has(oid) && outer(n)) roots.push(n); });
  const before = new Set();
  for(const root of roots) for(const m of editableMeshes(root)) before.add(m.geometry);
  let changed = 0;
  for(const root of roots){
    const oid = root.userData.road_object.object_id;
    changed += applyEdits(root, await fetchEdits(oid, revisions.get(oid)));
  }
  if(changed){
    const used = new Set();
    world.traverse(n => { if(n.geometry) used.add(n.geometry); });
    for(const g of before) if(!used.has(g)) g.dispose();
  }
  return changed;
}
