// One portable HTML file: scene, textures, renderer and navigation all travel together.
// No workspace URLs, server, CDN or build tool is needed by the exported viewer.
import {sanitizeObjectInfo} from './web-selection.js';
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

export function captureWebScene(THREE, {scene, world, camera, controls, renderer, environment, extra = [], includeSky = true}) {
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
  const materials = new Map();
  snapshot.traverse(o => {
    const info=sanitizeObjectInfo(o.userData && o.userData.road_object);
    o.userData = info ? {road_object:info} : {};
    if (!o.material) return;
    const copy = m => {
      if (materials.has(m)) return materials.get(m);
      if (m.isShaderMaterial) throw new Error('This scene contains a custom shader that cannot be packaged yet.');
      const c = m.clone(); c.userData = {}; materials.set(m, c);
      for (const key of Object.keys(c)) if (c[key] && c[key].isRenderTargetTexture) c[key] = null;
      return c;
    };
    o.material = Array.isArray(o.material) ? o.material.map(copy) : copy(o.material);
  });
  snapshot.updateMatrixWorld(true);
  const state = {
    format: 'road-agent-web', version: 1, units: 'metres', up: 'Y',
    scene: packImages(snapshot.toJSON()),
    camera: {position: camera.position.toArray(), target: controls.target.toArray(), fov: camera.fov, near: camera.near, far: camera.far,
      navigation: {groundY: 0, maxDistance: Number.isFinite(controls.maxDistance) ? controls.maxDistance : 2500}},
    exposure: renderer.toneMappingExposure,
    notes: 'Interactive scene snapshot. Photo rendering, editor effects and custom surface shader effects are not included.'
  };
  // Embedded image data only. Fail instead of silently creating a viewer tied to localhost.
  for (const image of state.scene.images || []) for (const url of [].concat(image.url || [null])) {
    if (!(typeof url === 'string' && url.startsWith('data:')) && !(url && url.encoding === 'base64' && url.width > 0 && url.height > 0)) throw new Error('A scene texture could not be embedded. Wait for textures to finish loading and try again.');
  }
  return state;
}

export async function loadWebLibraries() {
  const files = ['vendor/three/three.core.min.js', 'vendor/three/three.module.min.js', 'vendor/three/addons/controls/OrbitControls.js', 'vendor/three/LICENSE', 'web-lighting.js', 'sky_blender.js', 'vendor/blender-sky/LICENSES.txt', 'web-navigation.js','web-selection.js','web-search.js','web-floors.js'];
  const texts = await Promise.all(files.map(async file => {
    const response = await fetch(new URL(file, import.meta.url));
    if (!response.ok) throw new Error('Cannot package viewer library: ' + file);
    return response.text();
  }));
  return {core: texts[0], three: texts[1].replaceAll('./three.core.min.js', 'three/core'), controls: texts[2], license: texts[3], lighting: texts[4], sky: texts[5], skyLicense: texts[6], navigation: texts[7],selection:texts[8],search:texts[9],floors:texts[10]};
}

