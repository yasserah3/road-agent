// Real-time Lumen-inspired post-processing & shadow contrast pass for view3d.js.
// Implements four individually toggleable screen-space & shadow-depth enhancements:
//   1. Deep Shadow Bias & Contrast (0 ms GPU overhead via tight shadowBias + indirect valley depth)
//   2. Sun Contact Shadows (short screen-space depth ray-march toward the sun)
//   3. Dual-Scale Indirect AO (GTAO + micro-crevices, luminance-masked off sunlit surfaces)
//   4. Screen-Space Global Illumination (SSGI diffuse color bounce with IGN temporal sampling)
//   5. Screen-Space Reflections (SSR on glass, metal, dark trims & grazing stone surfaces)

export const LUMEN_DEFAULTS = {
  preset: 'balanced',
  alwaysLive: false,
  deepShadows: true,
  shadowDepth: 0.65,
  contactShadows: true,
  contactShadowStrength: 0.75,
  contactAO: true,
  aoStrength: 0.75,
  ssgi: true,
  giStrength: 0.65,
  ssr: true,
  ssrStrength: 0.22,
};

export const LUMEN_PRESETS = {
  off: {
    preset: 'off',
    alwaysLive: false,
    deepShadows: false,
    shadowDepth: 0.0,
    contactShadows: false,
    contactShadowStrength: 0.0,
    contactAO: false,
    aoStrength: 0.0,
    ssgi: false,
    giStrength: 0.0,
    ssr: false,
    ssrStrength: 0.0,
  },
  shadows: {
    preset: 'shadows',
    alwaysLive: false,
    deepShadows: true,
    shadowDepth: 0.7,
    contactShadows: false,
    contactShadowStrength: 0.0,
    contactAO: false,
    aoStrength: 0.0,
    ssgi: false,
    giStrength: 0.0,
    ssr: false,
    ssrStrength: 0.0,
  },
  balanced: { ...LUMEN_DEFAULTS },
  cinema: {
    preset: 'cinema',
    alwaysLive: false,
    deepShadows: true,
    shadowDepth: 0.85,
    contactShadows: true,
    contactShadowStrength: 0.9,
    contactAO: true,
    aoStrength: 0.9,
    ssgi: true,
    giStrength: 0.85,
    ssr: true,
    ssrStrength: 0.36,
  },
};

function clamp01(v, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : fallback;
}

export function normalizeLumenSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const preset = ['off', 'shadows', 'balanced', 'cinema', 'custom'].includes(src.preset)
    ? src.preset
    : LUMEN_DEFAULTS.preset;
  return {
    preset,
    alwaysLive: !!src.alwaysLive,
    deepShadows: src.deepShadows !== undefined ? !!src.deepShadows : LUMEN_DEFAULTS.deepShadows,
    shadowDepth: clamp01(src.shadowDepth, LUMEN_DEFAULTS.shadowDepth),
    contactShadows: src.contactShadows !== undefined ? !!src.contactShadows : LUMEN_DEFAULTS.contactShadows,
    contactShadowStrength: clamp01(src.contactShadowStrength, LUMEN_DEFAULTS.contactShadowStrength),
    contactAO: src.contactAO !== undefined ? !!src.contactAO : LUMEN_DEFAULTS.contactAO,
    aoStrength: clamp01(src.aoStrength, LUMEN_DEFAULTS.aoStrength),
    ssgi: src.ssgi !== undefined ? !!src.ssgi : LUMEN_DEFAULTS.ssgi,
    giStrength: clamp01(src.giStrength, LUMEN_DEFAULTS.giStrength),
    ssr: src.ssr !== undefined ? !!src.ssr : LUMEN_DEFAULTS.ssr,
    ssrStrength: clamp01(src.ssrStrength, LUMEN_DEFAULTS.ssrStrength),
  };
}

export function applyLumenPreset(id, current = {}) {
  const p = LUMEN_PRESETS[id];
  if (!p) return normalizeLumenSettings({ ...current, preset: 'custom' });
  return normalizeLumenSettings({ ...p, alwaysLive: !!current.alwaysLive });
}

export function shadowBiasScaleFor(settings) {
  if (!settings || !settings.deepShadows) return 1.0;
  const depth = clamp01(settings.shadowDepth, 0.65);
  return Math.max(0.28, 0.55 - 0.25 * depth);
}

export function needsDepthBufferForLumen(settings) {
  if (!settings) return false;
  return Boolean(
    (settings.contactAO && settings.aoStrength > 0.001)
    || (settings.contactShadows && settings.contactShadowStrength > 0.001)
    || (settings.ssgi && settings.giStrength > 0.001)
    || (settings.ssr && settings.ssrStrength > 0.001)
  );
}

