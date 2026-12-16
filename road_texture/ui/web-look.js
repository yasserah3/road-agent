// The look (film response, exposure, white balance, contrast, colour grading and LUT) as one
// full-screen pass: shared by the 3D tab's Look panel (look.js) and the exported HTML viewer, so an
// export looks exactly as the 3D tab. Imports only 'three'; embedded in exports as a library.
import * as THREE from 'three';
import { LUMEN_VERT, LUMEN_FRAG, normalizeLumenSettings, needsDepthBufferForLumen, isLumenActiveNow } from './lumen-pass.js';

export const LOOK_VERT = `
precision highp float;
uniform mat4 modelViewMatrix; uniform mat4 projectionMatrix;
in vec3 position; in vec2 uv;
out vec2 vUv;
void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

export const LOOK_FRAG = `
precision highp float;
precision highp sampler3D;
uniform sampler2D tDiffuse;
uniform vec2 texel;
uniform vec3 wb;
uniform float sharpen, contrast, brightness, highlights, shadows, saturation, split, fade, vignette, grain, seed, aspect;
uniform float shafts, sunSeen; uniform vec2 sunUv; uniform vec3 shaftTint;
uniform vec3 splitShadows, splitHighlights;
#ifdef USE_LUT
uniform sampler3D tLut; uniform float lutSize, lutMix; uniform vec3 lutMin, lutMax;
#endif
#include <tonemapping_pars_fragment>
#include <colorspace_pars_fragment>
in vec2 vUv;
out vec4 outColor;
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

// the scene's light (linear) to the picture's tones (sRGB, 0..1): white balance,
// exposure (in toneMappingExposure) and the film response
vec3 film(vec3 c){
  c = max(c * wb, 0.0);
  #if defined(LOOK_AGX)
    c = AgXToneMapping(c);
  #elif defined(LOOK_NEUTRAL)
    c = NeutralToneMapping(c);
  #else
    c = ACESFilmicToneMapping(c);
  #endif
  return clamp(sRGBTransferOETF(vec4(c, 1.0)).rgb, 0.0, 1.0);
}
// the scene's light at a point: anything not a number (a stray, too bright sample) as black
vec3 src(vec2 at){
  vec3 c = texture(tDiffuse, at).rgb;
  if(any(isnan(c)) || any(isinf(c)) || !all(lessThan(abs(c), vec3(1.0e30)))) c = vec3(0.0);
  return clamp(c, 0.0, 6.0e4);
}
float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
// light shafts: the sun's rays through the haze, where the sky shows between buildings and trees.
// The bright sky round the sun, gathered along the line from each pixel to the sun (light scattering
// in screen space), falls off away from it; what blocks the sky (a building, a tree) breaks the rays.
vec3 shaftLight(){
  vec2 d = sunUv - vUv;
  const int N = 64;
  vec2 stepUv = d / float(N);
  // a fixed, evenly spread offset per pixel (interleaved gradient noise): no grain, no crawl
  float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec2 at = vUv + stepUv * j;
  vec3 sum = vec3(0.0); float w = 1.0, wsum = 0.0;
  for(int i = 0; i < N; i++){
    vec3 s = src(at);
    float l = dot(s, LUMA) * toneMappingExposure;
    sum += min(s, vec3(8.0 / max(toneMappingExposure, 1e-4))) * smoothstep(0.9, 2.6, l) * w;
    wsum += w; w *= 0.975; at += stepUv;
  }
  float fall = exp(-2.2 * length(d * vec2(aspect, 1.0)));
  return sum / wsum * fall * shafts * sunSeen * shaftTint * 0.45;
}

