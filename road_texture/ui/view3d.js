import { buildingInfoRows, unitInfoRows, unitLabel, unitBoxColour, unitBoxLook, walkStart, insidePolygon, walkPinMarker, WALK_PIN_HOVER, floorUnder } from './web-floors.js';
import {compressStateTextures,compressionLibraries,queueTextureWarmup,exportTextureSources} from './texture-compression.js';
import {installTextureCodec} from './texture-codec.js';
import {applyOriginalMaterialValues} from './original-material-values.js';
import {applySceneLayerMaterialOverrides,applySceneLayerLivePatch,rememberSceneLayerPoses,setSceneLayersVisibleFast,sceneLayerQuat} from './scene-layer-material-overrides.js';
import {setupViewportContextMenu} from './viewport-context-menu.js';
import {createModelExport} from './model-export.js';
import {createReflectionProbeEditor} from './reflection-probe-editor.js';
import { createParallaxMaps } from './parallax-maps.js';
import { createParallaxSection } from './parallax-editor.js';
import { createRenderStudio } from './render-studio.js';
import { transformSettings, getQuatYawRad, unwrapAngleStep, rotateXZ, localToWorldXZ, worldToLocalXZ } from './transform-settings.js';
import {createSceneDepthController, levelCamera} from './web-navigation.js';
import {shadowBias,flatGroundCastsNoShadow,createSunCascades,setSunShadowSides,sunShadowSide,blueHourCanvas,setWindowGlow,setInteriorRenderer,NIGHT,pauseRooms} from './web-lighting.js';
import {mergeHTMLScene,mergeHTMLAssets,sceneMapObjects,mapHTMLPoint} from './html-scene-merge.js';
import {setupImportedScenes} from './imported-scene-editor.js';
import {remapObjectUVsToAtlas,createDynamicModularMaterial,updateDynamicMaterialLut,applySingleMaterialToRoot,compositeCustomMapsOntoAtlas} from './dynamic-material-engine.js';
// Scene-layer material overrides are persisted by the layer inspector and applied after each imported GLB loads.
import {setupHTMLStudio} from './html-studio.js';
import {physicalSkyPose} from './physical-sky-controls.js';
import {createScenePlants} from './plants-3d.js';
import {createSceneDecals3D} from './decals-3d.js';
import {createCloudLayer} from './clouds-3d.js';
import {installPanelSearch} from './panel-search.js';
import {surfaceSlots,slotIslands} from './scene-islands.js';
import { createMeshletController } from './meshlet-lod.js';
import { createHeavyLod } from './heavy-lod.js';
import { createBatchDraw } from './batch-draw.js';
import { createPerfHeat } from './perf-heat.js';
import { createOcclusionCull } from './occlusion-cull.js';
import { propagateColliderToArrays, normalizeCollider } from './collider-utils.js';
import {
  SEA_DEFAULT, SEA_PRESETS, createSeaTextures, createRadialSeaGeometry, createSeaMaterial,
  createSeaMaskAlphaTexture, buildSeaIslandsGroup, detectSeaMask,
  sampleSeaColorFromImageData, renderSeaPreview, getSeaBallDataUrl, rgbToHsv
} from './sea-water.js';
import { VfxSceneRuntime, createPrimitiveObject } from './vfx-engine.js';
const waterTextures=new Set();
let vfxRuntime = null;
// The 3D tab: the whole place in 3D, to look around. Generate 3D scene builds the
// streets, inner streets, sidewalks, kerbs, blocks and objects from the last
// generated texture (the same model as the GLB export, with the 3D model
// settings of the Generate tab) and adds street lamps along the sidewalks.
// The live view has a sky, the sun with its shadows, soft contact shadows
// (ambient occlusion), filmic colour and a glow around bright lights, graded by
// the Look panel (ui/look.js) as a photo editor would. The sky
// is Blender's own physical sky (ui/sky_blender.js, ported from Blender), so
// the sky, the colour of the sunlight and the balance of sun and sky are
// those of Blender and Cycles. Render
// photo then traces the light properly (three-gpu-pathtracer), a still that
// sharpens for as long as the camera stays put, its noise cleared by Intel Open
// Image Denoise (ui/denoise.js, ported to WebGL2). Bake light traces the light on
// the ground the same way, from above, and keeps it for the live view. Dawn, Day and Night set the
// sun, the sky and the street lamps. Metres, Y up: the map's x is +X, its y +Z,
// the top of the map north. Everything is bundled in ui/vendor, so it works offline.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { GLTFLoader } from './gltf-loader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { createLumenPass, LUMEN_DEFAULTS, normalizeLumenSettings, applyLumenPreset, shadowBiasScaleFor, needsDepthBufferForLumen, isLumenActiveNow } from './lumen-pass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { applySceneEdits, applyEdits, fetchEdits } from './geometry-edits.js';
import { buildSkyMaps } from './sky_blender.js';
import { Denoiser } from './denoise.js';
import {createTrafficPanel} from './traffic-panel.js';
import {buildWebPackage,splitWebPackageMeshes} from './web-package.js';
import {setupWebPublishPanel} from './web-publish-ui.js';
import { captureWebScene, loadWebLibraries, stillRenderLibraries, buildWebHTMLBlob, downloadWebHTML, pickExportSaveFile, embedPropertyImages, embedFloorViews, embedBakedLight,unpackImages,packWebMeshes,unpackMeshes } from './web-export.js';
import { packPhoneMeshes, lightenForPhone, phoneImageLimit, phoneMemoryMB, PHONE_MEMORY } from './web-mobile-lite.js';
import { bakePhoneLight, bakeTargets, bakedCopy, sceneFingerprint, previewBake, BUDGETS as PHONE_BAKE_BUDGETS, DESKTOP_BUDGETS as DESKTOP_BAKE_BUDGETS, PAGE as PHONE_PAGE } from './phone-bake.js';
import { captureBakedLight,restoreBakedLight } from './web-lighting.js';
import { selectedExportSkies, captureWebSky } from './web-skies.js';
import { GradePass, lookPanel, DofPass } from './look.js';
import { createAccumulator } from './web-look.js';
import { captureLook } from './web-look.js';
import { packedReliefMaps, packedSourceURL, applyHeightBump } from './packed-relief.js';
import { isImportedObjectMesh, markImportedAssetRoot, markImportedSceneRoot, collectEditableObjects } from './road-material-scope.js';
import { createBakedLight } from './web-baked.js';
import { setupBakedErtPanel } from './baked-ert-panel.js';
import { setupShotsPanel } from './shots-panel.js';
import { openHtmlExportModal, applyHtmlExportCustomizations } from './html-export-modal.js';
import { cameraPath, recordVideo } from './web-video.js';
import { upscaleCanvas } from './ai-upscale.js';
import { createInterior, cutInterior } from './interior-runtime.js';
import { createWalkSim } from './walk-sim.js';
import { tracerUvSets } from './web-still-render.js';
import { ASSET_KINDS, scatterArray, scatterAlongSpline, sampleSpline2D, createAssetLayer, recomputeLayerItems, flattenAssetLayers, lampDefinitionsForAssets } from './asset-scatter.js';

const $ = s => document.querySelector(s);
const host = $('#view3d'), msg = $('#view3dMsg');

// ----------------------------------------------------------------- times of day
// sun (or moon) height and compass direction in degrees (0 north, 90 east). By
// day and at dawn Blender's sky gives the sun's colour and strength and the
// sky's light; the exposure is set from them like a camera's (bias: brighter or
// darker than that). At night: the moon's colour and strength, the exposure,
// and how much the night sky lights the scene. Then the street lamps (0 off,
// 1 full), the glow (strength, radius, and from how bright, on screen), the
// haze, and the land's colour
const TIMES = {
  dawn:  { elev: 4, azim: 100, sky: true, bias: 0.7, env: 1, lamps: 0.6, bloom: [0.25, 0.35, 3.0],
           fog: [0x8a7f7c, 0.00035], ground: 0x4a4d3c },
  // golden hour: warm luminous raking sun (14°), rich golden glow/bloom and long soft shadows
  golden: { elev: 14, azim: 255, sky: true, bias: 0.96, env: 1.05, lamps: 0, bloom: [0.18, 0.38, 3.6],
           fog: [0xd8a878, 0.00010], ground: 0x6b644a },
  day:   { elev: 52, azim: 215, sky: true, bias: 1.0, env: 1, lamps: 0, bloom: [0.12, 0.4, 6.0],
           fog: [0xc9d6e0, 0.00012], ground: 0x5c6648 },
  // night: the blue hour of architectural renders (web-lighting.js NIGHT, the same in the viewer):
  // a deep blue sky still bright enough to read the buildings, a cool moon, warm windows
  night: { elev: 38, azim: 300, color: 0xa8c0ff, sun: NIGHT.moon, sky: false, exposure: NIGHT.exposure, env: NIGHT.env, lamps: 1,
           bloom: [0.6, 0.5, 1.5], fog: [NIGHT.fog, 0.0005], ground: 0x2a2e26 },
};
const LAMP = { height: 8.0, arm: 1.6, candela: 320, pool: 12 };
const PHOTO_LAMPS = 1000;
const TEXTURE_SLOTS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap', 'aoMap', 'bumpMap', 'pomMap', 'mixMap', 'mixNormal', 'mixOrh', 'groundPattern'];

// the Light panel: the sun's (or moon's) strength, the street lamps' brightness
// and colour, and how wet the streets are, kept in this browser for the next time
const LIGHT = { sun: 1, lamps: 1, colour: '#ffcf96', wet: 0, puddles: 0.4, mirror: true, relief: 1 };
try{ Object.assign(LIGHT, JSON.parse(localStorage.getItem('rta.view3d.light') || '{}')); }catch(e){}
const saveLight = () => { try{ localStorage.setItem('rta.view3d.light', JSON.stringify(LIGHT)); }catch(e){} };
// Live view shadow quality: the sun's shadow maps (nearest slice first) and their edge softness
// in shadow texels. Medium is the view's original setting.
const SHADOW_QUALITY = {
  low:    big => ({ sizes: [1024, 1024, 1024], radius: 1 }),
  medium: big => ({ sizes: [2048, 2048, big ? 4096 : 2048], radius: 1 }),
  high:   big => ({ sizes: [4096, 4096, 4096], radius: 1.5 }),
  ultra:  big => ({ sizes: [big ? 8192 : 4096, 4096, 4096], radius: 2 }),
};
function applyShadowQuality(){
  if(!sunCascades?.setQuality || !renderer) return;
  const q = (SHADOW_QUALITY[LIGHT.shadowQ] || SHADOW_QUALITY.medium)((renderer.capabilities.maxTextureSize || 0) >= 16384);
  sunCascades.setQuality(q.sizes, q.radius);
  accDirty = true;
}
const LUMEN = (() => {
  try{ return normalizeLumenSettings(JSON.parse(localStorage.getItem('rta.view3d.lumen') || 'null')); }
  catch(e){ return { ...LUMEN_DEFAULTS }; }
})();
const saveLumen = () => { try{ localStorage.setItem('rta.view3d.lumen', JSON.stringify(LUMEN)); }catch(e){} };
let lumenPass = null, gtaoSampleCount = 16;
function applyLumenSettings(){
  sunCascades?.setBiasScale?.(shadowBiasScaleFor(LUMEN));
  lumenPass?.setSettings(LUMEN);
  if(gtao){
    const wantSamples = LUMEN.contactAO ? 16 : 2;
    if(wantSamples !== gtaoSampleCount){
      gtaoSampleCount = wantSamples;
      gtao.updateGtaoMaterial({ samples: wantSamples });
    }
  }
  accDirty = true;
  if(typeof showLumen === 'function') showLumen();
}
function syncLumenPasses(isMoving){
  if(!gtao || !lumenPass) return;
  const probeOff = !!(PROBE.on && PROBE.skip.post);
  const baked = !!BAKE.shown;
  const lumenOn = !baked && isLumenActiveNow(LUMEN, { moving: isMoving, capture: !!(CAPTURE.busy || webExporting), probePostOff: probeOff });
  const needDepth = lumenOn && needsDepthBufferForLumen(LUMEN);
  gtao.blendIntensity = 0;
  gtao.enabled = !probeOff && (!!DOF.on || needDepth);
  lumenPass.enabled = lumenOn;
  if(lumenOn){
    lumenPass.setInputs({
      depthTexture: gtao.depthTexture,
      normalTexture: gtao.normalTexture,
      aoTexture: gtao.pdRenderTarget.texture,
      sunLight: sun,
      activeCamera: camera,
      moving: isMoving,
      exposure: renderer ? renderer.toneMappingExposure : 1,
    });
  }
}
// the Ground plane panel: the land round the place, moved, turned and sized (metres);
// colour '' follows the time of day
const GROUND_DEFAULT = { show: true, x: 0, y: -0.3, z: 0, turn: 0, width: 12000, length: 12000, colour: '' };
const GROUND = { ...GROUND_DEFAULT };
try{ Object.assign(GROUND, JSON.parse(localStorage.getItem('rta.view3d.ground') || '{}')); }catch(e){}
const saveGround = () => { try{ localStorage.setItem('rta.view3d.ground', JSON.stringify(GROUND)); }catch(e){} };
// Sea level & water panel state (persisted in browser)
const SEA = { ...SEA_DEFAULT };
try{ Object.assign(SEA, JSON.parse(localStorage.getItem('rta.view3d.sea') || '{}')); }catch(e){}
const saveSea = () => { try{ localStorage.setItem('rta.view3d.sea', JSON.stringify(SEA)); }catch(e){} };
let seaSharedTex = null, seaPlaneMat = null, seaMaskMat = null, seaIslandMats = new Map();
let seaPlaneMesh = null, seaMaskMesh = null, seaMaskAlphaTex = null, seaIslandsContainer = null;
let seaDetection = null, seaSourceImageData = null, seaSourceMeta = null, seaIslandsPayload = null, seaOverlayCanvas = null;
let seaPickMode = false;
// Render photo's noise cleared by Open Image Denoise (on unless turned off here before)
let DENOISE = true;
try{ DENOISE = localStorage.getItem('rta.view3d.denoise') !== 'off'; }catch(e){}
// the light tree compiled out, when a photo on this graphics card came out empty with it
// and right without it (see photoHealth)
let NO_TREE = false;
try{ NO_TREE = localStorage.getItem('rta.view3d.notree') === '1'; }catch(e){}

let reflectionProbeEditor=null,parallaxMaps=null,parallaxSection=null,renderStudio=null;
let sceneDepth=null,depthRoot=null,sunCascades=null,cascadeFrame=0,plants=null,meshletCtrl=null;
const noCastWas=new WeakMap();let noCastCount=0;   // Cast shadow switch (applyLayerShadows)
let renderer = null, scene, camera, controls, composer, renderPass, gtao, bloom, bloomFrom = null, photoHDR = null;
// the Look panel's pass: from the scene's light to the finished picture (film response, then the
// adjustments), for the live view and the photo alike
const look = new GradePass();
// the Look panel's depth of field (see the section on it below)
const dof = new DofPass();
const DOF = { on: false, fstop: 2.8, focus: 'auto', distance: 25, lens: 0 };
// View: straight verticals (kept in this browser, and exported with the scene)
const VIEW = { vertical: false, sharp: true };
let walkSim = null;   // the walk simulation from the scene's start point (walk-sim.js), made with the right-click menu below
// a 4K still or a fly-through video being made (the live loop waits, the size is held)
const CAPTURE = { busy: false, stop: false };
try{ Object.assign(VIEW, JSON.parse(localStorage.getItem('rta.view3d.view') || '{}')); }catch(e){}
const WEATHER_VER = 2;
const WEATHER = { mode: 'sky', density: 100, ver: WEATHER_VER };
try{
  const savedW = JSON.parse(localStorage.getItem('rta.view3d.weather') || 'null');
  if(savedW && savedW.ver === WEATHER_VER) Object.assign(WEATHER, savedW);
}catch(e){}
if(!['sky','clear','haze','dust','fog','dense'].includes(WEATHER.mode)) WEATHER.mode='sky';
WEATHER.density=THREE.MathUtils.clamp(Number.isFinite(+WEATHER.density)?+WEATHER.density:100,0,200);
let weatherBaseFog = null;
const WEATHER_PRESETS = {
  sky:   { near: 6000, far: 42000, maxTerrainFog: 0.04 },
  clear: { near: 0,    far: 0,     maxTerrainFog: 0.0  },
  haze:  { near: 3800, far: 28000, maxTerrainFog: 0.10 },
  dust:  { near: 1800, far: 16000, maxTerrainFog: 0.24, colour: 0xc8ad87 },
  fog:   { near: 900,  far: 9000,  maxTerrainFog: 0.36, colour: 0xbac5cc },
  dense: { near: 350,  far: 4200,  maxTerrainFog: 0.52, colour: 0xb8c2c9 },
};
function safeSceneFogColor(rawColor, presetHex, exposure, maxExposedLum = 0.66, skyGain = 1.0){
  const exp = Math.max(Number(exposure) || 1, 1e-4);
  const gain = THREE.MathUtils.clamp(Number.isFinite(Number(skyGain)) ? Number(skyGain) : 1.0, 0.05, 4.0);
  const c = rawColor.clone ? rawColor.clone() : new THREE.Color(rawColor);
  let r = c.r * exp, g = c.g * exp, b = c.b * exp;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const cap = maxExposedLum * Math.min(1.0, gain);
  if(lum > cap && lum > 1e-6){
    const scale = cap / lum;
    r *= scale; g *= scale; b *= scale;
  }
  if(presetHex != null){
    const p = new THREE.Color(presetHex);
    const pr = p.r * Math.min(1.0, gain), pg = p.g * Math.min(1.0, gain), pb = p.b * Math.min(1.0, gain);
    r = THREE.MathUtils.lerp(r, pr, 0.20);
    g = THREE.MathUtils.lerp(g, pg, 0.20);
    b = THREE.MathUtils.lerp(b, pb, 0.20);
  }
  return new THREE.Color().setRGB(r / exp, g / exp, b / exp, THREE.LinearSRGBColorSpace);
}
function applyWeatherFog(){
  if(!scene) return;
  const isOrtho = !!(camera?.isOrthographicCamera || camera?._ortho?.active);
  const preset = WEATHER_PRESETS[WEATHER.mode] || WEATHER_PRESETS.sky;
  const uMaxFog = TERRAIN_3D?.uniforms?.uMaxFog;
  if(isOrtho || !weatherBaseFog || preset.far === 0){
    scene.fog = null;
    if(uMaxFog) uMaxFog.value = 0.0;
    return;
  }
  const scale = THREE.MathUtils.clamp((+WEATHER.density || 0) / 100, 0, 2);
  if(scale <= 0.001){
    scene.fog = null;
    if(uMaxFog) uMaxFog.value = 0.0;
    return;
  }
  const near = preset.near / Math.max(0.5, scale * 0.75 + 0.25);
  const far = Math.max(near + 600, preset.far / Math.max(0.35, scale));
  const exp = Math.max(renderer?.toneMappingExposure || 1, 1e-4);
  const fogCol = preset.colour ? new THREE.Color(preset.colour).multiplyScalar(0.75 / exp) : weatherBaseFog.colour;
  scene.fog = new THREE.Fog(fogCol, near, far);
  if(uMaxFog) uMaxFog.value = Math.min(0.92, preset.maxTerrainFog * Math.min(1.15, scale));
}
function setWeatherBaseFog(fog, exposure = renderer?.toneMappingExposure || 1, seaTintHex = null){
  weatherBaseFog = { colour: fog.color.clone(), density: fog.density || 0.00012 };
  const tint = seaTintHex != null ? new THREE.Color(seaTintHex) : new THREE.Color(TIMES[time]?.fog?.[0] || 0x8eaec4);
  seaPlaneMat?.setSkyColor?.(tint);
  seaMaskMat?.setSkyColor?.(tint);
  applyWeatherFog();
}
try{ Object.assign(DOF, JSON.parse(localStorage.getItem('rta.view3d.dof') || '{}')); }catch(e){}
const saveDof = () => { try{ localStorage.setItem('rta.view3d.dof', JSON.stringify(DOF)); }catch(e){} };
const CLOUDS = (() => {
  const def = { enabled: true, height: 1800, density: 60, speed: 100 };
  try{ const saved = JSON.parse(localStorage.getItem('rta.view3d.clouds') || 'null'); if(saved && typeof saved === 'object') return { ...def, ...saved }; }catch(e){}
  return def;
})();
const saveClouds = () => { try{ localStorage.setItem('rta.view3d.clouds', JSON.stringify(CLOUDS)); }catch(e){} };
let envScene, pmrem, envRT = null, nightTex = null, stars = null, ground, skyNow = null, skyToken = 0, sunBase = 1,linkedFov=null,linkedTimes=null;
let sun, hemi, world = null, lamps = null, time = 'day', radius = 300, centre = new THREE.Vector3();
let visible = false, running = false, webglLost = false, poolAt = null, photo = null, busy = false, trafficPanel = null, decals3D = null, clouds3D = null, trafficAt = 0, webExporting = false, modelExporting = false;

// ----------------------------------------------------------------- set up
function init(){
  try{
    renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  }catch(e){
    renderer = null;
    msg.textContent = 'This browser cannot show 3D here: WebGL is switched off or not available.';
    return false;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.AgXToneMapping; setInteriorRenderer(renderer);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;   // three.js r180+ removed PCFSoftShadowMap (a pass that skips the shadow update then built shaders without shadows); softness comes from shadow.radius
  renderer.domElement.style.display = 'block';
  renderer.domElement.addEventListener('webglcontextlost', e => {
    e.preventDefault(); webglLost = true; running = false; endDots();
    heavyLod?.release?.(); batchDraw?.dispose?.(); occlusion?.reset?.(); renderer?.renderLists?.dispose?.();
    if(PATCHES) for(const it of PATCHES.items.values()) if(it.obj) unloadPatch(it,{quiet:true});
    note('Graphics memory ran out (WebGL context lost). Cached patches and previews were released; waiting for restoration…',true);
  });
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    webglLost=false; accDirty=true; bvhFor=null; poolAt=null; renderer.resetState();
    if(visible&&!document.hidden&&!running){running=true;requestAnimationFrame(loop);}
    if(PATCHES){note('Graphics context restored. Reloading nearby patches…');patchesTick();}
  });
  host.appendChild(renderer.domElement);

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b1120);
  camera = new THREE.PerspectiveCamera(45, 1, 0.5, 24000);
  const origUpdateCameraProj = camera.updateProjectionMatrix.bind(camera);
  camera._ortho = { active: false, halfH: 25 };
  camera.updateProjectionMatrix = function(){
    if(this._ortho?.active){
      const asp = Math.max(0.1, this.aspect || 1);
      const hh = Math.max(0.25, this._ortho.halfH || 25);
      this.left = -hh * asp;
      this.right = hh * asp;
      this.top = hh;
      this.bottom = -hh;
      const z = Math.max(0.05, this.zoom || 1);
      const dx = (this.right - this.left) / (2 * z);
      const dy = (this.top - this.bottom) / (2 * z);
      const cx = (this.right + this.left) / 2;
      const cy = (this.top + this.bottom) / 2;
      this.projectionMatrix.makeOrthographic(cx - dx, cx + dx, cy + dy, cy - dy, this.near, this.far, this.coordinateSystem);
      this.projectionMatrixInverse.copy(this.projectionMatrix).invert();
      return;
    }
    origUpdateCameraProj();
  };
  window.setViewportProjectionMode = (isOrtho, opts = {}) => {
    if(!camera || !controls) return false;
    const wantOrtho = !!isOrtho;
    const fovRad = THREE.MathUtils.degToRad((camera.fov || 45) * 0.5);
    if(wantOrtho){
      const dist = Math.max(2, camera.position.distanceTo(controls.target));
      const computedHalfH = dist * Math.tan(fovRad) / Math.max(0.05, camera.zoom || 1);
      const halfH = Number.isFinite(opts.halfHeight) && opts.halfHeight > 0
        ? opts.halfHeight
        : (camera._ortho.active ? camera._ortho.halfH : computedHalfH);
      camera._ortho.active = true;
      camera._ortho.halfH = Math.max(0.25, Math.min(5000, halfH));
      camera.isPerspectiveCamera = false;
      camera.isOrthographicCamera = true;
      camera.zoom = 1;
      camera.near = -4000;
      camera.far = 24000;
      if(host?.clientWidth && host?.clientHeight) camera.aspect = host.clientWidth / host.clientHeight;
      controls.maxPolarAngle = Math.PI * 0.505;
      applyWeatherFog();
      clouds3D?.update?.(0, camera, null, renderer?.toneMappingExposure || 1);
      if(dof) dof.enabled = false;
      camera.updateProjectionMatrix();
      ACC?.reset?.(); accDirty = true;
      return true;
    }
    if(camera._ortho.active){
      const prevHalfH = camera._ortho.halfH || 25;
      camera._ortho.active = false;
      camera.isOrthographicCamera = false;
      camera.isPerspectiveCamera = true;
      camera.near = 0.5;
      camera.far = 24000;
      camera.zoom = 1;
      controls.maxPolarAngle = Math.PI * 0.495;
      applyWeatherFog();
      clouds3D?.update?.(0, camera, null, renderer?.toneMappingExposure || 1);
      if(dof) dof.enabled = !!DOF.on;
      if(opts.matchDistance !== false){
        const dir = camera.position.clone().sub(controls.target);
        if(dir.lengthSq() > 1e-6){
          const targetDist = Math.max(2, Math.min(controls.maxDistance || 2500, prevHalfH / Math.max(0.05, Math.tan(fovRad))));
          camera.position.copy(controls.target).addScaledVector(dir.normalize(), targetDist);
        }
      }
      applyLens();
      controls.update();
      ACC?.reset?.(); accDirty = true;
    }
    return false;
  };
  // Camera clip (3D tab > Camera clip): Auto fits the scene; Manual uses the typed near/far.
  let savedClip=null;try{savedClip=JSON.parse(localStorage.getItem('rta-camera-clip')||'null');}catch{}
  sceneDepth=createSceneDepthController(THREE,camera,{target:()=>controls?.target,clip:savedClip,closest:()=>selClose?camera.position.distanceTo(selClose):null});
  // meshlets on: the simpler far copies and the shared-material batches are not used, so their memory is freed
  meshletCtrl=createMeshletController(THREE,{onChange:()=>{accDirty=true;const ms=meshletCtrl?.getSettings?.();if(ms?.enabled){heavyLod?.release();if(ms.debugView!=='off')batchDraw?.dispose();}heavyLodPausedUI();}});
  applyLens();
  // left drag: orbit, right drag (or Shift + drag): pan, wheel: zoom
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI * 0.495;                          // never below the ground
  controls.maxDistance = 15000;
  controls.addEventListener('start', () => {
    if(photo && photo.on) stopPhoto('The camera moved: back to the live view.');
    centrePivot();                                                   // turn round what is in the middle of the view
  });
  // the wheel is ours (zooming towards the mouse); dragging stays the controls'
  controls.enableZoom = false;
  renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
  renderer.domElement.addEventListener('dblclick', onDoubleClick);

  // the night sky's light from all round is worked out from a scene of its own
  envScene = new THREE.Scene();
  pmrem = new THREE.PMREMGenerator(renderer);

  sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.castShadow = true;
  const size = renderer.capabilities.maxTextureSize >= 8192 ? 4096 : 2048;
  sun.shadow.mapSize.set(size, size);
  sun.shadow.bias = -0.0002;
  sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);
  // Cascaded shadows, as in the exported viewer: sharp near the camera, out to the farthest
  // shadow caster; the sun keeps lighting the scene.
  sunCascades = createSunCascades(THREE, {scene, camera, sun, renderer});
  if(LIGHT.shadowQ && LIGHT.shadowQ !== 'medium') applyShadowQuality();
  hemi = new THREE.HemisphereLight(0xbcd2ff, 0x40382c, 0.0);           // a touch of fill at night only
  scene.add(hemi);
  // the land round the place, fading into the haze at the horizon
  ground = new THREE.Mesh(new THREE.CircleGeometry(1, 128).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x5c6648, roughness: 1 }));
  placeGround();                                                      // by default 30 cm under the streets, blocks and islands
  ground.receiveShadow = true;
  ground.name = 'ground';
  scene.add(ground);
  if(TERRAIN_3D.grid) rebuildTerrainMesh();
  // Sea level plane, detected-map sea mask plane, and sea-assigned island meshes
  try{ initSeaObjects(); }catch(e){ console.error('Sea init:', e); }
  const grid = new THREE.GridHelper(500, 50, 0x6a7280, 0x353b45);    // until a scene is built: 10 m squares
  grid.name = 'grid';
  scene.add(grid);

  // the picture: the scene, contact shadows, the glow of bright lights, then the look (the
  // film response and the Look panel's adjustments)
  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  composer = new EffectComposer(renderer, rt);
  renderPass = new RenderPass(scene, camera);
  gtao = new GTAOPass(scene, camera, 1, 1);
  gtao.updateGtaoMaterial({ radius: 1.6, distanceExponent: 1.5, thickness: 1.5, scale: 1.0, samples: 16 });
  // Not drawn over the view: as a screen effect over the finished picture it darkened sunlit
  // surfaces too (whole objects, not only where they meet), and the exported HTML has none, so
  // the view never matched the file. Contact shadows come from Baked light, the same in both.
  // It runs only for depth of field, which reads its depth.
  gtao.blendIntensity = 0; gtao.enabled = DOF.on;
  lumenPass = createLumenPass(THREE, Pass, FullScreenQuad, { camera, sun });
  bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.2, 0.4, 4.0);
  // the glow is blurred over the whole picture: one invalid pixel (not a number, or
  // infinite) would spread through it and blacken everything, so it never gets in
  const hp = bloom.materialHighPassFilter;
  hp.fragmentShader = hp.fragmentShader.replace('vec4 texel = texture2D( tDiffuse, vUv );',
    'vec4 texel = texture2D( tDiffuse, vUv );\n' + SANE_GLSL.replace(/c\b/g, 'texel.rgb'));
  hp.needsUpdate = true;
  composer.addPass(renderPass); composer.addPass(gtao); composer.addPass(lumenPass); composer.addPass(dof); composer.addPass(bloom); composer.addPass(look);
  dof.depth = gtao.depthTexture; dof.camera = camera; dof.enabled = DOF.on; gtao.enabled = DOF.on;
  applyLumenSettings();
  // the pools of lamp light are painted on, not surfaces: left out of the contact shadows
  const hide = gtao._overrideVisibility.bind(gtao);
  gtao._overrideVisibility = function(){
    hide();
    if(lamps && lamps.glows.visible){ lamps.glows.visible = false; this._visibilityCache.push(lamps.glows); }
  };

  setTime(time, false);
  // the other skies are worked out meanwhile, so changing the time is quick
  for(const t of Object.values(TIMES)) if(t.sky && !t.hdri) skyFor(t);
  // the HDRI sky in use last time, once the list is here
  if(SKY.id !== 'physical') skiesReady.then(() => useSky(SKY.id, false));
  frame(new THREE.Vector3(), 250);
  new ResizeObserver(resize).observe(host);
  // Plants: optimised plants as instanced fields with levels of detail (ui/plants-3d.js)
  try{plants=createScenePlants(THREE,{host:document.querySelector('#pane-view3d > aside.left'),scene,onChange:()=>sunCascades?.refresh()});}catch(e){console.error('Plants:',e);}
  try{trafficPanel=createTrafficPanel({THREE,scene,camera,renderer,controls,world:()=>world,host:document.querySelector('#pane-view3d > aside.left')});}catch(e){console.error('Traffic:',e);}
  try{decals3D=createSceneDecals3D(THREE,{host:document.querySelector('#pane-view3d > aside.left'),scene,camera,renderer,controls,world:()=>world,sceneKey:()=>linkedStudio?.project?.id||importedScene?.id||'generated',onSelect:releaseObjectsForDecals});}catch(e){console.error('Decals 3D:',e);}
  try{if(parallaxSection)parallaxSection.attachScene({scene,camera,renderer,controls});else parallaxSection=createParallaxSection(THREE,{host:document.querySelector('#pane-view3d > aside.left'),scene,camera,renderer,controls,sceneKey:()=>linkedStudio?.project?.id||importedScene?.id||'generated'});}catch(e){console.error('Parallax section:',e);}
  try{if(renderStudio)renderStudio.attachScene({scene,camera,renderer,composer,controls});else renderStudio=createRenderStudio(THREE,{panel:document.getElementById('renderStudioPanel'),scene,camera,renderer,composer,controls,onCaptureScene:saveImage,sceneKey:()=>linkedStudio?.project?.id||importedScene?.id||'generated'});}catch(e){console.error('Render studio:',e);}
  try{clouds3D=createCloudLayer(THREE,scene,CLOUDS);}catch(e){console.error('Clouds 3D:',e);}
  reflectionProbeEditor=createReflectionProbeEditor({THREE,scene,camera,renderer,controls,world:()=>world,host:document.querySelector('#pane-view3d > aside.left'),sceneKey:()=>linkedStudio?.project?.id||importedScene?.id||'generated',skies:()=>skyList,loadSky:async entry=>{
    const h=await buildHdri(entry,512,false);try{const src=h.env.image,w=Math.min(512,src.width),height=Math.round(src.height*w/src.width),pixels=new src.data.constructor(w*height*4);for(let y=0;y<height;y++)for(let x=0;x<w;x++){const from=(Math.min(src.height-1,Math.floor(y*src.height/height))*src.width+Math.min(src.width-1,Math.floor(x*src.width/w)))*4;pixels.set(src.data.subarray(from,from+4),(y*w+x)*4);}const bytes=new Uint8Array(pixels.buffer);let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));return {width:w,height,array:pixels.constructor.name,type:THREE.HalfFloatType,pixels:btoa(binary)};}finally{dropHdri(h);}
  }});
  // Parallax maps: room maps (wParallax layout) assigned glass surface by glass surface, in a window under Scene layers
  try{parallaxMaps=createParallaxMaps({THREE,camera,controls,renderer,world:()=>world,sceneKey:()=>linkedStudio?.project?.id||importedScene?.id||'generated',onChange:()=>windowGlow()});}catch(e){console.error('Parallax maps:',e);}

  return true;
}

// the land where the Ground plane panel puts it: a disc (an ellipse when width and
// length differ), turned round the up axis
function placeGround(){
  if(!ground) return;
  ground.visible = !!GROUND.show && !(TERRAIN_3D && TERRAIN_3D.mesh && TERRAIN_3D.visible && TERRAIN_3D.grid);
  let gy = Number.isFinite(+GROUND.y) ? +GROUND.y : -0.3;
  if(SEA && SEA.show){
    const levelY = Number.isFinite(+SEA.level) ? +SEA.level : -0.18;
    const swell = SEA.waves3d !== false ? Math.max(0, Number(SEA.waveSwell3d ?? 0.75)) : 0;
    gy = Math.min(gy, levelY - (swell * 1.5 + 0.65));
  }
  if(TERRAIN_3D && TERRAIN_3D.mesh && TERRAIN_3D.visible && TERRAIN_3D.grid){
    const minElev = Number(TERRAIN_3D.grid.minElevM);
    const lowestY = Number.isFinite(minElev) && minElev < 0 ? (minElev * (TERRAIN_3D.scale || 1)) : 0;
    gy = Math.min(gy, lowestY - 12.0);
  }
  ground.position.set(+GROUND.x || 0, gy, +GROUND.z || 0);
  ground.rotation.y = THREE.MathUtils.degToRad(+GROUND.turn || 0);
  ground.scale.set(Math.max(1, +GROUND.width || 1) / 2, 1, Math.max(1, +GROUND.length || 1) / 2);
  ground.material.color.set(GROUND.colour || TIMES[time].ground);
}

function getSeaExportObjects(){
  return [
    seaPlaneMesh && seaPlaneMesh.visible ? seaPlaneMesh : null,
    seaMaskMesh && seaMaskMesh.visible ? seaMaskMesh : null,
    seaIslandsContainer && seaIslandsContainer.children.length ? seaIslandsContainer : null,
  ].filter(Boolean);
}

// --- Real Terrain & Elevation 3D Mesh Engine (AWS Terrarium + Custom GeoTIFF/DEM + CC0 PBR Parallax Materials) ---
function _defaultTerrainLayers(){
  return [
    { enabled: true, name: 'Desert Sand', mask: 'base', materialId: 'desert_sand', color: '#c49a68', min: 0.0, max: 1.0, strength: 1.0, tiling: 1.0, tex: null, norTex: null, orhTex: null, hasTex: false, hasPbr: false },
    { enabled: true, name: 'Desert Gravel Hills', mask: 'slope', materialId: 'gravelly_sand', color: '#a9825d', min: 0.10, max: 0.42, strength: 0.82, tiling: 1.3, tex: null, norTex: null, orhTex: null, hasTex: false, hasPbr: false },
    { enabled: true, name: 'Tuwaiq Cliff Rock', mask: 'cliff', materialId: 'cliff_rock', color: '#806047', min: 0.28, max: 0.70, strength: 0.90, tiling: 1.8, tex: null, norTex: null, orhTex: null, hasTex: false, hasPbr: false },
    { enabled: true, name: 'Erosion Wadi Silt', mask: 'erosion', materialId: 'wadi_riverbed', color: '#b59a76', min: 0.14, max: 0.78, strength: 0.86, tiling: 2.0, tex: null, norTex: null, orhTex: null, hasTex: false, hasPbr: false },
  ];
}

const _MASK_MODE_ID = { base: 0, height: 1, slope: 2, cliff: 3, flow: 4, sediment: 5, erosion: 6 };
const _DUMMY_1X1_TEX = (() => {
  const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
})();
const _DUMMY_NOR_TEX = (() => {
  const t = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
})();
const _DUMMY_ORH_TEX = (() => {
  const t = new THREE.DataTexture(new Uint8Array([255, 220, 128, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
})();

const _TERRAIN_PACK_CACHE = new Map();
const _TERRAIN_TEX_LOADER = new THREE.TextureLoader();

function _loadTerrainTex(url, isSrgb){
  return new Promise((resolve) => {
    _TERRAIN_TEX_LOADER.load(url, (tex) => {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = 4;
      tex.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.needsUpdate = true;
      resolve(tex);
    }, undefined, () => resolve(null));
  });
}

function _loadTerrainPack(packId){
  if(!packId) return Promise.resolve(null);
  if(_TERRAIN_PACK_CACHE.has(packId)) return _TERRAIN_PACK_CACHE.get(packId);
  const base = `/terrain-materials/${encodeURIComponent(packId)}`;
  const p = Promise.all([
    _loadTerrainTex(`${base}/diff.jpg`, true),
    _loadTerrainTex(`${base}/nor.jpg`, false),
    _loadTerrainTex(`${base}/orh.jpg`, false),
  ]).then(([diff, nor, orh]) => {
    if(!diff) return null;
    return { diff, nor: nor || _DUMMY_NOR_TEX, orh: orh || _DUMMY_ORH_TEX };
  });
  _TERRAIN_PACK_CACHE.set(packId, p);
  return p;
}

async function _ensureTerrainLayerPacks(){
  await Promise.all(TERRAIN_3D.layers.map(async (L) => {
    if(!L.materialId) return;
    if(L._loadedPackId === L.materialId && L.hasPbr && L.tex) return;
    const pack = await _loadTerrainPack(L.materialId);
    if(pack && L.materialId){
      L.tex = pack.diff;
      L.norTex = pack.nor;
      L.orhTex = pack.orh;
      L.hasTex = true;
      L.hasPbr = true;
      L._loadedPackId = L.materialId;
    }
  }));
  _syncTerrainUniforms();
  accDirty = true;
  try{ draw(); }catch(_){}
}

const TERRAIN_3D = {
  grid: null,
  mesh: null,
  root: null,
  visible: true,
  scale: 1.0,
  cliffShading: true,
  snapped: false,
  offsetX: 0,
  offsetZ: 0,
  tiling: 4.0,
  parallaxDepth: 0.0,
  normalStrength: 0.72,
  tileRandom: 0.85,
  rockFacet: 0.0,
  layers: _defaultTerrainLayers(),
  uniforms: null,
};

function _ensureTerrainRoot(){
  if(!scene) return null;
  if(!TERRAIN_3D.root){ TERRAIN_3D.root = new THREE.Group(); TERRAIN_3D.root.name = '_rtaTerrainRoot'; TERRAIN_3D.root.userData.rta_runtime = true; }
  if(TERRAIN_3D.root.parent !== scene){ TERRAIN_3D.root.removeFromParent(); scene.add(TERRAIN_3D.root); }
  return TERRAIN_3D.root;
}
function _computeTerrainOffset(){
  if(!world || !importedScene) return {x:0,z:0};
  const box = new THREE.Box3().setFromObject(world); if(box.isEmpty()) return {x:0,z:0};
  const mid = box.getCenter(new THREE.Vector3()); return {x:mid.x,z:mid.z};
}
function syncTerrainAfterWorldChange(autoSnap = false){
  const root = _ensureTerrainRoot();
  if(TERRAIN_3D.mesh && root && TERRAIN_3D.mesh.parent !== root) root.add(TERRAIN_3D.mesh);
  if(TERRAIN_3D.mesh){ TERRAIN_3D.mesh.visible = TERRAIN_3D.visible; }
  _drapePatchFlatToTerrain();
  placeGround(); groundVis(); _syncSeaTerrainHeightField();
  if(autoSnap && TERRAIN_3D.mesh && TERRAIN_3D.grid) snapObjectsToTerrain(true);
  accDirty = true;
  try{fitShadow();}catch(_){} try{draw();}catch(_){} return !!TERRAIN_3D.mesh;
}

function _syncTerrainUniforms(){
  const u = TERRAIN_3D.uniforms;
  if(!u) return;
  u.uGlobalTiling.value = Math.max(0.2, Math.min(30, Number(TERRAIN_3D.tiling) || 4.0));
  u.uUseMultiMat.value = TERRAIN_3D.cliffShading ? 1.0 : 0.0;
  // Terrain POM shifts texture coordinates across steep slopes and makes distant relief look unstable.
  // Keep PBR normal maps, and omit separate ORH samplers so total fragment texture units stay well under 16.
  u.uParallaxDepth.value = 0.0;
  u.uNormalStrength.value = Math.max(0, Math.min(3.0, Number(TERRAIN_3D.normalStrength) ?? 1.15));
  if(u.uTileRandom) u.uTileRandom.value = Math.max(0, Math.min(1.0, Number(TERRAIN_3D.tileRandom ?? 0.85)));
  if(u.uRockFacet) u.uRockFacet.value = Math.max(0, Math.min(1.0, Number(TERRAIN_3D.rockFacet) || 0.0));
  for(let i = 0; i < 4; i++){
    const L = TERRAIN_3D.layers[i] || TERRAIN_3D.layers[0];
    u[`uL${i}Col`].value.set(L.color || '#ffffff');
    const lMin = Number(L.min) || 0.0;
    const lMax = Math.max(lMin + 0.06, Number(L.max) || 1.0);
    u[`uL${i}Params`].value.set(
      L.enabled ? 1.0 : 0.0,
      _MASK_MODE_ID[L.mask] ?? 0,
      lMin,
      lMax
    );
    u[`uL${i}Extra`].value.set(
      Math.max(0, Math.min(1, Number(L.strength) ?? 1.0)),
      Math.max(0.2, Math.min(20, Number(L.tiling) || 1.0)),
      L.hasTex && L.tex ? 1.0 : 0.0,
      L.hasPbr && L.norTex ? 1.0 : 0.0
    );
    u[`uL${i}Tex`].value = (L.hasTex && L.tex) ? L.tex : _DUMMY_1X1_TEX;
    u[`uL${i}Nor`].value = (L.hasPbr && L.norTex) ? L.norTex : _DUMMY_NOR_TEX;
  }
}

function getTerrainExportObjects(){
  return TERRAIN_3D.mesh && TERRAIN_3D.mesh.visible ? [TERRAIN_3D.mesh] : [];
}

function _terrainDatumShift(g){ return (g && Number.isFinite(Number(g.minElevM)) && Number(g.minElevM) < 0) ? -Number(g.minElevM) : 0; }

function sampleTerrainHeight(x, z){
  const g = TERRAIN_3D.grid;
  if(!g || !g.heights?.length) return 0;
  const w = Math.max(1, Number(g.widthM) || 500);
  const d = Math.max(1, Number(g.depthM) || 500);
  const cols = g.cols | 0, rows = g.rows | 0;
  const u = ((x - TERRAIN_3D.offsetX) / w + 0.5) * (cols - 1);
  const v = ((z - TERRAIN_3D.offsetZ) / d + 0.5) * (rows - 1);
  const x0 = Math.max(0, Math.min(cols - 1, Math.floor(u)));
  const y0 = Math.max(0, Math.min(rows - 1, Math.floor(v)));
  const x1 = Math.min(cols - 1, x0 + 1);
  const y1 = Math.min(rows - 1, y0 + 1);
  const fx = Math.max(0, Math.min(1, u - x0));
  const fy = Math.max(0, Math.min(1, v - y0));
  const h00 = g.heights[y0 * cols + x0] || 0;
  const h10 = g.heights[y0 * cols + x1] || 0;
  const h01 = g.heights[y1 * cols + x0] || 0;
  const h11 = g.heights[y1 * cols + x1] || 0;
  const h0 = h00 + (h10 - h00) * fx;
  const h1 = h01 + (h11 - h01) * fx;
  return (h0 + (h1 - h0) * fy - _terrainDatumShift(g)) * TERRAIN_3D.scale;
}

function rebuildTerrainMesh(){
  if(!scene) return null;
  if(TERRAIN_3D.root){
    for(const old of [...TERRAIN_3D.root.children]){
      TERRAIN_3D.root.remove(old);
      old.traverse?.(child => { child.geometry?.dispose?.(); });
      old.material?.dispose?.();
    }
  }
  if(TERRAIN_3D.mesh){
    TERRAIN_3D.mesh.parent?.remove(TERRAIN_3D.mesh);
    TERRAIN_3D.mesh.traverse?.(child => { child.geometry?.dispose?.(); });
    TERRAIN_3D.mesh.material?.dispose?.();
    TERRAIN_3D.mesh = null;
    TERRAIN_3D.uniforms = null;
  }
  const g = TERRAIN_3D.grid;
  if(!g || !g.heights?.length) {
    _drapePatchFlatToTerrain();
    placeGround(); groundVis();
    try{ window.dispatchEvent(new CustomEvent('rta:terrain-3d-changed', { detail: { active: false } })); }catch(_){}
    try{ draw(); }catch(_){}
    return null;
  }
  const cols = g.cols | 0, rows = g.rows | 0;
  const w = Math.max(10, Number(g.widthM) || 500);
  const d = Math.max(10, Number(g.depthM) || 500);

  const terrainOffset = _computeTerrainOffset();
  TERRAIN_3D.offsetX = terrainOffset.x;
  TERRAIN_3D.offsetZ = terrainOffset.z;

  const geom = new THREE.PlaneGeometry(w, d, cols - 1, rows - 1);
  geom.rotateX(-Math.PI / 2);
  const pos = geom.attributes.position;
  const count = pos.count;
  const colors = new Float32Array(count * 3);
  const masks = new Float32Array(count * 4); // (elevNorm, slopeNorm, flowMask, sedimentMask)
  const maxRel = Math.max(1, Number(g.reliefM) || 1);
  const baseCol = new THREE.Color(TERRAIN_3D.layers[0]?.color || '#c4b496');
  // When coastal bathymetry dips below 0 m (e.g. -10 m sea floor), anchor y=0 at sea level
  // so flat coastal land sits cleanly beneath the roads instead of floating +10 m overhead
  const seaDatumShift = _terrainDatumShift(g);

  for(let i = 0; i < count; i++){
    const rawH = (g.heights[i] || 0) - seaDatumShift;
    const h = rawH * TERRAIN_3D.scale;
    pos.setY(i, h - 0.06);
    const slopeDeg = (g.slopes && g.slopes[i] != null) ? g.slopes[i] : 0;
    const elevT = Math.max(0, Math.min(1, rawH / maxRel));
    const slopeT = Math.max(0, Math.min(1, slopeDeg / 50.0));
    const flowT = (g.flow && g.flow[i] != null) ? Math.max(0, Math.min(1, g.flow[i])) : 0;
    const sedT = (g.sediment && g.sediment[i] != null) ? Math.max(0, Math.min(1, g.sediment[i])) : 0;

    masks[i * 4] = elevT;
    masks[i * 4 + 1] = slopeT;
    masks[i * 4 + 2] = flowT;
    masks[i * 4 + 3] = sedT;

    // Fallback vertex colors (for HTML export / non-custom-shader preview)
    colors[i * 3] = baseCol.r;
    colors[i * 3 + 1] = baseCol.g;
    colors[i * 3 + 2] = baseCol.b;
  }
  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geom.setAttribute('aTerrainMasks', new THREE.BufferAttribute(masks, 4));
  geom.computeVertexNormals();

  const uniforms = {
    uGlobalTiling: { value: TERRAIN_3D.tiling },
    uUseMultiMat: { value: TERRAIN_3D.cliffShading ? 1.0 : 0.0 },
    uParallaxDepth: { value: TERRAIN_3D.parallaxDepth },
    uNormalStrength: { value: TERRAIN_3D.normalStrength },
    uTileRandom: { value: TERRAIN_3D.tileRandom ?? 0.85 },
    uRockFacet: { value: TERRAIN_3D.rockFacet },
    uMaxFog: { value: 0.08 },
    uL0Col: { value: new THREE.Color() }, uL0Params: { value: new THREE.Vector4() }, uL0Extra: { value: new THREE.Vector4() }, uL0Tex: { value: _DUMMY_1X1_TEX }, uL0Nor: { value: _DUMMY_NOR_TEX },
    uL1Col: { value: new THREE.Color() }, uL1Params: { value: new THREE.Vector4() }, uL1Extra: { value: new THREE.Vector4() }, uL1Tex: { value: _DUMMY_1X1_TEX }, uL1Nor: { value: _DUMMY_NOR_TEX },
    uL2Col: { value: new THREE.Color() }, uL2Params: { value: new THREE.Vector4() }, uL2Extra: { value: new THREE.Vector4() }, uL2Tex: { value: _DUMMY_1X1_TEX }, uL2Nor: { value: _DUMMY_NOR_TEX },
    uL3Col: { value: new THREE.Color() }, uL3Params: { value: new THREE.Vector4() }, uL3Extra: { value: new THREE.Vector4() }, uL3Tex: { value: _DUMMY_1X1_TEX }, uL3Nor: { value: _DUMMY_NOR_TEX },
  };
  TERRAIN_3D.uniforms = uniforms;
  _syncTerrainUniforms();
  applyWeatherFog();

  const mat = new THREE.MeshPhysicalMaterial({ vertexColors:true, roughness:0.95, metalness:0.0, ior:1.32, envMapIntensity:0.18, specularIntensity:0.04, side:THREE.DoubleSide, shadowSide:THREE.DoubleSide, transparent:false, opacity:1.0, depthWrite:true, polygonOffset:true, polygonOffsetFactor:1, polygonOffsetUnits:1 });
  mat.customProgramCacheKey = () => 'rta-terrain-matte-v10';
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aTerrainMasks;\nvarying vec3 vRtaWorldPos;\nvarying vec3 vRtaWorldNrm;\nvarying vec4 vRtaMasks;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvRtaWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvRtaWorldNrm = normalize(mat3(modelMatrix) * objectNormal);\nvRtaMasks = aTerrainMasks;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uGlobalTiling;
        uniform float uUseMultiMat;
        uniform float uParallaxDepth;
        uniform float uNormalStrength;
        uniform float uTileRandom;
        uniform float uRockFacet;
        uniform float uMaxFog;
        uniform vec3 uL0Col; uniform vec4 uL0Params; uniform vec4 uL0Extra; uniform sampler2D uL0Tex; uniform sampler2D uL0Nor;
        uniform vec3 uL1Col; uniform vec4 uL1Params; uniform vec4 uL1Extra; uniform sampler2D uL1Tex; uniform sampler2D uL1Nor;
        uniform vec3 uL2Col; uniform vec4 uL2Params; uniform vec4 uL2Extra; uniform sampler2D uL2Tex; uniform sampler2D uL2Nor;
        uniform vec3 uL3Col; uniform vec4 uL3Params; uniform vec4 uL3Extra; uniform sampler2D uL3Tex; uniform sampler2D uL3Nor;
        varying vec3 vRtaWorldPos;
        varying vec3 vRtaWorldNrm;
        varying vec4 vRtaMasks;
        struct RtaSample { vec3 col; vec3 nor; float rgh; float h; };
        float rtaHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float rtaNoise(vec2 p){
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(rtaHash(i), rtaHash(i + vec2(1.0, 0.0)), f.x),
                     mix(rtaHash(i + vec2(0.0, 1.0)), rtaHash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        float rtaFbm(vec2 p){
          return rtaNoise(p) * 0.68 + rtaNoise(p * 2.17 + 7.3) * 0.32;
        }
        float rtaRidgedMicro(vec2 p){
          // Per-pixel 3-octave ridged micro-gully height (World Creator style, zero flat triangle facets)
          float n1 = 1.0 - abs(2.0 * rtaNoise(p * 0.055) - 1.0);
          float n2 = 1.0 - abs(2.0 * rtaNoise(mat2(0.8, -0.6, 0.6, 0.8) * (p * 0.13) + 11.4) - 1.0);
          float n3 = 1.0 - abs(2.0 * rtaNoise(mat2(0.6, 0.8, -0.8, 0.6) * (p * 0.29) + 27.1) - 1.0);
          return n1 * n1 * 0.54 + n2 * n2 * 0.30 + n3 * n3 * 0.16;
        }
        vec2 rtaTileXform(vec2 uv, float idx, float amt){
          float ang = fract(sin(idx * 91.3 + 17.7) * 43758.5453) * 6.2831853 * amt;
          float c = cos(ang), s = sin(ang);
          vec2 off = vec2(
            fract(sin(idx * 127.1 + 3.1) * 43758.5453),
            fract(sin(idx * 269.5 + 11.7) * 43758.5453)
          ) * amt;
          float scJitter = mix(1.0, 0.82 + 0.36 * fract(sin(idx * 53.7 + 7.9) * 43758.5453), amt * 0.65);
          return (mat2(c, -s, s, c) * uv) * scJitter + off;
        }
        vec3 rtaTexRand(sampler2D tex, vec2 uv, float amt){
          if(amt <= 0.005) return texture2D(tex, uv).rgb;
          vec2 warp = (vec2(rtaNoise(uv * 0.23 + 3.1), rtaNoise(uv * 0.23 + 19.7)) - 0.5) * (0.38 * amt);
          vec2 p = uv + warp;
          float k = rtaNoise(uv * 0.17 + 5.3) * 8.0;
          float ia = floor(k);
          float ib = ia + 1.0;
          float w = smoothstep(0.14, 0.86, fract(k));
          vec3 ca = texture2D(tex, rtaTileXform(p, ia, amt)).rgb;
          vec3 cb = texture2D(tex, rtaTileXform(p, ib, amt)).rgb;
          return mix(ca, cb, w);
        }
        vec3 rtaNorRand(sampler2D tex, vec2 uv, float amt){
          if(amt <= 0.005) return texture2D(tex, uv).xyz * 2.0 - 1.0;
          vec2 warp = (vec2(rtaNoise(uv * 0.23 + 3.1), rtaNoise(uv * 0.23 + 19.7)) - 0.5) * (0.38 * amt);
          vec2 p = uv + warp;
          float k = rtaNoise(uv * 0.17 + 5.3) * 8.0;
          float ia = floor(k);
          float ib = ia + 1.0;
          float w = smoothstep(0.14, 0.86, fract(k));
          vec3 na = texture2D(tex, rtaTileXform(p, ia, amt)).xyz * 2.0 - 1.0;
          vec3 nb = texture2D(tex, rtaTileXform(p, ib, amt)).xyz * 2.0 - 1.0;
          return normalize(mix(na, nb, w));
        }
        RtaSample rtaSampleLayer(vec3 baseCol, float tile, float hasTex, float hasPbr, sampler2D tex, sampler2D norTex, float isCliff){
          RtaSample o;
          o.nor = vec3(0.0, 0.0, 1.0);
          o.rgh = 0.92;
          o.h = 0.5;
          float sc = max(0.005, uGlobalTiling * tile * 0.028);
          float camDist = length(cameraPosition - vRtaWorldPos);
          float rtaDistBlend = smoothstep(85.0, 820.0, camDist);
          float rtaFarBlend = smoothstep(320.0, 2200.0, camDist);
          mat2 rtaMacroRot = mat2(0.82, -0.57, 0.57, 0.82);
          vec2 rtaMacroXZ = rtaMacroRot * (vRtaWorldPos.xz * sc * 0.16);
          vec2 rtaFarXZ = mat2(0.61, 0.79, -0.79, 0.61) * (vRtaWorldPos.xz * sc * 0.032);
          float rtaMacro = rtaFbm(rtaMacroXZ * 2.4);
          vec3 aw = abs(vRtaWorldNrm); aw /= (aw.x + aw.y + aw.z + 1e-5);
          if(hasTex > 0.5){
            vec2 uvXZ = vRtaWorldPos.xz * sc;
            vec3 tyNear = rtaTexRand(tex, uvXZ, uTileRandom);
            vec3 tyMacro = rtaTexRand(tex, rtaMacroXZ, uTileRandom * 0.75);
            vec3 tyFar = texture2D(tex, rtaFarXZ).rgb;
            vec3 ty = mix(mix(tyNear, tyMacro, rtaDistBlend * 0.58), tyFar, rtaFarBlend * 0.55) * (0.90 + 0.20 * rtaMacro);
            vec3 nyNear = (hasPbr > 0.5) ? rtaNorRand(norTex, uvXZ, uTileRandom) : vec3(0.0, 0.0, 1.0);
            vec3 nyMacro = (hasPbr > 0.5) ? (texture2D(norTex, rtaMacroXZ).xyz * 2.0 - 1.0) : nyNear;
            vec3 ny = normalize(mix(nyNear, nyMacro, rtaDistBlend * 0.40));
            float tyLum = clamp(dot(ty, vec3(0.299, 0.587, 0.114)), 0.0, 1.0);
            float sideW = smoothstep(0.82, 0.35, aw.y);
            if(sideW < 0.001){
              o.col = ty * baseCol * mix(0.76, 1.04, tyLum);
              o.nor = ny;
              o.rgh = clamp(0.95 - tyLum * 0.08, 0.85, 0.98);
              o.h = tyLum;
              return o;
            }
            // Smooth triplanar side projection for steep cliffs (stochastically anti-tiled)
            float xzW = smoothstep(0.25, 0.75, aw.x / max(aw.x + aw.z, 1e-4));
            vec2 uvSideX = vRtaWorldPos.zy * sc;
            vec2 uvSideZ = vRtaWorldPos.xy * sc;
            vec2 uvSideXMacro = rtaMacroRot * uvSideX * 0.16;
            vec2 uvSideZMacro = rtaMacroRot * uvSideZ * 0.16;
            vec2 uvSideXFar = mat2(0.61, 0.79, -0.79, 0.61) * uvSideX * 0.032;
            vec2 uvSideZFar = mat2(0.61, 0.79, -0.79, 0.61) * uvSideZ * 0.032;
            vec3 tSideX = mix(mix(rtaTexRand(tex, uvSideX, uTileRandom), texture2D(tex, uvSideXMacro).rgb, rtaDistBlend * 0.58), texture2D(tex, uvSideXFar).rgb, rtaFarBlend * 0.55);
            vec3 tSideZ = mix(mix(rtaTexRand(tex, uvSideZ, uTileRandom), texture2D(tex, uvSideZMacro).rgb, rtaDistBlend * 0.58), texture2D(tex, uvSideZFar).rgb, rtaFarBlend * 0.55);
            vec3 tSide = mix(tSideZ, tSideX, xzW) * (0.90 + 0.20 * rtaMacro);
            vec3 col = mix(ty, tSide, sideW);
            float colLum = clamp(dot(col, vec3(0.299, 0.587, 0.114)), 0.0, 1.0);
            if(hasPbr > 0.5){
              vec3 nSideX = normalize(mix(rtaNorRand(norTex, uvSideX, uTileRandom), texture2D(norTex, uvSideXMacro).xyz * 2.0 - 1.0, rtaDistBlend * 0.40));
              vec3 nSideZ = normalize(mix(rtaNorRand(norTex, uvSideZ, uTileRandom), texture2D(norTex, uvSideZMacro).xyz * 2.0 - 1.0, rtaDistBlend * 0.40));
              vec3 nSide = normalize(mix(nSideZ, nSideX, xzW));
              o.nor = normalize(mix(ny, nSide, sideW));
              o.rgh = clamp(0.95 - colLum * 0.08, 0.85, 0.98);
              o.h = colLum;
              o.col = col * baseCol * mix(0.76, 1.04, colLum);
            } else {
              o.col = col * baseCol * mix(0.76, 1.04, colLum);
              o.h = colLum;
            }
            return o;
          }
          float tri = rtaFbm(vRtaWorldPos.xz * sc * 3.0);
          float pSideW = smoothstep(0.85, 0.35, aw.y);
          if(pSideW > 0.001){
            float side = rtaFbm(vec2(vRtaWorldPos.x + vRtaWorldPos.z, vRtaWorldPos.y * 1.4) * sc * 2.2);
            tri = mix(tri, side, pSideW);
          }
          float broadVariation = 0.88 + 0.18 * tri;
          o.col = baseCol * broadVariation;
          o.h = tri;
          return o;
        }
        float rtaEvalMask(vec4 params, float strength){
          if(params.x < 0.5 || strength <= 0.001) return 0.0;
          int m = int(params.y + 0.5);
          if(m == 0) return strength;
          float v = 0.0;
          vec3 rtaMaskNrm = gl_FrontFacing ? normalize(vRtaWorldNrm) : -normalize(vRtaWorldNrm);
          float liveSlope = clamp(sqrt(max(0.0, 1.0 - rtaMaskNrm.y * rtaMaskNrm.y)) * 1.15, 0.0, 1.0);
          if(m == 1) v = vRtaMasks.x;
          else if(m == 2 || m == 3) {
            float dither = (rtaFbm(vRtaWorldPos.xz * 0.012) - 0.5) * 0.045;
            v = clamp(max(vRtaMasks.y, liveSlope) + dither, 0.0, 1.0);
          }
          else if(m == 4) v = vRtaMasks.z;
          else if(m == 5) v = vRtaMasks.w;
          else v = max(vRtaMasks.z, vRtaMasks.w);
          return smoothstep(params.z, params.w, v) * strength;
        }
      `)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 rtaBlendNor = vec3(0.0, 0.0, 1.0);
        float rtaBlendRgh = 0.94;
        float rtaTotalLayerW = 0.0;
        if(uUseMultiMat > 0.5){
          vec3 rtaToCam = cameraPosition - vRtaWorldPos;
          float rtaDist = length(rtaToCam);
          // Start from clean neutral sculpting clay so turning off all layers truly removes all materials
          vec3 col = vec3(0.58, 0.56, 0.53);
          vec3 nrm = vec3(0.0, 0.0, 1.0);
          float rgh = 0.94;
          float hCur = 0.5;
          // Layer 1 (Base) -> Layer 2 -> Layer 3 -> Layer 4 (Top Overlay), bottom-to-top stack
          float w0 = rtaEvalMask(uL0Params, uL0Extra.x);
          if(w0 > 0.005){
            RtaSample s0 = rtaSampleLayer(uL0Col, uL0Extra.y, uL0Extra.z, uL0Extra.w, uL0Tex, uL0Nor, uL0Params.y > 2.5 && uL0Params.y < 3.5 ? 1.0 : 0.0);
            col = mix(col, s0.col, w0); nrm = mix(nrm, s0.nor, w0); rgh = mix(rgh, s0.rgh, w0); hCur = mix(hCur, s0.h, w0);
            rtaTotalLayerW = max(rtaTotalLayerW, w0);
          }
          float w1 = rtaEvalMask(uL1Params, uL1Extra.x);
          if(w1 > 0.005){
            RtaSample s1 = rtaSampleLayer(uL1Col, uL1Extra.y, uL1Extra.z, uL1Extra.w, uL1Tex, uL1Nor, uL1Params.y > 2.5 && uL1Params.y < 3.5 ? 1.0 : 0.0);
            float hw1 = clamp(w1 + (s1.h - hCur) * 0.35 * w1 * (1.0 - w1), 0.0, 1.0);
            col = mix(col, s1.col, hw1); nrm = mix(nrm, s1.nor, hw1); rgh = mix(rgh, s1.rgh, hw1); hCur = mix(hCur, s1.h, hw1);
            rtaTotalLayerW = max(rtaTotalLayerW, hw1);
          }
          float w2 = rtaEvalMask(uL2Params, uL2Extra.x);
          if(w2 > 0.005){
            RtaSample s2 = rtaSampleLayer(uL2Col, uL2Extra.y, uL2Extra.z, uL2Extra.w, uL2Tex, uL2Nor, uL2Params.y > 2.5 && uL2Params.y < 3.5 ? 1.0 : 0.0);
            float hw2 = clamp(w2 + (s2.h - hCur) * 0.35 * w2 * (1.0 - w2), 0.0, 1.0);
            col = mix(col, s2.col, hw2); nrm = mix(nrm, s2.nor, hw2); rgh = mix(rgh, s2.rgh, hw2); hCur = mix(hCur, s2.h, hw2);
            rtaTotalLayerW = max(rtaTotalLayerW, hw2);
          }
          float w3 = rtaEvalMask(uL3Params, uL3Extra.x);
          if(w3 > 0.005){
            RtaSample s3 = rtaSampleLayer(uL3Col, uL3Extra.y, uL3Extra.z, uL3Extra.w, uL3Tex, uL3Nor, uL3Params.y > 2.5 && uL3Params.y < 3.5 ? 1.0 : 0.0);
            float hw3 = clamp(w3 + (s3.h - hCur) * 0.35 * w3 * (1.0 - w3), 0.0, 1.0);
            col = mix(col, s3.col, hw3); nrm = mix(nrm, s3.nor, hw3); rgh = mix(rgh, s3.rgh, hw3);
            rtaTotalLayerW = max(rtaTotalLayerW, hw3);
          }
          // Subtle non-ringing macro geological breakup (only applied where at least one material layer is active)
          if(rtaTotalLayerW > 0.005){
            vec3 rtaGeoNrm = gl_FrontFacing ? normalize(vRtaWorldNrm) : -normalize(vRtaWorldNrm);
            float macroFar = smoothstep(80.0, 900.0, rtaDist);
            float macroN1 = rtaFbm(vRtaWorldPos.xz * 0.0022);
            float macroN2 = rtaFbm(vRtaWorldPos.xz * 0.00068 + vec2(17.3, -9.1));
            float macroVar = mix(0.84, 1.14, macroN1 * 0.62 + macroN2 * 0.38);
            float elevTintT = clamp(vRtaMasks.x, 0.0, 1.0);
            vec3 ridgeRockTint = mix(vec3(1.03, 0.99, 0.93), vec3(0.76, 0.69, 0.62), smoothstep(0.16, 0.78, elevTintT));
            float creviceShade = mix(0.84, 1.06, clamp(0.54 + (rtaGeoNrm.y - 0.55) * 0.28 + (macroN1 - 0.5) * 0.22, 0.0, 1.0));
            vec3 macroMod = mix(1.0, macroVar, 0.45 + 0.35 * macroFar) * mix(vec3(1.0), ridgeRockTint, 0.40 + 0.30 * macroFar) * mix(1.0, creviceShade, 0.35 + 0.30 * macroFar);
            col = mix(col, col * macroMod, rtaTotalLayerW);
          }
          float nrmGain = uNormalStrength * rtaTotalLayerW * mix(1.0, 0.60, smoothstep(400.0, 3200.0, rtaDist));
          diffuseColor.rgb = clamp(col, vec3(0.0), vec3(2.0));
          rtaBlendNor = normalize(vec3(nrm.xy * nrmGain, max(0.28, nrm.z)));
          rtaBlendRgh = clamp(rgh, 0.85, 0.99);
        }
      `)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor *= rtaBlendRgh;
      `)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if(uUseMultiMat > 0.5){
          vec3 rtaN = gl_FrontFacing ? normalize(vRtaWorldNrm) : -normalize(vRtaWorldNrm);
          // Per-pixel procedural ridged micro-gully normal (sub-pixel World Creator sharpness, never flat-shaded triangles)
          if(uRockFacet > 0.005){
            float slopeMask = smoothstep(0.08, 0.32, sqrt(max(0.0, 1.0 - rtaN.y * rtaN.y)));
            if(slopeMask > 0.005){
              float eps = 0.55;
              float hC = rtaRidgedMicro(vRtaWorldPos.xz);
              float hX = rtaRidgedMicro(vRtaWorldPos.xz + vec2(eps, 0.0));
              float hZ = rtaRidgedMicro(vRtaWorldPos.xz + vec2(0.0, eps));
              float gain = uRockFacet * slopeMask * 0.85;
              vec3 microGrad = vec3((hC - hX) / eps, 0.0, (hC - hZ) / eps) * (gain * 4.5);
              rtaN = normalize(rtaN + microGrad);
            }
          }
          if(uNormalStrength > 0.001 && rtaTotalLayerW > 0.005){
            // Pole-free terrain tangent frame (using Z-up reference avoids hilltop discontinuity at slope < 8 deg)
            vec3 rtaUp = abs(rtaN.z) < 0.95 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
            vec3 rtaT = normalize(cross(rtaUp, rtaN));
            vec3 rtaB = cross(rtaN, rtaT);
            vec3 rtaWorldPerturbed = normalize(rtaT * rtaBlendNor.x + rtaB * rtaBlendNor.y + rtaN * rtaBlendNor.z);
            normal = normalize((viewMatrix * vec4(rtaWorldPerturbed, 0.0)).xyz);
          } else if(uRockFacet > 0.005) {
            normal = normalize((viewMatrix * vec4(rtaN, 0.0)).xyz);
          }
        }
      `)
      .replace('#include <fog_fragment>', '\n#ifdef USE_FOG\n  #ifdef FOG_EXP2\n    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );\n  #else\n    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );\n  #endif\n  fogFactor *= exp(-max(0.0, vRtaWorldPos.y - 10.0) * 0.0045);\n  fogFactor = clamp(fogFactor, 0.0, uMaxFog);\n  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );\n#endif\n')
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n        gl_FragColor.a = 1.0;');
  };

  const mesh = new THREE.Mesh(geom, mat);
  // Close the perimeter of the DEM heightfield. Without skirts, distant steep
  // terrain ends as an infinitely thin sheet and exposes the sky at its edges.
  const boundary = [];
  for(let x = 0; x < cols; x++) boundary.push(x);
  for(let z = 1; z < rows; z++) boundary.push(z * cols + cols - 1);
  for(let x = cols - 2; x >= 0; x--) boundary.push((rows - 1) * cols + x);
  for(let z = rows - 2; z > 0; z--) boundary.push(z * cols);
  let minTerrainY = Infinity;
  for(let i = 0; i < count; i++) minTerrainY = Math.min(minTerrainY, pos.getY(i));
  const skirtBottomY = minTerrainY - Math.max(80, (Number(g.reliefM) || 0) * 0.15);
  const skirtPositions = [];
  for(let i = 0; i < boundary.length; i++){
    const a = pos.getX(boundary[i]), az = pos.getZ(boundary[i]), ay = pos.getY(boundary[i]);
    const next = boundary[(i + 1) % boundary.length];
    const b = pos.getX(next), bz = pos.getZ(next), by = pos.getY(next);
    skirtPositions.push(
      a, ay, az,  b, by, bz,  b, skirtBottomY, bz,
      a, ay, az,  b, skirtBottomY, bz,  a, skirtBottomY, az
    );
  }
  const skirtGeo = new THREE.BufferGeometry();
  skirtGeo.setAttribute('position', new THREE.Float32BufferAttribute(skirtPositions, 3));
  const skirtVertexCount = skirtPositions.length / 3;
  const skirtColors = new Float32Array(skirtVertexCount * 3);
  const skirtMasks = new Float32Array(skirtVertexCount * 4);
  for(let i = 0; i < skirtVertexCount; i++){
    skirtColors[i * 3] = baseCol.r; skirtColors[i * 3 + 1] = baseCol.g; skirtColors[i * 3 + 2] = baseCol.b;
  }
  skirtGeo.setAttribute('color', new THREE.BufferAttribute(skirtColors, 3));
  skirtGeo.setAttribute('aTerrainMasks', new THREE.BufferAttribute(skirtMasks, 4));
  skirtGeo.computeVertexNormals();
  const skirt = new THREE.Mesh(skirtGeo, mat);
  skirt.name = 'Terrain perimeter walls';
  skirt.userData.rtaTerrainPerimeter = true;
  skirt.castShadow = false;
  skirt.receiveShadow = true;
  mesh.add(skirt);
  const halfW = w * 0.5, halfD = d * 0.5;
  const bottomGeo = new THREE.BufferGeometry();
  bottomGeo.setAttribute('position', new THREE.Float32BufferAttribute([
    -halfW,skirtBottomY,-halfD, halfW,skirtBottomY,-halfD, halfW,skirtBottomY,halfD,
    -halfW,skirtBottomY,-halfD, halfW,skirtBottomY,halfD, -halfW,skirtBottomY,halfD
  ],3));
  const bottomColors = new Float32Array(18), bottomMasks = new Float32Array(24);
  for(let i = 0; i < 6; i++){
    bottomColors[i * 3] = baseCol.r; bottomColors[i * 3 + 1] = baseCol.g; bottomColors[i * 3 + 2] = baseCol.b;
  }
  bottomGeo.setAttribute('color', new THREE.BufferAttribute(bottomColors, 3));
  bottomGeo.setAttribute('aTerrainMasks', new THREE.BufferAttribute(bottomMasks, 4));
  bottomGeo.computeVertexNormals();
  const bottom = new THREE.Mesh(bottomGeo, mat);
  bottom.name = 'Terrain underside';
  bottom.userData.rtaTerrainPerimeter = true;
  bottom.castShadow = false;
  bottom.receiveShadow = true;
  mesh.add(bottom);
  mesh.name = 'RealTerrainMesh';
  mesh.position.set(TERRAIN_3D.offsetX, 0, TERRAIN_3D.offsetZ);
  mesh.receiveShadow = true;
  // Only cast terrain shadows when real mountains/cliffs exist; flat coastal terrain must never shadow the roads!
  const flatPctVal = Number.isFinite(Number(g.flatPct)) ? Number(g.flatPct) : (Array.isArray(g.slopes) && g.slopes.length ? 100 * g.slopes.filter(v => Number.isFinite(Number(v)) && Number(v) < 8).length / g.slopes.length : 100);
  mesh.castShadow = (Number(g.reliefM) || 0) >= 35 && flatPctVal < 92;
  if(mesh.castShadow && !world){
    radius = Math.max(radius, Math.min(4500, Math.hypot(w, d) * 0.45));
  }
  mesh.visible = TERRAIN_3D.visible;
  mesh.userData.part = 'terrain';
  mesh.userData.rtaTerrain = true;
  _ensureTerrainRoot().add(mesh);
  TERRAIN_3D.mesh = mesh;
  // Expand camera zoom-out & far clip limits so huge terrains (5–30 km) can always be viewed in full
  const terrainDiag = Math.hypot(w, d);
  const desiredMaxDist = Math.min(120000, Math.max(15000, terrainDiag * 4.0));
  if(controls && (controls.maxDistance || 0) < desiredMaxDist) controls.maxDistance = desiredMaxDist;
  if(camera && (camera.far || 0) < desiredMaxDist * 2.5){
    camera.far = Math.min(250000, Math.max(40000, desiredMaxDist * 2.5));
    camera.updateProjectionMatrix();
  }
  // Keep the cloud deck above the actual DEM peak instead of using a fixed 480 m
  // altitude that can sit halfway up Saudi mountain ranges.
  let terrainPeak = 0;
  for(let i = 0; i < g.heights.length; i++) terrainPeak = Math.max(terrainPeak, ((g.heights[i] || 0) - seaDatumShift) * TERRAIN_3D.scale);
  const safeCloudHeight = Math.min(12000, Math.max(1800, terrainPeak + 500, Number(CLOUDS.height) || 0));
  if(safeCloudHeight > Number(CLOUDS.height || 0) + 1){
    CLOUDS.height = safeCloudHeight;
    saveClouds();
    clouds3D?.setSettings?.(CLOUDS);
    const cloudHeightInput = $('#cloudsHeight');
    if(cloudHeightInput) cloudHeightInput.value = String(Math.round(safeCloudHeight));
    const cloudHeightLabel = $('#cloudsHeightVal');
    if(cloudHeightLabel) cloudHeightLabel.textContent = `${Math.round(safeCloudHeight)} m`;
  }
  placeGround();
  _drapePatchFlatToTerrain();
  groundVis();
  _syncSeaTerrainHeightField();
  if(TERRAIN_3D.snapped) snapObjectsToTerrain(true);
  else if(PATCHES && TERRAIN_3D.visible){
    for(const it of PATCHES.items.values()) if(it.obj) _drapeSubtreeToTerrain(it.obj);
  }
  try{fitShadow();}catch(_){}
  _ensureTerrainLayerPacks();
  try{ window.dispatchEvent(new CustomEvent('rta:terrain-3d-changed', { detail: { active: true, visible: TERRAIN_3D.visible } })); }catch(_){}
  try{ draw(); }catch(_){}
  return mesh;
}

function _syncSeaTerrainHeightField(){
  const g = TERRAIN_3D.grid;
  if(TERRAIN_3D.heightTex){ TERRAIN_3D.heightTex.dispose?.(); TERRAIN_3D.heightTex = null; }
  if(!g || !g.heights?.length || !TERRAIN_3D.visible){
    seaPlaneMat?.setTerrainHeightField?.(null, null, 0);
    seaMaskMat?.setTerrainHeightField?.(null, null, 0);
    return;
  }
  const cols = g.cols | 0, rows = g.rows | 0;
  let maxH = 1.0;
  for(let i = 0; i < g.heights.length; i++){
    const v = ((g.heights[i] || 0) - _terrainDatumShift(g)) * TERRAIN_3D.scale;
    if(v > maxH) maxH = v;
  }
  const rgba = new Uint8Array(cols * rows * 4);
  const invMax = 1.0 / maxH;
  for(let i = 0; i < cols * rows; i++){
    const v = Math.max(0, Math.min(255, Math.round((((g.heights[i] || 0) - _terrainDatumShift(g)) * TERRAIN_3D.scale) * invMax * 255)));
    const p = i * 4;
    rgba[p] = rgba[p + 1] = rgba[p + 2] = v;
    rgba[p + 3] = 255;
  }
  const hTex = new THREE.DataTexture(rgba, cols, rows, THREE.RGBAFormat);
  hTex.wrapS = hTex.wrapT = THREE.ClampToEdgeWrapping;
  hTex.minFilter = THREE.LinearFilter;
  hTex.magFilter = THREE.LinearFilter;
  hTex.flipY = false;
  hTex.needsUpdate = true;
  TERRAIN_3D.heightTex = hTex;
  TERRAIN_3D.heightTexMax = maxH;
  const bounds = { offsetX: TERRAIN_3D.offsetX, offsetZ: TERRAIN_3D.offsetZ, widthM: Number(g.widthM) || 500, depthM: Number(g.depthM) || 500 };
  seaPlaneMat?.setTerrainHeightField?.(hTex, bounds, maxH);
  seaMaskMat?.setTerrainHeightField?.(hTex, bounds, maxH);
}

const _DRAPE_PART_RE = /road|street|sidewalk|kerb|curb|marking|island|block|ground|pave|asphalt|decal|lane|roundabout|crosswalk/i;

function _isDrapeMesh(mesh){
  if(!mesh || !mesh.isMesh || mesh.userData?.rtaTerrain || mesh.userData?.rtaTerrainSkirt || mesh.userData?.rtaTerrainPerimeter) return false;
  const part = String(mesh.userData?.part || mesh.material?.userData?.part || mesh.name || '');
  if(_DRAPE_PART_RE.test(part)) return true;
  if(mesh.parent && _DRAPE_PART_RE.test(String(mesh.parent.name || mesh.parent.userData?.part || ''))) return true;
  return false;
}

function _subdivideGeometryForTerrain(geom, mw, maxEdgeM = 16.0, maxPasses = 1, maxVerts = 16000){
  if(!geom || !geom.attributes?.position) return null;
  let src = geom.index ? geom.toNonIndexed() : geom.clone();
  let pos = src.attributes.position;
  if(!pos || pos.count < 3 || pos.count > maxVerts) { src.dispose?.(); return null; }
  const hasUv = !!src.attributes.uv;
  let changed = false;
  const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3();
  const wa = new THREE.Vector3(), wb = new THREE.Vector3(), wc = new THREE.Vector3();
  for(let pass = 0; pass < maxPasses; pass++){
    pos = src.attributes.position;
    const uv = hasUv ? src.attributes.uv : null;
    const triCount = (pos.count / 3) | 0;
    const outPos = [];
    const outUv = hasUv ? [] : null;
    let passSplit = false;
    for(let t = 0; t < triCount; t++){
      const i0 = t * 3, i1 = i0 + 1, i2 = i0 + 2;
      va.fromBufferAttribute(pos, i0);
      vb.fromBufferAttribute(pos, i1);
      vc.fromBufferAttribute(pos, i2);
      wa.copy(va).applyMatrix4(mw);
      wb.copy(vb).applyMatrix4(mw);
      wc.copy(vc).applyMatrix4(mw);
      const e0 = Math.hypot(wb.x - wa.x, wb.z - wa.z);
      const e1 = Math.hypot(wc.x - wb.x, wc.z - wb.z);
      const e2 = Math.hypot(wa.x - wc.x, wa.z - wc.z);
      const maxE = Math.max(e0, e1, e2);
      let needSplit = false;
      if(maxE > maxEdgeM && (outPos.length / 3 + 12) <= maxVerts){
        const ha = sampleTerrainHeight(wa.x, wa.z);
        const hb = sampleTerrainHeight(wb.x, wb.z);
        const hc = sampleTerrainHeight(wc.x, wc.z);
        const hm = sampleTerrainHeight((wa.x + wb.x + wc.x) / 3, (wa.z + wb.z + wc.z) / 3);
        const span = Math.max(ha, hb, hc, hm) - Math.min(ha, hb, hc, hm);
        if(span > 0.85) needSplit = true;
      }
      if(!needSplit){
        outPos.push(va.x, va.y, va.z, vb.x, vb.y, vb.z, vc.x, vc.y, vc.z);
        if(uv) outUv.push(uv.getX(i0), uv.getY(i0), uv.getX(i1), uv.getY(i1), uv.getX(i2), uv.getY(i2));
      } else {
        passSplit = true;
        changed = true;
        const m01x = (va.x + vb.x) * 0.5, m01y = (va.y + vb.y) * 0.5, m01z = (va.z + vb.z) * 0.5;
        const m12x = (vb.x + vc.x) * 0.5, m12y = (vb.y + vc.y) * 0.5, m12z = (vb.z + vc.z) * 0.5;
        const m20x = (vc.x + va.x) * 0.5, m20y = (vc.y + va.y) * 0.5, m20z = (vc.z + va.z) * 0.5;
        outPos.push(
          va.x, va.y, va.z, m01x, m01y, m01z, m20x, m20y, m20z,
          m01x, m01y, m01z, vb.x, vb.y, vb.z, m12x, m12y, m12z,
          m20x, m20y, m20z, m12x, m12y, m12z, vc.x, vc.y, vc.z,
          m01x, m01y, m01z, m12x, m12y, m12z, m20x, m20y, m20z
        );
        if(uv){
          const u0 = uv.getX(i0), v0 = uv.getY(i0), u1 = uv.getX(i1), v1 = uv.getY(i1), u2 = uv.getX(i2), v2 = uv.getY(i2);
          const u01 = (u0 + u1) * 0.5, v01 = (v0 + v1) * 0.5;
          const u12 = (u1 + u2) * 0.5, v12 = (v1 + v2) * 0.5;
          const u20 = (u2 + u0) * 0.5, v20 = (v2 + v0) * 0.5;
          outUv.push(
            u0, v0, u01, v01, u20, v20,
            u01, v01, u1, v1, u12, v12,
            u20, v20, u12, v12, u2, v2,
            u01, v01, u12, v12, u20, v20
          );
        }
      }
    }
    if(!passSplit) break;
    const next = new THREE.BufferGeometry();
    next.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
    if(outUv) next.setAttribute('uv', new THREE.Float32BufferAttribute(outUv, 2));
    src.dispose?.();
    src = next;
  }
  if(!changed){ src.dispose?.(); return null; }
  src.computeVertexNormals();
  return src;
}

function _drapeMeshVertices(mesh, enable){
  if(enable){
    mesh.updateWorldMatrix(true, false);
    const mw = mesh.matrixWorld;
    // If this is a coarse road/island slab spanning mountain relief, subdivide so it hugs terrain curves smoothly
    if(!mesh.userData._preTerrainGeom && !mesh.userData._preTerrainPos && mesh.geometry?.attributes?.position){
      const sub = _subdivideGeometryForTerrain(mesh.geometry, mw);
      if(sub){
        mesh.userData._preTerrainGeom = mesh.geometry;
        mesh.geometry = sub;
      }
    }
    const geom = mesh.geometry;
    const pos = geom?.attributes?.position;
    if(!pos) return false;
    if(!mesh.userData._preTerrainPos){
      mesh.userData._preTerrainPos = new Float32Array(pos.array);
    }
    const base = mesh.userData._preTerrainPos;
    const inv = mw.clone().invert();
    const isBlockMesh = /^blocks?$/i.test(String(mesh.name || '')) || /^blocks?$/i.test(String(mesh.parent?.name || ''));
    const baseLift = isBlockMesh ? 0.18 : 0.26;
    const v = new THREE.Vector3();
    for(let i = 0; i < pos.count; i++){
      v.set(base[i * 3], base[i * 3 + 1], base[i * 3 + 2]).applyMatrix4(mw);
      const h = sampleTerrainHeight(v.x, v.z);
      const hX = sampleTerrainHeight(v.x+1,v.z)-sampleTerrainHeight(v.x-1,v.z);
      const hZ = sampleTerrainHeight(v.x,v.z+1)-sampleTerrainHeight(v.x,v.z-1);
      v.y += h + baseLift + Math.min(0.45, Math.hypot(hX,hZ)*0.04);
      v.applyMatrix4(inv);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    pos.needsUpdate = true;
    geom.computeVertexNormals();
    geom.computeBoundingBox();
    geom.computeBoundingSphere();
    return true;
  } else if(mesh.userData._preTerrainGeom){
    const sub = mesh.geometry;
    mesh.geometry = mesh.userData._preTerrainGeom;
    delete mesh.userData._preTerrainGeom;
    delete mesh.userData._preTerrainPos;
    sub?.dispose?.();
    return true;
  } else if(mesh.userData._preTerrainPos){
    const geom = mesh.geometry;
    const pos = geom?.attributes?.position;
    if(!pos) return false;
    pos.array.set(mesh.userData._preTerrainPos);
    delete mesh.userData._preTerrainPos;
    pos.needsUpdate = true;
    geom.computeVertexNormals();
    geom.computeBoundingBox();
    geom.computeBoundingSphere();
    return true;
  }
  return false;
}

function _removeSkirts(root){
  if(!root) return;
  const rm=[]; root.traverse(n=>{if(!n.userData?.rtaTerrain&&!n.userData?.rtaTerrainPerimeter&&n.userData?.rtaTerrainSkirt)rm.push(n);});
  for(const s of rm){s.removeFromParent();s.geometry?.dispose?.();if(s.material&&s.material!==TERRAIN_3D.mesh?.material)s.material.dispose?.();}
}
const _TERRAIN_BLEND_UNIFORM = { value: 0.0 };

function _patchBlockMaterialForTerrain(mat){
  if(!mat || mat.userData?._rtaBlockTerrainPatched) return;
  mat.userData = mat.userData || {};
  mat.userData._rtaBlockTerrainPatched = true;
  mat.userData._rtaOrigTransparent = !!mat.transparent;
  mat.userData._rtaOrigDepthWrite = mat.depthWrite !== false;
  const prevCompile = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey;
  mat.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '|rta-block-terrain-blend-v2';
  mat.onBeforeCompile = (shader, rdr) => {
    if(prevCompile) prevCompile(shader, rdr);
    shader.uniforms.uRtaTerrainBlend = _TERRAIN_BLEND_UNIFORM;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRtaBlkPos;\nvarying vec3 vRtaBlkNrm;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvRtaBlkPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvRtaBlkNrm = normalize(mat3(modelMatrix) * objectNormal);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uRtaTerrainBlend;
        varying vec3 vRtaBlkPos;
        varying vec3 vRtaBlkNrm;
        float rtaBlkHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float rtaBlkNoise(vec2 p){
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(rtaBlkHash(i), rtaBlkHash(i + vec2(1.0, 0.0)), f.x),
                     mix(rtaBlkHash(i + vec2(0.0, 1.0)), rtaBlkHash(i + vec2(1.0, 1.0)), f.x), f.y);
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        if(uRtaTerrainBlend > 0.5){
          float blkSlope = sqrt(max(0.0, 1.0 - clamp(abs(vRtaBlkNrm.y), 0.0, 1.0) * clamp(abs(vRtaBlkNrm.y), 0.0, 1.0)));
          float blkS = smoothstep(0.11, 0.28, blkSlope);
          float blkH = smoothstep(22.0, 65.0, vRtaBlkPos.y);
          float blkN = rtaBlkNoise(vRtaBlkPos.xz * 0.018) * 0.65 + rtaBlkNoise(vRtaBlkPos.xz * 0.065 + 4.1) * 0.35;
          float baseMtn = max(blkS, blkH);
          float mtnFade = clamp(baseMtn + (blkN - 0.5) * 0.38 * smoothstep(0.04, 0.40, baseMtn), 0.0, 1.0);
          float keepA = 1.0 - mtnFade;
          if(keepA < 0.03) discard;
          diffuseColor.a *= keepA;
        }`);
  };
  mat.needsUpdate = true;
}

function _syncBlocksVisibilityForTerrain(root){
  if(!root) return;
  const useTerrain = !!(TERRAIN_3D.mesh && TERRAIN_3D.visible && TERRAIN_3D.grid);
  _TERRAIN_BLEND_UNIFORM.value = useTerrain ? 1.0 : 0.0;
  root.traverse(n => {
    if(!n || !n.isMesh || n.userData?.rtaTerrain || n.userData?.rtaTerrainSkirt || n.userData?.rtaTerrainPerimeter) return;
    const isBlockFill = /^blocks?$/i.test(String(n.name || '')) || /^blocks?$/i.test(String(n.parent?.name || ''));
    if(!isBlockFill) return;
    if(n.userData._hiddenByTerrain){ n.visible = true; delete n.userData._hiddenByTerrain; }
    // Never cast shadows from ground-level Blocks onto the terrain mesh underneath (causes pitch-black Z-fight patches)
    if(useTerrain){
      if(n.userData._rtaOrigCastShadow === undefined) n.userData._rtaOrigCastShadow = !!n.castShadow;
      n.castShadow = false;
      n.renderOrder = 1;
    } else if(n.userData._rtaOrigCastShadow !== undefined){
      n.castShadow = n.userData._rtaOrigCastShadow;
      n.renderOrder = 0;
    }
    const mats = Array.isArray(n.material) ? n.material : [n.material];
    for(const m of mats){
      if(!m) continue;
      _patchBlockMaterialForTerrain(m);
      const wantTrans = useTerrain ? true : !!m.userData._rtaOrigTransparent;
      const wantDW = useTerrain ? false : m.userData._rtaOrigDepthWrite !== false;
      if(m.transparent !== wantTrans || m.depthWrite !== wantDW){
        m.transparent = wantTrans;
        m.depthWrite = wantDW;
        m.polygonOffset = useTerrain;
        m.polygonOffsetFactor = useTerrain ? -2 : 0;
        m.polygonOffsetUnits = useTerrain ? -2 : 0;
        m.needsUpdate = true;
      }
    }
  });
}

function _drapePatchFlatToTerrain(){
  if(world) _syncBlocksVisibilityForTerrain(world);
  if(!PATCHES?.flat) return 0;
  PATCHES.flat.visible = window.exportSettings?.()?.roads !== false;
  if(!PATCHES.flat.visible) return 0;
  const useTerrain = !!(TERRAIN_3D.mesh && TERRAIN_3D.visible && TERRAIN_3D.grid);
  let count = 0;
  for(const sq of PATCHES.flat.children){
    const pos = sq?.geometry?.attributes?.position;
    if(!pos) continue;
    for(let i = 0; i < pos.count; i++){
      const x = pos.getX(i), z = pos.getZ(i);
      if(useTerrain){
        const h = sampleTerrainHeight(x, z);
        const hX = sampleTerrainHeight(x + 2, z) - sampleTerrainHeight(x - 2, z);
        const hZ = sampleTerrainHeight(x, z + 2) - sampleTerrainHeight(x, z - 2);
        pos.setY(i, h + 0.24 + Math.min(0.45, Math.hypot(hX, hZ) * 0.04));
      } else {
        pos.setY(i, -0.02);
      }
    }
    pos.needsUpdate = true;
    sq.geometry.computeVertexNormals();
    sq.geometry.computeBoundingBox();
    sq.geometry.computeBoundingSphere();
    count++;
  }
  syncPatchFlatSeaCutout();
  return count;
}

function _drapeSubtreeToTerrain(root){
  if(!root) return 0;
  _syncBlocksVisibilityForTerrain(root);
  if(!TERRAIN_3D.grid||!TERRAIN_3D.visible)return 0;
  let count=0;root.updateWorldMatrix?.(true,true);root.traverse(n=>{if(n.visible&&_isDrapeMesh(n)&&_drapeMeshVertices(n,true))count++;});return count;
}

function snapObjectsToTerrain(enable){
  TERRAIN_3D.snapped = !!enable;
  _drapePatchFlatToTerrain();
  let count = 0;
  // 1. Drape 3D decals group vertices onto terrain
  if(decals3D?.group){
    decals3D.group.traverse(n => {
      if(n.isMesh && _drapeMeshVertices(n, TERRAIN_3D.snapped && !!TERRAIN_3D.grid)) count++;
    });
  }
  if(!world) { draw(); return count; }
  _removeSkirts(world);

  // 2. Drape road/sidewalk/kerb/island/marking meshes vertex-by-vertex, and snap discrete buildings/objects + add foundation skirts
  for(const child of [...world.children]){
    if(!child || !child.visible || child===PATCHES?.flat || child.name==='Map texture (far)' || child.userData?.rtaTerrain || child.userData?.rtaTerrainSkirt || child.userData?.rtaTerrainPerimeter) continue;
    let drapedAny = false;
    child.traverse(n => {
      if(_isDrapeMesh(n)){
        if(_drapeMeshVertices(n, TERRAIN_3D.snapped && !!TERRAIN_3D.grid)) { drapedAny = true; count++; }
      }
    });
    if(drapedAny) continue;

    if(TERRAIN_3D.snapped && TERRAIN_3D.grid){
      if(child.userData._preTerrainY === undefined) child.userData._preTerrainY = child.position.y;
      child.position.y = child.userData._preTerrainY;
      child.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(child);
      if(box.isEmpty()){
        child.position.y = child.userData._preTerrainY + sampleTerrainHeight(child.position.x, child.position.z);
        count++;
        continue;
      }
      const mid = new THREE.Vector3(), sz = new THREE.Vector3();
      box.getCenter(mid);
      box.getSize(sz);
      const hC = sampleTerrainHeight(mid.x, mid.z);
      const corners = [
        sampleTerrainHeight(box.min.x, box.min.z),
        sampleTerrainHeight(box.max.x, box.min.z),
        sampleTerrainHeight(box.min.x, box.max.z),
        sampleTerrainHeight(box.max.x, box.max.z),
      ];
      const hMin = Math.min(hC, ...corners);
      const hMax = Math.max(hC, ...corners);
      // Place building at center height and add a foundation skirt down to hMin - 1.5m so it never floats on slopes
      child.position.y = child.userData._preTerrainY + hC;
      const drop = (hC - hMin) + 1.5;
      if(sz.x >= 3 && sz.z >= 3 && (hMax - hMin) > 0.15){
        const skirtGeom = new THREE.BoxGeometry(sz.x * 0.995, drop, sz.z * 0.995);
        const skirtMat = new THREE.MeshStandardMaterial({ color: 0x5c5750, roughness: 0.95, metalness: 0.02 });
        const skirt = new THREE.Mesh(skirtGeom, skirtMat);
        skirt.name = `${child.name || 'Building'}_FoundationSkirt`;
        skirt.userData.rtaTerrainSkirt = true;
        skirt.position.set(mid.x, box.min.y + hC - drop * 0.5 + 0.05, mid.z);
        skirt.castShadow = true;
        skirt.receiveShadow = true;
        world.add(skirt);
      }
      count++;
    } else if(child.userData._preTerrainY !== undefined){
      child.position.y = child.userData._preTerrainY;
      delete child.userData._preTerrainY;
      count++;
    }
  }
  try{ draw(); }catch(_){}
  return count;
}

function getSeaMaskPlacement(){
  let w = Number(SEA.maskWidthM) || 0;
  let l = Number(SEA.maskLengthM) || 0;
  let cx = Number(SEA.maskOffsetX) || 0;
  let cz = Number(SEA.maskOffsetZ) || 0;
  if((w <= 0 || l <= 0) && world){
    const box = new THREE.Box3().setFromObject(world);
    if(!box.isEmpty()){
      const sz = new THREE.Vector3(), mid = new THREE.Vector3();
      box.getSize(sz); box.getCenter(mid);
      if(w <= 0) w = Math.max(100, sz.x);
      if(l <= 0) l = Math.max(100, sz.z);
      if(!Number(SEA.maskOffsetX) && !Number(SEA.maskOffsetZ)){ cx = mid.x; cz = mid.z; }
    }
  }
  if((w <= 0 || l <= 0) && seaSourceMeta && seaSourceMeta.width && seaSourceMeta.height){
    const mpp = Number(seaSourceMeta.mpp) || 1.0;
    if(w <= 0) w = seaSourceMeta.width * mpp;
    if(l <= 0) l = seaSourceMeta.height * mpp;
  }
  if(w <= 0) w = 1000;
  if(l <= 0) l = 1000;
  return { w, l, cx, cz };
}

function initSeaObjects(){
  if(!scene || !renderer) return;
  const maxAniso = renderer.capabilities?.getMaxAnisotropy?.() || 4;
  if(!seaSharedTex) seaSharedTex = createSeaTextures(THREE, { maxAnisotropy: maxAniso });
  if(!seaPlaneMat) seaPlaneMat = createSeaMaterial(THREE, SEA, seaSharedTex, { isIsland: false, worldSpanM: Math.max(100, +GROUND.width || 12000) });
  if(!seaPlaneMesh){
    const geo = createRadialSeaGeometry(THREE, 52, 112);
    seaPlaneMesh = new THREE.Mesh(geo, seaPlaneMat.material);
    seaPlaneMesh.castShadow = false;
    seaPlaneMesh.receiveShadow = true;
    seaPlaneMesh.name = 'sea_plane';
    seaPlaneMesh.renderOrder = 1;
    scene.add(seaPlaneMesh);
  }
  if(!seaIslandsContainer){
    seaIslandsContainer = new THREE.Group();
    seaIslandsContainer.name = 'sea_islands_root';
    scene.add(seaIslandsContainer);
  }
  if(seaDetection && seaDetection.pixels && !seaMaskMesh) applySeaMaskTexture();
  else if(!seaDetection && SEA.show && SEA.areaKey){
    loadAutoSeaForArea({ key: SEA.areaKey, width: SEA.areaW, height: SEA.areaH, mpp: SEA.areaMpp });
  }
  applySeaState();
  _syncSeaTerrainHeightField();
  rebuildSeaIslands();
}

function disposeGroupMeshes(grp){
  if(!grp) return;
  while(grp.children.length){
    const child = grp.children.pop();
    child.traverse?.(o => {
      if(o.geometry) o.geometry.dispose();
    });
  }
}

function getSeaIslandMaterial(presetId){
  const id = SEA_PRESETS[presetId] ? presetId : (SEA.preset || 'coastal');
  if(!seaSharedTex && renderer) seaSharedTex = createSeaTextures(THREE, { maxAnisotropy: renderer.capabilities?.getMaxAnisotropy?.() || 4 });
  if(!seaSharedTex) return null;
  if(!seaIslandMats.has(id)){
    const wrapper = createSeaMaterial(THREE, { ...SEA, preset: id }, seaSharedTex, { isIsland: true });
    seaIslandMats.set(id, wrapper);
  }
  const w = seaIslandMats.get(id);
  w.applySettings({ ...SEA, preset: id });
  return w.material;
}

function rebuildSeaIslands(){
  if(!seaIslandsContainer || !scene) return;
  disposeGroupMeshes(seaIslandsContainer);
  if(!seaIslandsPayload || !Array.isArray(seaIslandsPayload.groups) || !seaIslandsPayload.groups.length) return;
  const levelY = Number.isFinite(+SEA.level) ? +SEA.level : -0.18;
  for(const grp of seaIslandsPayload.groups){
    if(!grp || !Array.isArray(grp.islands) || !grp.islands.length) continue;
    const mat = getSeaIslandMaterial(grp.preset || SEA.preset);
    if(!mat) continue;
    const g = buildSeaIslandsGroup(THREE, {
      width: seaIslandsPayload.width,
      height: seaIslandsPayload.height,
      mpp: seaIslandsPayload.mpp,
      islands: grp.islands,
    }, mat, levelY, SEA.waveScale);
    seaIslandsContainer.add(g);
  }
  if(typeof accDirty !== 'undefined') accDirty = true;
}

function applySeaMaskTexture(){
  if(!scene || !seaSharedTex) return;
  if(seaMaskMesh){
    scene.remove(seaMaskMesh);
    seaMaskMesh.geometry?.dispose();
    seaMaskMesh = null;
  }
  if(seaMaskMat){
    seaMaskMat.dispose();
    seaMaskMat = null;
  }
  if(seaMaskAlphaTex){
    seaMaskAlphaTex.dispose();
    seaMaskAlphaTex = null;
  }
  if(!seaDetection || !seaDetection.pixels) {
    applySeaState();
    return;
  }
  seaMaskAlphaTex = createSeaMaskAlphaTexture(THREE, seaDetection);
  if(!seaMaskAlphaTex) return;
  const { w, l } = getSeaMaskPlacement();
  seaMaskMat = createSeaMaterial(THREE, SEA, seaSharedTex, { isIsland: false, alphaMap: seaMaskAlphaTex, worldSpanM: Math.max(w, l) });
  const geo = new THREE.PlaneGeometry(w, l, 128, 128).rotateX(-Math.PI / 2);
  seaMaskMesh = new THREE.Mesh(geo, seaMaskMat.material);
  seaMaskMesh.receiveShadow = true;
  seaMaskMesh.frustumCulled = false;
  seaMaskMesh.name = 'sea_mask_plane';
  seaMaskMesh.renderOrder = 2;
  scene.add(seaMaskMesh);
  syncPatchFlatSeaCutout();
  applySeaState();
}

function smoothBinarySeaMask(mask, w, h, radius = 2){
  let src = new Float32Array(w * h);
  for(let i = 0; i < w * h; i++) src[i] = mask[i] > 127 ? 1.0 : 0.0;
  const tmp = new Float32Array(w * h);
  for(let pass = 0; pass < 2; pass++){
    // Horizontal pass
    for(let y = 0; y < h; y++){
      const row = y * w;
      for(let x = 0; x < w; x++){
        let sum = 0, cnt = 0;
        const x0 = Math.max(0, x - radius), x1 = Math.min(w - 1, x + radius);
        for(let k = x0; k <= x1; k++){ sum += src[row + k]; cnt++; }
        tmp[row + x] = sum / cnt;
      }
    }
    // Vertical pass
    for(let y = 0; y < h; y++){
      const y0 = Math.max(0, y - radius), y1 = Math.min(h - 1, y + radius);
      const cnt = y1 - y0 + 1;
      for(let x = 0; x < w; x++){
        let sum = 0;
        for(let k = y0; k <= y1; k++) sum += tmp[k * w + x];
        src[y * w + x] = sum / cnt;
      }
    }
  }
  const out = new Uint8Array(w * h);
  for(let i = 0; i < w * h; i++){
    // Smooth S-curve around 0.5 for crisp yet anti-aliased coastline
    const t = Math.max(0, Math.min(1, (src[i] - 0.30) / 0.40));
    out[i] = Math.round((t * t * (3 - 2 * t)) * 255);
  }
  return out;
}

function syncPatchFlatSeaCutout(){
  if(!PATCHES || !PATCHES.flatMat) return;
  if(PATCHES.flatAlphaTex){
    PATCHES.flatAlphaTex.dispose();
    PATCHES.flatAlphaTex = null;
  }
  const terrainActive = !!(TERRAIN_3D.mesh && TERRAIN_3D.visible && TERRAIN_3D.grid);
  if(terrainActive && PATCHES.roadMaskTex){
    // Fast opaque alphaTest road-only cutout: eliminates pale-cream flat ground patches & full-screen transparent overdraw
    PATCHES.flatMat.alphaMap = PATCHES.roadMaskTex;
    PATCHES.flatMat.alphaTest = 0.35;
    PATCHES.flatMat.transparent = false;
    PATCHES.flatMat.depthWrite = true;
    PATCHES.flatMat.needsUpdate = true;
    return;
  }
  PATCHES.flatMat.depthWrite = true;
  PATCHES.flatMat.transparent = false;
  if(SEA.show && seaDetection && seaDetection.mask && seaDetection.width && seaDetection.height && seaDetection.pixels > 0){
    const { width, height, mask } = seaDetection;
    const smooth = smoothBinarySeaMask(mask, width, height, 2);
    const rgba = new Uint8Array(width * height * 4);
    for(let i = 0, p = 0; i < width * height; i++, p += 4){
      // Inverted smooth alpha: 0 where sea is, 255 where land is
      const v = 255 - smooth[i];
      rgba[p] = v; rgba[p + 1] = v; rgba[p + 2] = v; rgba[p + 3] = 255;
    }
    const tex = new THREE.DataTexture(rgba, width, height, THREE.RGBAFormat);
    tex.colorSpace = THREE.NoColorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.flipY = true;
    tex.needsUpdate = true;
    PATCHES.flatAlphaTex = tex;
    PATCHES.flatMat.alphaMap = tex;
    PATCHES.flatMat.alphaTest = 0.45;
    PATCHES.flatMat.transparent = false;
  } else {
    PATCHES.flatMat.alphaMap = null;
    PATCHES.flatMat.alphaTest = 0;
  }
  PATCHES.flatMat.needsUpdate = true;
}

function applySeaState(){
  const levelY = Number.isFinite(+SEA.level) ? +SEA.level : -0.18;
  const spanW = Math.max(50, +GROUND.width || 12000);
  const spanL = Math.max(50, +GROUND.length || 12000);
  const showMask = !!SEA.show && !!seaMaskMesh && (SEA.mode === 'mask' || SEA.mode === 'both');
  // Never let the sea vanish silently if Show sea is ON in 'mask' mode before the mask mesh is ready
  const showBase = !!SEA.show && (SEA.mode === 'plane' || SEA.mode === 'both' || (SEA.mode === 'mask' && !seaMaskMesh));

  // Keep the background ground disc safely below the deepest 3D Gerstner wave trough
  // so dark/olive ground NEVER pokes through wave troughs causing camouflage z-fighting
  if(typeof ground !== 'undefined' && ground){
    const baseGroundY = Number.isFinite(+GROUND.y) ? +GROUND.y : -0.3;
    if(showBase || showMask){
      const swell = SEA.waves3d !== false ? Math.max(0, Number(SEA.waveSwell3d ?? 0.75)) : 0;
      const safeY = Math.min(baseGroundY, levelY - (swell * 1.5 + 0.65));
      ground.position.y = safeY;
    } else {
      ground.position.y = baseGroundY;
    }
  }
  syncPatchFlatSeaCutout();

  if(seaPlaneMat) seaPlaneMat.applySettings(SEA, Math.max(spanW, spanL));
  if(seaPlaneMesh){
    seaPlaneMesh.visible = showBase;
    seaPlaneMesh.position.set(+GROUND.x || 0, levelY, +GROUND.z || 0);
    seaPlaneMesh.scale.set(spanW, 1, spanL);
  }
  if(seaMaskMat && seaMaskMesh){
    const { w, l, cx, cz } = getSeaMaskPlacement();
    seaMaskMat.applySettings(SEA, Math.max(w, l));
    seaMaskMesh.visible = showMask;
    seaMaskMesh.position.set(cx, levelY + (showBase ? 0.012 : 0), cz);
    const p = seaMaskMesh.geometry?.parameters;
    if(p && p.width && p.height){
      seaMaskMesh.scale.set(w / p.width, 1, l / p.height);
    }
  }
  for(const [id, wrapper] of seaIslandMats){
    wrapper.applySettings({ ...SEA, preset: id });
  }
  if(seaIslandsContainer){
    seaIslandsContainer.traverse(o => {
      if(o.isMesh && o.userData?.sea_island_id != null){
        o.position.y = levelY + 0.02;
      }
    });
  }
  if(typeof accDirty !== 'undefined') accDirty = true;
}

function animateSea(nowMs){
  if(!seaSharedTex || !SEA.animate) return;
  const hasVisibleSea = (seaPlaneMesh && seaPlaneMesh.visible)
    || (seaMaskMesh && seaMaskMesh.visible)
    || (seaIslandsContainer && seaIslandsContainer.children.length > 0);
  if(!hasVisibleSea) return;
  seaPlaneMat?.animate?.(nowMs, SEA);
  seaMaskMat?.animate?.(nowMs, SEA);
  seaIslandMats.forEach(w => w?.animate?.(nowMs, SEA));
}

// the Look panel's Lens: the camera's focal length on a 35 mm frame (0: the 45 degree view it
// always had, about 25 mm)
function applyLens(){
  if(!camera) return;
  if(!camera.isOrthographicCamera){
    if(DOF.lens) camera.setFocalLength(DOF.lens); else camera.fov = linkedFov||45;
  }
  camera.updateProjectionMatrix();
}

function resize(){
  if(CAPTURE.busy) return;                                             // a 4K still or a video holds its own size
  const w = host.clientWidth, h = host.clientHeight;
  if(!renderer || !w || !h) return;
  const now = renderer.getSize(new THREE.Vector2());
  if(now.x === w && now.y === h) return;                               // the same size: nothing to do
  renderer.setSize(w, h);
  composer.setSize(w, h);
  camera.aspect = w / h;
  applyLens();                                                         // the same lens at the new shape
  if(photo && photo.on) stopPhoto('The view changed size: back to the live view.');
}

function frame(c, r){
  // looking at the middle from the south-east, the whole place in view
  centre.copy(c); radius = r;
  if(camera.isOrthographicCamera){
    const dir = camera.position.clone().sub(controls.target);
    if(dir.lengthSq() < 1e-6) dir.set(0, 1, 1e-4);
    dir.normalize();
    const halfH = Math.max(1.5, r * 1.15);
    camera._ortho.halfH = halfH;
    const dist = Math.max(8, Math.min(2000, halfH / Math.tan(THREE.MathUtils.degToRad((camera.fov || 45) * 0.5))));
    controls.target.copy(c);
    camera.position.copy(c).addScaledVector(dir, dist);
    camera.updateProjectionMatrix();
    controls.update();
    return;
  }
  camera.position.set(c.x + 0.55 * r, Math.max(0.6 * r, 30), c.z + 0.85 * r);
  controls.target.copy(c);
  controls.maxDistance = Math.max(controls.maxDistance || 0, 4000, 4 * r);
  if(camera.far < controls.maxDistance * 2.5){
    camera.far = Math.min(250000, Math.max(40000, controls.maxDistance * 2.5));
    camera.updateProjectionMatrix();
  }
  controls.update();
}

// ----------------------------------------------------------------- navigation
// The wheel zooms towards the point under the mouse, a share of the way each notch,
// so it never stalls short of something (the controls' own zoom closes in on one
// fixed point by ever smaller steps, and that point can be far from where you
// look). Grabbing the view puts the point it turns round on the ground in the
// middle of the view: orbiting turns round what you look at, and panning keeps pace
// with that ground. W A S D or the arrows walk, Q and E go down and up, Shift is
// faster; a double click brings that spot to the middle
const STREET_Y = 0;                                  // the streets' level, to aim at
const ZOOM_STEP = 0.18;                              // how much closer one wheel notch gets
const EYE_M = 1.6;                                   // the lowest the wheel brings the camera: eye height
const aim = new THREE.Raycaster(), aimNdc = new THREE.Vector2();
const keys = new Set();
let walkedAt = 0;

function onGround(r, y = STREET_Y){
  if(Math.abs(r.direction.y) < 1e-6) return null;
  const t = (y - r.origin.y) / r.direction.y;
  return t > 0 ? r.origin.clone().addScaledVector(r.direction, t) : null;
}

function rayAt(clientX, clientY){
  camera.updateMatrixWorld();                                          // as it is now, not as last drawn
  const b = renderer.domElement.getBoundingClientRect();
  aimNdc.set(((clientX - b.left) / b.width) * 2 - 1, -((clientY - b.top) / b.height) * 2 + 1);
  aim.setFromCamera(aimNdc, camera);
  return aim.ray;
}

// the pivot moved along the line of sight onto the ground: the view does not move,
// only the point it turns round (and pans by)
function centrePivot(){
  if(camera.isOrthographicCamera) return;
  camera.updateMatrixWorld();
  const dir = camera.getWorldDirection(new THREE.Vector3());
  const sel = selectionPivot(dir);                                    // looking at the selected object: round it
  if(sel){ controls.target.copy(sel); return; }
  const p = onGround(new THREE.Ray(camera.position.clone(), dir));
  const far = Math.max(60, Math.min(radius * 1.5, 3 * Math.max(camera.position.y - STREET_Y, 20)));
  const d = THREE.MathUtils.clamp(p ? camera.position.distanceTo(p) : far, 1, far);
  controls.target.copy(camera.position).addScaledVector(dir, d);
}

function onWheel(e){
  e.preventDefault();
  if(!renderer || floorView?.walk) return;
  if(photo && photo.on) stopPhoto('The camera moved: back to the live view.');
  const dy = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1);
  const notches = THREE.MathUtils.clamp(-dy / 100, -4, 4);              // wheel up (forward): closer
  if(!notches) return;
  let k = Math.pow(1 - ZOOM_STEP, notches);                         // under 1 closer, over 1 further
  if(camera.isOrthographicCamera && camera._ortho?.active){
    camera.updateMatrixWorld();
    const b = renderer.domElement.getBoundingClientRect();
    const ndcX = ((e.clientX - b.left) / Math.max(1, b.width)) * 2 - 1;
    const ndcY = -((e.clientY - b.top) / Math.max(1, b.height)) * 2 + 1;
    const oldHalfH = camera._ortho.halfH || 25;
    const newHalfH = THREE.MathUtils.clamp(oldHalfH * k, 0.25, 5000);
    const asp = Math.max(0.1, camera.aspect || 1);
    const camRight = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).normalize();
    const camUp = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1).normalize();
    const shift = new THREE.Vector3()
      .addScaledVector(camRight, ndcX * (oldHalfH - newHalfH) * asp)
      .addScaledVector(camUp, ndcY * (oldHalfH - newHalfH));
    controls.target.add(shift);
    camera.position.add(shift);
    // Keep camera distance proportional to ortho frustum so TransformControls rotation speed stays smooth
    const viewDir = camera.position.clone().sub(controls.target);
    if(viewDir.lengthSq() > 1e-6){
      const idealDist = Math.max(8, Math.min(2000, newHalfH / Math.tan(THREE.MathUtils.degToRad((camera.fov || 45) * 0.5))));
      camera.position.copy(controls.target).addScaledVector(viewDir.normalize(), idealDist);
    }
    camera._ortho.halfH = newHalfH;
    camera.updateProjectionMatrix();
    controls.update();
    return;
  }
  const r = rayAt(e.clientX, e.clientY);
  const sel = selectionZoomAim(e, r);                                 // something selected and in view: to it
  if(sel){ zoomAtSelection(sel, k); return; }
  // towards the ground under the mouse, or a point straight ahead of it (over the sky)
  const p = onGround(r) || r.origin.clone().addScaledVector(r.direction, camera.position.distanceTo(controls.target));
  const h = camera.position.y - STREET_Y;
  if(k > 1) k = Math.min(k, controls.maxDistance / Math.max(camera.position.distanceTo(controls.target), 1e-6));
  else if(h * k < EYE_M){
    // down at eye height: no lower, but on along the street towards the point instead
    const kh = Math.min(1, EYE_M / Math.max(h, 1e-6));
    if(kh < 1){ camera.position.sub(p).multiplyScalar(kh).add(p); controls.target.sub(p).multiplyScalar(kh).add(p); }
    // a stride towards the point (or straight on), at least a metre and a half a notch
    const ahead = new THREE.Vector3(p.x - camera.position.x, 0, p.z - camera.position.z);
    if(ahead.lengthSq() < 0.01) ahead.copy(camera.getWorldDirection(new THREE.Vector3())).setY(0);
    if(ahead.lengthSq() > 1e-8){
      ahead.setLength(Math.max(ahead.length(), 8) * (1 - k));
      camera.position.add(ahead); controls.target.add(ahead);
    }
    camera.position.y = Math.max(camera.position.y, STREET_Y + EYE_M);
    controls.update();
    return;
  }
  // scaled round p: the point under the mouse stays under it, the direction of view stays
  camera.position.sub(p).multiplyScalar(k).add(p);
  controls.target.sub(p).multiplyScalar(k).add(p);
  controls.update();
}

function onDoubleClick(e){
  if(floorView?.walk) return;
  if(openEditorAt(e)) return;
  const p = onGround(rayAt(e.clientX, e.clientY));
  if(!p) return;
  if(photo && photo.on) stopPhoto('The camera moved: back to the live view.');
  const move = p.clone().sub(controls.target);
  camera.position.add(move); controls.target.add(move);
  controls.update();
}

// a double click on an object of the scene's layers opens its object editor (the clicks have selected
// it); anywhere else the view moves there as before
function openEditorAt(e){
  const sceneDoc = activeSceneDoc();
  if(!sceneDoc || !world || !importedSceneUI?.openEditorForSelected || sceneTransformControls?.dragging || (sceneTransformControls && sceneTransformControls.axis !== null)) return false;
  const r = renderer.domElement.getBoundingClientRect(), ray = new THREE.Raycaster();
  ray.setFromCamera({x: (e.clientX - r.left) / r.width * 2 - 1, y: -(e.clientY - r.top) / r.height * 2 + 1}, camera);
  const isRuntime = o => { for(let c = o; c; c = c.parent) if(c.userData?.rta_runtime) return true; return false; };
  const ownerOf = o => { while(o && !o.userData?.road_object) o = o.parent; return o; };
  const layerIds = new Set((sceneDoc.layers || []).map(l => l.id));
  const hit = ray.intersectObject(world, true).filter(h => h.object?.isMesh && isNodeVisibleInScene(h.object) && !isRuntime(h.object))
    .find(h => layerIds.has(ownerOf(h.object)?.userData.road_object.copy_id)) || null;
  const node = hit ? ownerOf(hit.object) : ownerOf(gpuPickLayerAt(e.clientX, e.clientY, layerIds));
  const cid = node?.userData?.road_object?.copy_id;
  if(cid == null || !layerIds.has(cid)) return false;
  const plant = plants?.pick?.(ray.ray);
  if(plant && (!hit || plant.distance < hit.distance)) return false;     // a plant in front of it
  importedSceneUI.select(cid, false);
  return importedSceneUI.openEditorForSelected('edit') !== false;
}

const WALK_KEYS = ['w', 'a', 's', 'd', 'q', 'e', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'];
addEventListener('keydown', e => {
  if(!visible || !renderer || e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target;
  if(t && (t.isContentEditable || /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(t.tagName))) return;
  const k = e.key.toLowerCase();
  if(k === 'shift'){ keys.add('shift'); return; }
  if(WALK_KEYS.includes(k)){ keys.add(k); e.preventDefault(); }
  if(k === 'b' && BAKE.list.length && !e.repeat){ BAKE.on = !BAKE.on; applyBake(); }   // compare baked and live
});
addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());
document.addEventListener('visibilitychange',()=>{keys.clear();trafficAt=0;if(!document.hidden&&visible&&!running&&!webglLost){running=true;requestAnimationFrame(loop);}});

// a step of walking, at a pace that suits the height: slow in the street, fast from above
function walk(){
  const now = performance.now(), dt = Math.min(0.1, (now - (walkedAt || now)) / 1000);
  walkedAt = now;
  floorGlow(now, dt);
  // floor view: interior objects above the cut floor are hidden
  if(world)cutInterior(THREE,world,floorView&&!floorView.walk&&floorView.floor?new THREE.Vector3(0,floorView.floor.elevation_m+floorView.floor.height_m,0).applyMatrix4(floorView.group.matrixWorld).y:null);
  if(walkSim?.on){ walkSim.step(dt); return; }
  if(floorView?.walk){ walkUnit(dt); return; }
  if(![...keys].some(k => k !== 'shift')) return;
  if(photo && photo.on) stopPhoto('The camera moved: back to the live view.');
  const fwd = camera.getWorldDirection(new THREE.Vector3()).setY(0);
  if(fwd.lengthSq() < 1e-6) fwd.copy(new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion)).setY(0);   // looking straight down
  fwd.normalize();
  const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
  const speed = THREE.MathUtils.clamp((camera.position.y - STREET_Y) * 1.2, 4, 600) * (keys.has('shift') ? 4 : 1);
  const m = new THREE.Vector3();
  if(keys.has('w') || keys.has('arrowup')) m.add(fwd);
  if(keys.has('s') || keys.has('arrowdown')) m.sub(fwd);
  if(keys.has('d') || keys.has('arrowright')) m.add(right);
  if(keys.has('a') || keys.has('arrowleft')) m.sub(right);
  if(m.lengthSq()) m.normalize().multiplyScalar(speed * dt);
  if(keys.has('e')) m.y += 0.6 * speed * dt;
  if(keys.has('q')) m.y -= 0.6 * speed * dt;
  if(camera.position.y + m.y < STREET_Y + 0.6) m.y = STREET_Y + 0.6 - camera.position.y;   // never into the street (Q goes below eye height)
  camera.position.add(m); controls.target.add(m);
}

// ----------------------------------------------------------------- times of day
function sunDir(t){
  const e = THREE.MathUtils.degToRad(t.elev), a = THREE.MathUtils.degToRad(t.hdri ? t.azim : physicalSkyPose(t,SKY).azimuth);
  return new THREE.Vector3(Math.cos(e) * Math.sin(a), Math.sin(e), -Math.cos(e) * Math.cos(a));
}

function nightSky(){
  // the blue hour: a deep blue sky, lighter towards the horizon (web-lighting.js, the same in the viewer)
  if(nightTex) return nightTex;
  nightTex = new THREE.CanvasTexture(blueHourCanvas(2048, 1024));
  nightTex.mapping = THREE.EquirectangularReflectionMapping;
  nightTex.colorSpace = THREE.SRGBColorSpace;
  return nightTex;
}

function starField(){
  // stars as points: sharp at any size of the view, the brighter ones fewer
  if(stars) return stars;
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const n = 2400, pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  for(let i = 0; i < n; i++){
    const y = Math.pow(rnd(), 0.7) * 0.98 + 0.02, a = rnd() * Math.PI * 2, r = Math.sqrt(1 - y * y);
    pos.set([Math.cos(a) * r * 5000, y * 5000, Math.sin(a) * r * 5000], i * 3);
    const b = 0.25 + 0.75 * Math.pow(rnd(), 4);
    col.set([b, b * (0.93 + 0.07 * rnd()), b * (0.85 + 0.15 * rnd())], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  stars = new THREE.Points(geo, new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, fog: false,
    depthWrite: false, toneMapped: false }));
  stars.name = 'stars';
  stars.frustumCulled = false;
  return stars;
}

// Blender's sky for a time of day, worked out once (a second or two, off the page
// in a worker where the browser allows) and kept
const skyCache = new Map();
let skyWorker, skyJobs = new Map(), skyJob = 0;
function skyFor(t){
  const key = t.elev + '/' + t.azim;
  if(skyCache.has(key)) return skyCache.get(key);
  const args = { elevation: THREE.MathUtils.degToRad(t.elev), azimuth: THREE.MathUtils.degToRad(t.azim),
                 width: 1024, height: 512, discScale: 1e-3 };
  const job = new Promise(resolve => {
    try{
      if(skyWorker === undefined){
        skyWorker = new Worker(new URL('./sky_worker.js', import.meta.url), { type: 'module' });
        skyWorker.onmessage = e => { const done = skyJobs.get(e.data.id); skyJobs.delete(e.data.id); if(done) done(e.data); };
        skyWorker.onerror = () => { skyWorker = null; for(const [, done] of skyJobs) done(null); skyJobs.clear(); };
      }
      if(!skyWorker) throw new Error('no worker');
      const id = ++skyJob;
      skyJobs.set(id, resolve);
      skyWorker.postMessage({ id, ...args });
    }catch(e){ resolve(null); }
  }).then(d => d || buildSkyMaps(args))                               // no worker: here, on the page
    .then(d => {
      const tex = data => {
        const x = new THREE.DataTexture(data, d.width, d.height, THREE.RGBAFormat, THREE.HalfFloatType);
        x.mapping = THREE.EquirectangularReflectionMapping;
        x.colorSpace = THREE.LinearSRGBColorSpace;
        x.magFilter = x.minFilter = THREE.LinearFilter;
        x.generateMipmaps = false;
        x.needsUpdate = true;
        return x;
      };
      const plain = tex(d.plain);
      const Y = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
      return { plain, disc: tex(d.disc), env: pmrem.fromEquirectangular(plain),
               horizon: new THREE.Color().setRGB(d.horizon[0], d.horizon[1], d.horizon[2], THREE.LinearSRGBColorSpace),
               sunColor: new THREE.Color().setRGB(d.sun.color[0], d.sun.color[1], d.sun.color[2], THREE.LinearSRGBColorSpace),
               sunIrradiance: d.sun.irradiance,
               // the light on a level surface: the sun at its height, and the sky
               level: d.sun.irradiance * Math.max(Math.sin(args.elevation), 0) + Y(d.skyIrradiance) };
    });
  skyCache.set(key, job);
  return job;
}
let skiesPrewarmed = false;
function prewarmPhysicalSkies(){
  if(skiesPrewarmed || !pmrem) return;
  skiesPrewarmed = true;
  const order = ['day', 'golden', 'dawn'];
  let idx = 0;
  const next = () => {
    if(idx >= order.length){ try{ ensureNightEnv(); prewarmLampShaders(); }catch(_){} return; }
    const t = TIMES[order[idx++]];
    if(t?.sky) skyFor(t).then(() => setTimeout(next, 120)).catch(() => setTimeout(next, 120));
    else setTimeout(next, 120);
  };
  setTimeout(next, 500);
}
let nightEnvCache = null;
// the night sky's light from all round (PMREM): made once, ahead of time by the warm-up below
function ensureNightEnv(){
  if(!nightEnvCache && pmrem){ envScene.background = nightSky(); nightEnvCache = pmrem.fromScene(envScene, 0, 1, 10000); }
  return nightEnvCache;
}
// The street lamps' spotlights are hidden by day (no cost in the day's shading); showing or hiding
// them changes the scene's number of lights, and three.js then builds every material's shader again
// (the freeze when switching between day and night or dawn). The other state's shaders are built
// ahead in the background, for the picture the view draws into (the composer's): by day with the
// lamps shown for that moment only, at night or dawn with them hidden for that moment only (else the
// first click on Day after starting at night froze). The shaders are kept per material. Done again
// whenever new shaders appear (objects, plants or a scene loaded after the lamps).
let lampShadersWarm = null, lampWarmPrograms = { on: -1, off: -1 };
function prewarmLampShaders(){
  if(!lamps || !renderer?.compileAsync) return;
  const programs = () => renderer.info?.programs?.length ?? 0;
  const lit = lamps.pool.some(s => s.visible), other = lit ? 'off' : 'on';   // build the state not shown now
  if(lampShadersWarm !== lamps){ lampShadersWarm = lamps; lampWarmPrograms = { on: -1, off: -1 }; }
  if(lampWarmPrograms[other] === programs()) return;
  const keep = renderer.getRenderTarget(), was = lamps.pool.map(s => s.visible);
  lamps.pool.forEach(s => s.visible = !lit);
  try{ if(composer?.readBuffer) renderer.setRenderTarget(composer.readBuffer); renderer.compileAsync(scene, camera).catch(() => {}); }
  catch(_){}
  finally{ lamps.pool.forEach((s, i) => s.visible = was[i]); renderer.setRenderTarget(keep); lampWarmPrograms[other] = programs(); }
}

function horizon(){
  // Fast night horizon color without 8x synchronous readRenderTargetPixels GPU stalls
  return new THREE.Color(TIMES.night.fog[0]);
}

// the windows' warm light: on at night, softer at dawn, off by day, with the Light panel's lamps
function windowGlow(root = world){ if(root){ parallaxMaps?.restore(root); setWindowGlow(THREE, root, (TIMES[time]?.lamps || 0) * LIGHT.lamps); } }
function setTime(name, render = true){
  if(photo && photo.on) stopPhoto();
  time = name;
  windowGlow();
  showCelestialLabels();
  const t = TIMES[name], token = ++skyToken;
  document.querySelectorAll('[data-time3d]').forEach(b => b.setAttribute('aria-pressed', b.dataset.time3d === name ? 'true' : 'false'));
  ground.material.color.set(GROUND.colour || t.ground);
  const st = starField();
  if(t.sky) scene.remove(st); else scene.add(st);
  if(name === 'golden'){
    hemi.color.setHex(0xffd6a0);
    hemi.groundColor.setHex(0x6b5642);
    hemi.intensity = 0.36;
  } else {
    hemi.color.setHex(0xc8dcff);
    hemi.groundColor.setHex(0x3a3e38);
    hemi.intensity = t.sky ? 0 : 0.06;
  }
  if(name === 'night' && LIGHT.lamps <= 0){ LIGHT.lamps = 1; showLight(); saveLight(); }
  if(lamps) lampLevel(t.lamps);
  applyBake();                                                        // this time's bake, if there is one
  if(render){ poolAt = null; assignPool(); }
  prewarmPhysicalSkies();
  if(t.hdri && hdri){
    // an HDRI sky: its picture, its light from all round, its sun, turned and as strong as set
    const h = hdri, s = h.scale * Math.pow(2, SKY.strength), r = THREE.MathUtils.degToRad(SKY.rotation);
    skyNow = { plain: h.env, disc: h.bg.texture };                     // the photo and the bake trace these
    scene.background = h.bg.texture; scene.backgroundIntensity = s;
    scene.environment = h.pmrem.texture; scene.environmentIntensity = s;
    scene.backgroundRotation.set(0, r, 0); scene.environmentRotation.set(0, r, 0);
    const y = h.sun.Y || 1;
    sun.color.setRGB(h.sun.rgb[0] / y, h.sun.rgb[1] / y, h.sun.rgb[2] / y, THREE.LinearSRGBColorSpace);
    sunBase = t.elev > -1 ? h.sun.Y * s : 0;                            // a sun under the horizon gives no light
    sun.intensity = sunBase * LIGHT.sun;
    // exposed as the time of day it stands for (Strength then brightens or darkens it)
    const kind = SKY_KINDS[h.kind] || SKY_KINDS.day;
    const rawLevel=Number(h.level)*Number(h.scale);
    const rawExposure=kind.exposure||(Number.isFinite(rawLevel)&&rawLevel>1e-4?kind.bias*Math.PI/rawLevel:1.0);
    const exposure=THREE.MathUtils.clamp(Number.isFinite(rawExposure)?rawExposure:1.0,0.002,4.0);
    renderer.toneMappingExposure = exposure;
    const skyGain = Math.pow(2, SKY.strength);
    const hdriHz = new THREE.Color().setRGB(h.horizon[0] * s, h.horizon[1] * s, h.horizon[2] * s, THREE.LinearSRGBColorSpace);
    const hdriHasHz = (h.horizon[0] + h.horizon[1] + h.horizon[2]) > 1e-4;
    setWeatherBaseFog(new THREE.Fog(safeSceneFogColor(hdriHz, hdriHasHz ? null : (t.fog[0] || 0xb8c8d8), exposure, 0.64, skyGain), 2800, 24000), exposure, hdriHasHz ? hdriHz.clone().multiplyScalar(exposure) : (t.fog[0] || 0x8eaec4));
    setBloom(t, exposure);
    msg.textContent = '';
    return;
  }
  scene.backgroundRotation.set(0, 0, 0); scene.environmentRotation.set(0, 0, 0);
  if(!t.sky){
    // night: the moon, and the night sky's light from all round (cached PMREM)
    skyNow = null;
    ensureNightEnv();
    scene.environment = nightEnvCache.texture;
    scene.environmentIntensity = t.env * physicalSkyPose(t,SKY).gain;
    scene.background = nightSky();
    scene.backgroundIntensity=physicalSkyPose(t,SKY).gain;
    scene.backgroundRotation.y=scene.environmentRotation.y=physicalSkyPose(t,SKY).rotation;
    sun.color.set(t.color);
    sunBase = t.sun * physicalSkyPose(t,SKY).gain;
    sun.intensity = sunBase * LIGHT.sun;
    const exposure=THREE.MathUtils.clamp(Number.isFinite(Number(t.exposure))?Number(t.exposure):1.0,0.002,4.0);
    renderer.toneMappingExposure=exposure;
    setWeatherBaseFog(new THREE.Fog(horizon(), 1800, 16000), t.exposure, TIMES.night.fog[0]);
    setBloom(t,exposure);
    return;
  }
  // dawn and day: Blender's sky, worked out the first time
  const job = skyFor(t);
  let ready = false;
  job.then(sk => {
    ready = true;
    if(token !== skyToken) return;                                      // another time was chosen meanwhile
    skyNow = sk;
    const physGain = physicalSkyPose(t,SKY).gain;
    scene.background = sk.disc;
    scene.backgroundIntensity = physGain;
    scene.backgroundRotation.y=scene.environmentRotation.y=physicalSkyPose(t,SKY).rotation;
    scene.environment = sk.env.texture;
    scene.environmentIntensity = t.env * physGain;
    // the haze takes the sky's own colour at the horizon, so the land fades into it
    sun.color.copy(sk.sunColor);
    sunBase = sk.sunIrradiance * physGain;
    sun.intensity = sunBase * LIGHT.sun;
    // exposed like a camera for the light falling on a level surface: a grey card shows
    // mid grey; bias makes the time brighter or darker than that
    const exposure = t.bias * Math.PI / Math.max(sk.level, 1e-6);
    renderer.toneMappingExposure = exposure;
    setWeatherBaseFog(new THREE.Fog(safeSceneFogColor(sk.horizon, t.fog[0], exposure, 0.64, physGain), 2800, 24000), exposure, t.fog[0]);
    setBloom(t, exposure);
    msg.textContent = '';
    if(photo && photo.on) stopPhoto();
  });
  setTimeout(() => { if(!ready && token === skyToken) msg.textContent = 'Working out the sky…'; }, 150);
}

function setBloom(t, exposure){
  // the glow starts from a brightness on screen: in the scene's own units, that over the exposure
  // (the look's included); the look's Glow scales its strength
  bloomFrom = [t, exposure];
  bloom.strength = t.bloom[0] * look.settings.glow; bloom.radius = t.bloom[1];
  bloom.threshold = t.bloom[2] / look.exposureOf(exposure);
}

// the sun's shadow covers what is in view: a small area close up (sharp
// shadows), the whole place from far away
function fitShadow(){
  const t = TIMES[time], d = sunDir(t);
  const dist = camera.position.distanceTo(controls.target);
  const terrainCasts = !!(TERRAIN_3D.mesh?.visible && TERRAIN_3D.mesh?.castShadow);
  const terrainSpan = Math.max(Number(TERRAIN_3D.grid?.widthM)||0, Number(TERRAIN_3D.grid?.depthM)||0);
  const shadowCap = terrainCasts ? Math.max(radius*1.2,60,Math.min(3400,terrainSpan)) : Math.max(radius*1.2,60);
  const r = THREE.MathUtils.clamp(dist * 0.9, 40, shadowCap);
  const sc = sun.shadow.camera;
  const texel = 2 * r / sun.shadow.mapSize.x;
  // whole shadow-map texels, so shadows do not shimmer as the view moves
  const tgt = controls.target.clone();
  tgt.x = Math.round(tgt.x / texel) * texel; tgt.z = Math.round(tgt.z / texel) * texel;
  sun.target.position.copy(tgt);
  sun.position.copy(tgt).addScaledVector(d, r * 3);
  sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r;
  sc.near = 1; sc.far = r * 6;
  sc.updateProjectionMatrix();
  // Offsets follow the shadow texel, so ground surfaces do not shadow themselves (shadow acne).
  const bias = shadowBias(texel, sc.far - sc.near, shadowBiasScaleFor(LUMEN)); sun.shadow.normalBias = bias.normalBias; sun.shadow.bias = bias.bias;
  if(sunCascades){
    // New or reloaded materials (and replaced shader hooks) are picked up a few times a second.
    if(++cascadeFrame % 30 === 0){ sunCascades.patchScene(); if(performance.now() - lastInput > 1500) prewarmLampShaders(); }   // lamp shaders: only while the view is left alone
    // While the view moves, one cascade a frame takes its new fit (with room to spare); at rest all of them.
    // While the view moves, a cascade whose last fit still covers its slice keeps its picture (redrawn only when the view leaves it);
    // with Faster while moving also at most one new fit a frame. At rest all of them take a fresh, tight fit.
    const moveFit = viewMoving && !CAPTURE.busy && !webExporting && !(photo && photo.on);
    if(!PROBE.skip.shadow) sunCascades.update(moveFit ? (VIEW.dynRes !== false ? { budget: 1, margin: 1.15, reuse: true } : { margin: 1.1, reuse: true }) : undefined);
    // Moving cars and people: their shadows move every frame.
    if(trafficPanel?.traffic?.settings?.enabled && !PROBE.skip.shadow) sunCascades.redrawAll();
  }
}

// ----------------------------------------------------------------- HDRI skies
// Instead of the physical sky, a photographed sky (an HDRI): the ones that come with the
// program (ui/skies, CC0 from Poly Haven) or your own (.hdr, .exr, or a .jpg or .png
// panorama). What the camera sees is the sharp picture (4k), its light the HDR: the sun
// in it is found (the brightest spot, less the sky round it) and becomes the sun's light
// with its shadows, the rest lights the scene from all round. HDR pictures do not say how
// bright they really are, so each kind of sky is brought to the light of the time of day
// it stands for (a clear day, dusk), and night skies kept dim under the street lamps.
// Rotation turns the sky (and its sun) round; Strength makes it brighter or darker.
const SKY_KINDS = {
  day:      { label: 'Day', level: 139.7, bias: 0.9, lamps: 0, bloom: TIMES.day.bloom, fog: TIMES.day.fog[1], ground: TIMES.day.ground },
  overcast: { label: 'Overcast', level: 45, bias: 0.5, lamps: 0, bloom: [0.1, 0.4, 6.0], fog: 0.0005, ground: 0x56604a },
  sunset:   { label: 'Sunset or dawn', level: 8.28, bias: 0.4, lamps: 0.6, bloom: TIMES.dawn.bloom, fog: TIMES.dawn.fog[1], ground: TIMES.dawn.ground },
  night:    { label: 'Night', skyY: 0.02, exposure: 0.9, lamps: 1, bloom: TIMES.night.bloom, fog: TIMES.night.fog[1], ground: TIMES.night.ground },
};
// the sky in use ('physical': Blender's, by the time of day), how far it is turned and how strong
const SKY = { id: 'physical', rotation: 0, strength: 0 };
try{ Object.assign(SKY, JSON.parse(localStorage.getItem('rta.view3d.sky') || '{}')); }catch(e){}
const saveSky = () => { try{ localStorage.setItem('rta.view3d.sky', JSON.stringify(SKY)); }catch(e){} };
let skyList = [], hdri = null, hdriLoading = null, skyQuad = null;
const webSkySelection = new Set();
let webSkiesTouched = false;
function showWebSkyChoices(){
  const box = $('#webSkyChoices'); if(!box) return;
  if(!webSkiesTouched){webSkySelection.clear();if(SKY.id !== 'physical')webSkySelection.add(SKY.id);}
  const available = new Set(skyList.map(e=>e.id));
  for(const id of webSkySelection)if(!available.has(id))webSkySelection.delete(id);
  box.replaceChildren();
  for(const entry of skyList){
    const label=document.createElement('label');label.style.cssText='display:flex;align-items:center;gap:8px;cursor:pointer';
    const input=document.createElement('input');input.type='checkbox';input.checked=webSkySelection.has(entry.id);input.dataset.webSky=entry.id;
    input.onchange=()=>{webSkiesTouched=true;if(input.checked)webSkySelection.add(entry.id);else webSkySelection.delete(entry.id);};
    label.append(input,document.createTextNode(entry.name+(entry.builtin?'':' (imported)')));box.append(label);
  }
}
$('#webSkiesAll').onclick=()=>{webSkiesTouched=true;skyList.forEach(e=>webSkySelection.add(e.id));showWebSkyChoices();};
$('#webSkiesNone').onclick=()=>{webSkiesTouched=true;webSkySelection.clear();showWebSkyChoices();};

// a sky picture into a picture of the light (linear, half floats), w x h: the sharp picture
// unsqueezed (mode 0, its k), an HDR as it is (1), or an ordinary photo from sRGB (2); each
// pixel the average of 4 x 4 samples, so a larger picture made smaller keeps its light
function skyTarget(src, mode, k, w, h, type = THREE.HalfFloatType){
  if(!skyQuad) skyQuad = new FullScreenQuad(new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false,
    uniforms: { map: { value: null }, mode: { value: 0 }, k: { value: 1 }, texel: { value: new THREE.Vector2() } },
    vertexShader: 'precision highp float; uniform mat4 modelViewMatrix; uniform mat4 projectionMatrix; in vec3 position; in vec2 uv; out vec2 vUv;\n'
      + 'void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `precision highp float; uniform sampler2D map; uniform int mode; uniform float k; uniform vec2 texel; in vec2 vUv; out vec4 outColor;
      vec3 light(vec2 at){
        vec3 c = texture(map, vec2(fract(at.x), clamp(at.y, 0.0, 1.0))).rgb;
        if(mode == 0){ vec3 t = min(pow(c, vec3(2.2)), vec3(0.9995)); return t / (1.0 - t) / k; }
        if(mode == 2) return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
        return c;
      }
      void main(){
        vec3 s = vec3(0.0);
        for(int y = 0; y < 4; y++) for(int x = 0; x < 4; x++) s += light(vUv + (vec2(x, y) - 1.5) / 4.0 * texel);
        s /= 16.0;
        if(any(isnan(s)) || any(isinf(s))) s = vec3(0.0);
        outColor = vec4(clamp(s, 0.0, 6.0e4), 1.0);
      }` }));
  const rt = new THREE.WebGLRenderTarget(w, h, { type, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
                                                 generateMipmaps: false, wrapS: THREE.RepeatWrapping });
  rt.texture.mapping = THREE.EquirectangularReflectionMapping;
  rt.texture.colorSpace = THREE.LinearSRGBColorSpace;
  const u = skyQuad.material.uniforms;
  u.map.value = src; u.mode.value = mode; u.k.value = k; u.texel.value.set(1 / w, 1 / h);
  const keep = renderer.getRenderTarget();
  renderer.setRenderTarget(rt); skyQuad.render(renderer); renderer.setRenderTarget(keep);
  return rt;
}

// what the sky's light is: the sun (its direction, colour and the light it gives a surface
// facing it), the rest of the sky without it (to light from all round), the light on a level
// surface, the colour just above the horizon. data: RGBA floats, the bottom row first
function analyseSky(data, W, H){
  const lat = j => ((j + 0.5) / H - 0.5) * Math.PI;
  const dir = (i, j) => { const a = ((i + 0.5) / W - 0.5) * 2 * Math.PI, l = lat(j);
                          return [Math.cos(a) * Math.cos(l), Math.sin(l), Math.sin(a) * Math.cos(l)]; };
  const dOmega = j => (2 * Math.PI / W) * (Math.PI / H) * Math.cos(lat(j));
  const Y = k => 0.2126 * data[k] + 0.7152 * data[k + 1] + 0.0722 * data[k + 2];
  // the brightest spot, from a little under the horizon (a setting sun) up
  let best = -1, bi = 0, bj = 0;
  for(let j = Math.floor(H * 0.48); j < H; j++) for(let i = 0; i < W; i++){
    const y = Y((j * W + i) * 4);
    if(y > best){ best = y; bi = i; bj = j; }
  }
  const d0 = dir(bi, bj), band = Math.ceil(20 / 180 * H) + 1;
  const near = [];                                           // [k, cos of the angle to the spot, j, i]
  for(let j = Math.max(0, bj - band); j < Math.min(H, bj + band); j++) for(let i = 0; i < W; i++){
    const d = dir(i, j), c = d[0] * d0[0] + d[1] * d0[1] + d[2] * d0[2];
    if(c > Math.cos(THREE.MathUtils.degToRad(20))) near.push([(j * W + i) * 4, c, j, i]);
  }
  // the sky round it (12 to 20 degrees off), the darker 60%: what is left without the sun
  const ring = near.filter(p => p[1] < Math.cos(THREE.MathUtils.degToRad(12))).map(p => p[0]).sort((a, b) => Y(a) - Y(b));
  const keepN = Math.max(1, Math.floor(ring.length * 0.6)), bg = [0, 0, 0];
  for(let n = 0; n < keepN; n++) for(let c = 0; c < 3; c++) bg[c] += data[ring[n] + c] / keepN;
  const bgY = 0.2126 * bg[0] + 0.7152 * bg[1] + 0.0722 * bg[2];
  const env = data.slice();
  const sunRGB = [0, 0, 0], sd = [0, 0, 0];
  for(const [k, c, j, i] of near){
    if(c < Math.cos(THREE.MathUtils.degToRad(12)) || Y(k) < 1.5 * bgY) continue;
    const w = dOmega(j), d = dir(i, j);
    let ey = 0;
    for(let ch = 0; ch < 3; ch++){
      const ex = Math.max(data[k + ch] - bg[ch], 0);
      sunRGB[ch] += ex * w; env[k + ch] = data[k + ch] - ex;
      ey += [0.2126, 0.7152, 0.0722][ch] * ex;
    }
    for(let a = 0; a < 3; a++) sd[a] += ey * w * d[a];
  }
  const sunY = 0.2126 * sunRGB[0] + 0.7152 * sunRGB[1] + 0.0722 * sunRGB[2];
  const sl = Math.hypot(...sd) || 1, sdir = sunY > 0 ? sd.map(v => v / sl) : d0;
  // the rest of the sky's light on a level surface, its middle brightness, the horizon's colour
  let skyLevel = 0;
  const ups = [], hz = Array.from({ length: 16 }, () => [0, 0, 0, 0]);
  for(let j = Math.floor(H / 2); j < H; j++){
    const l = lat(j), w = dOmega(j) * Math.sin(l);
    for(let i = 0; i < W; i++){
      const k = (j * W + i) * 4, y = 0.2126 * env[k] + 0.7152 * env[k + 1] + 0.0722 * env[k + 2];
      skyLevel += y * w;
      if((i & 3) === 0) ups.push(y);
      if(l > THREE.MathUtils.degToRad(0.5) && l < THREE.MathUtils.degToRad(3)){
        const h = hz[Math.floor(i / W * 16)];
        for(let c = 0; c < 3; c++) h[c] += env[k + c];
        h[3]++;
      }
    }
  }
  ups.sort((a, b) => a - b);
  const elev = Math.asin(THREE.MathUtils.clamp(sdir[1], -1, 1));
  return { env, sun: { dir: sdir, rgb: sunRGB, Y: sunY, sharp: best / Math.max(bgY, 1e-6) },
           level: skyLevel + sunY * Math.max(Math.sin(elev), 0), skyY: ups[ups.length >> 1] || 0,
           horizon: [0, 1, 2].map(c => { const v = hz.map(h => h[c] / Math.max(h[3], 1)).sort((a, b) => a - b); return (v[7] + v[8]) / 2; }) };
}

const loadTexture = url => new Promise((ok, bad) => new THREE.TextureLoader().load(url, ok, undefined, () => bad(new Error('could not load ' + url))));
const loadHDR = (url, type) => new HDRLoader().setDataType(type).loadAsync(url);
const loadEXR = (url, type) => new EXRLoader().setDataType(type).loadAsync(url);

// a sky of the list, ready to use: its picture, its light (with and without the sun) and what
// the light is (see analyseSky)
async function buildHdri(e, backgroundLimit = 4096, makeEnvironment = true){
  if(e.embedded){
    const decode=map=>{const bytes=Uint8Array.from(atob(map.pixels),c=>c.charCodeAt(0)),data=new globalThis[map.array](bytes.buffer);const t=new THREE.DataTexture(data,map.width,map.height,THREE.RGBAFormat,map.type);t.mapping=THREE.EquirectangularReflectionMapping;t.colorSpace=THREE.LinearSRGBColorSpace;t.wrapS=THREE.RepeatWrapping;t.minFilter=t.magFilter=THREE.LinearFilter;t.needsUpdate=true;return t;};
    const entry=e.embedded,raw=decode(entry.background),env=decode(entry.environment),w=Math.min(backgroundLimit,entry.background.width),bg=skyTarget(raw,1,1,w,Math.round(w/2));raw.dispose();
    return {...entry,id:e.id,entry:e,bg,env,pmrem:makeEnvironment?pmrem.fromEquirectangular(env):null};
  }
  let bgSrc, mode = 1, k = 1, light;
  const toFree = [];
  if(e.builtin){
    const base = new URL('./', import.meta.url).href;
    [bgSrc, light] = await Promise.all([loadTexture(base + e.background_url), loadHDR(base + e.light_url, THREE.FloatType)]);
    bgSrc.colorSpace = THREE.NoColorSpace; mode = 0; k = e.background_k;
    toFree.push(bgSrc, light);
  }else{
    const url = e.file_url, f = (e.format || '').toLowerCase();
    bgSrc = f === 'exr' ? await loadEXR(url, THREE.HalfFloatType) : f === 'hdr' ? await loadHDR(url, THREE.HalfFloatType) : await loadTexture(url);
    if(!(f === 'exr' || f === 'hdr')){ bgSrc.colorSpace = THREE.NoColorSpace; mode = 2; }
    toFree.push(bgSrc);
  }
  bgSrc.wrapS = THREE.RepeatWrapping; bgSrc.needsUpdate = true;
  const max = Math.min(backgroundLimit, renderer.capabilities.maxTextureSize);
  const bw = Math.min(max, (bgSrc.image && bgSrc.image.width) || 4096);
  const bg = skyTarget(bgSrc, mode, k, bw, bw / 2);
  // the light at 1024 x 512, as floats here to look at (the bottom row first)
  let data, W = 1024, H = 512;
  if(light){
    W = light.image.width; H = light.image.height;
    const src = light.image.data;
    data = new Float32Array(W * H * 4);
    // the loader's rows run from the top (it flips them when drawing): turned round here
    for(let j = 0; j < H; j++) data.set(src.subarray((H - 1 - j) * W * 4, (H - j) * W * 4), j * W * 4);
  }else{
    const rt = skyTarget(bgSrc, mode, k, W, H, THREE.FloatType);
    data = new Float32Array(W * H * 4);
    renderer.readRenderTargetPixels(rt, 0, 0, W, H, data);
    rt.dispose();
  }
  for(const t of toFree) t.dispose();
  const a = analyseSky(data, W, H);
  const half = new Uint16Array(W * H * 4);
  for(let i = 0; i < half.length; i++) half[i] = (i & 3) === 3 ? 0x3c00 : THREE.DataUtils.toHalfFloat(Math.min(a.env[i], 6.0e4));
  const env = new THREE.DataTexture(half, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  env.mapping = THREE.EquirectangularReflectionMapping; env.colorSpace = THREE.LinearSRGBColorSpace;
  env.magFilter = env.minFilter = THREE.LinearFilter; env.generateMipmaps = false; env.wrapS = THREE.RepeatWrapping;
  env.needsUpdate = true;
  const kind = SKY_KINDS[e.kind] || SKY_KINDS.day;
  // brought to its kind's light: a level surface lit as the time of day's, or (night) the
  // sky's middle brightness that of a night sky
  const scale = e.kind === 'night' ? kind.skyY / Math.max(a.skyY, 1e-6) : kind.level / Math.max(a.level, 1e-6);
  return { id: e.id, entry: e, kind: e.kind || 'day', bg, env, pmrem: makeEnvironment ? pmrem.fromEquirectangular(env) : null,
           sun: a.sun, level: a.level, skyY: a.skyY, horizon: a.horizon, scale };
}

function dropHdri(h){
  if(!h) return;
  h.bg.dispose(); h.env.dispose(); if(h.pmrem) h.pmrem.dispose();
}

// the sun of the sky in use, turned with it: its height and bearing (as the times of day give them)
function hdriSun(h){
  const r = THREE.MathUtils.degToRad(SKY.rotation);
  const v = new THREE.Vector3(...h.sun.dir).applyAxisAngle(new THREE.Vector3(0, 1, 0), r);
  return { elev: THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(v.y, -1, 1))),
           azim: (THREE.MathUtils.radToDeg(Math.atan2(v.x, -v.z)) + 360) % 360 };
}

// the HDRI sky as the time of day 'hdri': what setTime needs of it
function hdriTime(h){
  const kind = SKY_KINDS[h.kind] || SKY_KINDS.day, s = hdriSun(h);
  return { elev: s.elev, azim: s.azim, sky: true, hdri: true, bias: kind.bias || 1, env: 1, lamps: kind.lamps,
           bloom: kind.bloom, fog: [0, kind.fog], ground: kind.ground };
}

// use a sky: 'physical' (the time of day's), or one of the list, loaded the first time
async function useSky(id, render = true){
  SKY.id = id; saveSky(); showSky();
  if(!webSkiesTouched)showWebSkyChoices();
  if(!renderer){ lookApi?.syncForContext?.(currentSkyContext()); return; }
  if(id === 'physical'){
    if(time === 'hdri') setTime('day', render);
    lookApi?.syncForContext?.(currentSkyContext());
    return;
  }
  const e = skyList.find(x => x.id === id);
  if(!e){ skyNoteText('That sky is not in the list any more: back to the physical sky.', true); SKY.id = 'physical'; saveSky(); showSky(); lookApi?.syncForContext?.(currentSkyContext()); return; }
  if(hdri && hdri.id === id){ TIMES.hdri = hdriTime(hdri); setTime('hdri', render); lookApi?.syncForContext?.(currentSkyContext()); return; }
  const token = {};
  hdriLoading = token;
  skyNoteText(`Loading ${e.name}…`);
  try{
    const h = await buildHdri(e);
    if(hdriLoading !== token){ dropHdri(h); return; }               // another sky was picked meanwhile
    const old = hdri;
    hdri = h; hdriLoading = null;
    TIMES.hdri = hdriTime(h);
    setTime('hdri', render);
    dropHdri(old);
    showSky();
    lookApi?.syncForContext?.(currentSkyContext());
  }catch(err){
    console.error('HDRI sky:', err);
    if(hdriLoading === token) hdriLoading = null;
    skyNoteText(`${e.name} could not be loaded here: ${err.message}`, true);
  }
}

// a change of rotation or strength: the same sky, turned or brighter
function hdriChanged(){
  if(time !== 'hdri'){
    if(!renderer)return;
    const t=TIMES[time],pose=physicalSkyPose(t,SKY);
    scene.backgroundRotation.y=scene.environmentRotation.y=pose.rotation;
    scene.backgroundIntensity=pose.gain;scene.environmentIntensity=t.env*pose.gain;
    sunBase=(t.sky?(skyNow?.sunIrradiance||0):t.sun)*pose.gain;sun.intensity=sunBase*LIGHT.sun;
    fitShadow();poolAt=null;BAKE.on=false;applyBake();return;
  }
  if(!hdri) return;
  TIMES.hdri = hdriTime(hdri);
  setTime('hdri');
}

// ----------------------------------------------------------------- street lamps
function lampGeometry(){
  // a pole on a base, an arm out over the road, and a flat lamp head under its end
  const pole = new THREE.CylinderGeometry(0.07, 0.11, LAMP.height, 10).translate(0, LAMP.height / 2, 0);
  const base = new THREE.CylinderGeometry(0.17, 0.2, 0.5, 12).translate(0, 0.25, 0);
  const arm = new THREE.BoxGeometry(LAMP.arm, 0.07, 0.07).translate(LAMP.arm / 2, LAMP.height - 0.05, 0);
  const cap = new THREE.BoxGeometry(0.75, 0.1, 0.32).translate(LAMP.arm - 0.15, LAMP.height - 0.12, 0);
  const metal = mergeGeometries([pole, base, arm, cap].map(g => g.toNonIndexed()));
  const head = new THREE.BoxGeometry(0.62, 0.04, 0.26).translate(LAMP.arm - 0.15, LAMP.height - 0.19, 0);
  return { metal, head };
}

function glowTexture(){
  // a soft pool of light, brightest under the lamp
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  grad.addColorStop(0.6, 'rgba(255,255,255,0.12)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

let baseLampDefs = [], lampBvhPending = false;
function buildLamps(list){
  baseLampDefs = list || [];
  const customAssets = window.roadSceneAssets || [];
  let surfaceAt = null;
  if(world && customAssets.some(it => it.autoY)){
    if(bvhFor === world){
      world.updateWorldMatrix(true, true);
      const meshes = [], box = new THREE.Box3();
      const hiddenAbove = n => { for(let p = n; p && p !== world; p = p.parent) if(!p.visible || p.userData?.rta_foliage || p.userData?.rta_runtime) return true; return false; };
      world.traverse(n => {
        if(!n.isMesh || n.isInstancedMesh || !n.visible || hiddenAbove(n) || !n.geometry?.attributes?.position) return;
        meshes.push(n); box.expandByObject(n);
      });
      if(meshes.length){
        const ray = new THREE.Raycaster(); ray.firstHitOnly = true;
        const top = box.max.y + 10, floor = box.min.y;
        surfaceAt = (x, z) => {
          ray.set(new THREE.Vector3(x, top, z), new THREE.Vector3(0, -1, 0));
          const hit = ray.intersectObjects(meshes, false)[0];
          return hit ? hit.point.y : floor;
        };
      }
    }else if(!lampBvhPending){
      lampBvhPending = true;
      indexScene().then(() => { lampBvhPending = false; buildLamps(baseLampDefs); }).catch(() => { lampBvhPending = false; });
    }
  }
  const merged = [...baseLampDefs, ...lampDefinitionsForAssets(customAssets, surfaceAt)];
  if(lamps){ scene.remove(lamps.group); lamps.group.traverse(o => { if(o.geometry) o.geometry.dispose(); }); }
  lamps = null;
  if(!merged.length) return;
  const n = merged.length, { metal, head } = lampGeometry();
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x3b3f44, metalness: 0.7, roughness: 0.45 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xffd49a, emissiveIntensity: 0, roughness: 0.3 });
  bakePatch(metalMat); bakePatch(headMat);                            // the walls' bake lights them too
  const poles = new THREE.InstancedMesh(metal, metalMat, n), heads = new THREE.InstancedMesh(head, headMat, n);
  poles.castShadow = true; poles.receiveShadow = true;
  const glowMat = new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0xffc98a, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, fog: true });
  const glows = new THREE.InstancedMesh(new THREE.PlaneGeometry(18, 18).rotateX(-Math.PI / 2), glowMat, n);
  glows.renderOrder = 2;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const items = merged.map(([x, y, z, dx, dz], i) => {
    q.setFromAxisAngle(up, Math.atan2(-dz, dx));                    // the arm (local +X) reaches over the road
    m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
    poles.setMatrixAt(i, m); heads.setMatrixAt(i, m);
    const hx = x + dx * (LAMP.arm - 0.15), hz = z + dz * (LAMP.arm - 0.15);
    return { foot: new THREE.Vector3(x, y, z), head: new THREE.Vector3(hx, y + LAMP.height - 0.2, hz),
             ground: new THREE.Vector3(hx + dx * 1.5, y + 0.02, hz + dz * 1.5), dir: new THREE.Vector3(dx, 0, dz) };
  });
  items.forEach((it, i) => glows.setMatrixAt(i, m.makeTranslation(it.ground.x, it.ground.y, it.ground.z)));
  // the nearest lamps light the scene for real; the others show a soft pool of light
  const pool = [];
  const poolCount = Math.min(32, Math.max(LAMP.pool, n));
  for(let i = 0; i < poolCount; i++){
    const s = new THREE.SpotLight(LIGHT.colour, 0, 60, 1.15, 0.85, 2);
    s.castShadow = false;
    pool.push(s);
  }
  const group = new THREE.Group();
  group.name = 'Street lamps';
  group.add(poles, heads, glows, ...pool, ...pool.map(s => s.target));
  scene.add(group);
  lamps = { group, poles, heads, glows, pool, items, level: 0, metalMat, headMat };
  lampLevel(TIMES[time].lamps);
  setTimeout(prewarmLampShaders, 1500);                                // night's shaders, ahead
  poolAt = null;
}

function lampLevel(level){
  // the time's level (off by day) times the Light panel's brightness, in its colour
  level *= LIGHT.lamps; windowGlow();
  lamps.level = level;
  const c = new THREE.Color(LIGHT.colour);
  lamps.headMat.emissive.copy(c);
  lamps.headMat.emissiveIntensity = 30 * Math.min(level, 1.5);
  lamps.glows.material.color.copy(c);
  lamps.glows.material.opacity = Math.min(0.3 * level, 0.9);
  lamps.glows.visible = level > 0;
  for(const s of lamps.pool){ s.visible = level > 0; s.color.copy(c); s.intensity = LAMP.candela * level; }
}

function assignPool(){
  // the lamps nearest to where the camera looks get the real lights
  if(!lamps || !lamps.level) return;
  const t = controls.target;
  if(poolAt && poolAt.distanceTo(t) < 4) return;
  poolAt = t.clone();
  const order = lamps.items.map((it, i) => [(it.foot.x - t.x) ** 2 + (it.foot.z - t.z) ** 2, i]).sort((a, b) => a[0] - b[0]);
  const lit = new Set(), m = new THREE.Matrix4();
  lamps.pool.forEach((s, k) => {
    const o = order[k];
    if(!o){ s.intensity = 0; return; }
    const it = lamps.items[o[1]];
    lit.add(o[1]);
    s.intensity = LAMP.candela * lamps.level;
    s.position.copy(it.head);
    s.target.position.copy(it.head).addScaledVector(it.dir, 2.0).setY(it.foot.y - 1);
    s.target.updateMatrixWorld();
  });
  lamps.items.forEach((it, i) => {
    if(lit.has(i)) m.makeScale(0, 0, 0); else m.makeTranslation(it.ground.x, it.ground.y, it.ground.z);
    lamps.glows.setMatrixAt(i, m);
  });
  lamps.glows.instanceMatrix.needsUpdate = true;
}

// ----------------------------------------------------------------- the scene
// what the scene was built from (the texture and the 3D model settings, materials
// included), to tell when it is out of date
let builtFrom = null, roadPreview=null, importedScene=null;
// what the model in the view was built from but its parts (the server's model_base: the
// paving, the objects, the decals, the lanes): a model of the same base takes a change
// in those as the changed parts alone
let worldBase = null, worldParts = null;
const normalBuildKey = () => JSON.stringify([window.lastGeneration && window.lastGeneration(), window.exportSettings ? window.exportSettings() : null, window.textureRevision ? window.textureRevision() : 0]);

const buildKey=()=>importedScene?JSON.stringify(['imported-scene',importedScene.id,importedScene.content_revision]):roadPreview?JSON.stringify(['building-road-preview',roadPreview.scene_id,window.buildingSceneRevision?.(roadPreview.object)||roadPreview.content_revision]):normalBuildKey();

async function loadRoadPreview(result,keep=false){
  endLargeRoadScene();
  if(!renderer && !init())throw new Error('The 3D renderer is unavailable.');
  if(PATCHES)endPatches();stopPhoto();
  note('Loading the styled building road scene…');
  const gltf=await new GLTFLoader().loadAsync(result.url);
  if(window.refreshSceneObjects)await window.refreshSceneObjects();
  endDots();dropBakes();
  detachHTMLImports();if(world){scene.remove(world);const geometries=new Set(),materials=new Set(),textures=new Set();world.traverse(o=>{if(o.geometry)geometries.add(o.geometry);if(o.material)for(const m of [].concat(o.material)){materials.add(m);for(const t of [m.map,m.normalMap,m.roughnessMap])if(t)textures.add(t);}});geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());}
  world=gltf.scene;importedScene=null;roadPreview=result;worldBase=null;worldParts=null;
  await loadRelief(gltf);prepare(world);scene.add(world);restoreHTMLImports();buildLamps([]);
  const grid=scene.getObjectByName('grid');if(grid)scene.remove(grid);
  const box=new THREE.Box3().setFromObject(world),c=box.getCenter(new THREE.Vector3()).setY(0),rad=Math.max(24,box.getSize(new THREE.Vector3()).length()/2);
  if(keep){centre.copy(c);radius=rad;controls.maxDistance=Math.max(400,3*rad);}else frame(c,rad);
  const link=$('#buildingSceneDownload');link.textContent='Download road preview GLB';link.href=result.url+'&name=styled-road-scene.glb';link.hidden=false;
  $('#btnPhoto').disabled=false;$('#btnSaveImg').disabled=false;$('#btnBake').disabled=false;
  builtFrom=buildKey();staleCheck();applyBake();
  note(`Styled road preview: ${result.scatter.copies} building copies, ${result.materials} materials. Update view publishes the saved source and keeps these placements.${result.scatter.skipped_on_road?' '+result.scatter.skipped_on_road+' copies overlap the road and were omitted.':''}`);
}
async function loadImportedScene(result,keep=false){closeFloorView(false);
  if(window.linkedHTML?.active)window.linkedHTML.close();
  if(busy)throw new Error('Wait for the current 3D operation to finish.');
  busy=true;$('#btnScene3d').disabled=true;$('#btnScene3dUpdate').disabled=true;
  try{
    if(!renderer&&!init())throw new Error('The 3D renderer is unavailable.');
    const gltf=result.objects?await new GLTFLoader().loadAsync(result.url):{scene:new THREE.Group()};
    endLargeRoadScene();if(PATCHES)endPatches();stopPhoto();endDots();dropBakes();
    detachHTMLImports();if(world){scene.remove(world);disposeAreaModel(world);}world=gltf.scene;importedScene=result;roadPreview=null;worldBase=worldParts=null;await loadRelief(gltf);markImportedSceneRoot(world);await applySceneEdits(world,result.layers);prepare(world);rememberSceneLayerPoses(world,result.layers);applySceneLayerMaterialOverrides(world,result.layers);for(const lyr of result.layers||[]){const dc=lyr.object?.properties?.dynamic_creation;if(dc&&dc.atlasDataUrl)window.applyDynamicCreationToSceneObject?.(lyr.object?.id||lyr.object_id,dc,lyr.id).catch(()=>{});}scene.add(world);if(result.active_level&&result.active_level!=='main')window.applyActiveProjectLevel?.(result);restoreHTMLImports();buildLamps([]);
    plants?.clear();if(result.id)plants?.importedScene(world,result.id).then(n=>{for(const g of result.foliage||[])if(g.material_override?.enabled)plants?.applyMaterialOverride?.(g.object_id,g.material_override);if(n)note($('#scene3dNote').textContent+' '+n.toLocaleString()+' plants and objects placed on its plan (Generate tab).');}).catch(e=>note('Plants not added: '+e.message,true));
    window.applyFoliageMaterialOverride=(oid,ov)=>{plants?.applyMaterialOverride?.(oid,ov);dropBakes();};
    const grid=scene.getObjectByName('grid');if(grid)scene.remove(grid);
    const bounds=new THREE.Box3().setFromObject(world),center=bounds.isEmpty()?new THREE.Vector3():bounds.getCenter(new THREE.Vector3()),r=bounds.isEmpty()?24:Math.max(5,bounds.getSize(new THREE.Vector3()).length()/2);
    if(keep){centre.copy(center);radius=r;controls.maxDistance=Math.max(400,r*3);}else frame(center,r);
    $('#buildingSceneDownload').hidden=!result.objects;$('#buildingSceneDownload').href=result.id?'/api/imported-scenes/'+result.id+'/download.glb':result.url;$('#buildingSceneDownload').textContent='Download imported scene GLB';
    $('#btnPhoto').disabled=!result.objects;$('#btnSaveImg').disabled=!result.objects;$('#btnBake').disabled=!result.objects;builtFrom=buildKey();staleCheck();applyBake();
    trafficPanel?.setScene('imported_'+result.id,[],{},{find:true});decals3D?.reload();parallaxSection?.reload();renderStudio?.reload();
    note(result.objects?'Independent imported scene: '+result.objects+' visible objects. No generated road texture is used. Floors are set when a building is imported; choose one in Scene layers to see it from above.':'This scene is empty. Use Import objects… to add models to it.');
    // the page's look layer (polish.js) ends its "opening" state on this, empty scenes included
    window.dispatchEvent(new CustomEvent('rta-scene-shown',{detail:{id:result.id,name:result.name,objects:result.objects||0}}));
  }catch(error){window.dispatchEvent(new CustomEvent('rta-scene-failed',{detail:{id:result?.id,message:error.message}}));throw error;}
  finally{busy=false;$('#btnScene3d').disabled=false;$('#btnScene3dUpdate').disabled=!world;}
}
window.openBuildingRoadScene=async result=>{
  if(busy)throw new Error('Wait for the current 3D operation to finish.');
  busy=true;$('#btnScene3d').disabled=true;$('#btnScene3dUpdate').disabled=true;
  try{document.querySelector('[data-tab="view3d"]').click();await loadRoadPreview(result,false);}
  finally{busy=false;$('#btnScene3d').disabled=false;$('#btnScene3dUpdate').disabled=!world;}
};
async function refreshRoadPreview(){
  const previous=roadPreview;if(!previous)return;
  busy=true;$('#btnScene3dUpdate').disabled=true;$('#btnScene3d').disabled=true;
  try{
    if(window.buildingEditor?.saveIfCurrent && !await window.buildingEditor.saveIfCurrent(previous.building))throw new Error('Save the source building first.');
    const r=await fetch(`/api/building-scenes/${previous.scene_id}/refresh`,{method:'POST'}),result=await r.json();
    if(!r.ok)throw new Error(result.detail || r.statusText);
    await loadRoadPreview(result,true);
  }catch(error){note('Road preview not updated: '+error.message,true);}
  finally{busy=false;$('#btnScene3dUpdate').disabled=!world;$('#btnScene3d').disabled=false;}
}

// keep: Update view, the same camera (and time of day and look); else the whole place framed
async function generate(keep = false){
  // With a linked HTML open, Update view still applies Generate-tab changes to the system road in
  // the scene (HTML objects stay); only a scene without one falls back to saving the HTML.
  if(keep&&window.linkedHTML?.active&&!worldBase){ if(systemRoads().length) return refreshLinkedRoad(); return window.linkedHTML.update(); }
  if(!keep&&window.linkedHTML?.active)window.linkedHTML.close();
  if(window.LargeRoadAreas?.intercept('model'))return;
  endLargeRoadScene();
  if(busy) return;
  if(keep&&importedScene)return importedSceneUI.refresh();
  if(keep && roadPreview)return refreshRoadPreview();
  if(keep && window.updateTexture2D && !await window.updateTexture2D(true)) return;
  const gid = window.lastGeneration && window.lastGeneration();
  if(!gid){ note('Generate the texture first (Generate tab), then come back and press Generate 3D scene.', true); return; }
  if(!renderer && !init()) return;
  // a big map: its model in patches of 1 km, the ones round the camera first (app.js modelCost)
  const cost = window.modelCost && window.modelCost();
  if(cost && cost.big) return generatePatches(keep, gid);
  if(PATCHES) endPatches();
  busy = true; $('#btnScene3d').disabled = true; $('#btnScene3dUpdate').disabled = true;
  stopPhoto();
  note(keep ? 'Updating the scene with the current materials and settings…' : 'Building the 3D model: streets, sidewalks, kerbs, blocks and objects…');
  const key = normalBuildKey();
  // its line in the console: the server's stages with the time left, then the loading
  const job = window.trackJob ? window.trackJob(keep ? 'Updating the 3D scene' : 'Building the 3D scene') : null;
  // a whole new model: the map as dots meanwhile, every square of it being built (the
  // last model hidden; an update keeps the view as it is)
  const fresh = !(keep && world);
  const shown = fresh ? showDots(gid, true).then(d => {
    if(!d || DOTS !== d) return;
    if(world) world.visible = false;
    if(!world || !keep) frame(new THREE.Vector3(0, 0, 0), Math.max(60, Math.hypot(...d.head.size_m) / 2));
  }) : null;
  // the dots first, as for patches: alongside the model's build (the same process) they come many times slower
  if(shown) await Promise.race([shown, new Promise(r => setTimeout(r, 10000))]);
  try{
    const r = await fetch('/api/export3d', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...window.exportSettings(), generation: gid, mesh: 'tiled', progress: job ? job.id : undefined,
                             // what the view holds: the server sends every part that differs from it
                             view: keep && world && worldBase ? { base: worldBase, parts: worldParts } : undefined }) });
    const res = await r.json();
    if(!r.ok) throw new Error(res.detail || 'the 3D model could not be built');
    if(keep && world && res.partial && res.model_base && res.model_base === worldBase){
      // only some parts changed: those alone, in place of the ones in the view
      const names = res.partial.replace;
      await swapParts(res, job);
      worldParts = res.model_parts || null;
      builtFrom = key;
      staleCheck();
      const n = res.lanes_changed ? res.lanes_changed.length : 0;
      const what = names.map(p => p === 'lanes' ? `the lanes${n ? ` (${n} street${n === 1 ? '' : 's'})` : ''}`
        + (res.markings === 'painted' ? ' with the painted road surfaces' : '')
        : PART_NAMES[p] || p);
      note(names.length ? `Updated only what changed: ${what.join(', ')}. The rest of the scene is as it was.`
                        : 'Nothing in the scene changed.');
      if(job) job.done(true, names.length ? `only ${names.join(', ')}` : 'nothing changed');
      window.dispatchEvent(new CustomEvent('scene3d', { detail: { lamps: lamps ? lamps.items.length : 0, parts: names } }));
      busy = false; $('#btnScene3d').disabled = false; $('#btnScene3dUpdate').disabled = !world;
      if(window.linkedHTML?.active){ linkedChanged(); note('Road updated in the linked scene. Save HTML to keep it in the file.'); }
      return;
    }
    note('Loading the model into the view…');
    const t0 = performance.now(), mb = (res.file_bytes || 0) / 1048576;
    if(job) job.set(`loading the model into the view${mb ? ` (${mb.toFixed(0)} MB)` : ''}`, 0);
    const gltf = await new GLTFLoader().loadAsync(res.url, ev => {
      if(!job || !ev.total) return;
      const f = ev.loaded / ev.total, s = (performance.now() - t0) / 1000;
      if(f < 1) job.set(`loading the model into the view (${mb.toFixed(0)} MB)`, f, f > 0.05 && s > 1 ? s * (1 - f) / f : null);
      else job.set('reading the model', null);
    });
    if(job) job.set('putting the model in the scene', null);
    detachHTMLImports();if(world){ scene.remove(world); world.traverse(o => { if(o.geometry) o.geometry.dispose(); }); }
    endDots();
    dropBakes();
    roadPreview=null;importedScene=null;$('#buildingSceneDownload').hidden=true;
    world = gltf.scene;
    worldBase = res.model_base || null;
    worldParts = res.model_parts || null;
    await loadRelief(gltf);
    prepare(world);
    scene.add(world);restoreHTMLImports();
    plants?.clear(); plants?.optimiseWorld(world).then(n => { if(n) note($('#scene3dNote').textContent + ` ${n.toLocaleString()} plant copies drawn with levels of detail.`); }).catch(e => console.warn('Plants:', e));
    const g = scene.getObjectByName('grid'); if(g) scene.remove(g);
    buildLamps(res.lamps || []);
    trafficPanel?.setScene('generated', res.traffic || []);
    const box = new THREE.Box3().setFromObject(world);
    const c = box.getCenter(new THREE.Vector3()).setY(0), rad = Math.max(60, box.getSize(new THREE.Vector3()).length() / 2);
    if(keep && builtFrom){ centre.copy(c); radius = rad; controls.maxDistance = Math.max(400, 3 * rad); poolAt = null; }
    else frame(c, rad);
    builtFrom = key;
    staleCheck();
    applyBake();
    let tris = 0;
    world.traverse(o => { if(o.isMesh) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
    note(`${res.size_m[0]} × ${res.size_m[1]} m, ${Math.round(tris).toLocaleString()} triangles`
      + (res.scatter ? `, ${res.scatter.copies} object(s)` : '') + `, ${(res.lamps || []).length} street lamps.`
      + (res.streets_warning ? ' Note: ' + res.streets_warning + '.' : '')
      + (res.materials_used && Object.keys(res.materials_used).length
         ? ' Materials: ' + Object.entries(res.materials_used).map(([k, v]) => `${k} ${v}`).join(', ') + '.' : ''));
    $('#btnPhoto').disabled = false; $('#btnSaveImg').disabled = false; $('#btnBake').disabled = false;
    if(job) job.done(true, `${Math.round(tris).toLocaleString()} triangles, ${(res.lamps || []).length} street lamps`);
    window.dispatchEvent(new CustomEvent('scene3d', { detail: { lamps: (res.lamps || []).length, triangles: Math.round(tris) } }));
  }catch(e){
    if(job) job.done(false, e.message);
    note('Could not build the 3D scene: ' + e.message, true);
    if(fresh){ endDots(); if(world) world.visible = true; }
  }
  busy = false; $('#btnScene3d').disabled = false; $('#btnScene3dUpdate').disabled = !world;
  if(keep&&window.linkedHTML?.active){ linkedChanged(); linkedStudio.refreshObjects(); note('Road updated in the linked scene. Save HTML to keep it in the file.'); }
}

// A road added to a linked HTML scene from the system, rebuilt with the current Generate settings.
function systemRoads(){ const found = []; world?.traverse(o => { if(o.userData?.rta_system_road) found.push(o); }); return found; }
let linkedRoadLamps = [];
async function loadSystemRoad(){
  const generation = window.lastGeneration?.(); if(!generation) throw new Error('Generate a road texture in the Generate tab first.');
  const response = await fetch('/api/export3d', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({...window.exportSettings(), generation, mesh:'tiled'})}), result = await response.json();
  if(!response.ok) throw new Error(result.detail || 'Road generation failed.');
  const gltf = await new GLTFLoader().loadAsync(result.url); await loadRelief(gltf);
  gltf.scene.name = 'System road'; gltf.scene.userData.rta_system_road = true; prepare(gltf.scene);
  return {root: gltf.scene, lamps: result.lamps || []};
}
function placeSystemRoad(road){
  world.add(road.root);
  const key = l => l.map(v => Math.round(v * 100)).join(','), old = new Set(linkedRoadLamps.map(key));
  const kept = (lamps?.items || []).map(it => [...it.foot.toArray(), it.dir.x, it.dir.z]).filter(l => !old.has(key(l)));
  linkedRoadLamps = road.lamps; buildLamps([...kept, ...road.lamps]);
}
async function refreshLinkedRoad(){
  if(busy) return; busy = true;
  const job = window.trackJob ? window.trackJob('Updating the road in the linked scene') : null;
  try{
    const road = await loadSystemRoad();
    for(const old of systemRoads()){ old.removeFromParent(); old.traverse(o => o.geometry?.dispose()); }
    placeSystemRoad(road); applyBake(); linkedChanged(); linkedStudio.refreshObjects();
    if(job) job.done(true, 'road rebuilt with the current Generate settings');
    note('Road updated in the linked scene. Save HTML to keep it in the file.');
  }catch(e){ if(job) job.done(false, e.message); note('Could not update the road: ' + e.message, true); }
  busy = false;
}

// Download-sized road projects: load only completed selected patches, one model at a time.
let LARGE_ROAD_SCENE=null;
function disposeAreaModel(root){const mats=new Set(),textures=new Set();root.traverse(n=>{n.geometry?.dispose();for(const m of [].concat(n.material||[])){mats.add(m);for(const v of Object.values(m))if(v?.isTexture)textures.add(v);}});mats.forEach(m=>m.dispose());textures.forEach(t=>{t.dispose();t.source?.data?.close?.();});}

function endLargeRoadScene(){if(LARGE_ROAD_SCENE){clearTimeout(LARGE_ROAD_SCENE.timer);LARGE_ROAD_SCENE.cancelled=true;LARGE_ROAD_SCENE=null;}}
window.openLargeRoadScene=async(doc,ids)=>{
  if(busy)throw new Error('Wait for the current 3D operation to finish.');
  document.querySelector('[data-tab="view3d"]').click();if(!renderer&&!init())throw new Error('3D rendering is unavailable');
  endLargeRoadScene();endPatches();endDots();dropBakes();detachHTMLImports();if(world){scene.remove(world);disposeAreaModel(world);}
  importedScene=null;world=new THREE.Group();world.name='large-road-project';scene.add(world);restoreHTMLImports();roadPreview=null;worldBase=null;worldParts=null;
   syncTerrainAfterWorldChange(false);
   window.dispatchEvent(new CustomEvent('scene3d',{detail:{source:'large-road-project'}}));
  const state={id:doc.id,wanted:new Set(ids),loaded:new Map(),timer:null,cancelled:false};LARGE_ROAD_SCENE=state;
  const patches=doc.patches.filter(p=>state.wanted.has(p.id)),bounds=new THREE.Box3();for(const p of patches){bounds.expandByPoint(new THREE.Vector3(p.m[0]-doc.width_m/2,0,p.m[1]-doc.height_m/2));bounds.expandByPoint(new THREE.Vector3(p.m[2]-doc.width_m/2,0,p.m[3]-doc.height_m/2));}
  if(!bounds.isEmpty())frame(bounds.getCenter(new THREE.Vector3()),Math.max(60,bounds.getSize(new THREE.Vector3()).length()/2));
  const tick=async()=>{
    if(state.cancelled||LARGE_ROAD_SCENE!==state)return;
    try{
      const response=await fetch('/api/large-areas/'+state.id);if(!response.ok)throw new Error('Could not read road project progress');const latest=await response.json();
      let changed=false;
      for(const patch of latest.patches){
        if(state.cancelled||LARGE_ROAD_SCENE!==state)return;
        if(!state.wanted.has(patch.id)||patch.model_state!=='ready'||patch.model_revision!==latest.revision||state.loaded.get(patch.id)?.url===patch.model)continue;
        while(state.loaded.size>=PATCH_MAX_LOADED&&!state.loaded.has(patch.id)){
          const t=controls.target;let farId=null,farD=-1;
          for(const [id,entry] of state.loaded){const d=entry.m?patchDist(entry.m,t.x,t.z):0;if(d>farD){farD=d;farId=id;}}
          if(!farId)break;
          const victim=state.loaded.get(farId);state.loaded.delete(farId);world.remove(victim.root);disposeAreaModel(victim.root);changed=true;
        }
        const gltf=await new GLTFLoader().loadAsync(patch.model);if(state.cancelled||LARGE_ROAD_SCENE!==state){disposeAreaModel(gltf.scene);return;}
        const previous=state.loaded.get(patch.id);if(previous){world.remove(previous.root);disposeAreaModel(previous.root);}
        gltf.scene.name=patch.id;prepare(gltf.scene);world.add(gltf.scene);_drapeSubtreeToTerrain(gltf.scene);let lamps=[],traffic=[];
        try{const r=await fetch(patch.model.replace('.glb','.json')),report=await r.json();lamps=report.lamps||[];traffic=report.traffic||[];}catch(_){}
        state.loaded.set(patch.id,{url:patch.model,root:gltf.scene,m:patch.m,lamps,traffic});changed=true;
      }
      if(changed){buildLamps([...state.loaded.values()].flatMap(p=>p.lamps));trafficPanel?.setScene('generated',[...state.loaded.values()].flatMap(p=>p.traffic||[]));renderer?.renderLists?.dispose?.();}
      note(`Road area: ${state.loaded.size} of ${state.wanted.size} selected patches visible. ${latest.stage}. Unfinished patches are hidden.`);
      $('#btnPhoto').disabled=!state.loaded.size;$('#btnSaveImg').disabled=!state.loaded.size;$('#btnBake').disabled=!state.loaded.size;$('#btnExportWeb').disabled=!state.loaded.size;$('#btnScene3dUpdate').disabled=false;
      builtFrom='large-area:'+doc.id;
      if(latest.running)state.timer=setTimeout(tick,1200);
    }catch(error){note('Road project: '+error.message,true);if(!state.cancelled)state.timer=setTimeout(tick,2500);}
  };
  tick();
};

// ----------------------------------------------------------------- big maps in patches
// A big map's model comes in patches of 1 km (server.py /api/patches, app/patches.py):
// built by the server nearest the point you look at first, they come into the view
// within PATCH_NEAR of it in full detail and go out past PATCH_FAR; everywhere else
// the map is its texture laid flat, one square for each patch, hidden where the patch
// itself is in. The patches meet exactly at their edges (the server cuts each to its
// square). Pressing Update view after a change swaps in only the patches it changed.
// Every patch's file holds its own copy of the same materials: the view keeps one of
// each (by name, for one set of settings), so the graphics card holds each once
const LOW_MEM = (() => { const dm = typeof navigator !== 'undefined' ? (Number(navigator.deviceMemory) || 0) : 0; return dm > 0 && dm <= 4; })();
const PATCH_NEAR = LOW_MEM ? 1100 : 1600, PATCH_FAR = LOW_MEM ? 1900 : 2800;
const PATCH_LOADS = LOW_MEM ? 1 : 2, PATCH_MAX_LOADED = LOW_MEM ? 4 : 9;
const PATCH_BUDGET_BYTES = (LOW_MEM ? 256 : 768) * 1024 * 1024, LARGE_MAP_DOTS_MAX_M2 = 36e6;
let PATCHES = null;
function heapPressureHigh(){
  const mem = typeof performance !== 'undefined' ? performance.memory : null;
  return !!(mem && mem.jsHeapSizeLimit > 0 && mem.usedJSHeapSize / mem.jsHeapSizeLimit > 0.72);
}
function estimateObjectBytes(root){
  const seen = new Set(); let bytes = 0;
  root.traverse(o => { const g=o.geometry; if(!g||seen.has(g))return; seen.add(g);
    if(g.index?.array?.byteLength)bytes+=g.index.array.byteLength;
    for(const a of Object.values(g.attributes||{})){const n=a?.array?.byteLength;if(n)bytes+=n;}
  }); return bytes;
}
function loadedPatchStats(P=PATCHES){
  let count=0,bytes=0; if(P)for(const it of P.items.values())if(it.obj){count++;bytes+=it.bytes||0;}
  return {count,bytes};
}
function costIsHugeForDots(c){
  return !!(c&&((c.area_m2||0)>LARGE_MAP_DOTS_MAX_M2||(c.w_m&&c.h_m&&c.w_m*c.h_m>LARGE_MAP_DOTS_MAX_M2)||
    (Array.isArray(c.size_m)&&c.size_m[0]*c.size_m[1]>LARGE_MAP_DOTS_MAX_M2)||(c.patches||0)>36));
}
function collectMaterialTextures(m,out){
  if(!m)return;
  for(const k of TEXTURE_SLOTS)if(m[k]?.isTexture)out.add(m[k]);
  for(const v of Object.values(m))if(v?.isTexture)out.add(v);
  const r=RELIEF.get(m);if(r)for(const t of [r.map,r.pattern,r.mix?.map,r.mix?.normal,r.mix?.orh])if(t?.isTexture)out.add(t);
}
function buildKeepSets(mats){
  const keepTex=new Set(),keepSrc=new Set();
  for(const m of mats){const ts=new Set();collectMaterialTextures(m,ts);for(const t of ts){keepTex.add(t);if(t.source?.data)keepSrc.add(t.source.data);}}
  return {keepTex,keepSrc};
}
function disposeMaterialSafe(m,keepTex=new Set(),keepSrc=new Set()){
  if(!m)return;const ts=new Set();collectMaterialTextures(m,ts);
  for(const t of ts){if(t===dotTex||keepTex.has(t))continue;try{t.dispose();}catch(_){}
    const d=t.source?.data;if(d&&typeof d.close==='function'&&!keepSrc.has(d))try{d.close();}catch(_){}}
  RELIEF.delete(m);try{m.dispose();}catch(_){}
}
function prunePatchMaterials(candidates,P=PATCHES){
  if(!candidates?.size)return;const used=new Set();
  if(P)for(const m of P.mats.values())used.add(m);
  if(world)world.traverse(o=>{if(o.isMesh)for(const m of [].concat(o.material||[]))if(m)used.add(m);});
  const {keepTex,keepSrc}=buildKeepSets(used);
  for(const m of candidates)if(!used.has(m)){disposeMaterialSafe(m,keepTex,keepSrc);P?.oldMats?.delete(m);}
}
function disposeDetachedScene(root,P=PATCHES){
  const mats=new Set();root.traverse(o=>{if(o.geometry){o.geometry.disposeBoundsTree?.();o.geometry.dispose?.();}
    if(o.isMesh)for(const m of [].concat(o.material||[]))if(m)mats.add(m);});
  prunePatchMaterials(mats,P);
}

async function generatePatches(keep, gid){
  busy = true; $('#btnScene3d').disabled = true; $('#btnScene3dUpdate').disabled = true;
  stopPhoto();
  const update = keep && PATCHES && PATCHES.gid === gid && world;
  const job = window.trackJob ? window.trackJob(update ? 'Updating the 3D scene (patches)' : 'Building the 3D scene in 1 km patches') : null;
  const cost=window.modelCost&&window.modelCost(), skipDotsForSize=costIsHugeForDots(cost);
  // the dots first, then the patches: alone the server makes them in about a second (2.2 x 1.7 km
  // map), alongside the map's preparation for the patches (the same process) they took 17 s
  const early = !update && !skipDotsForSize && DOTS_PREF.look === 'dots' ? loadDots(gid).catch(e => { console.warn('Dots:', e); return null; }) : null;
  if(early) await Promise.race([early, new Promise(r => setTimeout(r, 10000))]);
  try{
    const t = controls.target;
    const es = window.exportSettings();
    const patchMesh = (es.mesh === 'curve' || es.mesh === 'vector') ? es.mesh : 'tiled';
    const r = await fetch('/api/patches/start', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...es, generation: gid, mesh: patchMesh, progress: job ? job.id : undefined,
                             camera: update ? [t.x, t.z] : [0, 0] }) });
    const res = await r.json();
    if(!r.ok) throw new Error(res.detail || 'the 3D model could not be built');
    if(PATCHES && PATCHES.job && PATCHES.job !== job) PATCHES.job.done(true, 'replaced by a newer build');
    if(update) updatePatches(res); else await startPatches(res, gid, early);
    roadPreview=null;importedScene=null;$('#buildingSceneDownload').hidden=true;
    PATCHES.job = job;
    builtFrom = buildKey();
    staleCheck();
    if(job) job.set(patchLine(res), res.ready / Math.max(1, res.total), res.left);
    PATCHES.size = res.size_m; PATCHES.patchM = res.patch_m; PATCHES.warning = res.streets_warning;
    patchNote(res);
    patchesTick();
    patchPoll();
    $('#btnPhoto').disabled = false; $('#btnSaveImg').disabled = false; $('#btnBake').disabled = false;
  }catch(e){
    if(job) job.done(false, e.message);
    note('Could not build the 3D scene: ' + e.message, true);
  }
  busy = false; $('#btnScene3d').disabled = false; $('#btnScene3dUpdate').disabled = !world;
}

// the scene's note: the map, how many of its patches are built, what the view shows
function patchNote(s){
  const [w,h]=PATCHES.size,done=s.ready>=s.total,stats=loadedPatchStats();
  note(`${(w/1000).toFixed(1)} × ${(h/1000).toFixed(1)} km in ${s.total} patches of ${(PATCHES.patchM/1000).toFixed(0)} km: `
    +(done?'all built. ':`${s.ready} built so far, the rest on the way, nearest you first. `)
    +`${stats.count}/${PATCH_MAX_LOADED} loaded (${Math.round(stats.bytes/1048576)} MB geometry); full detail within ${(PATCH_NEAR/1000).toFixed(1)} km.`
    +'Workers: '+(s.workers||0)+' processes ('+(s.workers_active||0)+' active, '+(s.workers_waiting||0)+' queued; recycle every '+(s.worker_jobs_before_recycle||4)+' patches). '+(PATCHES.dotsSkipped?' Dots skipped to save memory on this large map.':'')+(PATCHES.warning?' Note: '+PATCHES.warning+'.':''));
}

const patchLine = s => s.prepared === false && !s.ready ? 'preparing the whole map once (its junctions, streets and paved areas)'
  : `${s.ready} of ${s.total} patches built`;

function endPatches(){
  if(!PATCHES)return;
  const P=PATCHES;P.cancelled=true;clearInterval(P.timer);controls.removeEventListener('change',P.onMove);
  if(P.job)P.job.done(true,'stopped: another scene');
  const mats=new Set(P.mats.values());for(const m of P.oldMats||[])mats.add(m);
  for(const m of mats)disposeMaterialSafe(m);
  P.mats.clear();P.oldMats?.clear?.();
  if(P.flat)P.flat.traverse(o=>{if(o.geometry){o.geometry.disposeBoundsTree?.();o.geometry.dispose?.();}});
  if(P.flatAlphaTex){P.flatAlphaTex.dispose();P.flatAlphaTex=null;}
  if(P.flatMat){if(P.flatMat.map){P.flatMat.map.dispose();P.flatMat.map.source?.data?.close?.();}P.flatMat.dispose();}
  PATCHES = null;
  endDots();
  buildPicking = false; host.style.cursor = ''; markBuildPoint(null); buildFromUI();
}

function disposeMaterial(m){
  for(const k of TEXTURE_SLOTS) if(m[k] && m[k].isTexture) m[k].dispose();
  m.dispose();
}

async function startPatches(res, gid, early){
  importedScene=null;endPatches();
  detachHTMLImports();if(world){ scene.remove(world); world.traverse(o => { if(o.geometry) o.geometry.dispose(); }); }
  dropBakes();
  buildLamps([]);
  world = new THREE.Group();
  world.name = 'patches';
  scene.add(world);restoreHTMLImports();
  syncTerrainAfterWorldChange(false);
  window.dispatchEvent(new CustomEvent('scene3d',{detail:{source:'generated-patches'}}));
  worldBase = worldParts = null;
  const g = scene.getObjectByName('grid'); if(g) scene.remove(g);
  const [Wm, Hm] = res.size_m, P = res.patch_m;
  const hugeMap=Wm*Hm>LARGE_MAP_DOTS_MAX_M2;
  PATCHES = { gid, plan: res.plan, base: res.base_sig, size: [Wm, Hm], items: new Map(), mats: new Map(), oldMats:new Set(), loading: 0,
              flat: new THREE.Group(), flatMat: null, flatAlphaTex: null, roadMaskTex: null, timer: null, focusAt: 0, focusPos:null, finished: false, cancelled:false, dotsSkipped:hugeMap&&DOTS_PREF.look==='dots', job: null };
  PATCHES.flat.name = 'Map texture (far)';
  world.add(PATCHES.flat);
  // the flat map: every 1 km square of it, the texture's part on each (plain grey until
  // the picture is in: the view does not wait for it). Subdivided lightly (~80 m grid) so
  // roads curve smoothly over terrain with opaque alphaTest road cutout and high FPS.
  PATCHES.flatMat = new THREE.MeshStandardMaterial({ color: 0x55595e, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  syncPatchFlatSeaCutout();
  if(SEA.show){
    if(!seaDetection && SEA.areaKey){
      loadAutoSeaForArea({ key: SEA.areaKey, width: SEA.areaW || Math.round(Wm), height: SEA.areaH || Math.round(Hm), mpp: SEA.areaMpp || 1.0 });
    } else if(seaDetection && !seaMaskMesh){
      applySeaMaskTexture();
    } else {
      applySeaState();
    }
  }
  const mine = PATCHES;
  loadTexture(res.ground).then(tex => {
    if(PATCHES !== mine||mine.cancelled){tex.dispose();tex.source?.data?.close?.();return;}
    tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=Math.min(hugeMap?4:8,renderer.capabilities.getMaxAnisotropy());
    mine.flatMat.map = tex; mine.flatMat.color.set(0xffffff); mine.flatMat.needsUpdate = true;
  }).catch(() => {});
  if(res.road_mask){
    loadTexture(res.road_mask).then(tex => {
      if(PATCHES !== mine||mine.cancelled){tex.dispose();tex.source?.data?.close?.();return;}
      tex.colorSpace = THREE.NoColorSpace;
      tex.anisotropy = Math.min(hugeMap?4:8,renderer.capabilities.getMaxAnisotropy());
      mine.roadMaskTex = tex;
      syncPatchFlatSeaCutout();
      groundVis();
      accDirty = true;
      try{ draw(); }catch(_){}
    }).catch(() => {});
  }
  const nx = Math.ceil(Wm / P - 1e-9), nz = Math.ceil(Hm / P - 1e-9);
  for(let j = 0; j < nz; j++) for(let i = 0; i < nx; i++){
    const x0 = i * P - Wm / 2, z0 = j * P - Hm / 2, x1 = Math.min(Wm / 2, x0 + P), z1 = Math.min(Hm / 2, z0 + P);
    const segX = Math.max(4, Math.min(12, Math.round((x1 - x0) / 85)));
    const segZ = Math.max(4, Math.min(12, Math.round((z1 - z0) / 85)));
    const pos = [], nrm = [], uv = [], idx = [];
    for(let gz = 0; gz <= segZ; gz++){
      const z = z0 + (z1 - z0) * (gz / segZ);
      const vCoord = 1 - (z + Hm / 2) / Hm;
      for(let gx = 0; gx <= segX; gx++){
        const x = x0 + (x1 - x0) * (gx / segX);
        pos.push(x, -0.02, z);
        nrm.push(0, 1, 0);
        uv.push((x + Wm / 2) / Wm, vCoord);
      }
    }
    const stride = segX + 1;
    for(let gz = 0; gz < segZ; gz++){
      for(let gx = 0; gx < segX; gx++){
        const a = gz * stride + gx, b = a + stride, c = b + 1, d = a + 1;
        idx.push(a, b, c, a, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    const sq = new THREE.Mesh(geo, PATCHES.flatMat);
    sq.castShadow = false;
    sq.receiveShadow = true;
    sq.name = `flat_${i}_${j}`;
    PATCHES.flat.add(sq);
  }
  _drapePatchFlatToTerrain();
  updatePatches(res);
  if(hugeMap){endDots();if(early)early.then(d=>{if(d)disposeDots(d);}).catch(()=>{});}
  else showDots(gid,false,early);
  frame(new THREE.Vector3(0, 0, 0), Math.min(900, Math.max(Wm, Hm) / 2));
  // Allow zooming all the way out over large city/terrain maps without clipping
  controls.maxDistance = Math.min(120000, Math.max(controls.maxDistance || 0, 8000, Math.hypot(Wm, Hm) * 2.5));
  if(camera.far < controls.maxDistance * 2.5){
    camera.far = Math.min(250000, Math.max(40000, controls.maxDistance * 2.5));
    camera.updateProjectionMatrix();
  }
  PATCHES.onMove = () => { patchesTick(); patchFocus(); };
  controls.addEventListener('change', PATCHES.onMove);
  PATCHES.timer = setInterval(patchPoll, 2500);
  buildFromUI();
}

// a newer plan (Update view): the same patches, built from the new settings; a patch whose
// file changed is swapped when the new one is in, the others stay as they are
function updatePatches(res){
  PATCHES.plan = res.plan;
  if(res.base_sig!==PATCHES.base){PATCHES.base=res.base_sig;if(!PATCHES.oldMats)PATCHES.oldMats=new Set();for(const m of PATCHES.mats.values())PATCHES.oldMats.add(m);PATCHES.mats=new Map();prunePatchMaterials(PATCHES.oldMats,PATCHES);}
  PATCHES.finished = false;
  patchStates(res);
}

function patchStates(s){
  for(const p of s.patches){
    let it = PATCHES.items.get(p.id);
    if(!it){ it = { id: p.id, m: p.m, obj: null, objUrl: null, lamps: [] }; PATCHES.items.set(p.id, it); }
    it.state = p.state; it.url = p.url;
  }
  groundVis();
}

async function patchPoll(){
  if(!PATCHES || PATCHES.polling) return;
  if(PATCHES.finished){ return; }
  PATCHES.polling = true;
  try{
    const r = await fetch('/api/patches/state/' + PATCHES.plan);
    if(r.ok && PATCHES){
      const s = await r.json();
      if(s.plan === PATCHES.plan){
        patchStates(s);
        patchesTick();
        if(s.ready !== PATCHES.shownReady){ PATCHES.shownReady = s.ready; patchNote(s); }
        if(PATCHES.job){
          if(s.error){ PATCHES.job.done(false, s.error); PATCHES.job = null; }
          else if(s.finished){
            const failed = s.patches.filter(p => p.state === 'failed').length;
            PATCHES.job.done(!failed, `${s.ready} patches built in ${Math.round(s.elapsed)} s`
              + (failed ? `, ${failed} could not be built` : '') + ` (${s.workers} at a time)`);
            PATCHES.job = null;
          }else PATCHES.job.set(patchLine(s), s.ready / Math.max(1, s.total), s.left);
        }
        if(s.finished && !PATCHES.finished){ PATCHES.finished = true; PATCHES.pin = null; buildPicking = false; markBuildPoint(null); buildFromUI(); }
      }
    }
  }catch(_){}
  if(PATCHES) PATCHES.polling = false;
}

// the camera moved: the server builds the patches nearest it first (at most once a second)
function patchFocus(){
  if(!PATCHES || PATCHES.finished) return;
  const now = performance.now();
  if(now-PATCHES.focusAt<2000)return;
  const t=controls.target,at=PATCHES.pin||[t.x,t.z];
  if(PATCHES.focusPos&&Math.hypot(at[0]-PATCHES.focusPos[0],at[1]-PATCHES.focusPos[1])<50)return;
  PATCHES.focusAt=now;PATCHES.focusPos=[at[0],at[1]];
  fetch('/api/patches/focus/' + PATCHES.plan, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ camera: at }) }).catch(() => {});
}

const patchDist = (m, x, z) => Math.hypot(Math.max(m[0] - x, 0, x - m[2]), Math.max(m[1] - z, 0, z - m[3]));

// which patches the view holds: the built ones near where you look, nearest first
function evictPatchFor(targetDist,incomingBytes=0,excludeId=null,reserveSlot=false){
  if(!PATCHES)return false;const t=controls.target;let evicted=false;
  for(;;){const {count,bytes}=loadedPatchStats(),pressure=heapPressureHigh();
    const slotOver=count+(reserveSlot?1:0)>PATCH_MAX_LOADED,byteOver=bytes+incomingBytes>PATCH_BUDGET_BYTES;
    if(!pressure&&!slotOver&&!byteOver)break;if(count<=1)break;
    const candidates=[];for(const it of PATCHES.items.values())if(it.obj&&it.id!==excludeId)candidates.push({it,d:patchDist(it.m,t.x,t.z)});
    if(!candidates.length)break;candidates.sort((a,b)=>(b.d-a.d)||((a.it.lastUsed||0)-(b.it.lastUsed||0)));
    const victim=candidates[0];if(!pressure&&victim.d<=targetDist&&!byteOver)break;
    unloadPatch(victim.it,{quiet:true});evicted=true;
  }return evicted;
}
function patchesTick(){
  if(!PATCHES||webglLost)return;
  const t=controls.target,now=performance.now(),want=[];let unloaded=false;
  for(const it of PATCHES.items.values()){
    const d=patchDist(it.m,t.x,t.z);
    if(it.obj&&d>PATCH_FAR){unloadPatch(it,{quiet:true});unloaded=true;}
    else if(it.obj&&d<PATCH_NEAR)it.lastUsed=now;
    if(it.url&&d<PATCH_NEAR&&it.objUrl!==it.url&&it.failedUrl!==it.url&&!it.loading)want.push([d,it]);
  }
  if(heapPressureHigh()&&evictPatchFor(0,0))unloaded=true;
  if(unloaded){groundVis();patchLamps();heavyLod?.release?.();batchDraw?.dispose?.();occlusion?.reset?.();renderer?.renderLists?.dispose?.();bvhFor=null;poolAt=null;}
  want.sort((a,b)=>a[0]-b[0]);
  for(const [d,it] of want){
    if(PATCHES.loading>=PATCH_LOADS)break;
    const {count,bytes}=loadedPatchStats();
    if(count+PATCHES.loading>=PATCH_MAX_LOADED||bytes>=PATCH_BUDGET_BYTES||heapPressureHigh()){
      evictPatchFor(d,0,it.id,true);
      const after=loadedPatchStats();
      if(after.count+PATCHES.loading>=PATCH_MAX_LOADED&&after.count>0)continue;
    }
    loadPatch(it);
  }
}

async function loadPatch(it){
  const P = PATCHES, url = it.url;
  it.loading = true; P.loading++;
  try{
    const gltf = await new GLTFLoader().loadAsync(url);
    if(PATCHES!==P||P.cancelled||webglLost||patchDist(it.m,controls.target.x,controls.target.z)>PATCH_FAR){disposeDetachedScene(gltf.scene,PATCHES===P?P:null);return;}
    const spare=new Set(),newMats=new Set();
    gltf.scene.traverse(o => {
      if(!o.isMesh) return;
      const swap = m => {
        const have = P.mats.get(m.name);
        if(have&&have!==m){spare.add(m);return have;}
        if(!have){P.mats.set(m.name,m);newMats.add(m);}
        return m;
      };
      o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
    });
    if(newMats.size)await loadRelief(gltf,{onlyMats:newMats});
    if(PATCHES!==P||P.cancelled||webglLost||patchDist(it.m,controls.target.x,controls.target.z)>PATCH_FAR){
      for(const m of newMats)if(P.mats.get(m.name)===m)P.mats.delete(m.name);
      disposeDetachedScene(gltf.scene,PATCHES===P?P:null);
      prunePatchMaterials(new Set([...spare,...newMats]),PATCHES===P?P:null);return;
    }
    if(spare.size){const {keepTex,keepSrc}=buildKeepSets(P.mats.values());for(const m of spare)disposeMaterialSafe(m,keepTex,keepSrc);}
    prepare(gltf.scene);
    gltf.scene.name = 'patch_' + it.id;
    const old = it.obj;
    world.add(gltf.scene);
     _drapeSubtreeToTerrain(gltf.scene);
    it.obj=gltf.scene;it.objUrl=url;it.bytes=estimateObjectBytes(gltf.scene);it.lastUsed=performance.now();
    if(old)dropPatchObject(old);
    evictPatchFor(patchDist(it.m,controls.target.x,controls.target.z),0,it.id);
    groundVis();
    try{
      const r = await fetch(url.replace(/\.glb$/, '.json'));
      it.lamps = r.ok ? ((await r.json()).lamps || []) : [];
    }catch(_){ it.lamps = []; }
    patchLamps();
    bvhFor = null; poolAt = null;
    applyBake();
  }catch(e){
    it.failedUrl = url;
  }finally{
    it.loading=false;P.loading--;
    if(PATCHES===P&&!webglLost)patchesTick();
  }
}

function dropPatchObject(obj){
  world.remove(obj);
  const mats = new Set();
  obj.traverse(o=>{if(o.geometry){o.geometry.disposeBoundsTree?.();o.geometry.dispose?.();}if(o.isMesh)for(const m of [].concat(o.material||[]))if(m)mats.add(m);});
  if(PATCHES?.oldMats)for(const m of PATCHES.oldMats)mats.add(m);
  prunePatchMaterials(mats,PATCHES);
}

function unloadPatch(it,opts){
  if(!it.obj)return;dropPatchObject(it.obj);
  it.obj=null;it.objUrl=null;it.lamps=[];it.bytes=0;it.lastUsed=0;
  if(!opts?.quiet){groundVis();patchLamps();heavyLod?.release?.();batchDraw?.dispose?.();occlusion?.reset?.();renderer?.renderLists?.dispose?.();bvhFor=null;poolAt=null;}
}

// the street lamps of the patches in the view
function patchLamps(){
  if(!PATCHES)return;const all=[];
  for(const it of PATCHES.items.values())if(it.obj)all.push(...it.lamps);
  buildLamps(all);
}

// ----------------------------------------------------------------- the map as dots while it is built
// While its 3D model is built, the map shows as dots (server.py /api/points,
// app/pointcloud.py): the road, the sidewalks and the blocks at their heights and
// the placed objects as clouds standing up from them, coloured by height (blue on
// the road, cyan on the paving, green to yellow up the objects) or in the map's own
// colours. They come in 1 km squares, one for each patch: a square's dots give way
// to its patch when that comes in, and come back where it goes again (far off). A
// light sweeps over the squares being built. Round dots, each about as wide as they
// are apart, drawn without blending or sorting, so a few million cost little; one
// right by the camera is at most DOT_MAX_PX across.
const DOT_MAX_PX = 24;
const DOTS_PREF = { look: 'dots', colours: 'height' };
try{ Object.assign(DOTS_PREF, JSON.parse(localStorage.getItem('rta.dots') || '{}')); }catch(_){}
const DOTS_U = { uTime: { value: 0 }, uHeight: { value: 1 }, uMaxH: { value: 1 }, uCell: { value: 1000 }, uLift: { value: 1 } };
let DOTS = null, dotTex = null;

function dotTexture(){
  if(dotTex) return dotTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#fff'; g.beginPath(); g.arc(32, 32, 30, 0, Math.PI * 2); g.fill();
  dotTex = new THREE.CanvasTexture(c);
  return dotTex;
}

function dotMaterial(size,building=0){
  const m = new THREE.PointsMaterial({ size, sizeAttenuation: true, vertexColors: true, alphaMap: dotTexture(), alphaTest: 0.5 });
  m.userData.uBuild = { value: building };
  m.onBeforeCompile = sh => {
    sh.uniforms.uBuild = m.userData.uBuild;
    for(const k of Object.keys(DOTS_U)) sh.uniforms[k] = DOTS_U[k];
    sh.vertexShader = 'varying vec3 vWorld;\n' + sh.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;')
      .replace('#include <fog_vertex>', `gl_PointSize = clamp( gl_PointSize, 1.0, ${DOT_MAX_PX.toFixed(1)} );\n\t#include <fog_vertex>`);
    sh.fragmentShader = 'varying vec3 vWorld;\nuniform float uBuild, uTime, uHeight, uMaxH, uCell, uLift;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', `
	diffuseColor.rgb *= pow( vColor.rgb, vec3( 2.2 ) );          // the dots' colours are sRGB bytes
	if ( uHeight > 0.5 ) {
		// by height: how high on a log scale (a kerb's 10 cm shows, and so does a 20 m tree)
		float L = dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
		float t = clamp( log( 1.0 + max( vWorld.y, 0.0 ) / 0.05 ) / log( 1.0 + max( uMaxH, 0.2 ) / 0.05 ), 0.0, 1.0 );
		vec3 c = t < 0.33 ? mix( vec3( 0.01, 0.07, 0.65 ), vec3( 0.0, 0.5, 0.62 ), t / 0.33 )
		       : t < 0.66 ? mix( vec3( 0.0, 0.5, 0.62 ), vec3( 0.12, 0.7, 0.1 ), ( t - 0.33 ) / 0.33 )
		       : mix( vec3( 0.12, 0.7, 0.1 ), vec3( 1.0, 0.8, 0.03 ), ( t - 0.66 ) / 0.34 );
		diffuseColor.rgb = c * ( 0.3 + 1.6 * L );                // markings brighter, the paving a step behind the road
	}
	if ( uBuild > 0.0 ) {
		// being built: a band of light sweeping across the square, and a slow pulse
		float s = fract( ( vWorld.x + vWorld.z ) / ( 0.7 * uCell ) - uTime * 0.25 );
		float band = 1.0 - smoothstep( 0.0, 0.06, abs( s - 0.5 ) );
		diffuseColor.rgb = diffuseColor.rgb * ( 1.0 + 0.25 * uBuild * sin( uTime * 2.5 ) ) + uBuild * band * vec3( 0.45, 0.9, 1.0 );
	}
	diffuseColor.rgb = clamp(diffuseColor.rgb * uLift, vec3(0.0), vec3(6.0)); // cap shader brightness`);
  };
  m.customProgramCacheKey = () => 'dots1';
  return m;
}

// the dots of a generation, for its 3D model as the settings are now (null: none)
async function loadDots(gid){
  const r = await fetch('/api/points', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...window.exportSettings(), generation: gid }) });
  if(r.status===413) return null;
  if(!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || 'the dots could not be made');
  const buf = await r.arrayBuffer();
  const n = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  const pos = new Float32Array(buf, 4 + n, head.count * 3), col = new Uint8Array(buf, 4 + n + head.count * 12, head.count * 3);
  const group = new THREE.Group(); group.name = 'Map as dots';
  const idleMat=dotMaterial(head.spacing_m*1.25,0),buildMat=dotMaterial(head.spacing_m*1.25,1);
  const cells = new Map();
  for(const c of head.cells){
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos.subarray(c.start * 3, (c.start + c.count) * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col.subarray(c.start * 3, (c.start + c.count) * 3), 3, true));
    geo.computeBoundingSphere();
    const pts = new THREE.Points(geo, idleMat);
    pts.name = 'dots_' + c.id; pts.frustumCulled = true;
    group.add(pts); cells.set(c.id, pts);
  }
  return { gid, head, group, cells, idleMat, buildMat, building: new Set(), all: false };
}

// the map as dots while it is built: shown at once (the server makes them in seconds)
async function showDots(gid, all, early){
  endDots();
  if(DOTS_PREF.look !== 'dots') return null;
  const mine = DOTS = { gid, loading: true };
  try{
    const d = early ? await early : await loadDots(gid);
    if(!d){ if(DOTS===mine)DOTS=null; return null; }
    if(DOTS !== mine){ disposeDots(d); return null; }
    DOTS = d; d.all = all;
    DOTS_U.uMaxH.value = Math.max(1, d.head.max_h); DOTS_U.uCell.value = d.head.patch_m;
    DOTS_U.uHeight.value = DOTS_PREF.colours === 'height' ? 1 : 0;
    scene.add(d.group);
    const g = scene.getObjectByName('grid'); if(g) scene.remove(g);    // its lines showed between the dots
    groundVis();
    return d;
  }catch(e){
    if(DOTS === mine) DOTS = null;
    console.warn('Dots:', e);
    return null;
  }
}

function disposeDots(d){
  if(!d)return;
  if(d.group){d.group.traverse(o=>{if(o.isPoints&&o.geometry){o.geometry.disposeBoundsTree?.();o.geometry.dispose();}});
    if(d.group.parent)d.group.parent.remove(d.group);d.group=null;}
  d.idleMat?.dispose?.();d.buildMat?.dispose?.();d.idleMat=null;d.buildMat=null;d.cells?.clear?.();
  renderer?.renderLists?.dispose?.();
}

function endDots(){
  if(DOTS) disposeDots(DOTS);
  DOTS = null;
}

// which squares show dots, which the flat texture: the dots wherever no patch is in
// (all of them while one whole model is built), else the flat squares as before
function groundVis(){
  const dots = DOTS && DOTS.group && !DOTS.suspended;
  const terrainActive = !!(TERRAIN_3D.mesh && TERRAIN_3D.visible && TERRAIN_3D.grid);
  const waitRoadMask = terrainActive && PATCHES && !PATCHES.roadMaskTex;
  if(dots){
    for(const [id, pts] of DOTS.cells){
      const it = PATCHES && PATCHES.items.get(id);
      pts.visible = !(it && it.obj);
      const nextMat=(DOTS.all||(it&&it.state==='building'))?DOTS.buildMat:DOTS.idleMat;
      if(nextMat&&pts.material!==nextMat)pts.material=nextMat;
    }
  }
  if(PATCHES) for(const sq of PATCHES.flat.children){
    const it = PATCHES.items.get(sq.name.slice(5));
    sq.visible = !waitRoadMask && !(it && it.obj) && !dots;
  }
  if(PATCHES?.flat) PATCHES.flat.visible = !waitRoadMask && !dots;
}

// ----------------------------------------------------------------- build from a point
// Which part of a big map is built first: where you look, or a point you pick (it
// stays first until you go back to following the view). A beam marks it.
let buildPicking = false, buildMark = null;

function markBuildPoint(p){
  if(buildMark){ scene.remove(buildMark); buildMark.traverse(o => { if(o.geometry) o.geometry.dispose(); if(o.material) o.material.dispose(); }); buildMark = null; }
  if(!p) return;
  buildMark = new THREE.Group(); buildMark.name = 'Build from here';
  const ring = new THREE.Mesh(new THREE.RingGeometry(18, 24, 48), new THREE.MeshBasicMaterial({ color: 0xffb020, side: THREE.DoubleSide, toneMapped: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.6;
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 160, 12, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffb020, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false }));
  beam.position.y = 80;
  buildMark.add(ring, beam);
  buildMark.position.set(p.x, 0, p.z);
  scene.add(buildMark);
}

function buildFromUI(){
  const b = $('#btnBuildFrom');
  if(!b) return;
  b.hidden = !PATCHES || PATCHES.finished;
  b.textContent = buildPicking ? 'Click the map where to build first…' : PATCHES && PATCHES.pin ? 'Follow the view again' : 'Build from a point';
}

// the last part of the frame: the dots' clock and brightness
function dotsTick(){
  if(!DOTS || !DOTS.group) return;
  DOTS_U.uTime.value = performance.now() / 1000;
  const exp=Number.isFinite(renderer?.toneMappingExposure)?renderer.toneMappingExposure:1;
  DOTS_U.uLift.value=THREE.MathUtils.clamp(1/Math.max(exp,1e-2),0.1,40);
}

// the parts of the model the server builds again on their own (app/model3d.py)
const PART_NAMES = { surfaces: 'the road surfaces', paving: 'the paving (sidewalks, kerbs, blocks and islands)', objects: 'the objects and street lamps',
                     decals: 'the decals', lanes: 'the lanes' };

// the changed parts (the server's partial model) in place of the view's own: every mesh
// whose material belongs to a part built again goes (the materials carry their part's
// name), and the new ones come in, a road part (painted lanes or decals) into the road
// object; the rest of the scene, the camera and the bakes stay
async function swapParts(res, job){
  const parts = new Set(res.partial.replace);
  if(!parts.size) return;
  let gltf = null;
  if(res.partial.url){
    if(job) job.set(`loading the changed parts into the view${res.partial.bytes ? ` (${(res.partial.bytes / 1048576).toFixed(1)} MB)` : ''}`, null);
    gltf = await new GLTFLoader().loadAsync(res.partial.url);
  }
  const gone = [];
  world.traverse(o => { if(o.isMesh && [].concat(o.material).some(m => m && m.userData && parts.has(m.userData.part))) gone.push(o); });
  for(const o of gone){
    let p = o.parent;
    p.remove(o);
    if(o.geometry) o.geometry.dispose();
    while(p && p !== world && !p.isMesh && !p.children.length){ const up = p.parent; up.remove(p); p = up; }   // groups left empty
  }
  if(gltf){
    await loadRelief(gltf);
    prepare(gltf.scene);
    const road = world.children.find(c => c.name === 'Road');
    for(const node of [...gltf.scene.children]){
      if(node.name === 'Road' && road && !road.isMesh){
        const ms = []; node.traverse(o => { if(o.isMesh) ms.push(o); });
        ms.forEach(m => road.add(m));                                     // part of the road object
      }else world.add(node);
    }
  }
  if(parts.has('objects')) buildLamps(res.lamps || []);
  bvhFor = null;                                                          // focusing finds the new surfaces
  poolAt = null;
  applyBake();
}

// a scene built from other settings (materials, the 3D model settings, a newer
// texture) than the current ones: Update view says so
function staleCheck(){
  attachRoadObjects();                                               // a build has just been recorded: the road's own objects go on it
  const b = $('#btnScene3dUpdate');
  if(!b) return;
  const stale = !!(world && builtFrom && !LARGE_ROAD_SCENE && buildKey() !== builtFrom);
  b.classList.toggle('attention', stale);
  b.title = stale ? 'The materials or settings changed since this scene was built: update it, keeping the camera'
                  : 'Build the scene again with the current materials and settings, keeping the camera';
  const n = $('#scene3dStale');
  if(n) n.hidden = !stale;
}

function prepare(root){
  // roads close to each other in height are kept apart in depth, the textures kept
  // sharp at grazing angles, and the objects, sidewalks and kerbs cast shadows
  const aniso = renderer.capabilities.getMaxAnisotropy();
  root.traverse(o => {
    if(!o.isMesh) return;
    const importedObject = isImportedObjectMesh(o,root);
    o.receiveShadow = true;
    const name = (o.material && o.material.name) || '';
    const part = (o.parent && o.parent.name) || o.name || '';
    o.castShadow = !/^Road|Markings/.test(part) && !/^Road|Block_paving|RoadMarkings/.test(name) && ![].concat(o.material).every(m=>m.transparent && m.opacity<1);
    for(const m of [].concat(o.material)){
      if(m.userData.water_surface&&m.normalMap&&!waterTextures.has(m.normalMap)){const t=m.normalMap;waterTextures.add(t);t.addEventListener('dispose',()=>waterTextures.delete(t));}
      const rel = RELIEF.get(m);
      if(m.userData.surface_relief&&!rel){
        const s = m.userData.surface_relief;
        if(s.channel === 3) useSingleTextureRelief(m, s);       // from a merged HTML export
        else RELIEF.set(m,{map:m.roughnessMap,depth:s.depth_m,drift:0});
      }
      for(const t of [m.map, m.normalMap, m.roughnessMap, ...(rel && rel.mix ? [rel.mix.map, rel.mix.normal, rel.mix.orh] : [])])
        if(t) t.anisotropy = aniso;
      // the street surfaces, as built: what Wet roads starts from
      if(!importedObject && !m.userData.building_material && /^(Road|Sidewalk|Kerb|Block|Bridge)/.test(m.name) && !m.userData.dry)
        m.userData.dry = { colour: m.color.clone(), roughness: m.roughness, normalScale: m.normalScale ? m.normalScale.clone() : null,
                           paint: /Markings/.test(m.name) };
      if(!importedObject && /Road_fill|Road_interchange/.test(m.name)){
        // laid just under the road strips: kept behind them, but never pushed as far as the land
        m.polygonOffset = true; m.polygonOffsetFactor = 0.5; m.polygonOffsetUnits = 2;
      }
      if(!importedObject && /RoadMarkings/.test(m.name)){
        m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -2;
      }
      // shadows as the exported viewer casts them: a one-sided material from its sun-facing faces (a
      // one-sided roof plane over an open shell shades the ground under it), a two-sided one from
      // both sides (a jar without wall thickness lets no light through; web-lighting.js)
      m.shadowSide = sunShadowSide(THREE, m);
      bakePatch(m);                                                     // can take Bake light's light
      stochasticPatch(m);                                                 // break up repeated object-material maps together
      m.needsUpdate = true;
    }
  });
  applyWet(root);
  // the rooms behind the glass last: their step goes on top of the bake and texture steps above
  windowGlow(root);
}

// Wet roads: water darkens the surfaces (paint less, it soaks up little), makes them
// glossy so the lamps and the sky shine in them, and fills the fine grain. Applied to
// the materials themselves, so the photo render has it too; the photo also traces the
// water over them and the puddles (wetStreet: see wetForPhoto)
function applyWet(root = world){
  if(!root) return;
  const w = LIGHT.wet;
  root.traverse(o => {
    if(!o.isMesh || isImportedObjectMesh(o,root)) return;
    for(const m of [].concat(o.material)){
      const d = m.userData.dry;
      if(!d) continue;
      m.wetStreet = true;                                               // read by the path tracer only
      m.color.copy(d.colour).multiplyScalar(1 - (d.paint ? 0.15 : 0.35) * w);
      m.roughness = d.roughness * (1 - 0.82 * w);
      if(d.normalScale) m.normalScale.copy(d.normalScale).multiplyScalar(1 - 0.6 * w);
    }
  });
}

// ----------------------------------------------------------------- depth of field
// Where the lens is focused: on what is in the middle of the view (found once the camera
// has stopped for a moment, then eased to, as a camera's autofocus does), or at a fixed
// distance, picked by clicking a spot. Rays are cast against the scene's surfaces, indexed
// the first time (three-mesh-bvh), so it is quick on a whole city too
let focusNow = null, focusAim = null, focusMoved = 0, focusBusy = false, bvhFor = null, bvhLib = null;
const focusSeen = new THREE.Matrix4(), focusRay = new THREE.Raycaster();

async function indexScene(){
  if(!world) return false;
  if(!bvhLib) bvhLib = await import('three-mesh-bvh');
  if(bvhFor !== world){
    world.traverse(o => {
      if(!o.isMesh || o.isInstancedMesh || !o.geometry || o.geometry.boundsTree) return;
      o.geometry.computeBoundsTree = bvhLib.computeBoundsTree; o.geometry.computeBoundsTree();
      o.raycast = bvhLib.acceleratedRaycast;
    });
    bvhFor = world;
  }
  return true;
}

// the distance to the first surface along the view through ndc (x, y from -1 to 1), or null
function surfaceAt(x, y){
  if(!world || bvhFor !== world) return null;
  camera.updateMatrixWorld();
  focusRay.setFromCamera(new THREE.Vector2(x, y), camera);
  focusRay.firstHitOnly = true;
  const hit = focusRay.intersectObject(world, true)[0];
  return hit ? hit.distance : null;
}

// the focus distance now (metres); now: worked out at once (for the photo), not eased
function focusDistance(now = false){
  if(DOF.focus === 'fixed') return Math.max(0.3, +DOF.distance || 25);
  const t = performance.now();
  if(!focusSeen.equals(camera.matrixWorld)){ focusSeen.copy(camera.matrixWorld); focusMoved = t; focusAim = null; }
  if((now || (focusAim === null && t - focusMoved > 150)) && !focusBusy){
    if(bvhFor === world){
      const d = surfaceAt(0, 0);
      focusAim = d === null ? 2000 : d;                                 // the sky: far away
    }else if(world){
      focusBusy = true;
      indexScene().then(() => { focusBusy = false; focusAim = null; focusMoved = 0; });
    }
  }
  if(focusAim !== null){
    if(focusNow === null || now) focusNow = focusAim;
    else focusNow *= Math.pow(focusAim / focusNow, 0.2);              // eased, as an autofocus pulls
  }
  if(focusNow === null) focusNow = camera.position.distanceTo(controls.target);
  const v = $('#dofFocusVal');
  if(v){ const txt = focusNow >= 1000 ? 'now: far' : `now ${focusNow < 10 ? focusNow.toFixed(1) : Math.round(focusNow)} m`; if(v.textContent !== txt) v.textContent = txt; }
  return focusNow;
}

// the camera the photo traces: with depth of field, a physical camera (the same view, its
// lens open to the f-stop, focused as the live view is)
async function photoCamera(){
  if(!DOF.on) return camera;
  const { PhysicalCamera } = await import('three-gpu-pathtracer');
  if(DOF.focus === 'auto' && await indexScene()) focusAim = null;   // focused on what is in the middle now
  const c = new PhysicalCamera(camera.fov, camera.aspect, camera.near, camera.far);
  c.position.copy(camera.position); c.quaternion.copy(camera.quaternion);
  c.filmGauge = camera.filmGauge; c.zoom = camera.zoom;
  c.updateProjectionMatrix(); c.updateMatrixWorld();
  c.fStop = DOF.fstop; c.focusDistance = focusDistance(true); c.apertureBlades = 0;
  return c;
}

// ----------------------------------------------------------------- photo render
// Path traced: light bounces between the surfaces, soft shadows from the sun
// and the sky, and the lamps near the view as real lights. It sharpens for as
// long as nothing moves; moving the camera returns to the live view.
// the path tracer, made once and shared by the photo and the bake
async function pathTracer(){
  const { WebGLPathTracer } = await import('three-gpu-pathtracer');
  if(!photo){
    const pt = new WebGLPathTracer(renderer);
    try{
      const { createBVHWorker } = await import('./bvh-worker.js');
      pt.setBVHWorker(createBVHWorker());
    }catch(_){}
    pt.renderDelay = 0; pt.fadeDuration = 0; pt.minSamples = 0;
    pt.rasterizeScene = false; pt.dynamicLowRes = false;
    pt.bounces = 5; pt.filterGlossyFactor = 0.5;
    pt.tiles.set(2, 2);
    photo = { pt, on: false };
    if(NO_TREE) pt._pathTracer.material.setDefine('LIGHT_TREE', 0);
    // on screen: the denoised picture once there is one, else the samples so far, with the
    // glow and the look as the live view has them
    pt.renderToCanvasCallback = (target, r, quad) => {
      if(DENOISE && photo.clean && photo.clean.shown) quad.material.map = photo.clean.out.texture;
      if(photo.plain){
        // as the path tracer draws it itself (no glow, no look): see photoHealth
        const auto = r.autoClear;
        r.autoClear = false; quad.render(r); r.autoClear = auto;
      }else presentPhoto(r, quad);
    };
  }
  return photo.pt;
}

// the scene as the tracer sees it: Blender's sky (or the night sky as a cube), and the
// lamps as real lights, every one up to the nearest lampCount to `around` (the tracer's
// light tree picks those likely to light each point); with lampMeshes, the lamps as
// whole meshes too (instances are not traced). Undone by unstage
function stage({ lampMeshes = true, around = controls.target, lampCount = PHOTO_LAMPS } = {}){
  const st = { env: scene.environment, bg: scene.background, envI: scene.environmentIntensity, cube: null };
  if(skyNow){
    // Blender's sky as the tracer's light from all round, without the sun's disc (the sun is
    // its own light), and with the disc as what the camera sees
    scene.environment = skyNow.plain; scene.background = skyNow.disc;
  }else{
    const cube = new THREE.WebGLCubeRenderTarget(512, { type: THREE.HalfFloatType });
    new THREE.CubeCamera(1, 10000, cube).update(renderer, envScene);
    st.cube = cube;
    scene.environment = cube.texture; scene.background = cube.texture;
  }
  hemi.visible = false;
  if(stars) stars.visible = false;                                    // points are not traced: the sky has its own
  const extra = new THREE.Group();
  if(lamps){
    lamps.group.visible = false;
    if(lampMeshes){
      const merged = (geo, mat) => {
        const parts = [], m = new THREE.Matrix4();
        for(let i = 0; i < lamps.items.length; i++){ lamps.poles.getMatrixAt(i, m); parts.push(geo.clone().applyMatrix4(m)); }
        return new THREE.Mesh(mergeGeometries(parts), mat);
      };
      extra.add(merged(lamps.poles.geometry, lamps.metalMat), merged(lamps.heads.geometry, lamps.headMat));
    }
    if(lamps.level > 0){
      const near = lamps.items.map(it => [it.foot.distanceTo(around), it]).sort((a, b) => a[0] - b[0]).slice(0, lampCount);
      for(const [, it] of near){
        const s = new THREE.SpotLight(LIGHT.colour, LAMP.candela * lamps.level, 0, 1.15, 0.85, 2);
        s.position.copy(it.head);
        s.target.position.copy(it.head).addScaledVector(it.dir, 2.0).setY(it.foot.y - 1);
        extra.add(s, s.target);
      }
    }
  }
  scene.add(extra);
  st.extra = extra;
  st.cutouts = decalCutouts();
  // every picture the tracer holds (colour, bump, roughness…) at one size: full while they fit
  const textures = new Set();
  world.traverse(o => { if(o.isMesh) for(const m of [].concat(o.material)) for(const k of TEXTURE_SLOTS) if(m[k]) textures.add(m[k]); });
  const tsize = textures.size > 160 ? 256 : textures.size > 48 ? 512 : 1024;
  photo.pt.textureSize.set(tsize, tsize);
  return st;
}

// For the tracer, a see-through picture (a decal) also gets its alpha as a picture of its own
// (alphaMap, kept in the colour channels) and an alpha test: its clear parts are left out
// every time, whatever the graphics card makes of the picture's own alpha or of the random
// numbers the tracer's see-through test draws. The live view keeps the material as it was
const cutCache = new WeakMap();
function cutoutOf(tex){
  const img = tex && tex.image;
  if(!img || !img.width) return null;
  let c = cutCache.get(img);
  if(c === undefined){
    c = null;
    try{
      const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
      const g = cv.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, cv.width, cv.height), px = d.data;
      let clear = 0;
      for(let i = 0; i < px.length; i += 4){ const a = px[i + 3]; if(a < 250) clear++; px[i] = px[i + 1] = px[i + 2] = a; px[i + 3] = 255; }
      if(clear){
        g.putImageData(d, 0, 0);
        c = new THREE.CanvasTexture(cv);
        c.colorSpace = THREE.NoColorSpace; c.flipY = tex.flipY;
        c.wrapS = tex.wrapS; c.wrapT = tex.wrapT;
      }
    }catch(_){ c = null; }
    cutCache.set(img, c);
  }
  return c;
}
function decalCutouts(){
  const done = [];
  if(!world) return done;
  world.traverse(o => {
    if(!o.isMesh) return;
    for(const m of [].concat(o.material)){
      if(!m.transparent || !m.map || m.alphaMap || m.alphaTest || done.some(d => d[0] === m)) continue;
      const cut = cutoutOf(m.map);
      if(!cut) continue;
      done.push([m]);
      m.alphaMap = cut; m.alphaTest = 0.02;
    }
  });
  return done;
}

function unstage(st){
  if(!st) return;
  if(st.cutouts){ for(const [m] of st.cutouts){ m.alphaMap = null; m.alphaTest = 0; m.needsUpdate = true; } st.cutouts = null; }
  scene.environment = st.env; scene.background = st.bg; scene.environmentIntensity = st.envI;
  hemi.visible = true;
  if(stars) stars.visible = true;
  if(lamps) lamps.group.visible = true;
  if(st.extra){ scene.remove(st.extra); st.extra.traverse(o => { if(o.geometry) o.geometry.dispose(); }); st.extra = null; }
  if(st.cube){ st.cube.dispose(); st.cube = null; }
}

async function startPhoto(onProgress = null){
  if(!world || busy || BAKE.busy) return;
  if(photo && photo.on){ stopPhoto(); return; }
  if(DOTS && DOTS.group){ DOTS.group.visible = false; DOTS.suspended = true; groundVis(); }
  busy = true;
  note('Preparing the photo render: building the ray-tracing structure of the scene…');
  await new Promise(r => setTimeout(r, 30));
  try{
    await pathTracer();
    photo.clean = null;                                                 // nothing denoised yet
    photo.checked = false; photo.retried = false;
    photo.saved = stage();
    photo.extra = photo.saved.extra;
    const t0 = performance.now();
    photo.cam = await photoCamera();
    photo.lens = DOF.on ? { radius: camera.getFocalLength() / DOF.fstop / 2000, focus: focusDistance(true) } : null;
    wetForPhoto(true);
    {
      const back = VIEW.vertical ? levelCamera(THREE, photo.cam) : null, ownUv = tracerUvSets(THREE, scene);
      try{
        if(photo.pt.setSceneAsync && photo.pt._generator?._bvhWorker){
          try{
            await photo.pt.setSceneAsync(scene, photo.cam, { onProgress: p => {
              const pct = Math.round((p || 0) * 100);
              note(`Preparing the photo render: building ray-tracing structure… ${pct} %`);
              onProgress?.(p || 0);
            }});
          }catch(_){
            photo.pt.setScene(scene, photo.cam);
          }
        }else{
          photo.pt.setScene(scene, photo.cam);
        }
      } finally { ownUv(); back?.(); }
    }
    photo.on = true; photo.started = performance.now();
    note(`Rendering the photo (set up in ${((performance.now() - t0) / 1000).toFixed(1)} s). It gets sharper while the camera stays put; Save image keeps it.`);
    $('#btnPhoto').textContent = 'Back to live view';
  }catch(e){
    stopPhoto();
    note('The photo render is not available here: ' + e.message, true);
  }
  busy = false;
}

// a pixel that is not a number or is infinite (a rare slip in the path tracer) becomes
// black, so it stays one dark dot instead of spreading; values are kept in half-float range
const SANE_GLSL = 'if(any(isnan(c)) || any(isinf(c)) || !all(lessThan(abs(c), vec3(1.0e30)))) c = vec3(0.0);\n'
                + 'c = clamp(c, 0.0, 6.0e4);';
let cleanQuad = null;
function cleanCopy(r, map){
  if(!cleanQuad) cleanQuad = new FullScreenQuad(new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, uniforms: { map: { value: null } }, depthTest: false, depthWrite: false,
    vertexShader: 'precision highp float; uniform mat4 modelViewMatrix; uniform mat4 projectionMatrix; in vec3 position; in vec2 uv; out vec2 vUv;\n'
      + 'void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'precision highp float; uniform sampler2D map; in vec2 vUv; out vec4 outColor;\n'
      + 'void main(){ ivec2 n = textureSize(map, 0); vec3 c = texelFetch(map, clamp(ivec2(vUv * vec2(n)), ivec2(0), n - 1), 0).rgb;\n'
      + SANE_GLSL + '\noutColor = vec4(c, 1.0); }' }));
  cleanQuad.material.uniforms.map.value = map;
  cleanQuad.render(r);
}

// the photo's light (linear, as traced) into a picture of its own (cleaned of invalid
// pixels), the glow added, then the look to the screen
function presentPhoto(r, quad){
  const size = r.getDrawingBufferSize(new THREE.Vector2());
  if(!photoHDR || photoHDR.width !== size.x || photoHDR.height !== size.y){
    if(photoHDR) photoHDR.dispose();
    photoHDR = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, depthBuffer: false });
  }
  const auto = r.autoClear;
  r.autoClear = false;
  r.setRenderTarget(photoHDR); r.clear();
  cleanCopy(r, quad.material.map);
  if(bloom.strength > 0){ bloom.renderToScreen = false; bloom.render(r, null, photoHDR, 0, false); }
  look.renderToScreen = true;
  look.render(r, null, photoHDR);
  r.setRenderTarget(null);
  r.autoClear = auto;
}

// the photo's water: the wet streets' film and puddles as the live view has them (the same
// amounts, the same places); none for the bake, which records the light falling on them
function wetForPhoto(on){
  if(!photo) return;
  const u = photo.pt._pathTracer.material.uniforms.wetStreets;
  if(!u) return;
  const wet = on ? LIGHT.wet : 0;
  u.value.set(wet, wet > 0 ? LIGHT.puddles * Math.min(1, wet * 1.5) : 0, STREET_Y, 0);
  // and the surfaces' relief, as deep as Surface relief says (the bake records light on flat ground)
  const r = photo.pt._pathTracer.material.uniforms.reliefPT;
  if(r) r.value.set(on ? LIGHT.relief : 0, RELIEF_U.reliefFar.value);      // faded out as far off as the live view
}

function stopPhoto(why){
  if(DOTS && DOTS.group && DOTS.suspended){ DOTS.group.visible = true; DOTS.suspended = false; groundVis(); }
  if(!photo || !photo.on) return;
  photo.on = false;
  wetForPhoto(false);
  dropClean();
  unstage(photo.saved);
  photo.saved = null; photo.extra = null;
  $('#btnPhoto').textContent = 'Render photo';
  if(why) note(why);
}

function dropClean(){
  if(!photo || !photo.clean) return;
  for(const rt of [photo.clean.albedo, photo.clean.normal, photo.clean.out]) if(rt) rt.dispose();
  photo.clean = null;
}

async function saveImage(){
  if(!renderer) return;
  const t0 = performance.now();
  window.rtaLog?.('Starting Capture Scene…', 'proc', 'Capture');
  // the photo as sharp as it is now: denoised again if it has had more samples since
  if(photo && photo.on && DENOISE && photo.pt.samples >= 1){
    const n = Math.floor(photo.pt.samples);
    if(!photo.clean || photo.clean.at < n){
      window.rtaLog?.(`Denoising path-traced frame (${n} samples)…`, 'proc', 'Capture');
      await denoisePhoto(n);
    }
  }
  window.rtaLog?.('Rendering 3D frame…', 'proc', 'Capture');
  walkSim?.quiet(true);
  try{ draw(); } finally { walkSim?.quiet(false); }
  const w = renderer.domElement.width, h = renderer.domElement.height;
  window.rtaLog?.(`Encoding PNG (${w}×${h})…`, 'proc', 'Capture');
  renderer.domElement.toBlob(b => {
    if(!b){ window.rtaLog?.('Capture Scene failed: empty PNG blob.', 'bad', 'Capture'); return; }
    const fname = `scene_${time}${photo && photo.on ? '_photo' : ''}.png`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(b);
    a.download = fname;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    const mb = (b.size / (1024 * 1024)).toFixed(2);
    const secs = ((performance.now() - t0) / 1000).toFixed(1);
    window.rtaLog?.(`Exported ${fname} (${w}×${h}, ${mb} MB) in ${secs}s`, 'ok', 'Capture');
  }, 'image/png');
}

// ----------------------------------------------------------------- drawing
function draw(){
  if(photo && photo.on){
    meshletCtrl?.setPaused(true);
    const pt = photo.pt;
    // nothing to show until the first sample: the live view stays (not a black picture) while
    // the tracer's shader compiles, which on Windows (DirectX) can take a minute or more
    pt.renderToCanvas = pt.samples > 0;
    pt.renderSample();
    if(pt.samples === 0){
      const s = Math.round((performance.now() - photo.started) / 1000);
      const msg = pt.isCompiling ? `Compiling the path tracer's shader for this graphics card… ${s} s. `
        + 'The first time in a session this can take a minute or more (on Windows especially); then the samples start.'
        : `Starting… ${s} s.`;
      if($('#photoNote').textContent !== msg) $('#photoNote').textContent = msg;
      return;
    }
    if(!photo.checked && photo.pt.samples >= 2) photoHealth();
    if(!photo.on) return;
    const n = photo.pt.samples;
    // denoised after 4 samples, then each time the samples have grown four times over
    if(DENOISE && Number.isInteger(n) && n >= (photo.clean ? photo.clean.next : 4) && !photo.denoising) denoisePhoto(n);
    const k = Math.floor(n);
    if(k && k % 4 === 0 && !photo.denoising) photoNote(k);
    return;
  }
  meshletCtrl?.setPaused(false);
  // Match the exported viewer: preserve precision over a city and close-up access inside it.
  if(depthRoot!==world){depthRoot=world;sceneDepth.setScene(world);if(world){frontFaceShadows(world);flatGroundCastsNoShadow(THREE,world);applyLayerShadows();}sunCascades?.refresh();meshletCtrl?.build(world,{force:true});}
  // A resting view whose picture is finished is shown again as it is: nothing is drawn (no
  // reflection, shadow or level-of-detail work), so a still view costs next to nothing.
  const moved = cameraMoved(), resized = bufferResized(); viewMoving = moved;
  // frame cost view (console "fps heat"): drawn in its colours instead (perf-heat.js), also while playing
  if(perfHeat?.on && !CAPTURE.busy && !webExporting){ drawHeat(moved || resized || accDirty); return; }
  ACC.rolling = waterTextures.size > 0;
  if(!moved && !resized && !accDirty && ACC.done && VIEW.sharp !== false && !floorView && !trafficOn() && !CAPTURE.busy){
    if(sunCascades && ++cascadeFrame % 30 === 0){ sunCascades.patchScene(); applyLayerShadows(); if(performance.now() - lastInput > 1500) prewarmLampShaders(); }
    if(performance.now() - lastInput > 200) batching().idle(world, 10);   // builds the shared-material batches at rest
    ACC.present(renderer); renderBlenderSelectionOutline(); return;
  }
  // the camera is still but the picture is still being refined: the batches are built meanwhile too
  // (a smaller slice), so they are ready as soon as the view moves again
  if(!moved && performance.now() - lastInput > 200) batching().idle(world, 4);
  dynResolution(moved);
  sceneDepth.update();clipReadout();
  if(!PROBE.skip.meshlet && meshletCtrl?.update(camera,host?.clientHeight||900,{isMoving:accDirty,shadows:!!(renderer.shadowMap.enabled&&sun?.castShadow)}))accDirty=true;
  fitShadow();
  assignPool();
  if(stars) stars.position.copy(camera.position);                      // as far away as the sky
  if(dofOverride){
    dof.enabled=!!dofOverride.enabled;
    if(gtao) gtao.enabled=!!(dofOverride.enabled||DOF.on);
    if(dof.enabled){
      dof.fStop=Math.max(0.7,Number(dofOverride.fstop)||DOF.fstop||2.8);
      dof.focus=Math.max(0.3,Number(dofOverride.focusDist)||25);
      if(dofOverride.camera) dof.camera=dofOverride.camera;
    }
  }else if(dof.enabled){ dof.fStop = DOF.fstop; dof.focus = focusDistance(); }
  // Simplify far detail (View): heavy meshes drawn as simpler copies while under a pixel apart (heavy-lod.js)
  // Skip objects hidden behind walls (View): heavy meshes the last frames found wholly hidden are left out of this
  // moving frame's view, their shadows kept (occlusion-cull.js); at rest, in captures, exports and photos all is drawn
  // Skip shadows the sun can't reach (View): heavy meshes the sun cannot reach are left out of the sun's shadow pictures redrawn while moving (occlusion-cull.js)
  const occOn = moved && occlusionWanted();
  if(occOn) occl().begin(world, camera, { skipGroup: occSelected(), main: VIEW.skipHidden !== false }); else occlusion?.idle();
  heavyLod ||= createHeavyLod(THREE, { isOff: () => VIEW.heavyLod === false || PROBE.skip.heavy || CAPTURE.busy || webExporting || !!(photo && photo.on) || !!meshletCtrl?.getSettings?.()?.enabled });
  const lodBack = heavyLod.apply(world, camera, host?.clientHeight || 900);
  // Objects with the same or look-alike materials drawn together while moving (View "Draw look-alike materials together"), the originals shown again before the outline (batch-draw.js)
  let batchBack = moved ? batching().apply(world, scene) : null;
  const unbatch = () => { const f = batchBack; batchBack = null; f?.(); };
  try{ mirrorPass(); }catch(e){ occlusion?.disarm(); lodBack?.(); unbatch(); throw e; }
  look.setSun(sun, camera);
  syncLumenPasses(moved);
  // straight verticals (View): drawn with the camera held level and the view shifted
  const back = VIEW.vertical && !floorView?.walk && !walkSim?.on ? levelCamera(THREE, camera) : null;
  try {
    // sharp when still (View): the resting view averaged over sub-pixel shifts (web-look.js)
    if(VIEW.sharp !== false && !floorView && !trafficOn() && !CAPTURE.busy){
      const size = renderer.getDrawingBufferSize(new THREE.Vector2());
      ACC.rolling = waterTextures.size > 0;                             // water keeps moving: keep blending
      ACC.check(camera, size, accDirty); accDirty = false;
      if(ACC.done){ unbatch(); ACC.present(renderer); renderBlenderSelectionOutline(); return; }
      ACC.jitter(camera, size);
      composer.renderToScreen = false; look.uniforms.seed.value = 1;
      try{ if(occOn) occlusion.arm(scene, camera); composer.render(); } finally { occlusion?.disarm(); composer.renderToScreen = true; ACC.unjitter(camera); }
      unbatch(); ACC.add(renderer, composer.readBuffer.texture, size); ACC.present(renderer);
      renderBlenderSelectionOutline();
    } else {
      accDirty = true;
      try{ if(occOn) occlusion.arm(scene, camera); composer.render(); } finally { occlusion?.disarm(); }
      unbatch();
      if(!CAPTURE.busy && !webExporting) renderBlenderSelectionOutline();
    }
  } finally { occlusion?.disarm(); back?.(); lodBack?.(); unbatch(); }
}
let heavyLod = null, viewMoving = false, batchDraw = null, occlusion = null;
// Skip objects hidden behind walls (View #viewSkipHidden, VIEW.skipHidden, console "occlusion on|off")
// Skip shadows the sun can't reach (View #viewSkipSunHidden, VIEW.skipSunHidden, console "occlusion sun on|off")
const occl = () => occlusion ||= createOcclusionCull(THREE, { renderer, groupOf: m => { for(let n = m; n; n = n.parent){ const id = n.userData?.road_object?.copy_id; if(id != null) return id; } return null; },
  sunLights: () => VIEW.skipSunHidden !== false && sunCascades && !PROBE.skip.shadow && renderer.shadowMap.enabled && sun && sun.visible !== false && (sun.intensity || 0) > 0 ? sunCascades.lights : null });
function occlusionWanted(){
  return (VIEW.skipHidden !== false || VIEW.skipSunHidden !== false) && !PROBE.skip.occl && !!world && !CAPTURE.busy && !webExporting && !(photo && photo.on)
    && !(meshletCtrl?.getSettings?.()?.enabled && meshletCtrl.getSettings().debugView !== 'off');
}
// selected objects are always drawn (a gizmo may be moving them)
function occSelected(){ const ids = importedSceneUI?.selectedIds || []; if(!ids.length) return null; const s = new Set(ids); return id => s.has(id); }
function setSkipHidden(on){
  VIEW.skipHidden = !!on; accDirty = true; occlusion?.idle(); occlusion?.reset();
  const v = $('#viewSkipHidden'); if(v) v.checked = VIEW.skipHidden;
  try{ localStorage.setItem('rta.view3d.view', JSON.stringify(VIEW)); }catch(e){}
  return VIEW.skipHidden;
}
function setSkipSunHidden(on){
  VIEW.skipSunHidden = !!on; accDirty = true; occlusion?.sunReset(); occlusion?.idle();
  const v = $('#viewSkipSunHidden'); if(v) v.checked = VIEW.skipSunHidden;
  try{ localStorage.setItem('rta.view3d.view', JSON.stringify(VIEW)); }catch(e){}
  return VIEW.skipSunHidden;
}
window.rta3DOcclusion = {
  get on(){ return VIEW.skipHidden !== false; },
  set: setSkipHidden,
  sun: { get on(){ return VIEW.skipSunHidden !== false; }, set: setSkipSunHidden, leftOut: (mesh, picture) => !!occlusion?.sunSkipped(mesh, picture) },
  stats: () => occlusion ? { ...occlusion.stats(), supported: occlusion.supported } : { candidates: 0, hidden: 0, skippedLastPass: 0, tested: 0, supported: true, sun: { pictures: 0, leftOut: [], leftOutLastRedraw: 0 } },
};
// Meshlets only take meshes of minTriangles and more (all meshes in a debug view): the batches keep the small ones; a mesh whose index meshlets swap is drawn on its own (batch-draw sees the buffer change).
let plantTick = 0;
// "Simplify far detail" does nothing while meshlets are on (they simplify instead): the box is greyed
// out with a note then; the user's choice (ticked or not) is kept and works again once meshlets are off.
function heavyLodPausedUI(){
  const v = $('#viewHeavyLod'); if(!v) return;
  const paused = !!meshletCtrl?.getSettings?.()?.enabled;
  v.disabled = paused;
  const field = v.closest('.field'), label = field?.querySelector('label[for="viewHeavyLod"]');
  if(field) field.style.opacity = paused ? '0.55' : '';
  let note = field?.querySelector('.rta-paused-note');
  if(paused && label && !note){ note = document.createElement('small'); note.className = 'rta-paused-note'; note.textContent = ' (paused while meshlets are on)'; note.style.cssText = 'font-weight:normal;color:var(--muted,#9fb3c3)'; label.appendChild(note); }
  if(!paused) note?.remove();
}
// Draw look-alike materials together (View panel, console "materials merge on|off"): regroup at once.
function setMergeLooks(on){
  VIEW.mergeLooks = !!on; accDirty = true;
  batchDraw?.dispose();
  const v = $('#viewMergeLooks'); if(v) v.checked = VIEW.mergeLooks;
  try{ localStorage.setItem('rta.view3d.view', JSON.stringify(VIEW)); }catch(e){}
  return VIEW.mergeLooks;
}
// ----------------------------------------------------------------- frame cost view (console "fps heat")
// Every object drawn green → red by what it adds to a moving frame (perf-heat.js), with a legend in the view.
// Drawn straight to the screen (no effects, no picture averaging); the scene itself is not changed.
let perfHeat = null;
const heatNames = { doc: null, n: -1, map: new Map() };
function heatObjectOf(o){
 let top = null, layer = null;
 for(let n = o; n; n = n.parent){
  const u = n.userData;
  if(u?.rta_runtime || u?.rtaOverlay || u?.interiorMark || n.isTransformControlsRoot) return null;
  if(!layer && (u?.rta_foliage || u?.road_object?.copy_id != null)) layer = n;
  if(n.parent === world) top = n;
 }
 if(!top) return null;                                                  // the sky, the clouds, helpers: as they are
 const u = layer?.userData;
 if(u?.rta_foliage) return { key: 'plant:' + layer.uuid, name: u.rta_foliage.name || 'Plants' };
 if(u?.road_object){
  const doc = activeSceneDoc(), id = u.road_object.copy_id;
  if(heatNames.doc !== doc || heatNames.n !== (doc?.layers?.length ?? -1)){ heatNames.doc = doc; heatNames.n = doc?.layers?.length ?? -1; heatNames.map = new Map((doc?.layers || []).map(l => [l.id, l.name])); }
  return { key: 'layer:' + id, name: heatNames.map.get(id) || layer.name || 'Object' };
 }
 return { key: 'node:' + top.uuid, name: top.name || 'Object' };
}
const heat = () => perfHeat ||= createPerfHeat(THREE, { renderer, host, objectOf: heatObjectOf,
 weightOf: m => RELIEF.has(m) ? 2.5 : 1,
 shared: () => VIEW.mergeLooks === false ? null : batchDraw?.shared?.() || null,
 // the sun's shadow pictures (the report counts how often each one is really redrawn while moving)
 sunShadow: () => !(sun && sun.visible !== false && (sun.intensity || 0) > 0) ? null : sunCascades ? sunCascades.lights : sun.castShadow ? [sun] : null,
 occluded: m => !!occlusion?.skipped(m),
 sunSkipped: (m, i) => !!occlusion?.sunSkipped(m, i),
 simpler: m => VIEW.heavyLod === false || meshletCtrl?.getSettings?.()?.enabled ? null : heavyLod?.simplerOf?.(m) ?? null,
 onChange: () => { accDirty = true; camKnown = false; },
 // for the report made when the view is turned off
 context: () => { const ml = !!meshletCtrl?.getSettings?.()?.enabled, bs = batchDraw?.stats?.(); return { scene: activeSceneDoc()?.name || '', meshlets: ml, simplify: VIEW.heavyLod !== false && !ml,
  occlusion: { view: VIEW.skipHidden !== false && !!occlusion?.supported, sun: VIEW.skipSunHidden !== false && !!occlusion?.supported }, settings: [
  ['Time of day', time],
  ['Shadows', renderer.shadowMap.enabled ? `on (quality ${LIGHT.shadowQ || 'medium'})` : 'off'],
  ['Meshlets', ml ? 'on' : 'off'],
  ['Simplify far detail', VIEW.heavyLod === false ? 'off' : ml ? 'on (paused while meshlets are on)' : 'on'],
  ['Draw look-alike materials together', VIEW.mergeLooks === false ? 'off' : bs ? `on (${bs.built} batch${bs.built === 1 ? '' : 'es'} drawing ${bs.members} objects)` : 'on'],
  ['Skip objects hidden behind walls', VIEW.skipHidden === false ? 'off' : 'on'],
  ['Skip shadows the sun can\'t reach', VIEW.skipSunHidden === false ? 'off' : 'on'],
  ['Faster while moving', VIEW.dynRes ? 'on' : 'off'],
  ['Sharp when still', VIEW.sharp === false ? 'off' : 'on'],
  ['Shader programs', renderer.info.programs?.length ?? '?'],
 ] }; } });
function drawHeat(changed){
 accDirty = false;
 sceneDepth.update(); clipReadout();
 if(!PROBE.skip.meshlet && meshletCtrl?.update(camera, host?.clientHeight || 900, { isMoving: changed, shadows: false })) changed = true;
 // the sun's shadow pictures refit as in the view, so the report counts their real redraws; nothing is drawn into
 // them here (the colours take no shadows): a picture that refit is drawn by the next normal frame
 if(changed && !PROBE.skip.shadow) fitShadow();
 const occOn = changed && occlusionWanted();
 if(occOn) occl().begin(world, camera, { skipGroup: occSelected(), main: VIEW.skipHidden !== false }); else occlusion?.idle();
 const lodBack = heavyLod?.apply(world, camera, host?.clientHeight || 900);
 try{
  if(!perfHeat.frame(scene, camera, changed)) return;                  // nothing new: the last picture stays
  const back = perfHeat.paint();
  const au = renderer.shadowMap.autoUpdate;
  try{ renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(null); if(occOn) occlusion.arm(scene, camera); renderer.render(scene, camera); }
  finally { occlusion?.disarm(); renderer.shadowMap.autoUpdate = au; back(); }
  renderBlenderSelectionOutline();
 } finally { lodBack?.(); }
}
window.rta3DHeat = {
 get on(){ return !!perfHeat?.on; },
 get parts(){ return !!perfHeat?.parts; },
 set(on, opt){ return renderer ? heat().set(on, opt) : false; },
 report: () => perfHeat?.report() ?? null,
 measured: () => perfHeat ? perfHeat.measured() : Promise.resolve(null),
 lastReport: () => perfHeat?.lastReport() ?? null,
 download: () => !!perfHeat?.download(),
};
window.rta3DMaterials = {
  get merge(){ return VIEW.mergeLooks !== false; },
  setMerge: setMergeLooks,
  report(){ return world ? { ...batching().looks(world), ...batching().stats(), why: batching().why(world) } : null; },
};
const batching = () => batchDraw ||= createBatchDraw(THREE, { mergeLooks: () => true, extraKey: m => RELIEF.has(m) ? 'relief:' + reliefId(m) : '', isOff: () => VIEW.mergeLooks === false || PROBE.skip.batch || CAPTURE.busy || webExporting || !!(photo && photo.on) || (!!meshletCtrl?.getSettings?.()?.enabled && meshletCtrl.getSettings().debugView !== 'off') });
const ACC = createAccumulator(THREE, { frames: 16 });
// Whether the camera moved since the last frame (its place, turn or lens).
const camPrev = new Float64Array(32); let camKnown = false;
function cameraMoved(){
  camera.updateMatrixWorld();
  const m = camera.matrixWorld.elements, q = camera.projectionMatrix.elements;
  let moved = !camKnown;
  for(let i = 0; i < 16; i++){
    if(Math.abs(m[i] - camPrev[i]) > 1e-6 || Math.abs(q[i] - camPrev[16 + i]) > 1e-7) moved = true;
    camPrev[i] = m[i]; camPrev[16 + i] = q[i];
  }
  camKnown = true;
  return moved;
}
// Whether the drawing size changed since the last frame (a resize or a quality change).
const bufSize = new THREE.Vector2(); let bufKey = '';
function bufferResized(){
  renderer.getDrawingBufferSize(bufSize);
  const k = bufSize.x + 'x' + bufSize.y, changed = k !== bufKey;
  bufKey = k; return changed;
}
// Faster while moving (View): while the camera moves the picture is drawn at a lower resolution,
// chosen to keep about 30 frames a second or more (50% to 100%); at rest it is full again at once
// (and Sharp when still supersamples it). Canvas, outlines and captures keep their full size.
const DYN = { low: false, scale: 0.75, last: 0, n: 0, sum: 0 };
// fps probe (console): which parts of the picture a test leaves out (see fpsProbe).
// Opaque objects in material order (then nearest first), so objects sharing a material are drawn one
// after another and its settings are sent once: three's default order is nearest first only.
const opaqueByMaterial = (a, b) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder
  || (a.material.type < b.material.type ? -1 : a.material.type > b.material.type ? 1 : 0) || a.material.id - b.material.id || a.z - b.z || a.id - b.id;
const PROBE = { on: false, skip: {}, res: 0, dyn: false, cpu: 0, draws: 0 };
function dynResolution(moved){
  const now = performance.now(), on = (PROBE.on ? PROBE.dyn : VIEW.dynRes !== false) && !CAPTURE.busy && !webExporting;
  if(moved && on){
    if(DYN.low && DYN.last){ DYN.sum += now - DYN.last; DYN.n++; }
    DYN.low = true;
    if(DYN.n >= 8){
      const ms = DYN.sum / DYN.n;
      if(ms > 31) DYN.scale = Math.max(0.5, DYN.scale * 0.85); else if(ms < 20) DYN.scale = Math.min(1, DYN.scale * 1.1);
      DYN.n = 0; DYN.sum = 0;
    }
  }else if(DYN.low){ DYN.low = false; accDirty = true; }                 // at rest: full resolution, the averaging starts again
  DYN.last = moved && on ? now : 0;
  if(CAPTURE.busy || !composer) return;                                 // a capture sets its own size
  const base = renderer.getPixelRatio(), want = base * (PROBE.on && PROBE.res ? PROBE.res : DYN.low ? DYN.scale : 1);
  if(Math.abs((composer._pixelRatio ?? base) - want) > 1e-3) composer.setPixelRatio(want);
}
let accDirty = true;
const trafficOn = () => !!trafficPanel?.traffic?.settings?.enabled;
// anything done in the page starts the averaging again (sliders, the time of day, a click…)
let lastInput = 0;
for(const type of ['pointerdown', 'pointerup', 'pointermove', 'wheel', 'keydown', 'keyup', 'input', 'change']) addEventListener(type, () => { accDirty = true; lastInput = performance.now(); }, true);

// ----------------------------------------------------------------- photo health
// Is there any light in the photo? On some graphics cards the path tracer can come out
// empty: a shader the card's driver does not compile, or a feature it lacks. Then say
// so with the reason, try once without the light tree, and if still empty go back to
// the live view with the details, instead of showing a black picture
function gpuInfo(){
  const gl = renderer.getContext();
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const has = n => !!gl.getExtension(n);
  return { name: String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)),
           textures: gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS),
           floatTarget: has('EXT_color_buffer_float'), floatLinear: has('OES_texture_float_linear'), floatBlend: has('EXT_float_blend') };
}

// what went wrong with a program, from all its logs: the errors first (the link step's,
// on DirectX the real one), warnings only if there is nothing else
function programError(d){
  const logs = [d.programLog, d.fragmentShader && d.fragmentShader.log, d.vertexShader && d.vertexShader.log]
    .map(l => String(l || '').replace(/\x00/g, '')).join('\n').split(/\n+/).map(l => l.trim()).filter(Boolean);
  const errors = logs.filter(l => /error/i.test(l) && !/^warning/i.test(l));
  const rest = logs.filter(l => !/^warning/i.test(l));
  return (errors.length ? errors : rest.length ? rest : logs).slice(0, 4).join(' ') || 'no log';
}

// a grid of pixels of a float picture: how many have light, how many are invalid,
// where the brightest is, and null if this browser cannot read float pictures back
const GRID = [9, 7];
function lightIn(rt){
  const px = new Float32Array(4);
  let lit = 0, bad = 0, read = 0, top = 0;
  const values = [];
  for(let j = 0; j < GRID[1]; j++) for(let i = 0; i < GRID[0]; i++){
    px.fill(-1);
    renderer.readRenderTargetPixels(rt, Math.floor((i + 0.5) / GRID[0] * rt.width), Math.floor((j + 0.5) / GRID[1] * rt.height), 1, 1, px);
    if(px[3] === -1){ values.push(0); continue; }
    read++;
    const v = px[0] + px[1] + px[2];
    if(!Number.isFinite(v)){ bad++; values.push(0); }
    else{ if(v > 1e-7) lit++; values.push(v); top = Math.max(top, v); }
  }
  return read ? { lit, bad, read, top, values } : null;
}

// the same grid of what the screen shows now (0..765 each), read straight after drawing
function shownOnScreen(){
  const gl = renderer.getContext(), c = renderer.domElement, buf = new Uint8Array(4), out = [];
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  for(let j = 0; j < GRID[1]; j++) for(let i = 0; i < GRID[0]; i++){
    gl.readPixels(Math.floor((i + 0.5) / GRID[0] * c.width), Math.floor((j + 0.5) / GRID[1] * c.height), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    out.push(buf[0] + buf[1] + buf[2]);
  }
  renderer.resetState();
  return out;
}

// the first error of the photo's own drawing steps (the cleaning copy, the glow, the look)
function displayErrors(){
  for(const m of [cleanQuad && cleanQuad.material, bloom && bloom.materialHighPassFilter, look.material]){
    const prog = m && renderer.properties.get(m).currentProgram;
    const d = prog && prog.diagnostics;
    if(d && !d.runnable) return `${m.name || m.type}: ` + programError(d);
  }
  return null;
}

function photoHealth(){
  photo.checked = true;
  const mat = photo.pt._pathTracer.material;
  const prog = renderer.properties.get(mat).currentProgram;
  const d = prog && prog.diagnostics;
  const shader = d && !d.runnable ? programError(d) : null;
  let c = null;
  try{ c = lightIn(photo.pt._pathTracer.target); }catch(e){}
  const tree = mat.defines.LIGHT_TREE !== 0;
  if(!shader && (!c || c.lit > 0)){
    // the photo has light: does it reach the screen through the glow and the look?
    if(c && !photo.plain){
      const screen = shownOnScreen(), k = look.exposureOf(renderer.toneMappingExposure);
      // points bright enough that they cannot show black, yet all of them black
      const bright = c.values.map((v, i) => [v * k, screen[i]]).filter(([v]) => v > 0.05);
      if(bright.length && bright.every(([, sv]) => sv <= 3)){
        photo.plain = true;
        const g = gpuInfo(), err = displayErrors();
        const msg = `The photo has light, but its glow and look came out black on this graphics card (${g.name})`
                  + (err ? `: ${err.slice(0, 300)}` : '') + '. Showing it without them. Please send this message.';
        console.error('Render photo:', msg);
        note(msg, true);
      }
    }
    if(photo.retried){
      // empty with the light tree, right without it: keep it off on this card
      NO_TREE = true;
      try{ localStorage.setItem('rta.view3d.notree', '1'); }catch(e){}
      note('This graphics card renders photos without the light tree: night photos with many lamps sharpen more slowly.');
    }
    return;
  }
  const g = gpuInfo();
  const why = shader ? 'the path tracer\'s shader did not compile on this graphics card: ' + shader
            : c.bad === c.read ? 'every pixel came out invalid (not a number)' : 'the picture came out black, with no light at all';
  const facts = `Graphics: ${g.name}, ${g.textures} textures per shader. Float pictures ${g.floatTarget ? 'yes' : 'NO'}, float filtering ${g.floatLinear ? 'yes' : 'NO'}, `
              + `float blending ${g.floatBlend ? 'yes' : 'NO'}. Light tree ${tree ? 'on' : 'off'}.`;
  console.error('Render photo came out empty:', why, facts, shader || '');
  if(tree && !photo.retried){
    photo.retried = true; photo.checked = false;
    mat.setDefine('LIGHT_TREE', 0);
    photo.pt.reset(); dropClean();
    $('#photoNote').textContent = `The photo came out empty (${why}). Trying again without the light tree…`;
    return;
  }
  stopPhoto();
  const msg = `Render photo does not work on this graphics card yet: ${why}. ${facts} Please send this message (also in the browser console, F12).`;
  note(msg, true);
  $('#photoNote').textContent = msg;
}

function photoNote(n){
  const c = DENOISE && photo.clean && photo.clean.shown ? ` Showing it denoised at ${photo.clean.at} samples (Open Image Denoise).` : '';
  $('#photoNote').textContent = `${n} samples, ${((performance.now() - photo.started) / 1000).toFixed(0)} s.${c} Sharper with every sample; move the camera to go back to the live view.`;
}

// ----------------------------------------------------------------- denoising
// What the denoiser needs besides the noisy picture: the colour (albedo) and the
// direction (normal) of the surface each pixel sees, drawn without noise and
// filtered over the pixel the way the tracer's samples are (a tent, a pixel each
// way), from 16 slightly shifted views
const AUX_VIEWS = 16;
let auxQuad = null, denoiser = null, denoiserLoad = null;
const auxCache = new WeakMap();
function auxMaterial(m, kind){
  let c = auxCache.get(m);
  if(!c) auxCache.set(m, c = {});
  if(c[kind]){
    // as the material is now (Wet roads changes its colour and bump)
    c[kind].color.copy(m.color);
    if(m.normalScale) c[kind].normalScale.copy(m.normalScale);
    return c[kind];
  }
  const a = m.clone();
  a.fog = false; a.toneMapped = false; a.transparent = false; a.blending = THREE.NoBlending;
  // a see-through picture (a decal): drawn where it is there, the road showing through the
  // rest, as the tracer sees it; drawn whole, its clear parts' black would darken the photo
  if(m.transparent && (m.map || m.alphaMap)) a.alphaTest = Math.max(m.alphaTest || 0, 0.5);
  const rel = RELIEF.get(m);
  a.onBeforeCompile = sh => {
    // the colour and direction where the photo's rays meet the relief
    if(rel && (kind === 'albedo' || kind === 'normal')) reliefPatch(sh, rel, false);
    const normal = sh.fragmentShader.includes('#include <normal_fragment_begin>') ? 'normal' : 'vec3(0.0)';
    let out = kind === 'albedo' ? 'gl_FragColor = vec4(clamp(diffuseColor.rgb, 0.0, 1.0), 1.0);' : `gl_FragColor = vec4(${normal}, 1.0);`;
    if(kind === 'dist'){
      // how far the surface is from the bake's camera (Bake light, walls and objects)
      sh.uniforms.auxCam = AUX_CAM;
      sh.vertexShader = 'varying vec3 vBakeWorld;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + BAKE_WORLD_VERT);
      sh.fragmentShader = 'uniform vec3 auxCam;\nvarying vec3 vBakeWorld;\n' + sh.fragmentShader;
      out = 'gl_FragColor = vec4(distance(vBakeWorld, auxCam), 0.0, 0.0, 1.0);';
    }
    if(kind === 'height'){
      // the height of the surface over the bake's lowest point (Bake light)
      sh.uniforms.auxBase = AUX_BASE;
      sh.vertexShader = 'varying vec3 vBakeWorld;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + BAKE_WORLD_VERT);
      sh.fragmentShader = 'uniform float auxBase;\nvarying vec3 vBakeWorld;\n' + sh.fragmentShader;
      out = 'gl_FragColor = vec4(vBakeWorld.y - auxBase, 0.0, 0.0, 1.0);';
    }
    sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n' + out);
  };
  a.customProgramCacheKey = () => 'aux-' + kind + (rel && (kind === 'albedo' || kind === 'normal') ? '-relief' + (rel.mix ? '-mix' : '') + (rel.drift ? '-drift' : '') + (rel.layout ? '-layout' : '') : '');
  return c[kind] = a;
}

// cam: the photo's camera, or the bake's; kinds: albedo, normal (and height for the bake);
// extra: the lamps' lights added for the tracer
function renderAux(w, h, { cam = camera, kinds = ['albedo', 'normal'], extra = photo && photo.extra, lens = null } = {}){
  const make = type => new THREE.WebGLRenderTarget(w, h, { type, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter,
                                                           magFilter: THREE.NearestFilter, depthBuffer: type === THREE.HalfFloatType });
  const shot = make(THREE.HalfFloatType), out = {};
  for(const kind of kinds) out[kind] = make(THREE.HalfFloatType);
  if(!auxQuad) auxQuad = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { map: { value: null }, weight: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform sampler2D map; uniform float weight; varying vec2 vUv; void main(){ gl_FragColor = texture2D(map, vUv) * weight; }',
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation,
    depthTest: false, depthWrite: false, toneMapped: false }));
  const keep = { target: renderer.getRenderTarget(), colour: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha(),
                 auto: renderer.autoClear, shadows: renderer.shadowMap.autoUpdate, bg: scene.background, bgI: scene.backgroundIntensity };
  const swapped = [], lights = [];
  scene.traverseVisible(o => { if(o.isMesh && o.material) swapped.push([o, o.material]); });
  // the photo's lamp lights do not matter here (and are far too many for drawing)
  if(extra) extra.traverse(o => { if(o.isLight && o.visible){ o.visible = false; lights.push(o); } });
  const tent = u => (u < 0.5 ? Math.sqrt(2 * u) - 1 : 1 - Math.sqrt(2 - 2 * u));
  // with depth of field, each view from another spot on the lens, aimed so the focus stays put
  const p0 = cam.position.clone(), right = new THREE.Vector3(), up = new THREE.Vector3();
  if(lens){ cam.updateMatrixWorld(); right.setFromMatrixColumn(cam.matrixWorld, 0); up.setFromMatrixColumn(cam.matrixWorld, 1); }
  const fpx = h / 2 / Math.tan(THREE.MathUtils.degToRad(cam.fov || 45) / 2);
  renderer.shadowMap.autoUpdate = false;
  try{
    for(const kind of kinds){
      for(const [o, m] of swapped) o.material = Array.isArray(m) ? m.map(x => auxMaterial(x, kind)) : auxMaterial(m, kind);
      // the sky: as bright as it shows (albedo); no surface (normal)
      scene.background = kind === 'albedo' ? keep.bg : null;
      scene.backgroundIntensity = keep.bgI * renderer.toneMappingExposure;
      renderer.setClearColor(0x000000, 0);
      renderer.setRenderTarget(out[kind]); renderer.clear();
      for(let i = 0; i < AUX_VIEWS; i++){
        let jx = tent(((i % 4) + 0.5) / 4), jy = tent((Math.floor(i / 4) + 0.5) / 4);
        if(lens){
          const r = lens.radius * Math.sqrt((i + 0.5) / AUX_VIEWS), a = i * 2.39996323;
          const lx = r * Math.cos(a), ly = r * Math.sin(a);
          cam.position.copy(p0).addScaledVector(right, lx).addScaledVector(up, ly);
          cam.updateMatrixWorld();
          jx -= lx * fpx / lens.focus; jy += ly * fpx / lens.focus;
        }
        cam.setViewOffset(w, h, jx, jy, w, h);
        renderer.autoClear = true;
        renderer.setRenderTarget(shot); renderer.render(scene, cam);
        renderer.autoClear = false;
        auxQuad.material.uniforms.map.value = shot.texture; auxQuad.material.uniforms.weight.value = 1 / AUX_VIEWS;
        renderer.setRenderTarget(out[kind]); auxQuad.render(renderer);
      }
    }
  }finally{
    for(const [o, m] of swapped) o.material = m;
    for(const l of lights) l.visible = true;
    cam.clearViewOffset();
    if(lens){ cam.position.copy(p0); cam.updateMatrixWorld(); }
    scene.background = keep.bg; scene.backgroundIntensity = keep.bgI;
    renderer.setRenderTarget(keep.target); renderer.setClearColor(keep.colour, keep.alpha);
    renderer.autoClear = keep.auto; renderer.shadowMap.autoUpdate = keep.shadows;
    shot.dispose();
  }
  return out;
}

async function denoisePhoto(n){
  if(!photo || !photo.on || photo.denoising) return;
  photo.denoising = true;
  const ph = photo;
  try{
    if(!denoiser){
      $('#photoNote').textContent = 'Loading the denoiser (Open Image Denoise)…';
      denoiserLoad = denoiserLoad || Denoiser.load(renderer.getContext(), new URL('./vendor/oidn/rt_hdr_calb_cnrm.tza', import.meta.url).href);
      denoiser = await denoiserLoad;
      if(!ph.on) return;
    }
    const target = ph.pt.target, w = target.width, h = target.height;
    if(!ph.clean || ph.clean.w !== w || ph.clean.h !== h){
      if(ph.clean) for(const rt of [ph.clean.albedo, ph.clean.normal, ph.clean.out]) rt.dispose();
      const aux = renderAux(w, h, { cam: ph.cam || camera, lens: ph.lens });
      const out = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, format: THREE.RGBAFormat, depthBuffer: false,
                                                      minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
      renderer.initRenderTarget(out);
      ph.clean = { w, h, albedo: aux.albedo, normal: aux.normal, out, at: 0, next: 4, shown: false };
    }
    const tex = rt => renderer.properties.get(rt.texture).__webglTexture;
    const t0 = performance.now();
    try{
      ph.clean.info = denoiser.denoise({ color: tex(target), albedo: tex(ph.clean.albedo), normal: tex(ph.clean.normal),
                                         output: tex(ph.clean.out), width: w, height: h });
    }finally{
      renderer.resetState();
    }
    ph.clean.ms = performance.now() - t0;
    if(!ph.clean.at){
      const c = (() => { try{ return lightIn(ph.clean.out); }catch(e){ return null; } })();
      if(c && c.lit === 0){
        const g = gpuInfo();
        throw new Error(`its picture came out ${c.bad ? 'invalid' : 'black'} on this graphics card (${g.name}); showing the samples without it`);
      }
    }
    ph.clean.at = n; ph.clean.next = Math.max(4, n * 4); ph.clean.shown = true;
    photoNote(n);
  }catch(e){
    DENOISE = false;
    $('#photoDenoise').checked = false;
    $('#photoNote').textContent = 'The denoiser is not available here: ' + e.message;
    console.error(e);
  }finally{
    ph.denoising = false;
  }
}

// ----------------------------------------------------------------- baked light
// Bake light traces the light falling on the streets, sidewalks, islands and flat roofs
// as the photo does (the sun's soft shadows, the sky, light bounced off the walls, the
// lamps' pools), but from high above, for the whole area at once, and keeps it as a
// light map: how much light reaches each spot, without the surface's own colour (the
// traced picture divided by the colour of what it saw). With Baked light on, the live
// view takes the matt light of those surfaces from the map instead of working it out,
// while the shine (the sky and the lamps in wet roads, highlights) stays live, so the
// camera moves freely with the photo's light. Only what the bake saw from above takes
// it: walls, kerb faces and the ground under trees or bridges keep the live light. A
// bake belongs to its light (time of day, sun, lamps): change those and the live light
// shows until the next bake, and the last three bakes are kept for going back
const BAKE_PX = 2048;                                // the light map's longest side, at most
// the light map's longest side as chosen (Resolution: 1024 or 2048), never over BAKE_PX
const bakePx = () => Math.min(BAKE_PX, Math.max(256, +($('#bakeRes') || {}).value || BAKE_PX));
const BAKE_KEEP = 8;                                                  // one per light the Bake light window offers at once
const BAKE = { busy: false, cancel: false, on: false, list: [], shown: null, series: false };
const AUX_BASE = { value: 0 };
// shared by every street material: the map, where a world point falls in it, and the
// heights that count as the same surface
const BAKE_U = { bakeMap: { value: null }, bakeMatrix: { value: new THREE.Matrix4() }, bakeOn: { value: 0 },
                 bakeTol: { value: new THREE.Vector4(0.05, 0.1, 0, 0) },
                 // walls and objects: the light seen from the bake's camera, up to 4 views side by side in one map
                 vbMap: { value: null }, vbOn: { value: 0 }, vbN: { value: 0 }, vbPos: { value: new THREE.Vector3() },
                 vbMat: { value: [0, 1, 2, 3].map(() => new THREE.Matrix4()) }, vbRect: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) } };
const AUX_CAM = { value: new THREE.Vector3() };
const BAKE_WORLD_VERT = `{
  vec4 bp = vec4( transformed, 1.0 );
  #ifdef USE_BATCHING
    bp = batchingMatrix * bp;
  #endif
  #ifdef USE_INSTANCING
    bp = instanceMatrix * bp;
  #endif
  vBakeWorld = ( modelMatrix * bp ).xyz;
}`;
const BAKE_FRAG = `
if( bakeOn > 0.001 ){
  vec3 bE = vec3( 0.0 );
  float bw = 0.0;
  // the four texels round this point, each counting only if it was traced on this
  // surface (the same height), not on a roof or a tree above it or the road below
  vec4 bq = bakeMatrix * vec4( vBakeWorld, 1.0 );
  vec2 buv = bq.xy / bq.w;
  ivec2 bn = textureSize( bakeMap, 0 );
  vec2 bp = buv * vec2( bn ) - 0.5, bf = fract( bp );
  ivec2 b0 = ivec2( floor( bp ) );
  vec3 bsum = vec3( 0.0 );
  float bwsum = 0.0;
  for( int k = 0; k < 4; k ++ ){
    ivec2 o = ivec2( k & 1, k >> 1 );
    vec4 s = texelFetch( bakeMap, clamp( b0 + o, ivec2( 0 ), bn - 1 ), 0 );
    float w = ( o.x == 1 ? bf.x : 1.0 - bf.x ) * ( o.y == 1 ? bf.y : 1.0 - bf.y );
    w *= 1.0 - smoothstep( bakeTol.x, bakeTol.y, abs( s.a + bakeTol.z - vBakeWorld.y ) );
    bsum += s.rgb * w; bwsum += w;
  }
  vec2 bedge = min( buv, 1.0 - buv ) * vec2( bn );
  // facing up (not walls or kerb faces), traced here, and fading out over the last
  // 6% towards the map's edge, so the baked area blends into the live light
  #ifdef DOUBLE_SIDED
    float bup = vBakeUp * faceDirection;
  #else
    float bup = vBakeUp;
  #endif
  bw = smoothstep( 0.55, 0.8, bup ) * smoothstep( 0.05, 0.35, bwsum )
     * smoothstep( 1.0, max( 8.0, 0.06 * float( min( bn.x, bn.y ) ) ), min( bedge.x, bedge.y ) );
  bE = bsum / max( bwsum, 1e-4 );
  // walls, kerb faces, poles and objects (and the ground near by): the light the bake's camera
  // saw on this very surface (the same distance from it, facing it), from the first of its
  // views that saw it
  vec3 vE = vec3( 0.0 );
  float vw = 0.0;
  if( vbOn > 0.5 ){
    float dz = distance( vBakeWorld, vbPos );
    #ifdef DOUBLE_SIDED
      vec3 vn = normalize( vBakeN ) * faceDirection;
    #else
      vec3 vn = normalize( vBakeN );
    #endif
    float facing = dot( vn, ( vbPos - vBakeWorld ) / max( dz, 1e-4 ) );
    if( facing > 0.05 ){
      for( int i = 0; i < 4; i ++ ){
        if( i >= vbN ) break;
        vec4 q = vbMat[ i ] * vec4( vBakeWorld, 1.0 );
        if( q.w <= 0.0 ) continue;
        vec2 uv = q.xy / q.w;
        if( any( lessThan( uv, vec2( 0.0 ) ) ) || any( greaterThan( uv, vec2( 1.0 ) ) ) ) continue;
        vec4 r = vbRect[ i ];
        vec2 p = r.xy + uv * r.zw - 0.5, f = fract( p );
        ivec2 p0 = ivec2( floor( p ) ), lo = ivec2( r.xy ), hi = ivec2( r.xy + r.zw ) - 1;
        float tol = 0.02 + 0.004 * dz / max( facing, 0.2 );
        vec3 s3 = vec3( 0.0 );
        float ws = 0.0;
        for( int k = 0; k < 4; k ++ ){
          ivec2 o = ivec2( k & 1, k >> 1 );
          vec4 s = texelFetch( vbMap, clamp( p0 + o, lo, hi ), 0 );
          float w = ( o.x == 1 ? f.x : 1.0 - f.x ) * ( o.y == 1 ? f.y : 1.0 - f.y );
          w *= 1.0 - smoothstep( tol, 2.0 * tol, abs( s.a - dz ) );
          s3 += s.rgb * w; ws += w;
        }
        if( ws > 0.05 ){
          vec2 e = min( uv, 1.0 - uv ) * r.zw;
          vE = s3 / ws;
          vw = smoothstep( 0.05, 0.35, ws ) * smoothstep( 0.05, 0.25, facing ) * smoothstep( 0.5, 6.0, min( e.x, e.y ) );
          break;
        }
      }
    }
  }
  float tw = (vw + bw * ( 1.0 - vw )) * clamp(bakeOn, 0.0, 1.0);
  if( tw > 0.0 ){
    vec3 E = ( vE * vw + bE * bw * ( 1.0 - vw ) ) / tw;
    reflectedLight.directDiffuse *= 1.0 - tw;
    reflectedLight.indirectDiffuse = mix( reflectedLight.indirectDiffuse, E * BRDF_Lambert( material.diffuseContribution ), tw );
  }
}`;

// a material that can take the baked light (prepare); a street surface (wet: the street
// materials Wet roads works on) also the wet roads' reflections and puddles
// ----------------------------------------------------------------- surface relief
// Each street, sidewalk, kerb, block and island material comes with a height map
// (its extras: relief, the texture and the metres its 0 to 1 spans): the blue of the
// picture whose red is the occlusion and green the roughness. The live view
// uses it for parallax occlusion: for every pixel, the view ray is followed down
// into the relief until it meets the surface, and every picture of the material
// (colour, bump, roughness, occlusion) is read there, so stones stand up, hide the
// ones behind them and move as the camera does, with no extra faces. From that point
// a second, short walk towards the sun (and the moon) finds whether a stone stands in
// the way: the stones' own shadows. Fades out with distance (Surface relief: 0 is off).
const RELIEF = new WeakMap();
const reliefIds = new WeakMap(); let reliefNext = 0;
const reliefId = m => { const r = RELIEF.get(m); if(!reliefIds.has(r)) reliefIds.set(r, ++reliefNext); return reliefIds.get(r); };   // materials share a relief only if it is the same one                              // material -> { map, depth (m) }
// A layout surface's one texture (colour in RGB, height in alpha): the relief shader and the
// photo tracer get a derived height map, lighting a derived normal map (packed-relief.js).
function useSingleTextureRelief(m, settings){
  const derived = packedReliefMaps(THREE, m.map, settings, 4096);   // full resolution: halving it made edges step
  if(!derived) return false;
  m.normalMap = derived.normal; m.normalScale = new THREE.Vector2(1, 1);
  m.pomMap = derived.height; m.pomDepth = settings.depth_m;
  m.userData.surface_relief = { depth_m: settings.depth_m, channel: 3, ...(settings.size_m ? { size_m: settings.size_m } : {}) };
  RELIEF.set(m, { map: derived.height, depth: settings.depth_m, drift: 0, far: 1e4, layout: true });   // the model's own shape: no distance fade
  m.needsUpdate = true;
  return true;
}
async function singleTextureRelief(m, r, parser){
  if(!m.map) return;
  try{ m.map.rtaPackedPNG = await packedSourceURL(parser, r.index); }catch(_){ /* the export re-encodes it instead */ }
  useSingleTextureRelief(m, r);
}
const RELIEF_U = { reliefScale: { value: LIGHT.relief }, reliefFar: { value: 40 } };
async function loadRelief(gltf, { layoutSurface = false, onlyMats = null } = {}){
  const mats = new Set();
  if(onlyMats){for(const m of onlyMats)if(m)mats.add(m);}
  else gltf.scene.traverse(o=>{if(o.isMesh)for(const m of [].concat(o.material))mats.add(m);});
  const tex = async (i, srgb) => { const t = await gltf.parser.getDependency('texture', i); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; return t; };
  await Promise.all([...mats].map(async m => {
    await applyHeightBump(m, gltf.parser);                         // ordinary height detail remains a bump map, not POM
    // POM belongs to the Layout tab. Only the explicit Layout-surface import
    // path may turn GLTF relief metadata into the live parallax shader.
    if(!layoutSurface) return;
    const r = m.userData && m.userData.relief;
    if(!r || !(r.depth_m > 0) || r.index == null) return;
    if(r.channel === 3){ await singleTextureRelief(m, r, gltf.parser); return; }
    try{
      const rel = { map: await tex(r.index, false), depth: r.depth_m, drift: 0 };
      m.pomMap = rel.map; m.pomDepth = r.depth_m;                      // read by the path tracer only
      // the ground pattern (the same picture in every model, made by the server): where a
      // slot's Mix lies and how the colour drifts, as the islands texture has them too
      const pi = m.userData.pattern;
      if(pi != null){
        rel.pattern = await tex(pi, false);
        rel.pattern.wrapS = rel.pattern.wrapT = THREE.RepeatWrapping;
        m.groundPattern = rel.pattern;
        rel.drift = +m.userData.drift || 0;
        const x = m.userData.mix;
        if(x && x.map != null && x.normal != null && x.orh != null && x.thresh != null && x.scale > 0){
          // a second ground material in patches through this one
          const off = Array.isArray(x.offset) ? x.offset : [0, 0];
          rel.mix = { map: await tex(x.map, true), normal: await tex(x.normal, false), orh: await tex(x.orh, false),
                      depth: +x.depth_m || 0, thresh: +x.thresh, scale: +x.scale, offset: new THREE.Vector2(+off[0] || 0, +off[1] || 0) };
          Object.assign(m, { mixMap: rel.mix.map, mixNormal: rel.mix.normal, mixOrh: rel.mix.orh, mixDepth: rel.mix.depth,
                             mixThresh: rel.mix.thresh, mixScale: rel.mix.scale, mixOffX: rel.mix.offset.x, mixOffY: rel.mix.offset.y });
        }
      }
      // (a model made before the pattern: no mix and no drift, as before them)
      if(rel.drift) m.groundDrift = rel.drift;
      RELIEF.set(m, rel);
    }catch(_){ /* without its height map the material stays flat */ }
  }));
}
// The ground's variety (Island material slots' Mix, and every ground material's drift):
// the ground pattern (a picture in the model, read at the world position; the photo and
// the islands texture read it the same way) decides where the second material lies: where
// its red is above the slot's threshold. At the edges of its patches whichever
// stones stand higher show, as gravel pokes through sand. Each of the material's pictures
// is read from both and blended, and the relief is that of the blend. Drift: the colour
// and the shine wander a little over a metre or few, never repeating.
const POM_PARS = `
uniform sampler2D pomMap;
#ifndef POM_MAX_STEPS
#define POM_MAX_STEPS 32.0
#endif
uniform float pomDepth, reliefScale, reliefFar, pomFar;   // pomFar: this material's share of the fade distance
varying vec2 vPomUv;
varying vec2 vGroundW;
vec2 pomOff = vec2( 0.0 ), pomDx = vec2( 0.0 ), pomDy = vec2( 0.0 );
vec3 pomGu = vec3( 0.0 ), pomGv = vec3( 0.0 ), pomN = vec3( 0.0, 0.0, 1.0 );
float pomDet = 1.0, pomD = 0.0, pomH = 1.0, pomFill = 0.0;
#if defined( USE_MIX ) || defined( USE_DRIFT )
uniform sampler2D groundPattern;
#endif
#ifdef USE_MIX
uniform sampler2D mixMap, mixNormal, mixOrh;
uniform float mixDepth, mixThresh, mixScale;
uniform vec2 mixOffset;
const vec2 mixShift = vec2( 0.37, 0.61 );
float mixN = 0.0, mixW = 0.0;
// how much of the second material, from the pattern here and the two heights (metres)
float mixWeight( float hA, float hB ){
  float s = ( mixN - mixThresh ) / 0.035 + 2.5 * ( hB * mixDepth - hA * pomDepth ) / max( max( pomDepth, mixDepth ), 1e-4 );
  return smoothstep( 0.0, 1.0, clamp( 0.5 + s, 0.0, 1.0 ) );
}
float pomTop(){ return max( pomDepth, mixDepth ); }
#else
float pomTop(){ return pomDepth; }
#endif
#ifdef USE_DRIFT
uniform float driftAmt;
float gDriftA = 0.0, gDriftB = 0.0;
#endif
// the relief's height (0..1 of pomTop) at uv
float pomHeight( vec2 uv ){
  float hA = textureGrad( pomMap, uv, pomDx, pomDy ).b;   // blue: the height
#ifdef USE_MIX
  if( mixN < mixThresh - 0.12 ) return hA * pomDepth / pomTop();   // far inside the first material
  float hB = textureGrad( mixOrh, uv + mixShift, pomDx, pomDy ).b;
  return mix( hA * pomDepth, hB * mixDepth, mixWeight( hA, hB ) ) / pomTop();
#else
  return hA;
#endif
}
// the uv change for a move w across the surface (view space, metres)
vec2 pomUv( vec3 w ){ return vec2( dot( pomGu, w ), dot( pomGv, w ) ) / pomDet; }
void pomMarch( vec3 N ){
  // the uv's gradients over the surface from the pixel's neighbours: no tangents needed
  vec3 q0 = dFdx( - vViewPosition ), q1 = dFdy( - vViewPosition );
  pomDx = dFdx( vPomUv ); pomDy = dFdy( vPomUv );
  vec3 q1p = cross( q1, N ), q0p = cross( N, q0 );
  pomGu = q1p * pomDx.x + q0p * pomDy.x;
  pomGv = q1p * pomDx.y + q0p * pomDy.y;
  pomDet = dot( q0, cross( q1, N ) );
  pomN = N;
#ifdef USE_MIX
  mixN = textureLod( groundPattern, vGroundW * mixScale + mixOffset, 0.0 ).r;   // its finest, as the photo and the 2D read it
#endif
  vec3 E = normalize( vViewPosition );
  float En = dot( E, N );
  pomD = pomTop() * reliefScale * ( 1.0 - smoothstep( reliefFar * 0.5 * pomFar, reliefFar * pomFar, length( vViewPosition ) ) ) * ( 1.0 - pomFill );
#ifdef POM_LAYOUT
  pomD *= smoothstep( 0.08, 0.35, En );          // deep baked relief flattens at grazing views instead of streaking
#endif
  if( pomD <= 0.0 || En <= 0.05 || abs( pomDet ) < 1e-30 ){ pomD = 0.0; return; }
  // down the view ray to the full depth: this far across the surface, in uv
  vec2 duv = pomUv( ( N * En - E ) / max( En, 0.2 ) ) * pomD;
  float n = floor( mix( POM_MAX_STEPS, 8.0, En ) ), dl = 1.0 / n, layer = 0.0;
  float h = pomHeight( vPomUv ), prevH = h, prevL = 0.0;
  for( int i = 0; i < 64; i ++ ){
    if( float( i ) >= n || 1.0 - h <= layer ) break;
    prevH = h; prevL = layer; layer += dl;
    h = pomHeight( vPomUv + duv * layer );
  }
  // between the last two steps, where the ray met the surface: halved a few times, then
  // the last interval cut where the two heights say (no steps showing at a grazing view)
  float lo = prevL, hi = layer, hLo = prevH, hHi = h;
  for( int k = 0; k < 5; k ++ ){
    float mid = 0.5 * ( lo + hi ), hm = pomHeight( vPomUv + duv * mid );
    if( 1.0 - hm <= mid ){ hi = mid; hHi = hm; } else { lo = mid; hLo = hm; }
  }
  float a = ( 1.0 - hHi ) - hi, b = ( 1.0 - hLo ) - lo;
  layer = mix( lo, hi, clamp( b / max( b - a, 1e-5 ), 0.0, 1.0 ) );
  pomOff = duv * layer;
  pomH = 1.0 - layer;
}
// the pictures read where the view ray met the relief (and blended with the second material's)
vec4 relTex( sampler2D a, vec2 uv ){ return textureGrad( a, uv + pomOff, pomDx, pomDy ); }
#ifdef USE_MIX
void mixFinish(){
  vec2 uv = vPomUv + pomOff;
  mixW = mixN < mixThresh - 0.12 ? 0.0 : mixWeight( textureGrad( pomMap, uv, pomDx, pomDy ).b, textureGrad( mixOrh, uv + mixShift, pomDx, pomDy ).b );
}
vec4 mixTex( sampler2D a, sampler2D b, vec2 uv ){
  vec4 ta = relTex( a, uv );
  return mixW > 0.0 ? mix( ta, textureGrad( b, uv + pomOff + mixShift, pomDx, pomDy ), mixW ) : ta;
}
#endif
// light from L (view space, towards the light) on the point found: in the shade of the
// relief between it and the light, softer the farther off the stone
float pomShadow( vec3 L ){
  float Ln = dot( L, pomN ), d0 = 1.0 - pomH;
  if( pomD <= 0.0 || Ln <= 0.0 || d0 < 0.01 ) return 1.0;
  vec2 duv = pomUv( ( L - pomN * Ln ) / max( Ln, 0.08 ) ) * pomD * d0;
  vec2 uv0 = vPomUv + pomOff;
  float sh = 0.0;
  for( int i = 1; i <= 8; i ++ ){
    float f = float( i ) / 8.0;
    sh = max( sh, ( pomHeight( uv0 + duv * f ) - ( 1.0 - d0 * ( 1.0 - f ) ) ) * ( 1.0 - 0.5 * f ) );
  }
  return 1.0 - clamp( sh * 8.0, 0.0, 1.0 );
}
`;
const POM_CALL = '\npomMarch( normalize( vNormal ) * ( gl_FrontFacing ? 1.0 : -1.0 ) );\n#ifdef USE_MIX\nmixFinish();\n#endif\n';
const MIX_OF = { map: 'mixMap', normalMap: 'mixNormal', roughnessMap: 'mixOrh', metalnessMap: 'mixOrh', aoMap: 'mixOrh' };
// a chunk with its pictures read where the view ray met the relief (blended with the second material's)
const pomChunk = (name, mix) => THREE.ShaderChunk[name]
  .replace(/texture2D\( (map|normalMap|roughnessMap|metalnessMap|aoMap), (v\w+Uv) \)/g,
           (_, t, uv) => mix ? `mixTex( ${t}, ${MIX_OF[t]}, ${uv} )` : `relTex( ${t}, ${uv} )`);
const DRIFT_COLOUR = `
#ifdef USE_DRIFT
gDriftA = texture2D( groundPattern, vGroundW / 54.4 + vec2( 0.11, 0.23 ) ).g - 0.5;    // as app/islands.py's DRIFT_READS
gDriftB = texture2D( groundPattern, vGroundW / 169.6 + vec2( 0.71, 0.47 ) ).b - 0.5;
diffuseColor.rgb *= ( 1.0 + driftAmt * ( 2.0 * gDriftA + 1.6 * gDriftB ) ) * vec3( 1.0 + driftAmt * gDriftB, 1.0, 1.0 - driftAmt * gDriftB );
#endif
`;
const DRIFT_SHINE = '\n#ifdef USE_DRIFT\nroughnessFactor = clamp( roughnessFactor + driftAmt * 1.2 * gDriftA, 0.05, 1.0 );\n#endif\n';
function reliefPatch(sh, rel, wet){
  Object.assign(sh.uniforms, RELIEF_U);
  sh.uniforms.pomMap = { value: rel.map };
  sh.uniforms.pomDepth = { value: rel.depth };
  sh.uniforms.pomFar = { value: rel.far || 1 };
  const mix = rel.mix;
  let defs = '';
  if(mix){
    defs += '#define USE_MIX\n';
    Object.assign(sh.uniforms, { mixMap: { value: mix.map }, mixNormal: { value: mix.normal }, mixOrh: { value: mix.orh },
      mixDepth: { value: mix.depth }, mixThresh: { value: mix.thresh }, mixScale: { value: mix.scale }, mixOffset: { value: mix.offset } });
  }
  if(rel.drift){ defs += '#define USE_DRIFT\n'; sh.uniforms.driftAmt = { value: rel.drift }; }
  if(rel.layout) defs += '#define POM_LAYOUT\n#define POM_MAX_STEPS 64.0\n';   // baked layout: deeper relief needs more steps
  if(rel.pattern) sh.uniforms.groundPattern = { value: rel.pattern };
  sh.vertexShader = 'varying vec2 vPomUv;\nvarying vec2 vGroundW;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvPomUv = uv;')
    .replace('#include <project_vertex>', '#include <project_vertex>\n{ vec4 rtaG = vec4( transformed, 1.0 );\n#ifdef USE_BATCHING\n rtaG = batchingMatrix * rtaG;\n#endif\nvGroundW = ( modelMatrix * rtaG ).xz; }');
  let f = sh.fragmentShader.replace('void main() {', defs + POM_PARS + '\nvoid main() {')
    .replace('#include <map_fragment>', (wet ? 'pomFill = rPud;' : '') + POM_CALL + pomChunk('map_fragment', mix) + DRIFT_COLOUR);
  for(const c of ['normal_fragment_maps', 'roughnessmap_fragment', 'metalnessmap_fragment', 'aomap_fragment'])
    f = f.replace(`#include <${c}>`, pomChunk(c, mix) + (c === 'roughnessmap_fragment' ? DRIFT_SHINE : ''));
  f = f.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace(
    'getDirectionalLightInfo( directionalLight, directLight );',
    'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= pomShadow( directionalLight.direction );'));
  sh.fragmentShader = f;
}

function bakePatch(m){
  if(!m.isMeshStandardMaterial || m.userData.bakeable) return;
  m.userData.bakeable = true;
  const wet = !!m.userData.dry, rel = RELIEF.get(m);
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, BAKE_U);
    if(wet) Object.assign(sh.uniforms, REFL_U);
    sh.vertexShader = 'varying vec3 vBakeWorld;\nvarying float vBakeUp;\nvarying vec3 vBakeN;\n' + sh.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\n' + BAKE_WORLD_VERT + '\nvBakeN = normalize( ( vec4( transformedNormal, 0.0 ) * viewMatrix ).xyz ); vBakeUp = vBakeN.y;');
    let f = 'uniform highp sampler2D bakeMap;\nuniform mat4 bakeMatrix;\nuniform float bakeOn;\nuniform vec4 bakeTol;\n'
      + 'uniform highp sampler2D vbMap;\nuniform float vbOn;\nuniform int vbN;\nuniform vec3 vbPos;\nuniform mat4 vbMat[ 4 ];\nuniform vec4 vbRect[ 4 ];\n'
      + 'varying vec3 vBakeWorld;\nvarying float vBakeUp;\nvarying vec3 vBakeN;\n'
      + sh.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + BAKE_FRAG);
    // the puddles first: their water fills the relief
    if(wet) f = REFL_PARS + f.replace('#include <map_fragment>', REFL_PUDDLE + '\n#include <map_fragment>')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, 0.03, rPud );')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize( mix( normal, nonPerturbedNormal, 0.9 * rPud ) );')
      .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n' + REFL_FRAG);
    sh.fragmentShader = f;
    if(rel) reliefPatch(sh, rel, wet);
  };
  // world positions take the batch's matrix too (BAKE_WORLD_VERT, reliefPatch): shared-material drawing may use it
  m.onBeforeCompile.rtaBatchSafe = true;
  m.customProgramCacheKey = () => (wet ? 'bakeable-wet' : 'bakeable') + (rel ? '-relief' + (rel.mix ? '-mix' : '') + (rel.drift ? '-drift' : '') + (rel.layout ? '-layout' : '') : '');
}

// Break up obvious repeated squares with a triangular stochastic blend. Every PBR map
// uses the same UV-cell hash, so colour, normal, packed metal/roughness, AO and emissive
// stay registered. No map is rotated, which also keeps tangent-space normal directions valid.
// RTA_SAMPLE is textureGrad with the surface's own UV gradients in the fragment shader: the
// random offsets jump at cell borders, and gradients taken from the offset UVs there would pick
// the smallest mip level and draw seam lines. (A vertex shader has no gradients: level 0.)
const stochasticTilingGLSL = fragment => `
float rtaTileHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
vec2 rtaTileOffset( vec2 p ) { return vec2( rtaTileHash( p ), rtaTileHash( p + vec2( 19.19, 73.73 ) ) ); }
vec4 rtaStochasticSample( sampler2D tex, vec2 uv ) {
  vec2 cell = floor( uv ), f = fract( uv );
  ${fragment ? 'vec2 gx = dFdx( uv ), gy = dFdy( uv );\n  #define RTA_SAMPLE( t, p ) textureGrad( t, p, gx, gy )' : '#define RTA_SAMPLE( t, p ) textureLod( t, p, 0.0 )'}
  vec4 a, b, c, result;
  if( f.x + f.y < 1.0 ) {
    a = RTA_SAMPLE( tex, uv + rtaTileOffset( cell ) );
    b = RTA_SAMPLE( tex, uv - vec2( 1.0, 0.0 ) + rtaTileOffset( cell + vec2( 1.0, 0.0 ) ) );
    c = RTA_SAMPLE( tex, uv - vec2( 0.0, 1.0 ) + rtaTileOffset( cell + vec2( 0.0, 1.0 ) ) );
    result = a * ( 1.0 - f.x - f.y ) + b * f.x + c * f.y;
  } else {
    a = RTA_SAMPLE( tex, uv - vec2( 1.0, 0.0 ) + rtaTileOffset( cell + vec2( 1.0, 0.0 ) ) );
    b = RTA_SAMPLE( tex, uv - vec2( 0.0, 1.0 ) + rtaTileOffset( cell + vec2( 0.0, 1.0 ) ) );
    c = RTA_SAMPLE( tex, uv - vec2( 1.0, 1.0 ) + rtaTileOffset( cell + vec2( 1.0, 1.0 ) ) );
    result = a * ( 1.0 - f.y ) + b * ( 1.0 - f.x ) + c * ( f.x + f.y - 1.0 );
  }
  #undef RTA_SAMPLE
  return result;
}
`;
const stochasticMaterials = new WeakSet();
const STOCHASTIC_MAP_SAMPLE = /texture2D\(\s*(map|normalMap|roughnessMap|metalnessMap|aoMap|emissiveMap|alphaMap|specularColorMap|specularIntensityMap|bumpMap|clearcoatMap|clearcoatNormalMap|clearcoatRoughnessMap|iridescenceMap|transmissionMap|thicknessMap|sheenColorMap|sheenRoughnessMap)\s*,\s*(v\w+Uv)\s*\)/g;
function stochasticPatch(m){
  const tile = m.userData.original_slot_tiling;
  if(!tile || ((tile.x ?? 1) <= 1 && (tile.y ?? 1) <= 1) || stochasticMaterials.has(m)) return;
  stochasticMaterials.add(m);
  const previous = m.onBeforeCompile;
  m.onBeforeCompile = sh => {
    if(previous) previous(sh);
    for(const chunk of ['map_fragment','normal_fragment_maps','roughnessmap_fragment','metalnessmap_fragment','aomap_fragment','emissivemap_fragment','alphamap_fragment','specularmap_fragment','bumpmap_fragment','clearcoat_normal_fragment_maps','clearcoat_roughnessmap_fragment','clearcoat_fragment','iridescence_fragment','transmission_fragment'])
      if(THREE.ShaderChunk[chunk]) sh.fragmentShader = sh.fragmentShader.replace('#include <' + chunk + '>', THREE.ShaderChunk[chunk]);
    STOCHASTIC_MAP_SAMPLE.lastIndex = 0;
    if(STOCHASTIC_MAP_SAMPLE.test(sh.fragmentShader)){
      STOCHASTIC_MAP_SAMPLE.lastIndex = 0;
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', stochasticTilingGLSL(true) + '\nvoid main() {')
        .replace(STOCHASTIC_MAP_SAMPLE, (_, map, uv) => 'rtaStochasticSample( ' + map + ', ' + uv + ' )');
    }
    const vertexSamples = /texture2D\(\s*displacementMap\s*,\s*(v\w+Uv)\s*\)/g;
    sh.vertexShader = sh.vertexShader.replace('#include <displacementmap_vertex>', THREE.ShaderChunk.displacementmap_vertex);
    if(vertexSamples.test(sh.vertexShader)){
      vertexSamples.lastIndex = 0;
      sh.vertexShader = sh.vertexShader.replace('void main() {', stochasticTilingGLSL(false) + '\nvoid main() {')
        .replace(vertexSamples, (_, uv) => 'rtaStochasticSample( displacementMap, ' + uv + ' )');
    }
  };
  const priorKey = m.customProgramCacheKey?.bind(m);
  // only the maps' sampling changes (by UV): as safe for shared-material drawing as the hook before it
  m.onBeforeCompile.rtaBatchSafe = !previous || previous === THREE.Material.prototype.onBeforeCompile || previous.rtaBatchSafe === true;
  m.customProgramCacheKey = () => (priorKey ? priorKey() : '') + '-stochastic-tiling-v2';
  m.needsUpdate = true;
}

// ----------------------------------------------------------------- wet roads: reflections
// With Wet roads, the live view mirrors the scene in the water: the scene drawn once more
// from under the street (the camera reflected in it, as in a mirror), half as sharp, and
// the street surfaces show it where the sky would shine in them, blurred as much as they
// are rough, with Fresnel (strong at a glancing view, faint looking down) as any shine.
// Puddles: standing water in patches, smooth as a mirror and a little darker. The photo
// render traces its own reflections, of the same water and puddles (wetForPhoto)
const REFL_U = { reflMap: { value: null }, reflMatrix: { value: new THREE.Matrix4() }, reflOn: { value: 0 },
                 reflPlane: { value: 0 }, reflLod: { value: 6 }, puddles: { value: 0 } };
const REFL_PARS = `
uniform sampler2D reflMap;
uniform mat4 reflMatrix;
uniform float reflOn, reflPlane, reflLod, puddles;
float rPud = 0.0;
float rHash( vec2 p ){ return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float rNoise( vec2 p ){
  vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( rHash( i ), rHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( rHash( i + vec2( 0.0, 1.0 ) ), rHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
`;
// the puddles: where a broad pattern (metres across, with finer edges) is above the level
// the amount sets; only on the level street surfaces
const REFL_PUDDLE = `
if( puddles > 0.0 ){
  vec2 pq = vBakeWorld.xz;
  float pn = 0.55 * rNoise( pq / 6.5 ) + 0.3 * rNoise( pq / 2.1 + 17.0 ) + 0.15 * rNoise( pq / 0.7 + 3.0 );
  float lev = 1.0 - 0.62 * puddles;
  rPud = smoothstep( lev, lev + 0.05, pn ) * smoothstep( 0.85, 0.97, vBakeUp )
       * ( 1.0 - smoothstep( 0.25, 0.6, abs( vBakeWorld.y - reflPlane ) ) );
  diffuseColor.rgb *= 1.0 - 0.3 * rPud;
}
`;
const REFL_FRAG = `
#if defined( RE_IndirectSpecular )
if( reflOn > 0.5 ){
  vec4 rq = reflMatrix * vec4( vBakeWorld, 1.0 );
  // a little rippled by the surface's bump
  vec2 ruv = rq.xy / rq.w + ( normal.xy - nonPerturbedNormal.xy ) * 0.06;
  float rIn = step( 0.0, rq.w ) * step( 0.0, ruv.x ) * step( ruv.x, 1.0 ) * step( 0.0, ruv.y ) * step( ruv.y, 1.0 );
  float rw = rIn * smoothstep( 0.8, 0.95, vBakeUp ) * ( 1.0 - smoothstep( 0.25, 0.6, abs( vBakeWorld.y - reflPlane ) ) );
  if( rw > 0.0 ){
    vec3 rc = textureLod( reflMap, clamp( ruv, 0.0, 1.0 ), clamp( material.roughness * 12.0, 0.0, reflLod ) ).rgb;
    radiance = mix( radiance, rc, rw );
  }
}
#endif
`;
let reflRT = null;
const reflCam = new THREE.PerspectiveCamera(), reflV = {
  pos: new THREE.Vector3(), cam: new THREE.Vector3(), view: new THREE.Vector3(), look: new THREE.Vector3(), target: new THREE.Vector3(),
  rot: new THREE.Matrix4(), normal: new THREE.Vector3(0, 1, 0), plane: new THREE.Plane(), clip: new THREE.Vector4(), q: new THREE.Vector4() };

// the mirror picture for this frame (or none: dry, or reflections off)
function mirrorPass(){
  const wanted = world && LIGHT.wet > 0 && LIGHT.mirror && !(photo && photo.on) && !PROBE.skip.refl;
  REFL_U.puddles.value = world && LIGHT.wet > 0 ? LIGHT.puddles * Math.min(1, LIGHT.wet * 1.5) : 0;
  if(!wanted){ REFL_U.reflOn.value = 0; REFL_U.reflMap.value = null; return; }
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const w = Math.max(16, Math.floor(size.x / 2)), h = Math.max(16, Math.floor(size.y / 2));
  if(!reflRT || reflRT.width !== w || reflRT.height !== h){
    if(reflRT) reflRT.dispose();
    reflRT = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, generateMipmaps: true,
                                                minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    REFL_U.reflLod.value = Math.max(0, Math.log2(Math.min(w, h)) - 3);
  }
  // the camera reflected in the street's level (three's Reflector, for a level plane)
  const V = reflV, y = STREET_Y;
  camera.updateMatrixWorld();
  V.pos.set(0, y, 0); V.cam.setFromMatrixPosition(camera.matrixWorld);
  V.pos.x = V.cam.x; V.pos.z = V.cam.z;
  if(V.cam.y <= y + 0.01){ REFL_U.reflOn.value = 0; REFL_U.reflMap.value = null; return; }
  V.view.subVectors(V.pos, V.cam).reflect(V.normal).negate().add(V.pos);
  V.rot.extractRotation(camera.matrixWorld);
  V.look.set(0, 0, -1).applyMatrix4(V.rot).add(V.cam);
  V.target.subVectors(V.pos, V.look).reflect(V.normal).negate().add(V.pos);
  reflCam.position.copy(V.view);
  reflCam.up.set(0, 1, 0).applyMatrix4(V.rot).reflect(V.normal);
  reflCam.lookAt(V.target);
  reflCam.far = camera.far; reflCam.near = camera.near;
  reflCam.updateMatrixWorld();
  reflCam.projectionMatrix.copy(camera.projectionMatrix);
  REFL_U.reflMatrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
    .multiply(reflCam.projectionMatrix).multiply(reflCam.matrixWorldInverse);
  // nothing under the street drawn: the near plane tilted onto it (oblique clipping), 15 cm
  // above, so the street, the sidewalks and the blocks (10 cm up) are left out of their own
  // reflection, which would otherwise show their undersides
  V.plane.setFromNormalAndCoplanarPoint(V.normal, new THREE.Vector3(0, y + 0.15, 0)).applyMatrix4(reflCam.matrixWorldInverse);
  V.clip.set(V.plane.normal.x, V.plane.normal.y, V.plane.normal.z, V.plane.constant);
  const P = reflCam.projectionMatrix.elements;
  V.q.set((Math.sign(V.clip.x) + P[8]) / P[0], (Math.sign(V.clip.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]);
  V.clip.multiplyScalar(2 / V.clip.dot(V.q));
  P[2] = V.clip.x; P[6] = V.clip.y; P[10] = V.clip.z + 1; P[14] = V.clip.w;
  reflCam.projectionMatrixInverse.copy(reflCam.projectionMatrix).invert();
  // drawn without the mirror itself (it cannot show in its own picture), the painted lamp
  // pools on the ground, or new shadows
  REFL_U.reflOn.value = 0; REFL_U.reflMap.value = null;
  const glows = lamps && lamps.glows.visible, keep = renderer.getRenderTarget(), shadows = renderer.shadowMap.autoUpdate;
  if(glows) lamps.glows.visible = false;
  renderer.shadowMap.autoUpdate = false;
  renderer.setRenderTarget(reflRT);
  renderer.state.buffers.depth.setMask(true);
  renderer.clear();
  renderer.render(scene, reflCam);
  renderer.setRenderTarget(keep);
  renderer.shadowMap.autoUpdate = shadows;
  if(glows) lamps.glows.visible = true;
  REFL_U.reflMap.value = reflRT.texture; REFL_U.reflOn.value = 1; REFL_U.reflPlane.value = y;
}

// the light the bakes are for: the time of day, the sun, the lamps
const lightNow = () => ({ time, sun: LIGHT.sun, lamps: LIGHT.lamps, colour: LIGHT.colour, sky: SKY.id, rotation: SKY.rotation, strength: SKY.strength });
const keyOfLight = l => JSON.stringify([l.time, l.sun, l.lamps, l.colour, l.sky, l.rotation, l.strength]);
const bakeKey = () => keyOfLight(lightNow());
const TIME_NAMES = { dawn: 'Dawn', golden: 'Golden hour', day: 'Day', night: 'Night' };
const lightName = (t, sky) => t === 'hdri' ? (sky || (hdri ? hdri.entry.name : 'HDRI sky')) : TIME_NAMES[t];

// shows the bake for the light now (if Baked light is on and there is one), else the live light
function applyBake(){
  const b = BAKE.on ? BAKE.list.find(x => x.key === bakeKey()) || null : null;
  BAKE.shown = b;
  BAKE_U.bakeOn.value = b ? 1 : 0;
  BAKE_U.bakeMap.value = b ? b.map.texture : null;
  if(b){ BAKE_U.bakeMatrix.value.copy(b.matrix); BAKE_U.bakeTol.value.set(b.tol[0], b.tol[1], b.base, 0); }
  // walls and objects, from where that bake's camera stood
  const v = b && b.walls;
  BAKE_U.vbOn.value = v ? 1 : 0; BAKE_U.vbMap.value = v ? v.map.texture : null; BAKE_U.vbN.value = v ? v.mats.length : 0;
  if(v){
    BAKE_U.vbPos.value.copy(v.pos);
    v.mats.forEach((m, i) => BAKE_U.vbMat.value[i].copy(m));
    v.rects.forEach((r, i) => BAKE_U.vbRect.value[i].copy(r));
  }
  // the lamps' painted pools and the contact shadows are in the bake already
  if(lamps) lamps.glows.visible = lamps.level > 0 && !b;
  if(gtao) gtao.blendIntensity = 0;
  bakeNote();
}

function bakeNote(text, bad){
  const n = $('#bakeNote');
  if(!n) return;
  const box = $('#bakeOn');
  box.disabled = !BAKE.list.length; box.checked = BAKE.on;
  if(text === undefined){
    const any = BAKE.list.find(x => x.key === bakeKey());
    const about = b => `${lightName(b.time, b.sky)}, ${b.area === 'view' ? 'what you saw' : 'the whole place'} at ${Math.round(b.mpp * 100)} cm a pixel`
      + ` (${Math.max(b.map.width, b.map.height)} px)`
      + (b.walls ? `, walls and objects ${b.walls.mode === 'around' ? 'all round' : 'in view'}` : '') + `, ${b.samples} samples`;
    if(BAKE.busy) return;
    if(BAKE.shown) text = `Baked light on (${about(BAKE.shown)}). Move round freely: the streets, sidewalks and islands have the photo's light`
      + (BAKE.shown.walls ? `, and so do the walls, kerb faces, poles and objects the bake saw from where it was made; what it did not see keeps the live light.`
                          : `; walls, kerb faces and the ground under trees keep the live light.`);
    else if(BAKE.on && BAKE.list.length) text = `No bake for this light yet (${lightName(time)}${LIGHT.sun !== 1 || LIGHT.lamps !== 1 ? ', with these sun and lamp settings' : ''}): showing the live light. Bake light bakes it; going back to a baked light shows its bake again.`;
    else if(any) text = `Baked (${about(any)}). Tick Baked light to see it in the live view.`;
    else text = 'Bake light traces the light on the ground as Render photo does (it does not need a photo first) and keeps it, so the live view shows the photo\'s light while you move round. What you see: the ground in view now, as sharp as its size allows; the whole place: all of it, coarser. Walls and objects: the light on them too, from where you stand.';
    bad = false;
  }
  n.textContent = text; n.classList.toggle('bad', !!bad);
}

// the bakes are of this scene: a new scene starts without them
function dropBakes(){
  BAKE.cancel = true;
  for(const b of BAKE.list) dropBake(b);
  BAKE.list = [];
  applyBake();
}

// the area to bake: a square round where the camera looks, or the whole place, in
// square pixels, and a camera high above it (looking almost straight down, so the
// tracer's own camera, the same as the photo's, is used)
function bakeArea(kind){
  const box = new THREE.Box3().setFromObject(world);
  let x0 = box.min.x - 2, x1 = box.max.x + 2, z0 = box.min.z - 2, z1 = box.max.z + 2;
  const most = Math.min(bakePx(), renderer.capabilities.maxTextureSize);
  let mpp = Math.max(0.2, Math.max(x1 - x0, z1 - z0) / most);
  if(kind === 'view'){
    camera.updateMatrixWorld();
    // what the camera sees of the ground: where the edges and corners of the view meet
    // it (a ray over the horizon stops at a distance that grows with the height), within
    // the place; as sharp as the map's size allows, never finer than 10 cm a pixel
    const far = Math.max(150, 4 * Math.max(camera.position.y - box.min.y, 5)), seen = [];
    for(const [u, v] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [0, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]){
      aim.setFromCamera(new THREE.Vector2(u, v), camera);
      let p = onGround(aim.ray, box.min.y);
      if(!p || p.distanceTo(aim.ray.origin) > far) p = aim.ray.origin.clone().addScaledVector(aim.ray.direction, far);
      seen.push(p);
    }
    const a = [Math.max(x0, Math.min(...seen.map(p => p.x))), Math.min(x1, Math.max(...seen.map(p => p.x))),
               Math.max(z0, Math.min(...seen.map(p => p.z))), Math.min(z1, Math.max(...seen.map(p => p.z)))];
    if(a[1] - a[0] > 10 && a[3] - a[2] > 10){
      [x0, x1, z0, z1] = a;
      mpp = Math.max(0.1, Math.max(x1 - x0, z1 - z0) / most);
    }else kind = 'whole';
  }
  const w = Math.max(16, Math.ceil((x1 - x0) / mpp)), h = Math.max(16, Math.ceil((z1 - z0) / mpp));
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, sx = w * mpp, sz = h * mpp;
  const base = box.min.y, top = box.max.y, D = Math.max(400, 6 * Math.max(sx, sz));
  const cam = new THREE.PerspectiveCamera(THREE.MathUtils.radToDeg(2 * Math.atan(sz / 2 / D)), sx / sz,
                                          Math.max(1, D - (top - base) - 5), D + 10);
  cam.position.set(cx, base + D, cz);
  cam.up.set(0, 0, -1);                                                // the top of the map: north
  cam.lookAt(cx, base, cz);
  cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  // a world point to its place in the map (0..1), as the tracer saw it
  const matrix = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 1, 0, 0, 0, 0, 1)
    .multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
  return { kind, w, h, mpp, base, cam, matrix, centre: new THREE.Vector3(cx, base, cz) };
}

// the walls' bake, made from where the camera stands: the view itself (as sharp as the bake's
// size allows), or all round (four views a little wider than a quarter turn each, side by side
// in one map); each with where a world point falls in it
function wallViews(mode){
  if(mode !== 'view' && mode !== 'around') return { mode: 'none', list: [] };
  camera.updateMatrixWorld();
  const most = Math.min(bakePx(), renderer.capabilities.maxTextureSize), pos = camera.position.clone();
  const make = (cam, w, h, rect) => {
    cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const matrix = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 1, 0, 0, 0, 0, 1)
      .multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    return { cam, w, h, rect, matrix };
  };
  if(mode === 'view'){
    const asp = camera.aspect, side = Math.min(most, 1600);
    const w = asp >= 1 ? side : Math.max(16, Math.round(side * asp)), h = asp >= 1 ? Math.max(16, Math.round(side / asp)) : side;
    const cam = new THREE.PerspectiveCamera(camera.fov, asp, Math.max(0.05, camera.near), camera.far);
    cam.position.copy(camera.position); cam.quaternion.copy(camera.quaternion);
    return { mode, pos, W: w, H: h, list: [make(cam, w, h, [0, 0, w, h])] };
  }
  const S = Math.min(1024, Math.floor(most / 2));
  const list = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dz], i) => {
    const cam = new THREE.PerspectiveCamera(95, 1, 0.05, camera.far);
    cam.position.copy(pos); cam.lookAt(pos.x + dx, pos.y, pos.z + dz);
    return make(cam, S, S, [(i % 2) * S, Math.floor(i / 2) * S, S, S]);
  });
  return { mode, pos, W: 2 * S, H: 2 * S, list };
}

function dropBake(b){
  b.map.dispose();
  if(b.walls) b.walls.map.dispose();
}

let bakeQuad = null;
// the light reaching each spot: the traced (denoised) picture over the colour of what it
// saw, and the height of that surface; nothing where the surface is too dark to tell
function lightMap(light, aux, w, h, into = null, at = null){
  if(!bakeQuad) bakeQuad = new FullScreenQuad(new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false,
    uniforms: { light: { value: null }, albedo: { value: null }, height: { value: null }, offset: { value: new THREE.Vector2() } },
    vertexShader: 'precision highp float; uniform mat4 modelViewMatrix; uniform mat4 projectionMatrix; in vec3 position;\n'
      + 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'precision highp float; uniform sampler2D light, albedo, height; uniform vec2 offset; out vec4 outColor;\n'
      + 'void main(){ ivec2 p = ivec2(gl_FragCoord.xy - offset); vec3 c = texelFetch(light, p, 0).rgb;\n' + SANE_GLSL + '\n'
      + 'vec3 a = texelFetch(albedo, p, 0).rgb; float hgt = texelFetch(height, p, 0).r;\n'
      + 'bool ok = max(max(a.r, a.g), a.b) > 0.01 && !isnan(hgt);\n'
      + 'outColor = ok ? vec4(min(3.14159265 * c / max(a, vec3(0.02)), vec3(6.0e4)), hgt) : vec4(0.0, 0.0, 0.0, 1.0e4); }' }));
  const map = into || new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false,
                                                          minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
  const u = bakeQuad.material.uniforms;
  u.light.value = light; u.albedo.value = aux.albedo.texture; u.height.value = (aux.height || aux.dist).texture;
  u.offset.value.set(at ? at[0] : 0, at ? at[1] : 0);
  const keep = renderer.getRenderTarget(), auto = renderer.autoClear;
  if(at) map.viewport.set(at[0], at[1], w, h);
  renderer.autoClear = !at;                                            // into its part only: the other views stay
  renderer.setRenderTarget(map);
  bakeQuad.render(renderer);
  if(at) map.viewport.set(0, 0, map.width, map.height);
  renderer.autoClear = auto;
  renderer.setRenderTarget(keep);
  return map;
}

// samples until there are `samples`, a few tiles at a time, waiting for the graphics card
// between them, so the live view keeps moving meanwhile
async function traceBake(pt, samples, progress){
  const gl = renderer.getContext();
  const pause = ms => new Promise(r => setTimeout(r, ms));
  let k = 1;
  while(pt.samples < samples){
    if(BAKE.cancel) return false;
    if(pt.isCompiling){ progress(); await pause(250); pt.renderSample(); continue; }
    const t = performance.now();
    for(let i = 0; i < k && pt.samples < samples; i++) pt.renderSample();
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    while(gl.getSyncParameter(sync, gl.SYNC_STATUS) !== gl.SIGNALED) await pause(4);
    gl.deleteSync(sync);
    const dt = performance.now() - t;
    k = dt < 30 ? Math.min(k * 2, 256) : dt > 90 ? Math.max(1, k >> 1) : k;
    progress();
    await pause(0);
  }
  return true;
}

// Bake light: a window to choose the lights (the physical sky's times, the HDRI skies), then each
// baked in turn, and the view back in its own light
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PHYSICAL_TIMES = [['dawn', 'Dawn'], ['golden', 'Golden hour'], ['day', 'Day'], ['night', 'Night']];
const lightFor = choice => ({ ...lightNow(), sky: choice.sky, time: choice.sky === 'physical' ? choice.time : 'hdri' });
let bakePopFor = 'view';                                              // 'view': Bake light · 'export': Bake now (the export's light maps)
const EXPORT_BAKE_MAX = 4;                                            // light maps for 4 lights at most (each a full set in memory and in the file)
const choiceNow = () => SKY.id === 'physical' ? { sky: 'physical', time } : { sky: SKY.id, time: 'hdri' };
const choiceName = c => c.sky === 'physical' ? PHYSICAL_TIMES.find(t => t[0] === c.time)[1] : (skyList.find(e => e.id === c.sky)?.name || 'HDRI sky');
function bakeLight(){
  if(BAKE.busy || BAKE.series){ BAKE.cancel = true; return; }        // the button stops it
  if(!world || busy) return;
  openBakePop('view');
}
function openBakePop(kind){
  bakePopFor = kind;
  const max = kind === 'export' ? EXPORT_BAKE_MAX : BAKE_KEEP, sets = LIGHT_BAKES.desktop.sets;
  $('#bakeTitle').textContent = kind === 'export' ? 'Bake light maps for' : 'Bake light for';
  $('#bakePop .note').textContent = kind === 'export'
    ? 'Tick the lights to bake light maps for (sky light and bounce; the sun stays live), with the size and quality chosen. Each light adds a full set of light maps to the file and its own bake time. The view returns to its own light after; the visitor\'s page switches the light maps when that time or sky is picked.'
    : 'Tick the lights to bake. They are baked one after another with the area, quality and walls chosen in the Light panel, and its sun, lamps and sky settings. The view returns to its own light after. The HTML export carries every bake whose sky goes into the file, and the visitor\'s page uses it when that time or sky is picked.';
  const now = choiceNow();
  const has = c => (kind === 'export' ? [...(sets?.values() || [])].some(s => s.choice.sky === c.sky && s.choice.time === c.time) : BAKE.list.some(b => b.key === keyOfLight(lightFor(c)))) ? '<small>baked</small>' : '';
  const row = (c, label) => `<label class="ds-row"><input type="checkbox" data-sky="${esc(c.sky)}" data-time="${esc(c.time)}"${c.sky === now.sky && c.time === now.time ? ' checked' : ''}><span>${esc(label)}</span>${has(c)}</label>`;
  $('#bakePhysical').innerHTML = PHYSICAL_TIMES.map(([t, label]) => row({ sky: 'physical', time: t }, label)).join('');
  $('#bakeHdris').innerHTML = skyList.length ? skyList.map(e => row({ sky: e.id, time: 'hdri' }, e.name)).join('') : '<div class="note">No HDRI skies in the list.</div>';
  const boxes = () => [...$('#bakePop').querySelectorAll('input[type=checkbox]')];
  const count = () => {
    const n = boxes().filter(b => b.checked).length;
    $('#bakeGo').disabled = !n || n > max; $('#bakeGo').textContent = n > 1 ? `Bake ${n} lights` : 'Bake';
    $('#bakeWhere').textContent = n > max ? `At most ${max} at once: untick ${n - max}.` : n > 1 ? `${n} bakes, one after another: about ${n} times as long as one. Stop baking ends it.` : '';
  };
  boxes().forEach(b => b.addEventListener('change', count)); count();
  $('#bakePop').hidden = false; $('#bakeGo').focus();
}
function closeBakePop(){ $('#bakePop').hidden = true; }
$('#bakeClose').addEventListener('click', closeBakePop);
$('#bakeCancel').addEventListener('click', closeBakePop);
addEventListener('keydown', e => { if(e.key === 'Escape' && !$('#bakePop').hidden) closeBakePop(); });
$('#bakeGo').addEventListener('click', () => {
  const chosen = [...$('#bakePop').querySelectorAll('input:checked')].map(b => ({ sky: b.dataset.sky, time: b.dataset.time }));
  closeBakePop(); if(chosen.length) (bakePopFor === 'export' ? bakeExportSeries : bakeSeries)(chosen);
});
// the 3D tab in a light: a time of the physical sky, or an HDRI sky (loaded the first time)
async function lightTo(c){
  if(c.sky === 'physical'){
    if(SKY.id !== 'physical') await useSky('physical');
    setTime(c.time);
    if(TIMES[c.time]?.sky) await skyFor(TIMES[c.time]);
  } else await useSky(c.sky);
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
}
async function bakeSeries(chosen){
  const back = SKY.id === 'physical' ? { sky: 'physical', time } : { sky: SKY.id, time: 'hdri' };
  const same = chosen.length === 1 && chosen[0].sky === back.sky && chosen[0].time === back.time;
  if(same){ await bakeOne(); return; }
  BAKE.series = true; BAKE.cancel = false; $('#btnBake').textContent = 'Stop baking';
  let made = 0;
  try{
    for(let i = 0; i < chosen.length && !BAKE.cancel; i++){
      const c = chosen[i], name = c.sky === 'physical' ? PHYSICAL_TIMES.find(t => t[0] === c.time)[1] : (skyList.find(e => e.id === c.sky)?.name || 'HDRI sky');
      bakeNote(`Light ${i + 1} of ${chosen.length}: ${name}. Setting the light…`);
      await lightTo(c);
      if(c.sky !== 'physical' && SKY.id !== c.sky){ bakeNote(`${name} could not be loaded: skipped.`, true); continue; }
      if(await bakeOne(`${name} (${i + 1} of ${chosen.length})`)) made++;
    }
  }finally{
    BAKE.series = false;
    await lightTo(back);
    $('#btnBake').textContent = 'Bake light';
    applyBake();
    bakeNote(`${made} of ${chosen.length} lights baked${BAKE.cancel ? ' (stopped)' : ''}. Each is used when the view is in its light; the HTML export carries them all.`);
  }
}
async function bakeOne(label = ''){
  if(BAKE.busy) return false;
  if(!world || busy) return false;
  if(photo && photo.on) stopPhoto();
  const kind = $('#bakeArea').value, samples = Math.max(1, Math.round(+$('#bakeQuality').value) || 128), key = bakeKey(), bakeTime = time, bakeLightNow = lightNow();
  BAKE.busy = true; if(!BAKE.series) BAKE.cancel = false;
  $('#btnBake').textContent = 'Stop baking'; $('#btnPhoto').disabled = true;
  const started = performance.now();
  const secs = () => Math.round((performance.now() - started) / 1000);
  const job = window.trackJob ? window.trackJob('Baking the light') : null;
  if(job) job.set('building the ray-tracing structure of the scene');
  bakeNote('Preparing the bake: building the ray-tracing structure of the scene…');
  await new Promise(r => setTimeout(r, 30));
  let pt;
  try{ pt = await pathTracer(); }
  catch(e){
    BAKE.busy = false;
    $('#btnBake').textContent = BAKE.series ? 'Stop baking' : 'Bake light'; $('#btnPhoto').disabled = !world;
    bakeNote('Bake light is not available here: ' + e.message, true);
    if(job) job.done(false, e.message);
    BAKE.cancel = true; return false;
  }
  const a = bakeArea(kind);
  const faces = wallViews($('#bakeWalls') ? $('#bakeWalls').value : 'none');
  const keepPt = { sync: pt.synchronizeRenderSize, tiles: pt.tiles.clone() };
  let aux = null, faux = [], atlas = null, done = false;
  try{
    // traced as the photo, but matt: what comes back is the light the surfaces take in and
    // give back evenly, not their shine (that stays live)
    // the lamps as in the photo, poles and heads too: their shadows fall on the ground (from
    // above they cover a few spots, which keep the live light)
    const st = stage({ lampMeshes: true, around: a.centre, lampCount: 4000 });
    const matt = new Map();
    try{
      scene.traverseVisible(o => {
        if(!o.isMesh) return;
        for(const m of [].concat(o.material)) if(m.isMeshStandardMaterial && !matt.has(m)){
          matt.set(m, { metalness: m.metalness, metalnessMap: m.metalnessMap, own: Object.prototype.hasOwnProperty.call(m, 'specularIntensity'), spec: m.specularIntensity });
          m.metalness = 0; m.metalnessMap = null; m.specularIntensity = 0;
        }
      });
      pt.synchronizeRenderSize = false;
      pt._pathTracer.setSize(a.w, a.h);
      pt.tiles.set(Math.ceil(a.w / 512), Math.ceil(a.h / 512));
      const ownUv = tracerUvSets(THREE, scene);
      try{ pt.setScene(scene, a.cam); } finally { ownUv(); }
    }finally{
      for(const [m, v] of matt){
        m.metalness = v.metalness; m.metalnessMap = v.metalnessMap;
        if(v.own) m.specularIntensity = v.spec; else delete m.specularIntensity;
      }
    }
    // what the tracer sees, drawn without noise: colour, direction and height (from above), or
    // distance (from the walls' views)
    AUX_BASE.value = a.base;
    try{
      aux = renderAux(a.w, a.h, { cam: a.cam, kinds: ['albedo', 'normal', 'height'], extra: st.extra });
      for(const f of faces.list){
        AUX_CAM.value.copy(f.cam.position);
        faux.push(renderAux(f.w, f.h, { cam: f.cam, kinds: ['albedo', 'normal', 'dist'], extra: st.extra }));
      }
    }finally{ unstage(st); }
    // the time left from the samples' own pace (the shader compiling first is not part of it):
    // the work is every view's pixels times the samples
    const views = [{ w: a.w, h: a.h, cam: null, aux, label: a.kind === 'view' ? 'the ground you see' : 'the whole place' }]
      .concat(faces.list.map((f, i) => ({ ...f, aux: faux[i], label: faces.list.length > 1 ? `walls and objects, view ${i + 1} of ${faces.list.length}` : 'walls and objects you see' })));
    const work = views.reduce((k, v) => k + v.w * v.h * samples, 0);
    let workDone = 0, paced = null;
    const lights = [];
    for(let vi = 0; vi < views.length; vi++){
      const v = views[vi];
      if(vi > 0){
        pt._pathTracer.setSize(v.w, v.h);
        pt.tiles.set(Math.ceil(v.w / 512), Math.ceil(v.h / 512));
        pt.setCamera(v.cam);
      }
      pt.reset();
      const ok = await traceBake(pt, samples, () => {
        const n = Math.floor(pt.samples), s = secs(), now = workDone + n * v.w * v.h;
        if(n >= 1 && paced === null) paced = { work: now, t: performance.now() };
        const rate = paced && now - paced.work > 0 ? (now - paced.work) / ((performance.now() - paced.t) / 1000) : 0;
        const left = rate > 0 ? (work - now) / rate : null;
        bakeNote(pt.isCompiling && !n ? `Compiling the path tracer's shader for this graphics card… ${s} s (the first time in a session it can take a minute or more).`
          : (label ? label + ': ' : '') + `Baking the light of ${v.label} (${v.w} × ${v.h} px): ${n} of ${samples} samples, ${s} s`
            + (left != null ? `, about ${Math.max(1, Math.round(left))} s left.` : '.') + ' The view stays live meanwhile.');
        if(job) job.set(pt.isCompiling && !n ? "compiling the path tracer's shader (once a session)" : `${v.label}: ${n} of ${samples} samples`,
                        pt.isCompiling && !n ? null : now / work, left);
      });
      if(!ok) throw new Error('stopped');
      workDone += samples * v.w * v.h;
      const c = (() => { try{ return lightIn(pt.target); }catch(e){ return null; } })();
      if(c && c.lit === 0) throw new Error(`the traced light came out ${c.bad ? 'invalid' : 'black'} on this graphics card (${gpuInfo().name})`);
      // the noise cleared as the photo's is (if the denoiser is there), then into the light map
      let light = pt.target.texture, out = null;
      if(DENOISE){
        try{
          bakeNote('Clearing the noise (Open Image Denoise)…');
          if(job) job.set('clearing the noise (Open Image Denoise)', workDone / work);
          if(!denoiser){
            denoiserLoad = denoiserLoad || Denoiser.load(renderer.getContext(), new URL('./vendor/oidn/rt_hdr_calb_cnrm.tza', import.meta.url).href);
            denoiser = await denoiserLoad;
          }
          if(BAKE.cancel) throw new Error('stopped');
          out = new THREE.WebGLRenderTarget(v.w, v.h, { type: THREE.FloatType, format: THREE.RGBAFormat, depthBuffer: false,
                                                        minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
          renderer.initRenderTarget(out);
          const tex = rt => renderer.properties.get(rt.texture).__webglTexture;
          try{
            denoiser.denoise({ color: tex(pt.target), albedo: tex(v.aux.albedo), normal: tex(v.aux.normal), output: tex(out), width: v.w, height: v.h });
          }finally{ renderer.resetState(); }
          light = out.texture;
        }catch(e){
          if(out){ out.dispose(); out = null; }
          if(e.message === 'stopped') throw e;
          console.error('Bake light: denoiser', e);
        }
      }
      if(vi === 0) lights.push(lightMap(light, v.aux, v.w, v.h));
      else{
        if(!atlas){
          atlas = new THREE.WebGLRenderTarget(faces.W, faces.H, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false,
                                                                  minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
          const keep = renderer.getRenderTarget(), cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha();
          renderer.setRenderTarget(atlas); renderer.setClearColor(0x000000, 1e4); renderer.clear();
          renderer.setClearColor(cc, ca); renderer.setRenderTarget(keep);
        }
        lightMap(light, v.aux, v.w, v.h, atlas, v.rect);
      }
      if(out) out.dispose();
    }
    const map = lights[0];
    const walls = atlas ? { map: atlas, mode: faces.mode, pos: faces.pos.clone(), mats: faces.list.map(f => f.matrix),
                            rects: faces.list.map(f => new THREE.Vector4(...f.rect)) } : null;
    BAKE.list = BAKE.list.filter(b => { if(b.key !== key) return true; dropBake(b); return false; });
    BAKE.list.unshift({ key, light: bakeLightNow, time: bakeTime, sky: bakeTime === 'hdri' && hdri ? hdri.entry.name : null, area: a.kind, mpp: a.mpp, samples, map, matrix: a.matrix,
                        base: a.base, tol: [0.03 + 0.1 * a.mpp, 0.06 + 0.2 * a.mpp], seconds: secs(), walls });
    atlas = null;
    while(BAKE.list.length > BAKE_KEEP) dropBake(BAKE.list.pop());
    BAKE.on = true;
    done = true;
  }catch(e){
    if(e.message !== 'stopped'){ console.error('Bake light:', e); bakeNote('The bake did not work here: ' + e.message, true); }
  }finally{
    if(aux) for(const rt of Object.values(aux)) rt.dispose();
    for(const fa of faux) for(const rt of Object.values(fa)) rt.dispose();
    if(atlas) atlas.dispose();
    // the tracer back as the photo has it, its big pictures let go
    pt.synchronizeRenderSize = keepPt.sync; pt.tiles.copy(keepPt.tiles);
    pt._pathTracer.setSize(16, 16);
    pt.reset();
    BAKE.busy = false;
    $('#btnBake').textContent = BAKE.series ? 'Stop baking' : 'Bake light'; $('#btnPhoto').disabled = !world;
  }
  if(job) job.done(done, done ? `${samples} samples` : (BAKE.cancel ? 'by you' : 'see the 3D tab'));
  if(done){
    applyBake(); bakeNote(`Baked in ${secs()} s. ` + $('#bakeNote').textContent);
    msg.textContent = 'Baked light on: move round freely. B switches it off and on to compare with the live light.';
    setTimeout(() => { if(msg.textContent.startsWith('Baked light on')) msg.textContent = ''; }, 8000);
  }
  else if(BAKE.cancel){ applyBake(); bakeNote('The bake was stopped. ' + $('#bakeNote').textContent); }
  return done;
}

function loop(){
  if(!visible||document.hidden||webglLost){ running = false;trafficAt=0; return; }
  if(FPS.on) fpsTick();
  if(document.querySelector('dialog[open] .studio-canvas')){trafficAt=0;requestAnimationFrame(loop);return;}
  // Keep the captured view still and let packaging use the CPU/GPU budget. UI
  // progress continues to paint without redrawing millions of triangles per yield.
  if(webExporting||CAPTURE.busy||modelExporting){requestAnimationFrame(loop);return;}
  for(const t of waterTextures)t.offset.set(performance.now()*.000014,performance.now()*.000009);
  animateSea(performance.now());
  walk();
  { const now = performance.now(), dt = trafficAt ? Math.min(.1, (now - trafficAt) / 1000) : 0; trafficAt = now; if(!(photo && photo.on)) trafficPanel?.tick(dt); vfxRuntime?.tick(dt, camera); if(!PROBE.skip.clouds) clouds3D?.update(dt, camera, time === 'night' ? new THREE.Color(0x3a4a66) : time === 'golden' || time === 'dawn' ? new THREE.Color(0xffdfc4) : new THREE.Color(0xf6f9ff), renderer?.toneMappingExposure || 1); }
  if(!(photo && photo.on) && !floorView?.walk && !walkSim?.on) controls.update();     // the photo's camera stays exactly put; a walk turns the camera itself
  reflectionProbeEditor?.tick();
  dotsTick();
  // foliage LOD and culling: every other frame while the view moves (a wider view margin then)
  if(!PROBE.skip.plants && (!viewMoving || (plantTick ^= 1))) plants?.update(camera, viewMoving);
  if(PROBE.on){ const t = performance.now(); draw(); PROBE.cpu += performance.now() - t; PROBE.draws++; } else draw();
  requestAnimationFrame(loop);
}

// FPS counter in the viewport's top right corner (console: fps, fps on, fps off): frames a second,
// the average frame time and the slowest frame over the last half second. Kept in this browser.
const FPS = { on: false, el: null, n: 0, t0: 0, last: 0, worst: 0 };
try{ FPS.on = localStorage.getItem('rta.view3d.fps') === '1'; }catch(e){}
function fpsShow(on){
  FPS.on = on === undefined ? !FPS.on : !!on;
  if(FPS.on && !FPS.el){
    FPS.el = document.createElement('div');
    FPS.el.className = 'rta-fps';
    FPS.el.setAttribute('aria-live', 'off');
    FPS.el.style.cssText = 'position:absolute;top:10px;right:10px;z-index:5;pointer-events:none;padding:3px 8px;border-radius:6px;'
      + 'background:rgba(15,23,42,.78);color:#e2e8f0;font:600 11px/1.4 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;'
      + 'letter-spacing:.02em;font-variant-numeric:tabular-nums;white-space:nowrap';
    FPS.el.textContent = '… fps';
    host.appendChild(FPS.el);
  }
  if(FPS.el) FPS.el.hidden = !FPS.on;
  FPS.n = 0; FPS.t0 = performance.now(); FPS.last = 0; FPS.worst = 0;
  try{ localStorage.setItem('rta.view3d.fps', FPS.on ? '1' : '0'); }catch(e){}
  return FPS.on;
}
// Meshlet build badge under the fps counter: progress while the cluster DAG builds, then a short
// "ready" note that fades; the console prints the same steps (console-commands.js).
const MLB = { el: null, token: null, timer: 0 };
function meshletBadge(text, kind){
  clearTimeout(MLB.timer);
  if(!text){ if(MLB.el) MLB.el.hidden = true; return; }
  if(!MLB.el){
    MLB.el = document.createElement('div');
    MLB.el.className = 'rta-meshlet-badge';
    MLB.el.setAttribute('role', 'status');
    MLB.el.style.cssText = 'position:absolute;right:10px;z-index:5;pointer-events:none;padding:3px 8px;border-radius:6px;'
      + 'background:rgba(15,23,42,.78);font:600 11px/1.4 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;'
      + 'letter-spacing:.02em;font-variant-numeric:tabular-nums;white-space:nowrap;transition:opacity .4s ease';
    host.appendChild(MLB.el);
  }
  const fps = FPS.on && FPS.el && !FPS.el.hidden ? FPS.el : null;
  MLB.el.style.top = (fps ? fps.offsetTop + fps.offsetHeight + 6 : 10) + 'px';
  MLB.el.style.color = kind === 'ok' ? '#86efac' : '#fcd34d';
  MLB.el.style.opacity = '1';
  MLB.el.textContent = text;
  MLB.el.hidden = false;
  if(kind === 'ok') MLB.timer = setTimeout(() => { MLB.el.style.opacity = '0'; MLB.timer = setTimeout(() => meshletBadge(''), 450); }, 4000);
}
addEventListener('rta-meshlet-build-start', e => {
  const d = e.detail || {};
  MLB.token = d.token;
  if(d.total) meshletBadge(`Building meshlets · 0/${d.total} meshes · 0%`);
});
addEventListener('rta-meshlet-progress', e => {
  const d = e.detail || {};
  if(d.token !== MLB.token || !d.total || d.done >= d.total) return;
  meshletBadge(`Building meshlets · ${d.done}/${d.total} meshes · ${Math.round(d.done * 100 / d.total)}%`);
});
addEventListener('rta-meshlet-build-stopped', e => { if(e.detail?.token === MLB.token) meshletBadge(''); });
addEventListener('rta-meshlet-built', e => {
  const d = e.detail || {};
  if(d.token !== undefined && d.token !== MLB.token) return;
  meshletBadge(d.meshletizedMeshes ? `Meshlets ready · ${d.meshletizedMeshes} meshes · ${(d.totalClusters || 0).toLocaleString()} clusters` : 'Meshlets on · no mesh is big enough', 'ok');
});
function fpsTick(){
  if(!FPS.el) fpsShow(true);
  const now = performance.now();
  if(FPS.last) FPS.worst = Math.max(FPS.worst, now - FPS.last);
  FPS.last = now; FPS.n++;
  const span = now - FPS.t0;
  if(span < 500) return;
  const fps = FPS.n * 1000 / span;
  FPS.el.textContent = `${Math.round(fps)} fps · ${(span / FPS.n).toFixed(1)} ms · worst ${Math.round(FPS.worst)} ms` + (DYN.low ? ` · res ${Math.round(DYN.scale * 100)}%` : '');
  FPS.el.style.color = fps >= 50 ? '#86efac' : fps >= 30 ? '#fde68a' : '#fca5a5';
  FPS.n = 0; FPS.t0 = now; FPS.worst = 0;
}
window.rta3DFps = on => fpsShow(on);

// FPS probe (console: fps probe): the view orbits about 2.5 s per test (at least 15 frames), each test leaving one part of
// the picture out, and the frame times show what each part costs on this computer. Everything is put
// back afterwards (camera, effects, resolution).
async function fpsProbe(onRow){
  if(!renderer || !visible) throw new Error('Open the 3D tab first.');
  if(PROBE.on) throw new Error('A probe is already running.');
  if(photo && photo.on) throw new Error('Leave Render when still first.');
  const gl = renderer.getContext(), dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const keep = { pos: camera.position.clone(), target: controls.target.clone(), gtao: gtao?.enabled, lumen: lumenPass?.enabled, bloom: bloom?.enabled, dof: dof.enabled,
                 sunAuto: sun?.shadow?.autoUpdate, autoReset: renderer.info.autoReset };
  const post = !!(keep.gtao || keep.lumen || keep.bloom || keep.dof);
  const tests = [
    ['As you see it now', { dyn: VIEW.dynRes !== false }],
    ['Full resolution', {}],
    ['  without shadow redraw', { skip: { shadow: 1 } }],
    world && LIGHT.wet > 0 && LIGHT.mirror ? ['  without reflections', { skip: { refl: 1 } }] : null,
    post ? ['  without AO / depth of field / bloom', { post: 1 }] : null,
    plants ? ['  without foliage update', { skip: { plants: 1 } }] : null,
    heavyLod?.stats().ready ? ['  without simplified far detail', { skip: { heavy: 1 } }] : null,
    batchDraw?.stats().built ? ['  without shared materials drawn together', { skip: { batch: 1 } }] : null,
    ['  sorted by material (fewer state changes)', { matSort: 1 }],
    ['  at half resolution', { res: .5 }],
    ['  all of these off, half resolution', { all: 1 }],
  ].filter(Boolean);
  const apply = c => {
    PROBE.skip = c.all ? { shadow: 1, refl: 1, plants: 1, clouds: 1, meshlet: 1, post: 1 } : (c.skip ? { ...c.skip } : {});
    if(c.post) PROBE.skip.post = 1;
    PROBE.res = c.all ? .5 : (c.res || 0); PROBE.dyn = !!c.dyn;
    renderer.setOpaqueSort(c.matSort ? opaqueByMaterial : null);
    const off = !!(c.all || c.post);
    if(gtao) gtao.enabled = off ? false : keep.gtao; if(lumenPass) lumenPass.enabled = off ? false : keep.lumen; if(bloom) bloom.enabled = off ? false : keep.bloom; dof.enabled = off ? false : keep.dof;
    if(sun && !sunCascades) sun.shadow.autoUpdate = PROBE.skip.shadow ? false : keep.sunAuto;
  };
  const off = controls.target.clone(), d = camera.position.clone().sub(off), rad = Math.hypot(d.x, d.z), y = d.y, a0 = Math.atan2(d.z, d.x);
  let angle = a0;
  const run = c => new Promise(res => {
    angle = a0;                                                         // every test orbits the same arc, so the rows compare the same views
    apply(c);
    let t0 = 0, last = 0, n = 0, k = 0, sum = 0, worst = 0, calls = 0, tris = 0, start = 0;
    const step = now => {
      if(!start) start = now;
      if(last) angle += Math.min(.05, (now - last) / 1000) * .5;              // half a radian a second
      camera.position.set(off.x + Math.cos(angle) * rad, off.y + y, off.z + Math.sin(angle) * rad);
      camera.lookAt(off); lastInput = performance.now(); accDirty = true;
      if(++k > 3 && now - start > 600){                                    // the first 0.6 s (and 3 frames) settle the test
        if(!t0){ t0 = now; PROBE.cpu = 0; PROBE.draws = 0; }
        else { const ft = now - last; sum += ft; n++; worst = Math.max(worst, ft); calls += renderer.info.render.calls; tris += renderer.info.render.triangles; }
      }
      renderer.info.reset();
      last = now;
      if(!t0 || (now - t0 < 2000 || n < 15) && now - t0 < 8000) requestAnimationFrame(step);   // 2 s and 15 frames (8 s at most)
      else res({ ms: sum / Math.max(1, n), worst, cpu: PROBE.cpu / Math.max(1, PROBE.draws), calls: Math.round(calls / Math.max(1, n)), tris: Math.round(tris / Math.max(1, n)) });
    };
    requestAnimationFrame(step);
  });
  const rows = [];
  PROBE.on = true; renderer.info.autoReset = false;
  try{
    for(const [name, c] of tests){ const r = { name, ...(await run(c)) }; rows.push(r); onRow?.(r, rows); }
  } finally {
    PROBE.on = false; PROBE.skip = {}; PROBE.res = 0; renderer.setOpaqueSort(null);
    DYN.low = false; composer?.setPixelRatio(renderer.getPixelRatio());
    if(gtao) gtao.enabled = keep.gtao; if(lumenPass) lumenPass.enabled = keep.lumen; if(bloom) bloom.enabled = keep.bloom; dof.enabled = keep.dof;
    if(sun && !sunCascades) sun.shadow.autoUpdate = keep.sunAuto;
    renderer.info.autoReset = keep.autoReset; renderer.info.reset();
    camera.position.copy(keep.pos); controls.target.copy(keep.target); controls.update();
    sunCascades?.redrawAll(); accDirty = true;
  }
  // What holds the triangles: the visible meshes (copies of an instanced mesh counted), heaviest first.
  const heavy = new Map(), mats = new Set(), progs = new Set(); let meshes = 0, instTris = 0, plainTris = 0, meshletTris = 0;
  scene.traverseVisible(o => {
    if(!o.isMesh || !o.geometry) return;
    const g = o.geometry, n = g.index ? g.index.count : g.attributes.position?.count || 0;
    const per = Math.min(n, g.drawRange?.count ?? Infinity) / 3, copies = o.isInstancedMesh ? o.count : 1, tris = per * copies;
    meshes++; if(o.isInstancedMesh) instTris += tris; else plainTris += tris;
    for(const m of [].concat(o.material || [])){ mats.add(m); progs.add(m.type + '|' + (m.customProgramCacheKey?.() || '') + '|' + Object.keys(m).filter(k => m[k]?.isTexture).sort().join()); }
    if(!o.isInstancedMesh && per >= (meshletCtrl?.getSettings?.()?.minTriangles ?? 15000)) meshletTris += tris;
    let named = o; while(named && !named.name && named.parent && named.parent !== scene) named = named.parent;
    const key = (named?.name || o.type) + (o.isInstancedMesh ? ' (instanced)' : '');
    const h = heavy.get(key) || { name: key, tris: 0, meshes: 0, copies: 0 };
    h.tris += tris; h.meshes++; h.copies += copies; heavy.set(key, h);
  });
  const top = [...heavy.values()].sort((a, b) => b.tris - a.tris).slice(0, 8);
  return { gpu, width: size.x, height: size.y, pixelRatio: renderer.getPixelRatio(), programs: renderer.info.programs?.length || 0, rows,
           scene: { meshes, instTris, plainTris, meshletTris, top, heavy: heavyLod?.stats(), batch: batchDraw?.stats(), batchWhy: world ? batching().why(world) : null, looks: world ? batching().looks(world) : null, materials: mats.size, kinds: progs.size } };
}
window.rta3DProbe = onRow => fpsProbe(onRow);

function note(text, bad){
  msg.textContent = '';
  const n = $('#scene3dNote');
  if(n){ n.textContent = text; n.classList.toggle('bad', !!bad); }
}

// drawn only while the 3D tab is showing
window.addEventListener('view3d', e => {
  visible = !!e.detail;
  if(!visible || (!renderer && !init())) return;
  resize();
  staleCheck();
  if(!running){ running = true; requestAnimationFrame(loop); }
});
$('#btnScene3d').addEventListener('click', () => generate(false));
// Export the rendered scene rather than the last GLB: includes placed objects,
// the current camera, ground and lights. Large maps include every built patch.
$('#webTextureCompression').addEventListener('change',()=>queueTextureWarmup(world));
$('#webTextureSize').addEventListener('change',()=>queueTextureWarmup(world));
// target 'desktop': the Desktop version section (folder ZIP or single HTML, with the mobile page when
// ticked); 'mobile': the Mobile version section (one HTML file, downloaded or saved to the network folder).
// One line on the phone file: what was made lighter, and how much memory a phone needs to open it.
// ---------------------------------------------------------------- baked light for the export (phone-bake.js)
// The scene's sky light (its soft shadows in corners, under eaves and trees, and the light bounced
// off nearby surfaces) worked out once on this computer and stored in light maps, for the file you
// export. Each version's Light choice (Live or Baked) decides: Baked bakes at export when there is
// no bake for this scene, these settings and this sky yet, and reuses the last one otherwise. The
// phone bake uses the phone's simplified meshes; the desktop bake the full meshes and more pages.
// The sun stays live in both (the phone: one shadow map drawn when the sun moves; desktop: cascades).
const LIGHT_BAKES = {
  phone: {select: '#mobileExportLight', size: '#phoneBakeSize', quality: '#phoneBakeQuality', note: '#phoneBakeNote', budgets: PHONE_BAKE_BUDGETS, simplify: true, who: 'the phone', bake: null, rate: null},
  desktop: {select: '#webExportLight', size: '#desktopBakeSize', quality: '#desktopBakeQuality', note: '#desktopBakeNote', budgets: DESKTOP_BAKE_BUDGETS, simplify: false, who: 'the desktop file', bake: null, rate: null},
};
let lightBakeBusy = false, lightBakeStop = false;
const bakeSettings = kind => { const b = LIGHT_BAKES[kind]; return {pages: b.budgets[$(b.size).value] || Object.values(b.budgets)[1], samples: Math.max(8, +$(b.quality).value || 128)}; };
// The sun's light, for its bounce: towards the sun, and its colour with its strength (linear).
// The direct sun stays live; what it bounces off sunlit surfaces into the shade is baked for the
// sun as it is now, so moving the sun in the 3D tab makes the bake out of date.
const bakeSun = () => sun && sun.intensity > 0 ? {direction: sun.position.clone().sub(sun.target.position).normalize(), color: sun.color.clone().multiplyScalar(sun.intensity)} : null;
const sunKey = () => { const s = bakeSun(); return s ? [...s.direction.toArray().map(v => v.toFixed(2)), (s.color.r + s.color.g + s.color.b).toFixed(1)] : 'no sun'; };
const lightBakeKey = kind => { const {pages, samples} = bakeSettings(kind); return sceneFingerprint([world, ground], JSON.stringify([SKY.id, SKY.rotation, SKY.strength, time === 'night', kind, pages, samples, sunKey(), 'bounce-colour-v1'])); };
const wantsBake = kind => $(LIGHT_BAKES[kind].select)?.value === 'baked';
const currentBake = kind => { const b = LIGHT_BAKES[kind]; return b.bake && world && b.bake.key === lightBakeKey(kind) ? b.bake : null; };
function lightBakeNote(kind, text){ const n = $(LIGHT_BAKES[kind].note); if(n) n.textContent = text; }
const minutes = s => s < 60 ? `${Math.max(1, Math.round(s))} s` : `${Math.round(s / 60)} min`;
function lightBakeState(kind){
  if(lightBakeBusy) return;
  const b = LIGHT_BAKES[kind];
  for(const settings of document.querySelectorAll(`.rta-light-settings[data-for="${b.select.slice(1)}"]`)) settings.hidden = !wantsBake(kind);
  if(kind === 'desktop') bakePreviewState();
  if(!wantsBake(kind)){ lightBakeNote(kind, `Live light: ${kind === 'phone' ? 'the phone draws' : 'the viewer draws'} sun and sky light as it goes.`); return; }
  if(PATCHES){ lightBakeNote(kind, 'Baked light works on scenes opened whole; this map is built in patches, so it exports with live light.'); return; }
  const ready = currentBake(kind);
  if(ready){ const r = ready.result; lightBakeNote(kind, `Baked light ready: ${r.layout.entries.length.toLocaleString()} meshes on ${r.pages} light map pages, ${r.samples} samples. Export uses it at once.`); return; }
  const {pages, samples} = bakeSettings(kind), rate = LIGHT_BAKES.phone.rate || LIGHT_BAKES.desktop.rate;
  lightBakeNote(kind, (b.bake ? 'The scene, the sky or these settings changed since the last bake. ' : '') +
    `Export bakes first (up to ${pages} pages × ${samples} samples)` + (rate ? `: about ${minutes(rate * pages * samples)} on this computer.` : '. The first bake shows how long it takes on this computer; you can stop it.'));
}
function lightBakeStates(){ lightBakeState('phone'); lightBakeState('desktop'); }
for(const kind of Object.keys(LIGHT_BAKES)) for(const id of ['select', 'size', 'quality']) $(LIGHT_BAKES[kind][id])?.addEventListener('change', lightBakeStates);
// keep the notes true while the scene or the light changes
setInterval(() => { if(!lightBakeBusy && document.visibilityState === 'visible' && (wantsBake('phone') || wantsBake('desktop'))) lightBakeStates(); }, 4000);
setTimeout(lightBakeStates, 0);
// The bake an export needs: the current one, or a new one baked now (status: the export's note;
// a Stop baking button beside it). Throws 'Baking stopped.' when stopped.
async function ensureLightBake(kind, status){
  const ready = currentBake(kind); if(ready) return ready;
  if(PATCHES) return null;
  hideBakePreview();                                   // the bake reads the scene's own meshes
  const b = LIGHT_BAKES[kind], started = performance.now(), {pages, samples} = bakeSettings(kind);
  const stop = document.createElement('button'); stop.type = 'button'; stop.className = 'btn secondary'; stop.textContent = 'Stop baking';
  stop.onclick = () => { lightBakeStop = true; stop.disabled = true; }; status.after(stop);
  lightBakeBusy = true; lightBakeStop = false;
  const job = window.trackJob ? window.trackJob(`Baking light for ${b.who}`) : null;
  try{
    if(!bvhLib) bvhLib = await import('three-mesh-bvh');
    const {receivers, occluders, plants} = bakeTargets([world, ground]);
    if(!receivers.length) throw new Error('Nothing in this scene can take a light map.');
    const say = text => { status.textContent = text; lightBakeNote(kind, text); job?.set?.(text); };
    const result = await bakePhoneLight(THREE, renderer, bvhLib, {receivers, occluders, plants,
      environment: scene.environment, envIntensity: scene.environmentIntensity ?? 1, envRotation: scene.environmentRotation,
      sun: bakeSun(), sunBounce: true, pages, samples, simplify: b.simplify, progress: say, cancelled: () => lightBakeStop});
    const seconds = (performance.now() - started) / 1000;
    b.rate = seconds / Math.max(1, result.pages * result.samples);
    b.bake = {key: lightBakeKey(kind), result, seconds: Math.round(seconds)};
    job?.done?.(true);
    return b.bake;
  }catch(error){
    job?.done?.(false, error.message === 'Baking stopped.' ? 'stopped by you' : error.message);
    throw error;
  }finally{
    lightBakeBusy = false; stop.remove(); lightBakeState(kind); showBakePreview();
  }
}
// Preview baked light: the desktop bake shown in this view (phone-bake.js previewBake), so its look
// can be judged before exporting. Bake now bakes without exporting. The preview steps aside while
// a bake or an export reads the scene, and goes when the scene is built again.
let bakePreview = null;
function hideBakePreview(){ if(bakePreview){ bakePreview.undo(); bakePreview = null; } }
function showBakePreview(){
  const box = $('#bakePreview'); if(!box?.checked || bakePreview || lightBakeBusy || webExporting) return;
  const bake = currentBake('desktop'); if(!bake) return;
  bakePreview = previewBake(THREE, bake.result); bakePreview.world = world;
}
function bakePreviewState(){
  const box = $('#bakePreview'); if(!box) return;
  if(bakePreview && bakePreview.world !== world){ bakePreview = null; box.checked = false; }     // the scene was built again
  box.disabled = !currentBake('desktop') && !bakePreview;
}
$('#bakePreview')?.addEventListener('change', () => { if($('#bakePreview').checked) showBakePreview(); else hideBakePreview(); });
$('#btnBakeNow')?.addEventListener('click', async () => {
  const note = $('#desktopBakeNote'), button = $('#btnBakeNow');
  if(!world || !renderer){ note.textContent = 'Generate or open a 3D scene first.'; return; }
  if(busy || BAKE.busy || webExporting || lightBakeBusy || (photo && photo.on)){ note.textContent = 'Finish the current build, export or photo render first.'; return; }
  openBakePop('export');
});
// Bake now's lights, one after another: each one's light maps kept (LIGHT_BAKES.desktop.sets) for the
// export, the view back in its own light after
async function bakeExportSeries(chosen){
  const note = $('#desktopBakeNote'), button = $('#btnBakeNow'), b = LIGHT_BAKES.desktop, back = choiceNow();
  b.sets ||= new Map(); button.disabled = true; let made = 0, stopped = false;
  try{
    for(let i = 0; i < chosen.length; i++){
      const c = chosen[i], name = choiceName(c);
      note.textContent = `Light ${i + 1} of ${chosen.length}: ${name}. Setting the light…`;
      if(!(c.sky === back.sky && c.time === back.time) || chosen.length > 1) await lightTo(c);
      if(c.sky !== 'physical' && SKY.id !== c.sky){ note.textContent = `${name} could not be loaded: skipped.`; continue; }
      const bake = await ensureLightBake('desktop', note);
      if(bake){ for(const [k, s] of b.sets) if(s.choice.sky === c.sky && s.choice.time === c.time) b.sets.delete(k); b.sets.set(bake.key, {choice: c, light: lightNow(), name, bake}); made++; }
    }
  }catch(error){ stopped = error.message === 'Baking stopped.'; note.textContent = stopped ? 'Baking stopped.' : 'Could not bake: ' + error.message; }
  finally{
    if(chosen.length > 1 || chosen[0].sky !== back.sky || chosen[0].time !== back.time) await lightTo(back);
    const here = [...b.sets.values()].find(s => s.bake.key === lightBakeKey('desktop')); if(here) b.bake = here.bake;
    button.disabled = false; $('#bakePreview').checked = !!currentBake('desktop'); showBakePreview(); lightBakeState('desktop'); bakePreviewState();
  }
  if(chosen.length > 1) note.textContent = `${made} of ${chosen.length} lights baked${stopped ? ' (stopped)' : ''}. The export carries each set of light maps, and the page switches to it when that time or sky is picked.`;
}
// One line on the phone file: what was made lighter, and how much memory a phone needs to open it.
function phoneSummary(lite,bytes){
  const p=lite.phone||{},mb=phoneMemoryMB(bytes),parts=[];
  if(p.simplifiedMeshes)parts.push(`${p.simplifiedMeshes} meshes simplified (${p.trianglesBefore.toLocaleString()} → ${p.trianglesAfter.toLocaleString()} triangles)`);
  if(p.imagesResized)parts.push(`${p.imagesResized} images made 1024 px`);
  if(p.plantsLighter)parts.push(`${p.plantsLighter} plants without their full-detail level`);
  return `Lighter for phones: ${parts.length?parts.join(', '):'nothing needed'}. A phone needs about ${mb>=1024?(mb/1024).toFixed(1)+' GB':mb+' MB'} to open it${mb>PHONE_MEMORY.comfortableMB?': too much for many phones. Hide layers or plants the phone version does not need, then export again.':'.'}`;
}
async function exportWebScene(target, {fileSuffix = ''} = {}) {
  const forMobile = target === 'mobile', lightKind = forMobile ? 'phone' : 'desktop';
  let chainPhone = false;
  const button = forMobile ? $('#btnExportMobile') : $('#btnExportWeb'), status = forMobile ? $('#mobileExportNote') : $('#webExportNote');
  if (!world || !renderer) { status.textContent = 'Generate a 3D scene before exporting.'; return; }
  let projectName;
  try { projectName = webPublish.name(); } catch (error) { status.textContent = error.message; $('#webProjectName').focus(); return; }
  if (forMobile) { webPublish.clear(); if (webPublish.wantsURL()) { const problem = await webPublish.ready(); if (problem) { status.textContent = problem; return; } } }
  if (busy || BAKE.busy || (photo && photo.on)) { status.textContent = 'Finish the current build or photo render before exporting.'; return; }
  if (PATCHES && (!PATCHES.finished || [...PATCHES.items.values()].some(it => it.state !== 'ready' || !it.url))) {
    status.textContent = 'Wait until every map patch has finished building successfully before exporting.'; return;
  }
  const folderMode = !forMobile && $('#webExportMode')?.value === 'folder';
  const suggestedFile = forMobile ? (projectName + fileSuffix + '.html') : (folderMode ? (projectName + '.zip') : (projectName + '.html'));
  const collectExportMaterials = rootObj => {
    const byId = new Map();
    const tc = document.createElement('canvas'); tc.width = 48; tc.height = 48;
    const tctx = tc.getContext('2d');
    rootObj?.traverse?.(o => {
      if (!o.isMesh || o.userData?.rta_runtime) return;
      const objName = (o.name && o.name.trim()) || (o.parent?.name && o.parent.name.trim()) || o.uuid.slice(0, 8);
      for (const m of [].concat(o.material || [])) {
        if (!m) continue;
        let rec = byId.get(m.uuid);
        if (!rec) {
          const name = (m.name && m.name.trim()) || (objName ? `${objName} Mat` : `Material ${byId.size + 1}`);
          const color = m.color?.getStyle ? m.color.getStyle() : '#64748b';
          let thumbUrl = '';
          try {
            const img = m.map?.image;
            if (img && (img.width || img.naturalWidth)) {
              tctx.clearRect(0, 0, 48, 48);
              tctx.drawImage(img, 0, 0, 48, 48);
              thumbUrl = tc.toDataURL('image/jpeg', 0.72);
            }
          } catch {}
          rec = {
            id: m.uuid,
            name,
            color,
            roughness: Number(m.roughness ?? 0.6),
            metalness: Number(m.metalness ?? 0.0),
            thumbUrl,
            scopedToObjectsOnly: true,
            ownerObjects: [],
          };
          byId.set(m.uuid, rec);
        }
        rec.ownerObjects.push({ objectName: objName, meshUuid: o.uuid });
      }
    });
    return Array.from(byId.values());
  };
  const collectSceneObjectChoices = root => {
    const map = new Map();
    root?.traverse?.(o => {
      const ro = o.userData?.road_object;
      const oid = ro?.object_id || ro?.id;
      const name = (ro?.properties?.name || ro?.name || o.name || '').trim();
      if (!oid && !name) return;
      const key = String(oid || name);
      if (!map.has(key)) map.set(key, { id: String(oid || ''), copyId: String(ro?.copy_id || ''), name: name || String(oid) });
    });
    return Array.from(map.values()).slice(0, 200);
  };
  const cacheEl = $('#webExportCache');
  const exportOpts = await openHtmlExportModal({
    defaultFileName: suggestedFile,
    modeLabel: forMobile ? 'Export Mobile Scene' : 'Export Web Scene',
    materials: collectExportMaterials(world || scene),
    sceneObjects: collectSceneObjectChoices(world || scene),
    defaultCacheEnabled: cacheEl ? !!cacheEl.checked : true,
  });
  if (!exportOpts) { status.textContent = 'Export cancelled.'; return; }
  const cacheEnabled = exportOpts.cacheEnabled !== false;
  if (cacheEl) cacheEl.checked = cacheEnabled;
  const saveHandle = exportOpts.fileHandle || null;
  const chosenFileName = exportOpts.fileName || suggestedFile;
  busy = true; webExporting = true; $('#btnExportWeb').disabled = $('#btnExportMobile').disabled = true; $('#btnScene3d').disabled = true; $('#btnScene3dUpdate').disabled = true;
  const temporary = [];
  document.getElementById('webExportSizeReport')?.remove();document.getElementById('webExportMobileDownload')?.remove();
  const previewWasOn = !!bakePreview; hideBakePreview();             // the export reads the scene's own meshes
  const floorBack = floorViewAside();                                  // the HTML stands alone: a floor or walk open here is not part of it
  try {
    // Light: Baked bakes now when this scene has no current bake for these settings (Stop baking ends it)
    const lightBake = wantsBake(lightKind) && !PATCHES ? await ensureLightBake(lightKind, status) : null;
    status.textContent = 'Packaging the scene and offline viewer…';
    await skiesReady;
    let exportEntries = selectedExportSkies(skyList, webSkySelection);
    if (importedScene?.levels?.length) {
      const anyAllowsAll = importedScene.levels.some(lv => !Array.isArray(lv.lighting?.hdris));
      if (!anyAllowsAll) {
        const unionHdris = new Set(importedScene.levels.flatMap(lv => lv.lighting?.hdris || []));
        exportEntries = exportEntries.filter(e => unionHdris.has(e.id));
      }
    }
    const libraries = await loadWebLibraries();
    // Render when still (path tracing in the viewer): desktop automatic, phones by a button
    const stillDesktop = !forMobile && !!$('#webExportStill')?.checked, stillPhone = !!$('#mobileExportStill')?.checked;
    if (forMobile ? stillPhone : stillDesktop || ($('#webExportMobile')?.checked && stillPhone)) Object.assign(libraries, await stillRenderLibraries());
    let exportWorld = world, exportLamps = lamps && lamps.group, lampItems = lamps ? lamps.items.map(it => ({head:it.head.toArray(), foot:it.foot.toArray(), dir:it.dir.toArray()})) : [];
    if (PATCHES) {
      // Fetch unloaded distant patches too; never export the streaming placeholders.
      exportWorld = new THREE.Group(); exportWorld.name = 'Complete road scene';
      const allLamps = [], patches = [...PATCHES.items.values()].map(it => ({url: it.url}));
      for (let i = 0; i < patches.length; i++) {
        status.textContent = `Packaging map patch ${i + 1} of ${patches.length}…`;
        const url = patches[i].url;
        const gltf = await new GLTFLoader().loadAsync(url); temporary.push(gltf.scene);
        prepare(gltf.scene); exportWorld.add(gltf.scene);
        const response = await fetch(url.replace(/\.glb$/, '.json'));
        if (!response.ok) throw new Error('Could not read the lights for a map patch.');
        allLamps.push(...((await response.json()).lamps || []));
      }
      allLamps.push(...lampDefinitionsForAssets(window.roadSceneAssets || []));
      exportLamps = webExportLampGeometry(allLamps); if (exportLamps) temporary.push(exportLamps);
      lampItems = allLamps.map(([x,y,z,dx,dz]) => ({head:[x+dx*(LAMP.arm-0.15),y+LAMP.height-0.2,z+dz*(LAMP.arm-0.15)],foot:[x,y,z],dir:[dx,0,dz]}));
    }
    const sourceSky = SKY.id, includeCurrentSky = sourceSky === 'physical' || exportEntries.some(e=>e.id===sourceSky);
    if(exportWorld!==world)for(const root of [...htmlImports.values(),...layoutSurfaceImports.values(),...(roadObjects.root&&roadObjects.root.parent===world?[roadObjects.root]:[])])exportWorld.add(root.clone(true));
    // Baked light: the baked copy of the scene (light maps on uv1), the phone's or the desktop's
    const useBake = !!lightBake && !PATCHES && exportWorld === world;
    let exportGround = ground;
    if(useBake){ exportWorld = bakedCopy(THREE, world, lightBake.result).root; exportGround = bakedCopy(THREE, ground, lightBake.result).root; }
    let exportMaterialPackages = null;
    {
      const pkgMap = new Map();
      exportWorld.traverse(n => {
        const ro = n.userData?.road_object;
        const oid = ro?.object_id || ro?.id;
        const pkg = ro?.properties?.material_package;
        if (oid && Array.isArray(pkg) && pkg.length && !pkgMap.has(oid)) pkgMap.set(oid, [...new Set(pkg)]);
      });
      if (pkgMap.size) {
        const res = await fetch('/api/object-materials');
        if (res.ok) {
          const lib = await res.json();
          const byId = new Map((lib.materials || []).map(m => [m.id, m]));
          const neededIds = [...new Set([...pkgMap.values()].flat())].filter(id => byId.has(id));
          if (neededIds.length) {
            const loader = new THREE.TextureLoader();
            const loadCh = async (meta, ch, srgb = false) => {
              if (!meta.channels?.includes(ch)) return null;
              const t = await loader.loadAsync('/api/object-materials/' + meta.id + '/' + ch + (meta.revision ? '?v=' + meta.revision : ''));
              t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
              t.wrapS = t.wrapT = meta.kind === 'udim' ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
              return t;
            };
            const builtMats = new Map();
            await Promise.all(neededIds.map(async id => {
              const meta = byId.get(id);
              const [map, normalMap, mr, specularColorMap, aoMap, bumpMap] = await Promise.all([
                loadCh(meta, 'base_color', true), loadCh(meta, 'normal'), loadCh(meta, 'metallic_roughness'),
                loadCh(meta, 'specular', true), loadCh(meta, 'ambient_occlusion'), loadCh(meta, 'height')
              ]);
              const mat = new THREE.MeshPhysicalMaterial({
                name: meta.name, map, normalMap, roughnessMap: mr, metalnessMap: mr,
                metalness: meta.metallic ? 1 : 0, bumpMap, roughness: 1, specularColorMap, aoMap,
                transparent: (meta.has_alpha || meta.input_channels?.includes('opacity') || false) && !meta.unlinked?.includes('alpha'),
                side: THREE.DoubleSide
              });
              mat.userData.object_material = { id: meta.id, kind: meta.kind, ...(meta.kind === 'udim' ? { columns: meta.columns, rows: meta.rows } : {}) };
              builtMats.set(id, { meta, mat });
            }));
            exportMaterialPackages = new THREE.Group();
            exportMaterialPackages.name = '__rta_material_packages__';
            exportMaterialPackages.visible = false;
            const emptyGeo = new THREE.BufferGeometry();
            for (const [oid, ids] of pkgMap) {
              for (const id of ids) {
                const entry = builtMats.get(id);
                if (!entry) continue;
                const holder = new THREE.Mesh(emptyGeo, entry.mat);
                holder.visible = false;
                holder.userData = { rta_package_for: oid, rta_package_mat: { id: entry.meta.id, name: entry.meta.name, kind: entry.meta.kind, columns: entry.meta.columns, rows: entry.meta.rows } };
                exportMaterialPackages.add(holder);
              }
            }
            if (!exportMaterialPackages.children.length) exportMaterialPackages = null;
            else temporary.push(exportMaterialPackages);
          }
        }
      }
    }
    const state = captureWebScene(THREE, {scene, world: exportWorld, camera, controls, renderer, clip: sceneDepth.clip, includeSky:sourceSky === 'physical',
      environment: skyNow ? skyNow.plain : scene.background,
      extra: [exportGround, ...getSeaExportObjects(), ...getTerrainExportObjects(), exportLamps, exportMaterialPackages, decals3D?.group?.children?.length ? decals3D.group : null, stars && stars.parent === scene ? stars : null]});
    state.camera.vertical=!!VIEW.vertical;                              // straight verticals (View)
    state.camera.sharp=VIEW.sharp!==false;                              // sharp when still (View)
    state.shots=shotsPanel?.list()||[];                                  // saved views (the HTML's Views button)
    state.shadowQuality = ($('#webShadowQuality')?.dataset.userChosen ? $('#webShadowQuality').value : (SHADOW_QUALITY[LIGHT.shadowQ] ? LIGHT.shadowQ : ($('#webShadowQuality')?.value || 'medium')));
    state.lumen = normalizeLumenSettings(LUMEN);
    state.stillRender = forMobile ? stillPhone : stillDesktop;
    state.htmlCache = cacheEnabled;
    state.look = captureLook(look.settings, look.lut);
    state.dof = { on: !forMobile && DOF.on, fstop: DOF.fstop, focusDistance: DOF.on ? focusDistance(true) : DOF.distance };
    state.weather = { ...WEATHER };
    // Export real-world GPS geo-reference when the scene came from map coordinates
    state.geoRef = (() => {
      const fromScene = importedScene?.geo_ref || window.rtaSceneAPI?.current?.geo_ref || null;
      if (fromScene && Number.isFinite(Number(fromScene.originLat)) && Number.isFinite(Number(fromScene.originLng))) {
        return {
          originLat: Number(fromScene.originLat),
          originLng: Number(fromScene.originLng),
          northDeg: Number(fromScene.northDeg) || 0,
          bounds: Array.isArray(fromScene.bounds) && fromScene.bounds.length === 4 ? fromScene.bounds.map(Number) : null,
          source: String(fromScene.source || 'scene'),
        };
      }
      const lp = window.LargeRoadAreas?.project?.();
      if (lp?.kind === 'coords' && Array.isArray(lp.bounds) && lp.bounds.length === 4 && lp.bounds.every(v => Number.isFinite(Number(v)))) {
        const [west, east, north, south] = lp.bounds.map(Number);
        return { originLat: (north + south) / 2, originLng: (west + east) / 2, northDeg: 0, bounds: [west, east, north, south], source: 'large-areas' };
      }
      const rawVals = ['coLeft', 'coRight', 'coTop', 'coBottom'].map(id => String($('#' + id)?.value ?? '').trim());
      if (rawVals.every(s => s !== '')) {
        const vals = rawVals.map(Number);
        if (vals.every(v => Number.isFinite(v)) && (vals[0] !== vals[1] || vals[2] !== vals[3])) {
          const [west, east, north, south] = vals;
          return { originLat: (north + south) / 2, originLng: (west + east) / 2, northDeg: 0, bounds: [west, east, north, south], source: 'coords' };
        }
      }
      return null;
    })();
    const expectedBuildings=importedScene?.layers?.filter(layer=>layer.visible&&layer.role==='building'&&layer.object_group!=='surrounding').length||0;
    if(state.exportStats.selectableObjects<expectedBuildings)throw new Error(`The scene has ${expectedBuildings} visible building layers, but only ${state.exportStats.selectableObjects} selectable identities reached export. Reopen the saved scene or Update view before exporting.`);
    const expectedCopies=importedScene?.layers?.filter(layer=>layer.visible&&layer.role==='building'&&layer.object_group!=='surrounding').map(layer=>layer.id)||[];
    const exportedCopies=new Set();const collectCopies=node=>{if(node.userData?.road_object?.copy_id)exportedCopies.add(node.userData.road_object.copy_id);for(const child of node.children||[])collectCopies(child);};collectCopies(state.scene.object);
    if(expectedCopies.some(id=>!exportedCopies.has(id)))throw new Error('Some visible building layers have no exported identity. Reopen the saved scene or Update view before exporting.');
    state.exportStats.expectedBuildingCopies=expectedCopies;
    Object.assign(state,{floorCatalog:{...htmlAssets.floorCatalog},floorImages:{...htmlAssets.floorImages},propertyImages:{...htmlAssets.propertyImages},bakedErt:{...htmlAssets.bakedErt}});
    state.interiorSetup = window.rtaSceneAPI?.current?.interior || importedScene?.interior || null;   // lights, doors, movable objects and seats in the unit walk
    state.character = window.rtaSceneAPI?.current?.character || importedScene?.character || null;
    state.walkStart = walkSim?.start_point || window.rtaSceneAPI?.current?.walk_start || importedScene?.walk_start || null;   // where the HTML's walk simulation starts
    state.traffic = trafficPanel?.exportState() || null;state.interiors=parallaxMaps?.exportState()||null;state.reflectionProbes=reflectionProbeEditor?.exportState()||null;state.clouds=clouds3D?.getSettings()||null;state.dataCenter=window.rtaDataCenter?.getExportPayload?.()||null;
    state.activeLevel = importedScene?.active_level || 'main';
    state.levels = Array.isArray(importedScene?.levels) && importedScene.levels.length ? importedScene.levels.map(lv => ({
      id: lv.id,
      name: lv.name,
      is_main: !!lv.is_main,
      lighting: lv.lighting || {times: ['dawn','golden','day','night'], hdris: null},
      items: (lv.resolved_items || []).map(it => ({
        copy_id: it.id,
        source_copy_id: it.source_id || it.id,
        object_id: it.object_id,
        visible: !!it.visible,
        position: it.position || [0,0,0],
        rotation_deg: Number(it.rotation_deg) || 0,
        scale: Number(it.scale) || 1,
        object_group: it.object_group || '',
      })),
      foliage: (lv.foliage || []).map(f => ({id: f.id, object_id: f.object_id, visible: !!f.visible})),
    })) : null;
    state.lighting = {time, lampLevel: lamps ? lamps.level : 0, windowLevel: (TIMES[time]?.lamps || 0) * LIGHT.lamps, lamps:lampItems};state.editorLight={...LIGHT};state.editorSky={...SKY};
    // the bake made for the light as it is now (shown or not); a bake for another light is left out, and the note says so
    const bakeNow = BAKE.shown || BAKE.list.find(x => x.key === bakeKey()) || null;
    state.bake = includeCurrentSky && !useBake ? captureBakedLight(THREE, renderer, bakeNow, BAKE_WORLD_VERT, BAKE_FRAG) : null;
    // the bakes of the other lights (Bake light's window), for the skies that go into the file: the
    // viewer uses each when the visitor picks its time or sky
    const lightOfBake = b => b.light ? { ...b.light, name: b.light.sky === 'physical' ? PHYSICAL_TIMES.find(t => t[0] === b.light.time)?.[1] : skyList.find(e => e.id === b.light.sky)?.name } : null;
    const skyGoes = id => id === 'physical' || exportEntries.some(e => e.id === id) || (includeCurrentSky && id === sourceSky);
    if(state.bake) state.bake.light = lightOfBake(bakeNow);
    state.bakes = useBake ? [] : BAKE.list.filter(b => b !== bakeNow && b.light && skyGoes(b.light.sky)).map(b => {
      const c = captureBakedLight(THREE, renderer, b, '', ''); delete c.vertex; delete c.fragment; c.light = lightOfBake(b); return c; });
    state.bakeShader = state.bakes.length ? { vertex: BAKE_WORLD_VERT, fragment: BAKE_FRAG } : null;
    const bakedNames = [state.bake, ...state.bakes].filter(Boolean).map(b => b.light?.name).filter(Boolean);
    const bakeNote = (useBake || state.bake || !BAKE.list.length ? '' : !bakeNow ? 'No bake for the light the file opens with: the light changed after baking (time of day, sun, lamps or sky). ' : 'The bake of this light was left out: its sky is not among the exported skies. ')
      + (state.bakes.length ? `Baked lights in the file: ${bakedNames.join(', ')} (used when the visitor picks that time or sky). ` : '');
    if(useBake) state.phoneBake = {pages: lightBake.result.pages, density: lightBake.result.density, samples: lightBake.result.samples, envIntensity: lightBake.result.envIntensity, withSun: lightBake.result.withSun, target: lightKind};
    // Bake now's other lights (desktop): their light map pages, when laid out as the main bake's
    if(useBake){
      const sets = lightKind === 'desktop' ? [...(LIGHT_BAKES.desktop.sets?.values() || [])] : [], layoutOf = r => JSON.stringify(r.layout.entries.map(e => [e.page, ...e.rect]));
      const mainSet = sets.find(s => s.bake === lightBake), mainLayout = layoutOf(lightBake.result);
      state.phoneBake.light = mainSet ? {...mainSet.choice, name: mainSet.name} : {...choiceNow(), name: choiceName(choiceNow())};
      state.phoneBake.scale = lightBake.result.scale;
      const skyGoesHere = id => id === 'physical' || exportEntries.some(e => e.id === id) || (includeCurrentSky && id === sourceSky);
      state.phoneBakes = sets.filter(s => s.bake !== lightBake && skyGoesHere(s.choice.sky) && layoutOf(s.bake.result) === mainLayout).map(s => ({
        light: {...s.choice, name: s.name}, scale: s.bake.result.scale, envIntensity: s.bake.result.envIntensity, withSun: s.bake.result.withSun, size: PHONE_PAGE,
        pages: s.bake.result.canvases.map(c => { const url = c.toDataURL('image/webp', .92); return url.startsWith('data:image/webp') ? url : c.toDataURL('image/png'); })}));
    }
    state.skyCurrent = includeCurrentSky ? sourceSky : 'physical'; state.initialPhysical = !includeCurrentSky; state.skies = [];
    if(includeCurrentSky && sourceSky !== 'physical')state.initialHDRI={id:sourceSky,rotation:SKY.rotation,strength:SKY.strength,sun:LIGHT.sun*100,lamps:LIGHT.lamps*100};
    for(let i=0;i<exportEntries.length;i++){
      const entry=exportEntries[i];status.textContent=`Embedding sky ${i+1} of ${exportEntries.length}: ${entry.name}…`;
      let packed;
      try{packed=await buildHdri(entry,1024,false);state.skies.push(captureWebSky(THREE,renderer,packed,entry));}
      finally{dropHdri(packed);}
    }
    if(!forMobile&&$('#webExportMode').value==='folder')splitWebPackageMeshes(THREE,state);
    // the phone file gets simplified copies of the large meshes (web-mobile-lite.js); the desktop file is packed as before
    // the mobile version with the desktop one: when either version has Baked light, the phone file is
    // made next on its own, with its own Light choice (a baked desktop scene is not the phone's), as
    // <project>-mobile.html; with Live light for both it is made from the desktop scene as before
    chainPhone=!forMobile&&!!$('#webExportMobile')?.checked&&!PATCHES&&(wantsBake('phone')||useBake);
    const withMobile=!forMobile&&!!$('#webExportMobile')?.checked&&!chainPhone;
    const wantsPhone=forMobile||(withMobile&&$('#webExportMode').value!=='folder');
    const phoneMeshes=wantsPhone?await packPhoneMeshes(THREE,state.pendingMeshes,(i,n)=>{status.textContent=`Simplifying meshes for the phone (${i+1} of ${n})…`;}):null;
    // Smaller baked meshes (export window): copies of a mesh baked at different sizes share it (desktop file only)
    const shareBaked=!forMobile&&useBake&&!wantsPhone&&!!$('#webExportShareBaked')?.checked;
    await packWebMeshes(state,(i,n,vertices)=>{status.textContent=`Compressing large mesh ${i+1} of ${n} (${vertices.toLocaleString()} vertices)…`;},{shareBaked});
    status.textContent='Embedding building images…';
    await embedPropertyImages(state);
    state.floorsIncluded=$('#webExportFloors').checked;
    if(state.floorsIncluded){status.textContent='Embedding published building floors and plans…';await embedFloorViews(THREE,state,url=>new GLTFLoader().loadAsync(url));status.textContent='Embedding baked light (Baked ERT)…';await embedBakedLight(state);}
    const skipCompression=$('#btnSkipTextureCompression');let skipTextures=false;skipCompression.hidden=false;skipCompression.onclick=()=>{skipTextures=true;skipCompression.disabled=true;};
    let textureReport;try{textureReport=await compressStateTextures(state,{enabled:$('#webTextureCompression').value!=='off',quality:$('#webTextureCompression').value==='small'?'small':'high',sources:exportTextureSources(exportWorld),maxSize:Number($('#webTextureSize').value),budgetMs:30000,progress:message=>{status.textContent=message;},cancelled:()=>skipTextures});}finally{skipCompression.hidden=true;skipCompression.disabled=false;}
    const needsCodec=(state.scene.images||[]).some(i=>typeof i.url==='string'&&i.url.startsWith('data:image/ktx2;'))||Object.values(state.floorImages||{}).some(url=>typeof url==='string'&&url.startsWith('data:image/ktx2;'));
    if(needsCodec)Object.assign(libraries,await compressionLibraries());
    status.textContent='Packaging the HTML download…';
    const textureNote=bakeNote+(state.sharedBake?.meshes?`Baked meshes: ${state.sharedBake.meshes} copies share ${state.sharedBake.bases} mesh${state.sharedBake.bases>1?'es':''}. `:'')+(textureReport?`Textures: ${(textureReport.beforeBytes/1048576).toFixed(1)} → ${(textureReport.afterBytes/1048576).toFixed(1)} MB · ${textureReport.cacheHits} cached${textureReport.webp?` · ${textureReport.webp} light map${textureReport.webp>1?'s':''} as WebP`:''} · ${(textureReport.elapsedMs/1000).toFixed(1)} s. `:'');
    if(forMobile){
      const lite=await lightenForPhone(state,phoneMeshes,text=>{status.textContent=text;},{maxImageSize:phoneImageLimit($('#webTextureCompression').value,Number($('#webTextureSize').value))});
      let phone=await buildWebHTMLBlob(lite,libraries,bytes=>{status.textContent=`Packaging the mobile HTML (${(bytes/1048576).toFixed(1)} MB processed)…`;},{mobileOnly:true});
      phone = new Blob([await applyHtmlExportCustomizations(await phone.text(), exportOpts)], { type: 'text/html;charset=utf-8' });
      const file=chosenFileName||projectName+fileSuffix+'.html',mb=(phone.size/1048576).toFixed(1);
      const phoneNote=(useBake?'Baked light: used (the sun stays live). ':'')+phoneSummary(lite,phone.size);
      if(webPublish.wantsURL()){status.textContent=`Saving ${file} (${mb} MB) to the network folder…`;await webPublish.publish(phone,projectName);status.textContent=`${textureNote}Mobile page saved to the network folder (${mb} MB). Open the URL in a browser, or copy the file from the path. ${phoneNote}`;}
      else{const mode=await downloadWebHTML(phone,file,saveHandle);status.textContent=`${textureNote}Mobile page ${mode==='saved'?'saved':'downloaded'}: ${saveHandle?.name||file} (${mb} MB), one file with everything in it. Send it to the phone and open it in Chrome; it needs no network. ${phoneNote}`;}
      return;
    }
    const folder=$('#webExportMode').value==='folder';
    const mobile=withMobile;
    let html = folder?await buildWebPackage(state,libraries,message=>{status.textContent=message;},{mobile,name:projectName,cache:cacheEnabled,customizeHtml:h=>applyHtmlExportCustomizations(h,exportOpts)}):await buildWebHTMLBlob(state, libraries,bytes=>{status.textContent=`Packaging HTML (${(bytes/1048576).toFixed(1)} MB processed)…`;});
    if (!folder) {
      const rep = html.exportReport;
      html = new Blob([await applyHtmlExportCustomizations(await html.text(), exportOpts)], { type: 'text/html;charset=utf-8' });
      html.exportReport = rep;
    }
    // single file: the phone page is built from its own lighter state
    let phoneNote='';
    if(!folder&&mobile){const lite=await lightenForPhone(state,phoneMeshes,text=>{status.textContent=text;});lite.stillRender=stillPhone;let mobBlob=await buildWebHTMLBlob(lite,libraries,bytes=>{status.textContent=`Packaging the mobile HTML (${(bytes/1048576).toFixed(1)} MB processed)…`;},{mobileOnly:true});html.mobile=new Blob([await applyHtmlExportCustomizations(await mobBlob.text(), exportOpts)],{type:'text/html;charset=utf-8'});phoneNote=' '+phoneSummary(lite,html.mobile.size);}
    const desktopFile=chosenFileName||projectName+'.html',mobileFile=projectName+'-mobile.html';
    const outFile=folder?projectName+'.zip':desktopFile;
    await downloadWebHTML(html,outFile,saveHandle);
    // single file: the mobile page as a second save; clicking the button opens the Explorer Save dialog too
    if(!folder&&html.mobile){const phone=document.createElement('button');phone.id='webExportMobileDownload';phone.className='btn secondary';phone.textContent=`Save mobile file: ${mobileFile} (${(html.mobile.size/1048576).toFixed(1)} MB)…`;phone.onclick=()=>downloadWebHTML(html.mobile,mobileFile);status.after(phone);if(!saveHandle)setTimeout(()=>downloadWebHTML(html.mobile,mobileFile),1200);}
    const reportButton=document.createElement('button');reportButton.id='webExportSizeReport';reportButton.className='btn secondary';reportButton.textContent='Save export size report…';
    reportButton.onclick=()=>{const blob=new Blob([JSON.stringify(html.exportReport,null,2)],{type:'application/json'});downloadWebHTML(blob,projectName+'-export-report.json');};
    status.after(reportButton);
    const cacheSummary = folder && cacheEnabled
      ? (html.exportReport?.preCacheBytes ? ` Cache: ${html.exportReport.preCacheFiles > 1 ? `${html.exportReport.preCacheFiles} scene-cache .bin files` : 'scene-cache.bin'} (${(html.exportReport.preCacheBytes / 1048576).toFixed(1)} MB, ${html.exportReport.preCacheRecords} assets).` : (html.exportReport?.cacheError ? ` Cache skipped: ${html.exportReport.cacheError}.` : ''))
      : '';
    status.textContent = `${textureNote}Web scene exported (${(html.size / 1048576).toFixed(1)} MB, ${state.exportStats.selectableObjects} selectable buildings / objects).${cacheSummary} ${folder?`Extract ${projectName}.zip, then open ${desktopFile} or upload the folder.`:`Open ${desktopFile} in your browser.`}${mobile?(folder?` Mobile: ${mobileFile} in the same ZIP (it needs the ui and objects folders: open it from a web address, or use the Mobile version section for one file).`:` Mobile: ${mobileFile}, a second download.${phoneNote}`):''}${chainPhone?` Mobile: ${mobileFile} comes next, with its own light choice (see Mobile version below).`:''}${useBake?' Baked light: used (the sun stays live).':''} Free camera: drag to look, WASD to move, Q/E down/up.`;
  } catch (error) {
    chainPhone = false;
    status.textContent = error.message === 'Baking stopped.' ? 'Baking stopped: nothing was exported. Export again to bake, or choose Live light.'
      : (forMobile ? 'Could not export the mobile version: ' : 'Could not export the web scene: ') + error.message;
    if (error.message !== 'Baking stopped.') console.error('Web export:', error);
  } finally {
    const geometries = new Set(), materials = new Set(), textures = new Set();
    for (const root of temporary) root.traverse(o => {
      if (o.geometry) geometries.add(o.geometry);
      for (const m of [].concat(o.material || [])) { materials.add(m); for (const v of Object.values(m)) if (v && v.isTexture) textures.add(v); }
    });
    geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose()); textures.forEach(t => t.dispose());
    busy = false; webExporting = false; trafficAt = 0; $('#btnExportWeb').disabled = $('#btnExportMobile').disabled = false; $('#btnScene3d').disabled = false; $('#btnScene3dUpdate').disabled = !world;
    floorBack();
    if (previewWasOn) showBakePreview();
  }
  if (chainPhone) await exportWebScene('mobile', {fileSuffix: '-mobile'});
}
const webPublish = setupWebPublishPanel();
$('#btnExportWeb').addEventListener('click', () => exportWebScene('desktop'));
$('#btnExportMobile').addEventListener('click', () => exportWebScene('mobile'));

function webExportLampGeometry(list) {
  if (!list.length) return null;
  const {metal, head} = lampGeometry(), group = new THREE.Group(); group.name = 'Street lamps';
  const poles = new THREE.InstancedMesh(metal, new THREE.MeshStandardMaterial({color: 0x3b3f44, metalness: 0.7, roughness: 0.45}), list.length);
  const heads = new THREE.InstancedMesh(head, new THREE.MeshStandardMaterial({color: 0x222222, emissive: LIGHT.colour, emissiveIntensity: (lamps ? lamps.level : 0)}), list.length);
  const matrix = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  list.forEach(([x, y, z, dx, dz], i) => {
    matrix.compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(up, Math.atan2(-dz, dx)), new THREE.Vector3(1, 1, 1));
    poles.setMatrixAt(i, matrix); heads.setMatrixAt(i, matrix);
  });
  poles.castShadow = true; poles.receiveShadow = true; group.add(poles, heads); return group;
}
// the map as dots while it is built, and where a big map is built first
$('#dotsLook').value = DOTS_PREF.look; $('#dotsColour').value = DOTS_PREF.colours;
const saveDots = () => { try{ localStorage.setItem('rta.dots', JSON.stringify(DOTS_PREF)); }catch(_){} };
$('#dotsLook').addEventListener('change', () => {
  DOTS_PREF.look = $('#dotsLook').value; saveDots();
  if(DOTS_PREF.look !== 'dots'){ endDots(); groundVis(); if(world) world.visible = true; }
  else if(PATCHES && renderer) showDots(PATCHES.gid, false);
});
$('#dotsColour').addEventListener('change', () => {
  DOTS_PREF.colours = $('#dotsColour').value; saveDots();
  DOTS_U.uHeight.value = DOTS_PREF.colours === 'height' ? 1 : 0;
});
$('#btnBuildFrom').addEventListener('click', () => {
  if(!PATCHES) return;
  if(buildPicking){ buildPicking = false; host.style.cursor = ''; }
  else if(PATCHES.pin){ PATCHES.pin = null; markBuildPoint(null); PATCHES.focusAt = 0; patchFocus(); }
  else{ buildPicking = true; host.style.cursor = 'crosshair'; }
  buildFromUI();
});
host.addEventListener('click', e => {
  if(!buildPicking) return;
  buildPicking = false; host.style.cursor = '';
  const p = PATCHES && onGround(rayAt(e.clientX, e.clientY));
  if(p){
    PATCHES.pin = [p.x, p.z]; markBuildPoint(p); PATCHES.focusAt = 0; patchFocus();
    note('Building from the point you picked: the patches round it come first, wherever you look. '
      + 'Press Follow the view again to build where you look.');
  }
  buildFromUI();
  e.stopPropagation();
}, true);
$('#btnScene3dUpdate').addEventListener('click', () => generate(true));
window.addEventListener('materials', staleCheck);
window.addEventListener('scene-objects-changed',staleCheck);
// settings changed in the Generate tab show when coming back here
document.addEventListener('change', e => { if(!e.target.closest('#pane-view3d')) staleCheck(); });
// the Light panel
function showCelestialLabels(){
  const night=time==='night' || (time==='hdri' && hdri && hdri.kind==='night'), name=night?'Moon':'Sun';
  $('#sunStrengthLabel').textContent=name+' strength';
  $('#sunStrength').setAttribute('aria-label',name+' strength');
  $('#sunStrength').title='How bright the '+name.toLowerCase()+' is';
  $('#skyRotation').title='Turns the sky round, its '+name.toLowerCase()+' and its shadows with it. Double-click: back to 0';
}
const showLight = () => {
  showCelestialLabels();
  $('#sunStrength').value = Math.round(LIGHT.sun * 100); $('#sunStrengthVal').textContent = Math.round(LIGHT.sun * 100) + '%';
  $('#lampStrength').value = Math.round(LIGHT.lamps * 100); $('#lampStrengthVal').textContent = Math.round(LIGHT.lamps * 100) + '%';
  $('#lampColour').value = LIGHT.colour;
  $('#wetRoads').value = Math.round(LIGHT.wet * 100); $('#wetRoadsVal').textContent = Math.round(LIGHT.wet * 100) + '%';
  $('#puddles').value = Math.round(LIGHT.puddles * 100); $('#puddlesVal').textContent = Math.round(LIGHT.puddles * 100) + '%';
  $('#liveMirror').checked = !!LIGHT.mirror;
  if($('#shadowQuality')) $('#shadowQuality').value = SHADOW_QUALITY[LIGHT.shadowQ] ? LIGHT.shadowQ : 'medium';
  if($('#webShadowQuality') && !$('#webShadowQuality').dataset.userChosen) $('#webShadowQuality').value = SHADOW_QUALITY[LIGHT.shadowQ] ? LIGHT.shadowQ : 'medium';
  $('#puddles').disabled = !(LIGHT.wet > 0); $('#liveMirror').disabled = !(LIGHT.wet > 0);
  $('#reliefAmt').value = Math.round(LIGHT.relief * 100); $('#reliefAmtVal').textContent = Math.round(LIGHT.relief * 100) + '%';
};
showLight();
$('#webShadowQuality')?.addEventListener('change', e => { e.target.dataset.userChosen = '1'; });
$('#sunStrength').addEventListener('input', () => {
  LIGHT.sun = +$('#sunStrength').value / 100; showLight(); saveLight();
  if(!renderer) return;
  if(photo && photo.on) stopPhoto();
  // the sun (or moon) brighter or dimmer; the exposure stays, so the picture follows
  sun.intensity = sunBase * LIGHT.sun;
  applyBake();
});
$('#lampStrength').addEventListener('input', () => {
  LIGHT.lamps = +$('#lampStrength').value / 100; showLight(); saveLight();
  if(photo && photo.on) stopPhoto();
  if(lamps) { lampLevel(TIMES[time].lamps); poolAt = null; }
  applyBake();
});
$('#wetRoads').addEventListener('input', () => {
  LIGHT.wet = +$('#wetRoads').value / 100; showLight(); saveLight();
  if(photo && photo.on) stopPhoto();
  applyWet();
});
$('#puddles').addEventListener('input', () => {
  LIGHT.puddles = +$('#puddles').value / 100; showLight(); saveLight();
  if(photo && photo.on) stopPhoto();
});
$('#liveMirror').addEventListener('change', () => { LIGHT.mirror = $('#liveMirror').checked; saveLight(); });
$('#shadowQuality')?.addEventListener('change', () => { LIGHT.shadowQ = $('#shadowQuality').value; saveLight(); showLight(); applyShadowQuality(); if(photo && photo.on) stopPhoto(); });
$('#reliefAmt').addEventListener('input', () => {
  LIGHT.relief = +$('#reliefAmt').value / 100; showLight(); saveLight();
  RELIEF_U.reliefScale.value = LIGHT.relief;
  if(photo && photo.on) stopPhoto();
});
$('#lampColour').addEventListener('input', () => {
  LIGHT.colour = $('#lampColour').value; saveLight();
  if(photo && photo.on) stopPhoto();
  if(lamps) lampLevel(TIMES[time].lamps);
  applyBake();
});
function showLumen(){
  if(!$('#lumenPanel')) return;
  $('#lumenPreset').value = LUMEN.preset || 'custom';
  $('#lumenAlwaysLive').checked = !!LUMEN.alwaysLive;
  const pairs = [
    ['lumenDeepShadows', 'deepShadows', 'lumenShadowDepth', 'lumenShadowDepthVal', 'shadowDepth'],
    ['lumenContactShadows', 'contactShadows', 'lumenContactStrength', 'lumenContactStrengthVal', 'contactShadowStrength'],
    ['lumenContactAO', 'contactAO', 'lumenAOStrength', 'lumenAOStrengthVal', 'aoStrength'],
    ['lumenSSGI', 'ssgi', 'lumenGIStrength', 'lumenGIStrengthVal', 'giStrength'],
    ['lumenSSR', 'ssr', 'lumenSSRStrength', 'lumenSSRStrengthVal', 'ssrStrength'],
  ];
  const activeNames = [];
  for(const [chkId, flagKey, rngId, valId, numKey] of pairs){
    const on = !!LUMEN[flagKey];
    const chk = $('#' + chkId), rng = $('#' + rngId), val = $('#' + valId);
    if(chk) chk.checked = on;
    if(rng){ rng.value = Math.round((LUMEN[numKey] || 0) * 100); rng.disabled = !on; }
    if(val) val.textContent = Math.round((LUMEN[numKey] || 0) * 100) + '%';
    if(on) activeNames.push(flagKey === 'deepShadows' ? 'Bias/Depth' : flagKey === 'contactShadows' ? 'Contact Shadows' : flagKey === 'contactAO' ? 'Indirect AO' : flagKey === 'ssgi' ? 'GI Bounce' : 'SSR');
  }
  const hasScreen = needsDepthBufferForLumen(LUMEN);
  const noteEl = $('#lumenNote');
  if(noteEl){
    noteEl.textContent = !activeNames.length
      ? 'Original lighting & shadows (all Lumen enhancements off).'
      : !hasScreen
        ? `Active: ${activeNames.join(', ')} (0 ms GPU overhead).`
        : LUMEN.alwaysLive
          ? `Always-Live: ${activeNames.join(', ')} running every frame.`
          : `Zero-Lag: ${activeNames.join(', ')} · full FPS moving, converges when paused & in renders.`;
  }
}
showLumen();
$('#lumenPreset')?.addEventListener('change', () => {
  const id = $('#lumenPreset').value;
  if(id !== 'custom') Object.assign(LUMEN, applyLumenPreset(id, LUMEN));
  else LUMEN.preset = 'custom';
  saveLumen(); applyLumenSettings();
  if(photo && photo.on) stopPhoto();
});
$('#lumenAlwaysLive')?.addEventListener('change', () => {
  LUMEN.alwaysLive = $('#lumenAlwaysLive').checked;
  saveLumen(); applyLumenSettings();
  if(photo && photo.on) stopPhoto();
});
[
  ['lumenDeepShadows', 'deepShadows', 'lumenShadowDepth', 'shadowDepth'],
  ['lumenContactShadows', 'contactShadows', 'lumenContactStrength', 'contactShadowStrength'],
  ['lumenContactAO', 'contactAO', 'lumenAOStrength', 'aoStrength'],
  ['lumenSSGI', 'ssgi', 'lumenGIStrength', 'giStrength'],
  ['lumenSSR', 'ssr', 'lumenSSRStrength', 'ssrStrength'],
].forEach(([chkId, flagKey, rngId, numKey]) => {
  $('#' + chkId)?.addEventListener('change', () => {
    LUMEN[flagKey] = $('#' + chkId).checked;
    LUMEN.preset = 'custom';
    saveLumen(); applyLumenSettings();
    if(photo && photo.on) stopPhoto();
  });
  $('#' + rngId)?.addEventListener('input', () => {
    LUMEN[numKey] = Math.max(0, Math.min(1, +$('#' + rngId).value / 100));
    LUMEN.preset = 'custom';
    saveLumen(); applyLumenSettings();
    if(photo && photo.on) stopPhoto();
  });
});
// the Sky panel: the physical sky or an HDRI, its rotation and strength, your own skies
const PHYSICAL_THUMB = 'linear-gradient(#3f6fb0, #8fb5df 70%, #d8e3ea)';
function skyNoteText(text, bad){
  const n = $('#skyNote');
  if(n){ n.textContent = text; n.classList.toggle('bad', !!bad); }
}
function showSky(){
  const box = $('#skyList');
  if(!box) return;
  const base = new URL('./', import.meta.url).href;
  const cards = [{ id: 'physical', name: 'Physical sky', sub: 'by the time of day', bg: PHYSICAL_THUMB }].concat(skyList.map(e => ({
    id: e.id, name: e.name, sub: (SKY_KINDS[e.kind] || SKY_KINDS.day).label + (e.builtin ? '' : ', yours'),
    bg: e.thumb_url ? `url("${/^(data:|https?:)/.test(e.thumb_url)?e.thumb_url:base + e.thumb_url}")` : 'linear-gradient(#56606e, #9aa4b0)' })));
  box.innerHTML = '';
  for(const c of cards){
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'sky-card'; b.setAttribute('aria-pressed', c.id === SKY.id ? 'true' : 'false');
    b.innerHTML = '<div class="sky-thumb"></div><b></b><small></small>';
    b.querySelector('.sky-thumb').style.backgroundImage = c.bg;
    b.querySelector('b').textContent = c.name; b.querySelector('small').textContent = c.sub;
    b.title = c.id === 'physical' ? "Blender's physical sky, set by the time of day below" : `Use the sky "${c.name}"`;
    b.addEventListener('click', () => { if(c.id !== SKY.id || (c.id !== 'physical' && time !== 'hdri')) useSky(c.id); });
    box.appendChild(b);
  }
  const e = skyList.find(x => x.id === SKY.id), on = !!e;
  $('#skyRotation').disabled = SKY.id !== 'physical' && !on; $('#skyStrength').disabled = SKY.id !== 'physical' && !on;
  $('#skyRotation').value = SKY.rotation; $('#skyRotationVal').textContent = Math.round(SKY.rotation) + '°';
  $('#skyStrength').value = Math.round(SKY.strength * 10);
  $('#skyStrengthVal').textContent = (SKY.strength > 0 ? '+' : '') + SKY.strength.toFixed(1) + ' EV';
  $('#skyKindRow').hidden = !(e && !e.builtin);
  if(e) $('#skyKind').value = e.kind || 'day';
  $('#btnSkyDelete').disabled = !(e && !e.builtin && !e.embedded);
  if(hdriLoading) return;
  if(!e) skyNoteText(SKY.id === 'physical' ? "Physical sky: Blender's sky for the time of day below. Pick a photographed sky (HDRI) for clouds, "
    + 'its own sun and light; Import HDRI uses your own.' : 'Loading the list of skies…');
  else{
    const sunNote = hdri && hdri.id === e.id ? (hdri.sun.sharp > 300 && hdriSun(hdri).elev > -1
      ? ` Its sun is at ${Math.round(hdriSun(hdri).elev)}° and casts the shadows.` : ' No sharp sun in it: soft light from the whole sky.') : '';
    skyNoteText((e.builtin ? `${e.title}, by ${(e.authors || []).join(', ')}, Poly Haven, ${e.licence}.` : `Your sky, from ${e.original || e.file}.`)
      + sunNote + ' Render photo and Bake light use it too.');
  }
}
async function refreshSkies(){
  try{
    const r = await fetch('/api/skies');
    if(!r.ok) throw new Error(r.statusText);
    skyList = (await r.json()).skies || [];
  }catch(e){ skyList = []; }
  showSky();
  showWebSkyChoices();
}
const skiesReady = refreshSkies();
$('#skyRotation').addEventListener('input', () => {
  SKY.rotation = +$('#skyRotation').value; saveSky(); showSky();
  if(photo && photo.on) stopPhoto();
  hdriChanged();
});
$('#skyStrength').addEventListener('input', () => {
  SKY.strength = +$('#skyStrength').value / 10; saveSky(); showSky();
  if(photo && photo.on) stopPhoto();
  hdriChanged();
});
$('#skyRotation').addEventListener('dblclick', () => { SKY.rotation = 0; saveSky(); showSky(); hdriChanged(); });
$('#skyStrength').addEventListener('dblclick', () => { SKY.strength = 0; saveSky(); showSky(); hdriChanged(); });
function showClouds(){
  const on = $('#cloudsOn'), h = $('#cloudsHeight'), d = $('#cloudsDensity'), s = $('#cloudsSpeed');
  if(!on) return;
  on.checked = !!CLOUDS.enabled;
  h.value = Math.round(CLOUDS.height); $('#cloudsHeightVal').textContent = Math.round(CLOUDS.height) + ' m';
  d.value = Math.round(CLOUDS.density); $('#cloudsDensityVal').textContent = Math.round(CLOUDS.density) + '%';
  const sp = (CLOUDS.speed / 100);
  s.value = sp.toFixed(1); $('#cloudsSpeedVal').textContent = sp.toFixed(1) + '×';
  h.disabled = d.disabled = s.disabled = !CLOUDS.enabled;
  clouds3D?.setSettings(CLOUDS);
}
$('#cloudsOn')?.addEventListener('change', () => { CLOUDS.enabled = $('#cloudsOn').checked; saveClouds(); showClouds(); });
$('#cloudsHeight')?.addEventListener('input', () => { CLOUDS.height = +$('#cloudsHeight').value; saveClouds(); showClouds(); });
$('#cloudsDensity')?.addEventListener('input', () => { CLOUDS.density = +$('#cloudsDensity').value; saveClouds(); showClouds(); });
$('#cloudsSpeed')?.addEventListener('input', () => { CLOUDS.speed = Math.round(+$('#cloudsSpeed').value * 100); saveClouds(); showClouds(); });
showClouds();
$('#skyKind').addEventListener('change', async () => {
  const e = skyList.find(x => x.id === SKY.id);
  if(!e || e.builtin) return;
  try{
    const r = await fetch(`/api/skies/${e.id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: $('#skyKind').value }) });
    if(!r.ok) throw new Error((await r.json()).detail || r.statusText);
    Object.assign(e, await r.json());
  }catch(err){ skyNoteText('Could not change it: ' + err.message, true); return; }
  if(hdri && hdri.id === e.id){
    // the same picture, brought to its new kind of light
    const kind = SKY_KINDS[e.kind] || SKY_KINDS.day;
    hdri.kind = e.kind;
    hdri.scale = e.kind === 'night' ? kind.skyY / Math.max(hdri.skyY, 1e-6) : kind.level / Math.max(hdri.level, 1e-6);
    if(photo && photo.on) stopPhoto();
    hdriChanged();
  }
  showSky();
});
$('#btnSkyImport').addEventListener('click', () => $('#skyFile').click());
$('#skyFile').addEventListener('change', async () => {
  const f = $('#skyFile').files[0];
  $('#skyFile').value = '';
  if(!f) return;
  const fd = new FormData();
  fd.append('file', f); fd.append('kind', /night/i.test(f.name) ? 'night' : /sunset|sunrise|dusk|dawn/i.test(f.name) ? 'sunset' : /overcast|cloudy/i.test(f.name) ? 'overcast' : 'day');
  skyNoteText(`Importing ${f.name} (${(f.size / 1048576).toFixed(1)} MB)…`);
  try{
    const r = await fetch('/api/skies/import', { method: 'POST', body: fd });
    const res = await r.json();
    if(!r.ok) throw new Error(res.detail || r.statusText);
    await refreshSkies();
    window.dispatchEvent(new CustomEvent('rta-log', { detail: `Sky imported: ${res.name} (light like: ${(SKY_KINDS[res.kind] || SKY_KINDS.day).label}; change it under the sky list if it is not).` }));
    useSky(res.id);
  }catch(err){ skyNoteText(`${f.name} could not be imported: ${err.message}`, true); }
});
$('#btnSkyDelete').addEventListener('click', async () => {
  const e = skyList.find(x => x.id === SKY.id);
  if(!e || e.builtin || !confirm(`Delete the sky "${e.name}" from the workspace?`)) return;
  try{ await fetch(`/api/skies/${e.id}`, { method: 'DELETE' }); }catch(_){}
  if(hdri && hdri.id === e.id){ const h = hdri; hdri = null; useSky('physical'); dropHdri(h); }
  else useSky('physical');
  await refreshSkies();
});
// the Ground plane panel
const GROUND_FIELDS ={ gndX: 'x', gndY: 'y', gndZ: 'z', gndTurn: 'turn', gndW: 'width', gndL: 'length' };
const showGround = () => {
  $('#gndShow').checked = !!GROUND.show;
  for(const [id, k] of Object.entries(GROUND_FIELDS)) $('#' + id).value = GROUND[k];
  $('#gndAuto').checked = !GROUND.colour;
  $('#gndColour').disabled = !GROUND.colour;
  if(GROUND.colour) $('#gndColour').value = GROUND.colour;
};
showGround();
const groundChanged = () => {
  saveGround();
  if(!renderer) return;
  if(photo && photo.on) stopPhoto('The ground changed: back to the live view.');
  placeGround();
};
$('#gndShow').addEventListener('change', () => { GROUND.show = $('#gndShow').checked; groundChanged(); });
for(const [id, k] of Object.entries(GROUND_FIELDS)) $('#' + id).addEventListener('input', () => {
  const v = parseFloat($('#' + id).value);
  if(Number.isFinite(v)) { GROUND[k] = v; groundChanged(); }
});
$('#gndAuto').addEventListener('change', () => {
  GROUND.colour = $('#gndAuto').checked ? '' : $('#gndColour').value;
  $('#gndColour').disabled = !GROUND.colour; groundChanged();
});
$('#gndColour').addEventListener('input', () => { GROUND.colour = $('#gndColour').value; groundChanged(); });
$('#btnGndReset').addEventListener('click', () => { Object.assign(GROUND, GROUND_DEFAULT); showGround(); groundChanged(); });

// the Sea level & water panel
const SEA_FIELDS = {
  seaLevel: 'level', seaWave: 'waveStrength', seaScale: 'waveScale', seaSpeed: 'waveSpeed',
  seaSpec: 'specular', seaRough: 'roughness', seaFoam: 'foam', seaOpacity: 'opacity',
  seaSwell3d: 'waveSwell3d', seaShoreFoam: 'shoreFoam', seaShoreWidth: 'shoreWidth',
  seaHueTol: 'hueTol', seaSatMin: 'satMin', seaValMin: 'valMin',
  seaMaskW: 'maskWidthM', seaMaskL: 'maskLengthM', seaMaskX: 'maskOffsetX', seaMaskZ: 'maskOffsetZ',
};
const showSea = () => {
  const el = id => $('#' + id);
  if(!el('seaShow')) return;
  el('seaShow').checked = !!SEA.show;
  el('seaMode').value = SEA.mode || 'plane';
  el('seaPreset').value = SEA_PRESETS[SEA.preset] ? SEA.preset : 'coastal';
  el('seaAnim').checked = SEA.animate !== false;
  if(el('seaWaves3d')) el('seaWaves3d').checked = SEA.waves3d !== false;
  if(el('seaFoam3d')) el('seaFoam3d').checked = SEA.foam3d !== false;
  el('seaHex').value = SEA.targetHex || SEA_DEFAULT.targetHex;
  for(const [id, k] of Object.entries(SEA_FIELDS)){
    if(el(id) && SEA[k] != null) el(id).value = SEA[k];
  }
  if(el('seaSpecVal')) el('seaSpecVal').textContent = Number(SEA.specular ?? 1.35).toFixed(2);
  if(el('seaRoughVal')) el('seaRoughVal').textContent = Number(SEA.roughness ?? 0.08).toFixed(2);
  if(el('seaFoamVal')) el('seaFoamVal').textContent = Number(SEA.foam ?? 0.16).toFixed(2);
};
const seaChanged = () => {
  saveSea();
  if(!renderer) return;
  if(photo && photo.on) stopPhoto('The sea changed: back to the live view.');
  applySeaState();
};
const updateSeaDetectButtons = () => {
  const hasSrc = !!seaSourceImageData;
  const hasMask = !!seaDetection && seaDetection.pixels > 0;
  if($('#btnSeaDetect')) $('#btnSeaDetect').disabled = !hasSrc;
  if($('#btnSeaClearMask')) $('#btnSeaClearMask').disabled = !hasMask && !hasSrc;
};
const setSeaNote = (text, bad = false) => {
  const n = $('#seaDetectNote');
  if(!n) return;
  n.className = bad ? 'note bad' : 'note';
  n.textContent = text;
};
function loadSeaImageElement(img, meta = {}){
  const maxDim = 960;
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if(!iw || !ih){ setSeaNote('Could not read map dimensions.', true); return false; }
  const scale = Math.min(1, maxDim / Math.max(iw, ih));
  const w = Math.max(1, Math.round(iw * scale));
  const h = Math.max(1, Math.round(ih * scale));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);
  try{
    seaSourceImageData = ctx.getImageData(0, 0, w, h);
  }catch(e){
    setSeaNote('Map image cannot be read due to cross-origin restrictions.', true);
    return false;
  }
  seaSourceMeta = { width: iw, height: ih, mpp: meta.mpp || 1.0, label: meta.label || 'map' };
  const prev = $('#seaPreview');
  if(prev){
    prev.hidden = false;
    prev.width = w; prev.height = h;
    prev.getContext('2d').putImageData(seaSourceImageData, 0, 0);
  }
  updateSeaDetectButtons();
  setSeaNote(`Loaded ${meta.label || 'map'} (${iw}×${ih}). Click Detect sea to isolate hue ${SEA.targetHex}, or Pick hue to sample from it.`);
  return true;
}
function runSeaDetection(){
  if(!seaSourceImageData){ setSeaNote('Load a map image first (or click Current map).', true); return null; }
  const det = detectSeaMask(seaSourceImageData, {
    targetHex: SEA.targetHex,
    hueTol: SEA.hueTol,
    satMin: SEA.satMin,
    satMax: SEA.satMax,
    valMin: SEA.valMin,
    valMax: SEA.valMax,
    minAreaPx: SEA.minAreaPx,
    cleanSpeckles: SEA.cleanSpeckles,
  });
  seaDetection = det;
  // Pre-render translucent cyan overlay with crisp bright shoreline edge for the Generate tab map
  if(det && det.pixels > 0){
    const ow = det.width, oh = det.height, bin = det.binary;
    const oc = seaOverlayCanvas || document.createElement('canvas');
    oc.width = ow; oc.height = oh;
    const octx = oc.getContext('2d');
    const img = octx.createImageData(ow, oh);
    const d = img.data;
    for(let y = 0; y < oh; y++){
      for(let x = 0; x < ow; x++){
        const i = y * ow + x;
        if(!bin[i]) continue;
        const p = i * 4;
        const edge = x === 0 || x + 1 === ow || y === 0 || y + 1 === oh
          || !bin[i - 1] || !bin[i + 1] || !bin[i - ow] || !bin[i + ow];
        if(edge){
          d[p] = 108; d[p + 1] = 238; d[p + 2] = 255; d[p + 3] = 235;
        } else {
          d[p] = 14; d[p + 1] = 168; d[p + 2] = 216; d[p + 3] = 115;
        }
      }
    }
    octx.putImageData(img, 0, 0);
    seaOverlayCanvas = oc;
  } else {
    seaOverlayCanvas = null;
  }
  const prev = $('#seaPreview');
  if(prev){
    prev.hidden = false;
    renderSeaPreview(seaSourceImageData, det, prev);
  }
  if(det.pixels > 0){
    if(SEA.mode === 'plane') SEA.mode = 'mask';
    SEA.show = true;
    showSea();
    saveSea();
    applySeaMaskTexture();
    const pct = (det.ratio * 100).toFixed(1);
    setSeaNote(`Detected ${pct}% sea (${det.pixels.toLocaleString()} px, ${det.components} region${det.components === 1 ? '' : 's'}) matching ${det.targetHex} (H ${det.targetHsv.h.toFixed(0)}° ±${SEA.hueTol}°).`);
  } else {
    applySeaMaskTexture();
    setSeaNote(`No pixels matched ${det.targetHex} (H ${det.targetHsv.h.toFixed(0)}° ±${SEA.hueTol}°). Use Pick hue on the water or widen tolerance slightly.`, true);
  }
  updateSeaDetectButtons();
  window.dispatchEvent(new CustomEvent('rta:sea-mask-changed', {
    detail: { hasMask: det.pixels > 0, pixels: det.pixels, ratio: det.ratio, components: det.components },
  }));
  return det;
}
function loadSeaMapFromFile(file){
  if(!file) return;
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    URL.revokeObjectURL(url);
    if(loadSeaImageElement(img, { label: file.name })) runSeaDetection();
  };
  img.onerror = () => { URL.revokeObjectURL(url); setSeaNote('Failed to load image file.', true); };
  img.src = url;
}
if($('#seaShow')){
  showSea();
  $('#seaShow').addEventListener('change', () => { SEA.show = $('#seaShow').checked; seaChanged(); });
  $('#seaMode').addEventListener('change', () => { SEA.mode = $('#seaMode').value; seaChanged(); });
  $('#seaAnim').addEventListener('change', () => { SEA.animate = $('#seaAnim').checked; seaChanged(); });
  if($('#seaWaves3d')) $('#seaWaves3d').addEventListener('change', () => { SEA.waves3d = $('#seaWaves3d').checked; seaChanged(); });
  if($('#seaFoam3d')) $('#seaFoam3d').addEventListener('change', () => { SEA.foam3d = $('#seaFoam3d').checked; seaChanged(); });
  $('#seaPreset').addEventListener('change', () => {
    const p = SEA_PRESETS[$('#seaPreset').value];
    if(p){
      SEA.preset = p.id;
      SEA.waveStrength = p.waveStrength;
      SEA.waveScale = p.waveScale;
      SEA.waveSpeed = p.waveSpeed;
      SEA.specular = p.specular;
      SEA.roughness = p.roughness;
      SEA.foam = p.foam;
      SEA.opacity = p.opacity;
      showSea();
      seaChanged();
    }
  });
  for(const [id, k] of Object.entries(SEA_FIELDS)){
    const el = $('#' + id);
    if(!el) continue;
    el.addEventListener('input', () => {
      const v = parseFloat(el.value);
      if(!Number.isFinite(v)) return;
      SEA[k] = v;
      const badge = $('#' + id + 'Val');
      if(badge) badge.textContent = v.toFixed(2);
      if(k === 'waveScale') rebuildSeaIslands();
      seaChanged();
    });
  }
  $('#seaHex').addEventListener('input', () => {
    SEA.targetHex = $('#seaHex').value;
    saveSea();
    if(seaSourceImageData) runSeaDetection();
  });
  $('#btnSeaPick').addEventListener('click', () => {
    seaPickMode = !seaPickMode;
    $('#btnSeaPick').setAttribute('aria-pressed', seaPickMode);
    if(seaPickMode && !seaSourceImageData) setSeaNote('Load a map or click Current map first, then click the blue sea pixel.');
    else if(seaPickMode) setSeaNote('Click directly on the blue sea area in the preview below to sample its exact hue.');
  });
  $('#seaPreview').addEventListener('click', e => {
    if(!seaSourceImageData) return;
    const prev = $('#seaPreview');
    const r = prev.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width * seaSourceImageData.width;
    const y = (e.clientY - r.top) / r.height * seaSourceImageData.height;
    const sample = sampleSeaColorFromImageData(seaSourceImageData, x, y, 2);
    SEA.targetHex = sample.hex;
    SEA.satMin = Math.max(0.08, +(sample.hsv.s - 0.14).toFixed(2));
    SEA.valMin = Math.max(0.15, +(sample.hsv.v - 0.22).toFixed(2));
    seaPickMode = false;
    $('#btnSeaPick').setAttribute('aria-pressed', 'false');
    showSea();
    saveSea();
    runSeaDetection();
  });
  $('#btnSeaMapFile').addEventListener('click', () => $('#seaMapFile').click());
  $('#seaMapFile').addEventListener('change', e => {
    const f = e.target.files?.[0];
    if(f) loadSeaMapFromFile(f);
    e.target.value = '';
  });
  $('#btnSeaUseMap').addEventListener('click', async () => {
    const cur = window.rtaSeaGetCurrentMap?.();
    if(!cur || !cur.url){
      setSeaNote('No street map found in the Generate tab yet. Load a coastal map image with Load map.', true);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if(loadSeaImageElement(img, { mpp: cur.mpp || 1.0, label: cur.label || 'current map' })) runSeaDetection();
    };
    img.onerror = () => setSeaNote('Could not load the current street map image.', true);
    img.src = cur.url;
  });
  $('#btnSeaDetect').addEventListener('click', () => runSeaDetection());
  $('#btnSeaClearMask').addEventListener('click', () => {
    seaDetection = null; seaSourceImageData = null; seaSourceMeta = null; seaOverlayCanvas = null;
    const prev = $('#seaPreview'); if(prev) prev.hidden = true;
    applySeaMaskTexture();
    updateSeaDetectButtons();
    window.dispatchEvent(new CustomEvent('rta:sea-mask-changed', { detail: { hasMask: false, pixels: 0, ratio: 0, components: 0 } }));
    setSeaNote('Sea mask cleared.');
  });
  $('#btnSeaReset').addEventListener('click', () => {
    Object.assign(SEA, SEA_DEFAULT);
    showSea();
    seaChanged();
    if(seaSourceImageData) runSeaDetection();
  });
}
window.rtaSeaAPI = {
  presets: SEA_PRESETS,
  getBallUrl: getSeaBallDataUrl,
  getSettings: () => ({ ...SEA }),
  setSettings(patch){
    Object.assign(SEA, patch || {});
    showSea();
    seaChanged();
  },
  setSeaIslands(payload){
    seaIslandsPayload = payload || null;
    rebuildSeaIslands();
    if(payload && payload.groups && payload.groups.some(g => g.islands?.length)){
      if(!SEA.show){ SEA.show = true; showSea(); seaChanged(); }
    }
  },
  detectFromImage(img, meta = {}){
    if(loadSeaImageElement(img, meta)) return runSeaDetection();
    return null;
  },
  clearSeaMask(){
    seaDetection = null; seaSourceImageData = null; seaSourceMeta = null; seaOverlayCanvas = null;
    const prev = $('#seaPreview'); if(prev) prev.hidden = true;
    applySeaMaskTexture();
    updateSeaDetectButtons();
    window.dispatchEvent(new CustomEvent('rta:sea-mask-changed', { detail: { hasMask: false, pixels: 0, ratio: 0, components: 0 } }));
  },
  getOverlayCanvas: () => seaOverlayCanvas,
  getDetection: () => seaDetection,
  loadAreaWaterMask: area => loadAutoSeaForArea(area),
  refresh(){ applySeaState(); rebuildSeaIslands(); },
};

async function loadAutoSeaForArea(area){
  if(!area || !area.key) return null;
  try{
    const url = `/api/coords/area/${area.key}/water_mask?v=${Date.now().toString(36)}`;
    const img = await new Promise((resolve, reject) => {
      const im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = () => resolve(im);
      im.onerror = reject;
      im.src = url;
    });
    const maxDim = 1024;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const w = Math.max(2, Math.round((img.naturalWidth || 1) * scale));
    const h = Math.max(2, Math.round((img.naturalHeight || 1) * scale));
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    const idata = ctx.getImageData(0, 0, w, h).data;
    const mask = new Uint8Array(w * h);
    const binary = new Uint8Array(w * h);
    let pixels = 0;
    for(let i = 0, p = 0; i < w * h; i++, p += 4){
      const v = idata[p];
      if(v > 127){
        mask[i] = 255;
        binary[i] = 1;
        pixels++;
      }
    }
    if(pixels === 0) return null;
    const smoothMask = smoothBinarySeaMask(mask, w, h, 2);
    seaDetection = {
      width: w,
      height: h,
      mask: smoothMask,
      binary,
      pixels,
      ratio: pixels / (w * h),
      components: 1,
      targetHex: SEA.targetHex || '#94daee',
      targetHsv: { h: 194, s: 0.37, v: 0.93 },
      autoServerMask: true,
    };
    // Build translucent cyan overlay canvas for Generate tab preview
    const oc = seaOverlayCanvas || document.createElement('canvas');
    oc.width = w; oc.height = h;
    const octx = oc.getContext('2d');
    const oimg = octx.createImageData(w, h);
    const od = oimg.data;
    for(let y = 0; y < h; y++){
      for(let x = 0; x < w; x++){
        const i = y * w + x;
        if(!binary[i]) continue;
        const p = i * 4;
        const edge = x === 0 || x + 1 === w || y === 0 || y + 1 === h
          || !binary[i - 1] || !binary[i + 1] || !binary[i - w] || !binary[i + w];
        if(edge){ od[p] = 108; od[p + 1] = 238; od[p + 2] = 255; od[p + 3] = 235; }
        else { od[p] = 14; od[p + 1] = 168; od[p + 2] = 216; od[p + 3] = 115; }
      }
    }
    octx.putImageData(oimg, 0, 0);
    seaOverlayCanvas = oc;

    const mpp = Number(area.mpp) || Number(area.sea?.mpp) || 1.0;
    const spanW = Math.round((Number(area.width) || img.naturalWidth) * mpp);
    const spanL = Math.round((Number(area.height) || img.naturalHeight) * mpp);
    SEA.areaKey = area.key;
    SEA.areaW = Number(area.width) || img.naturalWidth;
    SEA.areaH = Number(area.height) || img.naturalHeight;
    SEA.areaMpp = mpp;
    SEA.maskWidthM = Math.max(10, spanW);
    SEA.maskLengthM = Math.max(10, spanL);
    SEA.maskOffsetX = 0;
    SEA.maskOffsetZ = 0;
    SEA.mode = 'mask';
    SEA.show = true;
    showSea();
    saveSea();
    applySeaMaskTexture();
    const pct = (seaDetection.ratio * 100).toFixed(1);
    setSeaNote(`Auto-generated ${pct}% sea from map (${SEA.maskWidthM}×${SEA.maskLengthM} m, pixel-aligned with coastline).`);
    updateSeaDetectButtons();
    window.dispatchEvent(new CustomEvent('rta:sea-mask-changed', {
      detail: { hasMask: true, pixels, ratio: seaDetection.ratio, components: 1 },
    }));
    return seaDetection;
  }catch(_e){
    return null;
  }
}
window.addEventListener('rta:sea-area-updated', e => {
  if(e && e.detail) loadAutoSeaForArea(e.detail);
});
// the Look panel: a change shows at once, in the live view and the photo alike (no new render)
const currentSkyContext = () => SKY.id === 'physical' ? ('physical:' + (time === 'hdri' ? 'day' : (time || 'day'))) : ('hdri:' + SKY.id);
// the sky, time of day, sky rotation and strength and the clouds: kept with a saved look, put back with it
const lookScene = {
  get: () => ({ sky: SKY.id, time: SKY.id === 'physical' ? (time === 'hdri' ? 'day' : time) : 'hdri',
    skyRotation: SKY.rotation, skyStrength: SKY.strength,
    cloudsOn: !!CLOUDS.enabled, cloudsHeight: CLOUDS.height, cloudsDensity: CLOUDS.density, cloudsSpeed: CLOUDS.speed }),
  set: async (s, { keepSky = false } = {}) => {
    if(!s || typeof s !== 'object') return;
    if(Number.isFinite(s.skyRotation)) SKY.rotation = THREE.MathUtils.clamp(s.skyRotation, 0, 359);
    if(Number.isFinite(s.skyStrength)) SKY.strength = THREE.MathUtils.clamp(s.skyStrength, -3, 3);
    saveSky();
    if(typeof s.cloudsOn === 'boolean') CLOUDS.enabled = s.cloudsOn;
    for(const [k, f] of [['cloudsHeight', 'height'], ['cloudsDensity', 'density'], ['cloudsSpeed', 'speed']]) if(Number.isFinite(s[k])) CLOUDS[f] = s[k];
    saveClouds(); showClouds();
    if(!keepSky){
      await skiesReady;
      if(s.sky === 'physical' && document.querySelector(`[data-time3d="${s.time}"]`)){
        if(SKY.id !== 'physical'){ SKY.id = 'physical'; saveSky(); hdriLoading = null; }
        if(renderer) setTime(s.time); else time = s.time;
      }else if(typeof s.sky === 'string' && s.sky !== 'physical' && skyList.some(e => e.id === s.sky) && (s.sky !== SKY.id || time !== 'hdri')){
        await useSky(s.sky);
      }
    }
    showSky();
    if(photo && photo.on) stopPhoto();
    if(renderer) hdriChanged();
  },
};
const lookApi = lookPanel(look, () => { if(bloomFrom) setBloom(...bloomFrom); }, currentSkyContext, lookScene);
// its depth of field: kept in this browser; the photo is traced again with a new setting
// the slider: f/0.005 to f/22 evenly in stops (below f/1, more than a real lens: a whole street
// looks like a model, the miniature look)
const FSTOP = v => 0.005 * Math.pow(22 / 0.005, v / 100), FSTOP_V = n => Math.round(100 * Math.log(n / 0.005) / Math.log(22 / 0.005));
const showDof = () => {
  $('#dofOn').checked = DOF.on;
  $('#dofFstop').value = FSTOP_V(DOF.fstop);
  $('#dofFstopVal').textContent = 'f/' + (DOF.fstop < 0.1 ? DOF.fstop.toFixed(3) : DOF.fstop < 1 ? DOF.fstop.toFixed(2) : DOF.fstop < 10 ? DOF.fstop.toFixed(1) : Math.round(DOF.fstop));
  $('#dofFocus').value = DOF.focus; $('#dofDist').value = +(+DOF.distance).toFixed(1);
  $('#camLens').value = String(DOF.lens || 0);
  $('#dofDist').disabled = DOF.focus !== 'fixed';
  if(DOF.focus === 'fixed') $('#dofFocusVal').textContent = '';
  for(const id of ['dofFstop', 'dofFocus', 'btnDofPick']) $('#' + id).disabled = !DOF.on;
  if(!DOF.on) $('#dofDist').disabled = true;
};
const dofChanged = () => {
  saveDof(); showDof();
  dof.enabled = DOF.on; if(gtao) gtao.enabled = DOF.on;
  if(photo && photo.on) stopPhoto('Depth of field changed: back to the live view (Render photo traces it again).');
};
showDof();

function showWeather(){
  const mode=$('#weatherMode'),density=$('#weatherDensity');if(!mode||!density)return;
  mode.value=WEATHER.mode;density.value=WEATHER.density;
  $('#weatherDensityVal').textContent=Math.round(WEATHER.density)+'%';density.disabled=WEATHER.mode==='clear';
}
function weatherChanged(){
  WEATHER.mode=$('#weatherMode').value;
  WEATHER.density=THREE.MathUtils.clamp( +$('#weatherDensity').value || 0, 0, 200);
  WEATHER.ver = WEATHER_VER;
  try{localStorage.setItem('rta.view3d.weather',JSON.stringify(WEATHER));}catch(e){}
  showWeather();applyWeatherFog();
}
showWeather();
$('#weatherMode').addEventListener('change',weatherChanged);
$('#weatherDensity').addEventListener('input',()=>{
  WEATHER.density=+$('#weatherDensity').value;
  try{localStorage.setItem('rta.view3d.weather',JSON.stringify(WEATHER));}catch(e){}
  showWeather();applyWeatherFog();
});
$('#dofOn').addEventListener('change', () => { DOF.on = $('#dofOn').checked; dofChanged(); if(DOF.on && renderer) indexScene(); });
$('#camLens').addEventListener('change', () => { DOF.lens = +$('#camLens').value; saveDof(); applyLens(); if(photo && photo.on) stopPhoto('The lens changed: back to the live view.'); });
$('#dofFstop').addEventListener('input', () => { const n = FSTOP(+$('#dofFstop').value); DOF.fstop = +n.toFixed(n < 0.1 ? 3 : n < 1 ? 2 : 1); dofChanged(); });
$('#dofFocus').addEventListener('change', () => {
  if($('#dofFocus').value === 'fixed' && focusNow) DOF.distance = +focusNow.toFixed(1);   // from where it is focused now
  DOF.focus = $('#dofFocus').value; dofChanged();
});
$('#dofDist').addEventListener('input', () => { const v = parseFloat($('#dofDist').value); if(v > 0){ DOF.distance = v; saveDof(); if(photo && photo.on) stopPhoto(); } });
// Pick focus: the next click in the view focuses at that spot
let dofPicking = false;
$('#btnDofPick').addEventListener('click', async () => {
  if(!renderer || !world) return;
  await indexScene();
  dofPicking = true;
  host.style.cursor = 'crosshair';
  $('#btnDofPick').textContent = 'Click a spot in the view…';
});
host.addEventListener('click', e => {
  if(!dofPicking) return;
  dofPicking = false; host.style.cursor = ''; $('#btnDofPick').textContent = 'Pick focus in the view';
  const b = renderer.domElement.getBoundingClientRect();
  const d = surfaceAt(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1);
  if(d === null) return;
  DOF.focus = 'fixed'; DOF.distance = +d.toFixed(2); dofChanged();
}, true);
$('#btnBake').addEventListener('click', bakeLight);
$('#bakeOn').addEventListener('change', () => { BAKE.on = $('#bakeOn').checked; if(renderer) applyBake(); });
for(const id of ['bakeArea', 'bakeQuality', 'bakeWalls', 'bakeRes']){
  const el = $('#' + id);
  try{ const v = localStorage.getItem('rta.view3d.' + id); if(v && [...el.options].some(o => o.value === v)) el.value = v; }catch(e){}
  el.addEventListener('change', () => { try{ localStorage.setItem('rta.view3d.' + id, el.value); }catch(e){} });
}
bakeNote();
if(!renderStudio){try{renderStudio=createRenderStudio(THREE,{panel:document.getElementById('renderStudioPanel'),scene:null,onCaptureScene:saveImage,sceneKey:()=>'generated'});}catch(e){console.error('Render studio:',e);}}
if($('#photoDenoise')){
  $('#photoDenoise').checked = DENOISE;
  $('#photoDenoise').addEventListener('change', () => {
    DENOISE = $('#photoDenoise').checked;
    try{ localStorage.setItem('rta.view3d.denoise', DENOISE ? 'on' : 'off'); }catch(e){}
    if(photo && photo.on && DENOISE && photo.clean) photo.clean.next = 0;
  });
}
if(!parallaxSection){try{parallaxSection=createParallaxSection(THREE,{host:document.querySelector('#pane-view3d > aside.left'),scene:null,sceneKey:()=>'generated'});}catch(e){console.error('Parallax section:',e);}}
// a time of day is the physical sky's: picking one leaves an HDRI sky
document.querySelectorAll('[data-time3d]').forEach(b => b.addEventListener('click', () => {
  if(SKY.id !== 'physical'){ SKY.id = 'physical'; saveSky(); hdriLoading = null; showSky(); }
  if(renderer) setTime(b.dataset.time3d); else time = b.dataset.time3d;
  lookApi?.syncForContext?.(currentSkyContext());
}));
$('#btnView3dReset').addEventListener('click', () => { if(renderer) frame(centre, radius); });
{const v=$('#viewVertical');if(v){v.checked=!!VIEW.vertical;v.addEventListener('change',()=>{VIEW.vertical=v.checked;try{localStorage.setItem('rta.view3d.view',JSON.stringify(VIEW));}catch(e){}});}}
{const v=$('#viewDynRes');if(v){v.checked=VIEW.dynRes!==false;v.addEventListener('change',()=>{VIEW.dynRes=v.checked;accDirty=true;try{localStorage.setItem('rta.view3d.view',JSON.stringify(VIEW));}catch(e){}});}}
{const v=$('#viewMergeLooks');if(v){v.checked=VIEW.mergeLooks!==false;v.addEventListener('change',()=>setMergeLooks(v.checked));}}
{const v=$('#viewSkipHidden');if(v){v.checked=VIEW.skipHidden!==false;v.addEventListener('change',()=>setSkipHidden(v.checked));}}
{const v=$('#viewSkipSunHidden');if(v){v.checked=VIEW.skipSunHidden!==false;v.addEventListener('change',()=>setSkipSunHidden(v.checked));}}
{const v=$('#viewHeavyLod');if(v){v.checked=VIEW.heavyLod!==false;v.addEventListener('change',()=>{VIEW.heavyLod=v.checked;accDirty=true;try{localStorage.setItem('rta.view3d.view',JSON.stringify(VIEW));}catch(e){}});}}
heavyLodPausedUI();
{const v=$('#viewSharp');if(v){v.checked=VIEW.sharp!==false;v.addEventListener('change',()=>{VIEW.sharp=v.checked;accDirty=true;try{localStorage.setItem('rta.view3d.view',JSON.stringify(VIEW));}catch(e){}});}}
window.view3dState = () => renderer ? { children: scene.children.length, width: host.clientWidth, height: host.clientHeight,
  camera: camera.position.toArray().map(v => Math.round(v)), time, lamps: lamps ? lamps.items.length : 0,
  world: !!world, photo: !!(photo && photo.on), samples: photo && photo.on ? photo.pt.samples : 0,
  denoised: photo && photo.on && photo.clean ? { at: photo.clean.at, ms: Math.round(photo.clean.ms || 0), ...photo.clean.info } : null,
  bake: { busy: BAKE.busy, on: BAKE.on, shown: !!BAKE.shown, list: BAKE.list.map(b => ({ time: b.time, area: b.area, w: b.map.width, h: b.map.height,
          mpp: b.mpp, samples: b.samples, seconds: b.seconds })) } } : null;
window.view3dControl = { world: () => world, camera: () => camera, setTime: n => setTime(n), tune: (n, patch) => { Object.assign(TIMES[n], patch); if(patch.candela) LAMP.candela = patch.candela; setTime(n); }, view: (pos, tgt) => { camera.position.set(...pos); controls.target.set(...tgt); controls.update(); poolAt = null; },
  photo: startPhoto, stop: stopPhoto,
  bake: (area, samples, walls) => {
    if(area) $('#bakeArea').value = area;
    if(walls) $('#bakeWalls').value = walls;
    if(samples){
      const q = $('#bakeQuality');
      if(![...q.options].some(o => o.value === String(samples))) q.add(new Option(`${samples} samples`, String(samples)));
      q.value = String(samples);
    }
    return bakeOne();
  },
  baked: on => { BAKE.on = !!on; applyBake(); },
  wet: (wet, puddles, mirror = true) => { LIGHT.wet = wet; if(puddles != null) LIGHT.puddles = puddles; LIGHT.mirror = mirror; showLight(); applyWet(); }, draw: () => draw(), denoise: () => photo && photo.on ? denoisePhoto(Math.floor(photo.pt.samples)) : null,
  // for comparisons: the path tracer's light tree on or off (off: each light as likely)
  lightTree: on => { if(photo && photo.on){ photo.pt._pathTracer.material.lightTree.enabled = on ? 1 : 0; photo.pt.reset(); dropClean(); } },
  capture: () => { walkSim?.quiet(true); try{ draw(); return renderer.domElement.toDataURL('image/png'); } finally { walkSim?.quiet(false); } }, look: lookApi,
  // what the view holds and how long a frame takes (ms, the median of n)
  stats: () => { let tris = 0, meshes = 0; if(world) world.traverse(o => { if(o.isMesh && o.visible){ meshes++;
    tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); } });
    return { triangles: Math.round(tris), meshes, calls: renderer.info.render.calls, textures: renderer.info.memory.textures,
             geometries: renderer.info.memory.geometries }; },
  timeDraw: n => { const ts = []; for(let k = 0; k < (n || 3); k++){ const t = performance.now(); draw(); renderer.getContext().finish(); ts.push(performance.now() - t); }
    ts.sort((a, b) => a - b); return Math.round(ts[ts.length >> 1]); },
  // a big map's patches: each one's state on the server and whether the view holds it
  patches: () => PATCHES ? { plan: PATCHES.plan, finished: PATCHES.finished, loading: PATCHES.loading,
    items: [...PATCHES.items.values()].map(it => ({ id: it.id, state: it.state, loaded: !!it.obj, current: !!it.obj && it.objUrl === it.url,
                                                   m: it.m, lamps: it.lamps.length })),
    materials: PATCHES.mats.size, flat_shown: PATCHES.flat.children.filter(c => c.visible).length } : null,
  // the scene's meshes by the part of the model they belong to (base: the rest), and the lamps
  parts: () => { const c = {}; if(world) world.traverse(o => { if(o.isMesh){ const m = [].concat(o.material)[0];
    const p = (m && m.userData && m.userData.part) || 'base'; c[p] = (c[p] || 0) + 1; } }); return { meshes: c, lamps: lamps ? lamps.items.length : 0 }; },
  dof: async patch => { Object.assign(DOF, patch); dofChanged(); applyLens(); if(DOF.on) await indexScene(); focusAim = null; focusMoved = 0;
                        return { ...DOF, now: DOF.on ? focusDistance(true) : null }; },
  weather: patch => { Object.assign(WEATHER, patch); if(!WEATHER_PRESETS[WEATHER.mode]) WEATHER.mode='sky'; WEATHER.density=THREE.MathUtils.clamp(+WEATHER.density||0,0,200); showWeather(); applyWeatherFog(); try{localStorage.setItem('rta.view3d.weather',JSON.stringify(WEATHER));}catch(e){} return {...WEATHER}; },
  // the sky: an id of the list (or 'physical'), turned and as strong as given; resolves when shown
  sky: async (id, rotation, strength) => {
    await skiesReady;
    if(rotation != null) SKY.rotation = rotation;
    if(strength != null) SKY.strength = strength;
    await useSky(id);
    return { time, id: SKY.id, sun: hdri && time === 'hdri' ? { ...hdriSun(hdri), sharp: hdri.sun.sharp, Y: hdri.sun.Y } : null,
             scale: hdri ? hdri.scale : null, exposure: renderer.toneMappingExposure, skies: skyList.map(e => e.id) };
  },
  setGraphicsQuality: (level = 'high') => {
    const presets = {
      low:        { dpr: 0.75, shadowQ: 'low',    mirror: false, sharp: false, heavyLod: true  },
      medium:     { dpr: 1.0,  shadowQ: 'medium', mirror: false, sharp: true,  heavyLod: true  },
      high:       { dpr: 1.5,  shadowQ: 'high',   mirror: true,  sharp: true,  heavyLod: true  },
      extra_high: { dpr: 2.0,  shadowQ: 'ultra',  mirror: true,  sharp: true,  heavyLod: false },
    };
    const key = presets[level] ? level : 'high';
    const cfg = presets[key];
    const dpr = Math.min(window.devicePixelRatio || 1, cfg.dpr);
    if (renderer) {
      renderer.setPixelRatio(dpr);
      if (composer?.setPixelRatio) composer.setPixelRatio(dpr);
    }
    LIGHT.shadowQ = cfg.shadowQ;
    LIGHT.mirror = cfg.mirror;
    VIEW.sharp = cfg.sharp;
    VIEW.heavyLod = cfg.heavyLod;
    if ($('#shadowQuality')) $('#shadowQuality').value = cfg.shadowQ;
    if ($('#liveMirror')) $('#liveMirror').checked = cfg.mirror;
    if ($('#viewSharp')) $('#viewSharp').checked = cfg.sharp;
    if ($('#viewHeavyLod')) $('#viewHeavyLod').checked = cfg.heavyLod;
    try { saveLight(); } catch (_) {}
    try { localStorage.setItem('rta.view3d.view', JSON.stringify(VIEW)); } catch (_) {}
    try { showLight(); applyShadowQuality(); applyWet(); } catch (_) {}
    accDirty = true;
    try { resize(); } catch (_) {}
    return { level: key, dpr: +dpr.toFixed(2), shadowQ: cfg.shadowQ, mirror: cfg.mirror, sharp: cfg.sharp, heavyLod: cfg.heavyLod };
  },
  analyzeScene: () => {
    const root = world || scene;
    const byObj = new Map();
    const globalGeoms = new Set();
    const globalTex = new Set();
    const texBytes = (t) => {
      if (!t || !t.isTexture) return 0;
      const img = t.image;
      const w = img?.videoWidth || img?.naturalWidth || img?.width || 0;
      const h = img?.videoHeight || img?.naturalHeight || img?.height || 0;
      if (!w || !h) return 0;
      return Math.round(w * h * 4 * (t.generateMipmaps === false ? 1 : 1.333));
    };
    const geomBytes = (g) => {
      if (!g) return 0;
      let b = 0;
      if (g.index?.array?.byteLength) b += g.index.array.byteLength;
      if (g.attributes) {
        for (const attr of Object.values(g.attributes)) {
          if (attr?.array?.byteLength) b += attr.array.byteLength;
        }
      }
      return b;
    };
    const logicalOwner = (mesh) => {
      let cur = mesh;
      let best = null;
      while (cur && cur !== root && cur !== scene) {
        if (cur.userData?.layerName || cur.userData?.objectName || cur.userData?.label || cur.userData?.part) {
          best = cur;
        }
        if (cur.parent === root || cur.parent === scene) {
          if (!best) best = cur;
          break;
        }
        cur = cur.parent;
      }
      const target = best || mesh;
      const key = target.userData?.layerId || target.userData?.objectId || target.uuid;
      const name = target.userData?.layerName || target.userData?.objectName || target.userData?.label || target.name || target.userData?.part || mesh.name || `Mesh (${mesh.id})`;
      return { key, name, kind: mesh.isInstancedMesh ? 'InstancedMesh' : (target.isGroup ? 'Group' : 'Mesh') };
    };
    let totalTris = 0, totalVerts = 0, totalMeshes = 0;
    if (root) {
      root.traverse(o => {
        if (!o.isMesh || !o.geometry) return;
        const inst = o.isInstancedMesh ? Math.max(1, o.count || 1) : 1;
        const g = o.geometry;
        const posCount = g.attributes?.position?.count || 0;
        const triCount = Math.round(((g.index ? g.index.count : posCount) / 3) * inst);
        const vertCount = posCount * inst;
        totalTris += triCount;
        totalVerts += vertCount;
        totalMeshes++;
        const owner = logicalOwner(o);
        let rec = byObj.get(owner.key);
        if (!rec) {
          rec = { id: owner.key, name: owner.name, kind: owner.kind, visible: o.visible, meshes: 0, tris: 0, polygons: 0, vertices: 0, geomBytes: 0, texBytes: 0, _geoms: new Set(), _texs: new Set() };
          byObj.set(owner.key, rec);
        }
        rec.meshes += 1;
        rec.tris += triCount;
        rec.polygons += triCount;
        rec.vertices += vertCount;
        rec.visible = rec.visible || o.visible;
        if (!rec._geoms.has(g.uuid)) {
          rec._geoms.add(g.uuid);
          rec.geomBytes += geomBytes(g);
        }
        globalGeoms.add(g);
        for (const m of [].concat(o.material || [])) {
          if (!m) continue;
          for (const v of Object.values(m)) {
            if (v && v.isTexture) {
              globalTex.add(v);
              if (!rec._texs.has(v.uuid)) {
                rec._texs.add(v.uuid);
                rec.texBytes += texBytes(v);
              }
            }
          }
        }
      });
    }
    let totalGeomBytes = 0, totalTexBytes = 0;
    globalGeoms.forEach(g => { totalGeomBytes += geomBytes(g); });
    globalTex.forEach(t => { totalTexBytes += texBytes(t); });
    const objects = [...byObj.values()].map(r => {
      const memBytes = r.geomBytes + r.texBytes;
      return {
        id: r.id,
        name: r.name,
        kind: r.kind,
        visible: r.visible,
        meshes: r.meshes,
        polygons: r.polygons,
        tris: r.tris,
        vertices: r.vertices,
        sharePct: totalTris > 0 ? +((r.tris / totalTris) * 100).toFixed(1) : 0,
        memMb: +(memBytes / 1048576).toFixed(2),
        gpuMb: +((r.geomBytes + r.texBytes) / 1048576).toFixed(2),
      };
    }).sort((a, b) => b.tris - a.tris);
    let gpuRenderer = 'WebGL';
    try {
      const gl = renderer?.getContext?.();
      const ext = gl?.getExtension?.('WEBGL_debug_renderer_info');
      if (ext) gpuRenderer = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || gpuRenderer;
    } catch (_) {}
    return {
      hasScene: !!(world && totalMeshes > 0),
      totalPolygons: totalTris,
      totalTris,
      totalVertices: totalVerts,
      totalMeshes,
      totalObjects: objects.length,
      drawCalls: renderer?.info?.render?.calls ?? 0,
      geometries: renderer?.info?.memory?.geometries ?? globalGeoms.size,
      textures: renderer?.info?.memory?.textures ?? globalTex.size,
      totalGeomMb: +(totalGeomBytes / 1048576).toFixed(2),
      totalTexMb: +(totalTexBytes / 1048576).toFixed(2),
      totalGpuMb: +((totalGeomBytes + totalTexBytes) / 1048576).toFixed(2),
      pixelRatio: renderer ? +renderer.getPixelRatio().toFixed(2) : 1,
      shadowQuality: LIGHT.shadowQ || 'medium',
      gpuRenderer,
      objects,
    };
  },
  getCameraState: () => camera && controls ? { pos: camera.position.toArray(), target: controls.target.toArray() } : null,
  terrain: {
    setGrid: (grid, opts = {}) => {
      TERRAIN_3D.grid = grid;
      if(opts.visible != null) TERRAIN_3D.visible = !!opts.visible;
      if(opts.scale != null) TERRAIN_3D.scale = Math.max(0.1, Math.min(5, Number(opts.scale) || 1));
      if(opts.cliffShading != null) TERRAIN_3D.cliffShading = !!opts.cliffShading;
      rebuildTerrainMesh();
      accDirty = true;
      return { ok: true, active: !!TERRAIN_3D.mesh };
    },
    setVisible: (v) => { TERRAIN_3D.visible=!!v; if(TERRAIN_3D.mesh) TERRAIN_3D.mesh.visible=TERRAIN_3D.visible; _drapePatchFlatToTerrain(); placeGround(); groundVis(); _syncSeaTerrainHeightField(); accDirty = true; try{ window.dispatchEvent(new CustomEvent('rta:terrain-3d-changed', { detail: { active: !!TERRAIN_3D.mesh, visible: TERRAIN_3D.visible } })); }catch(_){} try{fitShadow();}catch(_){} draw(); },
    setScale: (s) => { TERRAIN_3D.scale = Math.max(0.1, Math.min(5, Number(s) || 1)); if(TERRAIN_3D.grid){ rebuildTerrainMesh(); accDirty = true; } },
    setCliffShading: (v) => { TERRAIN_3D.cliffShading = !!v; _syncTerrainUniforms(); accDirty = true; try{ draw(); }catch(_){} },
    setRockFacet: (v) => { TERRAIN_3D.rockFacet = Math.max(0, Math.min(1, Number(v) || 0)); _syncTerrainUniforms(); accDirty = true; try{ draw(); }catch(_){} },
    setMaterials: (cfg = {}) => {
      if(cfg.tiling != null) TERRAIN_3D.tiling = Math.max(0.2, Math.min(30, Number(cfg.tiling) || 4.0));
      if(cfg.parallaxDepth != null) TERRAIN_3D.parallaxDepth = Math.max(0, Math.min(0.2, Number(cfg.parallaxDepth) || 0));
      if(cfg.normalStrength != null) TERRAIN_3D.normalStrength = Math.max(0, Math.min(3.0, Number(cfg.normalStrength) || 0));
      if(cfg.tileRandom != null) TERRAIN_3D.tileRandom = Math.max(0, Math.min(1.0, Number(cfg.tileRandom) || 0));
      if(cfg.rockFacet != null) TERRAIN_3D.rockFacet = Math.max(0, Math.min(1.0, Number(cfg.rockFacet) || 0));
      let needPacks = false;
      if(Array.isArray(cfg.layers)){
        for(let i = 0; i < Math.min(4, cfg.layers.length); i++){
          const prevMatId = TERRAIN_3D.layers[i].materialId;
          Object.assign(TERRAIN_3D.layers[i], cfg.layers[i]);
          const nextMatId = TERRAIN_3D.layers[i].materialId;
          if(nextMatId !== prevMatId){
            if(!nextMatId){
              TERRAIN_3D.layers[i].tex = null; TERRAIN_3D.layers[i].norTex = null; TERRAIN_3D.layers[i].orhTex = null;
              TERRAIN_3D.layers[i].hasTex = false; TERRAIN_3D.layers[i].hasPbr = false; TERRAIN_3D.layers[i]._loadedPackId = '';
            } else {
              needPacks = true;
            }
          } else if(nextMatId && (!TERRAIN_3D.layers[i].hasPbr || TERRAIN_3D.layers[i]._loadedPackId !== nextMatId)){
            needPacks = true;
          }
        }
      }
      _syncTerrainUniforms();
      accDirty = true;
      if(needPacks) _ensureTerrainLayerPacks();
      try{ draw(); }catch(_){}
      return { ok: true };
    },
    setLayerPack: async (idx, packId) => {
      const i = Math.max(0, Math.min(3, idx | 0));
      const L = TERRAIN_3D.layers[i];
      L.materialId = packId || '';
      if(!L.materialId){
        L.tex = null; L.norTex = null; L.orhTex = null; L.hasTex = false; L.hasPbr = false; L._loadedPackId = '';
        _syncTerrainUniforms(); accDirty = true; try{ draw(); }catch(_){}
        return { ok: true, packId: '' };
      }
      const pack = await _loadTerrainPack(L.materialId);
      if(pack){
        L.tex = pack.diff; L.norTex = pack.nor; L.orhTex = pack.orh;
        L.hasTex = true; L.hasPbr = true; L._loadedPackId = L.materialId;
        _syncTerrainUniforms(); accDirty = true; try{ draw(); }catch(_){}
        return { ok: true, packId: L.materialId };
      }
      return { ok: false };
    },
    setLayerTexture: (idx, dataUrl) => new Promise((resolve) => {
      const i = Math.max(0, Math.min(3, idx | 0));
      const L = TERRAIN_3D.layers[i];
      if(!dataUrl){
        if(L.tex && L.tex !== _DUMMY_1X1_TEX && !L._loadedPackId) L.tex.dispose?.();
        L.tex = null; L.norTex = null; L.orhTex = null; L.hasTex = false; L.hasPbr = false; L.materialId = ''; L._loadedPackId = '';
        _syncTerrainUniforms(); accDirty = true; try{ draw(); }catch(_){}
        resolve({ ok: true, cleared: true });
        return;
      }
      const loader = new THREE.TextureLoader();
      loader.load(dataUrl, (tex) => {
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.needsUpdate = true;
        if(L.tex && L.tex !== _DUMMY_1X1_TEX && !L._loadedPackId) L.tex.dispose?.();
        L.tex = tex; L.norTex = null; L.orhTex = null; L.hasTex = true; L.hasPbr = false; L.materialId = ''; L._loadedPackId = '';
        _syncTerrainUniforms(); accDirty = true; try{ draw(); }catch(_){}
        resolve({ ok: true });
      }, undefined, () => resolve({ ok: false }));
    }),
    resetMaterials: () => {
      TERRAIN_3D.tiling = 4.0;
      TERRAIN_3D.parallaxDepth = 0.0;
      TERRAIN_3D.normalStrength = 0.72;
      TERRAIN_3D.tileRandom = 0.85;
      TERRAIN_3D.layers = _defaultTerrainLayers();
      _syncTerrainUniforms();
      accDirty = true;
      _ensureTerrainLayerPacks();
      try{ draw(); }catch(_){}
      return { ok: true };
    },
    getMaterials: () => ({
      tiling: TERRAIN_3D.tiling,
      parallaxDepth: TERRAIN_3D.parallaxDepth,
      normalStrength: TERRAIN_3D.normalStrength,
      tileRandom: TERRAIN_3D.tileRandom ?? 0.85,
      layers: TERRAIN_3D.layers.map(({ tex, norTex, orhTex, ...rest }) => ({ ...rest })),
    }),
    snapObjects: (enable) => { const n = snapObjectsToTerrain(enable); try{ window.dispatchEvent(new CustomEvent('rta:terrain-3d-changed', { detail: { active: !!TERRAIN_3D.mesh, visible: TERRAIN_3D.visible, snapped: TERRAIN_3D.snapped } })); }catch(_){} return n; },
    sampleHeight: (x, z) => sampleTerrainHeight(x, z),
    frame: () => {
      if(!TERRAIN_3D.mesh) return;
      const b = new THREE.Box3().setFromObject(TERRAIN_3D.mesh);
      if(!b.isEmpty()) frame(b.getCenter(new THREE.Vector3()), Math.max(20, b.getSize(new THREE.Vector3()).length() * 0.45));
    },
    clear: () => {
      if(TERRAIN_3D.snapped) snapObjectsToTerrain(false);
      TERRAIN_3D.grid = null;
      rebuildTerrainMesh();
    },
    getState: () => {
      const g = TERRAIN_3D.grid;
      return {
        active: !!TERRAIN_3D.mesh,
        visible: TERRAIN_3D.visible,
        scale: TERRAIN_3D.scale,
        cliffShading: TERRAIN_3D.cliffShading,
        snapped: TERRAIN_3D.snapped,
        tiling: TERRAIN_3D.tiling,
        offsetX: TERRAIN_3D.offsetX,
        offsetZ: TERRAIN_3D.offsetZ,
        reliefM: g ? (Number(g.reliefM) || 0) : 0,
        widthM: g ? (Number(g.widthM) || 0) : 0,
        depthM: g ? (Number(g.depthM) || 0) : 0,
        cols: g ? (g.cols | 0) : 0,
        rows: g ? (g.rows | 0) : 0,
        cliffPct: g ? (Number(g.cliffPct) || 0) : 0,
        minHeightM: g ? (Number(g.minHeightM) || 0) : 0,
      };
    },
  },
  getGpuRenderer: (() => {
    let cached = null;
    return () => {
      if (cached) return cached;
      let name = 'WebGL';
      try {
        const gl = renderer?.getContext?.();
        const ext = gl?.getExtension?.('WEBGL_debug_renderer_info');
        if (ext) name = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || name;
      } catch (_) {}
      cached = name;
      return cached;
    };
  })(),
  };

function applyEditorLevelLightingRules(rules){
  const allowedTimes=Array.isArray(rules?.times)?new Set(rules.times):null;
  const allowedHdris=Array.isArray(rules?.hdris)?new Set(rules.hdris):null;
  for(const btn of document.querySelectorAll('[data-time3d]')){
    const t=btn.dataset.time3d,ok=!allowedTimes||allowedTimes.has(t);
    btn.disabled=!ok;btn.style.opacity=ok?'':'0.35';
  }
  const skyListEl=$('#skyList');
  if(skyListEl){
    for(const item of skyListEl.querySelectorAll('[data-sky]')){
      const id=item.dataset.sky;
      if(id==='physical'){const ok=!allowedTimes||allowedTimes.size>0;item.style.opacity=ok?'':'0.35';item.style.pointerEvents=ok?'':'none';}
      else{const ok=!allowedHdris||allowedHdris.has(id);item.style.opacity=ok?'':'0.35';item.style.pointerEvents=ok?'':'none';}
    }
  }
  if(SKY.id==='physical'){
    if(allowedTimes&&!allowedTimes.size&&allowedHdris?.size){
      const firstHdri=[...allowedHdris].find(id=>skyList.some(s=>s.id===id));
      if(firstHdri)useSky(firstHdri,true);
    }else if(allowedTimes&&!allowedTimes.has(time)){
      const nextTime=['day','golden','dawn','night'].find(t=>allowedTimes.has(t));
      if(nextTime)setTime(nextTime,true);
    }
  }else if(allowedHdris&&!allowedHdris.has(SKY.id)){
    const firstHdri=[...allowedHdris].find(id=>skyList.some(s=>s.id===id));
    if(firstHdri)useSky(firstHdri,true);
    else if(!allowedTimes||allowedTimes.size){
      useSky('physical',true);
      if(allowedTimes&&!allowedTimes.has(time)){
        const nextTime=['day','golden','dawn','night'].find(t=>allowedTimes.has(t));
        if(nextTime)setTime(nextTime,true);
      }
    }
  }
}
window.applyActiveProjectLevel = doc => {
  if (!doc) return;
  importedScene = doc;
  if (!world) return;
  const byMain = new Map();
  for (const l of doc.layers || []) byMain.set(l.source_id || l.id, l);
  world.traverse(n => {
    const ro = n.userData?.road_object;
    if (!ro) return;
    if (!n.userData._mainCopyId) n.userData._mainCopyId = ro.copy_id;
    const match = byMain.get(n.userData._mainCopyId);
    if (!match) {
      n.visible = false;
      return;
    }
    ro.copy_id = match.id;
    ro.name = match.name;
    ro.scene_role = match.role;
    ro.kind = match.role === 'building' ? 'building' : 'object';
    ro.object_group = match.object_group || '';
    applySceneLayerLivePatch(world, match);
  });
  if (Array.isArray(doc.foliage) && plants?.fields) {
    const folMap = new Map(doc.foliage.map(f => [f.object_id, !!f.visible]));
    for (const f of plants.fields) {
      const oid = f.template?.userData?.rta_foliage?.object_id;
      if (oid) f.template.visible = folMap.has(oid) ? folMap.get(oid) : false;
    }
  }
  reflectionProbeEditor?.refresh?.();
  sunCascades?.refresh?.();
  dropBakes();
};
const importedSceneUI=setupImportedScenes({openScene:loadImportedScene,getSkies:()=>skyList,onLevelRules:applyEditorLevelLightingRules,road:{kind:()=>sceneKind(),show:d=>showRoadObjects(d),doc:()=>roadObjects.doc},onError:message=>note(message,true),frameLayer:id=>{if(!world)return;const ids=new Set(Array.isArray(id)?id:[id]);const bounds=new THREE.Box3();world.traverse(n=>{if(ids.has(n.userData.road_object?.copy_id))bounds.expandByObject(n);});if(!bounds.isEmpty())frame(bounds.getCenter(new THREE.Vector3()),Math.max(4,bounds.getSize(new THREE.Vector3()).length()/2));}});

const layoutSurfaceImports=new Map(),htmlImports=new Map(),htmlPoseBase=new WeakMap();let htmlAssets={};
function rememberHTMLPoses(){if(world){world.updateWorldMatrix(true,true);world.traverse(n=>{if(n.userData.road_object?.floor_pose&&!htmlPoseBase.has(n))htmlPoseBase.set(n,n.matrixWorld.clone());});}}
function detachHTMLImports(){for(const root of [...htmlImports.values(),...layoutSurfaceImports.values()])root.removeFromParent();roadObjects.root?.removeFromParent();}
function restoreHTMLImports(){if(world)for(const root of [...htmlImports.values(),...layoutSurfaceImports.values()])if(root.parent!==world)world.add(root);attachRoadObjects();publishHTMLMap();}
function collect3DMapRoots(){
  const raw = new Set();
  for(const root of htmlImports.values()) if(root) raw.add(root);
  for(const root of layoutSurfaceImports.values()) if(root) raw.add(root);
  if(roadObjects.root) raw.add(roadObjects.root);
  if(world){
    if(typeof collectEditableObjects === 'function'){
      for(const node of collectEditableObjects(world)){
        if(node && node.visible !== false) raw.add(node);
      }
    }
    if(importedScene){
      for(const child of world.children){
        if(!child || child.visible === false || child.userData?.rta_system_road || child.userData?.rta_foliage || child.userData?.rta_runtime) continue;
        if(child.name === 'sea_plane' || child.name === 'sea_mask_plane' || child.name === 'sea_islands_root') continue;
        raw.add(child);
      }
    }
  }
  if(decals3D?.group?.children?.length) raw.add(decals3D.group);
  // Filter out descendants already covered by another selected root so objects are never duplicated.
  const roots = [];
  for(const r of raw){
    let covered = false;
    for(let p = r.parent; p; p = p.parent){
      if(raw.has(p)){ covered = true; break; }
    }
    if(!covered) roots.push(r);
  }
  return roots;
}
function publishHTMLMap(){
  const roots = collect3DMapRoots();
  const objects = sceneMapObjects(THREE, roots).map(o => {
    if(decals3D?.group && !o.role) return { ...o, role: 'object' };
    return o;
  });
  if(decals3D?.group?.children?.length){
    const decalNames = new Set();
    decals3D.group.traverse(n => { if(n.isMesh && n.name) decalNames.add(n.name); });
    for(const o of objects){
      if(decalNames.has(o.name) || /^decal/i.test(o.name)) o.role = 'decal';
    }
  }
  window.linkedSceneMap = { objects, projectPoint: mapHTMLPoint };
  window.dispatchEvent(new CustomEvent('html-scene-map', { detail: window.linkedSceneMap }));
  window.dispatchEvent(new CustomEvent('imported-scene-open', { detail: importedScene?.id ? { id: importedScene.id, name: importedScene.name, objects: importedScene.objects || 0 } : null }));
  return objects;
}

// ----------------------------------------------------------------- objects on top of the road scene
// Objects imported "into this road scene" (the import window's Import into) live in an imported
// scene marked attach=road on the server. Its model rides on top of the generated road scene: it
// goes back on after every rebuild and goes out with the web export; an opened imported scene of
// its own never shows it.
const roadObjects={root:null,doc:null,checked:false};
const roadShown=()=>!!world&&!importedScene&&(!!builtFrom||world.name==='large-road-project');
const sceneKind=()=>importedScene?'imported':roadShown()?'road':'none';
function attachRoadObjects(){
  const root=roadObjects.root;
  if(roadShown()){
    if(root&&root.parent!==world)world.add(root);
    if(!roadObjects.checked){roadObjects.checked=true;findRoadObjects().catch(e=>note('Road objects not added: '+e.message,true));}
  }else root?.removeFromParent();
}
async function findRoadObjects(){
  const list=await (await fetch('/api/imported-scenes')).json(),hit=(list.scenes||[]).filter(s=>s.attach==='road').at(-1);
  if(!hit||roadObjects.doc)return;
  const r=await fetch('/api/imported-scenes/'+hit.id);if(r.ok)await showRoadObjects(await r.json());
}
async function showRoadObjects(doc){
  // the scene's model, as it is now, on the road; null takes it away
  if(!renderer&&!init())throw new Error('The 3D renderer is unavailable.');
  const old=roadObjects.root;roadObjects.doc=doc||null;roadObjects.checked=true;
  let root=null;
  if(doc&&doc.objects){root=(await new GLTFLoader().loadAsync(doc.url)).scene;root.name='Road objects · '+doc.name;root.userData.roadObjects=doc.id;prepare(root);rememberSceneLayerPoses(root,doc.layers);applySceneLayerMaterialOverrides(root,doc.layers);}
  if(old){old.removeFromParent();disposeAreaModel(old);}
  roadObjects.root=root;attachRoadObjects();applyLayerShadows();
  if(doc&&sceneKind()==='road')importedSceneUI?.syncRoadDoc?.(doc);
  if(sceneKind()==='road'&&doc)note(`${doc.objects||0} object${doc.objects===1?'':'s'} on the road scene (${doc.name}).`);
  return doc;
}
window.roadObjects={kind:sceneKind,show:showRoadObjects,doc:()=>roadObjects.doc,onRoad:()=>!!(roadObjects.root&&roadObjects.root.parent&&roadObjects.root.parent===world)};

// ----------------------------------------------------------------- Assets: a parking lot drawn on the ground
// Drag a rectangle on the ground of the road scene (or of an imported scene shown as the map for
// placing in the Generate tab): it becomes the same placement as one drawn on the Generate map
// (window.roadAssets, ui/app.js), and the view is built again with it.
const assets3d=document.createElement('section');assets3d.className='panel';assets3d.id='assets3dPanel';
assets3d.innerHTML='<div class="panel-h">Assets</div><div class="panel-b rta-site" style="margin-top:0;border-top:0;padding-top:0"><button type="button" class="btn" id="btnParking3d" aria-pressed="false" title="Drag a rectangle on the ground: a parking lot made to it, bays in rows along its long side, drive aisles open at both ends, planted islands. It is placed on the Generate map too, where it can be moved and turned">Draw parking lot</button><div class="note" id="parking3dNote" role="status"></div></div>';
document.querySelector('#pane-view3d .left')?.append(assets3d);
const P3={on:false,start:null,line:null};
const p3say=t=>{const n=$('#parking3dNote');if(n)n.textContent=t||'';};
function p3map(){
  // world (x, z) to the Generate map's pixels, for the scene shown now; null when it has no map here
  const m=window.roadAssets?.map();if(!m)return null;
  if(sceneKind()==='road'&&!m.plan)return (x,z)=>[x/m.mpp+m.width/2,z/m.mpp+m.height/2];
  if(sceneKind()==='imported'&&m.plan&&importedScene?.id&&m.plan.scene===importedScene.id)return (x,z)=>[(x-m.plan.x0)/m.mpp,(z-m.plan.z0)/m.mpp];
  return null;
}
function p3ground(e){
  const r=renderer.domElement.getBoundingClientRect(),ray=new THREE.Raycaster();
  ray.setFromCamera({x:(e.clientX-r.left)/r.width*2-1,y:-(e.clientY-r.top)/r.height*2+1},camera);
  const hit=world?ray.intersectObject(world,true).find(h=>h.object.isMesh&&h.object.visible):null;
  if(hit)return hit.point.clone();
  const q=new THREE.Vector3();return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0),0),q)?q:null;
}
function p3draw(a,b){
  if(!P3.line){P3.line=new THREE.LineLoop(new THREE.BufferGeometry(),new THREE.LineBasicMaterial({color:0xffffff,depthTest:false,transparent:true}));P3.line.renderOrder=20;scene.add(P3.line);}
  const y=Math.max(a.y,b.y)+0.4;
  P3.line.geometry.setFromPoints([new THREE.Vector3(a.x,y,a.z),new THREE.Vector3(b.x,y,a.z),new THREE.Vector3(b.x,y,b.z),new THREE.Vector3(a.x,y,b.z)]);
  p3say(`${Math.abs(b.x-a.x).toFixed(0)} × ${Math.abs(b.z-a.z).toFixed(0)} m`);
}
function p3stop(){P3.on=false;P3.start=null;if(P3.line){scene.remove(P3.line);P3.line.geometry.dispose();P3.line=null;}if(controls)controls.enabled=true;$('#btnParking3d')?.setAttribute('aria-pressed','false');host.classList.remove('rta-drawing');}
$('#btnParking3d')?.addEventListener('click',()=>{
  if(P3.on){p3stop();p3say('');return;}
  if(!renderer&&!init())return;
  if(!p3map()){p3say(sceneKind()==='imported'?'Show this scene as the map for placing first (Generate tab, Imported 3D scene), then draw here.':'Generate the road (or open a scene) first: a parking lot goes on its map.');return;}
  P3.on=true;$('#btnParking3d').setAttribute('aria-pressed','true');host.classList.add('rta-drawing');p3say('Drag a rectangle on the ground. Esc stops.');
});
host.addEventListener('pointerdown',e=>{if(!P3.on||e.button!==0)return;const q=p3ground(e);if(!q)return;e.stopPropagation();e.preventDefault();P3.start=q;if(controls)controls.enabled=false;host.setPointerCapture?.(e.pointerId);},true);
host.addEventListener('pointermove',e=>{if(!P3.on||!P3.start)return;const q=p3ground(e);if(q)p3draw(P3.start,q);},true);
host.addEventListener('pointerup',async e=>{
  if(!P3.on||!P3.start)return;e.stopPropagation();
  const a=P3.start,b=p3ground(e)||a,toMap=p3map();p3stop();
  if(!toMap){p3say('This scene has no map for placing.');return;}
  const [x0,y0]=toMap(Math.min(a.x,b.x),Math.min(a.z,b.z)),[x1,y1]=toMap(Math.max(a.x,b.x),Math.max(a.z,b.z));
  p3say('Making the parking lot…');
  try{const o=await window.roadAssets.addParking(x0,y0,x1,y1);p3say(`${o.name}: ${o.bays} bays. Building the view…`);const up=$('#btnScene3dUpdate');if(up&&!up.disabled)up.click();}
  catch(err){p3say(err.message);}
},true);
addEventListener('keydown',e=>{if(P3.on&&e.key==='Escape'){p3stop();p3say('');}});

// ----------------------------------------------------------------- the imported scene's plan
// The imported scene photographed from straight above: the Generate tab shows it as the map to
// place plants and objects on (app/scene_plants.py). X to the right, Z down, mpp metres a pixel.
// A scene keeps its plan's scale; when the scene has grown, the plan grows round it.
function planBounds(){
  const box=new THREE.Box3();world.updateWorldMatrix(true,true);
  const visit=n=>{if(!n.visible||n.userData?.rta_foliage||n.userData?.rta_runtime)return;if(n.isMesh&&!n.isInstancedMesh)box.expandByObject(n);for(const c of n.children)visit(c);};
  visit(world);return box;
}
window.importedScenePlan=async()=>{
  if(!importedScene?.id||!world||!renderer)throw new Error('Open an imported scene in the 3D tab first.');
  const box=planBounds();if(box.isEmpty())throw new Error('The imported scene has no visible objects to map.');
  const old=await fetch('/api/scene-plans/'+importedScene.id).then(r=>r.ok?r.json():{}).catch(()=>({}));
  const w=box.max.x-box.min.x,d=box.max.z-box.min.z,pad=Math.max(2,Math.max(w,d)*.05);
  const lo={x:box.min.x-pad,z:box.min.z-pad},hi={x:box.max.x+pad,z:box.max.z+pad};
  let frame;
  if(old.plan){
    const o=old.plan,m=o.mpp,x0=o.x0-Math.ceil(Math.max(0,o.x0-lo.x)/m-1e-9)*m,z0=o.z0-Math.ceil(Math.max(0,o.z0-lo.z)/m-1e-9)*m;
    const x1=Math.max(o.x0+o.width*m,hi.x),z1=Math.max(o.z0+o.height*m,hi.z);
    frame={x0,z0,mpp:m,width:Math.ceil((x1-x0)/m-1e-9),height:Math.ceil((z1-z0)/m-1e-9)};
  }else{
    const mpp=Math.min(5,Math.max(.05,Math.max(hi.x-lo.x,hi.z-lo.z)/2048));
    frame={x0:lo.x,z0:lo.z,mpp,width:Math.max(16,Math.ceil((hi.x-lo.x)/mpp)),height:Math.max(16,Math.ceil((hi.z-lo.z)/mpp))};
  }
  if(frame.width>8192||frame.height>8192)throw new Error('The scene has grown too large for its plan. Remove placements far outside it, or start a new scene.');
  // High-resolution top-down picture: up to 8192 px on the long side (4× sharper when zoomed in),
  // rendered in 2048 px tiles so peak GPU memory stays small while keeping exact frame alignment.
  const W=frame.width*frame.mpp,D=frame.height*frame.mpp,cx=frame.x0+W/2,cz=frame.z0+D/2;
  const maxLong=Math.min(8192,Math.max(4096,Math.ceil(Math.max(W,D)/0.25)));
  const k=maxLong/Math.max(frame.width,frame.height);
  const pw=Math.max(16,Math.round(frame.width*k)),ph=Math.max(16,Math.round(frame.height*k));
  const cam=new THREE.OrthographicCamera(-W/2,W/2,D/2,-D/2,.1,box.max.y-box.min.y+40);cam.up.set(0,0,-1);cam.position.set(cx,box.max.y+20,cz);cam.lookAt(cx,box.min.y,cz);cam.updateMatrixWorld();
  const hidden=[];
  for(const f of plants?.fields||[]){if(f.group.visible){f.group.visible=false;hidden.push(f.group);}}
  if(clouds3D?.group?.visible){clouds3D.group.visible=false;hidden.push(clouds3D.group);}
  const fog=scene.fog;scene.fog=null;
  const canvas=document.createElement('canvas');canvas.width=pw;canvas.height=ph;const ctx=canvas.getContext('2d'),exposure=renderer.toneMappingExposure||1;
  const encode=v=>{v=1-Math.exp(-Math.max(0,v)*exposure*1.1);return Math.round(255*(v<=.0031308?v*12.92:1.055*Math.pow(v,1/2.4)-.055));};
  const tileMax=Math.min(2048,renderer.capabilities.maxTextureSize||2048);
  let rt=null,rtW=0,rtH=0,pixels=null;
  try{
    for(let ty=0;ty<ph;ty+=tileMax){
      const th=Math.min(tileMax,ph-ty);
      for(let tx=0;tx<pw;tx+=tileMax){
        const tw=Math.min(tileMax,pw-tx);
        if(!rt||rtW!==tw||rtH!==th){
          rt?.dispose();
          rt=new THREE.WebGLRenderTarget(tw,th,{type:THREE.FloatType});
          rtW=tw;rtH=th;
          pixels=new Float32Array(tw*th*4);
        }
        cam.left=-W/2+(tx/pw)*W;
        cam.right=-W/2+((tx+tw)/pw)*W;
        cam.top=D/2-(ty/ph)*D;
        cam.bottom=D/2-((ty+th)/ph)*D;
        cam.updateProjectionMatrix();
        renderer.setRenderTarget(rt);renderer.clear();renderer.render(scene,cam);
        renderer.readRenderTargetPixels(rt,0,0,tw,th,pixels);
        const tileImg=ctx.createImageData(tw,th),dst=tileImg.data;
        for(let y=0;y<th;y++){
          const srcRow=(th-1-y)*tw*4,dstRow=y*tw*4;
          for(let x=0;x<tw;x++){
            const from=srcRow+x*4,to=dstRow+x*4;
            dst[to]=encode(pixels[from]);dst[to+1]=encode(pixels[from+1]);dst[to+2]=encode(pixels[from+2]);dst[to+3]=255;
          }
        }
        ctx.putImageData(tileImg,tx,ty);
      }
    }
  }finally{
    rt?.dispose();
    renderer.setRenderTarget(null);scene.fog=fog;hidden.forEach(g=>g.visible=true);
  }
  const blob=await new Promise((res,rej)=>canvas.toBlob(b=>b?res(b):rej(new Error('The plan picture could not be made.')),'image/jpeg',.94));
  return {scene:{id:importedScene.id,name:importedScene.name||'Imported scene'},frame,blob};
};
// The imported scene's material slots and, for one slot, its islands on the plan (scattering by
// island in the Generate tab; ui/scene-islands.js). Plants and editor helpers are not surfaces.
const notSurface=n=>!!(n.userData?.rta_foliage||n.userData?.rta_runtime||n.userData?.editorToolkitHelper);
window.importedSceneSlots=sceneId=>{if(!world||!importedScene?.id||importedScene.id!==sceneId)throw new Error('Open this imported scene in the 3D tab first.');return surfaceSlots(THREE,world,notSurface);};
window.importedSceneIslands=(sceneId,key,frame)=>{if(!world||!importedScene?.id||importedScene.id!==sceneId)throw new Error('Open this imported scene in the 3D tab first.');return slotIslands(THREE,world,key,frame,{skip:notSurface,minPixels:Math.max(4,Math.round(1/(frame.mpp*frame.mpp)))});};
let plantsRefresh=0;
function refreshPlants(){clearTimeout(plantsRefresh);plantsRefresh=setTimeout(()=>{
  if(!world||!plants)return;
  if(importedScene?.id){plants.clear();plants.importedScene(world,importedScene.id).then(()=>{const fol=importedScene?.foliage||[];const anyVis=fol.some(g=>g.visible!==false);if(window.rtaIsIsolated?.()&&!anyVis)plants?.setAllVisibility?.(false);for(const g of fol){if(g.visible===false&&g.object_id)plants?.setObjectVisibility?.(g.object_id,false);if(g.material_override?.enabled)plants?.applyMaterialOverride?.(g.object_id,g.material_override);}}).catch(e=>note('Plants not added: '+e.message,true));}
  else if(!roadPreview)plants.optimiseWorld(world).catch(e=>console.warn('Plants:',e));
},400);}
addEventListener('plants-changed',refreshPlants);
addEventListener('scene-plan-changed',e=>{if(importedScene?.id&&e.detail?.scene===importedScene.id)refreshPlants();});
// every material of the scene casts as in the exported viewer: one-sided from its sun-facing faces, two-sided from both (see prepare)
function frontFaceShadows(root){setSunShadowSides(THREE,root);}
function linkedChanged(){queueTextureWarmup(world);reflectionProbeEditor?.refresh();sceneDepth?.setScene(world);if(world){frontFaceShadows(world);flatGroundCastsNoShadow(THREE,world);applyLayerShadows();}sunCascades?.refresh();publishHTMLMap();dropBakes();if(world){const box=new THREE.Box3().setFromObject(world);if(!box.isEmpty()){centre.copy(box.getCenter(new THREE.Vector3()));radius=Math.max(5,box.getSize(new THREE.Vector3()).length()/2);fitShadow();}}}
const linkedStudio=setupHTMLStudio({
  load:async (state,project)=>{
    if(busy)throw new Error('Finish the current scene operation first.');
    if(!renderer&&!init())throw new Error('The 3D renderer is unavailable. Use a browser with WebGL enabled.');
    if(htmlImports.has(project.id)){restoreHTMLImports();linkedChanged();return {...state,...htmlAssets};}
    if((state.scene.images||[]).some(i=>typeof i.url==='string'&&i.url.startsWith('data:image/ktx2;'))||Object.values(state.floorImages||{}).some(url=>typeof url==='string'&&url.startsWith('data:image/ktx2;')))await installTextureCodec(THREE,renderer,await compressionLibraries());
    const restored=await new THREE.ObjectLoader().parseAsync(await unpackMeshes(unpackImages(structuredClone(state.scene))));
    const hadObjects=!!world&&world.children.length>0;if(state.reflectionProbes){reflectionProbeEditor?.setScene('rta-reflection-probes:'+project.id);reflectionProbeEditor?.restore(state.reflectionProbes);}
    stopPhoto();endDots();dropBakes();
    if(!world){world=new THREE.Group();world.name='Merged HTML scene';scene.add(world);restoreHTMLImports();ground.visible=false;GROUND.show=false;showGround();}
    rememberHTMLPoses();
    const merged=mergeHTMLScene(THREE,world,restored,project.id);merged.root.name='HTML · '+project.name;htmlImports.set(project.id,merged.root);trafficPanel?.setScene('html_'+project.id,(state.traffic?.streets||[]).filter(s=>!s.drawn),{drawn:(state.traffic?.streets||[]).filter(s=>s.drawn),settings:state.traffic?.settings,placed:state.traffic?.placed});
    if(merged.added)htmlAssets=mergeHTMLAssets(htmlAssets,state,merged.root,project.id);rememberHTMLPoses();
    const lights=[];restored.traverse(n=>{if(n.isLight)lights.push(n);});
    if(!hadObjects){if(state.editorLight)Object.assign(LIGHT,state.editorLight);else Object.assign(LIGHT,{sun:(state.initialHDRI?.sun??100)/100,lamps:(state.initialHDRI?.lamps??100)/100,wet:0});showLight();}
    const lampDefinitions=merged.added?[...(lamps?.items||[]).map(it=>({foot:it.foot.toArray(),dir:it.dir.toArray()})),...(state.lighting?.lamps||[])]:[];if(lampDefinitions.length){world.getObjectByName('Street lamps')?.removeFromParent();buildLamps(lampDefinitions.map(d=>[...d.foot,d.dir[0],d.dir[2]]));if(lamps)lampLevel((state.lighting?.lampLevel||0)/Math.max(.001,LIGHT.lamps));}prepare(world);
    if(!hadObjects){
    for(const key of ['background','environment','backgroundIntensity','environmentIntensity','fog'])scene[key]=restored[key];scene.backgroundRotation.copy(restored.backgroundRotation);scene.environmentRotation.copy(restored.environmentRotation);
    const source=lights.find(n=>n.isDirectionalLight);if(source){sun.position.copy(source.position);sun.color.copy(source.color);sun.intensity=source.intensity;sun.target.position.copy(source.target.position);sunBase=source.intensity/Math.max(.001,LIGHT.sun);}
    const fill=lights.find(n=>n.isHemisphereLight);if(fill){hemi.intensity=fill.intensity;hemi.color.copy(fill.color);hemi.groundColor.copy(fill.groundColor);}
    linkedFov=state.camera.fov;DOF.lens=0;camera.position.fromArray(state.camera.position);controls.target.fromArray(state.camera.target);camera.fov=state.camera.fov;camera.near=state.camera.near;camera.far=state.camera.far;camera.updateProjectionMatrix();controls.maxDistance=state.camera.navigation?.maxDistance||10000;controls.update();renderer.toneMappingExposure=state.exposure;
    importedScene=null;roadPreview=null;worldBase=worldParts=null;const box=new THREE.Box3().setFromObject(world);centre.copy(box.getCenter(new THREE.Vector3()));radius=Math.max(5,box.getSize(new THREE.Vector3()).length()/2);
    await skiesReady;for(const sky of state.skies||[])if(!skyList.some(e=>e.id===sky.id))skyList.push({id:sky.id,name:sky.name,kind:sky.kind,embedded:sky,thumb_url:sky.thumb});
    webSkiesTouched=true;webSkySelection.clear();(state.skies||[]).forEach(s=>webSkySelection.add(s.id));SKY.id=state.skyCurrent||'physical';SKY.rotation=state.initialHDRI?.rotation??state.editorSky?.rotation??scene.backgroundRotation.y*180/Math.PI;SKY.strength=state.initialHDRI?.strength??state.editorSky?.strength??Math.log2(Math.max(.001,scene.backgroundIntensity));time=TIMES[state.lighting?.time]?state.lighting.time:'day';
    if(SKY.id!=='physical')await useSky(SKY.id,false);
    else{
      const direction=sun.position.clone().sub(sun.target.position).normalize(),gain=2**SKY.strength;linkedTimes=Object.fromEntries(Object.entries(TIMES).map(([k,v])=>[k,{...v}]));TIMES[time]={...TIMES[time],elev:THREE.MathUtils.radToDeg(Math.asin(direction.y)),azim:THREE.MathUtils.radToDeg(Math.atan2(direction.x,-direction.z))+SKY.rotation,env:scene.environmentIntensity/gain};
      skyNow=TIMES[time].sky?{imported:true,plain:scene.environment,disc:scene.background,env:{texture:scene.environment},sunIrradiance:sunBase/gain,sunColor:sun.color.clone(),horizon:scene.fog?.color||new THREE.Color('#b6d4e4'),level:TIMES[time].bias*Math.PI/Math.max(.001,state.exposure)}:null;
      if(skyNow&&LIGHT.sun===0){const current=skyNow;skyFor(TIMES[time]).then(sky=>{if(skyNow===current){current.sunIrradiance=sky.sunIrradiance;sunBase=sky.sunIrradiance*gain;sun.intensity=sunBase*LIGHT.sun;}}).catch(()=>{});}
      if(!TIMES[time].sky){if(LIGHT.sun===0)sunBase=(linkedTimes[time].sun||.12)*gain;TIMES[time].sun=sunBase/gain;}
    }
    if(state.bake){const bake=restoreBakedLight(THREE,state.bake);BAKE.list.push({...bake,key:bakeKey(),area:'all',mpp:radius*2/bake.map.width,samples:'imported',sky:SKY.id});BAKE.on=true;applyBake();}
    for(const b of state.bakes||[]){if(!b.light)continue;const r=restoreBakedLight(THREE,b);BAKE.list.push({...r,key:keyOfLight(b.light),light:b.light,area:'all',mpp:radius*2/r.map.width,samples:'imported',sky:b.light.name||b.light.sky});}
    }
    await skiesReady;for(const sky of htmlAssets.skies||[])if(!skyList.some(e=>e.id===sky.id))skyList.push({id:sky.id,name:sky.name,kind:sky.kind,embedded:sky,thumb_url:sky.thumb});for(const sky of htmlAssets.skies||[])webSkySelection.add(sky.id);
    linkedChanged();
    showSky();showClouds();showWebSkyChoices();showCelestialLabels();
    if(state.clouds&&typeof state.clouds==='object'){Object.assign(CLOUDS,state.clouds);saveClouds();showClouds();}
    $('#btnScene3dUpdate').disabled=false;$('#btnExportWeb').disabled=false;$('#btnPhoto').disabled=false;$('#btnSaveImg').disabled=false;$('#btnBake').disabled=false;
    $('#webExportFloors').checked=!!state.floorsIncluded;
    note('HTML merged into the scene. Existing objects were kept; Generate shows its top-down footprints.');return {...state,...htmlAssets};
  },
  capture:async(base,keep)=>{
    if(!world||!renderer)throw new Error('Open the linked scene first.');if(BAKE.busy||photo?.on)throw new Error('Finish the current bake or photo render before updating HTML.');
    const state=captureWebScene(THREE,{scene,world,camera,controls,renderer,clip:sceneDepth.clip,environment:time==='hdri'?hdri?.env:skyNow?.plain||scene.environment,includeSky:true,extra:[ground.visible?ground:null,...getSeaExportObjects(),...getTerrainExportObjects(),lamps?.group,decals3D?.group?.children?.length?decals3D.group:null]});state.look=captureLook(look.settings,look.lut);state.dof={on:DOF.on,fstop:DOF.fstop,focusDistance:DOF.on?focusDistance(true):DOF.distance};state.weather={...WEATHER};state.traffic=trafficPanel?.exportState()||null;state.reflectionProbes=reflectionProbeEditor?.exportState()||null;state.clouds=clouds3D?.getSettings()||null;state.dataCenter=window.rtaDataCenter?.getExportPayload?.()||null;
    state.camera.vertical=!!VIEW.vertical;                              // straight verticals (View)
    state.camera.sharp=VIEW.sharp!==false;                              // sharp when still (View)
    state.shots=shotsPanel?.list()||[];                                  // saved views (the HTML's Views button)
    state.interiorSetup=window.rtaSceneAPI?.current?.interior||importedScene?.interior||null;
    Object.assign(state,{floorCatalog:structuredClone({...htmlAssets.floorCatalog,...base.floorCatalog}),floorImages:{...htmlAssets.floorImages,...base.floorImages},propertyImages:{...htmlAssets.propertyImages,...base.propertyImages},floorsIncluded:base.floorsIncluded,editorLight:{...LIGHT},editorSky:{...SKY},lighting:{time,lampLevel:lamps?.level||0,lamps:lamps?.items.map(it=>({head:it.head.toArray(),foot:it.foot.toArray(),dir:it.dir.toArray()}))||base.lighting?.lamps||[]},skies:(base.skies||[]).filter(s=>keep.has(s.id)&&webSkySelection.has(s.id)),skyCurrent:SKY.id,bake:captureBakedLight(THREE,renderer,BAKE.shown,BAKE_WORLD_VERT,BAKE_FRAG)});
    const updatePose=node=>{const info=node.userData?.road_object,source=info&&world.getObjectByProperty('uuid',node.uuid);if(source&&info.floor_pose){source.updateWorldMatrix(true,false);const p=info.floor_pose,m=new THREE.Matrix4().compose(new THREE.Vector3(...p.position),new THREE.Quaternion(...p.quaternion),new THREE.Vector3(...info.floor_scale||[1,1,1]));const baseline=htmlPoseBase.get(source),delta=baseline?source.matrixWorld.clone().multiply(baseline.clone().invert()):source.matrixWorld;m.premultiply(delta);const position=new THREE.Vector3(),quaternion=new THREE.Quaternion(),scale=new THREE.Vector3();m.decompose(position,quaternion,scale);info.floor_pose={position:position.toArray(),quaternion:quaternion.toArray()};info.floor_scale=scale.toArray();}for(const child of node.children||[])updatePose(child);};updatePose(state.scene.object);
    const known=new Set(state.skies.map(s=>s.id)),removed=new Set((base.skies||[]).filter(s=>!keep.has(s.id)).map(s=>s.id));for(const e of selectedExportSkies(skyList,webSkySelection)){if(known.has(e.id)||removed.has(e.id))continue;let h;try{h=await buildHdri(e,1024,false);state.skies.push(captureWebSky(THREE,renderer,h,e));}finally{dropHdri(h);}}
    if(SKY.id!=='physical'&&state.skies.some(s=>s.id===SKY.id))state.initialHDRI={id:SKY.id,rotation:SKY.rotation,strength:SKY.strength,sun:LIGHT.sun*100,lamps:LIGHT.lamps*100};else if(SKY.id!=='physical'){state.skyCurrent='physical';state.initialPhysical=true;}
    state.floorsIncluded=$('#webExportFloors').checked;if(!state.floorsIncluded){state.floorCatalog={};state.floorImages={};}
    await packWebMeshes(state);await embedPropertyImages(state);if(state.floorsIncluded){await embedFloorViews(THREE,state,url=>new GLTFLoader().loadAsync(url));state.bakedErt=base.bakedErt||{};await embedBakedLight(state);}else state.bakedErt={};
    const activeIds=new Set();const ids=node=>{if(node.userData?.road_object?.object_id)activeIds.add(node.userData.road_object.object_id);for(const child of node.children||[])ids(child);};ids(state.scene.object);for(const id of Object.keys(state.floorCatalog))if(!activeIds.has(id))delete state.floorCatalog[id];
    const usedImages=new Set();for(const entry of Object.values(state.floorCatalog))for(const floor of entry.floors||[])for(const image of floor.scene?.images||[])if(image.url?.startsWith('floor-image:'))usedImages.add(image.url.slice(12));for(const id of Object.keys(state.floorImages))if(!usedImages.has(id))delete state.floorImages[id];return state;
  },
  objects:()=>collectEditableObjects(world),
  remove:node=>{if(node?.userData.htmlImport)htmlImports.delete(node.userData.htmlImport);for(const [id,root] of layoutSurfaceImports)if(root===node)layoutSurfaceImports.delete(id);node?.removeFromParent();linkedChanged();window.dispatchEvent(new Event('layout-surfaces-changed'));},
  changed:linkedChanged,
  frame:node=>{if(!node)return;const b=new THREE.Box3().setFromObject(node);frame(b.getCenter(new THREE.Vector3()),Math.max(3,b.getSize(new THREE.Vector3()).length()/2));},
  append:async url=>{const gltf=await new GLTFLoader().loadAsync(url);await loadRelief(gltf);markImportedAssetRoot(gltf.scene);prepare(gltf.scene);world.add(gltf.scene);linkedChanged();},
  addRoad:async()=>{const road=await loadSystemRoad();placeSystemRoad(road);linkedChanged();},
  reloadObject:async node=>{
    const info=node.userData.road_object,source=await new GLTFLoader().loadAsync('/api/objects/'+info.object_id+'/materials/model?revision='+Date.now()),replacement=source.scene;replacement.name=node.name;replacement.userData.road_object=info;
    const pose=info.floor_pose;if(pose){replacement.position.fromArray(pose.position);replacement.quaternion.fromArray(pose.quaternion);replacement.scale.fromArray(info.floor_scale||[1,1,1]);}
    const wrapper=new THREE.Group();wrapper.name=node.name;wrapper.userData.road_object=info;delete replacement.userData.road_object;wrapper.add(replacement);wrapper.position.copy(node.position);wrapper.quaternion.copy(node.quaternion);wrapper.scale.copy(node.scale);prepare(wrapper);const parent=node.parent;parent.add(wrapper);parent.remove(node);delete htmlAssets.floorCatalog?.[info.object_id];delete linkedStudio.project?.state.floorCatalog?.[info.object_id];linkedStudio.refreshObjects();
  },
  invalidateFloorCatalog:id=>{delete htmlAssets.floorCatalog?.[id];},
  setSkyExport:(id,on)=>{if(on)webSkySelection.add(id);else webSkySelection.delete(id);showWebSkyChoices();},
  close:()=>{linkedFov=null;if(linkedTimes){Object.assign(TIMES,linkedTimes);linkedTimes=null;}note('Linked project closed.');}
});

// After a material change, only that object is reloaded in an open imported scene: every copy of
// it is swapped in place at its saved pose, instead of re-merging and reloading the whole scene.
window.borrowSceneRenderer=()=>{if(!renderer||!host.contains(renderer.domElement))return null;stopPhoto();keys.clear();const parent=renderer.domElement.parentNode,next=renderer.domElement.nextSibling,enabled=controls.enabled,pixelRatio=renderer.getPixelRatio();controls.enabled=false;renderer.domElement.removeEventListener('wheel',onWheel);renderer.domElement.removeEventListener('dblclick',onDoubleClick);let released=false;return {renderer,release(){if(released)return;released=true;renderer.setAnimationLoop(null);parent.insertBefore(renderer.domElement,next?.parentNode===parent?next:null);renderer.setPixelRatio(pixelRatio);controls.enabled=enabled;keys.clear();renderer.domElement.addEventListener('wheel',onWheel,{passive:false});renderer.domElement.addEventListener('dblclick',onDoubleClick);resize();renderer.resetState();}};};
// A floor of an imported building in the 3D tab (Scene layers): the camera moves to a view from above,
// the floors above it disappear, and the floor is cut 20 cm under its top so its inside shows.
// The floors are the same assets the HTML export uses (/api/objects/<id>/floors). null: whole building.
const FLOOR_CUT=.2;let floorView=null;
function flyCamera(position,target,ms=1400){
  return new Promise(resolve=>{const p0=camera.position.clone(),t0=controls.target.clone(),start=performance.now(),still=matchMedia('(prefers-reduced-motion: reduce)').matches;
    const step=now=>{const k=still?1:Math.min(1,(now-start)/ms),e=k*k*k*(k*(k*6-15)+10);camera.position.lerpVectors(p0,position,e);controls.target.lerpVectors(t0,target,e);controls.update();if(k<1)requestAnimationFrame(step);else resolve();};requestAnimationFrame(step);});
}
// Baked ERT (light baked in 3ds Max, ui/web-baked.js): on only while a floor is shown from above
// (that floor's objects) or a unit is walked through (the unit's objects); off everywhere else, so
// the building outside has the live sun. The file comes from the server (kept in the browser's
// cache by its checksum).
const bakedFloors=new Map();   // object id -> its floors' records ({number -> summary}), fetched once a floor view
async function bakedRecord(oid,number){
  if(!bakedFloors.has(oid)){try{const r=await fetch('/api/objects/'+oid+'/baked-ert');bakedFloors.set(oid,r.ok?new Map(((await r.json()).floors||[]).filter(f=>f.baked).map(f=>[f.number,f.baked])):new Map());}catch{bakedFloors.set(oid,new Map());}}
  return bakedFloors.get(oid).get(number)||null;
}
const bakedLight=createBakedLight(THREE,{load:async(oid,number)=>{
  const record=await bakedRecord(oid,number);if(!record)return null;
  const r=await fetch('/api/objects/'+oid+'/baked-ert/'+number+'/file?hash='+record.hash);if(!r.ok)throw new Error('the file could not be loaded');
  return {bytes:new Uint8Array(await r.arrayBuffer()),placement:record.report?.placement,hash:record.hash,exposure:record.exposure||0};
},onStatus:text=>note(text,true),onChange:()=>{accDirty=true;}});
async function bakeFloorView(v){
  if(!v||floorView!==v)return;const info=v.node.userData.road_object,item=v.floor;bakedLight.restore();
  if(v.walk){
    // the unit's objects only: what stands on its outline, on this floor
    const pts=v.walk.room.points,xs=pts.map(p=>p[0]),zs=pts.map(p=>p[1]),lo=[Math.min(...xs),Math.min(...zs)],hi=[Math.max(...xs),Math.max(...zs)];
    const within=b=>b.max.x>lo[0]+.05&&b.min.x<hi[0]-.05&&b.max.z>lo[1]+.05&&b.min.z<hi[1]-.05&&b.max.y>item.elevation_m+.05&&b.min.y<item.elevation_m+item.height_m-.05;
    // and the unit's imported interior (lamps, movable objects) when it was baked with the building
    const interiors=[];scene?.traverse(n=>{if(n.userData?.road_object?.scene_role==='interior'&&n.userData.road_object.copy_id&&n.visible!==false)interiors.push(n);});
    const done=await bakedLight.apply({objectId:info.object_id,floor:item.number,root:[v.node,...interiors],frame:v.group.matrixWorld,within});
    interiorRT?.relight?.();return done;
  }
  return bakedLight.apply({objectId:info.object_id,floor:item.number,root:item.root,frame:v.group.matrixWorld});
}
setupBakedErtPanel({after:document.getElementById('bakeOn')?.closest('section'),host:document.querySelector('#pane-view3d aside')});

// ----------------------------------------------------------------- views, 4K still, fly-through video
// A still or a video is drawn at its own size (the canvas keeps its place on the page); the live loop
// waits meanwhile, and the view's own size and camera come back after.
async function withRenderSize(w, h, work){
  const ratio = renderer.getPixelRatio(), size = renderer.getSize(new THREE.Vector2()), aspect = camera.aspect;
  const keep = { position: camera.position.clone(), target: controls.target.clone(), fov: camera.fov, quaternion: camera.quaternion.clone() };
  CAPTURE.busy = true; CAPTURE.stop = false;
  try{
    renderer.setPixelRatio(1); renderer.setSize(w, h, false); composer.setPixelRatio?.(1); composer.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    return await work();
  }finally{
    renderer.setPixelRatio(ratio); renderer.setSize(size.x, size.y); composer.setPixelRatio?.(ratio); composer.setSize(size.x, size.y);
    camera.aspect = aspect; camera.position.copy(keep.position); controls.target.copy(keep.target); camera.fov = keep.fov; camera.quaternion.copy(keep.quaternion); camera.updateProjectionMatrix();
    controls.update(); CAPTURE.busy = false; CAPTURE.stop = false;
  }
}
function download(blob, name){
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 8000);
}
const fileStem = () => String(importedScene?.name || 'scene').replace(/[^\w-]+/g, '_').slice(0, 40) || 'scene';
const shotsPanel = setupShotsPanel({after: document.getElementById('viewVertical')?.closest('section'), host: document.querySelector('#pane-view3d aside'), mirrorHost: document.getElementById('rsViewsSlot'), api: {
  camera: () => camera, target: () => controls.target, sceneKey: () => importedScene?.id || 'road', busy: () => CAPTURE.busy,
  fly: s => { if(!camera || CAPTURE.busy) return; if(floorView) closeFloorView(false); if(photo?.on) stopPhoto(); const p = new THREE.Vector3(...s.position), t = new THREE.Vector3(...s.target); camera.fov = s.fov || camera.fov; camera.updateProjectionMatrix(); flyCamera(p, t, 1400); renderStudio?.flyRecordingCameras?.(p, t, s.fov || camera.fov, 1400); },
  stopVideo: () => { CAPTURE.stop = true; },
  video: async ({shots, seconds, width, height, progress}) => {
    if(!renderer || !world) throw new Error('Open a scene first.');
    if(CAPTURE.busy) throw new Error('A still or a video is being made.');
    if(photo?.on) stopPhoto(); if(floorView) closeFloorView(false);
    const path = cameraPath(THREE, shots, {seconds}), fps = 30, frames = Math.max(2, Math.ceil(path.duration * fps));
    const blob = await withRenderSize(width, height, () => recordVideo({canvas: renderer.domElement, width, height, fps, frames, progress, stopped: () => CAPTURE.stop,
      draw: i => { const p = path.at(i / fps); camera.position.copy(p.position); controls.target.copy(p.target); camera.fov = p.fov; camera.updateProjectionMatrix(); camera.lookAt(p.target); camera.updateMatrixWorld(); plants?.update(camera); draw(); }}));
    if(CAPTURE.stop && blob.size < 1024) return null;
    const name = fileStem() + '_flythrough.webm'; download(blob, name); return name;
  },
}});
// 4K still: Render photo at 3840 x 2160, traced to the chosen samples, denoised, saved as a PNG.
// Traced in small tiles, a few at a time, waiting for the graphics card between them (as Bake light
// does), so the page keeps drawing: the picture sharpens on screen, with progress and time left.
async function still4k(){
  const button = $('#btnStill4k');
  if(CAPTURE.busy){ CAPTURE.stop = true; button.textContent = 'Saving…'; return; }
  if(!renderer || !world || busy || BAKE.busy) return;
  if(photo?.on) stopPhoto();
  const target = Math.max(16, +($('#still4kSamples')?.value) || 128);
  // AI upscale: traced at 1920 x 1080 (a quarter of the work), then doubled by the ESRGAN network
  const ai = ($('#still4kMethod')?.value || 'ai') === 'ai', [traceW, traceH] = ai ? [1920, 1080] : [3840, 2160];
  const job = window.trackJob ? window.trackJob('4K still') : null;
  const say = text => { $('#photoNote').textContent = text; job?.set(text); };
  button.textContent = 'Stop and save';
  let pt = null, keepTiles = null;
  try{
    await withRenderSize(traceW, traceH, async () => {
      say('4K still: building the ray-tracing structure of the scene…');
      await startPhoto(p => say(`4K still: building the ray-tracing structure of the scene… ${Math.round(p * 100)} %`));
      if(!photo?.on) throw new Error('the photo render did not start');
      pt = photo.pt; keepTiles = pt.tiles.clone();
      pt.tiles.set(ai ? 4 : 8, ai ? 3 : 5);                              // tiles of about 480 x 430 pixels
      const gl = renderer.getContext(), pause = ms => new Promise(r => setTimeout(r, ms)), started = performance.now();
      let k = 1, tracing = 0;
      while(photo.on && pt.samples < target && !CAPTURE.stop){
        if(pt.isCompiling || pt.samples === 0 && !tracing){
          draw(); say(`4K still: preparing the path tracer for this graphics card… ${Math.round((performance.now() - started) / 1000)} s (the first time can take a minute).`);
          if(pt.samples > 0 || !pt.isCompiling) tracing = performance.now();
          await pause(250); continue;
        }
        const t = performance.now();
        for(let i = 0; i < k && pt.samples < target; i++) draw();
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
        while(gl.getSyncParameter(sync, gl.SYNC_STATUS) !== gl.SIGNALED) await pause(4);
        gl.deleteSync(sync);
        const dt = performance.now() - t;
        k = dt < 25 ? Math.min(k * 2, 64) : dt > 70 ? Math.max(1, k >> 1) : k;   // about 30 to 70 ms of work a frame
        const done = Math.min(1, pt.samples / target), spent = (performance.now() - tracing) / 1000, left = done > 0.02 ? spent * (1 - done) / done : null;
        say(`4K still: ${Math.round(done * 100)} % (${Math.floor(pt.samples)} of ${target} samples)` + (left !== null ? ` · about ${left < 90 ? Math.ceil(left) + ' s' : Math.ceil(left / 60) + ' min'} left` : '') + ' · Stop and save keeps it as it is now.');
        await new Promise(r => requestAnimationFrame(() => r()));         // let the page show it
      }
      if(!photo.on) throw new Error('the photo render stopped');
      if(pt.samples < 1) throw new Error('stopped before the first sample');
      say('4K still: clearing the grain (denoise)…');
      if(DENOISE) await denoisePhoto(Math.floor(pt.samples));
      draw();
      let picture = renderer.domElement;
      if(ai){
        // a copy of the traced picture (drawn this moment), then the network doubles it
        const copy = document.createElement('canvas'); copy.width = traceW; copy.height = traceH; copy.getContext('2d').drawImage(renderer.domElement, 0, 0);
        say('4K still: AI upscaling to 3840 × 2160 (loading the network the first time)…');
        picture = await upscaleCanvas(copy, {progress: (i, n) => say(`4K still: AI upscaling to 3840 × 2160 · ${Math.round(100 * i / n)} %`)});
      }
      const blob = await new Promise(r => picture.toBlob(r, 'image/png'));
      download(blob, `${fileStem()}_4k_${time}.png`);
      say(`4K still saved: 3840 × 2160, ${Math.floor(pt.samples)} samples${DENOISE ? ', denoised' : ''}${ai ? ', AI upscaled from 1920 × 1080' : ''}.`);
      pt.tiles.copy(keepTiles); keepTiles = null;
      stopPhoto();
    });
    job?.done(true);
  }catch(e){
    if(pt && keepTiles) pt.tiles.copy(keepTiles);
    if(photo?.on) stopPhoto();
    say('The 4K still could not be made: ' + e.message); job?.done(false, e.message);
  }
  button.textContent = 'Save 4K still';
}
// the brightness slider: the shown floor changes at once (the saved record is fetched again next time)
window.addEventListener('rta-baked-ert-brightness',e=>{const d=e.detail||{};bakedFloors.get(d.object_id)?.get(d.floor)&&(bakedFloors.get(d.object_id).get(d.floor).exposure=d.exposure);bakedLight.setExposure(d.object_id,d.floor,d.exposure);});
window.addEventListener('rta-baked-ert-changed',e=>{bakedFloors.delete(e.detail?.object_id);bakedLight.dispose();if(floorView)bakeFloorView(floorView);});
// The export takes the scene as it is without the 3D tab's floor view: the building whole, its glass
// with its rooms, the camera from before the floor was opened. Returns what puts the view back.
function floorViewAside(){
  const v=floorView;if(!v)return ()=>{};
  const keep={node:v.node.visible,group:v.group.visible,position:camera.position.clone(),target:controls.target.clone(),quaternion:camera.quaternion.clone(),near:camera.near};
  bakedLight.cancel();bakedLight.restore();                             // the export takes the building's own materials
  v.node.visible=v.wasVisible;v.group.visible=false;if(v.walk)pauseRooms(false);
  if(v.saved){camera.position.copy(v.saved.position);controls.target.copy(v.saved.target);if(v.walk)camera.near=v.walk.saved.near;camera.updateProjectionMatrix();camera.lookAt(controls.target);camera.updateMatrixWorld();}
  return ()=>{if(floorView!==v)return;v.node.visible=keep.node;v.group.visible=keep.group;if(v.walk)pauseRooms(true);camera.position.copy(keep.position);controls.target.copy(keep.target);camera.quaternion.copy(keep.quaternion);camera.near=keep.near;camera.updateProjectionMatrix();camera.updateMatrixWorld();bakeFloorView(v);};
}
function closeFloorView(fly=true){
  if(!floorView)return;const v=floorView;
  if(v.walk)leaveUnit(false);floorView=null;
  bakedLight.dispose();                                                 // outside: the live sun again
  scene.remove(v.group);v.group.traverse(n=>{n.geometry?.dispose();[].concat(n.material||[]).forEach(m=>{Object.values(m).forEach(x=>x?.isTexture&&x.dispose());m.dispose();});});
  if(v.node)v.node.visible=v.wasVisible;
  if(fly&&v.saved)flyCamera(v.saved.position,v.saved.target);
}
// The floor's units as see-through boxes from the floor to under the cut: white when available, red
// when not; pointing at one makes it glow, a click shows its card. Its walkthrough pins are circles in
// the unit's colour: a click walks inside the unit from there.
function floorUnits(v,item){
  if(v.units){v.group.remove(v.units);v.units.traverse(n=>{n.geometry?.dispose();n.material?.dispose?.();});}
  const lift=c=>new THREE.Color(c).multiplyScalar(1.6/Math.max(renderer.toneMappingExposure||1,.05));
  v.units=new THREE.Group();v.units.name='Floor units';v.group.add(v.units);v.hover=null;v.boxes=new Map();v.pins=[];
  const records=v.node.userData.road_object?.properties?.units||[],tall=Math.max(.3,item.height_m-FLOOR_CUT-.03);
  for(const room of item.plan?.rooms||[]){
    const u=records.find(x=>x.id===room.id)||{id:room.id,name:room.name,status:'available'},colour=unitBoxColour(u);
    const shape=new THREE.Shape(room.points.map(p=>new THREE.Vector2(p[0],-p[1])));for(const h of room.holes||[])shape.holes.push(new THREE.Path(h.map(p=>new THREE.Vector2(p[0],-p[1]))));
    const geometry=new THREE.ExtrudeGeometry(shape,{depth:tall,bevelEnabled:false});geometry.rotateX(-Math.PI/2);geometry.translate(0,item.elevation_m+.02,0);
    const fill=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({color:lift(colour),transparent:true,opacity:.07,depthWrite:false,depthTest:false}));fill.userData.unit=room;fill.renderOrder=30;
    const edge=new THREE.LineSegments(new THREE.EdgesGeometry(geometry,30),new THREE.LineBasicMaterial({color:lift(colour),transparent:true,opacity:.45,depthWrite:false,depthTest:false}));edge.renderOrder=31;edge.raycast=()=>{};
    v.units.add(fill,edge);v.boxes.set(room.id,{fill,edge,level:0});
    for(const pin of u.pins||[]){
      // floating a little above the floor, facing the camera (any side), the same size on screen
      const disc=walkPinMarker(THREE,u.color||room.color||'#60a5fa',lift(0xffffff));disc.position.set(pin[0],item.elevation_m+Math.min(.9,item.height_m*.3),pin[1]);
      const walkPin={room,u,pin};disc.traverse(n=>n.userData.walkPin=walkPin);v.units.add(disc);v.pins.push(disc);
    }
  }
  v.group.updateMatrixWorld(true);
}
// each frame: the boxes ease towards their glow (the one pointed at, or chosen), the pin pointed at grows
function floorGlow(now,dt){
  const v=floorView;if(!v?.boxes)return;
  for(const [id,b] of v.boxes){const want=id===v.hover?.userData.unit?.id||id===v.lit?1:0;b.level+=(want-b.level)*Math.min(1,dt*10);if(Math.abs(want-b.level)<.002)b.level=want;const look=unitBoxLook(b.level,now);b.fill.material.opacity=look.fill;b.edge.material.opacity=look.edge;}
  for(const d of v.pins){const k=d===v.hotPin?WALK_PIN_HOVER:1;d.scale.setScalar(d.scale.x+(k-d.scale.x)*Math.min(1,dt*12));}
}
function rayFrom(e){const r=renderer.domElement.getBoundingClientRect(),ray=new THREE.Raycaster();ray.setFromCamera({x:(e.clientX-r.left)/r.width*2-1,y:-(e.clientY-r.top)/r.height*2+1},camera);return ray;}
function unitUnderPointer(e){
  if(!floorView?.units?.children.length||floorView.walk)return null;return rayFrom(e).intersectObjects([...floorView.boxes.values()].map(b=>b.fill),false)[0]?.object||null;
}
function pinUnderPointer(e){
  if(!floorView?.pins?.length||floorView.walk)return null;const hit=rayFrom(e).intersectObjects(floorView.pins,true)[0];let n=hit?.object;while(n&&!floorView.pins.includes(n))n=n.parent;return n||null;
}
addEventListener('pointermove',e=>{if(!floorView||floorView.walk||e.target!==renderer?.domElement)return;const pin=pinUnderPointer(e),hit=pin?null:unitUnderPointer(e);floorView.hotPin=pin;floorView.lit=pin?.userData.walkPin.room.id||null;
  floorView.hover=hit;renderer.domElement.style.cursor=pin||hit?'pointer':'';});
let unitPress=null;addEventListener('pointerdown',e=>{if(floorView&&!floorView.walk&&e.target===renderer?.domElement)unitPress=[e.clientX,e.clientY];});
addEventListener('pointerup',e=>{if(!floorView||floorView.walk||!unitPress||e.target!==renderer?.domElement)return;const moved=Math.hypot(e.clientX-unitPress[0],e.clientY-unitPress[1]);unitPress=null;if(moved>5)return;
  const pin=pinUnderPointer(e);if(pin){walkInUnit(pin.userData.walkPin);return;}
  const hit=unitUnderPointer(e);if(!hit)return;const room=hit.userData.unit,info=floorView.node.userData.road_object||{},u=(info.properties?.units||[]).find(x=>x.id===room.id)||{name:room.name,floor:floorView.floor?.number,area_m2:room.area_m2};
  note(unitLabel(u));showInfoCard(unitLabel(u),unitInfoRows(u,info.properties,floorView.floor?.name),u.gallery||[]);});
// Walking inside a unit (from one of its pins): the whole building again (its ceilings, walls and
// interiors), plain glass (no parallax rooms), eye height; W A S D or the arrows walk, a drag looks
// round, Esc or Leave walkthrough goes back to the floor. The walk stays inside the unit, and walls and
// furniture stop it.
function walkButton(show,name=''){
  let b=document.getElementById('unitWalkExit3d');
  if(!b&&show){b=document.createElement('div');b.id='unitWalkExit3d';b.innerHTML='<span></span><button type="button">Leave walkthrough</button>';
    const style=document.createElement('style');style.textContent=`#unitWalkExit3d{position:absolute;top:14px;left:50%;transform:translateX(-50%);z-index:21;display:flex;align-items:center;gap:12px;padding:8px 8px 8px 16px;border-radius:999px;border:1px solid var(--line);background:rgba(17,26,46,.92);color:var(--ink);box-shadow:var(--shadow);font:13px/1.4 "IBM Plex Sans",system-ui,sans-serif}
#unitWalkExit3d[hidden]{display:none}#unitWalkExit3d button{height:32px;padding:0 14px;border-radius:999px;border:1px solid var(--line);background:var(--panel-2);color:var(--ink);font:inherit;font-weight:550;cursor:pointer}#unitWalkExit3d button:hover{border-color:var(--blue)}`;
    document.head.append(style);b.querySelector('button').onclick=()=>leaveUnit();(host.parentElement||document.body).append(b);}
  if(!b)return;b.hidden=!show;if(show)b.querySelector('span').textContent=name+' · W A S D to walk · drag to look · Esc to leave';
}
async function walkInUnit({room,u,pin}){
  const v=floorView;if(!v||v.walk||v.flying)return;const item=v.floor,start=walkStart({rooms:[room],pins:[pin]},pin);if(!start)return;
  const eye=Math.min(1.65,item.height_m-.25),at=(x,y,z)=>new THREE.Vector3(x,y,z).applyMatrix4(v.group.matrixWorld);
  const position=at(start.point[0],item.elevation_m+eye,start.point[1]),target=at(start.point[0]+start.look[0],item.elevation_m+eye,start.point[1]+start.look[1]);
  // standing on the real floor under the pin (the slices need not meet the floor levels): the
  // chosen floor and those under it (a slab cut at a set height often lands with the floor below)
  const under=v.items.filter(i=>i===item||i.elevation_m<item.elevation_m).map(i=>i.root);
  const groundAt=(x,z)=>floorUnder(THREE,under,at(x,item.elevation_m+Math.max(.5,item.height_m-.3),z),at(x,item.elevation_m-Math.max(.3,item.height_m*.2),z));
  const eyeW=at(0,eye,0).y-at(0,0,0).y,ground=groundAt(start.point[0],start.point[1]);
  if(ground!==null){const dy=ground+eyeW-position.y;position.y+=dy;target.y+=dy;}
  hideInfoCard();v.hotPin=null;v.hover=null;renderer.domElement.style.cursor='';const saved={near:camera.near,position:camera.position.clone(),target:controls.target.clone(),enabled:controls.enabled};
  v.flying=true;controls.enabled=false;await flyCamera(position,target,1100);v.flying=false;if(floorView!==v)return;
  v.walk={room,unit:u,item,eye,saved,eyeW,groundAt:ground!==null?groundAt:null};camera.near=Math.min(camera.near,.035);camera.updateProjectionMatrix();camera.position.copy(position);camera.lookAt(target);
  v.node.visible=true;v.group.visible=false;pauseRooms(true);keys.clear();bakeFloorView(v);
  startInterior(v,u,room,item,eye,eyeW);
  walkButton(true,unitLabel(u));note('Inside '+unitLabel(u)+'. W A S D to walk, drag to look, Esc to leave.');
}
function leaveUnit(fly=true){
  const v=floorView,w=v?.walk;if(!w)return;interiorRT?.end();v.walk=null;pauseRooms(false);v.node.visible=false;v.group.visible=true;bakeFloorView(v);
  camera.near=w.saved.near;camera.updateProjectionMatrix();controls.target.copy(camera.position).add(camera.getWorldDirection(new THREE.Vector3()));controls.enabled=w.saved.enabled;walkButton(false);keys.clear();
  if(fly)flyCamera(w.saved.position,w.saved.target);
}
// The unit's interior (ui/interior-runtime.js, the same as in the HTML walk): lights, doors, objects to
// pick up and place, seats. Its objects stop the walk; while sitting the walk keys do nothing.
let interiorRT=null;
function startInterior(v,u,room,item,eye,eyeW){
  const cfg=window.rtaSceneAPI?.current?.interior;if(!cfg||!scene)return;
  interiorRT||=newInteriorRT(cfg);
  interiorRT.setConfig(cfg);
  const toLocal=v.group.matrixWorld.clone().invert(),rooms=u?.rooms?.length?u.rooms:[room];
  interiorRT.begin({camera,metre:eyeW/eye,contains:p=>{const l=p.clone().applyMatrix4(toLocal);return l.y>item.elevation_m-.3&&l.y<item.elevation_m+item.height_m+.3&&rooms.some(r=>insidePolygon([l.x,l.z],r.points)&&!(r.holes||[]).some(h=>insidePolygon([l.x,l.z],h)));}});
}
function newInteriorRT(cfg){return createInterior(THREE,{root:scene,config:cfg,overlay:host,accent:'#8FB6F2',invalidate:()=>{accDirty=true;occlusion?.sunReset();sunCascades?.redrawAll();},surfaces:()=>walkSim?.on?[world]:[floorView?.walk?.item?.root],bakedLamp:(names,on)=>bakedLight.lamp(names,on)});}
// the walk simulation (walk-sim.js): the interior of the whole scene takes part, as in the HTML
function playInterior(cam){
  const cfg=window.rtaSceneAPI?.current?.interior;if(!cfg||!scene)return null;
  interiorRT||=newInteriorRT(cfg);interiorRT.setConfig(cfg);interiorRT.begin({camera:cam,metre:1,contains:()=>true});return interiorRT;
}
addEventListener('keydown',e=>{if(floorView?.walk&&interiorRT?.walking&&e.key!=='Escape'&&!e.ctrlKey&&!e.metaKey&&interiorRT.key(e)){e.stopImmediatePropagation();}},true);
function walkUnit(dt){
  if(interiorRT?.walking){interiorRT.update(dt);if(interiorRT.holdsCamera)return;}
  const v=floorView,w=v.walk,fwd=camera.getWorldDirection(new THREE.Vector3()).setY(0);if(fwd.lengthSq()<1e-6)return;fwd.normalize();
  const right=new THREE.Vector3().crossVectors(fwd,camera.up).normalize(),m=new THREE.Vector3();
  if(keys.has('w')||keys.has('arrowup'))m.add(fwd);if(keys.has('s')||keys.has('arrowdown'))m.sub(fwd);if(keys.has('d')||keys.has('arrowright'))m.add(right);if(keys.has('a')||keys.has('arrowleft'))m.sub(right);
  if(!m.lengthSq())return;if(photo&&photo.on)stopPhoto('The camera moved: back to the live view.');
  m.normalize().multiplyScalar(dt*1.6*(keys.has('shift')?1.8:1));const steps=Math.max(1,Math.ceil(m.length()/.08));m.divideScalar(steps);
  const toLocal=v.group.matrixWorld.clone().invert(),knee=new THREE.Vector3(0,w.eye-.5,0).transformDirection(v.group.matrixWorld).multiplyScalar(w.eye-.5);
  const inUnit=p=>insidePolygon(p,w.room.points)&&!(w.room.holes||[]).some(h=>insidePolygon(p,h));let rise=0;
  for(let i=0;i<steps;i++)for(const axis of ['x','z']){
    const step=new THREE.Vector3();step[axis]=m[axis];if(!step.lengthSq())continue;const next=camera.position.clone().add(step),p=next.clone().applyMatrix4(toLocal);
    if(!inUnit([p.x,p.z]))continue;
    // the floor under the next step: none, or more than half a metre up or down, stops it
    let ground=null;if(w.groundAt){ground=w.groundAt(p.x,p.z);if(ground===null||Math.abs(ground+w.eyeW-camera.position.y)>.5*(w.eyeW/1.65)+Math.abs(rise))continue;}
    const dir=step.clone().normalize(),blocked=[camera.position.clone(),camera.position.clone().sub(knee)].some(from=>new THREE.Raycaster(from,dir,0,step.length()+.15).intersectObject(w.item.root,true).some(h=>Math.abs(h.face?h.face.normal.clone().transformDirection(h.object.matrixWorld).y:0)<.7)||interiorRT?.blocks(from,dir,step.length()+.15));
    if(blocked)continue;camera.position.copy(next);if(ground!==null)rise=ground+w.eyeW-camera.position.y;
  }
  // the eyes ease to their height over the floor
  if(rise)camera.position.y+=rise*Math.min(1,dt*10);
}
let walkLook=null;
addEventListener('pointerdown',e=>{if(!floorView?.walk||e.target!==renderer?.domElement||e.button!==0)return;walkLook={x:e.clientX,y:e.clientY};renderer.domElement.setPointerCapture?.(e.pointerId);e.stopPropagation();},true);
addEventListener('pointermove',e=>{if(!floorView?.walk||!walkLook)return;const a=new THREE.Euler().setFromQuaternion(camera.quaternion,'YXZ');a.y-=(e.clientX-walkLook.x)*.003;a.x=THREE.MathUtils.clamp(a.x-(e.clientY-walkLook.y)*.003,-1.4,1.4);a.z=0;camera.quaternion.setFromEuler(a);walkLook={x:e.clientX,y:e.clientY};},true);
addEventListener('pointerup',()=>{walkLook=null;},true);
addEventListener('keydown',e=>{if(e.key==='Escape'&&floorView?.walk&&!e.target.closest?.('dialog')){e.preventDefault();leaveUnit();}});
// The info card of the 3D tab: the building's survey when a building is clicked, a unit's when a unit
// of the shown floor is clicked (the same rows as the HTML export).
function infoCard(){
  let card=document.getElementById('infoCard3d');if(card)return card;
  card=document.createElement('aside');card.id='infoCard3d';card.setAttribute('aria-live','polite');card.hidden=true;
  card.innerHTML='<header><h3></h3><button type="button" aria-label="Close the info card">×</button></header><dl></dl><div class="ic-gallery"></div>';
  const style=document.createElement('style');style.textContent=`#infoCard3d{position:absolute;left:14px;bottom:14px;z-index:20;width:300px;max-width:calc(100% - 28px);max-height:calc(100% - 28px);overflow:auto;padding:14px 16px;border-radius:var(--r-md);border:1px solid var(--line);background:rgba(17,26,46,.94);color:var(--ink);box-shadow:var(--shadow);font:13px/1.45 "IBM Plex Sans",system-ui,sans-serif}
#infoCard3d[hidden]{display:none}#infoCard3d header{display:flex;align-items:center;gap:8px;margin-bottom:8px}#infoCard3d h3{margin:0;flex:1;font-size:14px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#infoCard3d header button{width:28px;height:28px;border-radius:8px;border:1px solid var(--line);background:none;color:var(--muted);cursor:pointer;font-size:16px;line-height:1}
#infoCard3d dl{display:grid;grid-template-columns:auto 1fr;gap:5px 14px;margin:0}#infoCard3d dt{color:var(--muted)}#infoCard3d dd{margin:0;text-align:right;font-weight:500;overflow-wrap:anywhere}#infoCard3d a{color:var(--blue-ink)}
#infoCard3d .ic-gallery{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}#infoCard3d .ic-gallery img{width:84px;height:60px;object-fit:cover;border-radius:6px;border:1px solid var(--line)}`;
  document.head.append(style);card.querySelector('button').onclick=hideInfoCard;(host.parentElement||document.body).append(card);
  if(getComputedStyle(card.parentElement).position==='static')card.parentElement.style.position='relative';
  return card;
}
function showInfoCard(title,rows,gallery=[]){
  const card=infoCard();card.querySelector('h3').textContent=title;const dl=card.querySelector('dl');dl.replaceChildren();
  for(const r of rows){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=r.label;if(r.link){const a=document.createElement('a');a.href=r.link;a.target='_blank';a.rel='noopener noreferrer';a.textContent=r.value;dd.append(a);}else dd.textContent=String(r.value);dl.append(dt,dd);}
  const g=card.querySelector('.ic-gallery');g.replaceChildren(...gallery.slice(0,20).map((id,i)=>{const img=document.createElement('img');img.src='/api/property-images/'+id;img.alt=title+' · image '+(i+1);return img;}));
  card.hidden=false;
}
function hideInfoCard(){const card=document.getElementById('infoCard3d');if(card)card.hidden=true;}
function showBuildingCard(info){
  if((info?.scene_role!=='building'&&info?.kind!=='building')||info?.object_group==='surrounding'){hideInfoCard();return;}
  const props=info.properties||{},floors=(props.floors||[]).filter(f=>f.kind!=='roof').length;
  showInfoCard(props.name||info.name||'Building',buildingInfoRows(props,{floors,units:props.units||[]}));
}
window.viewBuildingFloor=async(layerId,number)=>{
  if(floorView?.walk)leaveUnit(false);
  let node=null;world?.traverse(n=>{if(!node&&n.userData?.road_object?.copy_id===layerId)node=n;});
  if(number==null||!node){closeFloorView();return false;}
  const info=node.userData.road_object;
  if(floorView&&floorView.layerId!==layerId)closeFloorView(false);
  if(!floorView){
    const catalog=await (await fetch('/api/objects/'+info.object_id+'/floors')).json();
    if(!catalog.available||!catalog.floors?.length)throw new Error(catalog.reason||'This building has no floors.');
    const group=new THREE.Group();group.name='Building floors';group.matrixAutoUpdate=false;
    const items=[];for(const f of catalog.floors){const gltf=await new GLTFLoader().loadAsync(f.url);gltf.scene.userData.floor=f;group.add(gltf.scene);items.push({...f,root:gltf.scene});}
    node.updateWorldMatrix(true,false);group.matrix.copy(node.matrixWorld);group.updateMatrixWorld(true);scene.add(group);
    floorView={layerId,node,group,items,wasVisible:node.visible,saved:{position:camera.position.clone(),target:controls.target.clone()}};
  }
  const v=floorView,item=v.items.find(i=>i.number===number);if(!item)throw new Error('Floor '+number+' not found.');v.floor=item;hideInfoCard();
  v.node.visible=false;renderer.localClippingEnabled=true;
  const clip=item.kind!=='roof',at=y=>new THREE.Vector3(0,y,0).applyMatrix4(v.group.matrixWorld).y,plane=new THREE.Plane(new THREE.Vector3(0,-1,0),at(item.elevation_m+item.height_m-FLOOR_CUT));
  for(const i of v.items){i.root.visible=i.elevation_m<=item.elevation_m;i.root.traverse(n=>{for(const m of [].concat(n.material||[])){m.clippingPlanes=clip&&i===item?[plane]:null;m.needsUpdate=true;}});}
  floorUnits(v,item);bakeFloorView(v);
  const box=new THREE.Box3().setFromObject(item.root),c=box.getCenter(new THREE.Vector3()),size=box.getSize(new THREE.Vector3()),r=Math.max(6,Math.max(size.x,size.z)/Math.tan(THREE.MathUtils.degToRad(camera.fov)/2)*.62);
  await flyCamera(new THREE.Vector3(c.x+r*.03,c.y+r,c.z+r*.08),c);
  return true;
};
window.sceneObjectRoot=oid=>{let root=null;world?.traverse(n=>{if(!root&&n.userData?.road_object?.object_id===oid)root=n;});return root;};
window.applySceneMaterialValues=change=>{if(!world)return false;const changed=applyOriginalMaterialValues(THREE,world,change);if(changed){reflectionProbeEditor?.refresh();dropBakes();}return changed>0;};
const loadingSceneLayers=new Set();
// Make unique (imported-scene-editor.js): the layer's live meshes stop sharing geometry and materials
// with the layers they were copied from, and point at the layer's own object
window.makeSceneLayerUnique=(lid,objectId,object)=>{
 for(const doc of [importedScene,roadObjects?.doc]){
  for(const arr of [doc?.items,doc?.layers]){const l=(arr||[]).find(x=>x.id===lid);if(l){l.object_id=objectId;if(object&&arr===doc.layers)l.object=object;delete l.instance_of;delete l.is_instance;}}
 }
 let n=0;
 for(const r of [world,roadObjects?.root].filter(Boolean))r.traverse(node=>{
  const ro=node.userData?.road_object;
  if(ro?.copy_id!==lid)return;
  ro.object_id=objectId;
  node.traverse(m=>{
   if(!m.isMesh)return;
   if(m.geometry)m.geometry=m.geometry.clone();
   if(m.material)m.material=Array.isArray(m.material)?m.material.map(x=>x.clone()):m.material.clone();
  });
  n++;
 });
 if(n){accDirty=true;window.highlightSceneLayers?.(importedSceneUI?.selectedIds||[]);}
 return n;
};
// Cast shadow (right-click on selected objects, layer cast_shadow false): the layer's meshes are left out of the
// shadow pictures (they still receive shadows); turned back on, each mesh gets back what it had. Checked again
// at rest every 30 frames, so meshes made anew (a reload, an edit) follow. The HTML export copies the flags.
function applyLayerShadows(doc=activeSceneDoc()){
 const off=new Set((doc?.layers||[]).filter(l=>l.cast_shadow===false).map(l=>l.id));
 if(!off.size&&!noCastCount)return 0;
 let changed=0,restored=0;
 for(const root of new Set([world,roadObjects?.root].filter(Boolean)))root.traverse(o=>{
  const id=o.userData?.road_object?.copy_id;if(id==null)return;
  const no=off.has(id);
  o.traverse(m=>{
   if(!m.isMesh)return;
   if(no&&!noCastWas.has(m)){noCastWas.set(m,m.castShadow);m.castShadow=false;noCastCount++;changed++;}
   else if(!no&&noCastWas.has(m)){m.castShadow=noCastWas.get(m);noCastWas.delete(m);noCastCount--;changed++;restored++;}
  });
 });
 if(changed){if(restored&&world)flatGroundCastsNoShadow(THREE,world);occlusion?.sunReset();sunCascades?.redrawAll();accDirty=true;}
 return changed;
}
window.applySceneLayerShadows=doc=>applyLayerShadows(doc||activeSceneDoc());
window.applySceneLayerPatch=async(layer,basePose=null,opts={})=>{
 if(!world||!layer)return false;
 let targetRoot=roadShown()?roadObjects.root:world;
 if(roadShown()&&!targetRoot&&layer.visible){
  targetRoot=new THREE.Group();targetRoot.name='Road objects';roadObjects.root=targetRoot;attachRoadObjects();
 }
 if(!targetRoot)return false;
 const syncCachedDoc=doc=>{
  if(!doc)return;
  const item=doc.items?.find(i=>i.id===layer.id);if(item)Object.assign(item,{name:layer.name,role:layer.role,object_group:layer.object_group||'',visible:layer.visible,position:[...layer.position],rotation_deg:layer.rotation_deg,rotation_x_deg:Number(layer.rotation_x_deg)||0,rotation_z_deg:Number(layer.rotation_z_deg)||0,scale:layer.scale,mirror_x:!!layer.mirror_x,mirror_z:!!layer.mirror_z,material_override:layer.material_override});
  const lyr=doc.layers?.find(l=>l.id===layer.id);if(lyr)Object.assign(lyr,layer);
 };
 syncCachedDoc(importedScene);syncCachedDoc(roadObjects.doc);
 const res=applySceneLayerLivePatch(targetRoot,layer,basePose);
 if(res.found>0){
  // the shadows follow at once (while a gizmo drags it too), not only after the move is saved
  accDirty=true;occlusion?.sunReset();sunCascades?.redrawAll();
  if(!opts?.visibilityOnly){reflectionProbeEditor?.refresh?.();dropBakes();}
  return true;
 }
 if(layer.visible&&layer.object_id&&!loadingSceneLayers.has(layer.id)){
  loadingSceneLayers.add(layer.id);
  try{
   let wrapper=null;
   if(opts?.sourceLayerId){
    let srcWrap=null;
    targetRoot.traverse(o=>{if(!srcWrap&&o.userData?.road_object?.copy_id===opts.sourceLayerId)srcWrap=o;});
    if(srcWrap){
     wrapper=srcWrap.clone(true);
     if(!opts.instance){
      wrapper.traverse(m=>{if(m.isMesh&&m.material){m.material=Array.isArray(m.material)?m.material.map(x=>x.clone()):m.material.clone();}});
     }
    }
   }
   const fresh=!wrapper;
   if(!wrapper){
    const gltf=await new GLTFLoader().loadAsync('/api/objects/'+layer.object_id+'/materials/model?revision='+Date.now());
    await loadRelief(gltf);
    wrapper=new THREE.Group();
    const q0=sceneLayerQuat(layer),k0=Number(layer.scale)||1;
    const sx0=layer.mirror_x?-k0:k0,sz0=layer.mirror_z?-k0:k0;
    gltf.scene.position.fromArray(layer.position||[0,0,0]);
    gltf.scene.quaternion.copy(q0);
    gltf.scene.scale.set(sx0,k0,sz0);
    wrapper.add(gltf.scene);
   }
   wrapper.name=layer.name||'Scene object';
   const q=sceneLayerQuat(layer),k=Number(layer.scale)||1;
   const sx=layer.mirror_x?-k:k,sz=layer.mirror_z?-k:k;
   wrapper.userData.road_object={
    id:layer.object_id+':'+layer.id,object_id:layer.object_id,copy_id:layer.id,name:layer.name,
    kind:layer.role==='building'?'building':'object',scene_role:layer.role,object_group:layer.object_group||'',
    format:layer.object?.format||'glb',properties:layer.object?.properties||{},
    floor_scale:[sx,k,sz],floor_origin:[0,0,0],
    floor_pose:{position:[...(layer.position||[0,0,0])],quaternion:[q.x,q.y,q.z,q.w]}
   };
   if(layer.object?.properties?.collider)wrapper.userData.rta_collider=normalizeCollider(layer.object.properties.collider);
   if(importedScene)markImportedSceneRoot(wrapper);
   prepare(wrapper);
   wrapper.updateMatrix();
   wrapper.userData._baseLocalMatrix=wrapper.matrix.clone();
   wrapper.userData._basePose={position:[...(layer.position||[0,0,0])],rotation_deg:Number(layer.rotation_deg)||0,rotation_x_deg:Number(layer.rotation_x_deg)||0,rotation_z_deg:Number(layer.rotation_z_deg)||0,scale:k,mirror_x:!!layer.mirror_x,mirror_z:!!layer.mirror_z};
   targetRoot.add(wrapper);applyLayerShadows();
   const latest=(importedScene?.layers||roadObjects.doc?.layers||[]).find(l=>l.id===layer.id)||layer;
   const editRev=(latest.object||layer.object)?.geometry_edits;
   if(fresh&&editRev)applyEdits(wrapper,await fetchEdits(layer.object_id,editRev));   // mesh edits saved from the Object editor
   applySceneLayerLivePatch(targetRoot,latest);
   accDirty=true;
   if(!opts?.visibilityOnly){reflectionProbeEditor?.refresh?.();dropBakes();}
   return true;
  }catch{return false;}
  finally{loadingSceneLayers.delete(layer.id);}
 }
 return false;
};
window.applySceneLayersVisibilityFast=(layerVisMap=null,folObjVisMap=null,opts={})=>{
 const missing=[];
 const targetRoot=roadShown()?roadObjects.root:world;
 if(targetRoot&&layerVisMap&&layerVisMap.size){
  const res=setSceneLayersVisibleFast(targetRoot,layerVisMap);
  for(const [id,vis] of layerVisMap){
   if(vis&&!res.matchedIds?.has(id))missing.push(id);
  }
  const syncDoc=doc=>{
   if(!doc)return;
   for(const arr of [doc.items,doc.layers]){
    if(!Array.isArray(arr))continue;
    for(const it of arr){if(layerVisMap.has(it.id))it.visible=!!layerVisMap.get(it.id);}
   }
  };
  syncDoc(importedScene);syncDoc(roadObjects.doc);
 }
 if(opts&&opts.allFoliage!==undefined){
  plants?.setAllVisibility?.(!!opts.allFoliage);
 }
 if(folObjVisMap&&folObjVisMap.size){
  for(const [oid,vis] of folObjVisMap){
   plants?.setObjectVisibility?.(oid,!!vis);
  }
 }
 accDirty=true;
 return missing;
};
window.focus3DCameraView=(view='top',targetIds=null)=>{
 if(!world||!camera||!controls)return false;
 const v=String(view||'top').toLowerCase();
 const box=new THREE.Box3();
 const expandByIds=ids=>{
  const idSet=new Set((ids||[]).map(String));
  if(!idSet.size)return;
  const hiddenMatches=[];
  const scanRoot=root=>{
   if(!root)return;
   root.traverse(n=>{
    const ro=n.userData?.road_object;
    if(!ro)return;
    const cid=ro.copy_id!=null?String(ro.copy_id):'';
    const oid=ro.object_id!=null?String(ro.object_id):'';
    if((cid&&idSet.has(cid))||(oid&&idSet.has(oid))){
     if(n.visible)box.expandByObject(n);
     else hiddenMatches.push(n);
    }
   });
  };
  scanRoot(world);
  if(roadObjects?.root&&roadObjects.root!==world&&!world.getObjectById(roadObjects.root.id)){
   scanRoot(roadObjects.root);
  }
  // If matched object(s) are currently hidden, still expand their bounds so search/find can locate them.
  if(box.isEmpty()&&hiddenMatches.length){
   for(const n of hiddenMatches)box.expandByObject(n);
  }
  if(plants?.fields){
   for(const id of idSet){
    if(!id.startsWith('foliage:'))continue;
    const fid=id.slice(8);
    const grp=(importedScene?.foliage||[]).find(g=>g.id===fid);
    const ent=grp&&plants.fieldByObjectId?.(grp.object_id);
    const fb=ent&&plants.fieldWorldBounds?.(ent);
    if(fb&&!fb.isEmpty())box.union(fb);
   }
  }
 };
 if(v==='selected'){
  const sel=importedSceneUI?.selectedIds?.length?importedSceneUI.selectedIds:(importedSceneUI?.selected?[importedSceneUI.selected]:[]);
  expandByIds(sel);
 }else if(Array.isArray(targetIds)&&targetIds.length){
  expandByIds(targetIds);
 }else if(v!=='all'){
  // No selection: focus closely on Main Building first, then any non-surrounding building, then full world.
  const mainNodes=[],bldgNodes=[];
  world.traverse(n=>{
   const ro=n.userData?.road_object;
   if(!ro||!n.visible)return;
   const grp=String(ro.object_group||'').toLowerCase();
   const role=String(ro.scene_role||ro.kind||'').toLowerCase();
   if(grp==='main_building'||grp==='main building')mainNodes.push(n);
   else if(role==='building'&&grp!=='surrounding')bldgNodes.push(n);
  });
  const pick=mainNodes.length?mainNodes:bldgNodes;
  for(const n of pick)box.expandByObject(n);
 }
 if(box.isEmpty())box.setFromObject(world);
 if(box.isEmpty())return false;
 const c=box.getCenter(new THREE.Vector3());
 const sz=box.getSize(new THREE.Vector3());
 const fovRad=THREE.MathUtils.degToRad(camera.fov||45);
 if(v==='zoom'){
  window.setViewportProjectionMode?.(false,{matchDistance:false});
  const sphere=box.getBoundingSphere(new THREE.Sphere());
  const radius=Math.max(0.85,sphere.radius||Math.max(sz.x,sz.y,sz.z)*0.5);
  const aspect=Math.max(0.6,camera.aspect||1.5);
  const halfFov=Math.min(fovRad*0.5,Math.atan(Math.tan(fovRad*0.5)*aspect));
  const zoomDist=Math.max(2.6,(radius/Math.sin(Math.max(0.15,halfFov)))*1.18);
  // Keep a pleasant 3/4 view angle from the current camera azimuth (or default front-right 3/4)
  let dx=camera.position.x-c.x,dz=camera.position.z-c.z;
  const horiz=Math.hypot(dx,dz);
  if(horiz>0.01){dx/=horiz;dz/=horiz;}
  else{dx=0.64;dz=0.77;}
  const elev=0.46; // ~27 deg elevation so object is framed clearly
  const hScale=Math.cos(Math.asin(elev));
  const pos=new THREE.Vector3(c.x+dx*zoomDist*hScale,c.y+Math.max(sz.y*0.25,zoomDist*elev),c.z+dz*zoomDist*hScale);
  flyCamera(pos,c,540);
  return true;
 }
 const span=Math.max(sz.x,sz.y,sz.z,6);
 const fitDist=Math.max(8,(span*0.62)/Math.tan(fovRad*0.5));
 if(v==='top'||v==='left'||v==='right'||v==='front'||v==='back'){
  const asp=Math.max(0.2,camera.aspect||1.5);
  let halfH;
  if(v==='top'){
   halfH=Math.max(2,sz.z*0.65,(sz.x*0.65)/asp);
  }else if(v==='left'||v==='right'){
   halfH=Math.max(2,sz.y*0.65,(sz.z*0.65)/asp);
  }else{
   halfH=Math.max(2,sz.y*0.65,(sz.x*0.65)/asp);
  }
  const dist=Math.max(12,Math.min(2000,halfH/Math.tan(fovRad*0.5)+span*0.5));
  const dir=v==='top'?new THREE.Vector3(0,1,1e-4).normalize()
   :v==='left'?new THREE.Vector3(-1,0,0)
   :v==='right'?new THREE.Vector3(1,0,0)
   :v==='back'?new THREE.Vector3(0,0,-1)
   :new THREE.Vector3(0,0,1);
  camera.position.copy(c).addScaledVector(dir,dist);
  controls.target.copy(c);
  camera.lookAt(c);
  window.setViewportProjectionMode?.(true,{halfHeight:halfH});
  controls.update();
  const sel=document.querySelector('#rsViewportHud [data-vp-view]');
  if(sel&&[...sel.options].some(o=>o.value===v))sel.value=v;
  return true;
 }
 window.setViewportProjectionMode?.(false,{matchDistance:false});
 const sel=document.querySelector('#rsViewportHud [data-vp-view]');
 if(sel&&sel.value!=='perspective')sel.value='perspective';
 let pos;
 if(v==='all'){
  pos=new THREE.Vector3(c.x+fitDist*0.75,c.y+Math.max(fitDist*0.75,30),c.z+fitDist*0.95);
 }else{
  // 'main' / 'selected' hero 3/4 view
  pos=new THREE.Vector3(c.x+fitDist*0.72,c.y+Math.max(sz.y*0.42,fitDist*0.52),c.z+fitDist*0.86);
 }
 flyCamera(pos,c,620);
 return true;
};
window.set3DViewportQuality=(level='medium')=>{
 const q=String(level||'medium').toLowerCase();
 const mode=q==='low'?'low':(q==='max'||q==='high'||q==='maximum'?'max':'medium');
 const dpr=window.devicePixelRatio||1;
 const ratio=mode==='low'?0.75:(mode==='max'?Math.min(dpr,2.0):1.0);
 if(mode==='low'){
  VIEW.sharp=false;
  LIGHT.mirror=false;
  LIGHT.relief=0;
  if(sun)sun.castShadow=false;
  if(renderer){renderer.shadowMap.enabled=false;}
  if(dof)dof.enabled=false;
  if(gtao)gtao.enabled=false;
 }else if(mode==='medium'){
  VIEW.sharp=true;
  LIGHT.mirror=true;
  LIGHT.relief=0.6;
  if(sun&&!sun.userData.sunCascades)sun.castShadow=true;   // with cascades the sun casts none of its own (its slot would shift theirs)
  if(renderer){renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;renderer.shadowMap.needsUpdate=true;}
  if(dof)dof.enabled=!!DOF.on;
  if(gtao)gtao.enabled=!!DOF.on;
 }else{
  VIEW.sharp=true;
  LIGHT.mirror=true;
  LIGHT.relief=1.0;
  if(sun&&!sun.userData.sunCascades)sun.castShadow=true;   // with cascades the sun casts none of its own (its slot would shift theirs)
  if(renderer){renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;renderer.shadowMap.needsUpdate=true;}
  if(dof)dof.enabled=!!DOF.on;
  if(gtao)gtao.enabled=!!DOF.on;
 }
 if(renderer&&host){
  const w=host.clientWidth||1,h=host.clientHeight||1;
  renderer.setPixelRatio(ratio);
  renderer.setSize(w,h);
  composer?.setPixelRatio?.(ratio);
  composer?.setSize?.(w,h);
 }
 const sharpEl=$('#viewSharp');if(sharpEl)sharpEl.checked=VIEW.sharp!==false;
 const mirEl=$('#liveMirror');if(mirEl)mirEl.checked=!!LIGHT.mirror;
 const relEl=$('#reliefAmt'),relVal=$('#reliefAmtVal');
 if(relEl){relEl.value=String(Math.round(LIGHT.relief*100));}
 if(relVal){relVal.textContent=Math.round(LIGHT.relief*100)+'%';}
 try{localStorage.setItem('rta.view3d.view',JSON.stringify(VIEW));}catch{}
 saveLight?.();
 sunCascades?.refresh?.();
 accDirty=true;
 window.__rta3DQuality=mode;
 return {level:mode,pixelRatio:ratio,shadows:!!renderer?.shadowMap?.enabled,sharp:!!VIEW.sharp,relief:LIGHT.relief};
};
window.trigger3DUpdateView=async()=>{
 const btn=$('#btnScene3dUpdate');
 if(btn&&!btn.disabled){btn.click();return 'Triggered Update 3D View.';}
 if(importedScene?.id&&importedSceneUI?.refresh){await importedSceneUI.refresh();return 'Refreshed imported 3D scene view.';}
 resize();accDirty=true;
 return 'Refreshed 3D viewport.';
};
window.applySceneMaterialFromObject=async({objectId,slot,originalKey,all=false})=>{
 if(!world||!objectId)return false;
 const targetRoot=roadShown()?roadObjects.root:world;
 if(!targetRoot)return false;
 try{
  const gltf=await new GLTFLoader().loadAsync('/api/objects/'+objectId+'/materials/model?revision='+Date.now());
  await loadRelief(gltf);
  prepare(gltf.scene);
  let sharedMat=null;
  gltf.scene.traverse(n=>{
   if(sharedMat||!n.isMesh)return;
   const mats=[].concat(n.material||[]);
   for(const m of mats){
    const matchSlot=slot!==undefined&&(m.userData?.preview_slot??n.geometry?.userData?.material_slot)===slot;
    const matchKey=originalKey&&m.userData?.original_material?.key===originalKey;
    if(matchSlot||matchKey){sharedMat=m;break;}
   }
  });
  if(!sharedMat)return false;
  if(originalKey){
   sharedMat.userData={...sharedMat.userData,original_material:{...(sharedMat.userData?.original_material||{}),key:originalKey}};
  }
  let replaced=0;
  function visit(node,owner){
   owner=node.userData?.road_object?.object_id||owner;
   if(node.isMesh&&(owner===objectId||(all&&originalKey))){
    const wasArray=Array.isArray(node.material);
    const list=[].concat(node.material||[]);
    let touched=false;
    const next=list.map(src=>{
     const keyMatch=originalKey&&(src.userData?.original_material?.key===originalKey||src.uuid===originalKey);
     const slotMatch=owner===objectId&&slot!==undefined&&(src.userData?.preview_slot??node.geometry?.userData?.material_slot)===slot;
     if(all?keyMatch||slotMatch:slotMatch||keyMatch){
      touched=true;replaced++;return sharedMat;
     }
     return src;
    });
    if(touched)node.material=wasArray?next:next[0];
   }
   for(const ch of node.children||[])visit(ch,owner);
  }
  visit(targetRoot,null);
  if(replaced){
   reflectionProbeEditor?.refresh?.();dropBakes();applyBake();
   return true;
  }
  return false;
 }catch{return false;}
};
window.reloadSceneObject=async oid=>{
 if(!world||!importedScene||busy)return false;
 const wrappers=[];world.traverse(n=>{if(n.userData.road_object?.object_id===oid)wrappers.push(n);});
 if(!wrappers.length)return false;
 const gltf=await new GLTFLoader().loadAsync('/api/objects/'+oid+'/materials/model?revision='+Date.now());await loadRelief(gltf);
 const old=new THREE.Group();
 wrappers.forEach((w,i)=>{
  const info=w.userData.road_object,pose=info.floor_pose,copy=i?gltf.scene.clone(true):gltf.scene;
  if(pose){
   w.position.set(0,0,0);w.quaternion.identity();w.scale.set(1,1,1);w.updateMatrix();
   w.userData._baseLocalMatrix=w.matrix.clone();
   const qy=pose.quaternion?.[1]||0,qw=pose.quaternion?.[3]??1;
   w.userData._basePose={position:[...pose.position],rotation_deg:Math.atan2(2*qy*qw,1-2*qy*qy)*180/Math.PI,scale:(info.floor_scale||[1])[0]||1};
   copy.position.fromArray(pose.position);copy.quaternion.fromArray(pose.quaternion);copy.scale.fromArray(info.floor_scale||[1,1,1]);
  }
  for(const child of [...w.children]){w.remove(child);old.add(child);}
  w.add(copy);prepare(w);
  const lyr=importedScene?.layers?.find(l=>l.id===info.copy_id);
  if(lyr)applySceneLayerMaterialOverrides(w,[lyr]);
 });
 await applySceneEdits(world,(importedScene?.layers||[]).filter(l=>l.object_id===oid));   // mesh edits saved from the Object editor
 disposeAreaModel(old);dropBakes();applyBake();return true;
};
// after the Object editor saved mesh edits of an object: every copy of it in the scene shows them
window.applySceneGeometryEdits=async(oid,revision)=>{
 const layers=(importedScene?.layers||[]).filter(l=>l.object_id===oid&&l.object);
 for(const l of layers)l.object.geometry_edits=revision;
 if(!world||!layers.length)return 0;
 const changed=await applySceneEdits(world,layers);
 if(changed){accDirty=true;dropBakes();applyBake();}
 return changed;
};
window.__rtaActiveSceneDoc=()=>activeSceneDoc();
const _dynRuntimeRegistry=new Map();
window.getSceneObjectLiveRoot=(objectId,copyId=null)=>{
 const roots=[world,roadObjects?.root].filter(Boolean);
 for(const r of roots){
  let found=null;
  r.traverse(n=>{
   if(found)return;
   const ro=n.userData?.road_object;
   if(!ro)return;
   if(copyId&&ro.copy_id===copyId)found=n;
   else if(objectId&&ro.object_id===objectId)found=n;
  });
  if(found)return found;
 }
 return null;
};
window.applyDynamicCreationToSceneObject=async(objectId,dynamicConfig,copyId=null)=>{
 if(!dynamicConfig?.atlasDataUrl||!Array.isArray(dynamicConfig.uvNodes))return false;
 if(objectId&&_dynRuntimeRegistry.has(objectId)){
  const prev=_dynRuntimeRegistry.get(objectId);
  try{prev?.material?.userData?.__rtaDynamicLut?.dispose?.();}catch{}
  try{prev?.material?.dispose?.();}catch{}
  try{prev?.atlasTex?.dispose?.();}catch{}
  if(prev?.baseCanvas){prev.baseCanvas.width=1;prev.baseCanvas.height=1;}
  if(prev?.liveCanvas){prev.liveCanvas.width=1;prev.liveCanvas.height=1;}
  _dynRuntimeRegistry.delete(objectId);
 }
 const img=await new Promise((res,rej)=>{const im=new Image();im.crossOrigin='anonymous';im.onload=()=>res(im);im.onerror=rej;im.src=dynamicConfig.atlasDataUrl;});
 const baseCanvas=document.createElement('canvas');baseCanvas.width=img.naturalWidth||img.width||2048;baseCanvas.height=img.naturalHeight||img.height||2048;
 baseCanvas.getContext('2d').drawImage(img,0,0,baseCanvas.width,baseCanvas.height);
 const liveCanvas=document.createElement('canvas');liveCanvas.width=baseCanvas.width;liveCanvas.height=baseCanvas.height;
 liveCanvas.getContext('2d').drawImage(baseCanvas,0,0);
 const atlasTex=new THREE.CanvasTexture(liveCanvas);
 atlasTex.colorSpace=THREE.SRGBColorSpace;atlasTex.wrapS=THREE.ClampToEdgeWrapping;atlasTex.wrapT=THREE.ClampToEdgeWrapping;atlasTex.anisotropy=4;atlasTex.needsUpdate=true;
 const singleMat=createDynamicModularMaterial(THREE,atlasTex,dynamicConfig.uvNodes,{resolution:dynamicConfig.resolution||baseCanvas.width});
 await compositeCustomMapsOntoAtlas(baseCanvas,liveCanvas,atlasTex,dynamicConfig.uvNodes);
 updateDynamicMaterialLut(THREE,singleMat,dynamicConfig.uvNodes);
 const targets=[];
 for(const root of new Set([world,roadObjects?.root].filter(Boolean))){
  root.traverse(n=>{
   const ro=n.userData?.road_object;
   if(!ro)return;
   if((copyId&&ro.copy_id===copyId)||(objectId&&ro.object_id===objectId))targets.push(n);
  });
 }
 for(const t of targets){
  if(!t.userData.__rtaDynamicRemapped){
   remapObjectUVsToAtlas(THREE,t,dynamicConfig.uvNodes);
   t.userData.__rtaDynamicRemapped=true;
  }
  applySingleMaterialToRoot(t,singleMat);
 }
 if(objectId)_dynRuntimeRegistry.set(objectId,{material:singleMat,atlasTex,baseCanvas,liveCanvas,config:dynamicConfig});
 for(const doc of [importedScene,roadObjects?.doc].filter(Boolean)){
  for(const l of doc.layers||[]){
   const lid=l.object_id||l.object?.id;
   if(lid===objectId||(copyId&&l.id===copyId)){
    l.object=l.object||{id:lid,name:l.name,properties:{}};
    l.object.properties={...(l.object.properties||{}),dynamic_creation:dynamicConfig};
   }
  }
 }
 if(targets.length){reflectionProbeEditor?.refresh?.();dropBakes();applyBake();}
 return targets.length>0;
};
window.updateDynamicCreationUniforms=async(objectId,uvNodes)=>{
 const rec=_dynRuntimeRegistry.get(objectId);
 if(!rec||!Array.isArray(uvNodes))return false;
 await compositeCustomMapsOntoAtlas(rec.baseCanvas,rec.liveCanvas,rec.atlasTex,uvNodes);
 updateDynamicMaterialLut(THREE,rec.material,uvNodes);
 return true;
};
window.syncSceneObjectCollider=(objectId,collider)=>{
 const cleanCol=normalizeCollider(collider);
 let count=0;
 for(const root of new Set([world,roadObjects?.root].filter(Boolean))){
  count+=propagateColliderToArrays(root,objectId,cleanCol);
 }
 for(const doc of [importedScene,roadObjects?.doc].filter(Boolean)){
  for(const l of doc.layers||[]){
   const lid=l.object_id||l.object?.id;
   if(lid===objectId||l.instance_of===objectId){
    l.object=l.object||{};
    l.object.properties={...(l.object.properties||{}),collider:{...cleanCol}};
    if(l.properties)l.properties.collider={...cleanCol};
    count++;
   }
  }
  for(const it of doc.items||[]){
   if(it.object_id===objectId||it.id===objectId){
    it.properties={...(it.properties||{}),collider:{...cleanCol}};
   }
  }
 }
 return count;
};
function ensureVfxRuntime(){
 if(!scene)return null;
 if(!vfxRuntime)vfxRuntime=new VfxSceneRuntime(THREE,scene);
 return vfxRuntime;
}
window.rtaSyncObjectSimulation=(objId,root,simData)=>{
 const rt=ensureVfxRuntime();
 if(!rt||!simData)return;
 const id=String(objId||root?.name||('sim_'+Date.now()));
 // Clear previous emitters/controllers for this object
 for(const k of [...rt.emitters.keys()]){if(k===id||k.startsWith(id+'::'))rt.removeEmitter(k);}
 rt.detachAttributeSim(id);
 if(simData.enabled===false)return;
 const pos=root?.position?[root.position.x,root.position.y,root.position.z]:[0,0,0];
 const scl=root?.scale?[root.scale.x,root.scale.y,root.scale.z]:[1,1,1];
 if(simData.kind==='vfx'){
  for(const em of (simData.emitters||[])){
   if(em.enabled===false)continue;
   rt.addEmitter(`${id}::${em.id||em.presetId}`,em.presetId,em.params||{},{
    type:simData.parentType||'object',
    shape:simData.shape||'rectangle',
    position:pos,scale:scl,
    radius:simData.radius,width:simData.width,depth:simData.depth,height:simData.height,polygon:simData.polygon,
   });
  }
 }else if(simData.kind==='attributes'&&root){
  rt.attachAttributeSim(id,root,{
   subdivLevel:simData.subdivLevel||0,
   effects:simData.effects||[],
   bakeConfig:simData.bakeConfig||{durationSec:5,fps:30,playbackMode:'loop'},
   isBaked:!!simData.isBaked,
  });
 }
};
window.rtaImportSimulatedObjectTo3D=async(sysObj)=>{
 document.querySelector('[data-tab="view3d"]')?.click();
 if(!renderer&&!init())throw new Error('3D rendering is unavailable.');
 const rt=ensureVfxRuntime();
 const id=sysObj.id||('sysobj_'+Date.now().toString(36));
 let objRoot=null;
 if(sysObj.meshUrl){
  const gltf=await new GLTFLoader().loadAsync(sysObj.meshUrl);
  objRoot=gltf.scene;
 }else if(sysObj.meshBase64){
  const bin=atob(sysObj.meshBase64);
  const arr=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++)arr[i]=bin.charCodeAt(i);
  const blobUrl=URL.createObjectURL(new Blob([arr],{type:'model/gltf-binary'}));
  try{const gltf=await new GLTFLoader().loadAsync(blobUrl);objRoot=gltf.scene;}finally{URL.revokeObjectURL(blobUrl);}
 }else if(sysObj.primitive){
  objRoot=createPrimitiveObject(THREE,sysObj.primitive);
 }
 if(objRoot){
  const wrap=new THREE.Group();
  wrap.name=sysObj.name||'System Object';
  wrap.add(objRoot);
  const c=sysObj.coords||{};
  if(Array.isArray(c.position))wrap.position.set(c.position[0]||0,c.position[1]||0,c.position[2]||0);
  if(Array.isArray(c.rotation))wrap.rotation.set(THREE.MathUtils.degToRad(c.rotation[0]||0),THREE.MathUtils.degToRad(c.rotation[1]||0),THREE.MathUtils.degToRad(c.rotation[2]||0));
  if(Array.isArray(c.scale))wrap.scale.set(c.scale[0]||1,c.scale[1]||1,c.scale[2]||1);
  if(sysObj.collider)wrap.userData.rta_collider=normalizeCollider(sysObj.collider);
  if(sysObj.simulation)wrap.userData.rta_simulation=sysObj.simulation;
  wrap.userData.rta_system_object_id=id;
  if(!world){world=new THREE.Group();world.name='Scene';scene.add(world);}
  world.add(wrap);
  if(sysObj.simulation)window.rtaSyncObjectSimulation(id,wrap,sysObj.simulation);
  const box=new THREE.Box3().setFromObject(wrap);
  if(!box.isEmpty())frame(box.getCenter(new THREE.Vector3()),Math.max(4,box.getSize(new THREE.Vector3()).length()*1.1));
  draw();
  note(`Imported "${wrap.name}" into 3D viewport${sysObj.simulation?' with live simulation':''}.`);
  return wrap;
 }else if(sysObj.simulation){
  // Geometrical or Global (Camera-Frustum) VFX layer with no mesh
  window.rtaSyncObjectSimulation(id,null,sysObj.simulation);
  draw();
  note(`Activated "${sysObj.name||'VFX Layer'}" (${sysObj.simulation.parentType||'global'}) in 3D viewport.`);
  return null;
 }
 return null;
};
window.rtaGetVfxExportData=()=>vfxRuntime?vfxRuntime.exportSerializable():{emitters:[],attributes:[]};
window.openImportedSceneById=async(id,layer)=>{document.querySelector('[data-tab="view3d"]').click();await importedSceneUI.open(id,layer);};
window.layoutSurfacesInView=()=>[...layoutSurfaceImports].map(([id,root])=>({id,name:root.name}));
window.frameLayoutSurface=id=>{const root=layoutSurfaceImports.get(id);if(root){document.querySelector('[data-tab="view3d"]').click();const b=new THREE.Box3().setFromObject(root);frame(b.getCenter(new THREE.Vector3()),Math.max(3,b.getSize(new THREE.Vector3()).length()/2));}};
window.removeLayoutSurface=id=>{const root=layoutSurfaceImports.get(id);if(root){root.removeFromParent();layoutSurfaceImports.delete(id);disposeAreaModel(root);linkedChanged();window.dispatchEvent(new Event('layout-surfaces-changed'));}};
window.addLayoutSurfaceToCurrentScene=async(item,position)=>{
 if(busy)throw new Error('Wait for the current 3D operation to finish.');
 document.querySelector('[data-tab="view3d"]').click();if(!renderer&&!init())throw new Error('3D rendering is unavailable. The generated surface is saved; open it in a WebGL-enabled browser.');
 busy=true;try{
  let root=layoutSurfaceImports.get(item.id);
  if(!root){const gltf=await new GLTFLoader().loadAsync(item.url);await loadRelief(gltf,{layoutSurface:true});root=new THREE.Group();root.name=item.name;root.add(gltf.scene);root.userData.road_object={id:'layout:'+item.id,object_id:item.object_id,name:item.name,kind:'object',format:'glb',scene_role:'layout'};prepare(root);layoutSurfaceImports.set(item.id,root);}
  if(!world){world=new THREE.Group();world.name='Layout surface scene';scene.add(world);restoreHTMLImports();}
  root.position.fromArray(position);
  if(item.preserve_source&&importedScene)root.position.sub(new THREE.Vector3().fromArray(importedSceneUI.current?.origin||[0,0,0]));
  world.add(root);linkedChanged();window.frameLayoutSurface(item.id);linkedStudio.refreshObjects();
  $('#btnScene3dUpdate').disabled=false;$('#btnExportWeb').disabled=false;$('#btnPhoto').disabled=false;$('#btnSaveImg').disabled=false;$('#btnBake').disabled=false;
  window.dispatchEvent(new Event('layout-surfaces-changed'));note('Layout surface added and framed. Existing scene objects are unchanged. Save HTML to keep the combined scene.');
 }finally{busy=false;}
};

// #pane-view3d uses .tabpane { display: contents }, whose offsetParent is always null;
// check #view3d (an actual positioned element inside it) instead.
const is3DTabActive=()=>{const p=document.querySelector('#pane-view3d'),v=document.querySelector('#view3d');return !!(p&&!p.hidden&&v&&v.offsetParent!==null);};
document.querySelector('#pane-view3d').addEventListener('pointerup',e=>{if(!linkedStudio.active||!world||e.target!==renderer?.domElement||!importedPickStart||e.rtaDecalPick)return;const [x,y]=importedPickStart;if(Math.hypot(e.clientX-x,e.clientY-y)>5)return;const ray=new THREE.Raycaster(),r=renderer.domElement.getBoundingClientRect();ray.setFromCamera({x:(e.clientX-r.left)/r.width*2-1,y:-(e.clientY-r.top)/r.height*2+1},camera);const hit=ray.intersectObject(world,true)[0];if(!hit)return;let n=hit.object,owner=null;while(n&&n!==world){if(n.userData.road_object){owner=n;break;}n=n.parent;}linkedStudio.select(owner||hit.object);});
addEventListener('keydown',e=>{if(!is3DTabActive())return;if(e.key==='Delete'&&linkedStudio.active&&!document.querySelector('dialog[open]')&&!e.target.closest?.('input,textarea,select,[contenteditable]')){e.preventDefault();linkedStudio.removeSelected();}});

const activeSceneDoc=()=>importedScene||(roadShown()?roadObjects.doc:null);
const isNodeVisibleInScene=o=>{for(let cur=o;cur;cur=cur.parent)if(cur.visible===false)return false;return true;};

let selectionHighlightGroup=null;
let outlineMaskScene=null,outlineDotsScene=null,outlineMaskRT=null,outlineQuadScene=null,outlineQuadCam=null,outlineQuadMat=null;
let maskMatActive=null,maskMatPrev=null,originMatActive=null,originMatPrev=null;
const _outlineSize=new THREE.Vector2(),_outlineClearCol=new THREE.Color();

function ensureBlenderOutlinePipeline(){
 if(outlineQuadScene)return;
 outlineMaskScene=new THREE.Scene();
 outlineDotsScene=new THREE.Scene();
 maskMatActive=new THREE.MeshBasicMaterial({color:0xff0000,side:THREE.DoubleSide,depthTest:false,depthWrite:false,toneMapped:false});
 maskMatPrev=new THREE.MeshBasicMaterial({color:0x00ff00,side:THREE.DoubleSide,depthTest:false,depthWrite:false,toneMapped:false});
 originMatActive=new THREE.PointsMaterial({color:0x60a5fa,size:6,sizeAttenuation:false,depthTest:false,depthWrite:false,toneMapped:false});
 originMatPrev=new THREE.PointsMaterial({color:0x1d4ed8,size:5,sizeAttenuation:false,depthTest:false,depthWrite:false,toneMapped:false});
 outlineQuadCam=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
 outlineQuadScene=new THREE.Scene();
 outlineQuadMat=new THREE.ShaderMaterial({
  transparent:true,depthTest:false,depthWrite:false,toneMapped:false,
  uniforms:{tMask:{value:null},uTexel:{value:new THREE.Vector2(1/1024,1/1024)}},
  vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}`,
  fragmentShader:`
   uniform sampler2D tMask;
   uniform vec2 uTexel;
   varying vec2 vUv;
   void main(){
    vec4 c=texture2D(tMask,vUv);
    float aSelf=step(0.5,c.r);
    float pSelf=step(0.5,c.g);
    float aNb=0.0;
    float pNb=0.0;
    for(int dy=-2;dy<=2;dy++){
     for(int dx=-2;dx<=2;dx++){
      if(dx==0&&dy==0)continue;
      if(dx*dx+dy*dy>5)continue;
      vec4 s=texture2D(tMask,vUv+vec2(float(dx),float(dy))*uTexel);
      aNb=max(aNb,step(0.5,s.r));
      pNb=max(pNb,step(0.5,s.g));
     }
    }
    if(aSelf<0.5&&aNb>0.5){gl_FragColor=vec4(0.231,0.510,0.965,1.0);return;}
    if(pSelf<0.5&&aSelf<0.5&&pNb>0.5){gl_FragColor=vec4(0.118,0.227,0.541,0.95);return;}
    discard;
   }`
 });
 outlineQuadScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2,2),outlineQuadMat));
}

// selected decals get the same silhouette as selected objects (Ctrl+A, box select, clicks):
// the mask meshes follow the decal meshes and cut out by the decal picture's alpha
const decalOutlineMats=new Map();
function decalOutlineMat(src,active){
 const map=src?.map||null,key=(map?map.uuid:'none')+(active?'a':'p');
 let mm=decalOutlineMats.get(key);
 if(!mm){
  mm=new THREE.MeshBasicMaterial({color:active?0xff0000:0x00ff00,map,alphaTest:map?Math.max(0.04,src.alphaTest||0):0,side:THREE.DoubleSide,depthTest:false,depthWrite:false,toneMapped:false});
  if(map){mm.onBeforeCompile=sh=>{sh.fragmentShader=sh.fragmentShader.replace('#include <map_fragment>','#ifdef USE_MAP\n diffuseColor.a *= texture2D( map, vMapUv ).a;\n#endif');};mm.customProgramCacheKey=()=>'rta-outline-mask-alpha';}
  decalOutlineMats.set(key,mm);
 }
 return mm;
}
function syncDecalOutline(){
 const ids=decals3D?.getSelectedIds?.()||[];
 const cur=outlineMaskScene?outlineMaskScene.children.filter(c=>c.userData?._decalOutline):[];
 if(!ids.length&&!cur.length)return;
 const want=[];
 if(ids.length&&decals3D?.group){
  const sel=new Set(ids);
  decals3D.group.traverse(m=>{if(m.isMesh&&m.geometry&&sel.has(m.userData?.decalEntryId))want.push(m);});
 }
 const active=ids[ids.length-1];
 if(want.length===cur.length&&want.every((m,i)=>cur[i].userData._outlineSrc===m&&cur[i].userData._decalActive===(m.userData.decalEntryId===active)))return;
 for(const c of cur)outlineMaskScene.remove(c);
 if(!want.length){for(const m of decalOutlineMats.values())m.dispose();decalOutlineMats.clear();return;}
 ensureBlenderOutlinePipeline();
 for(const m of want){
  const isAct=m.userData.decalEntryId===active;
  const om=new THREE.Mesh(m.geometry,decalOutlineMat(Array.isArray(m.material)?m.material[0]:m.material,isAct));
  om.matrixAutoUpdate=false;m.updateWorldMatrix(true,false);om.matrix.copy(m.matrixWorld);
  om.renderOrder=2;om.frustumCulled=false;
  om.userData._outlineSrc=m;om.userData._decalOutline=true;om.userData._decalActive=isAct;
  outlineMaskScene.add(om);
 }
}
function renderBlenderSelectionOutline(){
 try{syncDecalOutline();}catch(e){console.warn('[decal outline]',e);}
 try{walkSim?.draw();}catch(e){console.warn('[walk start]',e);}
 if(!renderer||!camera||!outlineMaskScene||!outlineMaskScene.children.length)return;
 for(const child of outlineMaskScene.children){
  const src=child.userData?._outlineSrc;
  if(!src)continue;
  src.updateWorldMatrix(true,false);
  child.matrix.copy(src.matrixWorld);
  child.matrixWorldNeedsUpdate=true;
  if(child.userData._syncCount){
   // array copies: the levels of detail change their counts as the camera moves
   let v=src.visible&&src.count>0;
   for(let p=src.parent;v&&p;p=p.parent)v=p.visible&&(p.parent||p===scene);
   child.count=src.count;child.visible=!!v;
  }else if(child.userData._decalOutline){
   let v=src.visible;
   for(let p=src.parent;v&&p;p=p.parent)v=p.visible;
   child.visible=!!v;
  }
 }
 for(const dot of outlineDotsScene.children){
  const src=dot.userData?._outlineSrc;
  if(!src)continue;
  const b=new THREE.Box3().setFromObject(src);
  if(!b.isEmpty())b.getCenter(dot.position);
 }
 renderer.getDrawingBufferSize(_outlineSize);
 const w=Math.max(2,Math.round(_outlineSize.x)),h=Math.max(2,Math.round(_outlineSize.y));
 if(!outlineMaskRT||outlineMaskRT.width!==w||outlineMaskRT.height!==h){
  outlineMaskRT?.dispose();
  outlineMaskRT=new THREE.WebGLRenderTarget(w,h,{minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter,depthBuffer:false,stencilBuffer:false});
 }
 const prevRT=renderer.getRenderTarget();
 const prevAutoClear=renderer.autoClear;
 const prevClearAlpha=renderer.getClearAlpha();
 renderer.getClearColor(_outlineClearCol);
 try{
  renderer.setRenderTarget(outlineMaskRT);
  renderer.autoClear=true;
  renderer.setClearColor(0x000000,0);
  renderer.clear(true,false,false);
  renderer.render(outlineMaskScene,camera);
  renderer.setRenderTarget(prevRT);
  renderer.autoClear=false;
  outlineQuadMat.uniforms.tMask.value=outlineMaskRT.texture;
  outlineQuadMat.uniforms.uTexel.value.set(1/w,1/h);
  renderer.render(outlineQuadScene,outlineQuadCam);
  if(outlineDotsScene.children.length)renderer.render(outlineDotsScene,camera);
 }finally{
  renderer.setRenderTarget(prevRT);
  renderer.setClearColor(_outlineClearCol,prevClearAlpha);
  renderer.autoClear=prevAutoClear;
 }
}

window.removeSceneLayersLive=(ids=[])=>{
 if(!world||!Array.isArray(ids)||!ids.length)return 0;
 const idSet=new Set(ids);
 const roots=[world,roadObjects?.root].filter(Boolean);
 let removed=0;
 for(const r of roots){
  const victims=[];
  r.traverse(n=>{const cid=n.userData?.road_object?.copy_id;if(cid&&idSet.has(cid))victims.push(n);});
  for(const v of victims){
   v.removeFromParent();
   removed++;
  }
 }
 if(removed){
  window.highlightSceneLayers?.(importedSceneUI?.selectedIds||[]);
  window.syncSceneTransformGizmo?.();
  accDirty=true;
  reflectionProbeEditor?.refresh?.();
  dropBakes();
 }
 return removed;
};
// a decal is selected like any other object: picking one lets the scene's objects go, and the other way
// round (highlightSceneLayers below, called on every change of the objects' selection)
function releaseObjectsForDecals(){
 const had=(importedSceneUI?.selectedIds||[]).length||importedSceneUI?.selected||selectedFoliageEntry;
 selectedFoliageEntry=null;
 if(had)importedSceneUI?.clearSelection?.();
 window.highlightSceneLayers?.([]);
 scheduleFocus();
 hideInfoCard();
 window.syncSceneTransformGizmo?.();
}
let dofOverride=null,dofPrevState=null;
function setDofOverride({enabled=true,fstop=2.8,focusDist=25,camera:cam=null}={}){
  if(!dof)return false;
  if(!dofPrevState){
    dofPrevState={enabled:dof.enabled,gtaoEnabled:gtao?.enabled,fStop:dof.fStop,focus:dof.focus,camera:dof.camera};
  }
  dofOverride={enabled:!!enabled,fstop:Math.max(0.7,Number(fstop)||2.8),focusDist:Math.max(0.3,Number(focusDist)||25),camera:cam||camera};
  dof.enabled=!!enabled;
  if(gtao)gtao.enabled=!!(enabled||DOF.on);
  if(dof.enabled){
    dof.fStop=dofOverride.fstop;
    dof.focus=dofOverride.focusDist;
    dof.camera=dofOverride.camera||camera;
  }
  accDirty=true;
  return true;
}
function clearDofOverride(){
  dofOverride=null;
  if(dofPrevState&&dof){
    dof.enabled=dofPrevState.enabled;
    if(gtao&&dofPrevState.gtaoEnabled!==undefined)gtao.enabled=dofPrevState.gtaoEnabled;
    dof.fStop=dofPrevState.fStop;
    dof.focus=dofPrevState.focus;
    dof.camera=dofPrevState.camera||camera;
  }
  dofPrevState=null;
  accDirty=true;
}
function renderAccumulatedFrame(samples=4,overrideCam=null){
  if(!renderer||!composer)return false;
  const nSamples=Math.max(1,Math.min(16,Math.round(Number(samples)||1)));
  const cam=overrideCam||camera;
  if(!cam)return false;
  const savedPassCams=[];
  for(const p of (composer.passes||[])){
    if(p&&'camera' in p&&p.camera&&overrideCam){savedPassCams.push([p,p.camera]);p.camera=cam;}
  }
  if(nSamples<=1){
    try{look?.setSun?.(sun,cam);composer.renderToScreen=true;composer.render();}
    finally{for(const [p,orig] of savedPassCams)p.camera=orig;}
    return true;
  }
  const size=renderer.getDrawingBufferSize(new THREE.Vector2());
  const prevSeed=look?.uniforms?.seed?.value;
  ACC.check(cam,size,true);
  try{
    look?.setSun?.(sun,cam);
    syncLumenPasses?.(false);
    for(let s=0;s<nSamples;s++){
      ACC.jitter(cam,size);
      composer.renderToScreen=false;
      if(look?.uniforms?.seed)look.uniforms.seed.value=s+1;
      try{composer.render();}
      finally{ACC.unjitter(cam);}
      ACC.add(renderer,composer.readBuffer.texture,size);
    }
    composer.renderToScreen=true;
    ACC.present(renderer);
  }finally{
    if(look?.uniforms?.seed&&prevSeed!==undefined)look.uniforms.seed.value=prevSeed;
    composer.renderToScreen=true;
    for(const [p,orig] of savedPassCams)p.camera=orig;
    accDirty=true;
  }
  return true;
}
// for the interior editor (ui/interior-editor.js): the 3D view's scene, camera and canvas
window.rta3DView={get scene(){return scene;},get world(){return world;},get camera(){return camera;},get renderer(){return renderer;},get composer(){return composer;},get controls(){return controls;},get renderStudio(){return renderStudio;},get shotsPanel(){return shotsPanel;},cameraPath,recordVideo,flyCamera,
 invalidate(){accDirty=true;occlusion?.sunReset();sunCascades?.redrawAll();},setInterior(cfg){interiorRT?.setConfig(cfg);},
 syncToMap(){
   if(world) world.updateWorldMatrix(true, true);
   applySeaState();
   const objects = publishHTMLMap();
   const seaMask = !!(seaOverlayCanvas && seaOverlayCanvas.width > 0);
   const seaPlane = !!(seaPlaneMesh && seaPlaneMesh.visible);
   const seaIslands = seaIslandsContainer ? seaIslandsContainer.children.length : 0;
   const decals = decals3D?.group?.children?.length || 0;
   const assets = (window.roadSceneAssets || []).length;
   return { objects: objects.length, seaMask, seaPlane, seaIslands, decals, assets };
 },
 setDofOverride,clearDofOverride,renderAccumulatedFrame,
 setPose(pos,target,fov,rollDeg=0){
   if(!camera||!controls)return false;
   if(Array.isArray(pos)&&pos.length>=3)camera.position.set(+pos[0],+pos[1],+pos[2]);
   if(Array.isArray(target)&&target.length>=3)controls.target.set(+target[0],+target[1],+target[2]);
   if(Number.isFinite(+fov)&&+fov>0){camera.fov=+fov;camera.updateProjectionMatrix();}
   camera.lookAt(controls.target);
   if(Number(rollDeg)){const fwd=new THREE.Vector3(0,0,-1).applyQuaternion(camera.quaternion);camera.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(fwd,THREE.MathUtils.degToRad(Number(rollDeg))));}
   controls.update();camera.updateMatrixWorld();accDirty=true;draw();return true;
 },
 async recordPathBlob({shots,seconds=6,total=false,segments=null,width=1280,height=720,fps=30,bitrate=10_000_000,rollFn=null,progress=null,stopped=null,samplesPerFrame=1,dof:dofOpts=null}={}){
   if(!renderer||!world)throw new Error('Open a 3D scene first.');
   if(CAPTURE.busy)throw new Error('A still or a video is currently capturing.');
   if(photo?.on)stopPhoto();if(floorView)closeFloorView(false);
   const effFps=Math.max(12,Math.min(60,Number(fps)||30));
   // seconds: each leg between two views (the fly-through of saved views), or with total the whole length
   // segments [{shots, seconds, rollFn}]: several shots in one video, a cut between each (one recording)
   const pathOf=(sh,sec)=>{if(!total)return cameraPath(THREE,sh,{seconds:sec});const one=cameraPath(THREE,sh,{seconds:1}).duration||1;return cameraPath(THREE,sh,{seconds:Math.max(.05,Number(sec)||6)/one});};
   const parts=(Array.isArray(segments)&&segments.length?segments:[{shots,seconds,rollFn}]).map(sg=>{const pp=pathOf(sg.shots,sg.seconds);return {path:pp,rollFn:sg.rollFn||null,frames:Math.max(2,Math.round(pp.duration*effFps))};});
   const frames=parts.reduce((n,sg)=>n+sg.frames,0),path={duration:parts.reduce((n,sg)=>n+sg.path.duration,0)};
   const partAt=i=>{let k=0;for(const sg of parts){if(i<k+sg.frames)return {sg,j:i-k};k+=sg.frames;}const sg=parts[parts.length-1];return {sg,j:sg.frames-1};};
   const p0=camera.position.toArray(),t0=controls.target.toArray(),fov0=camera.fov,asp0=camera.aspect;
   const nSamples=Math.max(1,Math.min(16,Math.round(Number(samplesPerFrame)||1)));
   try{
     const blob=await withRenderSize(width,height,()=>recordVideo({canvas:renderer.domElement,width,height,fps:effFps,frames,bitrate,progress:typeof progress==='function'?progress:()=>{},stopped:typeof stopped==='function'?stopped:()=>false,
       draw:i=>{
         const {sg,j}=partAt(i),sec=j/effFps,u=sg.frames>1?j/(sg.frames-1):0,segRoll=parts.length>1?sg.rollFn:rollFn;
         const p=sg.path.at(sec);
         camera.position.copy(p.position);controls.target.copy(p.target);camera.fov=p.fov;camera.updateProjectionMatrix();camera.lookAt(p.target);
         const roll=typeof segRoll==='function'?Number(segRoll(u,sec)||0):0;
         if(roll){const fwd=new THREE.Vector3(0,0,-1).applyQuaternion(camera.quaternion);camera.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(fwd,THREE.MathUtils.degToRad(roll)));}
         camera.updateMatrixWorld();plants?.update(camera);
         if(dofOpts&&dofOpts.enabled){
           const fStart=Number(dofOpts.focusDistStart??dofOpts.focusDist??camera.position.distanceTo(controls.target));
           const fEnd=Number(dofOpts.focusDistEnd??fStart);
           const curFocus=Math.max(0.3,fStart+(fEnd-fStart)*u);
           setDofOverride({enabled:true,fstop:dofOpts.fstop||2.8,focusDist:curFocus,camera});
         }
         if(nSamples>1){
           fitShadow();assignPool();
           if(stars)stars.position.copy(camera.position);
           renderAccumulatedFrame(nSamples,camera);
         }else{
           draw();
         }
       }}));
     return {blob,mime:'video/webm',width,height,fps:effFps,duration:path.duration,frames,samplesPerFrame:nSamples};
   }finally{
     clearDofOverride();
     camera.position.set(...p0);controls.target.set(...t0);camera.fov=fov0;camera.aspect=asp0;camera.updateProjectionMatrix();controls.update();camera.updateMatrixWorld();draw();
   }
 },
 // a still at a given size (the agent's posters and picture series): the view drawn at width × height, with
 // samples > 1 refined as a video frame is (renderAccumulatedFrame); the walk figure and overlays left out; -> PNG data URL
 async captureAt({width=1920,height=1080,samples=1}={}){
   if(!renderer||!world)throw new Error('Open a 3D scene first.');
   if(CAPTURE.busy)throw new Error('A still or a video is currently capturing.');
   if(photo?.on)stopPhoto();
   const w=Math.max(16,Math.min(8192,Math.round(+width||1920))),h=Math.max(16,Math.min(8192,Math.round(+height||1080))),n=Math.max(1,Math.min(32,Math.round(+samples||1)));
   walkSim?.quiet(true);
   try{
     return await withRenderSize(w,h,async()=>{
       camera.updateMatrixWorld();plants?.update(camera);
       if(n>1){fitShadow();assignPool();if(stars)stars.position.copy(camera.position);renderAccumulatedFrame(n,camera);}else draw();
       return renderer.domElement.toDataURL('image/png');
     });
   }finally{walkSim?.quiet(false);accDirty=true;draw();}
 },
 // after an import (imported-scene-editor.js): the camera goes to the new objects, not a view of the whole scene
 frameSelection,
 focusLayers(ids){const set=new Set((ids||[]).map(String)),root=(roadShown()&&roadObjects?.root)?roadObjects.root:world,box=new THREE.Box3();root?.traverse(n=>{const cid=n.userData?.road_object?.copy_id;if(cid!=null&&set.has(String(cid))&&isNodeVisibleInScene(n))box.expandByObject(n);});if(!box.isEmpty())focusBox(box,900);return !box.isEmpty();},
 get walkSim(){return walkSim;}};
// ----------------------------------------------------------------- frame what is selected (F)
// F (shortcut "Frame selected / scene", console "frame") brings the camera to the selection (objects or
// plants, decals, the walk start), as Unreal's F does: the same direction of view, near enough that it
// fills most of the view, in 0.6 s; with nothing selected, the whole scene. Selecting alone never moves
// the camera.
let focusKey='',focusTimer=0,focusFlight=0;
function focusBox(box,ms=600){
 if(!box||box.isEmpty()||!camera||!controls)return;
 const sphere=box.getBoundingSphere(new THREE.Sphere()),c=sphere.center.clone(),r=Math.max(.05,sphere.radius);
 if(camera.isOrthographicCamera){frame(c,r);accDirty=true;return;}
 const half=THREE.MathUtils.degToRad(camera.fov)/2,fit=Math.min(half,Math.atan(Math.tan(half)*camera.aspect));
 const dist=Math.max(r/Math.sin(fit)*1.1,.15);   // (not from camera.near: far outside the scene the depth range makes it large)
 const dir=camera.position.clone().sub(controls.target);if(dir.lengthSq()<1e-8)dir.set(.55,.45,.85);dir.normalize();
 if(dir.y<.15){const flat=Math.hypot(dir.x,dir.z)||1;dir.set(dir.x/flat*.989,.15,dir.z/flat*.989);}   // from a little above, never from under it
 const pos=c.clone().addScaledVector(dir,dist);
 controls.maxDistance=Math.max(controls.maxDistance,dist*1.5);
 const p0=camera.position.clone(),t0=controls.target.clone(),start=performance.now(),id=++focusFlight,still=matchMedia('(prefers-reduced-motion: reduce)').matches;
 const tick=now=>{if(id!==focusFlight||walkSim?.on)return;const k=still?1:Math.min(1,(now-start)/ms),e=k*k*k*(k*(k*6-15)+10);camera.position.lerpVectors(p0,pos,e);controls.target.lerpVectors(t0,c,e);controls.update();accDirty=true;if(k<1)requestAnimationFrame(tick);};
 requestAnimationFrame(tick);
}
// a press in the view (orbit, a gizmo, a new pick) or the wheel stops a focus flight on its way
addEventListener('pointerdown',e=>{if(e.target===renderer?.domElement){focusFlight++;selAimTurn++;}},true);
addEventListener('wheel',e=>{if(e.target===renderer?.domElement)focusFlight++;},{capture:true,passive:true});
function selectionNow(){
 const ids=(importedSceneUI?.selectedIds?.length?importedSceneUI.selectedIds:(importedSceneUI?.selected?[importedSceneUI.selected]:[])).map(String);
 const entries=new Set(selectedFoliageEntry?[selectedFoliageEntry]:[]),sceneDoc=activeSceneDoc();
 for(const f of ids)if(f.startsWith('foliage:')){const grp=(sceneDoc?.foliage||[]).find(g=>'foliage:'+g.id===f),e=grp&&plants?.fieldByObjectId?.(grp.object_id);if(e)entries.add(e);}
 const decals=decals3D?.selectionKey?.()||'';
 return {ids,entries,key:[...ids].sort().join('|')+(selectedFoliageEntry?'|plant:'+(selectedFoliageEntry.object_id??selectedFoliageEntry.template?.uuid??'1'):'')+(decals?'|decals:'+decals:'')};
}
// a new selection of something else drops the walk start's (walk-sim.js)
function scheduleFocus(){clearTimeout(focusTimer);focusTimer=setTimeout(selectionChanged,0);}
function selectionChanged(){
 const s=selectionNow();if(s.key===focusKey)return;focusKey=s.key;selClose=null;selGesture=null;
 if(s.key)walkSim?.deselect();
}
// returns 'selection', 'scene', or false when the view cannot move now
function frameSelection(){
 if(!renderer||!world||!camera||!is3DTabActive())return false;
 if(walkSim?.on||floorView?.walk||(photo&&photo.on)||CAPTURE.busy||webExporting||window.isAnyTransformGizmoDragging?.())return false;
 const s=selectionNow(),box=selectionBox(s);
 if(box.isEmpty()){focusFlight++;frame(centre,radius);accDirty=true;return 'scene';}
 focusBox(box);selAimTurn++;selAim={key:s.key,point:box.getBoundingSphere(new THREE.Sphere()).center};return 'selection';
}
// the box of what is selected (layer objects, plants, decals, the walk start); `meshes` (a Set) gets the
// selected objects' meshes
function selectionBox(s,meshes){
 const box=new THREE.Box3(),set=new Set(s.ids.filter(x=>!x.startsWith('foliage:'))),root=(roadShown()&&roadObjects?.root)?roadObjects.root:world;
 if(set.size)root?.traverse(n=>{const cid=n.userData?.road_object?.copy_id;if(cid!=null&&set.has(String(cid))&&isNodeVisibleInScene(n)){box.expandByObject(n);if(meshes)n.traverse(m=>{if(m.isMesh)meshes.add(m);});}});
 for(const e of s.entries){const b=plants?.fieldWorldBounds?.(e);if(b&&!b.isEmpty())box.union(b);}
 const d=decals3D?.selectionBounds?.();if(d&&!d.isEmpty())box.union(d);
 const w=walkSim?.selected&&walkSim.start_point?.position;
 if(w)box.union(new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(w[0],w[1]+.85,w[2]),new THREE.Vector3(.8,1.75,.8)));
 return box;
}
// ----------------------------------------------------------------- the wheel and the orbit with a selection
// With something selected and in view the wheel goes to it, not to the ground: over the selected object to
// the spot under the mouse (it stays under the mouse); elsewhere to the side of it that faces the camera,
// and the view turns to point at it (after F, to what F framed). It goes down to 2 cm from the surface,
// with no eye-height floor (the near clip follows: sceneDepth's `closest`). Turning the view (orbit) while
// looking at the selected object turns round it. Nothing selected, not in view, or a floor view: as before.
const ZOOM_CLOSEST=.02,selRay=new THREE.Raycaster();
let selAim=null,selAimTurn=0,selAimTo=null,selGesture=null,selClose=null;
function selectionHit(ray,meshes){
 if(!meshes.size)return null;
 selRay.ray.copy(ray);selRay.near=0;selRay.far=Infinity;selRay.camera=camera;
 for(const h of selRay.intersectObjects([...meshes],false))if(isNodeVisibleInScene(h.object))return h.point;
 return null;
}
// the point F or the wheel turned the view to is still its middle (or the view is turning there)
function aimHeld(key){
 if(!selAim||selAim.key!==key)return false;
 return (selAimTo&&selAimTo.id===selAimTurn&&selAimTo.point.equals(selAim.point))||controls.target.distanceTo(selAim.point)<=1e-4*Math.max(1,camera.position.distanceTo(selAim.point));
}
function selectionZoomAim(e,r){
 if(walkSim?.on||floorView||!world)return null;
 const s=selectionNow();if(!s.key)return null;
 const now=performance.now(),g=selGesture;
 if(g&&g.key===s.key&&now-g.at<350&&Math.abs(e.clientX-g.x)<4&&Math.abs(e.clientY-g.y)<4){g.at=now;return g;}   // one wheel turn: the same point
 const meshes=new Set(),box=selectionBox(s,meshes);if(box.isEmpty())return null;
 let point=selectionHit(r,meshes),turn=false;
 if(!point){
  turn=true;
  if(aimHeld(s.key))point=selAim.point.clone();
  else{
   camera.updateMatrixWorld();
   const fr=new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
   if(!fr.intersectsBox(box))return null;
   const c=box.getCenter(new THREE.Vector3()),to=new THREE.Ray(camera.position.clone(),c.clone().sub(camera.position).normalize());
   point=selectionHit(to,meshes)||(!box.containsPoint(camera.position)&&to.intersectBox(box,new THREE.Vector3()))||c;
  }
 }
 selGesture={key:s.key,point,turn,x:e.clientX,y:e.clientY,at:now};
 return selGesture;
}
function zoomAtSelection(a,k){
 const p=a.point,d=camera.position.distanceTo(p);
 if(k<1)k=d<=ZOOM_CLOSEST*1.001?1:Math.max(k,ZOOM_CLOSEST/d);
 else k=Math.min(k,controls.maxDistance/Math.max(d,camera.position.distanceTo(controls.target),1e-6));
 selClose=p;
 if(a.turn)turnToward(p,a.key);
 if(Math.abs(k-1)<1e-9){controls.update();return;}
 const y0=camera.position.y;
 camera.position.sub(p).multiplyScalar(k).add(p);
 if(!a.turn)controls.target.sub(p).multiplyScalar(k).add(p);
 if(camera.position.y<y0&&camera.position.y<STREET_Y+.05)camera.position.y=Math.min(y0,STREET_Y+.05);   // not under the ground
 controls.update();
}
// the view turns to point at p in 0.28 s (the camera stays where the wheel puts it)
function turnToward(p,key){
 selAim={key,point:p.clone()};
 if(selAimTo&&selAimTo.id===selAimTurn&&selAimTo.point.equals(p))return;
 if(controls.target.distanceTo(p)<1e-9)return;
 const t0=controls.target.clone(),start=performance.now(),id=++selAimTurn,still=matchMedia('(prefers-reduced-motion: reduce)').matches;
 selAimTo={id,point:p.clone()};
 const tick=now=>{if(id!==selAimTurn||walkSim?.on)return;const k=still?1:Math.min(1,(now-start)/280),e=1-Math.pow(1-k,3);controls.target.lerpVectors(t0,p,e);controls.update();accDirty=true;if(k<1)requestAnimationFrame(tick);else selAimTo=null;};
 requestAnimationFrame(tick);
}
// orbit with the selected object in the middle of the view: round the point F or the wheel aimed at, else
// round the spot of the object in the middle of the view (null: the ground point, as before)
function selectionPivot(dir){
 if(walkSim?.on||floorView||!world)return null;
 const s=selectionNow();if(!s.key)return null;
 if(aimHeld(s.key)&&!(selAimTo&&selAimTo.id===selAimTurn))return controls.target.clone();
 const meshes=new Set();if(selectionBox(s,meshes).isEmpty())return null;
 return selectionHit(new THREE.Ray(camera.position.clone(),dir),meshes);
}
window.highlightSceneLayers=(ids=[])=>{
 scheduleFocus();
 if(Array.isArray(ids)&&ids.length&&decals3D?.hasSelection?.())decals3D.clearSelection();
 if(selectionHighlightGroup){
  selectionHighlightGroup.traverse(c=>{if(c.userData?._disposeGeo)c.geometry?.dispose();});
  selectionHighlightGroup.removeFromParent();selectionHighlightGroup=null;
 }
 ensureBlenderOutlinePipeline();
 clearFoliageOutline();
 while(outlineMaskScene.children.length)outlineMaskScene.remove(outlineMaskScene.children[0]);
 while(outlineDotsScene.children.length){
  const d=outlineDotsScene.children[0];
  if(d.userData?._disposeGeo)d.geometry?.dispose();
  outlineDotsScene.remove(d);
 }
 if(!scene||!world||!Array.isArray(ids)||!ids.length)return;
 const activeId=ids[ids.length-1];
 const idSet=new Set(ids);
 const targetRoot=(roadShown()&&roadObjects?.root)?roadObjects.root:world;
 targetRoot.traverse(n=>{
  const cid=n.userData?.road_object?.copy_id;
  if(!cid||!idSet.has(cid)||!isNodeVisibleInScene(n))return;
  const isActive=cid===activeId;
  const mat=isActive?maskMatActive:maskMatPrev;
  n.traverse(m=>{
   if(!m.isMesh||!m.geometry||m.userData?.rta_runtime||!m.visible)return;
   let om;
   if(m.isInstancedMesh){
    om=new THREE.InstancedMesh(m.geometry,mat,m.count);
    om.instanceMatrix.copy(m.instanceMatrix);
    om.instanceMatrix.needsUpdate=true;
   }else{
    om=new THREE.Mesh(m.geometry,mat);
   }
   om.matrixAutoUpdate=false;
   m.updateWorldMatrix(true,false);
   om.matrix.copy(m.matrixWorld);
   om.renderOrder=isActive?2:1;
   om.frustumCulled=false;
   om.userData._outlineSrc=m;
   outlineMaskScene.add(om);
  });
  const b=new THREE.Box3().setFromObject(n);
  if(!b.isEmpty()){
   const pg=new THREE.BufferGeometry();
   pg.setAttribute('position',new THREE.Float32BufferAttribute([0,0,0],3));
   const dot=new THREE.Points(pg,isActive?originMatActive:originMatPrev);
   b.getCenter(dot.position);
   dot.renderOrder=isActive?4:3;
   dot.frustumCulled=false;
   dot.userData._outlineSrc=n;
   dot.userData._disposeGeo=true;
   outlineDotsScene.add(dot);
  }
 });
};

let sceneTransformMode='select',sceneTransformControls=null,sceneGizmoProxy=null,sceneGizmoDrag=null,selectedFoliageEntry=null;
function showFoliageSelectionBox(entry){
 if(selectionHighlightGroup){
  selectionHighlightGroup.traverse(c=>{c.geometry?.dispose();c.material?.dispose();});
  selectionHighlightGroup.removeFromParent();selectionHighlightGroup=null;
 }
 clearFoliageOutline();
 if(!entry||!scene||!entry.field?.group)return;
 if(decals3D?.hasSelection?.())decals3D.clearSelection();
 // every copy of the array gets the same blue silhouette as a selected layer: the mask meshes share
 // the field's instance matrices (counts are synced each frame in renderBlenderSelectionOutline)
 ensureBlenderOutlinePipeline();
 const mats=new Map();
 const maskFor=src=>{
  if(mats.has(src))return mats.get(src);
  let mm=maskMatActive;
  if(src?.userData?.impostor&&src.onBeforeCompile){
   // far copies are camera-facing cards: the mask turns and cuts out like them
   mm=new THREE.MeshLambertMaterial({map:src.map||null,color:0x000000,emissive:0xff0000,alphaTest:src.alphaTest||0.4,side:THREE.DoubleSide,depthTest:false,depthWrite:false,toneMapped:false});
   mm.onBeforeCompile=src.onBeforeCompile;
   const key=src.customProgramCacheKey?.()||'imp';mm.customProgramCacheKey=()=>key+'-outline-mask';
   foliageOutlineMats.push(mm);
  }else if(src?.map&&src.alphaTest>0){
   // leaf cards: cut out by the texture's alpha, kept pure red for the mask
   mm=new THREE.MeshBasicMaterial({color:0xff0000,map:src.map,alphaTest:src.alphaTest,side:THREE.DoubleSide,depthTest:false,depthWrite:false,toneMapped:false});
   mm.onBeforeCompile=sh=>{sh.fragmentShader=sh.fragmentShader.replace('#include <map_fragment>','#ifdef USE_MAP\n diffuseColor.a *= texture2D( map, vMapUv ).a;\n#endif');};
   mm.customProgramCacheKey=()=>'rta-outline-mask-alpha';
   foliageOutlineMats.push(mm);
  }
  mats.set(src,mm);return mm;
 };
 entry.field.group.traverse(m=>{
  if(!m.isInstancedMesh||!m.geometry)return;
  const om=new THREE.InstancedMesh(m.geometry,maskFor(Array.isArray(m.material)?m.material[0]:m.material),1);
  om.instanceMatrix=m.instanceMatrix;om.count=m.count;
  om.matrixAutoUpdate=false;m.updateWorldMatrix(true,false);om.matrix.copy(m.matrixWorld);
  om.renderOrder=2;om.frustumCulled=false;
  om.userData._outlineSrc=m;om.userData._syncCount=true;om.userData._foliageOutline=true;
  outlineMaskScene.add(om);
 });
}
const foliageOutlineMats=[];
function clearFoliageOutline(){
 if(outlineMaskScene)for(const c of [...outlineMaskScene.children])if(c.userData?._foliageOutline)outlineMaskScene.remove(c);
 for(const m of foliageOutlineMats.splice(0))m.dispose();
}
function syncSceneGizmoAxes(tc){
 if(!tc)return;
 tc.showX=true;
 tc.showY=true;
 tc.showZ=true;
}
window.getSceneLayerVisualCenter=(id)=>{
 const targetRoot=(roadShown()&&roadObjects?.root)?roadObjects.root:world;
 if(!targetRoot||!id)return null;
 const box=new THREE.Box3();
 targetRoot.traverse(n=>{if(n.userData.road_object?.copy_id===id&&isNodeVisibleInScene(n))box.expandByObject(n);});
 if(box.isEmpty())return null;
 const c=box.getCenter(new THREE.Vector3());
 return [c.x,c.y,c.z];
};
function ensureSceneTransformControls(){
 if(sceneTransformControls||!scene||!camera||!renderer?.domElement)return sceneTransformControls;
 sceneGizmoProxy=new THREE.Object3D();sceneGizmoProxy.name='_sceneGizmoProxy';sceneGizmoProxy.userData.rta_runtime=true;scene.add(sceneGizmoProxy);
 sceneTransformControls=new TransformControls(camera,renderer.domElement);
 sceneTransformControls.setSpace(transformSettings.space);
 const helper=sceneTransformControls.getHelper();helper.name='_sceneTransformGizmo';helper.userData.rta_runtime=true;scene.add(helper);
 let lastGizmoMods={shift:false,alt:false};
 renderer.domElement.addEventListener('pointerdown',ev=>{lastGizmoMods={shift:!!ev.shiftKey,alt:!!ev.altKey};},true);
 transformSettings.subscribe(()=>{if(!sceneTransformControls?.dragging)window.syncSceneTransformGizmo?.();});
 sceneTransformControls.addEventListener('dragging-changed',async e=>{
  if(controls)controls.enabled=!e.value;
  const sceneDoc=activeSceneDoc();
  if(e.value){
   const selIds=importedSceneUI.selectedIds||[];
   const selOne=importedSceneUI.selected;
   const startQuat=sceneGizmoProxy.quaternion.clone();
   const startQuatInv=startQuat.clone().invert();
   const dragSpace=transformSettings.space;
   const dragPivot=transformSettings.pivot;
   if(selectedFoliageEntry?.template){
    const t=selectedFoliageEntry.template;
    sceneGizmoDrag={kind:'foliage',entry:selectedFoliageEntry,template:t,proxyPos:sceneGizmoProxy.position.clone(),proxyQuat:startQuat,proxyQuatInv:startQuatInv,proxyScale:sceneGizmoProxy.scale.clone(),origPos:t.position.clone(),origQuat:t.quaternion.clone(),origScale:t.scale.clone(),dragSpace,dragPivot};
   }else if(selOne&&String(selOne).startsWith('foliage:')){
    const fid=String(selOne).slice(8),grp=(sceneDoc?.foliage||[]).find(g=>g.id===fid);
    const entry=grp&&plants?.fieldByObjectId?.(grp.object_id);
    if(entry?.template){
     const t=entry.template;
     sceneGizmoDrag={kind:'foliage',entry,template:t,proxyPos:sceneGizmoProxy.position.clone(),proxyQuat:startQuat,proxyQuatInv:startQuatInv,proxyScale:sceneGizmoProxy.scale.clone(),origPos:t.position.clone(),origQuat:t.quaternion.clone(),origScale:t.scale.clone(),dragSpace,dragPivot};
    }
   }else{
    const ids=selIds.length?selIds:(selOne?[selOne]:[]);
    const snaps=[];
    let dupJob=null;
    const wantsDup=lastGizmoMods.shift&&!roadShown()&&ids.length>0&&typeof importedSceneUI.duplicateSelectedItems==='function';
    if(wantsDup&&sceneDoc?.layers){
     const targetRoot=world;
     const isInst=!!lastGizmoMods.alt;
     const tmpLayers=[];
     const wrappers=[];
     const promise=importedSceneUI.duplicateSelectedItems([0,0,0],{instance:isInst,select:false,skipSpawn:true});
     for(let i=0;i<ids.length;i++){
      const srcId=ids[i],srcLyr=sceneDoc.layers.find(l=>l.id===srcId);
      if(!srcLyr)continue;
      let srcWrap=null;
      targetRoot?.traverse?.(o=>{if(!srcWrap&&o.userData?.road_object?.copy_id===srcId)srcWrap=o;});
      const tmpId='__dup_tmp_'+Date.now()+'_'+i;
      const tmpLyr=JSON.parse(JSON.stringify(srcLyr));
      tmpLyr.id=tmpId;tmpLyr._isDupTmp=true;
      sceneDoc.layers.push(tmpLyr);
      tmpLayers.push(tmpLyr);
      if(srcWrap&&targetRoot){
       const cloneWrap=srcWrap.clone(true);
       if(!isInst){
        cloneWrap.traverse(m=>{if(m.isMesh&&m.material){m.material=Array.isArray(m.material)?m.material.map(x=>x.clone()):m.material.clone();}});
       }
       cloneWrap.userData.road_object={...(srcWrap.userData.road_object||{}),copy_id:tmpId};
       if(srcWrap.userData._baseLocalMatrix)cloneWrap.userData._baseLocalMatrix=srcWrap.userData._baseLocalMatrix.clone();
       if(srcWrap.userData._basePose)cloneWrap.userData._basePose={...srcWrap.userData._basePose,position:[...(srcWrap.userData._basePose.position||[0,0,0])]};
       targetRoot.add(cloneWrap);
       wrappers.push(cloneWrap);
      }else{
       wrappers.push(null);
      }
      const pos=[...(tmpLyr.position||[0,0,0])];
      const ownCenter=window.getSceneLayerVisualCenter(srcId)||pos;
      const rotDeg=Number(tmpLyr.rotation_deg)||0,rotXDeg=Number(tmpLyr.rotation_x_deg)||0,rotZDeg=Number(tmpLyr.rotation_z_deg)||0;
      const origQuat=sceneLayerQuat(tmpLyr);
      snaps.push({id:tmpId,position:pos,ownCenter,rotation_deg:rotDeg,rotation_x_deg:rotXDeg,rotation_z_deg:rotZDeg,origQuat,origQuatInv:origQuat.clone().invert(),scale:Number(tmpLyr.scale)||1});
     }
     if(snaps.length)dupJob={promise,tmpLayers,wrappers,isInstance:isInst,targetRoot};
    }else{
     for(const id of ids){
      const lyr=sceneDoc?.layers?.find(l=>l.id===id);
      if(lyr){
       const pos=[...(lyr.position||[0,0,0])];
       const ownCenter=window.getSceneLayerVisualCenter(id)||pos;
       const rotDeg=Number(lyr.rotation_deg)||0;
       const rotXDeg=Number(lyr.rotation_x_deg)||0;
       const rotZDeg=Number(lyr.rotation_z_deg)||0;
       const origQuat=sceneLayerQuat(lyr);
       snaps.push({id,position:pos,ownCenter,rotation_deg:rotDeg,rotation_x_deg:rotXDeg,rotation_z_deg:rotZDeg,origQuat,origQuatInv:origQuat.clone().invert(),scale:Number(lyr.scale)||1});
      }
     }
    }
    if(snaps.length)sceneGizmoDrag={kind:'layers',snaps,dupJob,proxyPos:sceneGizmoProxy.position.clone(),proxyQuat:startQuat,proxyQuatInv:startQuatInv,proxyScale:sceneGizmoProxy.scale.clone(),dragSpace,dragPivot};
   }
  }else if(sceneGizmoDrag){
   const d=sceneGizmoDrag;sceneGizmoDrag=null;
   if(d.kind==='layers'&&d.dupJob){
    const {promise,tmpLayers,wrappers,isInstance,targetRoot}=d.dupJob;
    const created=(await promise.catch(()=>[]))||[];
    const createdIds=[];
    for(let i=0;i<tmpLayers.length;i++){
     const tmp=tmpLayers[i],wrap=wrappers[i],real=created[i];
     if(sceneDoc?.layers){
      const idx=sceneDoc.layers.indexOf(tmp);
      if(idx!==-1)sceneDoc.layers.splice(idx,1);
     }
     if(real){
      createdIds.push(real.id);
      if(wrap){
       wrap.name=real.name||'Scene object';
       wrap.userData.road_object={...(wrap.userData.road_object||{}),id:real.object_id+':'+real.id,object_id:real.object_id,copy_id:real.id,name:real.name};
      }
      importedSceneUI.applyLayerEdit?.(real.id,{position:[...tmp.position],rotation_deg:tmp.rotation_deg,rotation_x_deg:Number(tmp.rotation_x_deg)||0,rotation_z_deg:Number(tmp.rotation_z_deg)||0,scale:tmp.scale},{immediate:true});
     }else if(wrap&&targetRoot){
      targetRoot.remove(wrap);
     }
    }
    if(createdIds.length){
     importedSceneUI.selectIds?.(createdIds);
     window.highlightSceneLayers?.(createdIds);
     note(`${isInstance?'Instanced':'Duplicated'} ${createdIds.length} object(s).`);
     const undoIds=[...createdIds];
     window.__rtaUndo?.push?.(()=>{importedSceneUI.batchDelete?.(undoIds,[],'duplicate',{skipUndo:true});});
    }
   }else if(d.kind==='layers'){
    for(const s of d.snaps){
     const cur=sceneDoc?.layers?.find(l=>l.id===s.id);
     if(cur)importedSceneUI.applyLayerEdit?.(s.id,{position:[...cur.position],rotation_deg:cur.rotation_deg,rotation_x_deg:Number(cur.rotation_x_deg)||0,rotation_z_deg:Number(cur.rotation_z_deg)||0,scale:cur.scale},{immediate:true});
    }
    const prevSnaps=d.snaps.map(s=>({...s,position:[...s.position]}));
    window.__rtaUndo?.push(()=>{for(const s of prevSnaps)importedSceneUI.applyLayerEdit?.(s.id,{position:[...s.position],rotation_deg:s.rotation_deg,rotation_x_deg:s.rotation_x_deg,rotation_z_deg:s.rotation_z_deg,scale:s.scale},{immediate:true});window.highlightSceneLayers?.(prevSnaps.map(s=>s.id));window.syncSceneTransformGizmo?.();});
    window.highlightSceneLayers?.(d.snaps.map(s=>s.id));
    sunCascades?.refresh?.();   // the shadows' reach measured again round where the objects now are
   }else if(d.kind==='foliage'&&d.template){
    const t=d.template,ent=d.entry,op=d.origPos.clone(),oq=d.origQuat.clone(),os=d.origScale.clone();
    window.__rtaUndo?.push(()=>{t.position.copy(op);t.quaternion.copy(oq);t.scale.copy(os);t.updateMatrixWorld(true);sunCascades?.refresh?.();if(ent)showFoliageSelectionBox(ent);window.syncSceneTransformGizmo?.();});
    sunCascades?.refresh?.();
    if(ent)showFoliageSelectionBox(ent);
   }
   window.syncSceneTransformGizmo?.();
  }
 });
 sceneTransformControls.addEventListener('objectChange',()=>{
  const d=sceneGizmoDrag;if(!d)return;
  const dqWorld=sceneGizmoProxy.quaternion.clone().multiply(d.proxyQuatInv).normalize();
  const dqLocal=d.proxyQuatInv.clone().multiply(sceneGizmoProxy.quaternion).normalize();
  if(d.kind==='layers'){
   const deltaWorld=sceneGizmoProxy.position.clone().sub(d.proxyPos);
   const sx=sceneGizmoProxy.scale.x/(d.proxyScale.x||1),sy=sceneGizmoProxy.scale.y/(d.proxyScale.y||1),sz=sceneGizmoProxy.scale.z/(d.proxyScale.z||1);
   const sAvg=Math.max(0.001,(sx+sy+sz)/3);
   const useGroupPivot=d.dragPivot==='group'&&d.snaps.length>1;
   const localIndivMove=d.dragSpace==='local'&&d.dragPivot==='individual'&&d.snaps.length>1;
   const deltaLocal=localIndivMove?deltaWorld.clone().applyQuaternion(d.proxyQuatInv):null;
   const pivotVec=d.proxyPos;
   const tmpPos=new THREE.Vector3(),tmpCenter=new THREE.Vector3(),tmpEuler=new THREE.Euler(0,0,0,'YXZ');
   for(const s of d.snaps){
    if(sceneTransformMode==='translate'){
     if(localIndivMove){
      const wOff=deltaLocal.clone().applyQuaternion(s.origQuat);
      importedSceneUI.applyLayerEdit?.(s.id,{position:[s.position[0]+wOff.x,s.position[1]+wOff.y,s.position[2]+wOff.z]},{immediate:false});
     }else{
      importedSceneUI.applyLayerEdit?.(s.id,{position:[s.position[0]+deltaWorld.x,s.position[1]+deltaWorld.y,s.position[2]+deltaWorld.z]},{immediate:false});
     }
    }else if(sceneTransformMode==='rotate'){
     let qNew,dqOrbit;
     if(useGroupPivot){
      qNew=dqWorld.clone().multiply(s.origQuat).normalize();
      dqOrbit=dqWorld;
      tmpCenter.copy(pivotVec);
     }else{
      qNew=(d.dragSpace==='local'?s.origQuat.clone().multiply(dqLocal):dqWorld.clone().multiply(s.origQuat)).normalize();
      dqOrbit=qNew.clone().multiply(s.origQuatInv).normalize();
      tmpCenter.set(s.ownCenter[0],s.ownCenter[1],s.ownCenter[2]);
     }
     tmpPos.set(s.position[0],s.position[1],s.position[2]).sub(tmpCenter).applyQuaternion(dqOrbit).add(tmpCenter);
     tmpEuler.setFromQuaternion(qNew,'YXZ');
     importedSceneUI.applyLayerEdit?.(s.id,{
      position:[tmpPos.x,tmpPos.y,tmpPos.z],
      rotation_x_deg:Number(THREE.MathUtils.radToDeg(tmpEuler.x).toFixed(2)),
      rotation_deg:Number(THREE.MathUtils.radToDeg(tmpEuler.y).toFixed(2)),
      rotation_z_deg:Number(THREE.MathUtils.radToDeg(tmpEuler.z).toFixed(2)),
     },{immediate:false});
    }else if(sceneTransformMode==='scale'){
     const nextScale=Math.max(0.0001,Math.min(10000,s.scale*sAvg));
     const ratio=nextScale/(s.scale||1);
     const cx=useGroupPivot?pivotVec.x:s.ownCenter[0];
     const cy=useGroupPivot?pivotVec.y:s.ownCenter[1];
     const cz=useGroupPivot?pivotVec.z:s.ownCenter[2];
     const nx=cx+(s.position[0]-cx)*ratio,ny=cy+(s.position[1]-cy)*ratio,nz=cz+(s.position[2]-cz)*ratio;
     importedSceneUI.applyLayerEdit?.(s.id,{position:[nx,ny,nz],scale:nextScale},{immediate:false});
    }
   }
  }else if(d.kind==='foliage'&&d.template){
   const t=d.template;
   if(sceneTransformMode==='translate'){
    t.position.set(d.origPos.x+(sceneGizmoProxy.position.x-d.proxyPos.x),d.origPos.y+(sceneGizmoProxy.position.y-d.proxyPos.y),d.origPos.z+(sceneGizmoProxy.position.z-d.proxyPos.z));
   }else if(sceneTransformMode==='rotate'){
    t.quaternion.copy(dqWorld).multiply(d.origQuat).normalize();
   }else if(sceneTransformMode==='scale'){
    const sx=sceneGizmoProxy.scale.x/(d.proxyScale.x||1),sy=sceneGizmoProxy.scale.y/(d.proxyScale.y||1),sz=sceneGizmoProxy.scale.z/(d.proxyScale.z||1);
    t.scale.set(Math.max(0.05,d.origScale.x*sx),Math.max(0.05,d.origScale.y*sy),Math.max(0.05,d.origScale.z*sz));
   }
   t.updateMatrixWorld(true);occlusion?.sunReset();sunCascades?.redrawAll();accDirty=true;
   if(d.entry)showFoliageSelectionBox(d.entry);
  }
 });
 return sceneTransformControls;
}
window.isAnyTransformGizmoDragging=()=>!!(sceneTransformControls?.dragging||window.rtaDecalsAPI?.isDragging?.()||parallaxSection?.isDragging?.());
window.syncSceneTransformGizmo=()=>{
 if(!sceneTransformControls&&sceneTransformMode==='select')return;
 const tc=ensureSceneTransformControls();
 const sceneDoc=activeSceneDoc();
 if(!tc||!world||!sceneDoc||sceneTransformMode==='select'){tc?.detach();return;}
 const selOne=importedSceneUI.selected,selIds=importedSceneUI.selectedIds||[];
 const space=transformSettings.space;
 if(selectedFoliageEntry?.template||selOne&&String(selOne).startsWith('foliage:')){
  let entry=selectedFoliageEntry;
  if(!entry&&selOne&&String(selOne).startsWith('foliage:')){
   const fid=String(selOne).slice(8),grp=(sceneDoc.foliage||[]).find(g=>g.id===fid);
   entry=grp&&plants?.fieldByObjectId?.(grp.object_id);
  }
  if(!entry?.template){tc.detach();return;}
  const box=plants?.fieldWorldBounds?.(entry);
  const c=(box&&!box.isEmpty())?box.getCenter(new THREE.Vector3()):entry.template.position.clone();
  sceneGizmoProxy.position.copy(c);
  if(space==='local')sceneGizmoProxy.quaternion.copy(entry.template.quaternion);
  else sceneGizmoProxy.quaternion.identity();
  sceneGizmoProxy.scale.set(1,1,1);sceneGizmoProxy.updateMatrixWorld(true);
  syncSceneGizmoAxes(tc,sceneTransformMode);
  tc.setSpace(space);
  tc.setMode(sceneTransformMode);tc.attach(sceneGizmoProxy);
  return;
 }
 const ids=new Set((selIds.length?selIds:(selOne?[selOne]:[])).filter(x=>!String(x).startsWith('foliage:')));
 if(!ids.size){tc.detach();return;}
 const box=new THREE.Box3();
 const targetRoot=(roadShown()&&roadObjects?.root)?roadObjects.root:world;
 targetRoot.traverse(n=>{const cid=n.userData.road_object?.copy_id;if(cid&&ids.has(cid)&&isNodeVisibleInScene(n))box.expandByObject(n);});
 if(box.isEmpty()){tc.detach();return;}
 const primaryId=selOne&&ids.has(selOne)?selOne:[...ids][0];
 const primaryLyr=sceneDoc.layers?.find(l=>l.id===primaryId);
 sceneGizmoProxy.position.copy(box.getCenter(new THREE.Vector3()));
 if(space==='local'&&primaryLyr)sceneGizmoProxy.quaternion.copy(sceneLayerQuat(primaryLyr));
 else sceneGizmoProxy.quaternion.identity();
 sceneGizmoProxy.scale.set(1,1,1);sceneGizmoProxy.updateMatrixWorld(true);
 syncSceneGizmoAxes(tc,sceneTransformMode);
 tc.setSpace(space);
 tc.setMode(sceneTransformMode);tc.attach(sceneGizmoProxy);
};
let sceneSelectTool='tweak';
window.setSceneSelectTool=tool=>{
 sceneSelectTool=['tweak','box','circle','lasso'].includes(tool)?tool:'tweak';
 window.syncSceneSelectToolBtn?.(sceneSelectTool);
};
window.getSceneSelectTool=()=>sceneSelectTool;
window.setSceneTransformMode=mode=>{
 sceneTransformMode=['select','translate','rotate','scale'].includes(mode)?mode:'select';
 window.syncSceneTransformBtn?.(sceneTransformMode);
 decals3D?.setGizmoMode?.(sceneTransformMode);
 window.syncSceneTransformGizmo();
 if(walkSim?.selected)walkSim.syncGizmo();
};

const ensureSelectOverlay=()=>{
 let svg=document.getElementById('rtaSelectOverlay');
 if(!svg){
  svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.id='rtaSelectOverlay';
  svg.style.cssText='position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:9500;display:none';
  document.body.appendChild(svg);
 }
 return svg;
};
const pointInPoly=(px,py,pts)=>{
 let inside=false;
 for(let i=0,j=pts.length-1;i<pts.length;j=i++){
  const xi=pts[i][0],yi=pts[i][1],xj=pts[j][0],yj=pts[j][1];
  if(((yi>py)!==(yj>py))&&(px<(xj-xi)*(py-yi)/((yj-yi)||1e-9)+xi))inside=!inside;
 }
 return inside;
};
const collectVisibleLayerScreenBounds=(sceneDoc,rect)=>{
 const out=[];
 if(!sceneDoc?.layers?.length||!world||!camera)return out;
 const visIds=new Set(sceneDoc.layers.filter(l=>l.visible!==false).map(l=>l.id));
 const targetRoot=(roadShown()&&roadObjects?.root)?roadObjects.root:world;
 const v=new THREE.Vector3(),instMat=new THREE.Matrix4(),worldMat=new THREE.Matrix4(),b=new THREE.Box3();
 const pushBox=(cid,box)=>{
  if(!box||box.isEmpty())return;
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity,anyInFront=false;
  const pts=[
   [box.min.x,box.min.y,box.min.z],[box.max.x,box.min.y,box.min.z],[box.min.x,box.max.y,box.min.z],[box.max.x,box.max.y,box.min.z],
   [box.min.x,box.min.y,box.max.z],[box.max.x,box.min.y,box.max.z],[box.min.x,box.max.y,box.max.z],[box.max.x,box.max.y,box.max.z],
   [(box.min.x+box.max.x)*0.5,(box.min.y+box.max.y)*0.5,(box.min.z+box.max.z)*0.5]
  ];
  const screenPts=[];
  for(const p of pts){
   v.set(p[0],p[1],p[2]).project(camera);
   if(v.z>=-1&&v.z<=1)anyInFront=true;
   const sx=rect.left+(v.x*0.5+0.5)*rect.width;
   const sy=rect.top+(-v.y*0.5+0.5)*rect.height;
   screenPts.push([sx,sy]);
   if(sx<minX)minX=sx;if(sx>maxX)maxX=sx;
   if(sy<minY)minY=sy;if(sy>maxY)maxY=sy;
  }
  if(!anyInFront)return;
  out.push({id:cid,minX,minY,maxX,maxY,cx:screenPts[8][0],cy:screenPts[8][1],screenPts});
 };
 targetRoot.traverse(n=>{
  const cid=n.userData?.road_object?.copy_id;
  if(!cid||!visIds.has(cid)||!isNodeVisibleInScene(n))return;
  n.traverse(m=>{
   if(!m.isMesh||!m.geometry||m.userData?.rta_runtime||!m.visible)return;
   m.updateWorldMatrix(true,false);
   if(m.isInstancedMesh){
    if(!m.geometry.boundingBox)m.geometry.computeBoundingBox();
    const gBox=m.geometry.boundingBox;
    if(!gBox)return;
    for(let i=0;i<m.count;i++){
     m.getMatrixAt(i,instMat);
     worldMat.multiplyMatrices(m.matrixWorld,instMat);
     b.copy(gBox).applyMatrix4(worldMat);
     pushBox(cid,b);
    }
   }else{
    b.setFromObject(m);
    pushBox(cid,b);
   }
  });
 });
 // placed decals, picked by the same Box/Circle/Lasso (applyRegionSelection decides between them and objects)
 const dg=decals3D?.group;
 if(dg?.visible)dg.traverse(m=>{
  const did=m.userData?.decalEntryId;
  if(!did||!m.isMesh)return;
  for(let c=m;c;c=c.parent)if(c.visible===false)return;
  m.updateWorldMatrix(true,false);
  b.setFromObject(m);
  pushBox('decal:'+did,b);
 });
 return out;
};
const applyRegionSelection=(matchedIds,{shift,alt,enclosed})=>{
 // decals in the region: they are selected (alone, as one selection) unless an object lies wholly inside
 // the region too, then the objects are; a decal always sits on a surface the region also touches
 const decalIds=[...new Set(matchedIds.filter(id=>String(id).startsWith('decal:')).map(id=>String(id).slice(6)))];
 matchedIds=matchedIds.filter(id=>!String(id).startsWith('decal:'));
 if(decalIds.length&&decals3D?.setSelection){
  const curD=new Set(decals3D.getSelectedIds());
  if(alt){
   if(curD.size){for(const id of decalIds)curD.delete(id);decals3D.setSelection([...curD]);}
  }else if(!matchedIds.some(id=>enclosed?.has(id))){
   decals3D.setSelection(shift?[...new Set([...curD,...decalIds])]:decalIds);
   hideInfoCard();
   return;
  }
 }
 const cur=new Set(importedSceneUI.selectedIds||[]);
 let next;
 if(alt){
  for(const id of matchedIds)cur.delete(id);
  next=[...cur];
 }else if(shift){
  for(const id of matchedIds)cur.add(id);
  next=[...cur];
 }else{
  next=[...new Set(matchedIds)];
 }
 importedSceneUI.selectIds?.(next);
 window.highlightSceneLayers?.(next);
 window.syncSceneTransformGizmo?.();
 hideInfoCard();
};

let importedPickStart=null,regionDrag=null;
const CIRCLE_RADIUS=44;
// an object wholly under the circle brush (its screen box inside the circle)
const circleHolds=(it,x,y)=>[[it.minX,it.minY],[it.maxX,it.minY],[it.minX,it.maxY],[it.maxX,it.maxY]].every(([px,py])=>Math.hypot(px-x,py-y)<=CIRCLE_RADIUS);
document.querySelector('#pane-view3d').addEventListener('pointerdown',e=>{
 if(e.target.tagName!=='CANVAS'||e.button!==0||sceneTransformControls?.dragging)return;
 importedPickStart=[e.clientX,e.clientY];
 const sceneDoc=activeSceneDoc();
 if(sceneTransformMode==='select'&&sceneSelectTool!=='tweak'&&sceneDoc&&world&&renderer?.domElement){
  if(controls)controls.enabled=false;
  const rect=renderer.domElement.getBoundingClientRect();
  const svg=ensureSelectOverlay();
  svg.style.display='block';
  svg.innerHTML='';
  const items=collectVisibleLayerScreenBounds(sceneDoc,rect);
  regionDrag={tool:sceneSelectTool,startX:e.clientX,startY:e.clientY,pts:[[e.clientX,e.clientY]],shift:!!e.shiftKey,alt:!!e.altKey,items,svg,moved:false,circleHits:new Set()};
  if(sceneSelectTool==='circle'){
   const cEl=document.createElementNS('http://www.w3.org/2000/svg','circle');
   cEl.setAttribute('cx',e.clientX);cEl.setAttribute('cy',e.clientY);cEl.setAttribute('r',CIRCLE_RADIUS);
   cEl.setAttribute('fill','rgba(96,165,250,0.12)');cEl.setAttribute('stroke','#facc15');cEl.setAttribute('stroke-width','1.5');cEl.setAttribute('stroke-dasharray','5 3');
   svg.appendChild(cEl);
   regionDrag.el=cEl;
   regionDrag.enclosed=new Set();
   for(const it of items){
    if(Math.hypot(it.cx-e.clientX,it.cy-e.clientY)<=CIRCLE_RADIUS)regionDrag.circleHits.add(it.id);
    if(circleHolds(it,e.clientX,e.clientY))regionDrag.enclosed.add(it.id);
   }
   applyRegionSelection([...regionDrag.circleHits],{shift:regionDrag.shift,alt:regionDrag.alt,enclosed:regionDrag.enclosed});
  }else if(sceneSelectTool==='box'){
   const rEl=document.createElementNS('http://www.w3.org/2000/svg','rect');
   rEl.setAttribute('fill','rgba(96,165,250,0.14)');rEl.setAttribute('stroke','#facc15');rEl.setAttribute('stroke-width','1.5');rEl.setAttribute('stroke-dasharray','5 3');
   svg.appendChild(rEl);
   regionDrag.el=rEl;
  }else if(sceneSelectTool==='lasso'){
   const pEl=document.createElementNS('http://www.w3.org/2000/svg','polygon');
   pEl.setAttribute('fill','rgba(96,165,250,0.14)');pEl.setAttribute('stroke','#facc15');pEl.setAttribute('stroke-width','1.5');pEl.setAttribute('stroke-dasharray','5 3');
   svg.appendChild(pEl);
   regionDrag.el=pEl;
  }
 }
});
window.addEventListener('pointermove',e=>{
 if(!regionDrag)return;
 const dx=e.clientX-regionDrag.startX,dy=e.clientY-regionDrag.startY;
 if(Math.hypot(dx,dy)>4)regionDrag.moved=true;
 if(regionDrag.tool==='box'&&regionDrag.el){
  const x=Math.min(regionDrag.startX,e.clientX),y=Math.min(regionDrag.startY,e.clientY);
  const w=Math.abs(dx),h=Math.abs(dy);
  regionDrag.el.setAttribute('x',x);regionDrag.el.setAttribute('y',y);
  regionDrag.el.setAttribute('width',w);regionDrag.el.setAttribute('height',h);
 }else if(regionDrag.tool==='circle'&&regionDrag.el){
  regionDrag.el.setAttribute('cx',e.clientX);regionDrag.el.setAttribute('cy',e.clientY);
  let added=false;
  for(const it of regionDrag.items){
   if(!regionDrag.circleHits.has(it.id)&&Math.hypot(it.cx-e.clientX,it.cy-e.clientY)<=CIRCLE_RADIUS){
    regionDrag.circleHits.add(it.id);added=true;
   }
   if(!regionDrag.enclosed.has(it.id)&&circleHolds(it,e.clientX,e.clientY)){regionDrag.enclosed.add(it.id);added=true;}
  }
  if(added)applyRegionSelection([...regionDrag.circleHits],{shift:regionDrag.shift,alt:regionDrag.alt,enclosed:regionDrag.enclosed});
 }else if(regionDrag.tool==='lasso'&&regionDrag.el){
  const last=regionDrag.pts[regionDrag.pts.length-1];
  if(!last||Math.hypot(e.clientX-last[0],e.clientY-last[1])>=4){
   regionDrag.pts.push([e.clientX,e.clientY]);
   regionDrag.el.setAttribute('points',regionDrag.pts.map(p=>p[0]+','+p[1]).join(' '));
  }
 }
});
window.addEventListener('pointerup',e=>{
 if(!regionDrag)return;
 const rd=regionDrag;regionDrag=null;
 rd.svg.style.display='none';rd.svg.innerHTML='';
 if(controls)controls.enabled=true;
 if(!rd.moved&&rd.tool!=='circle')return; // fall through to single-click pick
 importedPickStart=null;
 if(rd.tool==='box'){
  const bx1=Math.min(rd.startX,e.clientX),by1=Math.min(rd.startY,e.clientY);
  const bx2=Math.max(rd.startX,e.clientX),by2=Math.max(rd.startY,e.clientY);
  const hits=rd.items.filter(it=>it.maxX>=bx1&&it.minX<=bx2&&it.maxY>=by1&&it.minY<=by2).map(it=>it.id);
  const enclosed=new Set(rd.items.filter(it=>it.minX>=bx1&&it.maxX<=bx2&&it.minY>=by1&&it.maxY<=by2).map(it=>it.id));
  applyRegionSelection(hits,{shift:rd.shift,alt:rd.alt,enclosed});
 }else if(rd.tool==='lasso'&&rd.pts.length>=3){
  const hits=rd.items.filter(it=>it.screenPts.some(pt=>pointInPoly(pt[0],pt[1],rd.pts))).map(it=>it.id);
  const enclosed=new Set(rd.items.filter(it=>it.screenPts.every(pt=>pointInPoly(pt[0],pt[1],rd.pts))).map(it=>it.id));
  applyRegionSelection(hits,{shift:rd.shift,alt:rd.alt,enclosed});
 }
});
// The scene layer drawn at a pointer position, read from the picture itself: each layer's meshes are
// drawn in their own colour into a small target (only the pixel under the pointer). Used when the ray
// finds no layer although one is shown there (a Layout/Street mesh whose triangles the CPU ray misses).
// Surfaces that are not layers are skipped, as the ray pick skips them. Returns the layer's root or null
let gpuPickRT=null,gpuPickMat=null;
function gpuPickLayerAt(clientX,clientY,layerIds){
 if(!renderer||!world||!camera)return null;
 const r=renderer.domElement.getBoundingClientRect();
 const w=Math.max(1,Math.round(r.width)),h=Math.max(1,Math.round(r.height));
 const px=Math.floor(clientX-r.left),py=h-1-Math.floor(clientY-r.top);
 if(px<0||py<0||px>=w||py>=h)return null;
 const owners=[],ownerIndex=new Map(),meshOwner=new Map();
 world.traverse(o=>{
  if(!o.isMesh)return;
  let n=o;while(n&&!n.userData?.road_object)n=n.parent;
  for(let c=o;c;c=c.parent)if(c.userData?.rta_runtime)return;
  const cid=n?.userData.road_object.copy_id;
  if(cid==null||!layerIds.has(cid))return;
  if(!ownerIndex.has(n)){ownerIndex.set(n,owners.length+1);owners.push(n);}
  meshOwner.set(o,ownerIndex.get(n));
 });
 if(!owners.length)return null;
 if(!gpuPickRT)gpuPickRT=new THREE.WebGLRenderTarget(w,h);else if(gpuPickRT.width!==w||gpuPickRT.height!==h)gpuPickRT.setSize(w,h);
 if(!gpuPickMat){
  gpuPickMat=new THREE.ShaderMaterial({
   uniforms:{pickId:{value:new THREE.Vector3()},pickSkip:{value:0}},
   vertexShader:'#include <common>\nvoid main(){\n#include <begin_vertex>\n#include <project_vertex>\n}',
   fragmentShader:'uniform vec3 pickId;uniform float pickSkip;void main(){if(pickSkip>0.5)discard;gl_FragColor=vec4(pickId,1.0);}',
   side:THREE.DoubleSide
  });
 }
 gpuPickMat.onBeforeRender=(_r,_s,_c,_g,object)=>{
  const id=meshOwner.get(object)||0;
  gpuPickMat.uniforms.pickSkip.value=id?0:1;
  gpuPickMat.uniforms.pickId.value.set((id&255)/255,((id>>8)&255)/255,((id>>16)&255)/255);
  gpuPickMat.uniformsNeedUpdate=true;
 };
 const hidden=[];for(const c of scene.children)if(c!==world&&c.visible){c.visible=false;hidden.push(c);}
 const keep={rt:renderer.getRenderTarget(),shadows:renderer.shadowMap.autoUpdate,bg:scene.background,fog:scene.fog,over:scene.overrideMaterial,
  alpha:renderer.getClearAlpha(),colour:renderer.getClearColor(new THREE.Color())};
 const out=new Uint8Array(4);
 try{
  renderer.shadowMap.autoUpdate=false;scene.background=null;scene.fog=null;scene.overrideMaterial=gpuPickMat;
  gpuPickRT.scissor.set(px,py,1,1);gpuPickRT.scissorTest=true;
  renderer.setRenderTarget(gpuPickRT);renderer.setClearColor(0x000000,0);
  renderer.clear();renderer.render(scene,camera);
  renderer.readRenderTargetPixels(gpuPickRT,px,py,1,1,out);
 }finally{
  gpuPickRT.scissorTest=false;
  scene.overrideMaterial=keep.over;scene.background=keep.bg;scene.fog=keep.fog;renderer.shadowMap.autoUpdate=keep.shadows;
  renderer.setClearColor(keep.colour,keep.alpha);renderer.setRenderTarget(keep.rt);
  for(const c of hidden)c.visible=true;
 }
 const id=out[0]|(out[1]<<8)|(out[2]<<16);
 return id>0&&id<=owners.length?owners[id-1]:null;
}
document.querySelector('#pane-view3d').addEventListener('pointerup',e=>{
 // a Box/Circle/Lasso drag selects on its own (window pointerup, which runs after this); a plain click
 // in those modes (no drag, not Circle) picks the object under the pointer, as in Tweak
 if(regionDrag&&(regionDrag.moved||regionDrag.tool==='circle')){return;}
 const sceneDoc=activeSceneDoc();
 if(!sceneDoc||!world||!importedPickStart||e.target.tagName!=='CANVAS'||sceneTransformControls?.dragging)return;
 const start=importedPickStart;importedPickStart=null;
 if(Math.hypot(e.clientX-start[0],e.clientY-start[1])>5)return;
 const r=renderer.domElement.getBoundingClientRect(),ray=new THREE.Raycaster();
 ray.setFromCamera({x:(e.clientX-r.left)/r.width*2-1,y:-(e.clientY-r.top)/r.height*2+1},camera);
 // Skip invisible meshes (hidden layers or inactive project levels) so they never block visible objects behind them
 const allHits=ray.intersectObject(world,true);
 const isRuntime=o=>{for(let c=o;c;c=c.parent)if(c.userData?.rta_runtime)return true;return false;};
 const ownerOf=o=>{while(o&&!o.userData?.road_object)o=o.parent;return o;};
 const layerIds=new Set((sceneDoc.layers||[]).map(l=>l.id));
 const shown=allHits.filter(h=>h.object?.isMesh&&isNodeVisibleInScene(h.object)&&!isRuntime(h.object));
 // the nearest object of the scene's layers under the pointer: a surface in front of it that is not a
 // layer (a Layout surface, the generated road, an overlay) does not stop the click
 const layerHit=shown.find(h=>layerIds.has(ownerOf(h.object)?.userData.road_object.copy_id))||null;
 const meshHit=layerHit||shown[0]||null;
 // no layer along the ray: take the layer drawn under the pointer, if any (see gpuPickLayerAt)
 const drawnLayer=layerHit?null:gpuPickLayerAt(e.clientX,e.clientY,layerIds);
 const folHit=plants?.pick?.(ray.ray)||null;
 // a decal under the pointer (decals-3d.js marks the click): it is picked unless an object stands in
 // front of it, and then the surface it lies on is not picked with it
 const decalPick=e.rtaDecalPick;
 if(decalPick&&!decalPick.done){
  const near=Math.min(layerHit?layerHit.distance:Infinity,folHit?folHit.distance:Infinity);
  if(near<decalPick.distance-0.05)decalPick.done=true;
  else{decalPick.apply();return;}
 }
 if(folHit&&(!meshHit||folHit.distance<meshHit.distance)){
  const grp=(sceneDoc.foliage||[]).find(g=>g.object_id===folHit.object_id);
  if(e.altKey){
   if(grp)importedSceneUI.deselect?.('foliage:'+grp.id);
   if(selectedFoliageEntry===folHit.entry)selectedFoliageEntry=null;
   window.highlightSceneLayers?.(importedSceneUI.selectedIds||[]);
   window.syncSceneTransformGizmo?.();
   hideInfoCard();
   note(`Deselected foliage: ${folHit.name}.`);
   return;
  }
  selectedFoliageEntry=folHit.entry;
  if(grp)importedSceneUI.select('foliage:'+grp.id,false);
  else{importedSceneUI.clearSelection?.();window.syncSceneTransformGizmo?.();}
  hideInfoCard();showFoliageSelectionBox(folHit.entry);
  note(folHit.count>1?`Selected foliage scatter layer: ${folHit.name} (${folHit.count} copies). Use Move/Rotate/Scale gizmo to transform the whole scatter.`:`Selected individual plant: ${folHit.name}. Use Move/Rotate/Scale gizmo or open Scene layers.`);
  return;
 }
 selectedFoliageEntry=null;
 let n=drawnLayer||meshHit?.object;
 while(n&&!n.userData?.road_object)n=n.parent;
 if(n){
  const ro=n.userData.road_object;
  const cid=ro.copy_id;
  const inLayers=cid!=null&&(sceneDoc.layers||[]).some(l=>l.id===cid);
  if(!inLayers){
   if(!e.shiftKey&&!e.altKey){importedSceneUI.clearSelection?.();hideInfoCard();}
   note(`"${ro.name||'Object'}" is not a Scene Layers object (Layout surface / external import). Manage it in its panel or import via Import objects…`);
   return;
  }
  if(e.altKey){
   const removed=importedSceneUI.deselect?.(cid);
   const count=importedSceneUI.selectedIds?.length||0;
   if(removed){
    note(count?`Deselected ${ro.name} (${count} remaining selected).`:`Deselected ${ro.name}.`);
   }
   if(count!==1)hideInfoCard();
   return;
  }
  importedSceneUI.select(cid,e.shiftKey);
  const count=importedSceneUI.selectedIds?.length||1;
  note(count>1?`Selected ${count} objects (Shift+click to add · Alt+click to deselect).`:'Selected '+ro.name+'. Shift+click to add more · Alt+click to deselect.');
  if(!floorView&&count===1)showBuildingCard(ro);else hideInfoCard();
 }else if(!e.shiftKey&&!e.altKey){
  importedSceneUI.clearSelection?.();hideInfoCard();
 }
});
addEventListener('keydown',e=>{
 if(!is3DTabActive()||document.querySelector('dialog[open]'))return;
 if(e.target?.closest?.('input,textarea,select,[contenteditable]'))return;
 const sceneDoc=activeSceneDoc();
 if(e.key==='Delete'&&decals3D?.hasSelection?.()){e.preventDefault();decals3D.deleteSelected();return;}
 if(e.key==='Delete'&&sceneDoc){e.preventDefault();importedSceneUI.removeSelected();return;}
 if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&e.key.toLowerCase()==='z'&&!e.defaultPrevented&&sceneDoc&&importedSceneUI.deletedCount>0){
  e.preventDefault();
  importedSceneUI.restoreLastDeleted();
 }
});
walkSim=createWalkSim(THREE,{
 TransformControls,host,
 renderer:()=>renderer,camera:()=>camera,controls:()=>controls,world:()=>world,
 colliders:()=>[...new Set([world,roadShown()?roadObjects?.root:null].filter(Boolean))],
 doc:()=>importedSceneUI?.current||null,
 note:(text,warn)=>note(text,warn),invalidate:()=>{accDirty=true;},
 hidden:()=>!!((photo&&photo.on)||CAPTURE.busy||webExporting||!is3DTabActive()),
 floorView:()=>floorView,
 transformMode:()=>sceneTransformMode,
 otherGizmo:()=>!!(sceneTransformControls&&(sceneTransformControls.dragging||sceneTransformControls.axis!==null)),
 clearSelection:()=>{selectedFoliageEntry=null;importedSceneUI?.clearSelection?.();if(decals3D?.hasSelection?.())decals3D.clearSelection();window.highlightSceneLayers?.([]);hideInfoCard();window.syncSceneTransformGizmo?.();},
 onSelect:()=>{importedSceneUI?.selectCharacterLayer?.();},
 beforePlay:()=>{focusFlight++;keys.clear();hideInfoCard();selectedFoliageEntry=null;importedSceneUI?.clearSelection?.();if(decals3D?.hasSelection?.())decals3D.clearSelection();window.highlightSceneLayers?.([]);window.syncSceneTransformGizmo?.();},
 interior:{start:cam=>playInterior(cam),stop:()=>interiorRT?.end()},
 index:()=>indexScene()
});
window.rta3DWalkSim=walkSim;
window.__rtaWalkSim=walkSim;
// Export scene / Export selected (right-click): the view rests while its window is open, meshlets give back the whole meshes
const modelExport=createModelExport(THREE,{
 roots:()=>[...new Set([world,...getSeaExportObjects(),roadShown()?roadObjects?.root:null].filter(Boolean))],
 api:()=>importedSceneUI,
 plants:()=>plants,
 selectedPlant:()=>selectedFoliageEntry,
 sceneName:()=>importedSceneUI?.current?.name||'',
 refuse:()=>!world?'Open a scene first.':floorView?'Close the floor view first: the export takes whole buildings.':walkSim?.on?'Stop the walk simulation first.':(photo&&photo.on)?'Close the photo first.':(CAPTURE.busy||webExporting)?'Wait for the current export to finish.':null,
 busy:on=>{modelExporting=!!on;if(on)meshletCtrl?.setPaused(true);else accDirty=true;},
 note:(text,warn)=>note(text,warn)
});
window.rta3DModelExport=modelExport;
window.rtaViewportContextMenu=setupViewportContextMenu({
 host:document.querySelector('#view3d')||document.querySelector('#pane-view3d'),
 getSceneAPI:()=>importedSceneUI,
 focusView:(view,ids)=>window.focus3DCameraView?.(view,ids),
 is3DActive:is3DTabActive,
 walkSim:(x,y)=>walkSim.menuItems(x,y),
 exportItems:ctx=>modelExport.menuItems(ctx)
});

// Camera clip controls. In Auto the fields show the values in use, so they can be copied into Manual.
let clipShownAt=0;
const fmtClip=v=>v>=100?String(Math.round(v)):v>=1?v.toFixed(2).replace(/\.?0+$/,''):v.toFixed(3).replace(/0+$/,'');
function clipReadout(force=false){
  const now=performance.now();if(!force&&now-clipShownAt<400)return;clipShownAt=now;
  const mode=$('#clipMode');if(!mode||!camera)return;const clip=sceneDepth.clip;
  if(document.activeElement!==mode)mode.value=clip.mode;
  for(const [id,value] of [['#clipNear',clip.mode==='manual'?clip.near:camera.near],['#clipFar',clip.mode==='manual'?clip.far:camera.far]]){const el=$(id);if(document.activeElement!==el&&el.value!==fmtClip(value))el.value=fmtClip(value);if(el.disabled!==(clip.mode!=='manual'))el.disabled=clip.mode!=='manual';}
  const now2=`Now: near ${fmtClip(camera.near)} m · far ${fmtClip(camera.far)} m`+(clip.mode==='auto'?' (auto)':''),shown=$('#clipNow');if(shown.textContent!==now2)shown.textContent=now2;   // only changes are written
}
function setClip(change){
  const clip=sceneDepth.setClip(change);try{localStorage.setItem('rta-camera-clip',JSON.stringify(clip));}catch{}
  sceneDepth.update();clipReadout(true);
}
$('#clipMode')?.addEventListener('change',()=>{const mode=$('#clipMode').value;setClip(mode==='manual'&&sceneDepth.clip.mode==='auto'?{mode,near:+camera.near.toFixed(3)||1,far:Math.round(camera.far)}:{mode});});
$('#clipNear')?.addEventListener('change',()=>setClip({near:+$('#clipNear').value}));
$('#clipFar')?.addEventListener('change',()=>setClip({far:+$('#clipFar').value}));

// --- 3D Tab Scene assets (Individual / Array / Spline layers on layout or generated scene) ---
{
  const LAYER_KEY = 'rta.assetLayers';
  let v3Active = false, v3ArrayStart = null, v3Spline = [], v3Down = null, previewGroup = null;
  const commitLayers = (layers, selectId = window.roadSelectedAssetLayer) => {
    window.roadAssetLayers = layers;
    window.roadSelectedAssetLayer = layers.some(l => l.id === selectId) ? selectId : (layers[0]?.id || null);
    window.roadSceneAssets = flattenAssetLayers(layers);
    try { localStorage.setItem(LAYER_KEY, JSON.stringify(layers)); } catch {}
    window.dispatchEvent(new CustomEvent('road-assets-changed'));
  };
  const drawSplinePreview = () => {
    if (previewGroup) { scene.remove(previewGroup); previewGroup.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); previewGroup = null; }
    if (!v3Spline.length) return;
    previewGroup = new THREE.Group(); previewGroup.name = 'AssetSplinePreview';
    const dotGeo = new THREE.SphereGeometry(0.45, 12, 8), dotMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    for (const p of v3Spline) {
      const d = new THREE.Mesh(dotGeo, dotMat); d.position.set(p[0], (p[2] || 0) + 0.35, p[1]); previewGroup.add(d);
    }
    if (v3Spline.length >= 2) {
      const pts2d = sampleSpline2D(v3Spline.map(p => [p[0], p[1]]), 16);
      const yBase = v3Spline[0][2] || 0;
      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts2d.map(q => new THREE.Vector3(q[0], yBase + 0.25, q[1])));
      previewGroup.add(new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0x22d3ee })));
    }
    scene.add(previewGroup);
  };
  const syncV3UI = () => {
    const mode = $('#v3ScatterMode')?.value || 'individual';
    if ($('#v3AssetCountRow')) $('#v3AssetCountRow').hidden = mode === 'individual';
    if ($('#v3AssetGapRow')) $('#v3AssetGapRow').hidden = mode !== 'array';
    if ($('#v3AssetGap')) $('#v3AssetGap').disabled = mode !== 'array';
    if ($('#btnV3AssetPlace')) {
      $('#btnV3AssetPlace').setAttribute('aria-pressed', String(v3Active));
      $('#btnV3AssetPlace').textContent = v3Active ? (mode === 'spline' ? 'Drawing spline…' : 'Placing… (click 3D)') : 'Place / Draw on layout';
    }
    if ($('#btnV3AssetFinish')) $('#btnV3AssetFinish').hidden = !(v3Active && mode === 'spline' && v3Spline.length >= 2);
    const layers = window.roadAssetLayers || [];
    const n = (window.roadSceneAssets || []).length;
    if ($('#v3AssetCountLabel')) $('#v3AssetCountLabel').textContent = layers.length ? `${layers.length} layer${layers.length === 1 ? '' : 's'} · ${n}` : '';
    if ($('#v3AssetNote')) $('#v3AssetNote').textContent = v3Active
      ? (mode === 'individual' ? 'Click on the 3D layout to place an asset.'
        : mode === 'array' ? (v3ArrayStart ? 'Click a second point on the layout to set array direction.' : 'Click the start point on the layout.')
        : `Click points along the path (${v3Spline.length} points), then press Finish spline.`)
      : '';
    const listEl = $('#v3LayerList');
    if (listEl) {
      listEl.replaceChildren(...layers.map(l => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'bd-item';
        b.setAttribute('aria-pressed', String(l.id === window.roadSelectedAssetLayer));
        b.innerHTML = `<span>${l.name}</span><small>${(l.items || []).length}</small>`;
        b.onclick = () => { window.roadSelectedAssetLayer = l.id; syncV3UI(); window.dispatchEvent(new CustomEvent('road-assets-changed')); };
        return b;
      }));
    }
    const sel = layers.find(l => l.id === window.roadSelectedAssetLayer);
    const editBox = $('#v3LayerEdit');
    if (editBox) {
      editBox.hidden = !sel;
      if (sel) {
        $('#v3EditName').value = sel.name || '';
        $('#v3EditKind').value = sel.kind || 'street_lamp';
        $('#v3EditCountRow').hidden = sel.mode === 'individual';
        $('#v3EditGapRow').hidden = sel.mode !== 'array';
        $('#v3EditGap').disabled = sel.mode !== 'array';
        $('#v3EditCount').value = sel.count || 1;
        $('#v3EditGap').value = sel.gap || 18;
        $('#v3EditRot').value = sel.rotationDeg || 0;
        $('#v3EditOffX').value = sel.offsetX || 0;
        $('#v3EditOffZ').value = sel.offsetZ || 0;
        $('#v3EditY').value = sel.y || 0;
      }
    }
  };
  const updateSelected = patch => {
    const layers = (window.roadAssetLayers || []).map(l => l.id === window.roadSelectedAssetLayer ? recomputeLayerItems({ ...l, ...patch }) : l);
    commitLayers(layers, window.roadSelectedAssetLayer);
  };
  window.addEventListener('road-assets-changed', () => {
    buildLamps(baseLampDefs);
    syncV3UI();
  });
  $('#v3ScatterMode')?.addEventListener('change', () => { v3ArrayStart = null; v3Spline = []; drawSplinePreview(); syncV3UI(); });
  $('#btnV3AssetPlace')?.addEventListener('click', () => { v3Active = !v3Active; v3ArrayStart = null; v3Spline = []; drawSplinePreview(); syncV3UI(); });
  $('#btnV3AssetFinish')?.addEventListener('click', () => {
    if (v3Spline.length < 2) return;
    const y = v3Spline[0][2] || 0;
    const layer = createAssetLayer({
      kind: $('#v3AssetKind').value, mode: 'spline',
      count: Number($('#v3AssetCount').value) || 5,
      points: v3Spline.map(p => [p[0], p[1]]), y,
    });
    v3Spline = []; v3Active = false; drawSplinePreview();
    commitLayers([...(window.roadAssetLayers || []), layer], layer.id);
  });
  $('#btnV3AssetUndo')?.addEventListener('click', () => {
    commitLayers((window.roadAssetLayers || []).slice(0, -1), null);
  });
  $('#btnV3AssetClear')?.addEventListener('click', () => {
    v3ArrayStart = null; v3Spline = []; v3Active = false; drawSplinePreview();
    commitLayers([], null);
  });
  $('#v3EditName')?.addEventListener('input', () => updateSelected({ name: $('#v3EditName').value }));
  $('#v3EditKind')?.addEventListener('change', () => updateSelected({ kind: $('#v3EditKind').value }));
  $('#v3EditCount')?.addEventListener('change', () => updateSelected({ count: Math.max(1, Math.min(500, Math.round(Number($('#v3EditCount').value) || 1))) }));
  $('#v3EditGap')?.addEventListener('change', () => updateSelected({ gap: Math.max(0.5, Number($('#v3EditGap').value) || 18) }));
  $('#v3EditRot')?.addEventListener('change', () => updateSelected({ rotationDeg: Number($('#v3EditRot').value) || 0 }));
  $('#v3EditOffX')?.addEventListener('change', () => updateSelected({ offsetX: Number($('#v3EditOffX').value) || 0 }));
  $('#v3EditOffZ')?.addEventListener('change', () => updateSelected({ offsetZ: Number($('#v3EditOffZ').value) || 0 }));
  $('#v3EditY')?.addEventListener('change', () => updateSelected({ y: Number($('#v3EditY').value) || 0 }));
  $('#btnV3DeleteLayer')?.addEventListener('click', () => {
    commitLayers((window.roadAssetLayers || []).filter(l => l.id !== window.roadSelectedAssetLayer), null);
  });
  const rayHit = e => {
    if (!renderer) return null;
    const r = renderer.domElement.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera({ x: (e.clientX - r.left) / r.width * 2 - 1, y: -(e.clientY - r.top) / r.height * 2 + 1 }, camera);
    const targets = [world, ground].filter(Boolean);
    const hit = ray.intersectObjects(targets, true)[0];
    if (hit) return hit.point;
    const pt = new THREE.Vector3();
    return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), pt);
  };
  document.querySelector('#pane-view3d')?.addEventListener('pointerdown', e => {
    if (v3Active && e.target === renderer?.domElement && e.button === 0) v3Down = [e.clientX, e.clientY];
  });
  document.querySelector('#pane-view3d')?.addEventListener('pointerup', e => {
    if (!v3Active || !v3Down || e.target !== renderer?.domElement) return;
    const [sx, sy] = v3Down; v3Down = null;
    if (Math.hypot(e.clientX - sx, e.clientY - sy) > 5) return;
    const pt = rayHit(e); if (!pt) return;
    const mode = $('#v3ScatterMode').value, kind = $('#v3AssetKind').value;
    if (mode === 'individual') {
      const layer = createAssetLayer({ kind, mode: 'individual', points: [[pt.x, pt.z]], y: pt.y });
      commitLayers([...(window.roadAssetLayers || []), layer], layer.id);
    } else if (mode === 'array') {
      if (!v3ArrayStart) { v3ArrayStart = [pt.x, pt.z, pt.y]; syncV3UI(); }
      else {
        const layer = createAssetLayer({
          kind, mode: 'array', count: Number($('#v3AssetCount').value) || 5, gap: Number($('#v3AssetGap').value) || 18,
          points: [[v3ArrayStart[0], v3ArrayStart[1]], [pt.x, pt.z]], y: v3ArrayStart[2],
        });
        v3ArrayStart = null; v3Active = false;
        commitLayers([...(window.roadAssetLayers || []), layer], layer.id);
      }
    } else if (mode === 'spline') {
      v3Spline.push([pt.x, pt.z, pt.y]);
      drawSplinePreview(); syncV3UI();
    }
  });
  syncV3UI();
}

queueMicrotask(() => {
  installPanelSearch(document.querySelector('#pane-generate > aside.left'), 'Search Generate features…');
  installPanelSearch(document.querySelector('#pane-view3d > aside.left'), 'Search 3D features…');
});