export function isLumenActiveNow(settings, { moving = false, capture = false, probePostOff = false } = {}) {
  if (probePostOff || !settings) return false;
  const hasScreenPass = needsDepthBufferForLumen(settings);
  const hasDepthContrast = !!(settings.deepShadows && settings.shadowDepth > 0.001);
  if (!hasScreenPass && !hasDepthContrast) return false;
  if (!hasScreenPass && hasDepthContrast) return true;
  if (capture) return true;
  return !moving || !!settings.alwaysLive;
}

export const LUMEN_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const LUMEN_FRAG = `
precision highp float;

uniform sampler2D tDiffuse;
uniform sampler2D tDepth;
uniform sampler2D tNormal;
uniform sampler2D tAO;

uniform mat4 uProj;
uniform mat4 uProjInv;
uniform vec2 uResolution;
uniform vec3 uSunViewDir;
uniform float uSunActive;
uniform float uExposure;
uniform float uSeed;
uniform float uIsOrtho;
uniform float uMoving;

uniform float uShadowDepth;
uniform float uAOStrength;
uniform float uContactStrength;
uniform float uGIStrength;
uniform float uSSRStrength;
uniform float uHasGBuffer;

varying vec2 vUv;

float luma(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

float ign(vec2 px, float seed) {
  vec2 p = px + fract(seed * 0.137) * vec2(37.0, 17.0);
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

vec3 unpackNormal(vec2 uv) {
  vec3 n = texture2D(tNormal, uv).rgb * 2.0 - 1.0;
  float len = length(n);
  return len > 1e-4 ? n / len : vec3(0.0, 0.0, 1.0);
}

vec3 viewPosAt(vec2 uv, float depth) {
  vec4 ndc = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec4 vp = uProjInv * ndc;
  return vp.xyz / max(abs(vp.w), 1e-6) * sign(vp.w + 1e-12);
}

vec3 projectView(vec3 vp) {
  vec4 clip = uProj * vec4(vp, 1.0);
  vec3 ndc = clip.xyz / max(abs(clip.w), 1e-6);
  return vec3(ndc.xy * 0.5 + 0.5, ndc.z * 0.5 + 0.5);
}

bool validUv(vec2 uv) {
  return uv.x > 0.002 && uv.x < 0.998 && uv.y > 0.002 && uv.y < 0.998;
}

void main() {
  vec4 base = texture2D(tDiffuse, vUv);
  vec3 hdr = base.rgb;

  if (uHasGBuffer < 0.5) {
    gl_FragColor = base;
    return;
  }

  float depth = texture2D(tDepth, vUv).r;
  if (depth >= 0.99995) {
    gl_FragColor = base;
    return;
  }

  vec3 P = viewPosAt(vUv, depth);
  vec3 N = unpackNormal(vUv);
  vec3 V = uIsOrtho > 0.5 ? vec3(0.0, 0.0, 1.0) : normalize(-P);
  float viewDist = max(0.5, length(P));

  float expScale = max(uExposure, 0.05);
  float expLuma = luma(hdr) * expScale;
  float sunDot = clamp(dot(N, uSunViewDir), 0.0, 1.0);
  float directMask = uSunActive > 0.5
    ? clamp(smoothstep(0.03, 0.32, sunDot) * smoothstep(0.28, 1.05, expLuma), 0.0, 1.0)
    : smoothstep(0.45, 1.2, expLuma);

  float noise = ign(gl_FragCoord.xy, uSeed);

  // 1. Dual-Scale Indirect AO (GTAO wide + tight screen-space crevice occlusion)
  float wideAO = texture2D(tAO, vUv).r;
  float microAO = 1.0;
  if (uAOStrength > 0.001) {
    float rMicro = clamp(0.45 * (12.0 / viewDist), 0.004, 0.022);
    float occ = 0.0;
    for (int i = 0; i < 6; i++) {
      float ang = (float(i) + noise) * 1.04719755;
      vec2 duv = vec2(cos(ang), sin(ang)) * rMicro * vec2(uResolution.y / max(uResolution.x, 1.0), 1.0);
      vec2 suv = vUv + duv;
      if (validUv(suv)) {
        float sd = texture2D(tDepth, suv).r;
        if (sd < 0.99995) {
          vec3 sP = viewPosAt(suv, sd);
          vec3 diff = sP - P;
          float dLen = length(diff);
          if (dLen > 0.015 && dLen < 1.25) {
            float horizon = max(0.0, dot(N, diff / dLen) - 0.12);
            occ += horizon * (1.0 - smoothstep(0.15, 1.25, dLen));
          }
        }
      }
    }
    microAO = clamp(1.0 - (occ / 6.0) * 1.9, 0.15, 1.0);
  }
  float ao = min(wideAO, mix(1.0, microAO, 0.9));
  // Preserve bright sunlit stone highlights; apply rich occlusion to indirect/shadowed areas & deep crevices
  float deepCrevice = 1.0 - smoothstep(0.18, 0.62, ao);
  float aoWeight = mix(1.0, 0.28 * deepCrevice, directMask);
  float aoFactor = mix(1.0, pow(clamp(ao, 0.06, 1.0), 1.35), clamp(uAOStrength * aoWeight, 0.0, 1.0));

  // 2. Deep Shadow Valley Contrast (curbs washed-out flat grey shadow fill)
  float valleyWeight = (1.0 - directMask) * mix(0.65, 1.15, 1.0 - ao);
  float valleyGain = mix(1.0, 0.56, clamp(uShadowDepth * valleyWeight, 0.0, 0.85));

  // 3. Screen-Space Sun Contact Shadows (eliminates detached thin-object shadows)
  float contactVis = 1.0;
  if (uContactStrength > 0.001 && uSunActive > 0.5 && sunDot > 0.015 && expLuma > 0.12) {
    float maxLen = clamp(viewDist * 0.038, 0.45, 1.8);
    float biasN = 0.012 + viewDist * 0.0012;
    vec3 rayOrigin = P + N * biasN;
    float hit = 0.0;
    const int STEPS = 12;
    for (int i = 1; i <= STEPS; i++) {
      float t = ((float(i) - 0.45 + noise * 0.65) / float(STEPS));
      vec3 sampleP = rayOrigin + uSunViewDir * (t * maxLen);
      vec3 proj = projectView(sampleP);
      if (!validUv(proj.xy)) break;
      float bufDepth = texture2D(tDepth, proj.xy).r;
      if (bufDepth < 0.99995) {
        vec3 bufP = viewPosAt(proj.xy, bufDepth);
        float dz = bufP.z - sampleP.z; // positive => surface is closer to camera than ray (occludes!)
        float thick = 0.14 + 0.014 * viewDist;
        if (dz > 0.012 && dz < thick) {
          float fade = 1.0 - smoothstep(0.65, 1.0, t);
          hit = max(hit, smoothstep(0.012, 0.04, dz) * fade);
          if (hit > 0.95) break;
        }
      }
    }
    contactVis = mix(1.0, 0.24, hit * uContactStrength * smoothstep(0.12, 0.45, expLuma));
  }

  // 4. Lumen-Style Screen-Space Diffuse GI Bounce (fade off distant mountains)
  vec3 giBounce = vec3(0.0);
  float giDistFade = 1.0 - smoothstep(140.0, 520.0, viewDist);
  if (uGIStrength > 0.001 && giDistFade > 0.01) {
    float aspect = uResolution.y / max(uResolution.x, 1.0);
    float screenRad = clamp(0.055 + 0.65 / viewDist, 0.035, 0.16);
    float maxWorldDist = clamp(viewDist * 0.42, 4.5, 22.0);
    float weightSum = 0.0;
    vec3 bounceAcc = vec3(0.0);
    float angStep = 2.39996323; // golden angle
    float baseAng = noise * 6.2831853;
    const int GI_RAYS = 8;
    for (int i = 0; i < GI_RAYS; i++) {
      float fi = float(i);
      float ang = baseAng + fi * angStep;
      float rFrac = (fi + 0.5 + noise * 0.4) / float(GI_RAYS);
      vec2 offset = vec2(cos(ang) * aspect, sin(ang)) * (screenRad * pow(rFrac, 0.72));
      vec2 suv = vUv + offset;
      if (!validUv(suv)) continue;
      float sd = texture2D(tDepth, suv).r;
      if (sd >= 0.99995) continue;
      vec3 sP = viewPosAt(suv, sd);
      vec3 delta = sP - P;
      float dist = length(delta);
      if (dist < 0.15 || dist > maxWorldDist) continue;
      vec3 dir = delta / dist;
      float nDot = max(0.0, dot(N, dir));
      if (nDot < 0.04) continue;
      vec3 sN = unpackNormal(suv);
      float backFace = smoothstep(-0.25, 0.25, dot(sN, -dir));
      if (backFace <= 0.01) continue;
      vec3 sampleCol = texture2D(tDiffuse, suv).rgb;
      // Soft firefly clamp in exposure-normalized space
      float sLuma = max(luma(sampleCol) * expScale, 1e-4);
      vec3 safeCol = sampleCol * min(1.0, 2.2 / sLuma);
      float falloff = 1.0 / (1.0 + dist * dist * 0.065);
      float w = nDot * backFace * falloff;
      bounceAcc += safeCol * w;
      weightSum += w;
    }
    if (weightSum > 1e-4) {
      vec3 rawGI = bounceAcc / max(weightSum, 1.25);
      // Warm-preserve architectural bounce and soften direct-sun over-brightening
      float giMask = mix(1.0, 0.28, directMask) * mix(0.45, 1.0, ao);
      giBounce = rawGI * (uGIStrength * 0.95 * giMask * giDistFade);
    }
  }

  // Combine shadow depth + indirect AO + contact shadows + GI bounce
  vec3 lit = hdr * (valleyGain * aoFactor * contactVis) + giBounce;

  // 5. Lumen-Style Screen-Space Reflections (SSR)
  // Fade off distant terrain/mountains so grazing desert & rock never act like mirrors,
  // and avoid boosting SSR on darkened shadow pixels (e.g. negative EV skies).
  float ssrDistFade = 1.0 - smoothstep(45.0, 220.0, viewDist);
  if (uSSRStrength > 0.001 && ssrDistFade > 0.01) {
    vec3 R = reflect(-V, N);
    if (R.z < 0.45) { // Prefer rays pointing away from camera or grazing forward
      float ssrTerrainGuard = 1.0 - smoothstep(0.55, 0.92, abs(N.y)) * smoothstep(45.0, 160.0, viewDist);
      float fresnel = 0.03 + 0.97 * pow(clamp(1.0 - max(dot(N, V), 0.0), 0.0, 1.0), 4.8);
      float shadowGuard = smoothstep(0.06, 0.30, expLuma);
      float ssrWeight = clamp(fresnel * 0.65 * shadowGuard * ssrDistFade * ssrTerrainGuard, 0.0, 0.55) * uSSRStrength;
      if (ssrWeight > 0.025) {
        float marchDist = clamp(viewDist * 0.95, 10.0, 65.0);
        vec3 startP = P + N * (0.03 + viewDist * 0.002);
        vec3 hitUv = vec3(0.0);
        bool found = false;
        const int SSR_STEPS = 16;
        float prevT = 0.0;
        for (int i = 1; i <= SSR_STEPS; i++) {
          float t = ((float(i) - 0.35 + noise * 0.5) / float(SSR_STEPS));
          t = t * t;
          vec3 curP = startP + R * (t * marchDist);
          vec3 proj = projectView(curP);
          if (!validUv(proj.xy)) break;
          float bd = texture2D(tDepth, proj.xy).r;
          if (bd < 0.99995) {
            vec3 bufP = viewPosAt(proj.xy, bd);
            float dz = bufP.z - curP.z;
            float thick = 0.25 + 0.035 * length(curP);
            if (dz > 0.02 && dz < thick) {
              // Binary refine between prevT and t
              float lo = prevT, hi = t;
              for (int b = 0; b < 3; b++) {
                float mid = 0.5 * (lo + hi);
                vec3 mP = startP + R * (mid * marchDist);
                vec3 mProj = projectView(mP);
                float md = texture2D(tDepth, mProj.xy).r;
                vec3 mbP = viewPosAt(mProj.xy, md);
                if (mbP.z - mP.z > 0.015) hi = mid; else lo = mid;
              }
              vec3 fP = startP + R * (hi * marchDist);
              hitUv = projectView(fP);
              found = validUv(hitUv.xy);
              break;
            }
          }
          prevT = t;
        }
        if (found) {
          vec3 refl = texture2D(tDiffuse, hitUv.xy).rgb;
          vec2 edge = smoothstep(vec2(0.0), vec2(0.09), hitUv.xy) * (1.0 - smoothstep(vec2(0.91), vec2(1.0), hitUv.xy));
          float edgeFade = edge.x * edge.y;
          lit = mix(lit, refl, clamp(ssrWeight * edgeFade, 0.0, 0.36));
        }
      }
    }
  }

  gl_FragColor = vec4(max(lit, vec3(0.0)), base.a);
}
`;

