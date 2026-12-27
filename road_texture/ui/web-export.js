import {createReflectionProbes} from './reflection-probes.js';
import {createCloudLayer} from './clouds-3d.js';
import {installTextureCodec} from './texture-codec.js';
import {createHTMLFileCache,readCachedWebState} from './html-file-cache.js';
// One portable HTML file: scene, textures, renderer and navigation all travel together.
// No workspace URLs, server, CDN or build tool is needed by the exported viewer.
import {sanitizeObjectInfo,indexSceneObjects} from './web-selection.js';
import {applySurfaceRelief} from './surface-relief.js';
import {replaceWebScene} from './web-scene-update.js';
import {packable, packDerived, unpackMeshes} from './mesh-pack.js';
import {packExportGeometry, PACK_WORKERS} from './mesh-pack-client.js';
import {encodeWebState,readWebState} from './web-state.js';
import {preserveExportTextures,restoreExportTextureTransforms} from './export-textures.js';
import {MOBILE_CSS} from './web-mobile.js';
import {keepGeometryForPhone} from './export-detail.js';
export {unpackMeshes};
export function scriptJSON(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

export function packImages(json) {
  for (const image of json.images || []) {
    for (const url of [].concat(image.url || [])) {
      if (!url || (!Array.isArray(url.data) && !ArrayBuffer.isView(url.data)) || !url.type) continue;
      const Type = globalThis[url.type];
      if (!Type || !Type.BYTES_PER_ELEMENT) throw new Error('Unsupported texture data: ' + url.type);
      const bytes = new Uint8Array(new Type(url.data).buffer);
      let binary = '';
      for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
      url.data = btoa(binary); url.encoding = 'base64';
    }
  }
  return json;
}

export function unpackImages(json) {
  for (const image of json.images || []) {
    for (const url of [].concat(image.url || [])) {
      if (!url || url.encoding !== 'base64') continue;
      const binary = atob(url.data), bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
      url.data = new globalThis[url.type](bytes.buffer);
      delete url.encoding;
    }
  }
  return json;
}

function withPackedSources(json, sources) {
  for (const image of json.images || []) if (sources.has(image.uuid)) image.url = sources.get(image.uuid);
  return json;
}

export function captureWebScene(THREE, {scene, world, camera, controls, renderer, environment, extra = [], includeSky = true, packMeshes = true, clip = null}) {
  if (!world || !world.visible) throw new Error('Generate a complete 3D scene before exporting.');
  const snapshot = new THREE.Scene();
  snapshot.name = 'Road Agent web scene';
  const copies = new Map();
  const add = original => {
    const copy = original.clone(true), a = [], b = [];
    original.traverse(o => a.push(o)); copy.traverse(o => b.push(o));
    a.forEach((o, i) => copies.set(o, b[i])); snapshot.add(copy);
  };
  add(world);
  for (const object of extra) if (object && object.visible) add(object);
  for (const object of scene.children) if (object.isLight || scene.children.some(l => l.isLight && l.target === object)) add(object);
  // The 3D tab's sun casts through its cascades there; the exported sun casts as before.
  for (const [original, copy] of copies) if (original.userData?.sunCascades) { copy.castShadow = true; delete copy.userData.sunCascades; }
  for (const [original, copy] of copies) if (original.isLight && original.target) {
    if (!copies.has(original.target)) add(original.target);
    copy.target = copies.get(original.target);
  }
  const skies = new Map();
  const portableSky = texture => {
    if (!texture || !texture.isDataTexture || texture.image.width <= 512) return texture;
    if (skies.has(texture)) return skies.get(texture);
    const {data, width, height} = texture.image, channels = data.length / width / height;
    const w = 512, h = Math.max(1, Math.round(height * w / width)), pixels = new data.constructor(w * h * channels);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const from = (Math.min(height - 1, Math.floor((y + 0.5) * height / h)) * width + Math.min(width - 1, Math.floor((x + 0.5) * width / w))) * channels;
      for (let c = 0; c < channels; c++) pixels[(y * w + x) * channels + c] = data[from + c];
    }
    const copy = texture.clone(); copy.source = new THREE.TextureSource({data: pixels, width: w, height: h});
    skies.set(texture, copy); return copy;
  };
  snapshot.background = portableSky(scene.background && !scene.background.isRenderTargetTexture ? scene.background : (environment && !environment.isRenderTargetTexture ? environment : new THREE.Color(0xa9c5dc)));
  snapshot.environment = portableSky(environment && !environment.isRenderTargetTexture ? environment : null);
  if (!includeSky) {snapshot.background = new THREE.Color(0xa9c5dc); snapshot.environment = null;}
  snapshot.backgroundIntensity = scene.backgroundIntensity;
  snapshot.environmentIntensity = scene.environmentIntensity;
  snapshot.backgroundRotation.copy(scene.backgroundRotation);
  snapshot.environmentRotation.copy(scene.environmentRotation);
  snapshot.fog = scene.fog && scene.fog.clone();
  // Never serialize editor-only helpers, GPU render targets or material userData caches.
  const materials = new Map(), packedSources = new Map();
  // Plants' instanced fields are rebuilt by the viewer from their templates (ui/foliage-field.js).
  const runtime = [];
  snapshot.traverse(o => { if (o.userData?.rta_runtime) runtime.push(o); });
  runtime.forEach(o => o.removeFromParent());
  snapshot.traverse(o => {
    const plant = o.userData?.rta_foliage ? {...o.userData.rta_foliage} : null;
    const info=sanitizeObjectInfo(o.userData && o.userData.road_object);
    // A material UDIM remap record is kept so a later edit recovers the original UVs.
    const udim = Array.isArray(o.userData?.rta_udim) ? o.userData.rta_udim.filter(r => [r.start, r.count, r.columns, r.rows].every(Number.isFinite)).map(({start, count, columns, rows}) => ({start, count, columns, rows})) : null;
    const rawCol = o.userData?.rta_collider || info?.properties?.collider || null;
    const rtaCollider = rawCol && typeof rawCol === 'object' ? {
      enabled: !!rawCol.enabled,
      type: ['convex', 'concave', 'mesh'].includes(rawCol.type) ? rawCol.type : 'convex',
      isTrigger: !!rawCol.isTrigger,
      doubleSided: !!rawCol.doubleSided,
      stepClimb: !!rawCol.stepClimb,
      margin: Number.isFinite(Number(rawCol.margin)) ? Number(rawCol.margin) : 0.05,
      friction: Number.isFinite(Number(rawCol.friction)) ? Number(rawCol.friction) : 0.6,
      bounciness: Number.isFinite(Number(rawCol.bounciness)) ? Number(rawCol.bounciness) : 0,
      collisionLayer: String(rawCol.collisionLayer || 'default').slice(0, 32),
      showWireframe: rawCol.showWireframe !== false,
    } : null;
    o.userData = {...(plant ? {rta_foliage: plant} : {}), ...(info ? {road_object:info} : {}), ...(rtaCollider ? {rta_collider: rtaCollider} : {}), ...(udim?.length ? {rta_udim: udim} : {}), ...(o.userData?.rta_system_road === true ? {rta_system_road: true} : {}), ...(o.userData?.rta_imported_asset === true ? {rta_imported_asset: true} : {}), ...(o.userData?.rta_material_isolated === true ? {rta_material_isolated: true} : {}), ...(Array.isArray(o.userData?.rta_rooms) && o.userData.rta_rooms.length ? {rta_rooms: o.userData.rta_rooms.filter(id => typeof id === 'string' && /^[\w.-]{1,120}$/.test(id)).slice(0, 4)} : {})};
    if (!o.material) return;
    const copy = m => {
      if (materials.has(m)) return materials.get(m);
      if (m.isShaderMaterial) throw new Error('This scene contains a custom shader that cannot be packaged yet.');
      const c = m.clone();
      // Keep imported glTF extras/extensions and source material IDs in portable HTML.
      // Material.clone() copies userData by reference; copy only JSON-safe metadata so
      // editor caches or non-serializable runtime objects cannot leak into the export.
      c.userData = {};
      for (const [key, value] of Object.entries(m.userData || {})) {
        // Wet-road state is viewer runtime data, never part of an imported source material.
        if (key === 'dry' || key === 'wetStreet') continue;
        if (/cache/i.test(key)) continue;
        try {
          const encoded = JSON.stringify(value);
          if (encoded !== undefined) c.userData[key] = JSON.parse(encoded);
        } catch (_) {}
      }
      if (m.userData?.water_surface) c.userData.water_surface = true;
      // a phone bake's light map (phone-bake.js): the viewer lights these from it
      if(m.userData?.rta_phone_bake){c.userData.rta_phone_bake=true;if(Number.isInteger(m.userData.rta_phone_page)&&Array.isArray(m.userData.rta_phone_rect)){c.userData.rta_phone_page=m.userData.rta_phone_page;c.userData.rta_phone_rect=m.userData.rta_phone_rect.map(Number);}}
      // A library replacement stays recognisable, so the Materials editor can restore the slot later.
      const om=m.userData?.object_material;if(om&&typeof om.id==='string'&&/^([a-f0-9]{12}|plain)$/.test(om.id))c.userData.object_material={id:om.id,kind:['standard','udim','plain'].includes(om.kind)?om.kind:'standard',...(Number.isFinite(om.columns)&&Number.isFinite(om.rows)?{columns:om.columns,rows:om.rows}:{})};
      if(m.userData?.original_material?.key)c.userData.original_material={key:String(m.userData.original_material.key)};
      if(m.userData?.surface_relief)c.userData.surface_relief={...m.userData.surface_relief};
      else if(m.userData?.layout_surface&&m.userData.relief)c.userData.surface_relief={depth_m:m.userData.relief.depth_m,channel:m.userData.relief.channel||2,...(m.userData.relief.size_m?{size_m:m.userData.relief.size_m}:{})};
      // Editor-only maps derived from a single layout texture are rebuilt by the viewer.
      for (const key of ['normalMap','roughnessMap']) if (c[key]?.rtaDerived) c[key] = null;
      // The single colour+height texture is embedded from its original PNG: a canvas
      // re-encode premultiplies alpha (destroying colour where the height is low).
      if (c.userData.surface_relief?.channel === 3 && c.map) {
        const src = c.map.rtaPackedPNG || (typeof c.map.image?.src === 'string' && c.map.image.src.startsWith('data:image/png') ? c.map.image.src : null);
        if (src) packedSources.set(c.map.source.uuid, src);
      }
      materials.set(m, c);
      for (const key of Object.keys(c)) if (c[key] && c[key].isRenderTargetTexture) c[key] = null;
      return c;
    };
    o.material = Array.isArray(o.material) ? o.material.map(copy) : copy(o.material);
  });
  snapshot.updateMatrixWorld(true);
  // Large meshes leave the JSON: packWebMeshes(state) stores them compactly before export.
  const pending = packMeshes ? prepareMeshPacking(THREE,snapshot) : new Map();
  preserveExportTextures(THREE,snapshot);
  const state = {
    format: 'road-agent-web', version: 1, units: 'metres', up: 'Y',
    scene: packImages(withPackedSources(snapshot.toJSON(), packedSources)),
    camera: {position: camera.position.toArray(), target: controls.target.toArray(), fov: camera.fov, near: camera.near, far: camera.far, clip,
      navigation: {groundY: 0, maxDistance: Math.max(2500, Number.isFinite(controls.maxDistance) ? controls.maxDistance : 0)}},   // never limited to a building close-up
    exposure: renderer.toneMappingExposure,
    rendering: {depthMode:renderer.capabilities?.reversedDepthBuffer?'reversed':'standard'},
    notes: 'Interactive scene snapshot. Photo rendering, editor effects and custom surface shader effects are not included.'
  };
  // Embedded image data only. Fail instead of silently creating a viewer tied to localhost.
  for (const image of state.scene.images || []) for (const url of [].concat(image.url || [null])) {
    if (!(typeof url === 'string' && url.startsWith('data:')) && !(url && url.encoding === 'base64' && url.width > 0 && url.height > 0)) throw new Error('A scene texture could not be embedded. Wait for textures to finish loading and try again.');
  }
  Object.defineProperty(state, 'pendingMeshes', {value: pending, enumerable: false, configurable: true});
  state.exportStats={selectableObjects:indexSceneObjects(snapshot).size};
  state.vfxData = (typeof window !== 'undefined' && typeof window.rtaGetVfxExportData === 'function')
    ? window.rtaGetVfxExportData()
    : { emitters: [], attributes: [] };
  return state;
}

// Called on an export copy: live geometries and instance matrices are untouched.
function prepareMeshPacking(THREE,root,scaleFactor=1) {
  const pending=new Map(),users=new Map(),instance=new THREE.Matrix4(),combined=new THREE.Matrix4();
  root.updateWorldMatrix(true,true);
  root.traverse(o=>{if(o.geometry){if(!users.has(o.geometry))users.set(o.geometry,[]);users.get(o.geometry).push(o);}});
  for(const [geometry,list] of users){
    if(!packable(geometry)||list.some(o=>!o.isMesh||o.isSkinnedMesh))continue;
    const placeholder=new THREE.BufferGeometry();placeholder.name=geometry.name;
    placeholder.userData={...geometry.userData,rtaMesh:geometry.uuid};
    let worldScale=0;
    for(const o of list){
      worldScale=Math.max(worldScale,o.matrixWorld.getMaxScaleOnAxis());
      if(o.isInstancedMesh)for(let i=0;i<o.count;i++){o.getMatrixAt(i,instance);combined.multiplyMatrices(o.matrixWorld,instance);worldScale=Math.max(worldScale,combined.getMaxScaleOnAxis());}
      o.geometry=placeholder;
    }
    const reorder=list.every(o=>[].concat(o.material||[]).every(m=>!m.transparent));
    // plants (they have their own levels) and road layers (kept exactly) are never simplified
    // for the phone file (web-mobile-lite.js); the desktop file is unaffected by this mark
    const keep=keepGeometryForPhone(geometry,list);
    pending.set(geometry.uuid,{geometry,worldScale:(worldScale||1)*scaleFactor,reorder,keep});
  }
  return pending;
}

// Packs the large meshes captureWebScene set aside (quantized, deflated binary). Run before
// building or saving the HTML.
// options.shareBaked: copies of one mesh baked at different sizes (phone-bake.js gives each size its
// own light map layout, so its own geometry) share that mesh: it is packed once ('rtaBase:' key) and
// each copy keeps only which of its vertices it uses, its light map UVs and its triangles
// (packDerived). Only a copy whose every value is still the mesh's own is shared; the viewer
// rebuilds the same geometry. state.sharedBake reports how many were shared.
export async function packWebMeshes(state, progress = () => {}, options = {}) {
  const pending = state.pendingMeshes;
  if (!pending?.size) return state;
  const meshes = state.scene.rtaMeshes = state.scene.rtaMeshes || {};
  // packed a few at a time (one per worker), kept in the meshes' order: the same file
  const list = [...pending], packed = new Array(list.length);
  const shared = options.shareBaked ? sharedBakeGroups(list) : [];
  const jobs = [...shared.map(group => ({base: group})), ...list.map((item, i) => ({i})).filter(({i}) => !shared.some(g => g.members.has(i)))];
  let next = 0, done = 0;
  const total = jobs.length + shared.reduce((sum, g) => sum + g.members.size, 0);
  const run = async () => {
    while (next < jobs.length) {
      const job = jobs[next++];
      if (job.base) {
        const g = job.base; progress(done++, total, g.geometry.attributes.position.count);
        g.packed = await packExportGeometry(g.geometry, g.worldScale, {reorder: g.reorder, remap: true});
        continue;
      }
      const i = job.i, [, {geometry, worldScale, reorder}] = list[i];
      progress(done++, total, geometry.attributes.position.count);
      packed[i] = await packExportGeometry(geometry, worldScale, {reorder});
      if (!packed[i]) throw new Error('A large mesh could not be packed for the HTML file.');
    }
  };
  await Promise.all(Array.from({length: Math.min(PACK_WORKERS, jobs.length)}, run));
  // each shared copy: its vertices named in the base; packed on its own as before if that fails
  let sharedCount = 0, bases = 0;
  for (const g of shared) {
    const remap = g.packed?.remap; let used = 0;
    for (const i of g.members) {
      const [, {geometry, worldScale, reorder}] = list[i];
      progress(done++, total, geometry.attributes.position.count);
      let derived = null;
      if (remap) { const orig = geometry.rtaBakeSource.orig, source = new Int32Array(orig.length); for (let k = 0; k < orig.length; k++) source[k] = orig[k] < remap.length ? remap[orig[k]] : -1; derived = await packDerived(g.key, geometry, source); }
      if (derived) { packed[i] = derived; used++; }
      else { packed[i] = await packExportGeometry(geometry, worldScale, {reorder}); if (!packed[i]) throw new Error('A large mesh could not be packed for the HTML file.'); }
    }
    if (used) { const {remap: _, ...base} = g.packed; meshes[g.key] = base; bases++; sharedCount += used; }
  }
  list.forEach(([key], i) => { meshes[key] = packed[i]; });
  if (options.shareBaked) state.sharedBake = {meshes: sharedCount, bases};
  pending.clear();
  return state;
}

// The baked copies that can share their mesh: grouped by the mesh they were made from, two or more
// in a group, each still exactly the mesh's values at its vertices (an object edited after the bake
// keeps its own copy).
function sharedBakeGroups(list) {
  const bySource = new Map();
  list.forEach(([, entry], i) => {
    const bake = entry.geometry?.rtaBakeSource;
    if (!bake?.geometry || !bake.orig || !sameAsSource(entry.geometry, bake)) return;
    if (!bySource.has(bake.geometry)) bySource.set(bake.geometry, []);
    bySource.get(bake.geometry).push(i);
  });
  const groups = [];
  for (const [source, members] of bySource) {
    if (members.length < 2) continue;
    // a plain geometry (the copies' own kind: a BoxGeometry's class would build a box of its own)
    const base = new list[members[0]][1].geometry.constructor();
    for (const [name, a] of Object.entries(source.attributes)) if (name !== 'uv1') base.setAttribute(name, a);
    if (source.index) base.setIndex(source.index);
    if (!packable(base)) continue;
    const entries = members.map(i => list[i][1]);
    groups.push({key: 'rtaBase:' + source.uuid, geometry: base, members: new Set(members),
      worldScale: Math.max(...entries.map(e => e.worldScale || 1)), reorder: entries.every(e => e.reorder)});
  }
  return groups;
}
function sameAsSource(geometry, bake) {
  const source = bake.geometry, orig = bake.orig, names = Object.keys(geometry.attributes).filter(n => n !== 'uv1');
  if (!geometry.attributes.uv1 || names.length !== Object.keys(source.attributes).filter(n => n !== 'uv1').length) return false;
  if (Object.keys(geometry.morphAttributes || {}).length || Object.keys(source.morphAttributes || {}).length) return false;
  const count = source.attributes.position?.count || 0;
  if (geometry.attributes.position?.count !== orig.length) return false;
  for (let i = 0; i < orig.length; i++) if (!(orig[i] < count)) return false;
  for (const name of names) {
    const a = geometry.attributes[name], b = source.attributes[name];
    if (!b || a.itemSize !== b.itemSize || !!a.normalized !== !!b.normalized || a.count !== orig.length) return false;
    const typeOf = x => (x.isInterleavedBufferAttribute ? x.data.array : x.array).constructor;
    if (typeOf(a) !== typeOf(b)) return false;
    for (let i = 0; i < orig.length; i++) for (let c = 0; c < a.itemSize; c++) if (!Object.is(a.getComponent(i, c), b.getComponent(orig[i], c))) return false;
  }
  return true;
}

// Render when still: the path tracer, three's Pass (which it imports), the denoiser and its weights
// (base64), and the module that runs them in the viewer. About 2.5 MB; only in files exported with it.
export async function stillRenderLibraries() {
  const text = async file => { const r = await fetch(new URL(file, import.meta.url)); if (!r.ok) throw new Error('Cannot package viewer library: ' + file); return r.text(); };
  const weights = await fetch(new URL('vendor/oidn/rt_hdr_calb_cnrm.tza', import.meta.url));
  if (!weights.ok) throw new Error('Cannot package the denoiser weights.');
  const bytes = new Uint8Array(await weights.arrayBuffer());
  let binary = ''; for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  const [pathtracer, pass, denoise, still, tracerLicense, oidnLicense] = await Promise.all(['vendor/three-gpu-pathtracer/index.module.js', 'vendor/three/addons/postprocessing/Pass.js', 'denoise.js', 'web-still-render.js', 'vendor/three-gpu-pathtracer/LICENSE', 'vendor/oidn/LICENSE.txt'].map(text));
  return {pathtracer, pass, denoise, still, oidn: btoa(binary), stillLicense: tracerLicense + '\n\n' + oidnLicense};
}

export async function loadWebLibraries() {
  const files = ['vendor/three/three.core.min.js', 'vendor/three/three.module.min.js', 'vendor/three/addons/controls/OrbitControls.js', 'vendor/three/LICENSE', 'web-lighting.js', 'sky_blender.js', 'vendor/blender-sky/LICENSES.txt', 'web-navigation.js','web-selection.js','web-search.js','web-floors.js','traffic.js','vendor/three-mesh-bvh/index.module.js','web-picking.js','vendor/three-mesh-bvh/LICENSE','web-look.js','lumen-pass.js','foliage-field.js','web-mobile.js','mobile-culling.js','web-baked.js','web-client-editor.js','interior-runtime.js','collider-utils.js','character-anim-engine.js','walk-sim.js'];
  const texts = await Promise.all(files.map(async file => {
    const response = await fetch(new URL(file, import.meta.url));
    if (!response.ok) throw new Error('Cannot package viewer library: ' + file);
    return response.text();
  }));
  return {core: texts[0], three: texts[1].replaceAll('./three.core.min.js', 'three/core'), controls: texts[2], license: texts[3], lighting: texts[4], sky: texts[5], skyLicense: texts[6], navigation: texts[7],selection:texts[8],search:texts[9],floors:texts[10],traffic:texts[11],bvh:texts[12],picking:texts[13],bvhLicense:texts[14],look:texts[15],lumen:texts[16],foliage:texts[17],mobile:texts[18],culling:texts[19],baked:texts[20],clientEditor:texts[21],interior:texts[22],colliderUtils:texts[23],characterEngine:texts[24],walkSim:texts[25]};
}

export async function embedFloorViews(THREE,state,loadModel,fetcher=globalThis.fetch) {
  const objects=new Map(),images=new Map(Object.entries(state.floorImages||{}).map(([key,url])=>[url,key]));state.floorCatalog=state.floorCatalog||{};state.floorImages=state.floorImages||{};state.floorsIncluded=true;
  const walk=node=>{const info=node.userData?.road_object;if((!info?.scene_role||info.scene_role==='building')&&(info?.kind==='building'||['fbx','glb','obj'].includes(info?.format)) && /^[0-9a-f]{12}$/.test(info.object_id||''))objects.set(info.object_id,info);for(const child of node.children||[])walk(child);};walk(state.scene.object);
  for(const [id,info] of objects){
    if(state.floorCatalog[id])continue;
    const query=new URLSearchParams({revision:info.floor_revision||'',source_revision:info.source_revision??-1});
    const response=await fetcher(new URL('/api/objects/'+id+'/floors?'+query,import.meta.url));
    if(!response.ok){let detail='Cannot export the building floors.';try{detail=(await response.json()).detail||detail;}catch(_){}throw new Error(detail);}
    const catalog=await response.json();state.floorCatalog[id]={available:!!catalog.available,reason:String(catalog.reason||''),floors:[]};
    if(catalog.available&&catalog.floors?.length&&info.kind!=='building')throw new Error('Imported floor data changed. Update the 3D scene before exporting HTML again.');
    for(const floor of catalog.floors||[]){
      if(!/^[a-zA-Z][a-zA-Z0-9_-]{2,63}$/.test(floor.id)||!floor.url?.startsWith('/api/objects/'+id+'/floors/'+floor.id+'?'))throw new Error('Invalid floor asset. Update the building and retry.');
      const loaded=await loadModel(floor.url),root=loaded.scene;
      try{
        root.traverse(node=>{node.userData={};for(const material of [].concat(node.material||[]))material.userData={};});
        const floorScale=Array.isArray(info.floor_scale)&&info.floor_scale.length===3&&info.floor_scale.every(v=>Number.isFinite(v)&&v>0)?Math.max(...info.floor_scale):1;
        const copy=root.clone(true),pending=prepareMeshPacking(THREE,copy,floorScale);
        preserveExportTextures(THREE,copy);
        const floorState={scene:packImages(copy.toJSON())};
        Object.defineProperty(floorState,'pendingMeshes',{value:pending});
        await packWebMeshes(floorState);
        const scene=floorState.scene;
        for(const image of scene.images||[]){
          if(typeof image.url!=='string'||!/^data:image\/(png|jpeg|webp);base64,/.test(image.url))throw new Error('A floor texture could not be embedded.');
          if(!images.has(image.url)){const key='floor_image_'+images.size;images.set(image.url,key);state.floorImages[key]=image.url;}
          image.url='floor-image:'+images.get(image.url);
        }
        state.floorCatalog[id].floors.push({id:floor.id,number:floor.number,kind:floor.kind||'floor',name:floor.name,elevation_m:floor.elevation_m,height_m:floor.height_m,plan:floor.plan,scene});
      }finally{
        const geometries=new Set(),materials=new Set(),textures=new Set();root.traverse(node=>{if(node.geometry)geometries.add(node.geometry);for(const material of [].concat(node.material||[])){materials.add(material);for(const value of Object.values(material))if(value?.isTexture)textures.add(value);}});
        geometries.forEach(value=>value.dispose());materials.forEach(value=>value.dispose());textures.forEach(value=>value.dispose());
      }
    }
  }
  return state;
}