void main(){
  vec3 lin = src(vUv);
  if(shafts > 0.0 && sunSeen > 0.0) lin += shaftLight();
  vec3 c = film(lin);
  if(sharpen > 0.0){
    vec3 n = film(src(vUv + vec2(texel.x, 0.0))) + film(src(vUv - vec2(texel.x, 0.0)))
           + film(src(vUv + vec2(0.0, texel.y))) + film(src(vUv - vec2(0.0, texel.y)));
    c = clamp(c + sharpen * (c - 0.25 * n), 0.0, 1.0);
  }
  #ifdef USE_LUT
    vec3 at = clamp((c - lutMin) / (lutMax - lutMin), 0.0, 1.0);
    c = mix(c, clamp(texture(tLut, at * ((lutSize - 1.0) / lutSize) + 0.5 / lutSize).rgb, 0.0, 1.0), lutMix);
  #endif
  // shadows and highlights: lifted or lowered, the ends (black, white) kept
  vec3 sh = c * (1.0 - c) * (1.0 - c) * 6.75, hi = c * c * (1.0 - c) * 6.75;
  c = clamp(c + 0.14 * shadows * sh + 0.14 * highlights * hi, 0.0, 1.0);
  // contrast: an S round the middle grey (or its reverse), black and white kept
  float k = exp2(contrast);
  c = mix(0.5 * pow(2.0 * c, vec3(k)), 1.0 - 0.5 * pow(2.0 - 2.0 * c, vec3(k)), step(0.5, c));
  // brightness: the middle tones brighter or darker
  c = pow(c, vec3(exp2(-brightness)));
  // saturation, then split toning: a colour in the shadows, another in the highlights
  float l = dot(c, LUMA);
  c = max(mix(vec3(l), c, saturation), 0.0);
  l = dot(c, LUMA);
  c += split * ((1.0 - l) * (1.0 - l) * (splitShadows - dot(splitShadows, LUMA))
              + l * l * (splitHighlights - dot(splitHighlights, LUMA)));
  // fade: black lifted to grey, as on old prints
  c = fade + clamp(c, 0.0, 1.0) * (1.0 - fade);
  // vignette: darker towards the corners
  vec2 d = (vUv - 0.5) * vec2(aspect, 1.0) / (0.5 * sqrt(aspect * aspect + 1.0));
  c *= 1.0 - vignette * pow(smoothstep(0.25, 1.0, length(d)), 1.6);
  // film grain (most in the middle tones), and a touch of dither against banding in the sky
  vec2 p = gl_FragCoord.xy;
  float t = hash(p + seed * vec2(37.1, 17.3)) + hash(p * 1.37 + seed * vec2(11.7, 59.2)) - 1.0;
  l = dot(c, LUMA);
  c += t * (grain * 0.16 * (0.25 + 3.0 * l * (1.0 - l)) + 0.6 / 255.0);
  outColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

export const LOOK_NEUTRAL = {
  film: 'agx', exposure: 0, contrast: 0, brightness: 0, highlights: 0, shadows: 0, saturation: 1,
  warmth: 0, tint: 0, split: 0, split_shadows: '#2f6f86', split_highlights: '#f2a65a',
  fade: 0, vignette: 0, sharpen: 0, grain: 0, glow: 1, lut: null, lut_mix: 1, shafts: 0,
};
export const LOOK_PRESETS = {
  neutral: { label: 'Neutral', settings: { ...LOOK_NEUTRAL } },
  warm_archviz: { label: 'Warm ArchViz', settings: { ...LOOK_NEUTRAL, warmth: 0.28, contrast: 0.12, highlights: -0.1, shadows: 0.12, saturation: 1.08, vignette: 0.15 } },
  cool_modern: { label: 'Cool Modern', settings: { ...LOOK_NEUTRAL, warmth: -0.22, tint: -0.05, contrast: 0.16, saturation: 0.94, sharpen: 0.18, vignette: 0.12 } },
  golden_film: { label: 'Golden Film', settings: { ...LOOK_NEUTRAL, film: 'aces', warmth: 0.35, contrast: 0.18, saturation: 1.15, split: 0.35, split_shadows: '#1f4b6e', split_highlights: '#f6b26b', fade: 0.08, vignette: 0.25 } },
  crisp_day: { label: 'Crisp Daylight', settings: { ...LOOK_NEUTRAL, contrast: 0.14, brightness: 0.05, saturation: 1.1, sharpen: 0.25, highlights: -0.15, shadows: 0.15 } },
  night_cinema: { label: 'Night Cinema', settings: { ...LOOK_NEUTRAL, film: 'aces', warmth: -0.15, contrast: 0.22, saturation: 1.05, split: 0.4, split_shadows: '#1a3a5c', split_highlights: '#ffaa5e', vignette: 0.35, fade: 0.06 } },
  high_contrast: { label: 'High Contrast', settings: { ...LOOK_NEUTRAL, contrast: 0.35, highlights: 0.1, shadows: -0.15, saturation: 1.12, vignette: 0.2 } },
};
const hex = h => new THREE.Color().setStyle(h, THREE.SRGBColorSpace).getRGB(new THREE.Color(), THREE.SRGBColorSpace);

export function lookUniforms(){
  return {
    tDiffuse: { value: null }, toneMappingExposure: { value: 1 }, texel: { value: new THREE.Vector2() }, wb: { value: new THREE.Vector3(1, 1, 1) },
    sharpen: { value: 0 }, contrast: { value: 0 }, brightness: { value: 0 }, highlights: { value: 0 }, shadows: { value: 0 },
    saturation: { value: 1 }, split: { value: 0 }, splitShadows: { value: new THREE.Vector3() }, splitHighlights: { value: new THREE.Vector3() },
    fade: { value: 0 }, vignette: { value: 0 }, grain: { value: 0 }, seed: { value: 0 }, aspect: { value: 1 },
    shafts: { value: 0 }, sunSeen: { value: 0 }, sunUv: { value: new THREE.Vector2(0.5, 0.5) }, shaftTint: { value: new THREE.Vector3(1, 0.92, 0.8) },
    tLut: { value: null }, lutSize: { value: 2 }, lutMix: { value: 1 }, lutMin: { value: new THREE.Vector3(0, 0, 0) }, lutMax: { value: new THREE.Vector3(1, 1, 1) },
  };
}
// The settings into the shader's uniforms (any not given: neutral).
export function applyLookSettings(u, s){
  const L = { ...LOOK_NEUTRAL, ...s };
    // white balance: warmer (more red, less blue) or cooler; tint: magenta or green;
    // kept at the same brightness
    const w = L.warmth * 0.22, t = L.tint * 0.16;
    const g = [1 + w, 1 - t, 1 - w];
    const y = 0.2126 * g[0] + 0.7152 * g[1] + 0.0722 * g[2];
    u.wb.value.set(g[0] / y, g[1] / y, g[2] / y);
    u.sharpen.value = Math.max(0, L.sharpen) * 1.2;
    u.contrast.value = L.contrast * 0.8;
    u.brightness.value = L.brightness * 0.6;
    u.highlights.value = L.highlights; u.shadows.value = L.shadows;
    u.saturation.value = Math.max(0, L.saturation);
    u.split.value = Math.max(0, L.split) * 0.35;
    const a = hex(L.split_shadows), b = hex(L.split_highlights);
    u.splitShadows.value.set(a.r, a.g, a.b); u.splitHighlights.value.set(b.r, b.g, b.b);
    u.fade.value = Math.max(0, L.fade) * 0.22;
    u.vignette.value = Math.min(1, Math.max(0, L.vignette)) * 0.85;
    u.grain.value = Math.max(0, L.grain);
    u.lutMix.value = Math.min(1, Math.max(0, L.lut_mix));
    u.shafts.value = Math.min(2, Math.max(0, +L.shafts || 0));
  return L;
}
// Where the sun is on the screen (for the light shafts): light the directional light that is the
// sun (its position towards its target), camera: the view. sunSeen fades out as the sun leaves the
// picture or goes behind the camera, and at night.
const sunDir = new THREE.Vector3(), sunAt = new THREE.Vector3(), camDir = new THREE.Vector3();
export function placeSun(u, light, camera){
  if(!light || !camera || !(u.shafts.value > 0)){ u.sunSeen.value = 0; return; }
  light.updateMatrixWorld(); light.target?.updateMatrixWorld?.();
  sunDir.setFromMatrixPosition(light.matrixWorld).sub(sunAt.setFromMatrixPosition(light.target ? light.target.matrixWorld : new THREE.Matrix4())).normalize();
  camera.getWorldDirection(camDir);
  const facing = sunDir.dot(camDir);
  if(facing <= 0.05 || sunDir.y < -0.02 || !(light.intensity > 0)){ u.sunSeen.value = 0; return; }
  sunAt.copy(camera.position).addScaledVector(sunDir, Math.max(100, camera.far * 0.5)).project(camera);
  u.sunUv.value.set(sunAt.x * 0.5 + 0.5, sunAt.y * 0.5 + 0.5);
  const off = Math.max(Math.abs(sunAt.x), Math.abs(sunAt.y));
  u.sunSeen.value = THREE.MathUtils.smoothstep(facing, 0.05, 0.35) * (1 - THREE.MathUtils.smoothstep(off, 1.0, 2.2)) * THREE.MathUtils.smoothstep(sunDir.y, -0.02, 0.08);
  const c = light.color; u.shaftTint.value.set(c.r, c.g, c.b).multiplyScalar(1 / Math.max(c.r, c.g, c.b, 1e-3));
}
export function findSun(scene){
  let best = null; scene?.traverse(o => { if(o.isDirectionalLight && o.visible && (!best || o.intensity > best.intensity)) best = o; });
  return best;
}

// Sharp when still: while the camera rests, each frame is drawn shifted by a fraction of a pixel
// (a Halton pattern) and averaged into the picture, so after `frames` frames it is supersampled:
// thin lines, railings, fine textures and the edges inside surfaces come out clean. Then it is shown
// as it is, without drawing the scene again, until something moves. rolling: keep blending (an
// animated scene, such as water), at a 1/frames share a frame.
const ACC_VERT = 'precision highp float; in vec3 position; out vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const ACC_FRAG = 'precision highp float; uniform sampler2D prev, cur; uniform float k; in vec2 vUv; out vec4 outColor; void main(){ outColor = mix(texture(prev, vUv), texture(cur, vUv), k); }';
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
export function createAccumulator(THREE, {frames = 16} = {}){
  const make = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  let a = make(), b = make(), n = 0, key = '', keep = null;
  const mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: ACC_VERT, fragmentShader: ACC_FRAG, depthTest: false, depthWrite: false,
    uniforms: { prev: { value: null }, cur: { value: null }, k: { value: 1 } } });
  const quad = new THREE.Mesh(new THREE.BufferGeometry(), mat), screen = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  quad.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3)); quad.frustumCulled = false;
  const draw = (target, prev, cur, k) => { mat.uniforms.prev.value = prev; mat.uniforms.cur.value = cur; mat.uniforms.k.value = k; const was = renderer0.getRenderTarget(); renderer0.setRenderTarget(target); renderer0.render(quad, screen); renderer0.setRenderTarget(was); };
  let renderer0 = null;
  return {
    frames, rolling: false,
    get index(){ return n; }, get done(){ return !this.rolling && n >= frames; },
    // where things stand: anything moved or changed (dirty) starts again
    check(camera, size, dirty){
      camera.updateMatrixWorld();
      const k = camera.matrixWorld.elements.map(v => v.toFixed(5)).join() + '|' + camera.projectionMatrix.elements.map(v => v.toFixed(6)).join() + '|' + size.x + 'x' + size.y;
      if (dirty || k !== key) { n = 0; key = k; }
      return n;
    },
    // this frame's shift (none for the first): onto the projection itself, so other projection
    // changes (straight verticals) keep
    jitter(camera, size){
      keep = camera.projectionMatrix.clone();
      if (n === 0) return;
      const i = (n % 64) + 1, x = halton(i, 2) - .5, y = halton(i, 3) - .5;
      if (camera.isOrthographicCamera) {
        camera.projectionMatrix.elements[12] += 2 * x / size.x;
        camera.projectionMatrix.elements[13] += 2 * y / size.y;
      } else {
        camera.projectionMatrix.elements[8] += 2 * x / size.x;
        camera.projectionMatrix.elements[9] += 2 * y / size.y;
      }
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    },
    unjitter(camera){ if (keep) { camera.projectionMatrix.copy(keep); camera.projectionMatrixInverse.copy(keep).invert(); keep = null; } },
    // the frame's finished picture, added in
    add(renderer, texture, size){
      renderer0 = renderer;
      if (a.width !== size.x || a.height !== size.y) { a.setSize(size.x, size.y); b.setSize(size.x, size.y); n = 0; }
      const k = n === 0 ? 1 : this.rolling ? Math.max(1 / frames, 1 / (n + 1)) : 1 / (n + 1);
      draw(b, a.texture, texture, k); const t = a; a = b; b = t; n++;
    },
    // the picture to the screen
    present(renderer){ renderer0 = renderer; draw(null, a.texture, a.texture, 0); },
    reset(){ n = 0; },
    dispose(){ a.dispose(); b.dispose(); mat.dispose(); quad.geometry.dispose(); },
  };
}

