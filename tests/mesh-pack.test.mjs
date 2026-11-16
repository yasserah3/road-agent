import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {captureWebScene, packWebMeshes, unpackMeshes, unpackImages, buildWebHTML} from '../road_texture/ui/web-export.js';

const capture = world => {const scene = new THREE.Scene(); scene.add(world); return captureWebScene(THREE, {scene, world, camera: new THREE.PerspectiveCamera(), controls: {target: new THREE.Vector3()}, renderer: {toneMappingExposure: 1}});};
// Every restored vertex snapped to the nearest original one; triangles compared as sets.
function compare(original, restored) {
  const P = original.attributes.position, Q = restored.attributes.position, size = .01, cells = new Map();
  const cell = (x, y, z) => [x, y, z].map(v => Math.floor(v / size));
  for (let i = 0; i < P.count; i++) { const k = cell(P.getX(i), P.getY(i), P.getZ(i)).join(); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(i); }
  let worst = 0;
  const snap = i => {
    const x = Q.getX(i), y = Q.getY(i), z = Q.getZ(i), b = cell(x, y, z); let best = -1, distance = Infinity;
    for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) for (let e = -1; e <= 1; e++) for (const j of cells.get([b[0] + a, b[1] + c, b[2] + e].join()) || []) {
      const d = Math.hypot(P.getX(j) - x, P.getY(j) - y, P.getZ(j) - z); if (d < distance) { distance = d; best = j; }
    }
    worst = Math.max(worst, distance); return best;
  };
  const key = (g, i) => [g.attributes.position.getX(i), g.attributes.position.getY(i), g.attributes.position.getZ(i)].map(v => Math.round(v * 1000)).join();
  const canon = c => { const s = c.indexOf([...c].sort()[0]); return [0, 1, 2].map(k => c[(s + k) % 3]).join('|'); };
  const counts = new Map(), add = (k, v) => counts.set(k, (counts.get(k) || 0) + v);
  for (let t = 0; t < original.index.count; t += 3) add(canon([0, 1, 2].map(k => key(original, original.index.getX(t + k)))), 1);
  for (let t = 0; t < restored.index.count; t += 3) add(canon([0, 1, 2].map(k => key(original, snap(restored.index.getX(t + k))))), -1);
  return {mismatched: [...counts.values()].filter(Boolean).length, worst};
}

test('large meshes travel packed and come back with the same triangles', async () => {
  const geometry = new THREE.BufferGeometry().copy(new THREE.SphereGeometry(40, 300, 150)); // 45,451 vertices, two material groups
  geometry.addGroup(0, 90000, 0); geometry.addGroup(90000, geometry.index.count - 90000, 1);
  const mesh = new THREE.Mesh(geometry, [new THREE.MeshStandardMaterial({color: 'red'}), new THREE.MeshStandardMaterial({color: 'blue'})]);
  mesh.position.set(5, 0, 2);
  const state = capture(mesh);
  assert.equal(state.pendingMeshes.size, 1);
  assert.throws(() => buildWebHTML(state, {}), /Pack the large meshes/);
  await packWebMeshes(state);
  const text = JSON.stringify(state.scene), plain = JSON.stringify(mesh.toJSON());
  assert(text.length < plain.length / 4, `packed ${text.length} vs JSON ${plain.length}`);
  const restored = await new THREE.ObjectLoader().parseAsync(await unpackMeshes(unpackImages(JSON.parse(text))));
  const copy = restored.children[0];
  assert.equal(copy.material.length, 2);
  assert.deepEqual(copy.geometry.groups.map(g => [g.start, g.count, g.materialIndex]), geometry.groups.map(g => [g.start, g.count, g.materialIndex]));
  const {mismatched, worst} = compare(geometry, copy.geometry);
  assert.equal(mismatched, 0); assert(worst <= Math.sqrt(3) * .00025 + 1e-6, `moved ${worst} m`);
  // Positions within half a millimetre; normals and UVs close.
  // Seams repeat a position with different UVs/normals: compare with the closest match there.
  const near = (a, b, name, tolerance) => {
    const at = g => { const m = new Map(), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map(v => Math.round(v * 100)).join(); if (!m.has(k)) m.set(k, []); m.get(k).push(i); } return m; };
    const ka = at(a), kb = at(b), x = a.attributes[name], y = b.attributes[name]; let worst = 0, checked = 0;
    for (const [k, js] of kb) { const is = ka.get(k); if (!is) continue; for (const j of js) { checked++; let best = Infinity; for (const i of is) { let d = 0; for (let c = 0; c < x.itemSize; c++) d = Math.max(d, Math.abs(x.array[i * x.itemSize + c] - y.array[j * y.itemSize + c])); best = Math.min(best, d); } worst = Math.max(worst, best); } }
    assert(checked > 1000); assert(worst <= tolerance, `${name} differs by ${worst}`);
  };
  near(geometry, copy.geometry, 'normal', .002); near(geometry, copy.geometry, 'uv', 1 / 60000);
});