export async function embedFloorViews(THREE,state,loadModel,fetcher=globalThis.fetch) {
  const objects=new Map(),images=new Map();state.floorCatalog={};state.floorImages={};state.floorsIncluded=true;
  const walk=node=>{const info=node.userData?.road_object;if(info?.kind==='building' && /^[0-9a-f]{12}$/.test(info.object_id||''))objects.set(info.object_id,info);for(const child of node.children||[])walk(child);};walk(state.scene.object);
  for(const [id,info] of objects){
    const query=new URLSearchParams({revision:info.floor_revision||'',source_revision:info.source_revision??-1});
    const response=await fetcher(new URL('/api/objects/'+id+'/floors?'+query,import.meta.url));
    if(!response.ok){let detail='Cannot export the building floors.';try{detail=(await response.json()).detail||detail;}catch(_){}throw new Error(detail);}
    const catalog=await response.json();state.floorCatalog[id]={available:!!catalog.available,reason:String(catalog.reason||''),floors:[]};
    for(const floor of catalog.floors||[]){
      if(!/^[a-zA-Z][a-zA-Z0-9_-]{2,63}$/.test(floor.id)||!floor.url?.startsWith('/api/objects/'+id+'/floors/'+floor.id+'?'))throw new Error('Invalid floor asset. Update the building and retry.');
      const loaded=await loadModel(floor.url),root=loaded.scene;
      try{
        root.traverse(node=>{node.userData={};for(const material of [].concat(node.material||[]))material.userData={};});
        const scene=packImages(root.toJSON());
        for(const image of scene.images||[]){
          if(typeof image.url!=='string'||!/^data:image\/(png|jpeg|webp);base64,/.test(image.url))throw new Error('A floor texture could not be embedded.');
          if(!images.has(image.url)){const key='floor_image_'+images.size;images.set(image.url,key);state.floorImages[key]=image.url;}
          image.url='floor-image:'+images.get(image.url);
        }
        state.floorCatalog[id].floors.push({id:floor.id,name:floor.name,elevation_m:floor.elevation_m,height_m:floor.height_m,plan:floor.plan,scene});
      }finally{
        const geometries=new Set(),materials=new Set(),textures=new Set();root.traverse(node=>{if(node.geometry)geometries.add(node.geometry);for(const material of [].concat(node.material||[])){materials.add(material);for(const value of Object.values(material))if(value?.isTexture)textures.add(value);}});
        geometries.forEach(value=>value.dispose());materials.forEach(value=>value.dispose());textures.forEach(value=>value.dispose());
      }
    }
  }
  return state;
}

function propertyImageIds(state) {
  const ids=new Set();
  const visit=node=>{const id=node.userData?.road_object?.properties?.image;if(id && /^[0-9a-f]{64}$/.test(id))ids.add(id);for(const child of node.children||[])visit(child);};
  visit(state.scene.object);
  return ids;
}

export async function embedPropertyImages(state, fetcher=globalThis.fetch) {
  const ids=propertyImageIds(state);
  state.propertyImages={};
  for(const id of ids){
    const response=await fetcher(new URL('/api/property-images/'+id,import.meta.url));
    if(!response.ok)throw new Error('A building image is missing. Choose its image again before exporting.');
    const bytes=new Uint8Array(await response.arrayBuffer());
    if(!bytes.length || bytes.length>2*1048576 || bytes[0]!==255 || bytes[1]!==216)throw new Error('Cannot embed the building image. Choose its image again.');
    let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
    state.propertyImages[id]='data:image/jpeg;base64,'+btoa(binary);
  }
  return state;
}