export function lookDefines(film, lut){
  const name = { agx: 'LOOK_AGX', neutral: 'LOOK_NEUTRAL', aces: 'LOOK_ACES' }[film] || 'LOOK_AGX';
  return lut ? { [name]: '', USE_LUT: '' } : { [name]: '' };
}
export function lutTexture(half, size){
  const texture = new THREE.Data3DTexture(half, size, size, size);
  texture.format = THREE.RGBAFormat; texture.type = THREE.HalfFloatType;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.wrapS = texture.wrapT = texture.wrapR = THREE.ClampToEdgeWrapping;
  texture.unpackAlignment = 1; texture.needsUpdate = true;
  return texture;
}

// For export: the look's settings and its LUT (half floats, base64).
export function captureLook(settings, lut){
  const out = { settings: { ...LOOK_NEUTRAL, ...settings } };
  const data = lut?.texture?.image?.data;
  if(lut && data){
    const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    let binary = ''; for(let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
    out.lut = { size: lut.size, min: [...lut.min], max: [...lut.max], half: btoa(binary) };
  }
  return out;
}

// The exported viewer: the scene renders into a high-precision picture, then the look turns it
// into the final picture. It reads the renderer's exposure every frame, so lighting changes
// (time of day, sky, exposure) keep the look.

const WEB_DOF_FRAG = `
precision highp float;
uniform sampler2D tDiffuse, tDepth;
uniform vec2 texel;
uniform float near, far, focus, lensF, aperture, filmH, maxCoc, reversedDepth;
in vec2 vUv;
out vec4 outColor;
float viewZ(vec2 at){
  float d=texture(tDepth,at).x;
  return reversedDepth>0.5 ? near*far/max(near+d*(far-near),1e-6) : near*far/max(far-d*(far-near),1e-6);
}
float coc(float z){return clamp(0.5*aperture*lensF*(z-focus)/max(z*(focus-lensF),1e-6)/filmH/texel.y,-maxCoc,maxCoc);}
vec3 src(vec2 at){vec3 c=texture(tDiffuse,at).rgb;if(any(isnan(c))||any(isinf(c)))c=vec3(0.0);return clamp(c,0.0,6.0e4);}
void main(){
  float zc=viewZ(vUv),cc=coc(zc);vec3 sum=src(vUv);float weight=1.0;
  const int N=40;
  for(int i=1;i<N;i++){
    float r=sqrt(float(i)/float(N))*maxCoc,a=float(i)*2.39996323;
    vec2 at=vUv+vec2(cos(a),sin(a))*r*texel;
    float zs=viewZ(at),cs=coc(zs);
    float reach=zs>zc?min(abs(cs),abs(cc)):abs(cs);
    float w=smoothstep(r-1.0,r+0.5,reach);
    sum+=src(at)*w;weight+=w;
  }
  outColor=vec4(sum/weight,1.0);
}`;

export function createWebLook(THREE, renderer, look, {mobile = false, dof = null, sharp = null, lumen = null} = {}){
  const dofEnabled = !!dof?.on && !mobile;
  let lumenCfg = lumen ? normalizeLumenSettings(lumen) : null;
  let lumenNeedsGBuffer = !mobile && !!lumenCfg && needsDepthBufferForLumen(lumenCfg);
  if(!look?.settings && !dofEnabled && !lumenNeedsGBuffer) return null;
  const uniforms = lookUniforms(), settings = applyLookSettings(uniforms, look?.settings || {});
  let lut = null;
  if(look?.lut?.half){
    const binary = atob(look.lut.half), bytes = new Uint8Array(binary.length);
    for(let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    lut = lutTexture(new Uint16Array(bytes.buffer), look.lut.size);
    uniforms.tLut.value = lut; uniforms.lutSize.value = look.lut.size;
    uniforms.lutMin.value.fromArray(look.lut.min); uniforms.lutMax.value.fromArray(look.lut.max);
  }
  const material = new THREE.RawShaderMaterial({ name: 'LookShader', uniforms, vertexShader: LOOK_VERT, fragmentShader: LOOK_FRAG,
    glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, defines: lookDefines(settings.film, !!lut) });
  const quad = new THREE.Mesh(new THREE.BufferGeometry(), material), screen = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  quad.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3));
  quad.geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2));
  quad.frustumCulled = false;
  const size = new THREE.Vector2();
  // Mobile GPUs pay a large memory/bandwidth cost for a multisampled HDR intermediate.
  // The final full-screen pass has no geometry edges of its own, so keep MSAA on desktop only.
  const needDepth = dofEnabled || lumenNeedsGBuffer;
  const depthTexture = needDepth ? new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) : null;
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: mobile || needDepth ? 0 : 4, depthBuffer: true, depthTexture });
  const dofUniforms = dofEnabled ? {
    tDiffuse:{value:null}, tDepth:{value:depthTexture}, texel:{value:new THREE.Vector2()},
    near:{value:0.1}, far:{value:1000}, focus:{value:25}, lensF:{value:0.035}, aperture:{value:0.0125},
    filmH:{value:0.024}, maxCoc:{value:12}, reversedDepth:{value:0},
  } : null;
  const dofMaterial = dofEnabled ? new THREE.RawShaderMaterial({name:'WebDepthOfFieldShader',uniforms:dofUniforms,vertexShader:LOOK_VERT,fragmentShader:WEB_DOF_FRAG,glslVersion:THREE.GLSL3,depthTest:false,depthWrite:false}) : null;
  const dofQuad = dofEnabled ? new THREE.Mesh(new THREE.BufferGeometry(),dofMaterial) : null;
  const dofScreen = new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  const dofTarget = dofEnabled ? new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,depthBuffer:false}) : null;
  if(dofQuad){dofQuad.geometry.setAttribute('position',new THREE.Float32BufferAttribute([-1,3,0,-1,-1,0,3,-1,0],3));dofQuad.geometry.setAttribute('uv',new THREE.Float32BufferAttribute([0,2,0,0,2,0],2));dofQuad.frustumCulled=false;}

  const aoWhiteTex = lumenNeedsGBuffer ? (() => {
    const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat);
    t.needsUpdate = true;
    return t;
  })() : null;
  const normalMat = lumenNeedsGBuffer ? new THREE.MeshNormalMaterial() : null;
  const normalTarget = lumenNeedsGBuffer ? new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }) : null;
  const lumenTarget = lumenNeedsGBuffer ? new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }) : null;
  const lumenUniforms = lumenNeedsGBuffer ? {
    tDiffuse: { value: null },
    tDepth: { value: depthTexture },
    tNormal: { value: normalTarget.texture },
    tAO: { value: aoWhiteTex },
    uProj: { value: new THREE.Matrix4() },
    uProjInv: { value: new THREE.Matrix4() },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uSunViewDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunActive: { value: 1 },
    uExposure: { value: 1 },
    uSeed: { value: 1 },
    uIsOrtho: { value: 0 },
    uMoving: { value: 0 },
    uHasGBuffer: { value: 1 },
    uShadowDepth: { value: 0 },
    uAOStrength: { value: 0 },
    uContactStrength: { value: 0 },
    uGIStrength: { value: 0 },
    uSSRStrength: { value: 0 },
  } : null;
  const syncLumenUniforms = () => {
    if (!lumenUniforms || !lumenCfg) return;
    lumenUniforms.uShadowDepth.value = lumenCfg.deepShadows ? lumenCfg.shadowDepth : 0;
    lumenUniforms.uAOStrength.value = lumenCfg.contactAO ? lumenCfg.aoStrength : 0;
    lumenUniforms.uContactStrength.value = lumenCfg.contactShadows ? lumenCfg.contactShadowStrength : 0;
    lumenUniforms.uGIStrength.value = lumenCfg.ssgi ? lumenCfg.giStrength : 0;
    lumenUniforms.uSSRStrength.value = lumenCfg.ssr ? lumenCfg.ssrStrength : 0;
  };
  syncLumenUniforms();
  const lumenMaterial = lumenNeedsGBuffer ? new THREE.ShaderMaterial({ name: 'WebLumenGIShader', uniforms: lumenUniforms, vertexShader: LUMEN_VERT, fragmentShader: LUMEN_FRAG, depthTest: false, depthWrite: false }) : null;
  const lumenQuad = lumenNeedsGBuffer ? new THREE.Mesh(new THREE.BufferGeometry(), lumenMaterial) : null;
  const lumenScreen = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  if (lumenQuad) { lumenQuad.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3)); lumenQuad.geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2)); lumenQuad.frustumCulled = false; }
  const _lumenSunWorld = new THREE.Vector3(0.4, 0.8, 0.4), _lumenSunView = new THREE.Vector3(0.4, 0.8, 0.4), _lumenSunTarget = new THREE.Vector3();

  let frame = 0, sun = null, dirty = true;
  // sharp when still (desktop): sharp() -> whether it may run now (nothing animating)
  const acc = sharp && !mobile ? createAccumulator(THREE, {frames: 16}) : null, ldr = acc ? new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }) : null;
  return {
    settings,
    get lumen(){ return lumenCfg; },
    markDirty(){ dirty = true; },
    setLumen(patch = {}){
      if (!lumenCfg) return;
      lumenCfg = normalizeLumenSettings({ ...lumenCfg, ...patch });
      syncLumenUniforms();
      dirty = true;
    },
    update(patch = {}){
      Object.assign(settings, patch);
      applyLookSettings(uniforms, settings);
      if (patch.film !== undefined) {
        material.defines = lookDefines(settings.film, !!lut);
        material.needsUpdate = true;
      }
      dirty = true;
    },
    render(scene, camera){
      renderer.getDrawingBufferSize(size);
      const still = acc && sharp();
      if (still) {
        acc.check(camera, size, dirty); dirty = false;
        if (acc.done) { acc.present(renderer); return; }
        acc.jitter(camera, size);
        if (ldr.width !== size.x || ldr.height !== size.y) ldr.setSize(size.x, size.y);
      } else if (acc) dirty = true;
      if(target.width !== size.x || target.height !== size.y) target.setSize(size.x, size.y);
      if(dofTarget && (dofTarget.width !== size.x || dofTarget.height !== size.y)) dofTarget.setSize(size.x,size.y);
      const keep = renderer.getRenderTarget();
      renderer.setRenderTarget(target); renderer.render(scene, camera);
      let source = target.texture;
      const moving = acc ? !still : false;
      const lumenActive = lumenNeedsGBuffer && isLumenActiveNow(lumenCfg, { moving });
      if (lumenActive && normalTarget && lumenTarget && lumenUniforms) {
        if (normalTarget.width !== size.x || normalTarget.height !== size.y) normalTarget.setSize(size.x, size.y);
        if (lumenTarget.width !== size.x || lumenTarget.height !== size.y) lumenTarget.setSize(size.x, size.y);
        const prevBg = scene.background, prevFog = scene.fog, prevOver = scene.overrideMaterial;
        try {
          scene.background = null;
          scene.fog = null;
          scene.overrideMaterial = normalMat;
          renderer.setRenderTarget(normalTarget);
          renderer.clear();
          renderer.render(scene, camera);
        } finally {
          scene.overrideMaterial = prevOver;
          scene.background = prevBg;
          scene.fog = prevFog;
        }
        if (!sun || !sun.parent || frame % 60 === 0) sun = findSun(scene);
        lumenUniforms.tDiffuse.value = source;
        lumenUniforms.uResolution.value.set(size.x, size.y);
        lumenUniforms.uProj.value.copy(camera.projectionMatrix);
        lumenUniforms.uProjInv.value.copy(camera.projectionMatrixInverse);
        lumenUniforms.uIsOrtho.value = camera.isOrthographicCamera ? 1 : 0;
        lumenUniforms.uMoving.value = moving ? 1 : 0;
        lumenUniforms.uExposure.value = Math.max(0.05, Number(renderer.toneMappingExposure * Math.pow(2, settings.exposure)) || 1);
        lumenUniforms.uSeed.value = (frame % 256) + 1;
        if (sun && (sun.intensity || 0) > 0.01) {
          sun.updateMatrixWorld();
          sun.target?.updateMatrixWorld?.();
          _lumenSunWorld.setFromMatrixPosition(sun.matrixWorld);
          if (sun.target) _lumenSunTarget.setFromMatrixPosition(sun.target.matrixWorld); else _lumenSunTarget.set(0, 0, 0);
          _lumenSunWorld.sub(_lumenSunTarget);
          if (_lumenSunWorld.lengthSq() > 1e-8) {
            _lumenSunWorld.normalize();
            _lumenSunView.copy(_lumenSunWorld).transformDirection(camera.matrixWorldInverse).normalize();
            lumenUniforms.uSunViewDir.value.copy(_lumenSunView);
            lumenUniforms.uSunActive.value = 1;
          } else lumenUniforms.uSunActive.value = 0;
        } else lumenUniforms.uSunActive.value = 0;
        renderer.setRenderTarget(lumenTarget);
        renderer.render(lumenQuad, lumenScreen);
        source = lumenTarget.texture;
      }
      if(dofEnabled){
        const f=camera.getFocalLength()/1000,filmH=camera.getFilmHeight()/1000;
        const focus=Math.max(+dof.focusDistance||25,f*1.01),fstop=Math.max(0.005,+dof.fstop||2.8);
        const inf=0.5*(f/fstop)*f/Math.max(focus-f,1e-6)/filmH*size.y;
        dofUniforms.near.value=camera.near;dofUniforms.far.value=camera.far;dofUniforms.focus.value=focus;
        dofUniforms.lensF.value=f;dofUniforms.aperture.value=f/fstop;dofUniforms.filmH.value=filmH;
        dofUniforms.maxCoc.value=Math.min(Math.max(inf*1.5,1),0.025*size.y,32);
        dofUniforms.reversedDepth.value=renderer.capabilities?.reversedDepthBuffer?1:0;
        dofUniforms.texel.value.set(1/size.x,1/size.y);dofUniforms.tDiffuse.value=source;
        renderer.setRenderTarget(dofTarget);renderer.render(dofQuad,dofScreen);source=dofTarget.texture;
      }
      uniforms.tDiffuse.value = source;
      uniforms.toneMappingExposure.value = renderer.toneMappingExposure * Math.pow(2, settings.exposure);
      uniforms.texel.value.set(1 / size.x, 1 / size.y); uniforms.aspect.value = size.x / size.y;
      uniforms.seed.value = (frame++ % 997) + 1;
      if(uniforms.shafts.value > 0){ if(!sun || !sun.parent || frame % 120 === 0) sun = findSun(scene); placeSun(uniforms, sun, camera); }
      if (still) { uniforms.seed.value = 1; renderer.setRenderTarget(ldr); renderer.render(quad, screen); acc.unjitter(camera); acc.add(renderer, ldr.texture, size); acc.present(renderer); renderer.setRenderTarget(keep); return; }
      renderer.setRenderTarget(null); renderer.render(quad, screen); renderer.setRenderTarget(keep);
    },
    // A picture already rendered (linear light, e.g. the path traced one of Render when still)
    // graded like the live view and drawn to the screen, so both look the same.
    present(texture){
      renderer.getDrawingBufferSize(size);
      uniforms.tDiffuse.value = texture;
      uniforms.toneMappingExposure.value = renderer.toneMappingExposure * Math.pow(2, settings.exposure);
      uniforms.texel.value.set(1 / size.x, 1 / size.y); uniforms.aspect.value = size.x / size.y;
      uniforms.seed.value = (frame++ % 997) + 1;
      const keep = renderer.getRenderTarget(); renderer.setRenderTarget(null); renderer.render(quad, screen); renderer.setRenderTarget(keep);
    },
    dispose(){ acc?.dispose(); ldr?.dispose(); target.dispose(); dofTarget?.dispose(); dofMaterial?.dispose(); dofQuad?.geometry.dispose(); normalTarget?.dispose(); normalMat?.dispose(); lumenTarget?.dispose(); lumenMaterial?.dispose(); lumenQuad?.geometry.dispose(); aoWhiteTex?.dispose(); material.dispose(); quad.geometry.dispose(); lut?.dispose(); },
  };
}