// Baked ERT: the .ert file of each baked floor of the scene's buildings, as it is (base64), with
// where its coordinates sit in the building's. Read by the viewer only when its floor is opened.
export async function embedBakedLight(state,fetcher=globalThis.fetch){
  const ids=new Set(Object.keys(state.floorCatalog||{})),out={},previous=state.bakedErt||{};
  for(const id of ids){
    if(!/^[0-9a-f]{12}$/.test(id)){if(previous[id])out[id]=previous[id];continue;}   // a merged HTML's own: kept as it came
    let list;try{const r=await fetcher(new URL('/api/objects/'+id+'/baked-ert',import.meta.url));if(!r.ok){if(previous[id])out[id]=previous[id];continue;}list=await r.json();}catch{if(previous[id])out[id]=previous[id];continue;}
    for(const floor of list.floors||[]){
      const baked=floor.baked;if(!baked?.hash)continue;
      const old=previous[id]?.floors?.[floor.number];let text=old?.hash===baked.hash?old.data:null;
      if(!text){
        const r=await fetcher(new URL('/api/objects/'+id+'/baked-ert/'+floor.number+'/file?hash='+baked.hash,import.meta.url));
        if(!r.ok)throw new Error('The baked light of '+(floor.name||'a floor')+' could not be read. Open the Baked ERT section and upload it again.');
        const bytes=new Uint8Array(await r.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));text=btoa(binary);
      }
      (out[id]||={floors:{}}).floors[floor.number]={name:floor.name||'',hash:baked.hash,bytes:baked.bytes,placement:baked.report?.placement||null,maps:baked.maps||[],exposure:+baked.exposure||0,data:text};
    }
  }
  state.bakedErt=out;return state;
}

function propertyImageIds(state) {
  const ids=new Set();
  const visit=node=>{const props=node.userData?.road_object?.properties||{};for(const id of [props.image,...(props.units||[]).flatMap(u=>[u.plan_image,u.pano_image,u.pano_depth,u.pano_seg,...u.gallery||[]])])if(id && /^[0-9a-f]{64}$/.test(id))ids.add(id);for(const child of node.children||[])visit(child);};
  visit(state.scene.object);
  return ids;
}

export async function embedPropertyImages(state, fetcher=globalThis.fetch) {
  const ids=propertyImageIds(state);
  const previous=state.propertyImages||{};state.propertyImages={};
  for(const id of ids){
    if(previous[id]){state.propertyImages[id]=previous[id];continue;}
    const response=await fetcher(new URL('/api/property-images/'+id,import.meta.url));
    if(!response.ok)throw new Error('A building image is missing. Choose its image again before exporting.');
    const bytes=new Uint8Array(await response.arrayBuffer());
    const isJpeg=bytes.length>=2 && bytes[0]===255 && bytes[1]===216;
    const isPng=bytes.length>=4 && bytes[0]===137 && bytes[1]===80 && bytes[2]===78 && bytes[3]===71;
    if(!bytes.length || bytes.length>4*1048576 || (!isJpeg && !isPng))throw new Error('Cannot embed the building image. Choose its image again.');
    let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
    state.propertyImages[id]=`data:${isPng?'image/png':'image/jpeg'};base64,`+btoa(binary);
  }
  return state;
}

