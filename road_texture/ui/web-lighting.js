// Shared packaging helper and standalone viewer lighting. No editor dependencies.
export function captureBakedLight(THREE, renderer, bake, vertex, fragment) {
  if (!bake) return null;
  const read = target => {
    const Type = target.texture.type === THREE.HalfFloatType ? Uint16Array : Float32Array;
    const pixels = new Type(target.width * target.height * 4);
    renderer.readRenderTargetPixels(target, 0, 0, target.width, target.height, pixels);
    const bytes = new Uint8Array(pixels.buffer); let binary = '';
    for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return {width: target.width, height: target.height, type: target.texture.type, array: Type.name, pixels: btoa(binary)};
  };
  const walls = bake.walls;
  return {time: bake.time, vertex, fragment, map: read(bake.map), matrix: bake.matrix.toArray(), tol: [...bake.tol, bake.base, 0],
    walls: walls ? {map: read(walls.map), pos: walls.pos.toArray(), mats: walls.mats.map(m => m.toArray()), rects: walls.rects.map(r => r.toArray())} : null};
}

export async function setupWebLighting({THREE, scene, renderer, camera, controls, data, libs, moduleURL}) {
  const $ = id => document.getElementById(id);
  const sun = scene.children.find(o => o.isDirectionalLight);
  if (!sun) { $('lightingToggle').hidden = true; return null; }
  const saved = {background: scene.background, environment: scene.environment, bg: scene.backgroundIntensity, env: scene.environmentIntensity,
    br: scene.backgroundRotation.clone(), er: scene.environmentRotation.clone(), exposure: renderer.toneMappingExposure, fog: scene.fog && scene.fog.clone(),
    sun: sun.intensity, color: sun.color.clone(), position: sun.position.clone(), target: sun.target.position.clone()};
  const fills = scene.children.filter(o => o.isHemisphereLight || o.isAmbientLight);
  const savedFills = fills.map(o => o.intensity);
  const stars = scene.getObjectByName('stars'), starsVisible = stars && stars.visible;
  const lampGroup = scene.getObjectByName('Street lamps'), lamps = [];
  if (lampGroup) lampGroup.traverse(o => lamps.push({o, visible: o.visible, intensity: o.intensity, emissive: o.material && o.material.emissiveIntensity, opacity: o.material && o.material.opacity}));
  const definitions = data.lighting && data.lighting.lamps || [];
  const pool = lamps.filter(item => item.o.isSpotLight).map(item => item.o);
  if (lampGroup && !pool.length) for (let i = 0; i < Math.min(12, definitions.length); i++) {
    const s = new THREE.SpotLight(0xffcf96, 0, 60, 1.15, 0.85, 2); s.visible = false;
    lampGroup.add(s, s.target); pool.push(s); lamps.push({o:s, visible:false, intensity:0});
  }
  let poolAt = null;
  const tick = () => {
    if (!definitions.length || (poolAt && poolAt.distanceToSquared(camera.position) < 16)) return;
    poolAt = camera.position.clone();
    const nearest = definitions.map(d => ({d, distance: new THREE.Vector3().fromArray(d.foot).distanceToSquared(camera.position)})).sort((a,b) => a.distance - b.distance);
    pool.forEach((s, i) => {const entry = nearest[i]; if (!entry) {s.visible = false; return;} const d = entry.d;
      s.position.fromArray(d.head); s.target.position.fromArray(d.head).addScaledVector(new THREE.Vector3().fromArray(d.dir),2).setY(d.foot[1]-1); s.target.updateMatrixWorld();});
  };
  const direction = saved.position.clone().sub(saved.target).normalize();
  let initialAzimuth = (THREE.MathUtils.radToDeg(Math.atan2(direction.x, -direction.z)) + 360) % 360;
  let initialElevation = THREE.MathUtils.radToDeg(Math.asin(direction.y));
  const settings = {mode: 'saved', azimuth: initialAzimuth, elevation: initialElevation, rotation: 0, sun: 100, sky: 0, lamps: 100};
  const ids = {azimuth: 'sunAzimuth', elevation: 'sunElevation', rotation: 'skyRotate', sun: 'sunPower', sky: 'skyPower', lamps: 'lampPower'};
  let uniforms = null, activeSky = null, generated = null, timer = null, revision = 0, lightDirty = false, skyBuilderPromise = null;
  const decodeMap = map => {
    const bytes = Uint8Array.from(atob(map.pixels), c => c.charCodeAt(0));
    const t = new THREE.DataTexture(new globalThis[map.array](bytes.buffer), map.width, map.height, THREE.RGBAFormat, map.type);
    t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; return t;
  };
  const skyEntries = new Map((data.skies || []).map(entry=>[entry.id,entry])), skyCache = new Map();
  for(const entry of skyEntries.values()) {const option=document.createElement('option');option.value=entry.id;option.textContent=entry.name;$('skyPreset').appendChild(option);}
  const skyLabel = id => {
    $('skyPreset').value=id;const entry=skyEntries.get(id);$('skyPreview').hidden=!entry;
    if(entry)$('skyPreview').src=entry.thumb;
  };
  const setBake = on => {
    if (uniforms) uniforms.bakeOn.value = on ? 1 : 0;
    $('bakedLight').checked = !!on; $('bakedLight').disabled = !data.bake || lightDirty;
    $('lightingStatus').textContent = on ? 'Saved baked light. Change a light to use live lighting; Restore exported light brings the bake back.' : (data.bake ? 'Live lighting. Restore exported light to use the saved bake.' : 'Live lighting. Bake light in Road Agent before exporting to include a saved bake.');
  };
  if (data.bake) {
    const texture = decodeMap;
    const bake = data.bake, walls = bake.walls;
    uniforms = {bakeOn: {value: 1}, bakeMap: {value: texture(bake.map)}, bakeMatrix: {value: new THREE.Matrix4().fromArray(bake.matrix)}, bakeTol: {value: new THREE.Vector4().fromArray(bake.tol)},
      vbOn: {value: walls ? 1 : 0}, vbMap: {value: walls ? texture(walls.map) : null}, vbN: {value: walls ? walls.mats.length : 0}, vbPos: {value: new THREE.Vector3().fromArray(walls ? walls.pos : [0,0,0])},
      vbMat: {value: [0,1,2,3].map(i => new THREE.Matrix4().fromArray(walls && walls.mats[i] || new THREE.Matrix4().toArray()))},
      vbRect: {value: [0,1,2,3].map(i => new THREE.Vector4().fromArray(walls && walls.rects[i] || [0,0,0,0]))}};
    const materials = new Set(); scene.traverse(o => { for (const m of [].concat(o.material || [])) if (m.isMeshStandardMaterial) materials.add(m); });
    for (const material of materials) {
      material.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = 'varying vec3 vBakeWorld;\nvarying float vBakeUp;\nvarying vec3 vBakeN;\n' + shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + bake.vertex + '\nvBakeN = normalize((vec4(transformedNormal,0.0)*viewMatrix).xyz); vBakeUp = vBakeN.y;');
        shader.fragmentShader = 'uniform highp sampler2D bakeMap; uniform mat4 bakeMatrix; uniform float bakeOn; uniform vec4 bakeTol;\nuniform highp sampler2D vbMap; uniform float vbOn; uniform int vbN; uniform vec3 vbPos; uniform mat4 vbMat[4]; uniform vec4 vbRect[4];\nvarying vec3 vBakeWorld; varying float vBakeUp; varying vec3 vBakeN;\n' + shader.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + bake.fragment);
      };
      material.customProgramCacheKey = () => 'road-web-bake-v1'; material.needsUpdate = true;
    }
  }
  const sync = () => {
    const night=settings.mode==='night' || (settings.mode==='hdri' && activeSky && activeSky.kind==='night')
      || (settings.mode==='saved' && ((data.lighting && data.lighting.time==='night') || (skyEntries.get(data.skyCurrent) || {}).kind==='night'));
    const name=night?'Moon':'Sun';
    $('lightHeading').textContent=name+' & sky';$('lightingPanel').setAttribute('aria-label',name+' and sky controls');
    for(const [id,suffix] of [['sunAzimuth','direction'],['sunElevation','height'],['sunPower','strength']]){
      $(id+'Label').textContent=name+' '+suffix;$(id).setAttribute('aria-label',name+' '+suffix);
    }
    for (const [key, id] of Object.entries(ids)) {$(id).value = settings[key]; $(id + 'Value').textContent = Math.round(settings[key] * 10) / 10 + (['azimuth','elevation','rotation'].includes(key) ? '°' : key === 'sky' ? ' EV' : '%');}
  };
  const moveSun = () => {
    const az = THREE.MathUtils.degToRad(settings.azimuth - settings.rotation), el = THREE.MathUtils.degToRad(settings.elevation);
    const distance = Math.max(saved.position.distanceTo(saved.target), 100);
    sun.target.position.copy(saved.target);
    sun.position.copy(saved.target).add(new THREE.Vector3(Math.sin(az)*Math.cos(el), Math.sin(el), -Math.cos(az)*Math.cos(el)).multiplyScalar(distance));
    sun.target.updateMatrixWorld(); sun.shadow.needsUpdate = true;
  };
  const applyStrength = () => {
    const base = activeSky || {sun: saved.sun, env: saved.env, bg: saved.bg};
    const skyAffectsSun = settings.mode === 'hdri' || (settings.mode === 'saved' && data.skyCurrent && data.skyCurrent !== 'physical');
    sun.intensity = base.sun * settings.sun / 100 * (skyAffectsSun ? Math.pow(2,settings.sky) : 1);
    scene.environmentIntensity = base.env * Math.pow(2, settings.sky); scene.backgroundIntensity = base.bg * Math.pow(2, settings.sky);
    const rotate = THREE.MathUtils.degToRad(settings.rotation);
    scene.backgroundRotation.y = (settings.mode === 'saved' ? saved.br.y : 0) + rotate;
    scene.environmentRotation.y = (settings.mode === 'saved' ? saved.er.y : 0) + rotate;
    const level = (settings.mode === 'hdri' ? activeSky.lamps : settings.mode === 'night' ? 1 : settings.mode === 'dawn' ? 0.6 : settings.mode === 'saved' ? (data.lighting && data.lighting.lampLevel || 0) : 0) * settings.lamps / 100;
    if (stars) stars.visible = settings.mode === 'saved' ? starsVisible : settings.mode === 'night';
    for (const item of lamps) {
      const o = item.o;
      if (o.isSpotLight) {o.visible = level > 0; o.intensity = 320 * level;}
      if (o.material && o.material.emissive) o.material.emissiveIntensity = 30 * Math.min(level, 1.5);
      if (o.material && o.material.transparent && o.material.map) {o.material.opacity = Math.min(0.3 * level, 0.9); o.visible = level > 0 && !(uniforms && uniforms.bakeOn.value);}
    }
    moveSun(); sync();
  };
  const makeNight = () => {
    const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 256;
    const ctx = canvas.getContext('2d'), gradient = ctx.createLinearGradient(0,0,0,256);
    gradient.addColorStop(0,'#020309'); gradient.addColorStop(0.5,'#16213a'); gradient.addColorStop(1,'#06080e');
    ctx.fillStyle = gradient; ctx.fillRect(0,0,512,256);
    const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.mapping = THREE.EquirectangularReflectionMapping; return t;
  };
  const rebuildSky = async token => {
    try {
      if (settings.mode === 'saved') return;
      const mode = settings.mode;
      let bg, env, color, base, exposure, fog;
      if (mode === 'night') {
        bg = env = makeNight(); color = new THREE.Color(0x9fb6ff); base = {sun: 0.12, env: 0.15, bg: 1}; exposure = 0.9; fog = new THREE.Color(0x070b16);
      } else {
        skyBuilderPromise = skyBuilderPromise || import(moduleURL(libs.sky));
        const {buildSkyMaps} = await skyBuilderPromise;
        if (token !== revision) return;
        const sky = buildSkyMaps({elevation: THREE.MathUtils.degToRad(settings.elevation), azimuth: THREE.MathUtils.degToRad(settings.azimuth), width:256, height:128, discScale:1e-3});
        const tex = pixels => {const t = new THREE.DataTexture(pixels, sky.width, sky.height, THREE.RGBAFormat, THREE.HalfFloatType); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.LinearSRGBColorSpace; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;};
        bg = tex(sky.disc); env = tex(sky.plain); color = new THREE.Color().fromArray(sky.sun.color);
        base = {sun: sky.sun.irradiance, env:1, bg:1};
        const Y = sky.skyIrradiance[0]*0.2126 + sky.skyIrradiance[1]*0.7152 + sky.skyIrradiance[2]*0.0722;
        exposure = (mode === 'dawn' ? 0.7 : 1) * Math.PI / Math.max(sky.sun.irradiance * Math.sin(THREE.MathUtils.degToRad(settings.elevation)) + Y, 1e-6);
        fog = new THREE.Color().fromArray(sky.horizon);
      }
      if (token !== revision) {bg.dispose(); if (env !== bg) env.dispose(); return;}
      scene.background = bg; scene.environment = env; sun.color.copy(color); activeSky = base;
      renderer.toneMappingExposure = exposure; scene.fog = new THREE.FogExp2(fog, mode === 'night' ? 0.0005 : 0.00035);
      fills.forEach(o => o.intensity = mode === 'night' ? 0.06 : 0);
      if (generated) {generated.bg.dispose(); if (generated.env !== generated.bg) generated.env.dispose();} generated = {bg, env};
      applyStrength();
    } catch (error) {$('lightingStatus').textContent = 'Could not update sky: ' + error.message; console.error(error);}
  };
  const restore = () => {
    lightDirty = false;
    revision++; clearTimeout(timer); settings.mode = 'saved'; settings.azimuth = initialAzimuth; settings.elevation = initialElevation;
    settings.rotation = 0; settings.sun = settings.lamps = 100; settings.sky = 0; activeSky = null;
    scene.background = saved.background; scene.environment = saved.environment; scene.backgroundIntensity = saved.bg; scene.environmentIntensity = saved.env;
    scene.backgroundRotation.copy(saved.br); scene.environmentRotation.copy(saved.er); scene.fog = saved.fog && saved.fog.clone();
    renderer.toneMappingExposure = saved.exposure; sun.color.copy(saved.color); sun.intensity = saved.sun; sun.position.copy(saved.position); sun.target.position.copy(saved.target);
    fills.forEach((o,i) => o.intensity = savedFills[i]);
    if (stars) stars.visible = starsVisible;
    lamps.forEach(({o, visible, intensity, emissive, opacity}) => {o.visible = visible; if (intensity !== undefined) o.intensity = intensity; if (emissive !== undefined) o.material.emissiveIntensity = emissive; if (opacity !== undefined) o.material.opacity = opacity;});
    skyLabel(data.skyCurrent || 'physical');setBake(!!data.bake); sync();
  };
  const selectSky = async id => {
    if(id !== 'physical' && !skyEntries.has(id))throw new Error('That HDRI was not included in this export.');
    clearTimeout(timer);const token=++revision;lightDirty=true;setBake(false);
    settings.rotation=0;settings.sun=settings.lamps=100;settings.sky=0;
    if(id==='physical'){
      skyLabel('physical');settings.mode='day';settings.azimuth=215;settings.elevation=52;sync();await rebuildSky(token);return;
    }
    const entry=skyEntries.get(id);if(!entry)throw new Error('That HDRI was not included in this export.');
    let maps=skyCache.get(id);
    if(!maps){
      const texture = map=>{const t=decodeMap(map);t.mapping=THREE.EquirectangularReflectionMapping;t.colorSpace=THREE.LinearSRGBColorSpace;t.wrapS=THREE.RepeatWrapping;t.minFilter=t.magFilter=THREE.LinearFilter;return t;};
      maps={bg:texture(entry.background),env:texture(entry.environment)};skyCache.set(id,maps);
    }
    skyLabel(id);settings.mode='hdri';
    settings.azimuth=(THREE.MathUtils.radToDeg(Math.atan2(entry.sun.dir[0],-entry.sun.dir[2]))+360)%360;
    settings.elevation=THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(entry.sun.dir[1],-1,1)));
    const kinds={day:{bias:0.9,lamps:0,fog:0.00035},overcast:{bias:0.5,lamps:0,fog:0.0005},sunset:{bias:0.4,lamps:0.6,fog:0.00035},night:{exposure:0.9,lamps:1,fog:0.0005}};
    const kind=kinds[entry.kind] || kinds.day, scale=entry.scale, y=entry.sun.Y || 1;
    scene.background=maps.bg;scene.environment=maps.env;scene.backgroundRotation.set(0,0,0);scene.environmentRotation.set(0,0,0);
    sun.color.setRGB(entry.sun.rgb[0]/y,entry.sun.rgb[1]/y,entry.sun.rgb[2]/y,THREE.LinearSRGBColorSpace);
    activeSky={sun:settings.elevation>-1 ? entry.sun.Y*scale : 0,env:scale,bg:scale,lamps:kind.lamps,kind:entry.kind};
    renderer.toneMappingExposure=kind.exposure || kind.bias*Math.PI/Math.max(entry.level*scale,1e-6);
    scene.fog=new THREE.FogExp2(new THREE.Color().fromArray(entry.horizon).multiplyScalar(scale),kind.fog);
    fills.forEach(o=>o.intensity=0);applyStrength();
  };
  $('skyPreset').onchange=()=>selectSky($('skyPreset').value).catch(error=>{$('lightingStatus').textContent=error.message;});
  $('lightingToggle').onclick = () => {$('lightingPanel').hidden = !$('lightingPanel').hidden; $('lightingToggle').setAttribute('aria-expanded', String(!$('lightingPanel').hidden));};
  $('lightingClose').onclick = () => {$('lightingPanel').hidden = true; $('lightingToggle').setAttribute('aria-expanded','false');};
  for (const button of document.querySelectorAll('[data-light-time]')) button.onclick = () => {
    const mode = button.dataset.lightTime;
    if (mode === 'saved') {restore(); return;}
    skyLabel('physical');
    lightDirty = true;
    settings.mode = mode; settings.elevation = mode === 'dawn' ? 4 : mode === 'night' ? 38 : 52; settings.azimuth = mode === 'dawn' ? 100 : mode === 'night' ? 300 : 215;
    settings.rotation = 0; settings.sun = settings.lamps = 100; settings.sky = 0;
    clearTimeout(timer); setBake(false); sync(); rebuildSky(++revision);
  };
  for (const [key, id] of Object.entries(ids)) $(id).oninput = () => {
    settings[key] = Number($(id).value);
    lightDirty = true;
    if ((key === 'azimuth' || key === 'elevation') && settings.mode === 'saved') settings.mode = 'day';
    // Any lighting edit invalidates the saved bake, including rotation and strength.
    setBake(false); $('bakedLight').disabled = true; applyStrength();
    if ((key === 'azimuth' || key === 'elevation') && settings.mode !== 'hdri') {clearTimeout(timer); const token = ++revision; timer = setTimeout(() => rebuildSky(token), 120);}
  };
  $('bakedLight').onchange = () => {setBake($('bakedLight').checked); applyStrength();};
  restore();
  if(data.initialPhysical || data.initialHDRI){
    const initial=data.initialHDRI;
    await selectSky(initial ? initial.id : 'physical');
    if(initial){settings.rotation=initial.rotation;settings.sky=initial.strength;settings.sun=initial.sun;settings.lamps=initial.lamps;applyStrength();}
    Object.assign(saved,{background:scene.background,environment:scene.environment,bg:scene.backgroundIntensity,env:scene.environmentIntensity,
      br:scene.backgroundRotation.clone(),er:scene.environmentRotation.clone(),exposure:renderer.toneMappingExposure,fog:scene.fog&&scene.fog.clone(),
      sun:sun.intensity,color:sun.color.clone(),position:sun.position.clone(),target:sun.target.position.clone()});
    initialAzimuth=settings.azimuth;initialElevation=settings.elevation;
    fills.forEach((o,i)=>savedFills[i]=o.intensity);
    for(const item of lamps){item.visible=item.o.visible;item.intensity=item.o.intensity;if(item.o.material){item.emissive=item.o.material.emissiveIntensity;item.opacity=item.o.material.opacity;}}
    if(data.lighting && !initial)data.lighting.lampLevel=0;
    if(data.bake)for(const item of lamps)if(item.o.material&&item.o.material.transparent&&item.o.material.map)item.visible=false;
    generated=null;restore();
  }
  return {settings, restore, tick, selectSky, setPreset: mode => document.querySelector('[data-light-time="' + mode + '"]').click(), hasBake: !!data.bake};
}