test('small meshes stay plain and the viewer runtime embeds the decoder', async () => {
  const state = capture(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()));
  assert.equal(state.pendingMeshes.size, 0); await packWebMeshes(state); assert(!state.scene.rtaMeshes);
  const html = buildWebHTML(state, {}), runtime = html.match(/<script>\(([\s\S]+)\)\(\);<\/script>/)[1];
  assert(!html.includes('UNPACK_MESHES')); assert(html.includes('DecompressionStream')); new Function('return (' + runtime + ')');
});

function interleave(source) {
  const geometry=new THREE.BufferGeometry(),count=source.attributes.position.count,array=new Float32Array(count*8),buffer=new THREE.InterleavedBuffer(array,8);
  for(let i=0;i<count;i++){
    for(const [name,size,offset] of [['position',3,0],['normal',3,3],['uv',2,6]])for(let c=0;c<size;c++)array[i*8+offset+c]=source.attributes[name].array[i*size+c];
  }
  geometry.setAttribute('position',new THREE.InterleavedBufferAttribute(buffer,3,0));
  geometry.setAttribute('normal',new THREE.InterleavedBufferAttribute(buffer,3,3));geometry.setAttribute('uv',new THREE.InterleavedBufferAttribute(buffer,2,6));
  if(source.index)geometry.setIndex(source.index.clone());return geometry;
}

test('interleaved glTF geometry is packed, with original seams, normalized colours and material groups',async()=>{
  const source=new THREE.SphereGeometry(40,70,35),geometry=interleave(source),count=geometry.attributes.position.count;
  const colours=new Uint16Array(count*6);for(let i=0;i<count;i++)colours.set([999,65535,32768,0,65535,999],i*6);
  geometry.setAttribute('color',new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(colours,6),4,1,true));
  geometry.addGroup(0,2100,0);geometry.addGroup(2100,geometry.index.count-2100,1);
  const original=geometry.attributes.position.data.array.slice(),state=capture(new THREE.Mesh(geometry,[new THREE.MeshStandardMaterial(),new THREE.MeshStandardMaterial()]));
  assert.equal(state.pendingMeshes.size,1);const before=JSON.stringify(geometry.toJSON()).length;
  await packWebMeshes(state);const packed=JSON.stringify(state.scene);assert(packed.length<before/3,`${packed.length} vs ${before}`);
  const restored=await new THREE.ObjectLoader().parseAsync(await unpackMeshes(unpackImages(structuredClone(state.scene)))),copy=restored.children[0].geometry;
  assert.equal(copy.index.count,geometry.index.count);assert.deepEqual(copy.groups,geometry.groups);
  const difference=compare(geometry,copy);assert.equal(difference.mismatched,0);assert(difference.worst<.0005);
  assert.equal(copy.attributes.color.normalized,true);assert.equal(copy.attributes.color.array[0],65535);assert.equal(copy.attributes.color.array[1],32768);
  assert.deepEqual(geometry.attributes.position.data.array,original,'packing keeps the live interleaved data');
});