export async function loadPassBase(THREE_NS) {
  // Helper unused in Node unit tests; browser uses Pass from postprocessing addon.
  return THREE_NS;
}

export function createLumenPass(THREE, PassClass, FullScreenQuadClass, { camera, sun } = {}) {
  const _projInv = new THREE.Matrix4();
  const _sunWorld = new THREE.Vector3(0.4, 0.8, 0.4);
  const _sunView = new THREE.Vector3(0.4, 0.8, 0.4);

  class LumenPass extends PassClass {
    constructor() {
      super();
      this.camera = camera;
      this.sun = sun;
      this.settings = { ...LUMEN_DEFAULTS };
      this.uniforms = {
        tDiffuse: { value: null },
        tDepth: { value: null },
        tNormal: { value: null },
        tAO: { value: null },
        uProj: { value: new THREE.Matrix4() },
        uProjInv: { value: new THREE.Matrix4() },
        uResolution: { value: new THREE.Vector2(1, 1) },
        uSunViewDir: { value: new THREE.Vector3(0, 1, 0) },
        uSunActive: { value: 1 },
        uExposure: { value: 1 },
        uSeed: { value: 1 },
        uIsOrtho: { value: 0 },
        uMoving: { value: 0 },
        uHasGBuffer: { value: 0 },
        uShadowDepth: { value: LUMEN_DEFAULTS.shadowDepth },
        uAOStrength: { value: LUMEN_DEFAULTS.aoStrength },
        uContactStrength: { value: LUMEN_DEFAULTS.contactShadowStrength },
        uGIStrength: { value: LUMEN_DEFAULTS.giStrength },
        uSSRStrength: { value: LUMEN_DEFAULTS.ssrStrength },
      };
      this.material = new THREE.ShaderMaterial({
        name: 'LumenGIShader',
        uniforms: this.uniforms,
        vertexShader: LUMEN_VERT,
        fragmentShader: LUMEN_FRAG,
        depthTest: false,
        depthWrite: false,
      });
      this.quad = new FullScreenQuadClass(this.material);
      this.frame = 0;
    }

    setSettings(raw) {
      this.settings = normalizeLumenSettings(raw);
      const u = this.uniforms;
      u.uShadowDepth.value = this.settings.deepShadows ? this.settings.shadowDepth : 0;
      u.uAOStrength.value = this.settings.contactAO ? this.settings.aoStrength : 0;
      u.uContactStrength.value = this.settings.contactShadows ? this.settings.contactShadowStrength : 0;
      u.uGIStrength.value = this.settings.ssgi ? this.settings.giStrength : 0;
      u.uSSRStrength.value = this.settings.ssr ? this.settings.ssrStrength : 0;
    }

    setInputs({ depthTexture, normalTexture, aoTexture, sunLight, activeCamera, moving = false, exposure = 1 } = {}) {
      const u = this.uniforms;
      if (depthTexture !== undefined) u.tDepth.value = depthTexture;
      if (normalTexture !== undefined) u.tNormal.value = normalTexture;
      if (aoTexture !== undefined) u.tAO.value = aoTexture;
      if (activeCamera) this.camera = activeCamera;
      if (sunLight) this.sun = sunLight;
      u.uMoving.value = moving ? 1 : 0;
      u.uExposure.value = Math.max(0.05, Number(exposure) || 1);
    }

    setSize(width, height) {
      this.uniforms.uResolution.value.set(Math.max(1, width), Math.max(1, height));
    }

    render(renderer, writeBuffer, readBuffer) {
      const u = this.uniforms;
      u.tDiffuse.value = readBuffer.texture;
      u.uResolution.value.set(Math.max(1, readBuffer.width), Math.max(1, readBuffer.height));
      u.uHasGBuffer.value = (u.tDepth.value && u.tNormal.value && this.camera) ? 1 : 0;

      if (u.uHasGBuffer.value > 0.5) {
        const cam = this.camera;
        u.uProj.value.copy(cam.projectionMatrix);
        _projInv.copy(cam.projectionMatrixInverse);
        u.uProjInv.value.copy(_projInv);
        u.uIsOrtho.value = cam.isOrthographicCamera ? 1 : 0;

        const s = this.sun;
        if (s && (s.intensity || 0) > 0.01) {
          _sunWorld.copy(s.position).sub(s.target.position);
          if (_sunWorld.lengthSq() > 1e-8) {
            _sunWorld.normalize();
            _sunView.copy(_sunWorld).transformDirection(cam.matrixWorldInverse).normalize();
            u.uSunViewDir.value.copy(_sunView);
            u.uSunActive.value = 1;
          } else {
            u.uSunActive.value = 0;
          }
        } else {
          u.uSunActive.value = 0;
        }
      }

      u.uExposure.value = Math.max(0.05, Number(renderer.toneMappingExposure) || 1);
      u.uSeed.value = (this.frame++ % 256) + 1;

      renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
      if (!this.renderToScreen && this.clear) renderer.clear();
      this.quad.render(renderer);
    }

    dispose() {
      this.material.dispose();
      this.quad.dispose();
    }
  }

  return new LumenPass();
}