// This function is embedded verbatim. Keep it independent of the editor and module scope.
async function viewerRuntime() {
  const status = document.getElementById('status');
  // the loading screen's bar moves on with each loading step (and shows it)
  {const bar=document.getElementById('loadBar'),text=document.getElementById('loadText');let done=4;if(bar&&status&&typeof MutationObserver==='function')new MutationObserver(()=>{done+=(95-done)*.18;bar.style.width=done.toFixed(1)+'%';if(text)text.textContent=status.textContent;}).observe(status,{childList:true,characterData:true,subtree:true});}
  // road-scene-mobile.html sets this: the phone and tablet version (libs.mobile, web-mobile.js)
  const MOBILE = !!window.__roadMobile;
  try {
    // how far opening has got, in the box shown while the scene opens (reading is most of it)
    const loadingBox = document.getElementById('loading'), opening = loadingBox ? loadingBox.textContent : '';
    // A phone keeps no copy of the scene text once it is read. Only the desktop HTML cache
    // button reads it again, and it is offered only where a folder can be chosen.
    const release = MOBILE && !window.showDirectoryPicker;
    const share = (from, to) => f => {if (loadingBox && !loadingBox.hidden) loadingBox.textContent = opening + ' ' + Math.round((from + (to - from) * Math.min(1, f)) * 100) + ' %';};
    const {data,libs} = await READ_CACHED_WEB_STATE(document, async doc => {
      const data = await READ_WEB_STATE(doc, share(0, .8), {release});
      UNPACK_IMAGES(data.scene); await UNPACK_MESHES(data.scene, share(.8, .95), {release});
      return {data,libs:JSON.parse(doc.getElementById('road-libraries').textContent)};
    });
    if (release) for (const node of document.querySelectorAll('script[id^="road-payload-"]')) node.remove();
    const urls = [];
    const moduleURL = text => { const u = URL.createObjectURL(new Blob([text], {type: 'text/javascript'})); urls.push(u); return u; };
    const map = document.createElement('script'); map.type = 'importmap';
    // Render when still (libs.pathtracer): the tracer imports three-mesh-bvh and three's Pass by name
    const bvhURL = libs.bvh ? moduleURL(libs.bvh) : null;
    const lumenURL = libs.lumen ? moduleURL(libs.lumen) : null;
    const lookURL = libs.look ? moduleURL(lumenURL ? libs.look.replaceAll('./lumen-pass.js', lumenURL) : libs.look) : null;
    map.textContent = JSON.stringify({imports: {'three/core': moduleURL(libs.core), three: moduleURL(libs.three), 'road-controls': moduleURL(libs.controls),
      ...(lumenURL ? {'./lumen-pass.js': lumenURL} : {}),
      ...(lookURL ? {'./web-look.js': lookURL} : {}),
      ...(libs.pathtracer && bvhURL && libs.pass ? {'three-mesh-bvh': bvhURL, 'three/examples/jsm/postprocessing/Pass.js': moduleURL(libs.pass)} : {})}});
    document.head.appendChild(map);
    const THREE = await import('three');
    const {OrbitControls} = await import('road-controls');
    const mobileModule = MOBILE && libs.mobile ? await import(moduleURL(libs.mobile)) : null;
    let mobileLevel = mobileModule ? mobileModule.mobileQuality() : null, mobileQ = mobileModule ? mobileModule.MOBILE_QUALITY[mobileLevel] : null;
    // Desktop follows camera movement at up to 30 Hz; dynamic shadows are independently throttled.
    // Refit mobile cascades during orbit at 33 ms; waiting for camera settle leaves shadows outside the moving view.
    const lumenDepth = Math.max(0, Math.min(1, Number(data.lumen?.shadowDepth ?? 0.65)));
    const lumenBiasScale = data.lumen?.deepShadows ? Math.max(0.28, 0.55 - 0.25 * lumenDepth) : 1.0;
    const desktopShadowPresets = {low:{mapSize:1024,shadowRadius:1},medium:{mapSize:2048,shadowRadius:1.5},high:{mapSize:3072,shadowRadius:2.5},ultra:{mapSize:4096,shadowRadius:3}};
    const desktopShadow = desktopShadowPresets[data.shadowQuality] || desktopShadowPresets.medium;
    const liveShadowOptions = mobileQ ? (mobileQ.shadows ? {count: mobileQ.shadows, mapSize: mobileQ.mapSize, dynamicInterval: 100, updateInterval: 33, cameraSettleMs: 0, biasScale: lumenBiasScale} : {off: true}) : {...desktopShadow, updateInterval: 33, dynamicInterval: 80, biasScale: lumenBiasScale};
    // a phone bake (sky light in its light maps, the sun live): the sun's shadow is one map over the
    // whole scene, drawn again only when the sun or the scene changes, at every quality level
    const staticSize = !mobileQ ? 4096 : mobileLevel === 'high' ? 4096 : mobileLevel === 'medium' ? 2048 : 1024;
    // a desktop bake (full meshes, sky light baked): the desktop keeps its sharp live sun cascades
    const desktopBake = !!data.phoneBake && data.phoneBake.target === 'desktop' && !mobileQ && !data.phoneBake.withSun;
    const shadowOptions = desktopBake ? liveShadowOptions : data.phoneBake && !data.phoneBake.withSun ? {static: {mapSize: staticSize, cameraSettleMs: 80, dynamicInterval: 100, biasScale: lumenBiasScale}} : data.phoneBake ? {off: true} : liveShadowOptions;
    const renderer = new THREE.WebGLRenderer({antialias: !mobileQ, powerPreference:'high-performance', reversedDepthBuffer:data.rendering?.depthMode==='reversed'});
    if(libs.textureTranscoderJS)await INSTALL_TEXTURE_CODEC(THREE,renderer,libs);
    const scene = await new THREE.ObjectLoader().parseAsync(data.scene);
    RESTORE_TEXTURE_TRANSFORMS(scene);
    // the loader copied every mesh's arrays: a phone drops the unpacked copies it no longer needs
    if (release) for (const g of data.scene.geometries || []) if (g.data) g.data = null;
    let pickingModules;
    const preparePicking=async (root,quiet=false,lazy=MOBILE)=>{if(libs.bvh&&libs.picking){
      if(!quiet)status.textContent='Preparing high-poly navigation and selection…';
      const [bvh,picking]=await (pickingModules??=Promise.all([import(bvhURL),import(moduleURL(libs.picking))]));
      // phones (and floor meshes): a mesh's index is built lazily the first time a ray reaches it
      await picking.accelerateWebPicking(root,bvh,lazy?{lazy:true}:undefined);
    }};await preparePicking(scene);
    const applyRelief=root=>root.traverse(n=>{for(const m of [].concat(n.material||[]))if(m.userData.surface_relief){const r=m.userData.surface_relief;APPLY_SURFACE_RELIEF(THREE,m,r.channel===3?m.map:m.roughnessMap,r.depth_m,r.channel||2);}});applyRelief(scene);
    const waterTextures=new Set();scene.traverse(n=>{for(const m of [].concat(n.material||[]))if(m.userData.water_surface&&m.normalMap)waterTextures.add(m.normalMap);});
    // Match the source renderer. Forcing reversed depth changes polygon-offset
    // layering (especially the offset units) on otherwise identical road meshes.
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, mobileQ ? mobileQ.dpr : 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.AgXToneMapping;
    renderer.toneMappingExposure = data.exposure;
    // The look exported from the 3D tab (film, grade, LUT) plus Lumen Lighting & Shadows settings:
    // applied after every frame and independent of the lighting, so changing sun/sky keeps both.
    let grade = null, lighting = null;
    const setLook = async look => {grade?.dispose(); grade = null; if (!libs.look || (mobileQ && !mobileQ.look)) return; try {const {createWebLook} = await import(lookURL); grade = createWebLook(THREE, renderer, look || {settings:{}}, {mobile: !!mobileQ, dof: data.dof || null, lumen: data.lumen || null, sharp: data.camera?.sharp === false ? null : () => !floors?.handlesCamera && !heroMoving && !traffic?.settings?.enabled && !lighting?.isAnimating?.() && !document.hidden});} catch (error) {console.warn('Look / depth of field not applied:', error);}};
    await setLook(data.look);
    // sharp when still: anything the visitor does starts the picture's averaging again
    for (const type of ['pointerdown','pointerup','wheel','keydown','keyup','input','change','resize']) addEventListener(type, () => grade?.markDirty?.(), true);
    addEventListener('pointermove', () => grade?.markDirty?.(), true);   // hover highlights change the picture too
    let levelCamera = null;   // straight verticals (web-navigation.js), when the 3D tab exported them
    const present = () => { const back = data.camera?.vertical && levelCamera && !floors?.isWalking ? levelCamera(THREE, camera) : null; try { grade ? grade.render(scene, camera) : renderer.render(scene, camera); } finally { back?.(); } };
    renderer.shadowMap.enabled = data.phoneBake ? !data.phoneBake.withSun : (!mobileQ || mobileQ.shadows > 0); renderer.shadowMap.type = THREE.PCFShadowMap;
    document.getElementById('viewport').appendChild(renderer.domElement);
    const camera = new THREE.PerspectiveCamera(data.camera.fov, 1, data.camera.near, data.camera.far);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    let floors=null,walkSim=null,playTools=null,playPhotoMode=false;
    const {createWebNavigation,createSceneDepthController,levelCamera:level} = await import(moduleURL(libs.navigation));levelCamera=level||null;
    const depth=createSceneDepthController(THREE,camera,{target:()=>controls.target,clip:data.camera.clip});depth.setScene(scene);
    // Camera clip panel: Auto fits the scene; Manual uses the typed near/far (metres).
    {const panel=document.getElementById('clipPanel'),toggle=document.getElementById('clipToggle'),mode=document.getElementById('clipMode'),near=document.getElementById('clipNear'),far=document.getElementById('clipFar'),now=document.getElementById('clipNow');
     const fmt=v=>v>=100?String(Math.round(v)):v>=1?v.toFixed(2).replace(/\.?0+$/,''):v.toFixed(3).replace(/0+$/,'');
     const show=()=>{const c=depth.clip;if(document.activeElement!==mode)mode.value=c.mode;for(const [el,v] of [[near,c.mode==='manual'?c.near:camera.near],[far,c.mode==='manual'?c.far:camera.far]]){if(document.activeElement!==el)el.value=fmt(v);el.disabled=c.mode!=='manual';}now.textContent='Now: near '+fmt(camera.near)+' m · far '+fmt(camera.far)+' m'+(c.mode==='auto'?' (auto)':'');};
     const set=change=>{depth.setClip(change);depth.update();show();};
     let timer=null;const open=value=>{panel.hidden=!value;toggle.setAttribute('aria-expanded',String(value));clearInterval(timer);if(value){show();timer=setInterval(show,400);}};
     toggle.onclick=()=>{open(panel.hidden);toggle.blur();};document.getElementById('clipClose').onclick=()=>open(false);
     mode.onchange=()=>set(mode.value==='manual'&&depth.clip.mode==='auto'?{mode:'manual',near:+camera.near.toFixed(3)||1,far:Math.round(camera.far)}:{mode:mode.value});
     near.onchange=()=>set({near:+near.value});far.onchange=()=>set({far:+far.value});}
    const navigation = createWebNavigation(THREE, camera, controls, data.camera.navigation);
    navigation.setPickScene(scene);
    controls.mouseButtons.LEFT = null; // Left orbit uses the picked surface without recentering the view.
    renderer.domElement.addEventListener('pointerdown', event => {
      if(floors?.handlesCamera)return;if(event.button===0)controls.mouseButtons.LEFT=event.shiftKey ? THREE.MOUSE.PAN : null;
    }, {capture:true});
    const home = () => { camera.position.fromArray(data.camera.position); controls.target.fromArray(data.camera.target); controls.update(); navigation.constrain();depth.update(); };
    home();
    let _dcHighlightHelper = null, _dcHighlightTimer = null;
    window.__rtaFocusObjectByNameOrId = (query) => {
      if (!query) return false;
      const q = String(query).toLowerCase();
      let found = null;
      scene.traverse(n => {
        if (found) return;
        const ro = n.userData?.road_object;
        const ids = [ro?.copy_id, ro?.object_id, n.uuid, n.name].filter(Boolean).map(v => String(v).toLowerCase());
        if (ids.some(v => v === q || v.includes(q))) found = n;
      });
      if (!found) return false;
      const box = new THREE.Box3().setFromObject(found);
      if (box.isEmpty()) return false;
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      const radius = Math.max(4, size.length() * 0.65);
      const dir = camera.position.clone().sub(controls.target).normalize();
      if (dir.lengthSq() < 0.01) dir.set(1, 0.7, 1).normalize();
      const targetPos = center.clone().addScaledVector(dir, radius * 2.2);
      targetPos.y = Math.max(targetPos.y, center.y + radius * 0.6);
      const startPos = camera.position.clone(), startTgt = controls.target.clone();
      const t0 = performance.now(), dur = 680;
      const step = (now) => {
        const p = Math.min(1, (now - t0) / dur);
        const ease = 1 - Math.pow(1 - p, 3);
        camera.position.lerpVectors(startPos, targetPos, ease);
        controls.target.lerpVectors(startTgt, center, ease);
        controls.update(); depth.update();
        if (p < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
      if (_dcHighlightHelper) { scene.remove(_dcHighlightHelper); _dcHighlightHelper = null; }
      clearTimeout(_dcHighlightTimer);
      _dcHighlightHelper = new THREE.Box3Helper(box, 0x34f5c5);
      scene.add(_dcHighlightHelper);
      _dcHighlightTimer = setTimeout(() => { if (_dcHighlightHelper) { scene.remove(_dcHighlightHelper); _dcHighlightHelper = null; } }, 4000);
      return true;
    };
    const {setupWebLighting,createWebShadowController,setRoomLibrary,pauseRooms} = await import(moduleURL(libs.lighting));
    lighting = await setupWebLighting({THREE, scene, renderer, camera, controls, data, libs, moduleURL});
    const applyLevelInViewer = async lv => {
      if (!lv) return;
      const byCopy = new Map(), bySource = new Map();
      for (const it of lv.items || []) {
        byCopy.set(it.copy_id, it);
        if (it.source_copy_id) bySource.set(it.source_copy_id, it);
      }
      scene.traverse(n => {
        const ro = n.userData?.road_object;
        if (!ro) return;
        const match = byCopy.get(ro.copy_id) || bySource.get(ro.copy_id);
        if (!match) { n.visible = false; return; }
        n.visible = !!match.visible;
        if (!n.userData._lvlBaseMatrix) {
          n.updateMatrix();
          n.userData._lvlBaseMatrix = n.matrix.clone();
          const fp = ro.floor_pose;
          const qy = fp?.quaternion?.[1] || 0, qw = fp?.quaternion?.[3] ?? 1;
          n.userData._lvlBasePose = {
            position: fp?.position ? [...fp.position] : [0, 0, 0],
            rotation_deg: Math.atan2(2 * qy * qw, 1 - 2 * qy * qy) * 180 / Math.PI,
            scale: ro.floor_scale?.[0] || 1,
          };
        }
        const poseMat = p => {
          const a = (Number(p.rotation_deg) || 0) * Math.PI / 180, k = Number(p.scale) || 1;
          return new THREE.Matrix4().compose(
            new THREE.Vector3(...(p.position || [0, 0, 0])),
            new THREE.Quaternion(0, Math.sin(a / 2), 0, Math.cos(a / 2)),
            new THREE.Vector3(k, k, k)
          );
        };
        const P0 = poseMat(n.userData._lvlBasePose), P1 = poseMat(match);
        const L1 = new THREE.Matrix4().multiplyMatrices(P1, P0.invert()).multiply(n.userData._lvlBaseMatrix);
        L1.decompose(n.position, n.quaternion, n.scale);
        n.updateMatrix(); n.updateMatrixWorld(true);
        if ('object_group' in match) ro.object_group = match.object_group || '';
      });
      if (Array.isArray(lv.foliage)) {
        const folMap = new Map(lv.foliage.map(f => [f.object_id, !!f.visible]));
        scene.traverse(n => {
          const rf = n.userData?.rta_foliage;
          if (rf && rf.object_id) n.visible = folMap.has(rf.object_id) ? folMap.get(rf.object_id) : false;
        });
      }
      await lighting?.applyLevelLightingRules?.(lv.lighting || null);
      shadows?.invalidate?.();
      grade?.markDirty?.();
    };
    let clientEditor = null;
    if (libs.clientEditor) {
      try {
        const clientCode = lookURL ? libs.clientEditor.replaceAll('./web-look.js', lookURL) : libs.clientEditor;
        const {setupClientEditor} = await import(moduleURL(clientCode));
        clientEditor = setupClientEditor({THREE, scene, camera, controls, renderer, lighting, getGrade: () => grade, onGradeChange: () => grade?.markDirty?.(), home, levels: data.levels || null, activeLevel: data.activeLevel || 'main', onLevelSwitch: applyLevelInViewer, isFree: () => free, setFree: v => setFree(v), geoRef: data.geoRef || null});
      } catch (error) { console.warn('Client editor could not start:', error); }
    }
    if (Array.isArray(data.levels) && data.levels.length) {
      const initLv = data.levels.find(l => l.id === (data.activeLevel || 'main')) || data.levels[0];
      await lighting?.applyLevelLightingRules?.(initLv?.lighting || null);
    }
    // the room maps behind the glass (Parallax maps, 3D tab): each glass surface names its maps (userData.rta_rooms)
    if (data.interiors?.packages?.length) {
      const image = url => url ? new Promise(resolve => { const i = new Image(); i.onload = () => resolve(i); i.onerror = () => resolve(null); i.src = url; }) : null;
      const texture = img => { if (!img) return null; const t = new THREE.Texture(img); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t; };
      const entries = await Promise.all(data.interiors.packages.map(async m => ({id: m.id, day: texture(await image(m.day)), night: texture(await image(m.night)), depth: m.depth || 1})));
      setRoomLibrary(entries, data.interiors.layers);
    }
    const reflectionProbes=CREATE_REFLECTION_PROBES(THREE,{scene,renderer});reflectionProbes.set(data.reflectionProbes?.probes||[],data.reflectionProbes?.assets||{});
    let clouds = data.clouds?.enabled ? CREATE_CLOUD_LAYER(THREE, scene, data.clouds) : null;
    window.addEventListener('pagehide',event=>{if(!event.persisted){reflectionProbes.dispose();clouds?.dispose?.();}});
    // Traffic: the same simulation as the editor, from the exported lanes and options.
    let traffic = null;
    const setupTraffic = async d => {
      traffic?.dispose(); traffic = null;
      const t = d.traffic, on = document.getElementById('trafficToggle'), lanesButton = document.getElementById('trafficLanesToggle');
      on.hidden = lanesButton.hidden = !(t && t.streets && t.streets.length && libs.traffic);
      if (on.hidden) return;
      const {createTraffic} = await import(moduleURL(libs.traffic));
      traffic = createTraffic(THREE, {scene, settings: {...t.settings, show_lanes: false}, fleet: t.fleet || undefined});
      traffic.placed = t.placed || []; traffic.setNetwork(t.streets); traffic.setSettings({enabled: !!t.settings?.enabled});
      const sync = () => { on.setAttribute('aria-pressed', String(!!traffic.settings.enabled)); lanesButton.setAttribute('aria-pressed', String(!!traffic.settings.show_lanes)); };
      on.onclick = () => { traffic.setSettings({enabled: !traffic.settings.enabled}); sync(); on.blur(); };
      lanesButton.onclick = () => { traffic.setSettings({show_lanes: !traffic.settings.show_lanes}); sync(); lanesButton.blur(); };
      sync();
    };
    await setupTraffic(data);
    let shadows=createWebShadowController(THREE,scene,renderer,camera,controls,shadowOptions);

    // Plants: instanced fields with levels of detail and impostors, built from their templates
    // once their meshes are all there (a folder export loads them in patches).
    let plantFields = null, mobileCuller = null;
    const setupPlants = async () => {
      if (!libs.foliage) return;
      try {
        const {createFoliageFields} = await import(moduleURL(libs.foliage));
        plantFields?.dispose(); plantFields = createFoliageFields(THREE, scene); if (mobileQ) plantFields.setBias(mobileQ.plants);
        if (plantFields.fields.length) shadows?.invalidate();
      } catch (error) { console.warn('Plants not optimised:', error); }
    };
    if (!data.progressivePackage) await setupPlants();
    window.addEventListener('road-package-ready', setupPlants);
    window.addEventListener('pagehide',event=>{if(!event.persisted){mobileCuller?.dispose();lighting?.dispose();for(const url of urls)URL.revokeObjectURL(url);}});
    const keys = new Set(); let free = false,heroMoving=false,heroAbort=null;
    const charRuntime = null;   // the free camera has no character: Shift moves 4 x faster
    const mode = document.getElementById('mode');
    const clearKeys = () => keys.clear();
    const setFree = value => {
      if(floors?.isLocked||floors?.handlesCamera||heroMoving)return;free = value; clearKeys(); controls.enabled = !free;
      document.getElementById('speed').disabled = !free;
      mode.setAttribute('aria-pressed', String(free)); mode.textContent = MOBILE ? (free ? 'Orbit' : 'Walk') : free ? 'Orbit view' : 'Free camera';
      if (MOBILE) mode.dataset.icon = free ? '🧭' : '🚶';
      const ch = document.getElementById('simCrosshair'), lh = document.getElementById('simLookHint');
      if (ch) ch.hidden = !free || !!window.__rtaSimMatEditing;
      if (lh) lh.hidden = !free || !!window.__rtaSimMatEditing;
      status.textContent = MOBILE ? (free ? 'Drag to look · Joystick to walk · ▲ ▼ up and down · Tap a building' : 'Drag to orbit · Pinch to zoom · Two fingers to pan · Tap a building')
        : free ? 'Drag to look · WASD move · Q/E down/up · Shift faster' : 'Drag to orbit under cursor · Scroll towards cursor · Click a building for info';
    };
    mode.onclick = () => { setFree(!free); mode.blur(); };
    renderer.domElement.addEventListener('wheel', event => {
      if(floors?.handlesCamera||floors?.isLocked||heroMoving){event.preventDefault();return;}
      event.preventDefault();
      navigation.zoom(event.deltaY, event.deltaMode, event.clientX, event.clientY, renderer.domElement.getBoundingClientRect(), free);
    }, {passive: false});
    document.getElementById('home').onclick = () => { if(heroMoving)return;if(floors?.handlesCamera)floors.close();setFree(false); home(); };
    document.getElementById('fullscreen').onclick = async () => {
      try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); }
      catch (_) { status.textContent = 'Fullscreen is unavailable in this browser.'; }
    };
    // Desktop: every scene control sits in the menu (three lines that turn into a cross); the panels it
    // opens float over the scene and move by their title bar. The phone keeps its bottom toolbar.
    if (!MOBILE) {
      const menuButton = document.getElementById('menuToggle'), menu = document.getElementById('sceneMenu');
      if (menuButton && menu) {
        const speeds = document.querySelector('header .hdr-speeds'); if (speeds) menu.append(speeds);
        [...menu.children].forEach((b, i) => b.style.setProperty('--i', i));
        const openMenu = open => { menu.classList.toggle('open', open); if (!open) menu.classList.remove('wizard-open'); menuButton.setAttribute('aria-expanded', String(open)); menuButton.setAttribute('aria-label', open ? 'Close menu' : 'Open menu'); };
        menuButton.onclick = () => { openMenu(!menu.classList.contains('open')); menuButton.blur(); };
        // a control that opens a panel closes the menu, so the panel is not covered; on/off switches keep it open
        menu.addEventListener('click', e => { const b = e.target.closest('button'); if (b && b.parentElement === menu && b.id !== 'clientEditorToggle' && !b.hasAttribute('aria-pressed')) openMenu(false); });
        window.addEventListener('keydown', e => { if (e.key === 'Escape' && menu.classList.contains('open')) openMenu(false); });
      }
      const moved = new Set();
      const keepInside = panel => {
        if (!panel.style.left) return;
        panel.style.left = Math.max(8, Math.min(innerWidth - panel.offsetWidth - 8, parseFloat(panel.style.left))) + 'px';
        panel.style.top = Math.max(8, Math.min(innerHeight - 48, parseFloat(panel.style.top))) + 'px';
      };
      const draggable = (panel, handle) => {
        if (!panel || !handle) return;
        handle.classList.add('rta-drag-handle');
        let drag = null;
        const move = e => { if (!drag) return; e.preventDefault(); panel.style.left = (e.clientX - drag.dx) + 'px'; panel.style.top = (e.clientY - drag.dy) + 'px'; keepInside(panel); };
        const end = () => { if (!drag) return; drag = null; document.body.classList.remove('rta-dragging'); removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); };
        handle.addEventListener('pointerdown', e => {
          if (e.button !== 0 || e.target.closest('button,input,select,textarea,a,summary,label')) return;
          e.preventDefault();
          const x = panel.offsetLeft, y = panel.offsetTop;
          panel.style.inset = 'auto'; panel.style.left = x + 'px'; panel.style.top = y + 'px';
          drag = { dx: e.clientX - x, dy: e.clientY - y }; moved.add(panel);
          document.body.classList.add('rta-dragging');
          addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
        });
      };
      const byId = id => document.getElementById(id);
      draggable(byId('buildingSearchPanel'), byId('buildingSearchPanel')?.querySelector('h2'));
      draggable(byId('buildingInfoPanel'), byId('buildingInfoPanel')?.querySelector('.bi-hero'));
      draggable(byId('viewsPanel'), byId('viewsPanel')?.querySelector('h2'));
      draggable(byId('clipPanel'), byId('clipPanel')?.querySelector('h2'));
      draggable(byId('floorExplorer'), byId('floorExplorerHeader'));
      addEventListener('resize', () => moved.forEach(keepInside));
    }
    const movementKeys = new Set(['w','a','s','d','q','e','arrowup','arrowdown','arrowleft','arrowright','shift']);
    window.addEventListener('keydown', e => {
      if (window.__rtaSimMatEditing) return;
      if (e.key === 'Escape') { setFree(false); return; }
      if (e.target.closest('input,textarea,select,button') || !free || !movementKeys.has(e.key.toLowerCase())) return;
      e.preventDefault(); keys.add(e.key.toLowerCase());
    });
    window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', clearKeys);
    document.addEventListener('visibilitychange', clearKeys);
    let dragging = false, lastX = 0, lastY = 0;
    renderer.domElement.addEventListener('pointerdown', e => {
      if(playPhotoMode)return; // OrbitControls owns orbit/pan while Photo Mode is active.
      if(floors?.handlesCamera)return;if (e.button !== 0 || (!free && e.shiftKey)) return;
      if(!free||window.__rtaSimMatEditing)navigation.beginOrbit(e.clientX,e.clientY,renderer.domElement.getBoundingClientRect());
      dragging = true; lastX = e.clientX; lastY = e.clientY; renderer.domElement.setPointerCapture(e.pointerId);
    });
    renderer.domElement.addEventListener('pointerup', () => { dragging = false; });
    renderer.domElement.addEventListener('pointercancel', () => { dragging = false; });
    renderer.domElement.addEventListener('lostpointercapture', () => { dragging = false; });
    const angles = new THREE.Euler(0, 0, 0, 'YXZ');
    renderer.domElement.addEventListener('pointermove', e => {
      if(playPhotoMode)return; // Avoid competing with OrbitControls' pointer gesture handlers.
      if(floors?.handlesCamera)return;if (!dragging) return;
      if(!free||window.__rtaSimMatEditing){navigation.orbit(e.clientX-lastX,e.clientY-lastY,renderer.domElement.clientHeight);lastX=e.clientX;lastY=e.clientY;return;}
      angles.setFromQuaternion(camera.quaternion, 'YXZ');
      angles.y -= (e.clientX - lastX) * 0.003;
      angles.x = THREE.MathUtils.clamp(angles.x - (e.clientY - lastY) * 0.003, -Math.PI * 0.49, Math.PI * 0.49);
      camera.quaternion.setFromEuler(angles); lastX = e.clientX; lastY = e.clientY;
      controls.target.copy(camera.position).addScaledVector(camera.getWorldDirection(new THREE.Vector3()), 10);
    });
    const speed = document.getElementById('speed');
    speed.oninput = () => { document.getElementById('speedValue').textContent = speed.value + ' m/s'; };
    const scrollSpeed = document.getElementById('scrollSpeed');
    scrollSpeed.oninput = () => {document.getElementById('scrollSpeedValue').textContent = navigation.setScrollSpeed(scrollSpeed.value) + '×';};
    const resize = () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
    window.addEventListener('resize', resize); resize();
    let before = performance.now();
    document.addEventListener('visibilitychange',()=>{before=performance.now();clearKeys();});
    const move = new THREE.Vector3(), forward = new THREE.Vector3(), right = new THREE.Vector3();
    const colRay = new THREE.Raycaster(), colDir = new THREE.Vector3(), colAxisMove = new THREE.Vector3();
    let colliderApi = null;
    if (libs.colliderUtils) {
      try { colliderApi = await import(moduleURL(libs.colliderUtils)); } catch (e) { console.warn('Collider runtime unavailable:', e); }
    }
    const collectColliderMeshes = () => {
      if (!colliderApi) return [];
      const out = [];
      scene.traverseVisible(n => {
        if (!n.isMesh || n.userData?.webSelectionOverlay || n.userData?.rta_runtime) return;
        const c = colliderApi.resolveNodeCollider(n);
        if (c && c.enabled && !c.isTrigger) out.push(n);
      });
      return out;
    };
    let mobileKit = null;
    // Render when still (web-still-render.js): path traced once the camera rests (desktop), or by
    // its button (phones); only in files exported with it
    let still = null;
    if (data.stillRender && libs.still && libs.pathtracer && libs.denoise && libs.oidn) {
      try {
        const {createStillRender} = await import(moduleURL(libs.still));
        still = createStillRender(THREE, {renderer, scene, camera, present, mobile: MOBILE, focus: () => controls.target, grade: () => grade,
          // not while the Sun & sky panel is open: the light is being set, and tracing each pause
          // would swap the live and the traced light back and forth
          busy: () => !!traffic?.settings?.enabled || !!floors?.isOpen || !!floors?.handlesCamera || heroMoving || keys.size > 0 || !!walkSim?.on || document.getElementById('clientEditorPanel')?.hidden === false || document.getElementById('lightingPanel')?.hidden === false,
          load: async () => {
            const [tracer, denoise] = await Promise.all([import(moduleURL(libs.pathtracer)), import(moduleURL(libs.denoise))]);
            return {WebGLPathTracer: tracer.WebGLPathTracer, Denoiser: denoise.Denoiser, weightsURL: 'data:application/octet-stream;base64,' + libs.oidn};
          }});
      } catch (error) { console.warn('Render when still could not start:', error); }
    }
    const lightSun = scene.children.find(o => o.isDirectionalLight && (o.castShadow || o.userData.sunCascades));
    const lightSignature = () => [lightSun?.position.x, lightSun?.position.y, lightSun?.position.z, lightSun?.intensity, lightSun?.color.getHex(), scene.environment?.uuid, scene.environmentIntensity, scene.background?.uuid, scene.backgroundIntensity, scene.environmentRotation?.y, renderer.toneMappingExposure].join();
    let lastLightSig = '';
    renderer.setAnimationLoop(now => {
      if(document.hidden||window.__rtaVideoLoaderActive){before=now;return;}
      // phones: no redrawing while nothing moves (battery, heat)
      if(mobileKit&&!mobileKit.wantsFrame(now,{dynamic:!!still?.active||!!traffic?.settings?.enabled||!!floors?.handlesCamera||heroMoving||!!floors?.isOpen||!!mobileCuller?.pending||!!lighting?.isAnimating?.(),animated:waterTextures.size>0||!!clouds?.getSettings?.()?.enabled})){before=now;return;}
      for(const t of waterTextures)t.offset.set(now*.000014,now*.000009);
      floors?.tick(now);
      if(floors?.isOpen){before=now;return;}
      if(floors?.isLocked||heroMoving){before=now;lighting?.tick();clouds?.update(0.016,camera);plantFields?.update(camera);mobileCuller?.update(now,camera);depth.update();shadows.tick({dynamic:!!traffic?.settings?.enabled||!!floors?.handlesCamera||heroMoving});mobileKit?.frame(now);present();return;}
      const dt = Math.min((now - before) / 1000, 0.05); before = now;
      traffic?.update(dt);
      clouds?.update(dt, camera);
      clientEditor?.walkMaterials?.update(!!walkSim?.on);
      if (walkSim?.on && !playPhotoMode) walkSim.step(dt);
      else if ((free || playPhotoMode) && !window.__rtaSimMatEditing) {
        camera.getWorldDirection(forward); forward.y = 0;
        if (forward.lengthSq() < 1e-8) forward.set(0, 0, -1); forward.normalize();
        right.crossVectors(forward, camera.up).normalize(); move.set(0, 0, 0);
        if (keys.has('w') || keys.has('arrowup')) move.add(forward);
        if (keys.has('s') || keys.has('arrowdown')) move.sub(forward);
        if (keys.has('d') || keys.has('arrowright')) move.add(right);
        if (keys.has('a') || keys.has('arrowleft')) move.sub(right);
        if (keys.has('e')) move.y += 1; if (keys.has('q')) move.y -= 1;
        const charAct = charRuntime?.update(dt, { isMoving: move.lengthSq() > 0 })?.activeType;
        const speedMul = charAct?.speedMul > 0 ? charAct.speedMul : (keys.has('shift') ? 4 : 1);
        if (move.lengthSq()) {
          move.normalize().multiplyScalar(Number(speed.value) * dt * speedMul);
          const colMeshes = colliderApi && (Math.abs(move.x) > 1e-6 || Math.abs(move.z) > 1e-6) ? collectColliderMeshes() : [];
          if (colMeshes.length) {
            const safeMove = new THREE.Vector3(0, move.y, 0);
            for (const axis of ['x', 'z']) {
              const dist = Math.abs(move[axis]);
              if (dist < 1e-6) continue;
              colDir.set(axis === 'x' ? Math.sign(move.x) : 0, 0, axis === 'z' ? Math.sign(move.z) : 0);
              const blocked = colliderApi.checkColliderWall(THREE, colRay, camera.position, colDir, dist + 0.32, colMeshes, { radius: 0.25 })
                || colliderApi.checkColliderWall(THREE, colRay, colAxisMove.copy(camera.position).add(new THREE.Vector3(0, -0.75, 0)), colDir, dist + 0.32, colMeshes, { radius: 0.25 });
              if (!blocked) safeMove[axis] = move[axis];
            }
            if (safeMove.lengthSq()) navigation.translate(safeMove);
          } else {
            navigation.translate(move);
          }
        }
      } else if(controls.enabled)controls.update();
      if (playPhotoMode && controls.enabled) controls.update();
      if(!floors?.handlesCamera&&(free||controls.enabled))navigation.constrain();
      plantFields?.update(camera);mobileCuller?.update(now,camera);
      depth.update();
      if (lighting) lighting.tick();
      shadows.tick({dynamic:!!traffic?.settings?.enabled||!!floors?.handlesCamera||heroMoving});
      // Sharp when still: any change of the light (the sun turned, a sky built in the background, a
      // strength) starts its picture again, so a finished picture never stays up in the old light
      if(grade){const sig=lightSignature();if(sig!==lastLightSig){lastLightSig=sig;grade.markDirty?.();}}
      // Adaptive DPR changes resize (and clear) the WebGL drawing buffer. Apply them before
      // presenting this frame so the canvas is never left blank until the next animation tick.
      mobileKit?.frame(now);
      if(still?.frame(now))return;
      present();
    });
    setFree(false);
    if(mobileModule)mobileKit=mobileModule.setupMobileViewer({THREE,renderer,camera,controls,navigation,isFree:()=>free,setFree,quality:mobileLevel,onQualityChange:async(level,q)=>{
      mobileLevel=level;mobileQ=q;
      const nextOptions=data.phoneBake&&!data.phoneBake.withSun?{static:{mapSize:level==='high'?4096:level==='medium'?2048:1024,cameraSettleMs:80,dynamicInterval:100}}:data.phoneBake?{off:true}:q.shadows?{count:q.shadows,mapSize:q.mapSize,dynamicInterval:100,updateInterval:33,cameraSettleMs:0}:{off:true};
      renderer.shadowMap.enabled=data.phoneBake?!data.phoneBake.withSun:q.shadows>0;
      shadows?.dispose?.();shadows=createWebShadowController(THREE,scene,renderer,camera,controls,nextOptions);
      plantFields?.setBias(q.plants);mobileCuller?.setMaxDistance(q.cullDistance);await setLook(data.look);shadows?.invalidate?.();
    }});
    const {setupWebSelection}=await import(moduleURL(libs.selection));
    const {setupBuildingSearch,frameBuilding}=await import(moduleURL(libs.search));
    const {animateFloorCamera}=await import(moduleURL(libs.floors));
    const focusBuilding=async bounds=>{
      heroAbort?.abort();heroMoving=false;setFree(false);heroMoving=true;controls.enabled=false;renderer.domElement.style.pointerEvents='none';
      const controller=new AbortController();heroAbort=controller;
      const center=bounds.getCenter(new THREE.Vector3()),size=bounds.getSize(new THREE.Vector3()),radius=Math.max(size.length()/2,2),aspect=Math.max(.4,MOBILE?innerWidth/(innerHeight*.55):(innerWidth-350)/innerHeight),angle=Math.min(THREE.MathUtils.degToRad(camera.fov)/2,Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov)/2)*aspect));
      const position=center.clone().addScaledVector(new THREE.Vector3(1,.65,1).normalize(),radius/Math.sin(angle)*1.12);
      const done=await animateFloorCamera({camera,controls,position,target:center,duration:matchMedia('(prefers-reduced-motion: reduce)').matches?0:1400,signal:controller.signal});
      if(heroAbort===controller){heroMoving=false;controls.enabled=true;renderer.domElement.style.pointerEvents='';if(done)navigation.constrain();}
      return done;
    };
    // Views saved in the 3D tab: the Views button lists them; a click flies there
    {const shots=(Array.isArray(data.shots)?data.shots:[]).filter(s=>Array.isArray(s?.position)&&s.position.length===3&&s.position.every(Number.isFinite)&&Array.isArray(s?.target)&&s.target.length===3&&s.target.every(Number.isFinite)).slice(0,60);
     const toggle=document.getElementById('viewsToggle'),panel=document.getElementById('viewsPanel'),list=document.getElementById('viewsList');
     if(shots.length&&toggle&&panel){
       toggle.hidden=false;const show=on=>{panel.hidden=!on;toggle.setAttribute('aria-expanded',String(on));};
       toggle.onclick=()=>show(panel.hidden);document.getElementById('viewsClose').onclick=()=>show(false);
       list.replaceChildren(...shots.map((s,i)=>{const li=document.createElement('li'),b=document.createElement('button');b.type='button';b.textContent=String(s.name||'View '+(i+1)).slice(0,60);
         b.onclick=async()=>{if(heroMoving)return;if(floors?.handlesCamera)floors.close();setFree(false);heroAbort?.abort();const controller=new AbortController();heroAbort=controller;heroMoving=true;controls.enabled=false;
           list.querySelectorAll('button').forEach(x=>x.setAttribute('aria-current',String(x===b)));if(innerWidth<=650)show(false);
           if(Number.isFinite(s.fov)){camera.fov=Math.min(120,Math.max(5,s.fov));camera.updateProjectionMatrix();}
           const done=await animateFloorCamera({camera,controls,position:new THREE.Vector3(...s.position),target:new THREE.Vector3(...s.target),duration:matchMedia('(prefers-reduced-motion: reduce)').matches?0:1600,signal:controller.signal});
           if(heroAbort===controller){heroMoving=false;controls.enabled=true;if(done)depth.update();}};
         li.append(b);return li;}));
     }}
    window.addEventListener('road-building-cleared',()=>{heroAbort?.abort();heroMoving=false;renderer.domElement.style.pointerEvents='';});
    let selection=setupWebSelection({THREE,scene,camera,renderer,propertyImages:data.propertyImages||{},onVisibilityChange:()=>{shadows.invalidate();depth.setScene(scene);},onSelect:focusBuilding});
    const setupMobileCulling=async()=>{mobileCuller?.dispose();mobileCuller=null;if(!MOBILE||!libs.culling)return;try{const {createMobileSceneCuller}=await import(moduleURL(libs.culling));mobileCuller=createMobileSceneCuller(THREE,selection,{scene,maxDistance:mobileQ?.cullDistance||1400,updateInterval:33,batchSize:128});}catch(error){console.warn('Mobile visibility optimisation unavailable:',error);}};
    await setupMobileCulling();
    let search=setupBuildingSearch({selection,onFocus:()=>{}});
    const {setupWebFloors}=await import(moduleURL(libs.floors));
    // Baked ERT: light baked in 3ds Max for some floors (data.bakedErt), read only when its floor is
    // opened. With the HTML cache on, each file is also kept in a folder of its own beside the cache
    // files (road-agent-baked-light), read from there next time; files no longer in the scene go.
    const bakedFolder=async()=>{
      try{if(!window.indexedDB)return null;const identity=location.origin+location.pathname;
        const db=await new Promise((ok,no)=>{const r=indexedDB.open('road-agent-html-cache-folders',1);r.onupgradeneeded=()=>r.result.createObjectStore('folders');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});
        const folder=await new Promise((ok,no)=>{const tx=db.transaction('folders','readonly'),r=tx.objectStore('folders').get(identity);r.onsuccess=()=>ok(r.result||null);r.onerror=()=>no(r.error);tx.oncomplete=()=>db.close();});
        if(!folder||await folder.queryPermission({mode:'readwrite'})!=='granted')return null;
        return await folder.getDirectoryHandle('road-agent-baked-light',{create:true});
      }catch{return null;}
    };
    const setupBakedLight=async()=>{
      if(!libs.baked||!data.bakedErt||!Object.keys(data.bakedErt).length)return null;
      const {createBakedLight}=await import(moduleURL(libs.baked));let pruned=false;
      const decode=text=>{const binary=atob(text),bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);return bytes;};
      return createBakedLight(THREE,{load:async(oid,number)=>{
        const record=data.bakedErt?.[oid]?.floors?.[number];if(!record?.data)return null;
        const name=String(record.hash||'').replace(/[^0-9a-f]/g,'').slice(0,64)+'.ert',folder=name.length>4?await bakedFolder():null;
        if(folder){
          if(!pruned){pruned=true;const keep=new Set(Object.values(data.bakedErt).flatMap(e=>Object.values(e.floors||{}).map(f=>String(f.hash)+'.ert')));try{for await(const [key] of folder.entries())if(!keep.has(key))await folder.removeEntry(key);}catch{}}
          try{const file=await (await folder.getFileHandle(name)).getFile();if(file.size===record.bytes)return {bytes:new Uint8Array(await file.arrayBuffer()),placement:record.placement,hash:record.hash,exposure:record.exposure||0};}catch{}
        }
        const bytes=decode(record.data);
        if(folder){try{const handle=await folder.getFileHandle(name,{create:true}),w=await handle.createWritable();await w.write(bytes);await w.close();}catch{}}
        return {bytes,placement:record.placement,hash:record.hash,exposure:record.exposure||0};
      },onChange:()=>{shadows?.invalidate?.();grade?.markDirty?.();}});
    };
    const baked=await setupBakedLight().catch(error=>{console.warn('Baked light unavailable:',error);return null;});
    // the unit walk's interior (ui/interior-runtime.js): lights, doors, objects to pick up and place, seats
    let interior=null;
    const setupInterior=async()=>{
      interior?.dispose?.();interior=null;if(!libs.interior)return;
      try{const {createInterior}=await import(moduleURL(libs.interior));interior=createInterior(THREE,{root:scene,config:data.interiorSetup||{},overlay:document.getElementById('viewport'),invalidate:()=>{shadows?.invalidate?.();grade?.markDirty?.();},surfaces:()=>walkSim?.on?scene.children.filter(o=>o.name!=='WeatherRain'&&o.name!=='__rta_material_packages__'&&!o.userData?.webSelectionOverlay&&!o.userData?.rta_runtime&&!o.isLight&&!o.isCamera):(floors?.walkSurfaces?.()||[]),bakedLamp:(names,on)=>baked?.lamp?.(names,on)===true});}
      catch(error){console.warn('Interior unavailable:',error);}
    };
    await setupInterior();
    floors=setupWebFloors({THREE,OrbitControls,selection,data,baked,interior,unpackScene:json=>UNPACK_MESHES(json),city:{scene,camera,controls,renderer,isFree:()=>free,pauseRooms,offscreen:()=>!!grade,prepareFloor:root=>preparePicking(root,true,true)},onOpen:()=>setFree(false),onClose:value=>setFree(value)});
    // The walk simulation (ui/walk-sim.js), as Play in the 3D tab: from the scene's start point at eye
    // height, W A S D walk, the mouse looks, Shift runs, walls and colliders stop the walker, the
    // scene's interior works; Esc stops and the camera goes back. Desktop only (keys and the mouse).
    walkSim=null;
    if(libs.walkSim&&libs.colliderUtils&&libs.foliage&&libs.characterEngine&&!MOBILE){
      try{
        const url=text=>JSON.stringify(moduleURL(text));
        const code=libs.walkSim.replaceAll("'./collider-utils.js'",url(libs.colliderUtils)).replaceAll("'./foliage-field.js'",url(libs.foliage)).replaceAll("'./character-anim-engine.js'",url(libs.characterEngine));
        const {createWalkSim}=await import(moduleURL(code));
        const doc={walk_start:data.walkStart||null,character:data.character||null};
        walkSim=createWalkSim(THREE,{viewer:true,host:renderer.domElement,renderer:()=>renderer,camera:()=>camera,controls:()=>controls,world:()=>scene,colliders:()=>[scene],doc:()=>doc,
          note:text=>{status.textContent=text;},invalidate:()=>{},hidden:()=>false,floorView:()=>!!(floors?.isOpen||floors?.handlesCamera||floors?.isLocked||heroMoving),
          transformMode:()=>'translate',otherGizmo:()=>false,clearSelection:()=>{},onKey:e=>(playTools?.key?.(e)===true)||(clientEditor?.walkMaterials?.key(e)===true),
          beforePlay:()=>{setFree(false);clearKeys();selection?.clear?.();playTools?.onStart?.();},afterStop:()=>playTools?.onStop?.(),
          interior:{start:cam=>{if(!interior||!data.interiorSetup)return null;interior.begin({camera:cam,metre:1,contains:()=>true});return interior;},stop:()=>{if(interior?.walking)interior.end();}}});
        clientEditor?.walkMaterials?.attach(walkSim);
        addEventListener('keydown',e=>{if(e.altKey&&e.code==='KeyP'&&!e.ctrlKey&&!e.metaKey&&!walkSim.on&&!e.target?.closest?.('input,textarea,select,[contenteditable]')){e.preventDefault();walkSim.start();}});
      }catch(error){walkSim=null;console.warn('Walk simulation unavailable:',error);}
    }
    {const play=document.getElementById('cePlayWalk'),tab=document.querySelector('[data-ce-tab="walk"]');
      if(play&&walkSim)play.onclick=()=>{document.getElementById('sceneMenu')?.classList.remove('open','wizard-open');document.getElementById('menuToggle')?.setAttribute('aria-expanded','false');walkSim.start();};
      else if(tab)tab.hidden=true;}
    // Public extension point for future UI, hotspots, selection and scene interactions.
    // Play-only TAB tools: reuse the existing GPS, lighting, look and camera controls.
    const setupPlayTools=()=>{
    if(walkSim&&clientEditor){
      const style=document.createElement('style');style.id='rtaPlayToolsStyle';
      style.textContent='#rtaPlayTools{position:fixed;z-index:80;left:14px;top:14px;bottom:14px;width:min(430px,calc(100vw - 28px));display:grid;grid-template-columns:116px minmax(0,1fr);grid-template-rows:auto minmax(0,1fr);gap:9px;padding:12px;border:1px solid #ffffff25;border-radius:18px;background:rgba(8,15,24,.95);backdrop-filter:blur(18px);color:#e2e8f0;box-shadow:0 24px 70px #0009;font:13px/1.4 system-ui,sans-serif}#rtaPlayTools[hidden]{display:none!important}#rtaPlayTools .rpt-head{grid-column:1/-1;display:flex;align-items:center;gap:8px;padding:2px 2px 9px;border-bottom:1px solid #ffffff18}#rtaPlayTools .rpt-head strong{flex:1;color:#6ee7d1;font-size:13px;letter-spacing:.08em;text-transform:uppercase}#rtaPlayTools .rpt-head span{font-size:11px;color:#94a3b8}#rtaPlayTools button{color:inherit;cursor:pointer}#rtaPlayTools .rpt-close{width:30px;height:30px;border:1px solid #ffffff20;border-radius:9px;background:#ffffff0c;font-size:18px}#rtaPlayTools .rpt-nav{display:flex;flex-direction:column;gap:5px;overflow:auto}#rtaPlayTools .rpt-nav button{width:100%;text-align:left;padding:10px 8px;border:1px solid transparent;border-radius:10px;background:#ffffff08;font-size:12px}#rtaPlayTools .rpt-nav button[aria-pressed=true]{border-color:#34f5c577;background:#34f5c51c;color:#8ff8df}#rtaPlayTools .rpt-content{min-width:0;min-height:0;overflow:auto;padding:2px 4px 4px 0}#rtaPlayTools [data-rpt-section][hidden]{display:none!important}#rtaPlayTools .rpt-intro{padding:12px;border:1px solid #ffffff18;border-radius:12px;background:#ffffff08}#rtaPlayTools .rpt-intro h3{margin:0 0 5px;font-size:14px}#rtaPlayTools .rpt-intro p{margin:0;color:#94a3b8;font-size:12px}#rtaPlayTools .rpt-action{display:block;width:100%;margin-top:9px;padding:10px 11px;border:1px solid #ffffff1c;border-radius:10px;background:#ffffff0b;text-align:left;font-size:12px}#rtaPlayTools .rpt-action small{display:block;color:#94a3b8;margin-top:2px}#rtaPlayTools .rpt-section-title{margin:4px 0 10px;font-size:12px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:#6ee7d1}#rtaPlayTools #lightQuickBar{position:static;top:auto;right:auto;z-index:auto;width:max-content;max-width:100%;margin:0 0 12px;padding:4px;background:#ffffff0b}#rtaPlayTools #lightQuickBar button{width:34px;height:34px}#rtaPlayTools #lightingPanel{display:none!important}#rtaPlayTools #lightingToggle{display:none!important}#rtaPlayTools .weather-icons{grid-template-columns:repeat(4,minmax(0,1fr));margin:4px 0 12px}#rtaPlayTools .lp-sec{margin-top:12px;padding:10px 0 0;border-top:1px solid #ffffff18}#rtaPlayTools .lp-sec-title{margin:0 0 7px;color:#94a3b8;font-size:10px;letter-spacing:.1em;text-transform:uppercase}#rtaPlayTools label{display:block;margin:10px 0;color:#cbd5e1;font-size:12px}#rtaPlayTools label span{float:right;color:#94a3b8}#rtaPlayTools input[type=range]{display:block;width:100%;margin-top:6px;accent-color:#34f5c5}#rtaPlayTools select{display:block;width:100%;margin-top:5px;padding:7px;border:1px solid #ffffff24;border-radius:8px;background:#14202c;color:#fff}#rtaPlayTools #gpsRouteHud,#rtaPlayTools #ridePopover{position:static;inset:auto;display:flex;flex-wrap:wrap;width:100%;max-width:none;margin-top:10px;box-sizing:border-box}#rtaPlayTools #ridePopover{display:block}#rtaPlayTools #ridePopover[hidden],#rtaPlayTools #gpsRouteHud[hidden]{display:none!important}#rtaPlayTools [data-ce-pane="measure"],#rtaPlayTools [data-ce-pane="look"],#rtaPlayTools [data-ce-pane="camera"]{display:block}#rtaPlayTools [data-ce-pane="measure"][hidden],#rtaPlayTools [data-ce-pane="look"][hidden],#rtaPlayTools [data-ce-pane="camera"][hidden]{display:none!important}#rtaPlayTools .rpt-buildings{display:flex;flex-direction:column;gap:6px;max-height:62vh;overflow:auto}#rtaPlayTools .rpt-buildings button{padding:9px 10px;border:1px solid #ffffff16;border-radius:9px;background:#ffffff08;text-align:left}#rtaPlayTools .rpt-buildings strong{display:block;font-size:12px}#rtaPlayTools .rpt-buildings small{display:block;color:#94a3b8;font-size:10px;margin-top:2px}#rtaPlayTools .rpt-search{width:100%;box-sizing:border-box;padding:9px 10px;margin:0 0 8px;border:1px solid #ffffff24;border-radius:9px;background:#ffffff0a;color:#fff}#rtaPlayTools .rpt-photo-hint{padding:8px 10px;margin:8px 0;border-radius:9px;background:#ffffff09;color:#94a3b8;font-size:11px}#rtaPlayTools .rpt-photo-actions{display:grid;grid-template-columns:1fr 1fr;gap:7px;margin:10px 0}#rtaPlayTools .rpt-photo-actions button{padding:10px;border:1px solid #34f5c577;border-radius:9px;background:#34f5c51c;color:#8ff8df;font-weight:650}#rtaPlayTools .rpt-photo-actions .secondary{border-color:#ffffff24;background:#ffffff0a;color:#e2e8f0}body.rta-play-photo #simCrosshair,body.rta-play-photo #simLookHint{display:none!important}body[data-rta-play] #clientEditorToggle{display:none!important}@media(max-width:650px){#rtaPlayTools{left:8px;top:8px;bottom:8px;width:calc(100vw - 16px);grid-template-columns:90px minmax(0,1fr);gap:7px;padding:9px}#rtaPlayTools .rpt-nav button{padding:9px 6px;font-size:11px}}';
      document.head.append(style);
      const panel=document.createElement('aside');panel.id='rtaPlayTools';panel.hidden=true;panel.setAttribute('aria-label','Play simulation tools');
      panel.innerHTML='<div class="rpt-head"><strong>Play Simulation</strong><span>Tab to close</span><button type="button" class="rpt-close" aria-label="Close tools">×</button></div><nav class="rpt-nav" aria-label="Simulation features"><button type="button" data-rpt-tab="home" aria-pressed="true">⌂ Overview</button><button type="button" data-rpt-tab="materials" aria-pressed="false">◈ Materials</button><button type="button" data-rpt-tab="gps" aria-pressed="false">⌖ GPS</button><button type="button" data-rpt-tab="day" aria-pressed="false">☼ Day Time</button><button type="button" data-rpt-tab="buildings" aria-pressed="false">▥ Buildings</button><button type="button" data-rpt-tab="photo" aria-pressed="false">▣ Photo Mode</button><button type="button" data-rpt-tab="weather" aria-pressed="false">☁ Weather</button></nav><div class="rpt-content"><section data-rpt-section="home"><div class="rpt-intro"><h3>Simulation controls</h3><p>Choose a tool. Press Tab to return to walking.</p></div><button class="rpt-action" data-rpt-go="materials">◈ Materials <small>Hover and select an interior object to edit its exported materials.</small></button><button class="rpt-action" data-rpt-go="gps">⌖ GPS <small>Top view and route measurement.</small></button><button class="rpt-action" data-rpt-go="day">☼ Day Time <small>Change sun, sky and lighting.</small></button><button class="rpt-action" data-rpt-go="buildings">▥ Buildings <small>Fly smoothly to a building.</small></button><button class="rpt-action" data-rpt-go="photo">▣ Photo Mode <small>Move, orbit, grade and save a PNG.</small></button><button class="rpt-action" data-rpt-go="weather">☁ Weather <small>Clear, haze, dust, fog, dense fog and rain.</small></button></section><section data-rpt-section="materials" hidden><div class="rpt-section-title">Material edit mode</div><p>Hover over an interior object to lift and highlight it. Click it to open its material slots and exported material library. Buildings are excluded. Escape deselects; Tab exits material mode.</p><button class="rpt-action" data-rpt-enter-materials>Enter material edit mode</button></section><section data-rpt-section="gps" hidden><div class="rpt-section-title">GPS · Top view</div><div data-rpt-mount="gps"></div></section><section data-rpt-section="day" hidden><div class="rpt-section-title">Day time &amp; sun</div><div data-rpt-mount="day"></div></section><section data-rpt-section="buildings" hidden><div class="rpt-section-title">Buildings in this scene</div><input class="rpt-search" type="search" placeholder="Search buildings…" aria-label="Search buildings"><div class="rpt-buildings" data-rpt-buildings></div></section><section data-rpt-section="photo" hidden><div class="rpt-section-title">Photo mode</div><div class="rpt-photo-hint">W A S D move · Q / E down / up · Shift faster · drag to orbit · right-drag to pan · scroll to zoom</div><div class="rpt-section-title">Color correction &amp; post-processing</div><div data-rpt-mount="look"></div><div class="rpt-section-title">Camera settings</div><div data-rpt-mount="camera"></div><div class="rpt-photo-actions"><button type="button" data-rpt-capture>Save photo PNG</button><button type="button" class="secondary" data-rpt-reset-camera>Reset camera</button></div></section><section data-rpt-section="weather" hidden><div class="rpt-section-title">Weather conditions</div><div data-rpt-mount="weather"></div></section></div>';
      document.body.append(panel);
      const $p=sel=>panel.querySelector(sel),sections=[...panel.querySelectorAll('[data-rpt-section]')],tabs=[...panel.querySelectorAll('[data-rpt-tab]')];
      const gpsPane=document.querySelector('[data-ce-pane="measure"]'),lookPane=document.querySelector('[data-ce-pane="look"]'),cameraPane=document.querySelector('[data-ce-pane="camera"]');
      const lightBar=document.getElementById('lightQuickBar'),lightPanel=document.getElementById('lightingPanel');
      const weatherIcons=lightPanel?.querySelector('.weather-icons'),weatherMode=lightPanel?.querySelector('#ceWeatherMode'),weatherDensity=lightPanel?.querySelector('#ceWeatherDensity')?.parentElement;
      const daySecs=lightPanel?[...lightPanel.querySelectorAll(':scope > .lp-sec')]:[],weatherTitle=lightPanel?.querySelector(':scope > .lp-sec-title');
      const moved=[];let lightingWasHidden=!!lightPanel?.hidden;
      const mount=(name,node)=>{const host=$p('[data-rpt-mount="'+name+'"]');if(!host||!node||!node.parentNode)return;const mark=document.createComment('play-tools-return');node.parentNode.insertBefore(mark,node);moved.push({node,mark});host.append(node);};
      const mountNodes=()=>{
        if(moved.length)return;lightingWasHidden=!!lightPanel?.hidden;
        mount('gps',gpsPane);mount('gps',document.getElementById('gpsRouteHud'));mount('gps',document.getElementById('ridePopover'));
        mount('look',lookPane);mount('camera',cameraPane);mount('day',lightBar);daySecs.forEach(node=>mount('day',node));
        mount('weather',weatherTitle);mount('weather',weatherIcons);mount('weather',weatherMode);mount('weather',weatherDensity);
        if(lightPanel)lightPanel.hidden=true;
      };
      const restoreNodes=()=>{for(let i=moved.length-1;i>=0;i--){const item=moved[i];if(item.mark.parentNode)item.mark.parentNode.insertBefore(item.node,item.mark);item.mark.remove();}moved.length=0;if(lightPanel)lightPanel.hidden=lightingWasHidden;};
      const hidePanes=()=>{if(gpsPane)gpsPane.hidden=true;if(lookPane)lookPane.hidden=true;if(cameraPane)cameraPane.hidden=true;};
      const renderBuildings=()=>{
        const list=$p('[data-rpt-buildings]'),q=$p('.rpt-search').value.trim().toLowerCase();
        const rows=(selection?.list?.()||[]).filter(x=>x.kind==='building'||x.scene_role==='building'||x.format==='building').filter(x=>(x.properties?.name||x.name||'Building').toLowerCase().includes(q));
        list.replaceChildren();
        if(!rows.length){const empty=document.createElement('p');empty.textContent='No matching buildings were included in this export.';empty.style.cssText='color:#94a3b8;font-size:12px';list.append(empty);return;}
        for(const row of rows){const b=document.createElement('button'),name=document.createElement('strong'),meta=document.createElement('small');b.type='button';name.textContent=row.properties?.name||row.name||'Building';meta.textContent=[row.properties?.category,row.copy_id?'Copy '+row.copy_id:''].filter(Boolean).join(' · ')||'Building';b.append(name,meta);b.onclick=async()=>{const bounds=selection?.bounds?.(row.id);if(bounds){await focusBuilding(bounds);controls.enabled=false;}};list.append(b);}
      };
      $p('.rpt-search').addEventListener('input',renderBuildings);
      const endPhoto=(restore=true)=>{if(!playPhotoMode)return;playPhotoMode=false;document.body.classList.remove('rta-play-photo');if(restore)restorePose(photoSaved);photoSaved=null;setFree(false);controls.enabled=false;};
      const activate=name=>{
        if(name!=='gps'&&gpsPane&&!gpsPane.hidden)clientEditor.showTab('walk');
        if(name!=='photo'&&playPhotoMode)endPhoto();
        sections.forEach(sec=>sec.hidden=sec.dataset.rptSection!==name);tabs.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.rptTab===name)));
        if(name==='gps'){clientEditor.showTab('measure');if(gpsPane)gpsPane.hidden=false;controls.enabled=false;}
        if(name==='day'||name==='weather'||name==='buildings')clientEditor.showTab('walk');
        if(name==='buildings')renderBuildings();
        if(name==='photo'){clientEditor.showTab('look');if(lookPane)lookPane.hidden=false;if(cameraPane)cameraPane.hidden=false;photoSaved=capturePose();playPhotoMode=true;document.body.classList.add('rta-play-photo');setFree(true);controls.enabled=true;}
        if(name==='materials'){clientEditor.showTab('walk');panel.hidden=true;isOpen=false;if(!clientEditor.walkMaterials?.enterMode?.()){panel.hidden=false;isOpen=true;return;}active='materials';}
      };
      let active='home',isOpen=false,panelSavedPose=null,photoSaved=null;
      const capturePose=()=>({position:camera.position.clone(),quaternion:camera.quaternion.clone(),target:controls.target.clone(),fov:camera.fov});
      const restorePose=pose=>{if(!pose)return;camera.position.copy(pose.position);camera.quaternion.copy(pose.quaternion);camera.fov=pose.fov;camera.updateProjectionMatrix();controls.target.copy(pose.target);camera.updateMatrixWorld();controls.update();};
      const restorePanelCamera=async()=>{const pose=panelSavedPose;panelSavedPose=null;if(!pose)return;controls.enabled=true;try{await animateFloorCamera({camera,controls,position:pose.position,target:pose.target,duration:matchMedia('(prefers-reduced-motion: reduce)').matches?0:650});restorePose(pose);}finally{controls.enabled=false;}};
      const open=()=>{if(!walkSim?.on)return;walkSim.pause();panelSavedPose=capturePose();clientEditor.showTab('walk');hidePanes();panel.hidden=false;isOpen=true;active='home';activate('home');};
      const close=async()=>{
        if(active==='materials'){await clientEditor.walkMaterials?.exitMode?.();active='home';isOpen=false;panel.hidden=true;return;}
        if(active==='gps')clientEditor.showTab('walk');if(playPhotoMode)endPhoto();hidePanes();panel.hidden=true;isOpen=false;await restorePanelCamera();if(walkSim?.on)walkSim.resume();
      };
      const onStart=()=>{mountNodes();document.getElementById('sceneMenu')?.classList.remove('open','wizard-open');document.getElementById('menuToggle')?.setAttribute('aria-expanded','false');clientEditor.close?.();clientEditor.showTab(null);panelSavedPose=null;photoSaved=null;panel.hidden=true;isOpen=false;active='home';};
      const onStop=async()=>{if(active==='materials')await clientEditor.walkMaterials?.exitMode?.();if(playPhotoMode)endPhoto(false);clientEditor.showTab(null);hidePanes();panel.hidden=true;isOpen=false;active='home';panelSavedPose=null;photoSaved=null;restoreNodes();controls.enabled=true;};
      const key=e=>{
        if(e.code==='Tab'&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.target?.closest?.('input,textarea,select,[contenteditable]')){
          e.preventDefault();if(active==='materials'){clientEditor.walkMaterials?.exitMode?.();active='home';isOpen=false;panel.hidden=true;}else if(isOpen)close();else open();return true;
        }
        if(e.key==='Escape'&&isOpen){e.preventDefault();close();return true;}return false;
      };
      tabs.forEach(b=>b.onclick=()=>{active=b.dataset.rptTab;activate(active);});
      panel.querySelectorAll('[data-rpt-go]').forEach(b=>b.onclick=()=>{active=b.dataset.rptGo;activate(active);});
      $p('[data-rpt-enter-materials]').onclick=()=>{active='materials';activate(active);};
      $p('.rpt-close').onclick=()=>close();$p('[data-rpt-reset-camera]').onclick=()=>home();
      $p('[data-rpt-capture]').onclick=()=>{try{requestAnimationFrame(()=>{present();renderer.domElement.toBlob(blob=>{if(!blob){status.textContent='Could not capture the photo. Try again.';return;}const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='road-agent-photo-'+new Date().toISOString().replace(/[:.]/g,'-')+'.png';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);status.textContent='Photo saved as PNG.';},'image/png');});}catch(error){status.textContent='Photo capture failed: '+error.message;}};
      const keyHandler=e=>{if(!walkSim?.on||!walkSim.paused)return;if(e.code==='Tab'&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.target?.closest?.('input,textarea,select,[contenteditable]')){e.preventDefault();e.stopImmediatePropagation();key(e);}else if(e.key==='Escape'&&isOpen){e.preventDefault();e.stopImmediatePropagation();key(e);}};
      window.addEventListener('keydown',keyHandler,true);
      return {key,open,close,onStart,onStop,toggle:()=>{if(active==='materials'){close();return;}if(isOpen)close();else open();},get isOpen(){return isOpen;},get active(){return active;}};
    }
    return null;
    };
    playTools=setupPlayTools();
    const updateState=async next=>{
      reflectionProbes.set(next.reflectionProbes?.probes||[],next.reflectionProbes?.assets||{});
      // Keep the page and canvas alive; rebuild controllers against the updated objects.
      await REPLACE_WEB_SCENE(THREE,scene,next,json=>UNPACK_MESHES(UNPACK_IMAGES(json)),()=>{heroAbort?.abort();heroMoving=false;floors?.dispose?.();search?.dispose?.();selection?.dispose?.();lighting?.dispose?.();},RESTORE_TEXTURE_TRANSFORMS);
      await preparePicking(scene);applyRelief(scene);Object.assign(data,next);renderer.toneMappingExposure=next.exposure;await setLook(next.look);
      renderer.domElement.style.pointerEvents='';waterTextures.clear();scene.traverse(n=>{for(const m of [].concat(n.material||[]))if(m.userData.water_surface&&m.normalMap)waterTextures.add(m.normalMap);});
      camera.fov=data.camera.fov;camera.near=data.camera.near;camera.far=data.camera.far;camera.updateProjectionMatrix();navigation.configure(data.camera.navigation);depth.setScene(scene);home();navigation.setPickScene(scene);
      lighting=await setupWebLighting({THREE,scene,renderer,camera,controls,data,libs,moduleURL});
      clouds?.dispose?.();clouds=data.clouds?.enabled?CREATE_CLOUD_LAYER(THREE,scene,data.clouds):null;
      await setupTraffic(data);
      shadows=createWebShadowController(THREE,scene,renderer,camera,controls,shadowOptions);await setupPlants();
      selection=setupWebSelection({THREE,scene,camera,renderer,propertyImages:data.propertyImages||{},onVisibilityChange:()=>{shadows.invalidate();depth.setScene(scene);},onSelect:focusBuilding});
      await setupMobileCulling();
      search=setupBuildingSearch({selection,onFocus:()=>{}});
      await setupInterior();floors=setupWebFloors({THREE,OrbitControls,selection,data,baked,interior,unpackScene:json=>UNPACK_MESHES(json),city:{scene,camera,controls,renderer,isFree:()=>free,pauseRooms,offscreen:()=>!!grade,prepareFloor:root=>preparePicking(root,true,true)},onOpen:()=>setFree(false),onClose:value=>setFree(value)});
      reflectionProbes.refresh();Object.assign(window.roadViewer,{lighting,selection,search,floors});setFree(false);
      clientEditor?.refreshMaterials?.();
      window.dispatchEvent(new CustomEvent('road-viewer-updated',{detail:window.roadViewer}));
    };
    const refreshObjects=async()=>{
      reflectionProbes.refresh();
      await preparePicking(scene);applyRelief(scene);scene.updateMatrixWorld(true);
      floors?.dispose?.();search?.dispose?.();selection?.dispose?.();
      selection=setupWebSelection({THREE,scene,camera,renderer,propertyImages:data.propertyImages||{},onVisibilityChange:()=>{shadows.invalidate();depth.setScene(scene);},onSelect:focusBuilding});
      await setupMobileCulling();
      search=setupBuildingSearch({selection,onFocus:()=>{}});
      await setupInterior();floors=setupWebFloors({THREE,OrbitControls,selection,data,baked,interior,unpackScene:json=>UNPACK_MESHES(json),city:{scene,camera,controls,renderer,isFree:()=>free,pauseRooms,offscreen:()=>!!grade,prepareFloor:root=>preparePicking(root,true,true)},onOpen:()=>setFree(false),onClose:value=>setFree(value)});
      depth.setScene(scene);navigation.setPickScene(scene);shadows.invalidate();
      clientEditor?.refreshMaterials?.();
      Object.assign(window.roadViewer,{selection,search,floors});
    };
    // Sharp when still starts its picture again as the scene arrives (it must not keep a picture
    // finished while the scene was still loading, until the first click)
    {let n=0;const again=()=>{grade?.markDirty?.();if(++n<20)setTimeout(again,250);};again();}
    // the loading screen goes once the viewer is ready
    // (a folder package first loads its scene patches and details: the screen stays until they are in)
    {const bar=document.getElementById('loadBar'),screen=document.getElementById('loadScreen'),go=()=>{clientEditor?.refreshMaterials?.();window.dispatchEvent(new CustomEvent('rta-scene-loaded'));if(!screen?.isConnected)return;bar.style.width='100%';grade?.markDirty?.();requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(()=>{screen.style.transition='opacity .4s';screen.style.opacity='0';setTimeout(()=>screen.remove(),450);},250)));};
     if(screen){if(data.progressivePackage){addEventListener('road-package-ready',go,{once:true});addEventListener('road-package-failed',go,{once:true});}else go();}}
    window.roadViewer = {prepareTextures:async values=>{Object.assign(libs,values);await INSTALL_TEXTURE_CODEC(THREE,renderer,libs);},actionTargets:()=>selection.list().map(b=>({...b,floors:data.floorCatalog?.[b.object_id]?.floors||[]})),THREE, scene, camera, renderer, controls, navigation, depth, lighting, selection, search, floors,refreshObjects,mergeDetails:async(kind,value)=>{if(!['floorCatalog','floorImages','propertyImages'].includes(kind))throw new Error('Unsupported package details');Object.assign(data[kind]??={},value);},invalidate:()=>{depth.setScene(scene);shadows.invalidate();},updateState, metadata: {format: data.format, version: data.version, units: data.units}, home, setFree};
    const expectedCopies=data.exportStats?.expectedBuildingCopies||[],actualCopies=new Set(selection.list().map(info=>info.copy_id));
    if(!data.progressivePackage&&expectedCopies.some(id=>!actualCopies.has(id)))throw new Error('The exported building index is incomplete. Re-export after updating the scene.');
    if(!data.progressivePackage&&data.exportStats?.selectableObjects!=null&&selection.list().length!==data.exportStats.selectableObjects)throw new Error('The exported selectable object count does not match the source scene.');
    window.dispatchEvent(new CustomEvent('road-viewer-ready', {detail: window.roadViewer}));
    // Compact GPU-accelerated Houdini VFX runtime inside Exported Client HTML (Pyro 3D Volume, Wave Puddles, GPU Micro-Particles)
    if (data.vfxData && ((data.vfxData.emitters && data.vfxData.emitters.length) || (data.vfxData.attributes && data.vfxData.attributes.length))) {
      const vfxGroup = new THREE.Group(); vfxGroup.name = 'rta_exported_vfx'; scene.add(vfxGroup);
      const gpuMats = [];
      const pyroIds = new Set(['burning_log_fire','campfire','torch_flame','fireball_burst','thick_smoke','chimney_smoke','steam_vent','ground_fog','sandstorm','road_dust','construction_dust']);
      const flipIds = new Set(['fountain_jets','water_explosion','waterfall','water_splash']);
      for (const spec of (data.vfxData.emitters || [])) {
        if (spec.enabled === false) continue;
        const pid = spec.presetId || '', p = spec.params || {}, ps = spec.parentSpec || {};
        const px = ps.position?.[0] || 0, py = ps.position?.[1] || 0, pz = ps.position?.[2] || 0;
        const offY = p.offsetY || 0;
        if (pyroIds.has(pid)) {
          const isFire = pid === 'burning_log_fire' || pid === 'campfire' || pid === 'torch_flame' || pid === 'fireball_burst';
          const vw = (pid === 'ground_fog' ? 11 : pid === 'sandstorm' ? 24 : pid === 'fireball_burst' ? 5.2 : pid === 'torch_flame' ? 1.6 : 2.8) * (p.size || 1);
          const vh = (pid === 'ground_fog' ? 2.4 : pid === 'fireball_burst' ? 5.6 : pid === 'torch_flame' ? 2.6 : 4.0) * (p.size || 1);
          const vd = vw;
          const invM = new THREE.Matrix4(), lCam = new THREE.Vector3();
          const pm = new THREE.ShaderMaterial({
            transparent: true, depthWrite: false, side: THREE.FrontSide,
            blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
            uniforms: {
              uTime: { value: 2.0 }, uVol: { value: new THREE.Vector3(vw, vh, vd) }, uInv: { value: invM },
              uFire: { value: isFire ? 1.0 : 0.0 }, uDensity: { value: p.opacity || 1.1 },
              uSmoke: { value: p.smokeDensity !== undefined ? p.smokeDensity : 0.85 },
              uSpeed: { value: p.speed || 1.4 }, uTurb: { value: p.turbulence || 1.2 },
              uWind: { value: new THREE.Vector3(p.windX || -0.35, 0, p.windZ || 0.1) },
              uColA: { value: new THREE.Color(p.colorStart || '#d8dce2') }, uColB: { value: new THREE.Color(p.colorEnd || '#2a2a30') },
            },
            vertexShader: 'varying vec3 vWp; void main(){ vec4 w=modelMatrix*vec4(position,1.0); vWp=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
            fragmentShader: `uniform float uTime,uFire,uDensity,uSmoke,uSpeed,uTurb; uniform vec3 uVol,uWind,uColA,uColB; uniform mat4 uInv; varying vec3 vWp;
              float h3(vec3 p){ p=fract(p*0.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
              float n3(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.0-2.0*f); return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
              float fbm(vec3 p){ float v=0.0,a=0.52; for(int i=0;i<4;i++){ v+=a*n3(p); p=p*2.05+vec3(1.7,9.2,3.4); a*=0.5; } return v; }
              vec3 bb(float t){ t=clamp(t,0.0,1.2); vec3 c=mix(vec3(0.7,0.1,0.01),vec3(1.0,0.4,0.03),smoothstep(0.1,0.5,t)); return mix(c,vec3(1.0,0.96,0.78),smoothstep(0.5,1.05,t)); }
              void main(){
                vec3 ro=(uInv*vec4(cameraPosition,1.0)).xyz, rd=normalize((uInv*vec4(vWp,1.0)).xyz-ro);
                vec3 ir=1.0/(rd+sign(rd+vec3(1e-6))*1e-5), t0=(-0.5-ro)*ir, t1=(0.5-ro)*ir;
                vec3 tn=min(t0,t1), tx=max(t0,t1); float a=max(max(tn.x,tn.y),max(tn.z,0.0)), b=min(min(tx.x,tx.y),tx.z);
                if(b<=a)discard; float dt=(b-a)/32.0, t=a+dt*fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
                vec3 acc=vec3(0.0); float tr=1.0;
                for(int i=0;i<32;i++){
                  vec3 p=ro+rd*t; float hN=clamp(p.y+0.5,0.0,1.0); vec3 q=p*uVol*1.2-vec3(uWind.x*hN,uTime*uSpeed,uWind.z*hN);
                  float fn=fbm(q+vec3(fbm(q*0.8)-0.5)*uTurb); float r=length(p.xz*2.0);
                  float env=smoothstep(1.0,0.12,r)*smoothstep(0.0,0.14,hN)*(1.0-smoothstep(0.62,1.0,hN));
                  float heat=uFire*smoothstep(0.28,0.8,env*(0.6+fn*1.3)*(1.0-smoothstep(0.55,0.82,hN)));
                  float sm=uSmoke*smoothstep(0.24,0.8,env*(0.5+fn*1.2))*smoothstep(uFire>0.5?0.25:0.0,0.6,hN);
                  float ext=(heat*1.6+sm*1.2)*dt*uDensity*2.2;
                  if(ext>0.005){ float al=1.0-exp(-ext); vec3 sc=uFire>0.5?vec3(0.14,0.11,0.09):mix(uColB,uColA,fn); acc+=tr*(sc*al+bb(heat*1.2)*heat*dt*3.8*uDensity); tr*=(1.0-al); if(tr<0.02)break; }
                  t+=dt;
                }
                if(1.0-tr<0.005)discard; gl_FragColor=vec4(acc/(1.0+acc*0.14),1.0-tr);
              }`,
          });
          const bx = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), pm);
          bx.scale.set(vw, vh, vd); bx.position.set(px, py + offY + vh * 0.5, pz); bx.renderOrder = 8; bx.frustumCulled = false;
          bx.onBeforeRender = (_r, _s, cam) => { bx.updateMatrixWorld(); invM.copy(bx.matrixWorld).invert(); lCam.copy(cam.position).applyMatrix4(invM); pm.side = (Math.abs(lCam.x)<0.5&&Math.abs(lCam.y)<0.5&&Math.abs(lCam.z)<0.5)?THREE.BackSide:THREE.FrontSide; };
          vfxGroup.add(bx); gpuMats.push(pm);
          continue;
        }
        if (pid === 'rain_puddles') {
          const sx = ps.width || 8, sz = ps.depth || 8;
          const pg = new THREE.PlaneGeometry(sx, sz); pg.rotateX(-Math.PI / 2);
          const wm = new THREE.ShaderMaterial({
            transparent: true, depthWrite: false,
            uniforms: { uTime: { value: 1.5 }, uSpan: { value: new THREE.Vector2(sx, sz) }, uOpacity: { value: p.opacity || 0.9 } },
            vertexShader: 'varying vec3 vWp; varying vec2 vXz; void main(){ vXz=position.xz; vec4 w=modelMatrix*vec4(position,1.0); vWp=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
            fragmentShader: `uniform float uTime,uOpacity; uniform vec2 uSpan; varying vec3 vWp; varying vec2 vXz;
              float h2(vec2 p){ p=fract(p*vec2(234.34,435.345)); p+=dot(p,p+34.23); return fract(p.x*p.y); }
              void main(){ float rip=0.0; for(int i=0;i<16;i++){ float f=float(i); float age=fract(uTime*0.9+h2(vec2(f,7.7))); vec2 dp=(vec2(h2(vec2(f,1.3)),h2(vec2(f,9.1)))-0.5)*uSpan*0.8; float d=length(vXz-dp); rip+=exp(-pow((d-age*1.4)/0.14,2.0))*(1.0-age); }
                vec3 V=normalize(cameraPosition-vWp); float fr=pow(1.0-max(V.y,0.0),3.0); vec3 col=mix(vec3(0.08,0.16,0.24),vec3(0.75,0.88,0.98),fr)+vec3(0.85,0.95,1.0)*clamp(rip*0.65,0.0,1.0);
                gl_FragColor=vec4(col,clamp((0.42+fr*0.35+rip*0.25)*uOpacity,0.0,0.92)); }`,
          });
          const pMesh = new THREE.Mesh(pg, wm); pMesh.position.set(px, py + 0.02, pz); vfxGroup.add(pMesh); gpuMats.push(wm);
          continue;
        }
        // High-count zero-CPU GPU shader particles (FLIP water, rain, snow, embers, leaves, sparks, aura)
        const isFlip = flipIds.has(pid);
        const n = Math.min(isFlip ? 28000 : 12000, Math.max(200, Math.round(p.particleCount || 4000)));
        const ori = new Float32Array(n * 3), vel = new Float32Array(n * 3), meta = new Float32Array(n * 3);
        const spd = p.speed || 4.0, spr = p.spread || 0.45, life = Math.max(0.4, p.life || 1.6);
        for (let i = 0; i < n; i++) {
          const i3 = i * 3, a = Math.random() * 6.28318, r = (p.spawnRadius || 0.6) * Math.sqrt(Math.random());
          ori[i3] = px + Math.cos(a) * r; ori[i3 + 1] = py + offY; ori[i3 + 2] = pz + Math.sin(a) * r;
          vel[i3] = (p.windX || 0) + Math.cos(a) * spd * spr * (0.3 + Math.random() * 0.7);
          vel[i3 + 1] = p.fallDown ? -spd : spd * (0.7 + Math.random() * 0.5);
          vel[i3 + 2] = (p.windZ || 0) + Math.sin(a) * spd * spr * (0.3 + Math.random() * 0.7);
          meta[i3] = Math.random(); meta[i3 + 1] = life * (0.75 + Math.random() * 0.5); meta[i3 + 2] = Math.random();
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(ori, 3));
        geo.setAttribute('aVel', new THREE.BufferAttribute(vel, 3));
        geo.setAttribute('aMeta', new THREE.BufferAttribute(meta, 3));
        const mat = new THREE.ShaderMaterial({
          transparent: true, depthWrite: false, blending: p.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
          uniforms: { uTime: { value: 2.0 }, uGrav: { value: p.gravity ?? 9.8 }, uCol: { value: new THREE.Color(p.colorStart || '#eef8ff') }, uOp: { value: p.opacity || 0.85 }, uPx: { value: Math.min(window.devicePixelRatio || 1, 2) } },
          vertexShader: 'attribute vec3 aVel,aMeta; uniform float uTime,uGrav,uPx; varying float vA; void main(){ float ag=fract(uTime/aMeta.y+aMeta.x)*aMeta.y; vec3 wp=position+aVel*ag-vec3(0.0,0.5*uGrav*ag*ag,0.0); vec4 mv=modelViewMatrix*vec4(wp,1.0); gl_Position=projectionMatrix*mv; gl_PointSize=clamp((2.2+aMeta.z*2.4)*(7.5/max(1.0,-mv.z))*uPx,1.0,10.0); vA=smoothstep(0.0,0.08,ag/aMeta.y)*(1.0-smoothstep(0.7,1.0,ag/aMeta.y)); }',
          fragmentShader: 'uniform vec3 uCol; uniform float uOp; varying float vA; void main(){ vec2 u=gl_PointCoord-0.5; float d=dot(u,u); if(d>0.25)discard; gl_FragColor=vec4(uCol,smoothstep(0.25,0.02,d)*vA*uOp); }',
        });
        const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; vfxGroup.add(pts); gpuMats.push(mat);
      }
      let vLast = performance.now();
      const vTick = now => {
        requestAnimationFrame(vTick);
        const dt = Math.min(0.05, Math.max(0.001, (now - vLast) / 1000)); vLast = now;
        for (const m of gpuMats) if (m.uniforms?.uTime) m.uniforms.uTime.value += dt;
      };
      requestAnimationFrame(vTick);
    }
    document.getElementById('loading').hidden = true;
  } catch (error) {
    document.getElementById('loadScreen')?.remove();
    document.getElementById('loading').textContent = 'Could not open this scene: ' + error.message;
    status.textContent = 'Use a current browser with WebGL enabled.';
    console.error(error);
  }
}