test('non-indexed meshes weld to shared vertices without dropping triangles',async()=>{
  const source=new THREE.SphereGeometry(10,48,24).toNonIndexed(),geometry=interleave(source),state=capture(new THREE.Mesh(geometry,new THREE.MeshStandardMaterial()));
  await packWebMeshes(state);const restored=await new THREE.ObjectLoader().parseAsync(await unpackMeshes(unpackImages(structuredClone(state.scene)))),copy=restored.children[0].geometry;
  assert.equal(copy.index.count,source.attributes.position.count);assert(copy.attributes.position.count<source.attributes.position.count/2);
  const indexed=source.clone();indexed.setIndex(Array.from({length:source.attributes.position.count},(_,i)=>i));
  assert.equal(compare(indexed,copy).mismatched,0);
});

test('compression accounts for instance scale and preserves transparent triangle ordering',async()=>{
  const source=new THREE.BufferGeometry().copy(new THREE.PlaneGeometry(1,1,16,16));source.translate(.1234567,0,0);
  const mesh=new THREE.InstancedMesh(source,new THREE.MeshStandardMaterial({transparent:true,opacity:.5}),2);
  mesh.setMatrixAt(0,new THREE.Matrix4().makeScale(10000,10000,10000));mesh.setMatrixAt(1,new THREE.Matrix4().makeTranslation(20000,0,0));
  const state=capture(mesh);await packWebMeshes(state);
  const restored=await new THREE.ObjectLoader().parseAsync(await unpackMeshes(unpackImages(structuredClone(state.scene)))),copy=restored.children[0];
  const matrix=new THREE.Matrix4();copy.getMatrixAt(0,matrix);assert.equal(matrix.elements[0],10000);
  assert.equal(copy.geometry.index.count,source.index.count);
  for(let t=0;t<source.index.count;t++){
    const a=source.index.getX(t),b=copy.geometry.index.getX(t);
    for(const component of ['X','Y','Z'])assert(Math.abs(source.attributes.position['get'+component](a)-copy.geometry.attributes.position['get'+component](b))*10000<=.0005);
  }
});

test('embedded floor geometry uses the same compact format and still restores offline',async()=>{
  const {embedFloorViews}=await import('../road_texture/ui/web-export.js'),{restoreFloorScene}=await import('../road_texture/ui/web-floors.js');
  const id='abcdef012345',state={scene:{object:{userData:{road_object:{object_id:id,kind:'building',floor_scale:[2,2,2]}}}}};
  const source=interleave(new THREE.SphereGeometry(5,40,20)),before=source.attributes.position.data.array.slice();let disposed=0;
  source.addEventListener('dispose',()=>disposed++);
  const load=async()=>{const root=new THREE.Group();root.add(new THREE.Mesh(source,new THREE.MeshStandardMaterial()));return {scene:root};};
  const fetcher=async()=>({ok:true,json:async()=>({available:true,floors:[{id:'floor_dense',number:1,name:'Ground floor',elevation_m:0,height_m:3,plan:{rooms:[]},url:`/api/objects/${id}/floors/floor_dense?revision=test`}]})});
  await embedFloorViews(THREE,state,load,fetcher);const asset=state.floorCatalog[id].floors[0].scene;assert(asset.rtaMeshes);assert.equal(disposed,1);
  assert.deepEqual(source.attributes.position.data.array,before);
  const restored=await new THREE.ObjectLoader().parseAsync(await unpackMeshes(restoreFloorScene(asset,state.floorImages)));
  assert.equal(restored.children[0].geometry.index.count,source.index.count);assert(asset.rtaMeshes,'restoring one floor does not consume the shared saved asset');
});