// This function is embedded verbatim. Keep it independent of the editor and module scope.
async function viewerRuntime() {
  const status = document.getElementById('status');
  try {
    const data = JSON.parse(document.getElementById('road-scene').textContent);
    const libs = JSON.parse(document.getElementById('road-libraries').textContent);
    const urls = [];
    const moduleURL = text => { const u = URL.createObjectURL(new Blob([text], {type: 'text/javascript'})); urls.push(u); return u; };
    const map = document.createElement('script'); map.type = 'importmap';
    map.textContent = JSON.stringify({imports: {'three/core': moduleURL(libs.core), three: moduleURL(libs.three), 'road-controls': moduleURL(libs.controls)}});
    document.head.appendChild(map);
    const THREE = await import('three');
    const {OrbitControls} = await import('road-controls');
    UNPACK_IMAGES(data.scene);
    const scene = await new THREE.ObjectLoader().parseAsync(data.scene);
    const renderer = new THREE.WebGLRenderer({antialias: true});
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.AgXToneMapping;
    renderer.toneMappingExposure = data.exposure;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
    document.getElementById('viewport').appendChild(renderer.domElement);
    const camera = new THREE.PerspectiveCamera(data.camera.fov, 1, data.camera.near, data.camera.far);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    const {createWebNavigation} = await import(moduleURL(libs.navigation));
    const navigation = createWebNavigation(THREE, camera, controls, data.camera.navigation);
    navigation.setPickScene(scene);
    controls.mouseButtons.LEFT = null; // Left orbit uses the picked surface without recentering the view.
    renderer.domElement.addEventListener('pointerdown', event => {
      if(event.button===0)controls.mouseButtons.LEFT=event.shiftKey ? THREE.MOUSE.PAN : null;
    }, {capture:true});
    const home = () => { camera.position.fromArray(data.camera.position); controls.target.fromArray(data.camera.target); controls.update(); navigation.constrain(); };
    home();
    const {setupWebLighting} = await import(moduleURL(libs.lighting));
    const lighting = await setupWebLighting({THREE, scene, renderer, camera, controls, data, libs, moduleURL});
    const keys = new Set(); let free = false;
    const mode = document.getElementById('mode');
    const clearKeys = () => keys.clear();
    const setFree = value => {
      free = value; clearKeys(); controls.enabled = !free;
      document.getElementById('speed').disabled = !free;
      mode.setAttribute('aria-pressed', String(free)); mode.textContent = free ? 'Orbit view' : 'Free camera';
      status.textContent = free ? 'Drag to look · WASD move · Q/E down/up · Click a building for info' : 'Drag to orbit under cursor · Scroll towards cursor · Click a building for info';
    };
    mode.onclick = () => { setFree(!free); mode.blur(); };
    renderer.domElement.addEventListener('wheel', event => {
      event.preventDefault();
      navigation.zoom(event.deltaY, event.deltaMode, event.clientX, event.clientY, renderer.domElement.getBoundingClientRect(), free);
    }, {passive: false});
    document.getElementById('home').onclick = () => { setFree(false); home(); };
    document.getElementById('fullscreen').onclick = async () => {
      try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); }
      catch (_) { status.textContent = 'Fullscreen is unavailable in this browser.'; }
    };
    const movementKeys = new Set(['w','a','s','d','q','e','arrowup','arrowdown','arrowleft','arrowright','shift']);
    window.addEventListener('keydown', e => {
      if (e.key === 'Escape') { setFree(false); return; }
      if (e.target.closest('input,textarea,select,button') || !free || !movementKeys.has(e.key.toLowerCase())) return;
      e.preventDefault(); keys.add(e.key.toLowerCase());
    });
    window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', clearKeys);
    document.addEventListener('visibilitychange', clearKeys);
    let dragging = false, lastX = 0, lastY = 0;
    renderer.domElement.addEventListener('pointerdown', e => {
      if (e.button !== 0 || (!free && e.shiftKey)) return;
      if(!free)navigation.beginOrbit(e.clientX,e.clientY,renderer.domElement.getBoundingClientRect());
      dragging = true; lastX = e.clientX; lastY = e.clientY; renderer.domElement.setPointerCapture(e.pointerId);
    });
    renderer.domElement.addEventListener('pointerup', () => { dragging = false; });
    renderer.domElement.addEventListener('pointercancel', () => { dragging = false; });
    renderer.domElement.addEventListener('lostpointercapture', () => { dragging = false; });
    const angles = new THREE.Euler(0, 0, 0, 'YXZ');
    renderer.domElement.addEventListener('pointermove', e => {
      if (!dragging) return;
      if(!free){navigation.orbit(e.clientX-lastX,e.clientY-lastY,renderer.domElement.clientHeight);lastX=e.clientX;lastY=e.clientY;return;}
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
    let before = performance.now(),floors=null;
    const move = new THREE.Vector3(), forward = new THREE.Vector3(), right = new THREE.Vector3();
    renderer.setAnimationLoop(now => {
      if(floors?.isOpen){before=now;return;}
      const dt = Math.min((now - before) / 1000, 0.05); before = now;
      if (free) {
        camera.getWorldDirection(forward); forward.y = 0;
        if (forward.lengthSq() < 1e-8) forward.set(0, 0, -1); forward.normalize();
        right.crossVectors(forward, camera.up).normalize(); move.set(0, 0, 0);
        if (keys.has('w') || keys.has('arrowup')) move.add(forward);
        if (keys.has('s') || keys.has('arrowdown')) move.sub(forward);
        if (keys.has('d') || keys.has('arrowright')) move.add(right);
        if (keys.has('a') || keys.has('arrowleft')) move.sub(right);
        if (keys.has('e')) move.y += 1; if (keys.has('q')) move.y -= 1;
        if (move.lengthSq()) { move.normalize().multiplyScalar(Number(speed.value) * dt * (keys.has('shift') ? 4 : 1)); navigation.translate(move); }
      } else if(controls.enabled)controls.update();
      if(free||controls.enabled)navigation.constrain();
      if (lighting) lighting.tick();
      renderer.render(scene, camera);
    });
    setFree(false);
    const {setupWebSelection}=await import(moduleURL(libs.selection));
    const {setupBuildingSearch,frameBuilding}=await import(moduleURL(libs.search));
    const focusBuilding=bounds=>{
      setFree(false);
      const left=document.getElementById('buildingSearchPanel'),right=document.getElementById('buildingInfoPanel');
      const panels=innerWidth>900?(!left.hidden?left.offsetWidth+36:0)+(!right.hidden?right.offsetWidth+36:0):0;
      frameBuilding(THREE,camera,controls,bounds,{aspect:Math.max(.3,(innerWidth-panels)/innerHeight),groundY:navigation.groundY});navigation.constrain();
    };
    const selection=setupWebSelection({THREE,scene,camera,renderer,propertyImages:data.propertyImages||{},onSelect:focusBuilding});
    const search=setupBuildingSearch({selection,onFocus:()=>{}});
    const {setupWebFloors,animateFloorCamera}=await import(moduleURL(libs.floors));
    let floorReturn=null,floorFlight=null;
    const lockFloorNavigation=locked=>{
      renderer.domElement.style.pointerEvents=locked?'none':'';
      for(const id of ['mode','home','buildingSearchToggle','lightingToggle'])document.getElementById(id).disabled=locked;
      document.getElementById('buildingSearchPanel').inert=locked;
    };
    const flightDuration=()=>matchMedia('(prefers-reduced-motion: reduce)').matches?0:1200;
    floors=setupWebFloors({THREE,OrbitControls,selection,data,onOpen:async(info,floor,signal)=>{
      floorFlight?.abort();
      floorReturn ||= {position:camera.position.clone(),target:controls.target.clone(),free};
      setFree(false);lockFloorNavigation(true);
      controls.enabled=false;
      const box=selection.bounds(info.id),center=box.getCenter(new THREE.Vector3()),size=box.getSize(new THREE.Vector3());
      const sy=info.floor_scale?.[1]||1;
      center.y=box.min.y+(floor.elevation_m+floor.height_m*.5)*sy;
      const angle=THREE.MathUtils.degToRad(camera.fov)/2;
      const altitude=Math.max(size.z/2,size.x/(2*camera.aspect))/Math.tan(angle)*1.25+floor.height_m*sy;
      const position=center.clone().add(new THREE.Vector3(0,Math.max(altitude,2),.001));
      floorFlight=new AbortController();const active=floorFlight;
      signal.addEventListener('abort',()=>active.abort(),{once:true});
      return animateFloorCamera({camera,controls,position,target:center,duration:flightDuration(),signal:active.signal});
    },onClose:()=>{
      floorFlight?.abort();const saved=floorReturn;if(!saved){lockFloorNavigation(false);controls.enabled=true;return;}
      floorFlight=new AbortController();const active=floorFlight;
      animateFloorCamera({camera,controls,position:saved.position,target:saved.target,duration:flightDuration(),signal:active.signal}).then(done=>{if(done){floorReturn=null;lockFloorNavigation(false);setFree(saved.free);}});
    }});
    // Public extension point for future UI, hotspots, selection and scene interactions.
    window.roadViewer = {THREE, scene, camera, renderer, controls, navigation, lighting, selection, search, floors, metadata: {format: data.format, version: data.version, units: data.units}, home, setFree};
    window.dispatchEvent(new CustomEvent('road-viewer-ready', {detail: window.roadViewer}));
    document.getElementById('loading').hidden = true;
  } catch (error) {
    document.getElementById('loading').textContent = 'Could not open this scene: ' + error.message;
    status.textContent = 'Use a current browser with WebGL enabled.';
    console.error(error);
  }
}