// The phone and tablet page from a desktop page (either export format): the same scene and viewer,
// with the mobile flag, the phone layout and a viewport that does not zoom or scroll.
export function mobileWebHTML(html) {
  const viewport = '<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="theme-color" content="#15212c">';
  if (!html.includes('<meta name="viewport" content="width=device-width,initial-scale=1">') || !html.includes('<body>')) throw new Error('Unexpected viewer page: the mobile version could not be made.');
  return html.replace('<meta name="viewport" content="width=device-width,initial-scale=1">', viewport)
    .replace('<title>Road Agent · Web scene</title>', '<title>Road Agent · Web scene (mobile)</title>')
    .replace('</head>', '<style id="rta-mobile-css">' + MOBILE_CSS + '</style></head>')
    .replace('<body>', '<body class="rta-mobile"><script>window.__roadMobile=true;</script>');
}

export function buildWebHTML(state, libraries) {
  if (state.pendingMeshes?.size) throw new Error('Pack the large meshes (packWebMeshes) before creating the HTML export.');
  for(const id of propertyImageIds(state))if(!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(state.propertyImages?.[id]||''))throw new Error('Embed building images before creating the HTML export.');
  const cachedReader=readCachedWebState.toString().replaceAll('CREATE_HTML_FILE_CACHE','('+createHTMLFileCache.toString()+')');
  const runtime = viewerRuntime.toString().replaceAll('INSTALL_TEXTURE_CODEC','('+installTextureCodec.toString()+')').replaceAll('CREATE_REFLECTION_PROBES','('+createReflectionProbes.toString()+')').replaceAll('CREATE_CLOUD_LAYER','('+createCloudLayer.toString()+')').replaceAll('READ_CACHED_WEB_STATE','('+cachedReader+')').replaceAll('UNPACK_IMAGES', '(' + unpackImages.toString() + ')').replaceAll('APPLY_SURFACE_RELIEF','('+applySurfaceRelief.toString()+')').replaceAll('REPLACE_WEB_SCENE','('+replaceWebScene.toString()+')').replaceAll('RESTORE_TEXTURE_TRANSFORMS','('+restoreExportTextureTransforms.toString()+')').replaceAll('UNPACK_MESHES','('+unpackMeshes.toString()+')').replaceAll('READ_WEB_STATE','('+readWebState.toString()+')');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Road Agent · Web scene</title>
<style>
*{box-sizing:border-box}
:root{color-scheme:dark;--hud-bg:linear-gradient(168deg,rgba(14,22,30,.90) 0%,rgba(8,14,21,.95) 100%);--hud-border:rgba(52,245,197,.26);--hud-accent:#34f5c5;--hud-accent-soft:rgba(52,245,197,.14);--hud-text:#f1f6fa;--hud-muted:#8fa8bc}
body{margin:0;background:#0b1118;color:var(--hud-text);font:13.5px/1.45 'Inter',system-ui,-apple-system,sans-serif;overflow:hidden}
select{color-scheme:dark;background-color:#0e1822!important;color:#f1f6fa!important;border:1px solid rgba(52,245,197,.35)!important;border-radius:10px;padding-right:32px!important;appearance:none;-webkit-appearance:none;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8'%3E%3Cpath d='M1 1.5L6 6.5L11 1.5' stroke='%2334f5c5' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round' fill='none'/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:right 11px center;cursor:pointer;transition:border-color .18s,background-color .18s}
select:hover{border-color:rgba(52,245,197,.68)!important;background-color:#13212f!important}
select option,select optgroup{background-color:#0d1620;color:#f1f6fa}
select option:checked{background-color:#133534;color:#34f5c5}
#viewport{position:fixed;inset:0}canvas{display:block;touch-action:none}
header{position:fixed;top:14px;left:18px;right:18px;z-index:20;display:flex;align-items:center;flex-wrap:wrap;gap:10px;pointer-events:none}
header>*{pointer-events:auto}
.glass{background:var(--hud-bg);border:1px solid var(--hud-border);backdrop-filter:blur(22px) saturate(145%);-webkit-backdrop-filter:blur(22px) saturate(145%);box-shadow:0 18px 48px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.08);border-radius:16px}
.brand{padding:9px 16px;font-weight:700;letter-spacing:.02em;display:flex;flex-direction:column;justify-content:center;min-width:170px}
.brand-title{display:flex;align-items:center;gap:8px;font-size:13.5px;color:#fff}
.brand-dot{width:7px;height:7px;border-radius:50%;background:var(--hud-accent);box-shadow:0 0 10px var(--hud-accent)}
.brand #status{display:block;color:var(--hud-muted);font-size:11px;font-weight:400;margin-top:2px;max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
nav{margin-left:auto;display:flex;align-items:center;flex-wrap:wrap;gap:4px;padding:5px}
button{color:var(--hud-text);background:transparent;border:1px solid transparent;border-radius:10px;padding:8px 12px;cursor:pointer;font:inherit;font-size:12.5px;font-weight:500;transition:background .18s,border-color .18s,color .18s}
button:hover{background:rgba(255,255,255,.08);border-color:rgba(255,255,255,.14)}
button[aria-pressed=true],button[aria-expanded=true]{background:var(--hud-accent-soft);border-color:rgba(52,245,197,.5);color:var(--hud-accent);box-shadow:0 0 14px rgba(52,245,197,.15)}
button:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid var(--hud-accent);outline-offset:2px}
.hdr-speeds{display:flex;align-items:center;gap:12px;padding:6px 12px;font-size:11.5px;color:var(--hud-muted)}
.hdr-speeds label{display:flex;align-items:center;gap:6px;white-space:nowrap;margin:0}
.hdr-speeds input[type=range]{width:66px;accent-color:var(--hud-accent);cursor:pointer}
.hdr-speeds output{font-variant-numeric:tabular-nums;color:var(--hud-accent);font-weight:600;min-width:28px;text-align:right}
label{display:flex;align-items:center;gap:8px;white-space:nowrap}
#loading{position:fixed;top:45%;left:50%;transform:translateX(-50%);padding:20px 26px;max-width:90%;text-align:center}[hidden]{display:none!important}
@media(max-width:900px){.hdr-speeds{display:none}}
@media(max-width:650px){header{top:8px;left:8px;right:8px;gap:6px}.brand{display:none}header nav{margin-left:0;width:100%;justify-content:center}button{padding:8px 9px;font-size:12px}}
/* The menu: one button (three lines that turn into a cross) opens every scene control as a vertical list */
#menuToggle{width:46px;height:46px;padding:0;border-radius:14px;display:grid;place-content:center;gap:5px;flex:none}
#menuToggle span{display:block;width:20px;height:2px;border-radius:2px;background:currentColor;transition:transform .38s cubic-bezier(.22,1,.36,1),opacity .2s}
#menuToggle[aria-expanded=true] span:nth-child(1){transform:translateY(7px) rotate(45deg)}
#menuToggle[aria-expanded=true] span:nth-child(2){opacity:0;transform:scaleX(.2)}
#menuToggle[aria-expanded=true] span:nth-child(3){transform:translateY(-7px) rotate(-45deg)}
.rta-mobile #menuToggle{display:none!important}
body:not(.rta-mobile) header{right:auto}
body:not(.rta-mobile) #sceneMenu{position:fixed;top:72px;left:18px;width:236px;max-height:calc(100vh - 92px);overflow:auto;margin:0;padding:8px;display:flex;flex-direction:column;flex-wrap:nowrap;align-items:stretch;gap:2px;scrollbar-width:thin;transform-origin:22px 0;opacity:0;visibility:hidden;pointer-events:none;transform:translateY(-10px) scale(.96);transition:opacity .26s ease,transform .38s cubic-bezier(.22,1,.36,1),visibility 0s linear .38s}
body:not(.rta-mobile) #sceneMenu.open{opacity:1;visibility:visible;pointer-events:auto;transform:none;transition:opacity .26s ease,transform .38s cubic-bezier(.22,1,.36,1),visibility 0s}
body:not(.rta-mobile) #sceneMenu>button{display:flex;align-items:center;gap:11px;width:100%;text-align:left;padding:10px 12px;opacity:0;transform:translateX(-8px);transition:background .18s,border-color .18s,color .18s,opacity .28s ease,transform .34s cubic-bezier(.22,1,.36,1)}
body:not(.rta-mobile) #sceneMenu.open>button{opacity:1;transform:none;transition-delay:0s,0s,0s,calc(var(--i,0)*28ms),calc(var(--i,0)*28ms)}
body:not(.rta-mobile) #sceneMenu>button::before{content:'';width:17px;height:17px;flex:none;background:currentColor;opacity:.85;-webkit-mask:var(--ico) center/contain no-repeat;mask:var(--ico) center/contain no-repeat}
body:not(.rta-mobile) #sceneMenu>button[aria-controls]::after{content:'';margin-left:auto;width:6px;height:6px;border-right:1.6px solid currentColor;border-top:1.6px solid currentColor;transform:rotate(45deg);opacity:.45}
body:not(.rta-mobile) #sceneMenu .hdr-speeds{display:flex;flex-direction:column;align-items:stretch;gap:8px;margin:6px 0 0;padding:10px 12px 4px;border:0;border-top:1px solid rgba(255,255,255,.1);border-radius:0;background:none;box-shadow:none;backdrop-filter:none;-webkit-backdrop-filter:none}
body:not(.rta-mobile) #sceneMenu .hdr-speeds label{justify-content:space-between}
body:not(.rta-mobile) #sceneMenu .hdr-speeds input[type=range]{flex:1;width:auto}
#mode{--ico:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3'/%3E%3C/svg%3E")}#home{--ico:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z'/%3E%3C/svg%3E")}#viewsToggle{--ico:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M7 3h10v18l-5-4-5 4z'/%3E%3C/svg%3E")}#buildingSearchToggle{--ico:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='11' cy='11' r='6.5'/%3E%3Cpath d='M20 20l-4.2-4.2'/%3E%3C/svg%3E")}#buildingInfoToggle{--ico:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='12' cy='12' r='8.5'/%3E%3Cpath d='M12 11v5.5M12 7.6v.2'/%3E%3C/svg%3E")}#clientEditorToggle{--ico:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1'/%3E%3Ccircle cx='15' cy='7' r='2'/%3E%3Ccircle cx='9' cy='12' r='2'/%3E%3Ccircle cx='17' cy='17' r='2'/%3E%3C/svg%3E")}#trafficToggle{--ico:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 16v-4.5L7 6h10l2 5.5V16M4 16h16M7.5 19v-3M16.5 19v-3M7 12.5h.5M16.5 12.5h.5'/%3E%3C/svg%3E")}#trafficLanesToggle{--ico:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4'/%3E%3C/svg%3E")}#clipToggle{--ico:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='6.5' cy='6.5' r='2.5'/%3E%3Ccircle cx='6.5' cy='17.5' r='2.5'/%3E%3Cpath d='M8.6 8.4L20 19M8.6 15.6L20 5'/%3E%3C/svg%3E")}#fullscreen{--ico:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'/%3E%3C/svg%3E")}
/* Floating panels move by their title bar */
.rta-drag-handle{cursor:grab;touch-action:none;user-select:none}
.rta-dragging,.rta-dragging *{cursor:grabbing!important}
/* Client Editor: the sections on the left, the chosen section's settings on the right */
@media(min-width:651px){
body:not(.rta-mobile) #clientEditorPanel{width:min(660px,calc(100vw - 32px));height:min(600px,calc(100vh - 96px));display:grid;grid-template-columns:168px minmax(0,1fr);grid-template-rows:auto minmax(0,1fr);column-gap:18px;overflow:hidden}
body:not(.rta-mobile) #clientEditorPanel>h2{grid-column:1/-1}
body:not(.rta-mobile) #clientEditorPanel>.ce-tabs{grid-column:1;grid-row:2;align-self:start;display:flex;flex-direction:column;gap:2px;margin:0;padding:4px;max-height:100%;overflow:auto}
body:not(.rta-mobile) #clientEditorPanel>.ce-tabs button{text-align:left;padding:9px 12px;font-size:12.5px;position:relative}
body:not(.rta-mobile) #clientEditorPanel>.ce-tabs button[aria-pressed=true]::before{content:'';position:absolute;left:3px;top:9px;bottom:9px;width:3px;border-radius:2px;background:var(--hud-accent)}
body:not(.rta-mobile) #clientEditorPanel>[data-ce-pane]{grid-column:2;grid-row:2;min-height:0;overflow:auto;padding-right:4px;scrollbar-width:thin;scrollbar-color:#34f5c555 #0b141d;animation:rtaPaneIn .26s cubic-bezier(.22,1,.36,1)}
}
@keyframes rtaPaneIn{from{opacity:0;transform:translateX(6px)}to{opacity:1;transform:none}}
</style></head><body>
<main id="viewport" aria-label="Interactive 3D scene"></main>
<header>
  <button id="menuToggle" class="glass" aria-expanded="false" aria-controls="sceneMenu" aria-label="Open menu" title="Menu"><span></span><span></span><span></span></button>
  <div class="brand glass"><span class="brand-title"><span class="brand-dot"></span>Road Agent</span><span id="status" role="status">Loading…</span></div>
  <nav id="sceneMenu" class="glass" aria-label="Scene controls">
    <button id="mode" aria-pressed="false">Free camera</button>
    <button id="home">Reset view</button>
    <button id="viewsToggle" aria-expanded="false" aria-controls="viewsPanel" hidden title="The views saved for this scene">Views</button>
    <button id="buildingSearchToggle" aria-expanded="false" aria-controls="buildingSearchPanel">Buildings</button>
    <button id="buildingInfoToggle" aria-expanded="false" aria-controls="buildingInfoPanel">Building info</button>
    <button id="clientEditorToggle" aria-expanded="false" aria-controls="clientEditorPanel" title="Look / LUT, GPS, camera and walk">Wizard</button>
    <button id="trafficToggle" aria-pressed="false" hidden title="Cars, people and traffic lights">Traffic</button>
    <button id="trafficLanesToggle" aria-pressed="false" hidden title="Show how and which way the cars drive">Lanes</button>
    <button id="clipToggle" aria-expanded="false" aria-controls="clipPanel" title="Camera clip: how close and how far the camera draws">Clip</button>
    <button id="fullscreen">Fullscreen</button>
    <div id="clientEditorPanel" aria-label="Wizard" hidden>
      <div class="wiz-head"><button type="button" id="wizardBack" aria-label="Back to main menu">← Menu</button><strong id="wizardTitle">Wizard</strong></div>
      <div class="ce-tabs" role="menu" aria-label="Wizard options">
        <button type="button" data-ce-tab="look" data-ce-label="Look / LUT" aria-pressed="false">Look / LUT</button>
        <button type="button" data-ce-tab="measure" data-ce-label="GPS" aria-pressed="false">GPS</button>
        <button type="button" data-ce-tab="camera" data-ce-label="Camera" aria-pressed="false">Camera</button>
        <button type="button" data-ce-tab="walk" data-ce-label="Walk" aria-pressed="false">Walk</button>
      </div>
      <div data-ce-pane="look" hidden>
        <label>Look / LUT preset<select id="ceLookPreset" aria-label="Look or LUT preset"></select></label>
        <label>LUT / Grade mix<span id="ceLookLutMixVal">100%</span><input id="ceLookLutMix" type="range" min="0" max="1" step="0.05" value="1"></label>
        <label>Exposure<span id="ceLookExposureVal">0.00 EV</span><input id="ceLookExposure" type="range" min="-2" max="2" step="0.05" value="0"></label>
        <label>Contrast<span id="ceLookContrastVal">0.00</span><input id="ceLookContrast" type="range" min="-1" max="1" step="0.05" value="0"></label>
        <label>Saturation<span id="ceLookSaturationVal">1.00</span><input id="ceLookSaturation" type="range" min="0" max="2" step="0.05" value="1"></label>
        <label>Warmth<span id="ceLookWarmthVal">0.00</span><input id="ceLookWarmth" type="range" min="-1" max="1" step="0.05" value="0"></label>
        <label>Vignette<span id="ceLookVignetteVal">0.00</span><input id="ceLookVignette" type="range" min="0" max="1" step="0.05" value="0"></label>
        <label title="Sun rays through the haze between buildings and trees">Light shafts<span id="ceLookShaftsVal">0%</span><input id="ceLookShafts" type="range" min="0" max="200" step="5" value="0" aria-label="Light shafts"></label>
        <button type="button" class="ce-btn" id="ceLookReset">Reset look</button>
      </div>
      <div data-ce-pane="measure" hidden>
        <div class="gps-card" id="ceGpsCard">
          <div class="gps-rail" aria-hidden="true"></div>
          <div class="gps-row active-from" id="ceGpsFromRow">
            <span class="gps-dot from" aria-hidden="true"></span>
            <div class="gps-field">
              <small>From</small>
              <strong id="ceMeasureA" class="placeholder">Click start point…</strong>
              <span id="ceMeasureACoords" class="gps-coords" hidden></span>
            </div>
          </div>
          <div class="gps-row" id="ceGpsToRow">
            <span class="gps-dot to" aria-hidden="true"></span>
            <div class="gps-field">
              <small>To</small>
              <strong id="ceMeasureB" class="placeholder">Click destination…</strong>
              <span id="ceMeasureBCoords" class="gps-coords" hidden></span>
            </div>
          </div>
          <button type="button" id="ceMeasureSwap" title="Swap From and To" aria-label="Swap From and To" disabled><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4v16M7 4l-3 3M7 4l3 3M17 20V4M17 20l-3-3M17 20l3-3"/></svg></button>
        </div>
        <div class="ce-mat-status" id="ceMeasureStatus" style="margin-top:8px">Top view active. Click the <b>first building</b> to set <b>From</b>.</div>
        <div id="ceMeasureResult" class="gps-summary" hidden>
          <div class="gps-dist-row">
            <strong id="ceMeasureDist" class="gps-dist-main">—</strong>
            <span id="ceMeasureDirect" class="gps-dist-sub"></span>
          </div>
          <div class="gps-modes" role="group" aria-label="Travel estimates">
            <div class="gps-mode">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 16v-4.5L7 6h10l2 5.5V16M4 16h16M7.5 19v-3M16.5 19v-3"/></svg>
              <strong id="ceGpsCarTime">—</strong>
              <span id="ceGpsCarDist">Car</span>
            </div>
            <div class="gps-mode">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><path d="M6 17l4-8h4l4 8M10 9l-2-3M14 9h3"/></svg>
              <strong id="ceGpsCycleTime">—</strong>
              <span id="ceGpsCycleDist">Cycle</span>
            </div>
            <div class="gps-mode">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="5" r="2"/><path d="M12 7v5l3 3 1 5M12 12l-3 3-1 5M9 11l3-1 3 2"/></svg>
              <strong id="ceGpsWalkTime">—</strong>
              <span id="ceGpsWalkDist">Walk</span>
            </div>
          </div>
          <span id="ceMeasureMeta" hidden></span>
          <button type="button" class="gps-ride-btn" id="ceBookRideBtn" aria-expanded="false" aria-controls="ridePopover">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 16v-4l2-5h10l2 5v4M3 16h18M7 19v-3M17 19v-3"/><circle cx="8" cy="13" r="1"/><circle cx="16" cy="13" r="1"/></svg>
            Book a ride
          </button>
        </div>
        <div class="gps-actions">
          <button type="button" class="ce-btn" id="ceMeasureClear">Clear</button>
          <button type="button" class="ce-btn" id="ceMeasureTopView">Top view</button>
          <button type="button" class="ce-btn" id="ceMeasureRestoreCam">Restore</button>
        </div>
      </div>
      <div data-ce-pane="walk" hidden>
        <button type="button" class="ce-btn" id="cePlayWalk" style="margin-top:0;font-weight:650;border-color:rgba(52,245,197,.45)">▶ Play walk simulation</button>
        <div class="ce-mat-status" style="margin-top:8px">Walk the scene from its start point at eye height. <b>W A S D</b> or the arrows walk · the <b>mouse</b> looks · <b>Shift</b> runs · <b>Esc</b> stops and puts the camera back. Walls and objects with a collider stop you. Shortcut: <b>Alt+P</b>.</div>
      </div>
      <div data-ce-pane="camera" hidden>
        <label>Field of view<span id="ceCamFovVal">50°</span><input id="ceCamFov" type="range" min="25" max="90" step="1" value="50"></label>
        <button type="button" class="ce-btn" id="ceCamReset">Reset camera view</button>
      </div>
    </div>
  </nav>
  <div class="hdr-speeds glass" aria-label="Navigation speed"><label title="Mouse-wheel zoom sensitivity in both camera modes.">Scroll <input id="scrollSpeed" type="range" min="0.25" max="4" step="0.25" value="1" aria-label="Scroll speed multiplier"><output id="scrollSpeedValue" for="scrollSpeed">1×</output></label><label title="WASD and Q/E movement in Free camera. Mouse-wheel zoom is independent.">Walk <input id="speed" type="range" min="1" max="100" value="12" aria-label="Walk speed in metres per second" disabled><output id="speedValue" for="speed">12 m/s</output></label></div>
</header>
<div id="lightQuickBar" class="glass" role="toolbar" aria-label="Daytime and light settings">
  <button type="button" data-light-time="dawn" title="Dawn" aria-label="Dawn" aria-pressed="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v3M5.6 8.6l2.1 2.1M18.4 8.6l-2.1 2.1M3 17h18M7 17a5 5 0 0 1 10 0M8 21h8"/></svg></button>
  <button type="button" data-light-time="golden" title="Golden hour" aria-label="Golden hour" aria-pressed="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v2M4.9 10.9l1.4 1.4M19.1 10.9l-1.4 1.4M2 16h20M6 16a6 6 0 0 1 12 0M6 20h12"/></svg></button>
  <button type="button" data-light-time="day" title="Day" aria-label="Day" aria-pressed="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4.5"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/></svg></button>
  <button type="button" data-light-time="night" title="Night" aria-label="Night" aria-pressed="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg></button>
  <span class="lq-sep" aria-hidden="true"></span>
  <button type="button" id="lightingToggle" aria-expanded="false" aria-controls="lightingPanel" title="Light &amp; weather settings" aria-label="Light and weather settings"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/></svg></button>
</div>
<aside id="lightingPanel" class="glass" aria-label="Light and weather settings" hidden>
  <div class="lp-head"><h3 id="lightHeading">Sun &amp; sky</h3><button type="button" id="lightingClose" aria-label="Close light settings">×</button></div>
  <div class="lp-sec-title">Weather</div>
  <div class="weather-icons" role="group" aria-label="Weather condition">
    <button type="button" data-weather-mode="sky" title="From sky" aria-label="From sky" aria-pressed="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2"/></svg></button>
    <button type="button" data-weather-mode="clear" title="Clear" aria-label="Clear" aria-pressed="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/></svg></button>
    <button type="button" data-weather-mode="haze" title="Haze" aria-label="Haze" aria-pressed="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10h18M5 14h14M4 18h16"/><path d="M8 10a4 4 0 0 1 8 0"/></svg></button>
    <button type="button" data-weather-mode="dust" title="Dust" aria-label="Dust" aria-pressed="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M3 9h10a2.5 2.5 0 1 0-2-4M3 13h14a2.5 2.5 0 1 1-2 4M3 17h7"/><circle cx="18" cy="8" r="1"/><circle cx="15" cy="19" r="1"/></svg></button>
    <button type="button" data-weather-mode="fog" title="Fog" aria-label="Fog" aria-pressed="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 14a4 4 0 0 1 .6-7.9A5.5 5.5 0 0 1 17 7a3.5 3.5 0 0 1 .5 7H6z"/><path d="M4 17h16M7 20h10"/></svg></button>
    <button type="button" data-weather-mode="dense" title="Dense fog" aria-label="Dense fog" aria-pressed="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 7h18M3 11h18M3 15h18M3 19h18"/></svg></button>
    <button type="button" data-weather-mode="rain" title="Rain" aria-label="Rain" aria-pressed="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 13a4 4 0 0 1 .6-7.9A5.5 5.5 0 0 1 17 6a3.5 3.5 0 0 1 .5 7H6z"/><path d="M8 16l-1.5 4M12 16l-1.5 4M16 16l-1.5 4"/></svg></button>
  </div>
  <select id="ceWeatherMode" aria-label="Weather condition" hidden><option value="sky">From sky</option><option value="clear">Clear</option><option value="haze">Haze</option><option value="dust">Dust</option><option value="fog">Fog</option><option value="dense">Dense fog</option><option value="rain">Rain</option></select>
  <label>Density<span id="ceWeatherDensityVal">100%</span><input id="ceWeatherDensity" type="range" min="0" max="200" step="5" value="100" aria-label="Weather density"></label>
  <div class="lp-sec">
    <div class="lp-sec-title">Sky &amp; Sun</div>
    <label>Sky<select id="skyPreset" aria-label="Sky preset"><option value="physical">Physical sky</option></select></label><img id="skyPreview" alt="Selected sky preview" hidden style="width:100%;border-radius:8px;margin-bottom:8px">
    <label><span id="sunAzimuthLabel" style="float:none">Sun direction</span><span id="sunAzimuthValue"></span><input id="sunAzimuth" type="range" min="0" max="359" step="1" aria-label="Sun direction"></label>
    <label><span id="sunElevationLabel" style="float:none">Sun height</span><span id="sunElevationValue"></span><input id="sunElevation" type="range" min="1" max="89" step="1" aria-label="Sun height"></label>
    <label><span id="sunPowerLabel" style="float:none">Sun strength</span><span id="sunPowerValue"></span><input id="sunPower" type="range" min="0" max="300" step="1" aria-label="Sun strength"></label>
    <label>Sky rotation<span id="skyRotateValue"></span><input id="skyRotate" type="range" min="0" max="359" step="1" aria-label="Sky rotation"></label>
    <label>Sky strength<span id="skyPowerValue"></span><input id="skyPower" type="range" min="-3" max="3" step="0.1" aria-label="Sky strength"></label>
    <label title="Sun rays through the haze between buildings and trees (visible when facing the sun)">Light shafts<span id="ceLightShaftsVal">0%</span><input id="ceLightShafts" type="range" min="0" max="200" step="5" value="0" aria-label="Light shafts"></label>
    <label hidden><input id="bakedLight" type="checkbox" disabled> Use exported baked light</label>
    <button id="restoreLight" data-light-time="saved" hidden>Restore exported light</button><p id="lightingStatus" role="status" hidden></p>
  </div>
  <div class="lp-sec">
    <div class="lp-sec-title">Street Lamps</div>
    <label>Strength<span id="lampPowerValue"></span><input id="lampPower" type="range" min="0" max="300" step="1" aria-label="Street lamp strength"></label>
    <label><span class="ce-swatch" id="ceLampSwatch" style="float:none"></span>Color temp<span id="ceLampTempVal">3200 K</span><input id="ceLampTemp" type="range" min="2000" max="10000" step="100" value="3200" aria-label="Street lamp temperature in Kelvin"></label>
  </div>
</aside>
<nav id="levelsDock" class="glass" aria-label="Project levels" hidden></nav>
<div id="gpsRouteHud" class="glass" role="region" aria-label="GPS travel estimates" hidden>
  <div class="gps-hud-chip" title="By car">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 16v-4.5L7 6h10l2 5.5V16M4 16h16M7.5 19v-3M16.5 19v-3"/></svg>
    <div class="ghc-txt"><strong id="hudCarTime">—</strong><span id="hudCarDist">Car</span></div>
  </div>
  <div class="gps-hud-chip" title="By cycle">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><path d="M6 17l4-8h4l4 8M10 9l-2-3M14 9h3"/></svg>
    <div class="ghc-txt"><strong id="hudCycleTime">—</strong><span id="hudCycleDist">Cycle</span></div>
  </div>
  <div class="gps-hud-chip" title="By walk">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="5" r="2"/><path d="M12 7v5l3 3 1 5M12 12l-3 3-1 5M9 11l3-1 3 2"/></svg>
    <div class="ghc-txt"><strong id="hudWalkTime">—</strong><span id="hudWalkDist">Walk</span></div>
  </div>
  <span class="gps-hud-sep" aria-hidden="true"></span>
  <button type="button" id="gpsBookRideBtn" aria-expanded="false" aria-controls="ridePopover">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 16v-4l2-5h10l2 5v4M3 16h18M7 19v-3M17 19v-3"/></svg>
    Book a ride
  </button>
</div>
<aside id="ridePopover" class="glass" aria-label="Book a ride providers" hidden>
  <div class="ride-head"><strong>Book a ride</strong><button type="button" id="rideClose" aria-label="Close ride options">×</button></div>
  <div class="ride-route" id="rideRouteSummary">Select <b>From</b> and <b>To</b> points first.</div>
  <div class="ride-geo-row" id="rideGeoRow">
    <span id="rideGeoStatus">Origin: not set</span>
    <button type="button" id="rideGeoToggle">Set origin</button>
  </div>
  <form id="rideGeoForm" hidden>
    <label>Origin lat<input id="rideOriginLat" type="number" step="0.000001" placeholder="24.7136"></label>
    <label>Origin lng<input id="rideOriginLng" type="number" step="0.000001" placeholder="46.6753"></label>
    <label class="ride-geo-full" style="flex-direction:row;align-items:center;gap:6px">North°<input id="rideOriginNorth" type="number" step="0.1" value="0" style="width:68px"><button type="submit" id="rideOriginSave">Apply</button></label>
  </form>
  <div class="ride-list" id="rideList"></div>
  <div class="ride-maps" id="rideMapsLinks" hidden>
    <a id="rideGmapsLink" target="_blank" rel="noopener noreferrer">Google Maps</a>
    <a id="rideWazeLink" target="_blank" rel="noopener noreferrer">Waze</a>
  </div>
  <div class="ride-confirm" id="rideConfirm" hidden></div>
</aside>

<style>#buildingSearchPanel{position:fixed;left:18px;top:82px;width:308px;max-width:calc(100% - 36px);max-height:calc(100vh - 104px);overflow:auto;padding:18px;scrollbar-width:thin;scrollbar-color:#34f5c555 #0b141d;transform:perspective(1100px) rotateY(11deg) rotateX(1.5deg);transform-origin:left center;transition:transform .28s cubic-bezier(.22,1,.36,1),box-shadow .28s}#buildingSearchPanel:hover,#buildingSearchPanel:focus-within{transform:perspective(1100px) rotateY(4deg) rotateX(0.5deg)}#buildingSearchPanel h2{font-size:14px;letter-spacing:.08em;text-transform:uppercase;color:var(--hud-accent);margin:0 30px 14px 0}#buildingSearchClose{position:absolute;right:10px;top:10px;padding:4px 9px}#buildingSearchPanel label{display:block;font-size:11.5px;color:var(--hud-muted);margin-top:12px}#buildingSearchPanel input,#buildingSearchPanel select{box-sizing:border-box;display:block;width:100%;margin-top:6px;padding:9px 10px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.14);border-radius:10px;color:#fff;font:inherit}#buildingSearchPanel p{font-size:12px;line-height:1.5;color:var(--hud-muted)}#buildingSearchResults{list-style:none;padding:0;margin:12px 0}#buildingSearchResults button{display:block;width:100%;text-align:left;background:rgba(255,255,255,.04);border-color:rgba(255,255,255,.1);margin:6px 0;padding:11px 12px;overflow-wrap:anywhere}#buildingSearchResults button:hover{border-color:rgba(52,245,197,.45);background:rgba(52,245,197,.08)}#buildingSearchResults strong,#buildingSearchResults span{display:block}#buildingSearchResults span{margin-top:4px;color:var(--hud-muted);font-size:11px}#buildingSearchPagination{display:flex;align-items:center;justify-content:space-between;gap:4px;font-size:11px}#buildingSearchPagination button{padding:7px 10px}button:disabled{opacity:.4;cursor:default}@media(max-width:900px){#buildingSearchPanel{left:10px;top:82px}}@media(max-width:650px){body #buildingSearchPanel,body #buildingInfoPanel,body #clientEditorPanel{top:116px;max-height:calc(100vh - 130px);transform:none!important}}</style>
<aside id="buildingSearchPanel" class="glass" aria-label="Find buildings" hidden><button id="buildingSearchClose" aria-label="Close building search">×</button><h2>Find buildings</h2><label>Search name or copy ID<input id="buildingSearchInput" type="search" maxlength="200" autocomplete="off" placeholder="e.g. Garden Villa"></label><label>Category<select id="buildingCategoryFilter"></select></label><label>Status<select id="buildingStatusFilter"></select></label><p id="buildingSearchCount" role="status" aria-live="polite"></p><button id="buildingSearchClear">Clear filters</button><p>Filters hide non-matching buildings. Roads and ground stay visible. Select a result to focus its camera view.</p><p id="buildingSearchEmpty"></p><ul id="buildingSearchResults" aria-label="Matching buildings"></ul><div id="buildingSearchPagination"><button id="buildingSearchPrevious" aria-label="Previous building results">Previous</button><span id="buildingSearchPage"></span><button id="buildingSearchNext" aria-label="Next building results">Next</button></div></aside>
<style>
#buildingInfoPanel{position:fixed;right:18px;left:auto;top:82px;width:332px;max-width:calc(100% - 36px);max-height:calc(100vh - 104px);overflow:auto;padding:20px 18px 16px;scrollbar-width:thin;scrollbar-color:#34f5c555 #0b141d;transform:perspective(1100px) rotateY(-12deg) rotateX(1.5deg);transform-origin:right center;transition:transform .28s cubic-bezier(.22,1,.36,1),box-shadow .28s}
#buildingInfoPanel:hover,#buildingInfoPanel:focus-within{transform:perspective(1100px) rotateY(-4deg) rotateX(0.5deg)}
#buildingInfoClose{position:absolute;right:10px;top:10px;padding:4px 9px;color:var(--hud-muted);z-index:2}
#buildingInfoClose:hover{color:#fff}
.bi-hero{position:relative;text-align:center;padding:14px 12px 12px;border:1px solid rgba(52,245,197,.42);border-radius:12px;background:linear-gradient(180deg,rgba(52,245,197,.10) 0%,rgba(52,245,197,.02) 100%);box-shadow:0 0 24px rgba(52,245,197,.12),inset 0 0 18px rgba(52,245,197,.06)}
.bi-eyebrow{font-size:10.5px;letter-spacing:.18em;text-transform:uppercase;color:#a7c4d6;margin-bottom:4px}
#buildingInfoTitle{font-size:21px;font-weight:700;letter-spacing:.04em;color:var(--hud-accent);text-shadow:0 0 20px rgba(52,245,197,.45);margin:0;overflow-wrap:anywhere;line-height:1.2}
.bi-schematic{display:flex;justify-content:center;padding:12px 0 8px}
.bi-schematic svg{width:92px;height:106px;filter:drop-shadow(0 0 10px rgba(52,245,197,.35))}
.bi-section-label{font-size:10.5px;letter-spacing:.16em;text-transform:uppercase;color:#cbd9e6;margin:10px 0 8px;padding-bottom:6px;border-bottom:1px solid rgba(255,255,255,.10)}
#buildingInfoHint{color:var(--hud-muted);font-size:12px;line-height:1.5;margin:8px 0 0;text-align:center}
#buildingInfoImage{display:block;width:100%;max-height:190px;object-fit:cover;border-radius:10px;border:1px solid rgba(255,255,255,.12);margin:12px 0}
#buildingInfoImage[hidden]{display:none}
#buildingInfoDescription{white-space:pre-wrap;overflow-wrap:anywhere;font-size:12.5px;line-height:1.55;color:#d6e3ee;margin:10px 0}
#buildingFloorChoice{width:100%;padding:9px 10px;background:rgba(255,255,255,.06);color:#fff;border:1px solid rgba(52,245,197,.35);border-radius:10px;margin-top:8px;font:inherit}
#buildingFloorsOpen{width:100%;margin-top:8px;padding:10px 14px;background:var(--hud-accent-soft);border:1px solid rgba(52,245,197,.55);color:var(--hud-accent);font-weight:600;letter-spacing:.03em;box-shadow:0 0 18px rgba(52,245,197,.15)}
#buildingFloorsOpen:hover{background:rgba(52,245,197,.24);color:#fff}
#buildingFloorsNote{color:var(--hud-muted);font-size:11.5px;margin:6px 0 0}
#buildingInfoFields{display:grid;grid-template-columns:1fr auto;gap:0;margin:6px 0 0}
#buildingInfoFields dt{font-size:11.5px;letter-spacing:.05em;text-transform:uppercase;color:#8ec9be;padding:8px 8px 8px 0;border-bottom:1px solid rgba(255,255,255,.07);display:flex;align-items:center;gap:6px}
#buildingInfoFields dt::before{content:'';width:5px;height:5px;border-radius:1.5px;background:var(--hud-accent);opacity:.85;flex-shrink:0}
#buildingInfoFields dd{font-size:13px;font-weight:600;color:#fff;margin:0;padding:8px 0;text-align:right;border-bottom:1px solid rgba(255,255,255,.07);overflow-wrap:anywhere}
#buildingSourceDetails{margin-top:14px;color:var(--hud-muted);font-size:11.5px;border-top:1px solid rgba(255,255,255,.08);padding-top:10px}
#buildingSourceDetails summary{cursor:pointer;letter-spacing:.06em;text-transform:uppercase;font-size:10.5px}
#buildingSourceFields{overflow-wrap:anywhere;margin-top:8px}
#buildingSourceFields dd{margin:3px 0 10px;color:#f1f6fa}
@media(max-width:650px){#buildingInfoPanel{left:8px;right:8px;top:auto;bottom:8px;width:auto;max-height:46vh}}
</style>
<aside id="buildingInfoPanel" class="glass" aria-label="Building information" hidden>
  <button id="buildingInfoClose" aria-label="Close building information">×</button>
  <div class="bi-hero">
    <div class="bi-eyebrow">Building / Residence</div>
    <h2 id="buildingInfoTitle">Building information</h2>
  </div>
  <div class="bi-schematic" aria-hidden="true">
    <svg viewBox="0 0 96 112" fill="none" xmlns="http://www.w3.org/2000/svg">
      <line x1="48" y1="0" x2="48" y2="16" stroke="#34f5c5" stroke-width="1.2" stroke-opacity="0.8"/>
      <rect x="30" y="16" width="36" height="82" stroke="#34f5c5" stroke-opacity="0.55" stroke-width="1.1"/>
      <rect x="22" y="90" width="52" height="14" stroke="#34f5c5" stroke-opacity="0.65" stroke-width="1.1"/>
      <line x1="14" y1="104" x2="82" y2="104" stroke="#34f5c5" stroke-opacity="0.8" stroke-width="1.2"/>
      <g stroke="#34f5c5" stroke-opacity="0.28" stroke-width="0.9">
        <line x1="30" y1="24" x2="66" y2="24"/><line x1="30" y1="32" x2="66" y2="32"/>
        <line x1="30" y1="48" x2="66" y2="48"/><line x1="30" y1="56" x2="66" y2="56"/>
        <line x1="30" y1="64" x2="66" y2="64"/><line x1="30" y1="72" x2="66" y2="72"/>
        <line x1="30" y1="80" x2="66" y2="80"/>
      </g>
      <rect x="27" y="36" width="42" height="8" rx="1.5" fill="rgba(52,245,197,0.28)" stroke="#34f5c5" stroke-width="1.4"/>
    </svg>
  </div>
  <p id="buildingInfoHint"></p>
  <img id="buildingInfoImage" alt="" hidden>
  <p id="buildingInfoDescription" hidden></p>
  <select id="buildingFloorChoice" aria-label="Floor to explore" hidden></select>
  <button id="buildingFloorsOpen" hidden>Explore building floors</button>
  <p id="buildingFloorsNote"></p>
  <div class="bi-section-label">Specifications</div>
  <dl id="buildingInfoFields"></dl>
  <details id="buildingSourceDetails" hidden><summary>Source details</summary><dl id="buildingSourceFields"></dl></details>
</aside>
<div id="floorHover" hidden aria-hidden="true"><span class="floor-hover-dot"></span><span class="floor-hover-leader"></span><span id="floorHoverText"></span></div><style>#floorHover{position:fixed;z-index:50;pointer-events:none;color:white}#floorHover[hidden]{display:none}.floor-hover-dot{position:absolute;left:-4px;top:-4px;width:8px;height:8px;border-radius:50%;background:var(--hud-accent);box-shadow:0 0 0 5px rgba(52,245,197,.25),0 0 18px var(--hud-accent)}.floor-hover-leader{position:absolute;left:5px;top:-1px;width:58px;height:1px;background:var(--hud-accent);transform:rotate(-28deg);transform-origin:left center}#floorHoverText{position:absolute;left:56px;top:-48px;white-space:nowrap;padding:10px 14px;border:1px solid rgba(52,245,197,.45);background:rgba(10,18,26,.92);border-radius:8px;box-shadow:0 10px 30px rgba(0,0,0,.55);backdrop-filter:blur(16px);font-size:12px}#floorHover.floor-hover-left .floor-hover-leader{left:-5px;transform:rotate(208deg)}#floorHover.floor-hover-left #floorHoverText{left:auto;right:56px}#floorHover.floor-hover-below .floor-hover-leader{transform:rotate(28deg)}#floorHover.floor-hover-below #floorHoverText{top:12px}#floorHover.floor-hover-left.floor-hover-below .floor-hover-leader{transform:rotate(152deg)}</style>
<aside id="floorExplorer" class="glass" aria-label="Building floor details" hidden><div id="floorExplorerHeader"><h2 id="floorExplorerTitle">Building floors</h2><button id="floorExplorerClose" aria-label="Close floor details">×</button></div><label>Selected floor <select aria-label="Selected floor" id="floorExplorerSelect"></select></label><p id="floorExplorerStatus" role="status"></p><dl id="floorUnitFields"></dl><div id="floorUnitList"></div><div id="unitExperienceActions"><button id="unitExploreAction" hidden>Explore unit · walk inside</button><button id="unitPanoAction" hidden>360° experience</button></div><button id="unitExitAction" hidden>Exit unit · orbit floor</button><button id="unitBackAction" hidden>Back to floor</button><button id="floorExploreAction" disabled hidden>Explore floor</button><button id="floorExplorerBack">Back to building</button><h3>Floor plan</h3><div id="floorPlanView"><img id="floorPlanRender" alt="Rendered apartment floor plan"></div><button id="floorExplorerDownload">Download floor plan</button><section id="unitGallerySection" hidden><h3>Unit gallery · rendered views</h3><div id="unitGallery"></div></section><section id="floorMiniSection" hidden><h3>Isolated floor · interactive 3D</h3><div id="floorMiniView"></div><p>Drag to orbit · Scroll to zoom · Focus preview for WASD / Q,E.</p></section></aside>
<div id="unitPanoViewer" role="dialog" aria-modal="true" aria-label="Unit 360° experience" hidden><canvas id="unitPanoCanvas"></canvas><header id="unitPanoHeader" class="glass"><div><strong id="unitPanoTitle">360° experience</strong><span id="unitPanoSub">Drag to look around · Scroll to zoom · Tab for Materials · Esc to exit</span></div><div class="upv-actions"><button type="button" id="unitPanoTabBtn" aria-pressed="false" title="Toggle Materials &amp; Elements panel (Tab)">Materials (Tab)</button><button type="button" id="unitPanoDepthBtn" aria-pressed="false" hidden>Depth view</button><button type="button" id="unitPanoWalk">Walk inside</button><button type="button" id="unitPanoClose" aria-label="Exit 360° experience">Exit 360°</button></div></header><aside id="unitPanoMatPanel" class="glass" aria-label="360° elements and materials" hidden><div class="upm-head"><strong>Elements &amp; Materials</strong><button type="button" id="unitPanoMatClose" aria-label="Close materials panel">×</button></div><div class="upm-tabs" role="tablist"><button type="button" role="tab" data-upm-tab="materials" aria-selected="true">Materials</button><button type="button" role="tab" data-upm-tab="elements" aria-selected="false">Elements</button></div><p id="unitPanoPickStatus" class="upm-status">Click any element inside the 360° view or pick one from the list.</p><div id="unitPanoTabMaterials" class="upm-body"><label class="upm-label">Selected element <strong id="unitPanoSelName">None</strong></label><div class="upm-row"><label class="upm-label" style="flex:1;margin:0">Color tint<input type="color" id="unitPanoColor" value="#8ab4d8"></label><label class="upm-label" style="width:96px;margin:0">Strength <span id="unitPanoStrengthVal">70%</span><input type="range" id="unitPanoStrength" min="0" max="100" value="70"></label></div><div id="unitPanoSwatches" class="upm-swatches"></div><label class="upm-label">Material preset</label><div id="unitPanoPresets" class="upm-presets"></div><div class="upm-actions"><button type="button" id="unitPanoResetEl">Reset element</button><button type="button" id="unitPanoResetAll">Reset all</button></div></div><div id="unitPanoTabElements" class="upm-body" hidden><div id="unitPanoElementList" class="upm-el-list"></div></div></aside><div id="unitPanoHint" class="glass">360° Panorama</div></div>
<dialog id="unitGalleryDialog"><button id="unitGalleryClose" aria-label="Close unit gallery">Close</button><img id="unitGalleryFull" alt="Unit rendered view"></dialog><style>#floorExplorer{position:fixed;inset:82px auto 18px 18px;width:326px;max-width:calc(100vw - 36px);height:auto;max-height:calc(100vh - 104px);padding:16px;overflow:auto;z-index:15;color:white;scrollbar-width:thin;scrollbar-color:#34f5c555 #0b141d;transform:perspective(1100px) rotateY(11deg) rotateX(1.5deg);transform-origin:left center;transition:transform .28s cubic-bezier(.22,1,.36,1)}#floorExplorer:hover,#floorExplorer:focus-within{transform:perspective(1100px) rotateY(4deg) rotateX(0.5deg)}#floorExplorer[hidden]{display:none}#floorExplorerHeader{padding:0;display:flex;align-items:center}#floorExplorerHeader h2{flex:1;font-size:15px;letter-spacing:.05em;text-transform:uppercase;color:var(--hud-accent);margin:0;padding:0 24px 0 0}#floorExplorerSelect{width:100%;padding:8px 10px;background:rgba(255,255,255,.06);color:white;border:1px solid rgba(52,245,197,.35);border-radius:8px;margin-top:6px}#floorExploreAction{background:var(--hud-accent-soft);border:1px solid rgba(52,245,197,.5);color:var(--hud-accent);width:100%;margin:10px 0;font-weight:600}#floorExplorerBack{width:100%;border-color:rgba(255,255,255,.15)}#floorExplorerStatus{font-size:12px;line-height:1.5;color:var(--hud-muted)}#floorPlanView svg{width:100%;height:100%}#floorPlanView{height:auto;aspect-ratio:1;background:#f7fafb;border-radius:10px;overflow:hidden;margin:8px 0 12px}#floorPlanRender{width:100%;height:100%;object-fit:contain}#floorPerspectiveImage,#floorRenderImage{width:100%;height:auto;border-radius:8px}#floorMiniSection[hidden]{display:none}#floorMiniView{height:230px;width:100%;background:#0e1923;border-radius:10px;overflow:hidden}#floorMiniView canvas{width:100%;height:100%;display:block}#floorExplorer p{font-size:12px;line-height:1.5}#floorExplorer h3{font-size:11.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--hud-muted);margin:16px 0 8px}#floorUnitFields{display:grid;grid-template-columns:1fr auto;gap:6px;font-size:12.5px}#floorUnitFields select{background:#121e29;color:#fff;border:1px solid rgba(52,245,197,.35);border-radius:6px;padding:4px 8px;font:inherit}#floorUnitFields dt{white-space:nowrap;color:#8ec9be}#floorUnitFields dd{margin:0;text-align:right;font-weight:600}#floorUnitList{display:grid;gap:6px;margin:12px 0}#floorUnitList button{border:1px solid rgba(255,255,255,.14);text-align:left;background:rgba(255,255,255,.04)}#unitExperienceActions{display:grid;gap:8px;margin:10px 0}#unitExploreAction,#unitPanoAction,#unitExitAction{width:100%;margin:0;background:var(--hud-accent-soft);border-color:rgba(52,245,197,.55);color:var(--hud-accent);font-weight:600}#unitPanoAction{background:rgba(56,189,248,.16);border-color:rgba(56,189,248,.58);color:#7dd3fc}#unitPanoAction:hover:not(:disabled){background:rgba(56,189,248,.28)}#unitPanoAction:disabled{opacity:.48;cursor:not-allowed}#unitExitAction{margin:10px 0}#unitBackAction{width:100%;margin:5px 0}#unitGallery{display:grid;grid-template-columns:1fr 1fr;gap:8px}#unitGallery button{padding:0;overflow:hidden;border:1px solid rgba(255,255,255,.2)}#unitGallery img{display:block;width:100%;aspect-ratio:4/3;object-fit:cover}#unitGalleryDialog{max-width:90vw;max-height:90vh;background:#0c1722;color:white;border:1px solid rgba(52,245,197,.45);border-radius:14px;padding:12px}#unitGalleryDialog::backdrop{background:#000b;backdrop-filter:blur(8px)}#unitGalleryFull{max-width:85vw;max-height:78vh;object-fit:contain}#unitGalleryClose{display:block;margin-left:auto}#unitPanoViewer{position:fixed;inset:0;z-index:60;background:#060d14;display:block}#unitPanoViewer[hidden]{display:none}#unitPanoCanvas{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;cursor:grab}#unitPanoCanvas:active{cursor:grabbing}#unitPanoViewer.upm-pick #unitPanoCanvas{cursor:crosshair}#unitPanoHeader{position:fixed;top:16px;left:16px;right:16px;z-index:62;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 14px;border-radius:12px;color:#fff}#unitPanoHeader strong{display:block;font-size:14px;letter-spacing:.04em;text-transform:uppercase;color:#7dd3fc}#unitPanoSub{display:block;font-size:11.5px;color:var(--hud-muted);margin-top:2px}#unitPanoHeader .upv-actions{display:flex;gap:8px;flex-shrink:0;flex-wrap:wrap}#unitPanoTabBtn,#unitPanoDepthBtn{background:rgba(56,189,248,.14);border:1px solid rgba(56,189,248,.5);color:#bae6fd;font-weight:600;padding:7px 12px;border-radius:8px;cursor:pointer}#unitPanoTabBtn[aria-pressed=true],#unitPanoDepthBtn[aria-pressed=true]{background:rgba(56,189,248,.34);color:#fff;border-color:#7dd3fc}#unitPanoWalk{background:var(--hud-accent-soft);border:1px solid rgba(52,245,197,.55);color:var(--hud-accent);font-weight:600;padding:7px 12px;border-radius:8px;cursor:pointer}#unitPanoClose{background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.22);color:#fff;font-weight:600;padding:7px 12px;border-radius:8px;cursor:pointer}#unitPanoMatPanel{position:fixed;top:82px;right:16px;bottom:62px;width:308px;max-width:calc(100vw - 32px);z-index:63;padding:14px;border-radius:14px;color:#fff;overflow:auto;display:flex;flex-direction:column;gap:10px}#unitPanoMatPanel[hidden]{display:none}.upm-head{display:flex;align-items:center;justify-content:space-between}.upm-head strong{font-size:12.5px;letter-spacing:.08em;text-transform:uppercase;color:#7dd3fc}.upm-head button{padding:3px 9px;border-radius:6px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.18);color:#fff;cursor:pointer}.upm-tabs{display:grid;grid-template-columns:1fr 1fr;gap:4px;background:rgba(255,255,255,.04);padding:4px;border-radius:9px;border:1px solid rgba(255,255,255,.1)}.upm-tabs button{padding:6px 8px;border-radius:6px;border:1px solid transparent;background:transparent;color:var(--hud-muted);font-size:12px;font-weight:600;cursor:pointer}.upm-tabs button[aria-selected=true]{background:rgba(56,189,248,.22);border-color:rgba(56,189,248,.55);color:#e0f2fe}.upm-status{margin:0;font-size:11.5px;line-height:1.4;color:#cbd5e1;padding:7px 9px;border-radius:8px;background:rgba(15,23,42,.62);border:1px solid rgba(255,255,255,.09)}.upm-body{display:flex;flex-direction:column;gap:10px}.upm-body[hidden]{display:none}.upm-label{display:flex;flex-direction:column;gap:4px;font-size:11.5px;color:var(--hud-muted)}.upm-label strong{color:#e0f2fe;font-size:13px}.upm-row{display:flex;gap:10px;align-items:center}.upm-label input[type=color]{width:100%;height:34px;border-radius:8px;border:1px solid rgba(255,255,255,.22);background:#0f172a;padding:2px;cursor:pointer}.upm-label input[type=range]{width:100%;accent-color:#38bdf8}.upm-swatches{display:flex;flex-wrap:wrap;gap:6px}.upm-swatches button{width:24px;height:24px;border-radius:6px;border:1px solid rgba(255,255,255,.32);padding:0;cursor:pointer}.upm-presets{display:grid;grid-template-columns:1fr 1fr;gap:6px}.upm-presets button{display:flex;align-items:center;gap:6px;padding:7px 8px;border-radius:8px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.14);color:#e2e8f0;font-size:11.5px;cursor:pointer;text-align:left}.upm-presets button i{width:14px;height:14px;border-radius:4px;border:1px solid rgba(255,255,255,.3);flex-shrink:0}.upm-presets button[aria-pressed=true]{background:rgba(56,189,248,.24);border-color:#7dd3fc;color:#fff}.upm-actions{display:flex;gap:6px}.upm-actions button{flex:1;padding:7px 9px;border-radius:8px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.16);color:#e2e8f0;font-size:11.5px;cursor:pointer}.upm-el-list{display:flex;flex-direction:column;gap:5px}.upm-el{display:flex;align-items:center;gap:8px;width:100%;padding:7px 9px;border-radius:8px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);color:#e2e8f0;font-size:12px;cursor:pointer;text-align:left}.upm-el i{width:16px;height:16px;border-radius:4px;border:1px solid rgba(255,255,255,.35);flex-shrink:0}.upm-el small{margin-left:auto;color:var(--hud-muted);font-size:10.5px}.upm-el[aria-pressed=true]{background:rgba(56,189,248,.25);border-color:#7dd3fc;color:#fff}#unitPanoHint{position:fixed;bottom:16px;left:50%;transform:translateX(-50%);z-index:62;padding:6px 12px;border-radius:999px;font-size:11.5px;letter-spacing:.08em;text-transform:uppercase;color:#bae6fd;pointer-events:none}@media(max-width:650px){#floorExplorer{inset:auto 8px 8px 8px;width:auto;max-height:46vh;transform:none!important}#unitPanoHeader{flex-direction:column;align-items:stretch;top:10px;left:10px;right:10px}#unitPanoHeader .upv-actions{justify-content:flex-end}#unitPanoMatPanel{top:auto;left:10px;right:10px;bottom:10px;width:auto;max-height:48vh}}</style>
<style>#viewsPanel{position:fixed;right:18px;top:82px;width:268px;max-width:calc(100% - 36px);max-height:calc(100vh - 104px);overflow:auto;padding:16px;transform:perspective(1100px) rotateY(-12deg) rotateX(1.5deg);transform-origin:right center;transition:transform .28s cubic-bezier(.22,1,.36,1)}#viewsPanel:hover,#viewsPanel:focus-within{transform:perspective(1100px) rotateY(-4deg) rotateX(0.5deg)}#viewsPanel h2{font-size:13px;letter-spacing:.1em;text-transform:uppercase;color:var(--hud-accent);display:flex;justify-content:space-between;align-items:center;margin:0 0 10px}#viewsList{list-style:none;margin:0;padding:0;display:grid;gap:6px}#viewsList button{width:100%;text-align:left;background:rgba(255,255,255,.05);padding:9px 12px}#viewsList button[aria-current=true]{border-color:rgba(52,245,197,.55);background:var(--hud-accent-soft);color:var(--hud-accent)}@media(max-width:650px){#viewsPanel{top:116px;right:8px;width:240px;transform:none!important}}</style>
<style>#clientEditorPanel{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:min(460px,calc(100vw - 32px));max-height:min(580px,calc(100vh - 96px));z-index:30;overflow:auto;padding:16px 18px;border-radius:16px;box-shadow:0 24px 64px rgba(0,0,0,.62);scrollbar-width:thin;scrollbar-color:#34f5c555 #0b141d}#clientEditorPanel h2{font-size:14px;letter-spacing:.08em;text-transform:uppercase;color:var(--hud-accent);display:flex;justify-content:space-between;align-items:center;margin:0 0 10px;padding-bottom:8px;border-bottom:1px solid rgba(255,255,255,.1);cursor:grab;user-select:none}.ce-tabs{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;margin-bottom:12px;background:rgba(255,255,255,.04);padding:4px;border-radius:10px;border:1px solid rgba(255,255,255,.1)}.ce-tabs button{padding:7px 6px;font-size:12px;border-radius:7px;color:var(--hud-muted)}.ce-tabs button[aria-pressed=true]{background:var(--hud-accent-soft);color:var(--hud-accent);border-color:rgba(52,245,197,.45)}#clientEditorPanel label{display:block;margin:10px 0;font-size:12.5px}#clientEditorPanel label span{float:right;color:var(--hud-muted)}#clientEditorPanel input[type=range]{display:block;width:100%;margin-top:6px;accent-color:var(--hud-accent)}#clientEditorPanel input[type=color]{display:block;width:100%;height:34px;margin-top:6px;border-radius:8px;border:1px solid rgba(255,255,255,.2);background:#121e29;padding:2px;cursor:pointer}#clientEditorPanel select{display:block;width:100%;margin-top:6px;background:#121e29;color:white;border:1px solid rgba(255,255,255,.2);border-radius:8px;padding:8px}#clientEditorPanel input[type=checkbox]{width:auto}#clientEditorPanel .presets{display:flex;flex-wrap:wrap;gap:4px}#clientEditorPanel .presets button{flex:1;background:rgba(255,255,255,.06);padding:8px;font-size:12px}#clientEditorPanel p{font-size:12px;line-height:1.5;color:var(--hud-muted)}.ce-btn{width:100%;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.18);margin-top:10px;padding:9px}.ce-swatch{display:inline-block;width:14px;height:14px;border-radius:4px;vertical-align:middle;margin-right:6px;border:1px solid #ffffff66}#restoreLight{width:100%;border-color:rgba(52,245,197,.4)}.ce-edit-toggle{display:flex!important;align-items:center;gap:8px;padding:8px 10px;border-radius:10px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.14);cursor:pointer;margin:0 0 8px!important;font-weight:600}.ce-edit-toggle.active{background:rgba(52,245,197,.14);border-color:rgba(52,245,197,.55);color:var(--hud-accent)}.ce-mat-status{font-size:11.5px;padding:7px 10px;border-radius:8px;background:rgba(11,17,32,.65);border:1px solid rgba(255,255,255,.1);color:var(--hud-muted);margin-bottom:8px;line-height:1.4}.ce-slots-box{margin-bottom:10px;padding:8px 10px;border-radius:10px;background:rgba(255,255,255,.04);border:1px solid rgba(52,245,197,.32)}.ce-slots-hdr{display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:11.5px;font-weight:600;color:var(--hud-accent);margin-bottom:6px}.ce-slots-list{display:flex;flex-wrap:wrap;gap:5px}.ce-slot-pill{padding:4px 9px;font-size:11px;border-radius:999px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.18);color:#e2e8f0;cursor:pointer}.ce-slot-pill.active{background:var(--hud-accent-soft);border-color:var(--hud-accent);color:var(--hud-accent);font-weight:600}.ce-mat-tree{display:flex;flex-direction:column;gap:5px;max-height:220px;overflow-y:auto;padding-right:2px;margin-bottom:10px;scrollbar-width:thin}.ce-mat-cat{flex-shrink:0;border-radius:8px;background:rgba(11,17,32,.65);border:1px solid rgba(255,255,255,.12);overflow:hidden}.ce-mat-cat.special{border-color:rgba(52,245,197,.45)}.ce-mat-cat-row{display:flex;align-items:center;gap:7px;padding:6px 8px}.ce-mat-exp{width:22px;height:22px;padding:0;border-radius:5px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.06);color:var(--hud-accent);font-size:13px;font-weight:700;cursor:pointer;flex-shrink:0}.ce-mat-children{display:flex;flex-direction:column;gap:4px;padding:4px 8px 7px 32px;border-top:1px solid rgba(255,255,255,.08);background:rgba(5,9,18,.45)}.ce-mat-var{display:flex;align-items:center;gap:8px;width:100%;text-align:left;padding:5px 7px;border-radius:7px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.1);color:#e2e8f0;cursor:pointer;font-size:11.5px}.ce-mat-var:hover{border-color:rgba(52,245,197,.55);background:rgba(52,245,197,.1)}.ce-mat-thumb{width:26px;height:26px;border-radius:6px;flex-shrink:0;object-fit:cover;border:1px solid rgba(255,255,255,.22);background:#1e293b}@media(max-width:650px){#clientEditorPanel{width:calc(100vw - 16px);max-height:calc(100vh - 120px)}}</style>
<aside id="viewsPanel" class="glass" aria-label="Saved views" hidden><h2>Views <button id="viewsClose" aria-label="Close views">×</button></h2><ol id="viewsList"></ol></aside>

<style>
  .ce-mat-actions{display:flex;gap:6px;margin:6px 0 8px}
  .ce-mat-actions .ce-btn{margin:0;flex:1;font-weight:700;padding:7px 10px}
  .ce-act-apply{background:linear-gradient(135deg,#10b981,#059669)!important;border-color:#34d399!important;color:#052e16!important}
  .ce-act-cancel{background:rgba(239,68,68,.16)!important;border-color:rgba(248,113,113,.45)!important;color:#fecaca!important}
  .rta-walksim-bar{--ink:#e2e8f0;--line:rgba(148,163,184,.35);--muted:#94a3b8;--shadow:0 12px 32px rgba(0,0,0,.5);--field:rgba(15,23,42,.9);position:fixed!important;bottom:22px!important;z-index:40!important;font:13px system-ui,sans-serif}
  #simCrosshair{position:fixed;left:50%;top:50%;width:12px;height:12px;margin:-6px 0 0 -6px;border-radius:50%;border:2px solid rgba(52,245,197,.95);box-shadow:0 0 10px rgba(52,245,197,.8);pointer-events:none;z-index:25}
  #simLookHint{position:fixed;left:50%;bottom:66px;transform:translateX(-50%);padding:6px 14px;border-radius:999px;background:rgba(9,16,28,.82);border:1px solid rgba(52,245,197,.4);color:#e2e8f0;font:600 11.5px system-ui,sans-serif;letter-spacing:.03em;pointer-events:none;z-index:25;backdrop-filter:blur(8px)}
  #simMaterialPanel{position:fixed;left:18px;top:82px;width:305px;max-width:calc(100vw - 36px);max-height:calc(100vh - 110px);display:flex;flex-direction:column;gap:8px;padding:14px;z-index:35;border-radius:14px;background:rgba(10,16,28,.92);border:1px solid rgba(52,245,197,.32);box-shadow:0 22px 54px rgba(0,0,0,.62);backdrop-filter:blur(14px);color:#e2e8f0;font-family:system-ui,sans-serif;transform:translateX(-28px);opacity:0;pointer-events:none;transition:transform .32s cubic-bezier(.22,1,.36,1),opacity .26s ease}
  #simMaterialPanel.open{transform:translateX(0);opacity:1;pointer-events:auto}
  #simMaterialPanel h3{margin:0;font-size:13px;letter-spacing:.06em;text-transform:uppercase;color:var(--hud-accent,#34f5c5);display:flex;justify-content:space-between;align-items:center}
  #simMatSlotsList{display:flex;flex-wrap:wrap;gap:5px}
  #simMatTree{overflow:auto;max-height:46vh;display:flex;flex-direction:column;gap:5px;padding-right:2px}
</style>
<div id="simCrosshair" hidden></div>
<div id="simLookHint" hidden>W A S D move · Q / E down / up · Shift faster</div>
<aside id="simMaterialPanel" aria-label="Simulation material editor" hidden>
  <h3><span id="simMatObjTitle">Object Materials</span><button type="button" id="simMatCloseBtn" style="background:none;border:none;color:#94a3b8;font-size:17px;cursor:pointer" aria-label="Cancel">×</button></h3>
  <div style="font-size:11px;color:#94a3b8;line-height:1.35" id="simMatHint">Click a slot pill or click directly on any surface of this object, preview materials below, then Apply or Cancel.</div>
  <div id="simMatSlotsList"></div>
  <div style="font-size:10.5px;font-weight:700;color:var(--hud-accent,#34f5c5);letter-spacing:.05em;text-transform:uppercase" id="simMatTreeTitle">Materials for This Object</div>
  <div id="simMatTree"></div>
  <div class="ce-mat-actions" style="margin:4px 0 0">
    <button type="button" class="ce-btn ce-act-cancel" id="simMatCancelBtn">✕ Cancel</button>
    <button type="button" class="ce-btn ce-act-apply" id="simMatApplyBtn">✓ Apply</button>
  </div>
</aside>
<style>#clipPanel{position:fixed;right:18px;top:82px;width:280px;max-width:calc(100% - 36px);padding:16px;transform:perspective(1100px) rotateY(-12deg) rotateX(1.5deg);transform-origin:right center;transition:transform .28s cubic-bezier(.22,1,.36,1)}#clipPanel:hover,#clipPanel:focus-within{transform:perspective(1100px) rotateY(-4deg) rotateX(0.5deg)}#clipPanel h2{font-size:13px;letter-spacing:.1em;text-transform:uppercase;color:var(--hud-accent);display:flex;justify-content:space-between;align-items:center;margin:0 0 8px}#clipPanel label{display:block;margin:12px 0}#clipPanel select,#clipPanel input{display:block;width:100%;margin-top:6px;background:rgba(255,255,255,.06);color:white;border:1px solid rgba(255,255,255,.18);border-radius:8px;padding:8px;box-sizing:border-box}#clipPanel input:disabled{opacity:.6}#clipPanel p{font-size:12px;line-height:1.5;color:var(--hud-muted);margin:8px 0 0}@media(max-width:650px){#clipPanel{top:116px;right:8px;transform:none!important}}</style><aside id="clipPanel" class="glass" aria-label="Camera clip" hidden><h2>Camera clip<button id="clipClose" aria-label="Close camera clip">×</button></h2><label>Clip<select id="clipMode"><option value="auto">Auto (fits the scene)</option><option value="manual">Manual</option></select></label><label>Near clip (m)<input id="clipNear" type="number" min="0.001" max="1000" step="0.1"></label><label>Far clip (m)<input id="clipFar" type="number" min="1" max="10000000" step="100"></label><p id="clipNow">Now: …</p><p>Flat layers a few centimetres apart (road, pavement, ground) flicker when the near clip is too small for the far clip. Raise Near clip or lower Far clip; too large a near clip cuts off what is close to the camera.</p></aside>
<div id="loading" class="glass" role="status">Opening your scene…</div>
<div id="loadScreen" style="position:fixed;inset:0;z-index:9999;display:grid;place-items:center;background:#080e16;color:#e2e8f0;font:14px system-ui,sans-serif"><div style="width:min(420px,80vw);text-align:center"><div style="font-weight:600;letter-spacing:.04em;margin-bottom:14px">Loading the scene…</div><div style="height:6px;border-radius:999px;background:#162230;overflow:hidden"><div id="loadBar" style="height:100%;width:4%;background:linear-gradient(90deg,#10b981,#34f5c5);transition:width .3s"></div></div><div id="loadText" style="margin-top:10px;font-size:12px;color:#8fa8bc"></div></div></div>
<style>
/* Wizard lives inline inside #sceneMenu (never a hovering modal) */
body:not(.rta-mobile) #sceneMenu.wizard-open{width:284px;transition:width .24s cubic-bezier(.22,1,.36,1),opacity .26s ease,transform .38s cubic-bezier(.22,1,.36,1)}
body:not(.rta-mobile) #sceneMenu.wizard-open>button,body:not(.rta-mobile) #sceneMenu.wizard-open>.hdr-speeds{display:none!important}
#clientEditorPanel{display:block;width:100%;padding:2px 2px 4px;background:none;border:0;box-shadow:none;backdrop-filter:none;-webkit-backdrop-filter:none;border-radius:0;animation:rtaPaneIn .22s cubic-bezier(.22,1,.36,1)}
#clientEditorPanel[hidden]{display:none!important}
.wiz-head{display:flex;align-items:center;gap:8px;padding:2px 2px 8px;margin-bottom:6px;border-bottom:1px solid rgba(255,255,255,.1)}
.wiz-head strong{font-size:12px;letter-spacing:.09em;text-transform:uppercase;color:var(--hud-accent);flex:1;text-align:right;padding-right:4px}
#wizardBack{padding:5px 9px;font-size:11.5px;border-radius:8px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.14);color:var(--hud-text)}
#wizardBack:hover{border-color:rgba(52,245,197,.45);color:var(--hud-accent)}
.ce-tabs{display:flex;flex-direction:column;gap:2px;margin:0;padding:0;background:none;border:0}
.ce-tabs[hidden]{display:none!important}
.ce-tabs button{display:flex;align-items:center;gap:10px;width:100%;text-align:left;padding:10px 12px;font-size:12.5px;border-radius:10px;color:var(--hud-text)}
.ce-tabs button::after{content:'';margin-left:auto;width:6px;height:6px;border-right:1.6px solid currentColor;border-top:1.6px solid currentColor;transform:rotate(45deg);opacity:.45}
.ce-tabs button[aria-pressed=true]{background:var(--hud-accent-soft);color:var(--hud-accent);border-color:rgba(52,245,197,.45)}
#clientEditorPanel [data-ce-pane]{padding:4px 4px 2px;animation:rtaPaneIn .2s cubic-bezier(.22,1,.36,1)}
#clientEditorPanel label{display:block;margin:10px 0;font-size:12px;color:var(--hud-text);white-space:normal}
#clientEditorPanel label span{float:right;color:var(--hud-muted)}
#clientEditorPanel input[type=range]{display:block;width:100%;margin-top:6px;accent-color:var(--hud-accent)}
#clientEditorPanel select{display:block;width:100%;margin-top:6px;background:#121e29;color:white;border:1px solid rgba(255,255,255,.2);border-radius:8px;padding:7px 9px}
#clientEditorPanel p{font-size:11.5px;line-height:1.45;color:var(--hud-muted)}
.ce-btn{width:100%;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.18);margin-top:10px;padding:9px}
.ce-mat-status{font-size:11.5px;padding:7px 10px;border-radius:8px;background:rgba(11,17,32,.65);border:1px solid rgba(255,255,255,.1);color:var(--hud-muted);margin-bottom:8px;line-height:1.4}
@keyframes rtaPaneIn{from{opacity:0;transform:translateX(8px)}to{opacity:1;transform:none}}

/* Top-right quick light bar + dropdown settings popover */
#lightQuickBar{position:fixed;top:14px;right:18px;z-index:24;display:flex;align-items:center;gap:3px;padding:5px;border-radius:14px}
#lightQuickBar button{width:36px;height:36px;padding:0;display:grid;place-items:center;border-radius:10px;color:var(--hud-text)}
#lightQuickBar button svg{width:18px;height:18px}
#lightQuickBar .lq-sep{width:1px;height:20px;background:rgba(255,255,255,.14);margin:0 2px}
#lightingPanel{position:fixed;top:68px;right:18px;z-index:26;width:min(324px,calc(100vw - 32px));max-height:calc(100vh - 96px);overflow:auto;padding:14px 15px;border-radius:16px;box-shadow:0 20px 56px rgba(0,0,0,.6);scrollbar-width:thin;scrollbar-color:#34f5c555 #0b141d;transform-origin:top right;animation:rtaLightIn .2s cubic-bezier(.22,1,.36,1)}
@keyframes rtaLightIn{from{opacity:0;transform:translateY(-6px) scale(.97)}to{opacity:1;transform:none}}
#lightingPanel .lp-head{display:flex;align-items:center;justify-content:space-between;margin:0 0 10px;padding-bottom:8px;border-bottom:1px solid rgba(255,255,255,.1)}
#lightingPanel .lp-head h3{margin:0;font-size:12.5px;letter-spacing:.08em;text-transform:uppercase;color:var(--hud-accent)}
#lightingClose{width:28px;height:28px;padding:0;font-size:18px;line-height:1;display:grid;place-items:center;border-radius:8px;color:var(--hud-muted)}
#lightingClose:hover{color:#fff}
.weather-icons{display:grid;grid-template-columns:repeat(7,1fr);gap:3px;padding:4px;border-radius:10px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.1);margin-bottom:8px}
.weather-icons button{height:32px;padding:0;display:grid;place-items:center;border-radius:7px;color:var(--hud-muted)}
.weather-icons button svg{width:16px;height:16px}
.weather-icons button[aria-pressed=true]{background:var(--hud-accent-soft);color:var(--hud-accent);border-color:rgba(52,245,197,.45)}
#lightingPanel label{display:block;margin:9px 0;font-size:12px;color:var(--hud-text);white-space:normal}
#lightingPanel label span{float:right;color:var(--hud-muted)}
#lightingPanel input[type=range]{display:block;width:100%;margin-top:5px;accent-color:var(--hud-accent)}
#lightingPanel select{display:block;width:100%;margin-top:5px;background:#121e29;color:white;border:1px solid rgba(255,255,255,.2);border-radius:8px;padding:7px 9px}
#lightingPanel .lp-sec{margin-top:12px;padding-top:10px;border-top:1px solid rgba(255,255,255,.1)}
#lightingPanel .lp-sec-title{font-size:10.5px;letter-spacing:.1em;text-transform:uppercase;color:var(--hud-muted);margin:0 0 6px}
.ce-swatch{display:inline-block;width:13px;height:13px;border-radius:4px;vertical-align:middle;margin-right:6px;border:1px solid #ffffff66}
#restoreLight{width:100%;margin-top:8px;border-color:rgba(52,245,197,.4)}

/* Bottom-right levels icon dock */
#levelsDock{position:fixed;right:18px;bottom:18px;z-index:24;display:flex;align-items:center;gap:5px;padding:6px;border-radius:14px}
#levelsDock[hidden]{display:none!important}
#levelsDock .lvl-btn{min-width:40px;height:40px;padding:0 8px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;border-radius:10px;color:var(--hud-text);font-size:10.5px;font-weight:700;letter-spacing:.04em}
#levelsDock .lvl-btn svg{width:15px;height:15px;opacity:.85}
#levelsDock .lvl-btn[aria-pressed=true]{background:var(--hud-accent-soft);border-color:rgba(52,245,197,.55);color:var(--hud-accent);box-shadow:0 0 12px rgba(52,245,197,.18)}

/* GPS From / To card inside Wizard */
.gps-card{position:relative;display:flex;flex-direction:column;gap:6px;padding:10px 36px 10px 10px;border-radius:12px;background:rgba(11,17,32,.72);border:1px solid rgba(255,255,255,.12);margin-top:2px}
.gps-rail{position:absolute;left:18px;top:24px;bottom:24px;width:2px;background:linear-gradient(180deg,rgba(66,133,244,.8),rgba(239,68,68,.8));border-radius:2px;pointer-events:none}
.gps-row{display:flex;align-items:center;gap:9px;padding:6px 8px;border-radius:9px;border:1px solid transparent;background:rgba(255,255,255,.03);transition:border-color .18s,background .18s}
.gps-row.active-from{border-color:rgba(66,133,244,.65);background:rgba(66,133,244,.1)}
.gps-row.active-to{border-color:rgba(239,68,68,.65);background:rgba(239,68,68,.1)}
.gps-dot{width:10px;height:10px;border-radius:50%;flex:none;position:relative;z-index:1;box-shadow:0 0 0 3px rgba(11,17,32,.9)}
.gps-dot.from{background:#4285f4;box-shadow:0 0 0 3px rgba(66,133,244,.25)}
.gps-dot.to{background:#ef4444;box-shadow:0 0 0 3px rgba(239,68,68,.25)}
.gps-field{min-width:0;flex:1}
.gps-field small{display:block;font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:var(--hud-muted);line-height:1.1}
.gps-field strong{display:block;font-size:12.5px;color:#fff;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px}
.gps-field strong.placeholder{color:var(--hud-muted);font-weight:400}
.gps-field .gps-coords{display:block;font-size:10px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:rgba(52,245,197,.85);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gps-field .gps-coords[hidden]{display:none!important}
#ceMeasureSwap{position:absolute;right:7px;top:50%;transform:translateY(-50%);width:24px;height:28px;padding:0;display:grid;place-items:center;border-radius:8px;color:var(--hud-muted);background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12)}
#ceMeasureSwap:hover:not(:disabled){color:var(--hud-accent);border-color:rgba(52,245,197,.45)}
.gps-summary{padding:10px 12px;border-radius:11px;background:rgba(11,17,32,.72);border:1px solid rgba(52,245,197,.32);margin-top:8px;display:flex;flex-direction:column;gap:8px}
.gps-summary[hidden]{display:none!important}
.gps-dist-row{display:flex;justify-content:space-between;align-items:baseline;gap:8px}
.gps-dist-row .gps-dist-main{font-size:19px;font-weight:700;color:var(--hud-accent);letter-spacing:-.01em}
.gps-dist-row .gps-dist-sub{font-size:11px;color:var(--hud-muted)}
.gps-modes{display:grid;grid-template-columns:repeat(3,1fr);gap:5px}
.gps-mode{display:flex;flex-direction:column;align-items:center;gap:2px;padding:7px 4px;border-radius:9px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.1);text-align:center}
.gps-mode svg{width:15px;height:15px;color:var(--hud-accent);opacity:.9}
.gps-mode strong{font-size:11.5px;color:#fff;font-weight:650}
.gps-mode span{font-size:10px;color:var(--hud-muted);line-height:1.1}
.gps-ride-btn{width:100%;display:flex;align-items:center;justify-content:center;gap:7px;padding:9px 12px;margin-top:0;border-radius:10px;background:rgba(52,245,197,.16);border:1px solid rgba(52,245,197,.5);color:var(--hud-accent);font-weight:650;font-size:12.5px}
.gps-ride-btn:hover{background:rgba(52,245,197,.26)}
.gps-ride-btn svg{width:15px;height:15px}
.gps-actions{display:grid;grid-template-columns:1fr 1fr 1fr;gap:5px;margin-top:8px}
.gps-actions .ce-btn{margin-top:0;padding:7px 4px;font-size:11px}

/* Bottom-center on-screen GPS distance & Book a ride bar */
#gpsRouteHud{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:25;display:flex;align-items:center;gap:6px;padding:6px 8px;border-radius:16px;box-shadow:0 16px 42px rgba(0,0,0,.52);animation:rtaGpsBarIn .22s cubic-bezier(.22,1,.36,1);max-width:calc(100vw - 24px)}
#gpsRouteHud[hidden]{display:none!important}
@keyframes rtaGpsBarIn{from{opacity:0;transform:translate(-50%,10px)}to{opacity:1;transform:translate(-50%,0)}}
.gps-hud-chip{display:flex;align-items:center;gap:7px;padding:6px 10px;border-radius:11px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);white-space:nowrap}
.gps-hud-chip svg{width:16px;height:16px;color:var(--hud-accent);flex:none}
.gps-hud-chip .ghc-txt{display:flex;flex-direction:column;line-height:1.15}
.gps-hud-chip strong{font-size:12px;color:#fff;font-weight:650}
.gps-hud-chip span{font-size:10px;color:var(--hud-muted)}
.gps-hud-sep{width:1px;height:26px;background:rgba(255,255,255,.14);margin:0 2px;flex:none}
#gpsBookRideBtn{display:inline-flex;align-items:center;gap:7px;padding:9px 13px;border-radius:11px;background:rgba(52,245,197,.18);border:1px solid rgba(52,245,197,.55);color:var(--hud-accent);font-weight:700;font-size:12px;white-space:nowrap;flex:none}
#gpsBookRideBtn:hover{background:rgba(52,245,197,.28)}
#gpsBookRideBtn svg{width:15px;height:15px}

/* Small Book a ride popover window */
#ridePopover{position:fixed;left:50%;bottom:80px;transform:translateX(-50%);z-index:32;width:min(312px,calc(100vw - 24px));max-height:calc(100vh - 104px);overflow:auto;padding:13px;border-radius:16px;box-shadow:0 22px 58px rgba(0,0,0,.64);animation:rtaLightIn .18s cubic-bezier(.22,1,.36,1)}
#ridePopover[hidden]{display:none!important}
.ride-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding-bottom:8px;margin-bottom:8px;border-bottom:1px solid rgba(255,255,255,.1)}
.ride-head strong{font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:var(--hud-accent)}
#rideClose{width:26px;height:26px;padding:0;font-size:17px;line-height:1;display:grid;place-items:center;border-radius:8px;color:var(--hud-muted)}
#rideClose:hover{color:#fff}
.ride-route{font-size:11px;color:var(--hud-muted);margin-bottom:8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ride-route b{color:#fff;font-weight:600}
.ride-geo-row{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:6px 8px;border-radius:9px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.09);margin-bottom:8px;font-size:10.5px;color:var(--hud-muted)}
.ride-geo-row.missing{border-color:rgba(245,158,11,.45);background:rgba(245,158,11,.08);color:#fde68a}
.ride-geo-row span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
#rideGeoToggle{padding:3px 7px;font-size:10px;border-radius:6px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.14);color:var(--hud-text);flex:none}
#rideGeoForm{display:grid;grid-template-columns:1fr 1fr;gap:6px;padding:8px;border-radius:10px;background:rgba(11,17,32,.78);border:1px solid rgba(255,255,255,.12);margin-bottom:8px}
#rideGeoForm[hidden]{display:none!important}
#rideGeoForm label{font-size:10px;color:var(--hud-muted);display:flex;flex-direction:column;gap:3px}
#rideGeoForm input{width:100%;box-sizing:border-box;padding:5px 7px;border-radius:7px;background:#121e29;border:1px solid rgba(255,255,255,.2);color:#fff;font:11px ui-monospace,SFMono-Regular,Menlo,monospace}
#rideGeoForm .ride-geo-full{grid-column:1/-1;display:flex;gap:6px;align-items:center}
#rideOriginSave{padding:6px 10px;border-radius:7px;background:rgba(52,245,197,.18);border:1px solid rgba(52,245,197,.5);color:var(--hud-accent);font-size:11px;font-weight:650;flex:1}
.ride-list{display:flex;flex-direction:column;gap:6px}
.ride-item{width:100%;box-sizing:border-box;display:flex;align-items:center;gap:10px;padding:9px 10px;border-radius:11px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.1);color:#fff;text-align:left;text-decoration:none;transition:border-color .16s,background .16s,transform .14s;cursor:pointer;font:inherit}
.ride-item:hover{border-color:rgba(52,245,197,.5);background:rgba(52,245,197,.1);transform:translateY(-1px)}
.ride-logo{width:32px;height:32px;border-radius:9px;display:grid;place-items:center;font-weight:800;font-size:11px;letter-spacing:-.02em;flex:none}
.ride-logo.uber{background:#0b0b0b;color:#fff;border:1px solid rgba(255,255,255,.22)}
.ride-logo.indrive{background:#b2f149;color:#111a05}
.ride-logo.didi{background:#ff7a00;color:#fff}
.ride-meta{min-width:0;flex:1}
.ride-meta strong{display:block;font-size:12.5px;color:#fff;line-height:1.2}
.ride-meta span{display:block;font-size:10.5px;color:var(--hud-muted);margin-top:2px}
.ride-price{text-align:right;flex:none}
.ride-price strong{display:block;font-size:11px;color:var(--hud-accent)}
.ride-price span{display:block;font-size:9.5px;color:var(--hud-muted)}
.ride-maps{display:flex;gap:6px;margin-top:8px;padding-top:8px;border-top:1px solid rgba(255,255,255,.1)}
.ride-maps[hidden]{display:none!important}
.ride-maps a{flex:1;text-align:center;padding:6px 8px;border-radius:8px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);color:var(--hud-text);font-size:11px;text-decoration:none}
.ride-maps a:hover{border-color:rgba(52,245,197,.45);color:var(--hud-accent)}
.ride-confirm{margin-top:8px;padding:10px;border-radius:11px;background:rgba(11,17,32,.78);border:1px solid rgba(52,245,197,.35);font-size:11px;color:var(--hud-text);line-height:1.45}
.ride-confirm[hidden]{display:none!important}
.ride-confirm code{display:block;margin-top:4px;font-size:10px;color:var(--hud-accent);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;word-break:break-all}
.ride-confirm-actions{display:flex;gap:6px;margin-top:8px}
.ride-confirm-actions button,.ride-confirm-actions a{flex:1;text-align:center;padding:6px 8px;font-size:11px;border-radius:8px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.15);color:#fff;text-decoration:none;cursor:pointer;font-family:inherit}
.ride-confirm-actions .primary{background:rgba(52,245,197,.18);border-color:rgba(52,245,197,.5);color:var(--hud-accent);font-weight:650}

@media(max-width:650px){#lightQuickBar{top:8px;right:8px;padding:3px}#lightQuickBar button{width:32px;height:32px}#lightingPanel{top:52px;right:8px;left:8px;width:auto}#levelsDock{right:8px;bottom:76px}#gpsRouteHud{bottom:10px;padding:5px;gap:4px;overflow-x:auto}.gps-hud-chip{padding:5px 7px}.gps-hud-chip span{display:none}#gpsBookRideBtn{padding:7px 10px;font-size:11.5px}#ridePopover{bottom:66px}}

/* The Wizard is an inline child of the scene menu, not a floating editor panel. */
#clientEditorPanel{position:relative!important;inset:auto!important;transform:none!important;width:100%!important;height:auto!important;max-height:none!important;min-width:0;overflow:visible!important;box-sizing:border-box;z-index:auto!important;display:block!important;background:none!important;border:0!important;box-shadow:none!important;backdrop-filter:none!important;border-radius:0!important}
body:not(.rta-mobile) #sceneMenu.wizard-open #clientEditorPanel{display:block!important;grid-template-columns:none!important;grid-template-rows:none!important;column-gap:0!important;overflow:visible!important}
body:not(.rta-mobile) #sceneMenu.wizard-open #clientEditorPanel>.ce-tabs{grid-column:auto!important;grid-row:auto!important;align-self:stretch!important;max-height:none!important;overflow:visible!important}
body:not(.rta-mobile) #sceneMenu.wizard-open #clientEditorPanel>[data-ce-pane]{grid-column:auto!important;grid-row:auto!important;min-height:0;overflow:visible!important}

</style>
<style>
#rtaLiveEventsBtn{position:fixed;left:18px;bottom:18px;z-index:26;display:inline-flex;align-items:center;gap:8px;padding:9px 14px;border-radius:999px;background:rgba(11,17,32,.84);backdrop-filter:blur(12px);border:1px solid rgba(52,245,197,.45);color:#fff;font:600 12.5px system-ui,sans-serif;cursor:pointer;box-shadow:0 12px 32px rgba(0,0,0,.48)}
#rtaLiveEventsBtn[hidden]{display:none!important}
#rtaLiveEventsBtn i{width:8px;height:8px;border-radius:50%;background:#34f5c5;box-shadow:0 0 8px #34f5c5;display:inline-block}
#rtaLiveEventsPanel{position:fixed;left:18px;bottom:66px;z-index:27;width:min(340px,calc(100vw - 36px));max-height:min(420px,calc(100vh - 120px));overflow:auto;padding:14px;border-radius:16px;background:rgba(11,17,32,.9);backdrop-filter:blur(14px);border:1px solid rgba(52,245,197,.35);color:#e2e8f0;box-shadow:0 20px 56px rgba(0,0,0,.62)}
#rtaLiveEventsPanel[hidden]{display:none!important}
#rtaLiveEventsPanel h3{margin:0 0 10px;font-size:12.5px;letter-spacing:.08em;text-transform:uppercase;color:#34f5c5;display:flex;justify-content:space-between;align-items:center}
#rtaLiveEventsPanel .rta-ev-item{padding:10px 11px;border-radius:11px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.1);margin-bottom:8px;cursor:pointer;transition:border-color .16s,background .16s}
#rtaLiveEventsPanel .rta-ev-item:hover{border-color:rgba(52,245,197,.55);background:rgba(52,245,197,.1)}
#rtaLiveEventsPanel .rta-ev-item strong{display:block;font-size:13px;color:#fff}
#rtaLiveEventsPanel .rta-ev-cd{font:600 11px ui-monospace,Menlo,monospace;color:#34f5c5;margin-top:3px}
#rtaLiveEventsPanel .rta-ev-cd.upcoming{color:#fbbf24}
#rtaLiveEventsPanel .rta-ev-cd.ended{color:#94a3b8}
#rtaLiveEventsPanel .rta-ev-meta{font-size:11px;color:#94a3b8;margin-top:4px}
#rtaLiveEventsPanel .rta-ev-desc{font-size:11.5px;color:#cbd5e1;margin:5px 0 0;line-height:1.4}
</style>
<button id="rtaLiveEventsBtn" hidden type="button"><i></i><span id="rtaLiveEventsBtnTxt">Live Events</span></button>
<aside id="rtaLiveEventsPanel" hidden aria-label="Live Events"><h3>Live Events<button id="rtaLiveEventsClose" type="button" style="background:none;border:none;color:#94a3b8;font-size:18px;cursor:pointer">×</button></h3><div id="rtaLiveEventsList"></div></aside>
<script id="road-scene" type="application/json">${scriptJSON(state)}</script>
<script id="rta-datacenter-data" type="application/json">${scriptJSON(state.dataCenter || { clientTypes: [], objectAssignments: {}, events: [] })}</script>
<script id="road-libraries" type="application/json">${scriptJSON(libraries)}</script>
<script>(${runtime})();</script>
<script>(function(){
  const btn=document.getElementById('rtaLiveEventsBtn'),btnTxt=document.getElementById('rtaLiveEventsBtnTxt'),panel=document.getElementById('rtaLiveEventsPanel'),list=document.getElementById('rtaLiveEventsList'),cls=document.getElementById('rtaLiveEventsClose');
  if(!btn||!panel||!list)return;
  let dc={events:[]};
  const readEmbedded=()=>{try{const el=document.getElementById('rta-datacenter-data');if(el&&el.textContent)dc=JSON.parse(el.textContent);}catch{}};
  readEmbedded();
  const fmt=ms=>{const s=Math.max(0,Math.floor(ms/1000)),d=Math.floor(s/86400),h=Math.floor((s%86400)/3600),m=Math.floor((s%3600)/60),sc=s%60;return d>0?d+'d '+h+'h '+m+'m':(h>0?h+'h '+m+'m '+sc+'s':m+'m '+sc+'s');};
  const esc=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const render=()=>{
    const evs=Array.isArray(dc?.events)?dc.events:[];
    if(!evs.length){btn.hidden=true;panel.hidden=true;return;}
    btn.hidden=false;
    const now=Date.now();
    let liveN=0;
    list.innerHTML=evs.map((ev,i)=>{
      const st=Date.parse(ev.startTime||''),dur=Math.max(1,Number(ev.durationMinutes)||60),en=Number.isFinite(st)?st+dur*60000:0;
      let clsN='upcoming',cd='Scheduled';
      if(Number.isFinite(st)){if(now<st){clsN='upcoming';cd='Upcoming · starts in '+fmt(st-now);}else if(now<=en){clsN='live';cd='● LIVE NOW · ends in '+fmt(en-now);liveN++;}else{clsN='ended';cd='Ended';}}
      const obj=ev.objectName||ev.objectId||'';
      return '<div class="rta-ev-item" data-idx="'+i+'"><strong>'+esc(ev.name||'Event')+'</strong><div class="rta-ev-cd '+clsN+'">'+esc(cd)+'</div><div class="rta-ev-meta">'+(obj?'📍 '+esc(obj)+' · ':'')+(Number.isFinite(st)?new Date(st).toLocaleString():'')+'</div>'+(ev.description?'<p class="rta-ev-desc">'+esc(ev.description)+'</p>':'')+'</div>';
    }).join('');
    btnTxt.textContent=liveN>0?('Live Events ('+liveN+' live)'):('Events ('+evs.length+')');
    list.querySelectorAll('.rta-ev-item').forEach(el=>{
      el.onclick=()=>{const ev=evs[Number(el.dataset.idx)];if(ev&&(ev.objectId||ev.objectName)&&window.__rtaFocusObjectByNameOrId){window.__rtaFocusObjectByNameOrId(ev.objectId||ev.objectName);}};
    });
  };
  btn.onclick=()=>{panel.hidden=!panel.hidden;};
  cls.onclick=()=>{panel.hidden=true;};
  fetch('./datacenter-data.json').then(r=>r.ok?r.json():null).then(d=>{if(d&&Array.isArray(d.events)){dc=d;render();}}).catch(()=>{});
  render();
  setInterval(render,1000);
})();</script>
</body></html>`;
}

// options.mobile: also the phone and tablet page (blob.mobile), from the same encoded scene
export async function buildWebHTMLBlob(state,libraries,progress=()=>{},options={}) {
  if(state.pendingMeshes?.size)throw new Error('Pack the large meshes (packWebMeshes) before creating the HTML export.');
  for(const id of propertyImageIds(state))if(!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(state.propertyImages?.[id]||''))throw new Error('Embed building images before creating the HTML export.');
  const {header,blocks,report}=await encodeWebState(state,progress);
  const template=buildWebHTML(header,libraries),at=template.indexOf('<script id="road-libraries"');
  // options.mobileOnly: only the phone page (its own, lighter state), no desktop page with it
  if(options.mobileOnly){const phone=mobileWebHTML(template),cut=phone.indexOf('<script id="road-libraries"');const blob=new Blob([phone.slice(0,cut),...blocks,phone.slice(cut)],{type:'text/html;charset=utf-8'});blob.exportReport={...report,htmlBytes:blob.size,phone:state.phone||null,generatedAt:new Date().toISOString()};return blob;}
  const blob=new Blob([template.slice(0,at),...blocks,template.slice(at)],{type:'text/html;charset=utf-8'});
  if(options.mobile){const phone=mobileWebHTML(template),cut=phone.indexOf('<script id="road-libraries"');blob.mobile=new Blob([phone.slice(0,cut),...blocks,phone.slice(cut)],{type:'text/html;charset=utf-8'});}
  blob.exportReport={...report,htmlBytes:blob.size,templateBytes:new Blob([template]).size,selectableObjects:state.exportStats?.selectableObjects??null,textureCompression:state.textureCompression||null,packedMeshes:Object.keys(state.scene.rtaMeshes||{}).length,geometryRecords:state.scene.geometries?.length||0,generatedAt:new Date().toISOString(),note:'Category counts are serialized characters before gzip, not individual on-disk asset sizes.'};
  return blob;
}

export async function pickExportSaveFile(filename = 'road-scene.html') {
  if (typeof window === 'undefined' || typeof window.showSaveFilePicker !== 'function') return null;
  const isZip = /\.zip$/i.test(filename);
  const isJson = /\.json$/i.test(filename);
  const types = isZip
    ? [{description: 'ZIP archive', accept: {'application/zip': ['.zip']}}]
    : isJson
      ? [{description: 'JSON file', accept: {'application/json': ['.json']}}]
      : [{description: 'HTML web scene', accept: {'text/html': ['.html']}}];
  try {
    return await window.showSaveFilePicker({id: 'rta-web-export', suggestedName: filename, types});
  } catch (error) {
    if (error && error.name === 'AbortError') return 'cancelled';
    return null;
  }
}

export async function downloadWebHTML(html, filename = 'road-scene.html', saveHandle = null) {
  const blob = html instanceof Blob ? html : new Blob([html], {type: 'text/html;charset=utf-8'});
  let handle = saveHandle;
  if (!handle && typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function') {
    const picked = await pickExportSaveFile(filename);
    if (picked === 'cancelled') return 'cancelled';
    if (picked) handle = picked;
  }
  if (handle && typeof handle.createWritable === 'function') {
    const writable = await handle.createWritable();
    await writable.write(blob);
    await writable.close();
    return 'saved';
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a'); link.href = url; link.download = filename;
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return 'downloaded';
}