export function buildWebHTML(state, libraries) {
  for(const id of propertyImageIds(state))if(!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(state.propertyImages?.[id]||''))throw new Error('Embed building images before creating the HTML export.');
  const runtime = viewerRuntime.toString().replace('UNPACK_IMAGES', '(' + unpackImages.toString() + ')');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Road Agent · Web scene</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#18202a;color:#f7f9fc;font:14px system-ui,sans-serif;overflow:hidden}#viewport{position:fixed;inset:0}canvas{display:block;touch-action:none}header{position:fixed;top:18px;left:18px;right:18px;display:flex;align-items:center;gap:12px;pointer-events:none}header>*{pointer-events:auto}.glass{background:#15212cdb;border:1px solid #ffffff38;backdrop-filter:blur(16px);box-shadow:0 8px 28px #0003;border-radius:16px}.brand{padding:13px 20px;font-weight:650}.brand small{display:block;color:#b3c6d8;font-size:11px;font-weight:400;margin-top:3px}nav{margin-left:auto;display:flex;gap:6px;padding:6px}button{color:inherit;background:transparent;border:1px solid transparent;border-radius:10px;padding:10px 14px;cursor:pointer;font:inherit}button:hover,button[aria-pressed=true]{background:#ffffff20;border-color:#ffffff35}button:focus-visible,input:focus-visible{outline:2px solid #75c9ff;outline-offset:2px}footer{position:fixed;bottom:18px;left:50%;transform:translateX(-50%);padding:12px 18px;display:flex;align-items:center;gap:18px;max-width:calc(100% - 36px);font-size:12px;color:#d1deea}label{display:flex;align-items:center;gap:8px;white-space:nowrap}input{width:85px}#loading{position:fixed;top:45%;left:50%;transform:translateX(-50%);padding:20px;max-width:90%;text-align:center}[hidden]{display:none!important}@media(max-width:650px){header{top:8px;left:8px;right:8px;gap:6px}.brand{padding:10px}.brand small{display:none}button{padding:10px 8px;font-size:12px}footer{bottom:8px;flex-wrap:wrap;justify-content:center;gap:8px;width:calc(100% - 16px)}}
</style></head><body>
<main id="viewport" aria-label="Interactive 3D scene"></main>
<header><div class="brand glass">Road Agent<small>Interactive web scene</small></div><nav class="glass" aria-label="Scene controls"><button id="mode" aria-pressed="false">Free camera</button><button id="home">Reset view</button><button id="buildingSearchToggle" aria-expanded="false" aria-controls="buildingSearchPanel">Buildings</button><button id="buildingInfoToggle" aria-expanded="false" aria-controls="buildingInfoPanel">Building info</button><button id="lightingToggle" aria-expanded="false" aria-controls="lightingPanel">Lighting</button><button id="fullscreen">Fullscreen</button></nav></header>
<style>#buildingSearchPanel{position:fixed;left:18px;top:88px;width:300px;max-width:calc(100% - 36px);max-height:calc(100% - 210px);overflow:auto;padding:18px;scrollbar-width:thin;scrollbar-color:#657b8b #1d2c38}#buildingSearchPanel h2{font-size:17px;margin:0 30px 14px 0}#buildingSearchClose{position:absolute;right:8px;top:8px}#buildingSearchPanel label{display:block;font-size:12px;color:#b3c6d8;margin-top:12px}#buildingSearchPanel input,#buildingSearchPanel select{box-sizing:border-box;display:block;width:100%;margin-top:6px;padding:9px;background:#243443;border:1px solid #ffffff38;border-radius:8px;color:white;font:inherit}#buildingSearchPanel p{font-size:12px;line-height:1.5;color:#b3c6d8}#buildingSearchResults{list-style:none;padding:0;margin:12px 0}#buildingSearchResults button{display:block;width:100%;text-align:left;background:#ffffff0b;border-color:#ffffff18;margin:6px 0;padding:12px;overflow-wrap:anywhere}#buildingSearchResults strong,#buildingSearchResults span{display:block}#buildingSearchResults span{margin-top:5px;color:#b3c6d8;font-size:11px}#buildingSearchPagination{display:flex;align-items:center;justify-content:space-between;gap:4px;font-size:11px}#buildingSearchPagination button{padding:8px}button:disabled{opacity:.4;cursor:default}@media(max-width:900px){#buildingSearchPanel{left:8px;top:88px}}@media(max-width:650px){header .brand{display:none}header nav{margin-left:0;width:100%;flex-wrap:wrap;justify-content:center}body #buildingSearchPanel,body #buildingInfoPanel,body #lightingPanel{top:132px;max-height:calc(100% - 265px)}}</style>
<aside id="buildingSearchPanel" class="glass" aria-label="Find buildings" hidden><button id="buildingSearchClose" aria-label="Close building search">×</button><h2>Find buildings</h2><label>Search name or copy ID<input id="buildingSearchInput" type="search" maxlength="200" autocomplete="off" placeholder="e.g. Garden Villa"></label><label>Category<select id="buildingCategoryFilter"></select></label><label>Status<select id="buildingStatusFilter"></select></label><p id="buildingSearchCount" role="status" aria-live="polite"></p><button id="buildingSearchClear">Clear filters</button><p>Filters hide non-matching buildings. Roads and ground stay visible. Select a result to focus its camera view.</p><p id="buildingSearchEmpty"></p><ul id="buildingSearchResults" aria-label="Matching buildings"></ul><div id="buildingSearchPagination"><button id="buildingSearchPrevious" aria-label="Previous building results">Previous</button><span id="buildingSearchPage"></span><button id="buildingSearchNext" aria-label="Next building results">Next</button></div></aside>
<style>#buildingInfoPanel{position:fixed;right:18px;top:88px;width:320px;max-width:calc(100% - 36px);max-height:calc(100% - 210px);overflow:auto;padding:18px}#buildingInfoPanel h2{font-size:17px;margin:0 30px 10px 0;overflow-wrap:anywhere}#buildingInfoClose{position:absolute;right:8px;top:8px}#buildingInfoHint{color:#b3c6d8;font-size:12px;line-height:1.5}#buildingInfoFields{display:grid;gap:5px;margin:18px 0 0}#buildingInfoFields dt{font-size:11px;color:#b3c6d8;margin-top:8px}#buildingInfoFields dd{font-size:13px;margin:0;overflow-wrap:anywhere}@media(max-width:650px){#buildingInfoPanel{top:72px;right:8px}}</style>
<style>#buildingInfoPanel{scrollbar-width:thin;scrollbar-color:#657b8b #1d2c38}#buildingSourceDetails{margin-top:16px;color:#b3c6d8;font-size:12px}#buildingSourceDetails summary{cursor:pointer}#buildingSourceFields{overflow-wrap:anywhere}#buildingSourceFields dd{margin:4px 0 12px;color:#f7f9fc}</style>
<style>#buildingInfoImage{display:block;width:100%;max-height:220px;object-fit:contain;border-radius:8px;margin:12px 0}#buildingInfoImage[hidden]{display:none}#buildingInfoDescription{white-space:pre-wrap;overflow-wrap:anywhere;font-size:13px;line-height:1.6}</style>
<aside id="buildingInfoPanel" class="glass" aria-label="Building information" hidden><button id="buildingInfoClose" aria-label="Close building information">×</button><h2 id="buildingInfoTitle">Building information</h2><p id="buildingInfoHint"></p><img id="buildingInfoImage" alt="" hidden><p id="buildingInfoDescription" hidden></p><select id="buildingFloorChoice" aria-label="Floor to explore" hidden></select><button id="buildingFloorsOpen" hidden>Explore building floors</button><p id="buildingFloorsNote"></p><dl id="buildingInfoFields"></dl><details id="buildingSourceDetails" hidden><summary>Source details</summary><dl id="buildingSourceFields"></dl></details></aside>
<style>#floorExplorer{color:#f7f9fc;background:#15212c;border:1px solid #ffffff38;border-radius:16px;width:min(1100px,94vw);max-width:94vw;height:min(780px,90vh);max-height:90vh;padding:0;overflow:hidden}#floorExplorer::backdrop{background:#081018d9}#floorExplorerHeader{padding:16px 20px;display:flex;gap:12px;align-items:center;flex-wrap:wrap}#floorExplorerHeader h2{font-size:17px;margin:0;flex:1}#floorExplorerHeader select{background:#243443;color:white;border:1px solid #ffffff38;border-radius:8px;padding:8px;max-width:220px}#floorExplorerTabs{display:flex;gap:4px;flex-wrap:wrap;padding:0 16px 12px;border-bottom:1px solid #ffffff20}#floorExplorerContent{height:calc(100% - 165px);min-height:100px;position:relative;background:#e7edf2;overflow:hidden}#floorExplorerContent canvas,#floorPlanView,#floorRenderImage{display:block;width:100%;height:100%}#floorPlanView svg{width:100%;height:100%}#floorRenderImage{object-fit:contain}#floorExplorerFooter{padding:10px 16px;display:flex;align-items:center;gap:12px;justify-content:space-between}#floorExplorerStatus{font-size:12px;color:#b3c6d8;white-space:pre-line}#buildingFloorsNote{font-size:12px;color:#b3c6d8;line-height:1.4}#buildingFloorsOpen{border-color:#75c9ff66;width:100%;margin-top:12px}@media(max-width:650px){#floorExplorerHeader{padding:10px}#floorExplorerTabs{padding:0 6px 6px}#floorExplorerContent{height:calc(100% - 220px)}#floorExplorerFooter{padding:8px;align-items:flex-start}#floorExplorerHeader h2{font-size:14px}}</style>
<style>#buildingFloorChoice{width:100%;padding:10px;border:1px solid #75c9ff66;border-radius:8px;background:#243443;color:white}#floorExplorer{animation:floorReveal .45s ease-out}@keyframes floorReveal{from{opacity:0}to{opacity:1}}@media(prefers-reduced-motion:reduce){#floorExplorer{animation:none}}#floorExplorer[open]{display:flex;flex-direction:column}#floorExplorerHeader,#floorExplorerTabs,#floorExplorerFooter{flex-shrink:0}#floorExplorerContent{height:auto;flex:1;min-height:0}#floorExplorerFooter{min-height:48px}#floorExplorerTabs button[aria-selected="true"]{background:#1688ba44;border-color:#75c9ff}#floorExplorerTabs button:focus-visible{outline:2px solid #75c9ff}</style>
<section id="floorExplorer" aria-label="Building floor explorer" hidden><div id="floorExplorerContent"></div><aside id="floorInfoPanel"><div id="floorExplorerHeader"><h2 id="floorExplorerTitle">Building floors</h2><label>Floor <select id="floorExplorerSelect"></select></label><button id="floorExplorerClose" aria-label="Close floor explorer">×</button></div><div id="floorExplorerTabs" role="tablist" aria-label="Floor views"><button role="tab" data-floor-mode="plan" aria-selected="true">Floor plan</button><button role="tab" data-floor-mode="perspective" aria-selected="false">3D view</button><button role="tab" data-floor-mode="top" aria-selected="false">Top 3D view</button><button role="tab" data-floor-mode="perspective-image" aria-selected="false">3D image</button><button role="tab" data-floor-mode="top-image" aria-selected="false">Top 3D image</button></div><span id="floorExplorerStatus" role="status"></span><h3>Floor plan</h3><div id="floorPlanView"></div><h3>Top rendered image</h3><img id="floorRenderImage" alt="Top rendered floor" hidden><h3>3D rendered image</h3><img id="floorPerspectiveImage" alt="Perspective rendered floor"><div id="floorExplorerFooter"><button id="floorExplorerBack">Back to building</button><button id="floorExplorerDownload" disabled>Download view</button></div></aside></section>
<style>#floorExplorer{position:fixed;inset:0;z-index:30;width:100vw;max-width:none;height:100vh;max-height:none;border:0;border-radius:0;background:#e7edf2;display:block}#floorExplorer[hidden]{display:none}#floorExplorerContent{position:absolute;inset:0 360px 0 0;width:auto;height:100%;min-height:0}#floorInfoPanel{position:absolute;right:0;top:0;bottom:0;width:340px;padding:10px;overflow:auto;background:#15212c;color:white}#floorExplorerHeader{padding:10px;display:flex}#floorExplorerTabs{padding:6px;gap:2px}#floorExplorerTabs button{font-size:11px;padding:7px}#floorExplorerHeader h2{flex:0 0 100%;padding-right:22px}#floorExplorerClose{position:absolute;right:12px;top:12px}#floorExplorerFooter{position:sticky;bottom:0;background:#15212c}#floorInfoPanel h3{font-size:13px;margin:16px 8px 8px}#floorPlanView{height:220px;background:#fafcfd}#floorRenderImage,#floorPerspectiveImage{display:block;width:100%;height:auto;border-radius:8px}#floorExplorerFooter{flex-wrap:wrap;padding:10px 4px}#floorExplorerStatus{width:100%}@media(max-width:650px){#floorExplorerContent{inset:0 0 45% 0;height:55%}#floorInfoPanel{top:55%;width:auto;left:0}#floorExplorerHeader{padding:4px}}</style>
<style>#lightingPanel{position:fixed;right:18px;top:88px;width:300px;max-width:calc(100% - 36px);max-height:calc(100% - 190px);overflow:auto;padding:16px}#lightingPanel h2{font-size:15px;display:flex;justify-content:space-between;align-items:center;margin:0 0 8px}#lightingPanel label{display:block;margin:14px 0}#lightingPanel label span{float:right;color:#b3c6d8}#lightingPanel input[type=range]{display:block;width:100%;margin-top:8px}#lightingPanel input[type=checkbox]{width:auto}#lightingPanel .presets{display:flex;gap:4px}#lightingPanel .presets button{flex:1;background:#ffffff14;padding:9px}#lightingPanel p{font-size:12px;line-height:1.5;color:#b3c6d8}#restoreLight{width:100%;border-color:#ffffff38}@media(max-width:650px){#lightingPanel{top:72px;right:8px;width:280px;max-height:calc(100% - 160px)}}
</style><aside id="lightingPanel" class="glass" aria-label="Sun and sky controls" hidden>
<h2><span id="lightHeading">Sun &amp; sky</span><button id="lightingClose" aria-label="Close lighting">×</button></h2>
<label>Sky<select id="skyPreset" aria-label="Sky preset" style="display:block;width:100%;margin-top:8px;background:#243443;color:white;border:1px solid #ffffff38;border-radius:8px;padding:8px"><option value="physical">Physical sky</option></select></label><img id="skyPreview" alt="Selected sky preview" hidden style="width:100%;border-radius:8px;margin-bottom:8px">
<div class="presets"><button data-light-time="dawn">Dawn</button><button data-light-time="day">Day</button><button data-light-time="night">Night</button></div>
<label><span id="sunAzimuthLabel" style="float:none">Sun direction</span><span id="sunAzimuthValue"></span><input id="sunAzimuth" type="range" min="0" max="359" step="1" aria-label="Sun direction"></label>
<label><span id="sunElevationLabel" style="float:none">Sun height</span><span id="sunElevationValue"></span><input id="sunElevation" type="range" min="1" max="89" step="1" aria-label="Sun height"></label>
<label><span id="sunPowerLabel" style="float:none">Sun strength</span><span id="sunPowerValue"></span><input id="sunPower" type="range" min="0" max="300" step="1" aria-label="Sun strength"></label>
<label>Sky rotation<span id="skyRotateValue"></span><input id="skyRotate" type="range" min="0" max="359" step="1" aria-label="Sky rotation"></label>
<label>Sky strength<span id="skyPowerValue"></span><input id="skyPower" type="range" min="-3" max="3" step="0.1" aria-label="Sky strength"></label>
<label>Street lamps<span id="lampPowerValue"></span><input id="lampPower" type="range" min="0" max="300" step="1" aria-label="Street lamp strength"></label>
<label><input id="bakedLight" type="checkbox" disabled> Use exported baked light</label>
<button id="restoreLight" data-light-time="saved">Restore exported light</button><p id="lightingStatus" role="status"></p>
</aside>
<div id="loading" class="glass" role="status">Opening your scene…</div>
<style>footer{width:max-content;flex-wrap:wrap;justify-content:center}footer #status{flex-basis:100%;text-align:center}</style>
<footer class="glass"><span id="status" role="status">Loading…</span><label title="Mouse-wheel zoom sensitivity in both camera modes.">Scroll speed <input id="scrollSpeed" type="range" min="0.25" max="4" step="0.25" value="1" aria-label="Scroll speed multiplier"><output id="scrollSpeedValue" for="scrollSpeed">1×</output></label><label title="WASD and Q/E movement in Free camera. Mouse-wheel zoom is independent.">Walk speed <input id="speed" type="range" min="1" max="100" value="12" aria-label="Walk speed in metres per second" disabled><output id="speedValue" for="speed">12 m/s</output></label></footer>
<script id="road-scene" type="application/json">${scriptJSON(state)}</script>
<script id="road-libraries" type="application/json">${scriptJSON(libraries)}</script>
<script>(${runtime})();</script>
</body></html>`;
}

export function downloadWebHTML(html) {
  const url = URL.createObjectURL(new Blob([html], {type: 'text/html;charset=utf-8'}));
  const link = document.createElement('a'); link.href = url; link.download = 'road-scene.html';
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
