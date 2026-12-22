// Procedural sea water PBR material, presets, island sea mesh builder, and exact-hue map sea detector.
// Pure color/detection helpers have zero DOM or Three.js dependencies so they can run directly in Node or browser.

export const SEA_DEFAULT_COLOR = '#94daee'; // Measured sea hue from coastal map: HSV(193.3 deg, S=0.378, V=0.933)

export const SEA_PRESETS = {
  coastal: {
    id: 'coastal',
    name: 'Coastal Slate Blue',
    short: 'Coastal blue',
    color: '#1e566e',
    deepColor: '#0c2a3a',
    foamColor: '#bfe6ef',
    roughness: 0.08,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    waveStrength: 1.05,
    waveScale: 55,
    waveSpeed: 1.0,
    specular: 1.35,
    foam: 0.16,
    opacity: 0.94,
  },
  tropical: {
    id: 'tropical',
    name: 'Tropical Turquoise',
    short: 'Turquoise',
    color: '#0d9aa8',
    deepColor: '#045666',
    foamColor: '#dcf7f5',
    roughness: 0.07,
    metalness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    waveStrength: 0.85,
    waveScale: 42,
    waveSpeed: 1.1,
    specular: 1.25,
    foam: 0.34,
    opacity: 0.88,
  },
  deep: {
    id: 'deep',
    name: 'Deep Ocean Navy',
    short: 'Deep navy',
    color: '#0c2d4e',
    deepColor: '#051226',
    foamColor: '#8fb4cf',
    roughness: 0.11,
    metalness: 0.1,
    clearcoat: 0.95,
    clearcoatRoughness: 0.09,
    waveStrength: 1.15,
    waveScale: 68,
    waveSpeed: 0.95,
    specular: 1.2,
    foam: 0.09,
    opacity: 0.97,
  },
  abyss: {
    id: 'abyss',
    name: 'Abyssal Calm Sea',
    short: 'Abyssal',
    color: '#081b33',
    deepColor: '#030a18',
    foamColor: '#6687a6',
    roughness: 0.14,
    metalness: 0.12,
    clearcoat: 0.88,
    clearcoatRoughness: 0.11,
    waveStrength: 0.65,
    waveScale: 80,
    waveSpeed: 0.65,
    specular: 1.0,
    foam: 0.04,
    opacity: 0.98,
  },
};

export const SEA_PRESET_LIST = Object.values(SEA_PRESETS);

export const SEA_DEFAULT = {
  show: false,
  level: -0.18,         // metres (streets at 0.0, default ground at -0.30)
  mode: 'plane',        // 'plane' | 'mask' | 'both'
  preset: 'coastal',
  waveStrength: 1.05,
  waveScale: 55,        // metres per normal tile repeat
  waveSpeed: 1.0,
  specular: 1.35,       // envMapIntensity / glint multiplier
  roughness: 0.08,
  foam: 0.16,
  opacity: 0.94,
  animate: true,
  maskWidthM: 0,        // 0 = auto match scene bounds
  maskLengthM: 0,
  maskOffsetX: 0,
  maskOffsetZ: 0,
  targetHex: SEA_DEFAULT_COLOR,
  hueTol: 10,           // degrees (+ / -)
  satMin: 0.28,
  satMax: 0.85,
  valMin: 0.72,
  valMax: 1.0,
  minAreaPx: 64,
  cleanSpeckles: true,
};

// ---------------------------------------------------------------- Color helpers (pure JS)

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function hexToRgb(hex) {
  const s = String(hex || '').trim().replace(/^#/, '');
  const full = s.length === 3 ? s.split('').map(c => c + c).join('') : s;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return { r: 148, g: 218, b: 238 };
  const n = parseInt(full, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function rgbToHex(r, g, b) {
  const h = v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
  return '#' + h(r) + h(g) + h(b);
}

export function rgbToHsv(r, g, b) {
  const rf = r / 255, gf = g / 255, bf = b / 255;
  const max = Math.max(rf, gf, bf), min = Math.min(rf, gf, bf);
  const d = max - min;
  let h = 0;
  if (d > 1e-6) {
    if (max === rf) h = ((gf - bf) / d) % 6;
    else if (max === gf) h = (bf - rf) / d + 2;
    else h = (rf - gf) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max > 1e-6 ? d / max : 0;
  return { h, s, v: max };
}

export function hueDistanceDeg(a, b) {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}

// ---------------------------------------------------------------- Exact-hue sea mask detector (pure JS)

/**
 * Detects sea water pixels strictly matching the target sea hue/saturation/value window.
 * Defaults center on #94daee (H=193.3, S=0.378, V=0.933) with hueTol=10 so blue-grey
 * highways (#8ca4c4, H=214.3, S=0.286, V=0.769), dark navy UI, and white land are excluded.
 */
export function detectSeaMask(imageData, opts = {}) {
  const w = imageData.width;
  const h = imageData.height;
  const data = imageData.data;
  const n = w * h;

  const targetRgb = opts.targetRgb || hexToRgb(opts.targetHex || SEA_DEFAULT_COLOR);
  const targetHsv = rgbToHsv(targetRgb.r, targetRgb.g, targetRgb.b);
  const hueTol = clamp(Number(opts.hueTol ?? SEA_DEFAULT.hueTol), 1, 60);
  const satMin = clamp(Number(opts.satMin ?? SEA_DEFAULT.satMin), 0, 1);
  const satMax = clamp(Number(opts.satMax ?? SEA_DEFAULT.satMax), satMin, 1);
  const valMin = clamp(Number(opts.valMin ?? SEA_DEFAULT.valMin), 0, 1);
  const valMax = clamp(Number(opts.valMax ?? SEA_DEFAULT.valMax), valMin, 1);
  const cleanSpeckles = opts.cleanSpeckles !== false;
  const minAreaPx = Math.max(1, Math.round(Number(opts.minAreaPx ?? SEA_DEFAULT.minAreaPx)));
  const featherPx = clamp(Math.round(Number(opts.featherPx ?? 1)), 0, 3);

  const binary = new Uint8Array(n);
  let rawCount = 0;

  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const a = data[p + 3];
    if (a < 128) continue;
    const r = data[p], g = data[p + 1], b = data[p + 2];
    const max = r > g ? (r > b ? r : b) : (g > b ? g : b);
    const min = r < g ? (r < b ? r : b) : (g < b ? g : b);
    const v = max / 255;
    if (v < valMin || v > valMax) continue;
    const d = max - min;
    const s = max > 0 ? d / max : 0;
    if (s < satMin || s > satMax || d === 0) continue;

    let hue = 0;
    if (max === r) hue = ((g - b) / d) % 6;
    else if (max === g) hue = (b - r) / d + 2;
    else hue = (r - g) / d + 4;
    hue *= 60;
    if (hue < 0) hue += 360;

    if (hueDistanceDeg(hue, targetHsv.h) <= hueTol) {
      binary[i] = 1;
      rawCount++;
    }
  }

  let components = 0;
  if (cleanSpeckles && rawCount > 0) {
    const visited = new Uint8Array(n);
    const queue = new Int32Array(Math.min(n, 262144));
    const compIndices = [];

    for (let i = 0; i < n; i++) {
      if (!binary[i] || visited[i]) continue;
      let qh = 0, qt = 0;
      compIndices.length = 0;
      visited[i] = 1;
      if (qt < queue.length) queue[qt++] = i;
      const overflow = [];

      while (qh < qt || overflow.length) {
        const cur = qh < qt ? queue[qh++] : overflow.pop();
        compIndices.push(cur);
        const cx = cur % w;
        const cy = (cur - cx) / w;

        const push = ni => {
          if (binary[ni] && !visited[ni]) {
            visited[ni] = 1;
            if (qt < queue.length) queue[qt++] = ni;
            else overflow.push(ni);
          }
        };
        if (cx > 0) push(cur - 1);
        if (cx + 1 < w) push(cur + 1);
        if (cy > 0) push(cur - w);
        if (cy + 1 < h) push(cur + w);
      }

      if (compIndices.length < minAreaPx) {
        for (let k = 0; k < compIndices.length; k++) binary[compIndices[k]] = 0;
      } else {
        components++;
      }
    }
  } else if (rawCount > 0) {
    components = 1;
  }

  let pixels = 0;
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) {
      if (binary[i]) {
        pixels++;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  // Soft 1-pixel alpha feathering for smoother shoreline edges
  const mask = new Uint8Array(n);
  if (featherPx > 0 && pixels > 0) {
    const tmp = new Uint8Array(n);
    for (let i = 0; i < n; i++) mask[i] = binary[i] ? 255 : 0;
    for (let pass = 0; pass < featherPx; pass++) {
      for (let y = 0; y < h; y++) {
        const y0 = y > 0 ? y - 1 : 0;
        const y1 = y + 1 < h ? y + 1 : h - 1;
        for (let x = 0; x < w; x++) {
          const x0 = x > 0 ? x - 1 : 0;
          const x1 = x + 1 < w ? x + 1 : w - 1;
          const idx = y * w + x;
          let sum = 0;
          let cnt = 0;
          for (let yy = y0; yy <= y1; yy++) {
            const row = yy * w;
            for (let xx = x0; xx <= x1; xx++) {
              sum += mask[row + xx];
              cnt++;
            }
          }
          const avg = sum / cnt;
          tmp[idx] = binary[idx] ? Math.round(Math.max(195, avg)) : Math.round(avg * 0.45);
        }
      }
      mask.set(tmp);
    }
  } else {
    for (let i = 0; i < n; i++) mask[i] = binary[i] ? 255 : 0;
  }

  return {
    width: w,
    height: h,
    binary,
    mask,
    pixels,
    rawPixels: rawCount,
    ratio: n > 0 ? pixels / n : 0,
    components,
    bbox: pixels > 0 ? [minX, minY, maxX, maxY] : null,
    targetHex: rgbToHex(targetRgb.r, targetRgb.g, targetRgb.b),
    targetHsv,
  };
}

/**
 * Samples the median RGB/HSV around (cx, cy) inside a canvas/ImageData (radius px).
 */
export function sampleSeaColorFromImageData(imageData, cx, cy, radius = 2) {
  const w = imageData.width, h = imageData.height, d = imageData.data;
  const rs = [], gs = [], bs = [];
  const x0 = clamp(Math.floor(cx) - radius, 0, w - 1);
  const x1 = clamp(Math.floor(cx) + radius, 0, w - 1);
  const y0 = clamp(Math.floor(cy) - radius, 0, h - 1);
  const y1 = clamp(Math.floor(cy) + radius, 0, h - 1);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const p = (y * w + x) * 4;
      if (d[p + 3] < 64) continue;
      rs.push(d[p]);
      gs.push(d[p + 1]);
      bs.push(d[p + 2]);
    }
  }
  if (!rs.length) return { hex: SEA_DEFAULT_COLOR, rgb: hexToRgb(SEA_DEFAULT_COLOR), hsv: rgbToHsv(148, 218, 238) };
  rs.sort((a, b) => a - b);
  gs.sort((a, b) => a - b);
  bs.sort((a, b) => a - b);
  const mid = Math.floor(rs.length / 2);
  const r = rs[mid], g = gs[mid], b = bs[mid];
  return { hex: rgbToHex(r, g, b), rgb: { r, g, b }, hsv: rgbToHsv(r, g, b) };
}

/**
 * Renders the source map onto targetCanvas with detected sea highlighted in vivid cyan.
 */
export function renderSeaPreview(imageData, detection, targetCanvas) {
  if (!imageData || !targetCanvas) return;
  const w = imageData.width, h = imageData.height;
  targetCanvas.width = w;
  targetCanvas.height = h;
  const ctx = targetCanvas.getContext('2d');
  const out = ctx.createImageData(w, h);
  const src = imageData.data;
  const dst = out.data;
  const bin = detection ? detection.binary : null;
  for (let i = 0, p = 0; i < w * h; i++, p += 4) {
    if (bin && bin[i]) {
      dst[p] = Math.round(src[p] * 0.2 + 12);
      dst[p + 1] = Math.round(src[p + 1] * 0.35 + 150);
      dst[p + 2] = Math.round(src[p + 2] * 0.35 + 175);
      dst[p + 3] = 255;
    } else {
      dst[p] = Math.round(src[p] * 0.72);
      dst[p + 1] = Math.round(src[p + 1] * 0.72);
      dst[p + 2] = Math.round(src[p + 2] * 0.72);
      dst[p + 3] = src[p + 3];
    }
  }
  ctx.putImageData(out, 0, 0);
}

// ---------------------------------------------------------------- Procedural seamless PBR sea maps

function mulberry32(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6D2B79F5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function buildWaveField(size, waves, sharpenPower = 1.6) {
  const height = new Float32Array(size * size);
  const twoPi = Math.PI * 2;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      let h = 0;
      for (let k = 0; k < waves.length; k++) {
        const w = waves[k];
        const phase = twoPi * (w.kx * u + w.ky * v) + w.ph;
        const s = 0.5 + 0.5 * Math.sin(phase);
        h += w.amp * Math.pow(s, sharpenPower);
      }
      height[row + x] = h;
    }
  }
  return height;
}

function makeWaveSpectrum(seed, count, minFreq, maxFreq, baseAmp) {
  const rng = mulberry32(seed);
  const waves = [];
  for (let i = 0; i < count; i++) {
    const t = i / Math.max(1, count - 1);
    const freq = minFreq + (maxFreq - minFreq) * Math.pow(t, 1.35);
    const angle = (rng() - 0.5) * Math.PI * 1.45 + 0.35;
    let kx = Math.round(Math.cos(angle) * freq);
    let ky = Math.round(Math.sin(angle) * freq);
    if (kx === 0 && ky === 0) kx = Math.max(1, Math.round(minFreq));
    const mag = Math.hypot(kx, ky) || 1;
    waves.push({
      kx,
      ky,
      amp: baseAmp / Math.pow(mag, 0.92) * (0.72 + rng() * 0.56),
      ph: rng() * Math.PI * 2,
    });
  }
  return waves;
}

function buildNormalDataFromHeight(height, size, strength) {
  const data = new Uint8Array(size * size * 4);
  const mask = size - 1;
  const isPow2 = (size & mask) === 0;
  const idx = (x, y) => {
    const xx = isPow2 ? (x & mask) : ((x % size + size) % size);
    const yy = isPow2 ? (y & mask) : ((y % size + size) % size);
    return yy * size + xx;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (height[idx(x + 1, y)] - height[idx(x - 1, y)]) * strength;
      const dy = (height[idx(x, y + 1)] - height[idx(x, y - 1)]) * strength;
      let nx = -dx, ny = -dy, nz = 1.0;
      const inv = 1 / Math.hypot(nx, ny, nz);
      nx *= inv; ny *= inv; nz *= inv;
      const p = (y * size + x) * 4;
      data[p] = clamp(Math.round((nx * 0.5 + 0.5) * 255), 0, 255);
      data[p + 1] = clamp(Math.round((ny * 0.5 + 0.5) * 255), 0, 255);
      data[p + 2] = clamp(Math.round((nz * 0.5 + 0.5) * 255), 0, 255);
      data[p + 3] = 255;
    }
  }
  return data;
}

function buildPeriodicNoise(size, grid, seed) {
  const rng = mulberry32(seed);
  const lattice = new Float32Array(grid * grid);
  for (let i = 0; i < lattice.length; i++) lattice[i] = rng();
  const out = new Float32Array(size * size);
  const smooth = t => t * t * (3 - 2 * t);
  for (let y = 0; y < size; y++) {
    const gy = (y / size) * grid;
    const y0 = Math.floor(gy) % grid;
    const y1 = (y0 + 1) % grid;
    const fy = smooth(gy - Math.floor(gy));
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const gx = (x / size) * grid;
      const x0 = Math.floor(gx) % grid;
      const x1 = (x0 + 1) % grid;
      const fx = smooth(gx - Math.floor(gx));
      const a = lattice[y0 * grid + x0];
      const b = lattice[y0 * grid + x1];
      const c = lattice[y1 * grid + x0];
      const d = lattice[y1 * grid + x1];
      const ab = a + (b - a) * fx;
      const cd = c + (d - c) * fx;
      out[row + x] = ab + (cd - ab) * fy;
    }
  }
  return out;
}

// Builds a CanvasTexture in browsers so HTML, GLB, and FBX exporters serialize PNGs cleanly.
function rgbaToExportableTexture(THREE, rgba, width, height, {
  colorSpace = THREE.NoColorSpace,
  wrap = THREE.RepeatWrapping,
  flipY = false,
  maxAnisotropy = 4,
} = {}) {
  let tex;
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    const ctx = c.getContext('2d');
    const imgData = ctx.createImageData(width, height);
    imgData.data.set(rgba);
    ctx.putImageData(imgData, 0, 0);
    tex = new THREE.CanvasTexture(c);
  } else {
    tex = new THREE.DataTexture(rgba, width, height, THREE.RGBAFormat);
  }
  tex.wrapS = tex.wrapT = wrap;
  tex.flipY = flipY;
  tex.colorSpace = colorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

export function createSeaTextures(THREE, { maxAnisotropy = 4 } = {}) {
  const nSize = 512;
  const swellWaves = [
    ...makeWaveSpectrum(101, 10, 2, 7, 1.0),
    ...makeWaveSpectrum(202, 12, 8, 22, 0.72),
    ...makeWaveSpectrum(303, 14, 24, 52, 0.45),
  ];
  const hPrimary = buildWaveField(nSize, swellWaves, 1.75);
  const nDataPrimary = buildNormalDataFromHeight(hPrimary, nSize, 13.5);
  const normalMap = rgbaToExportableTexture(THREE, nDataPrimary, nSize, nSize, {
    colorSpace: THREE.NoColorSpace, wrap: THREE.RepeatWrapping, flipY: false, maxAnisotropy,
  });

  const cSize = 256;
  const rippleWaves = [
    ...makeWaveSpectrum(404, 10, 3, 12, 0.85),
    ...makeWaveSpectrum(505, 12, 14, 34, 0.55),
  ];
  const hRipples = buildWaveField(cSize, rippleWaves, 1.45);
  const nDataRipples = buildNormalDataFromHeight(hRipples, cSize, 9.5);
  const rippleNormalMap = rgbaToExportableTexture(THREE, nDataRipples, cSize, cSize, {
    colorSpace: THREE.NoColorSpace, wrap: THREE.RepeatWrapping, flipY: false, maxAnisotropy,
  });

  const rSize = 256;
  const r1 = buildPeriodicNoise(rSize, 8, 601);
  const r2 = buildPeriodicNoise(rSize, 16, 602);
  const r3 = buildPeriodicNoise(rSize, 32, 603);
  const rData = new Uint8Array(rSize * rSize * 4);
  for (let i = 0; i < rSize * rSize; i++) {
    const n = r1[i] * 0.5 + r2[i] * 0.32 + r3[i] * 0.18;
    const v = clamp(Math.round((0.48 + n * 0.52) * 255), 0, 255);
    const p = i * 4;
    rData[p] = rData[p + 1] = rData[p + 2] = v;
    rData[p + 3] = 255;
  }
  const roughnessMap = rgbaToExportableTexture(THREE, rData, rSize, rSize, {
    colorSpace: THREE.NoColorSpace, wrap: THREE.RepeatWrapping, flipY: false, maxAnisotropy,
  });

  const fSize = 256;
  const f1 = buildPeriodicNoise(fSize, 6, 701);
  const f2 = buildPeriodicNoise(fSize, 14, 702);
  const f3 = buildPeriodicNoise(fSize, 28, 703);
  const fData = new Uint8Array(fSize * fSize * 4);
  for (let i = 0; i < fSize * fSize; i++) {
    const ridge1 = 1 - Math.abs(f1[i] * 2 - 1);
    const ridge2 = 1 - Math.abs(f2[i] * 2 - 1);
    const caustic = Math.pow(ridge1 * 0.62 + ridge2 * 0.38, 3.2);
    const shade = clamp(0.72 + f3[i] * 0.22 + caustic * 0.35, 0.55, 1.0);
    const p = i * 4;
    const c = Math.round(shade * 255);
    fData[p] = c;
    fData[p + 1] = c;
    fData[p + 2] = c;
    fData[p + 3] = 255;
  }
  const foamMap = rgbaToExportableTexture(THREE, fData, fSize, fSize, {
    colorSpace: THREE.SRGBColorSpace, wrap: THREE.RepeatWrapping, flipY: false, maxAnisotropy,
  });

  return {
    normalMap,
    rippleNormalMap,
    roughnessMap,
    foamMap,
    dispose() {
      normalMap.dispose();
      rippleNormalMap.dispose();
      roughnessMap.dispose();
      foamMap.dispose();
    },
  };
}

// ---------------------------------------------------------------- Material factory

export function createSeaMaterial(THREE, settings = {}, sharedTextures = null, { isIsland = false, alphaMap = null, worldSpanM = 12000 } = {}) {
  const preset = SEA_PRESETS[settings.preset] || SEA_PRESETS.coastal;
  const ownTextures = !sharedTextures;
  const tex = sharedTextures || createSeaTextures(THREE);

  const mat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(preset.color),
    map: tex.foamMap,
    normalMap: tex.normalMap,
    normalScale: new THREE.Vector2(preset.waveStrength, preset.waveStrength),
    clearcoatNormalMap: tex.rippleNormalMap,
    clearcoatNormalScale: new THREE.Vector2(preset.waveStrength * 0.72, preset.waveStrength * 0.72),
    roughnessMap: tex.roughnessMap,
    roughness: preset.roughness,
    metalness: preset.metalness,
    clearcoat: preset.clearcoat,
    clearcoatRoughness: preset.clearcoatRoughness,
    ior: 1.333,
    reflectivity: 0.92,
    envMapIntensity: preset.specular,
    transparent: preset.opacity < 0.995 || !!alphaMap,
    opacity: preset.opacity,
    depthWrite: preset.opacity >= 0.98 && !alphaMap,
    side: THREE.FrontSide,
    alphaMap: alphaMap || null,
  });

  mat.userData = {
    water_surface: true,
    sea_material: true,
    sea_preset: preset.id,
    sea_island: !!isIsland,
  };

  function applySettings(s = {}, spanM = worldSpanM) {
    const p = SEA_PRESETS[s.preset] || SEA_PRESETS.coastal;
    const waveStr = clamp(Number(s.waveStrength ?? p.waveStrength), 0.05, 2.5);
    const rough = clamp(Number(s.roughness ?? p.roughness), 0.02, 0.75);
    const spec = clamp(Number(s.specular ?? p.specular), 0.1, 3.0);
    const foam = clamp(Number(s.foam ?? p.foam), 0, 1);
    const op = clamp(Number(s.opacity ?? p.opacity), 0.2, 1);
    const scaleM = clamp(Number(s.waveScale ?? p.waveScale), 5, 400);

    const baseCol = new THREE.Color(p.color);
    const deepCol = new THREE.Color(p.deepColor);
    const foamCol = new THREE.Color(p.foamColor);
    const tinted = deepCol.clone().lerp(baseCol, 0.62 + foam * 0.35).lerp(foamCol, foam * 0.24);
    mat.color.copy(tinted);

    mat.normalScale.set(waveStr, waveStr);
    mat.clearcoatNormalScale.set(waveStr * 0.72, waveStr * 0.72);
    mat.roughness = rough;
    mat.metalness = p.metalness;
    mat.clearcoat = p.clearcoat;
    mat.clearcoatRoughness = clamp(rough * 0.78, 0.02, 0.5);
    mat.envMapIntensity = spec;
    mat.opacity = op;
    const useAlpha = op < 0.995 || !!mat.alphaMap;
    mat.transparent = useAlpha;
    mat.depthWrite = op >= 0.97 && !mat.alphaMap;
    mat.userData.sea_preset = p.id;

    if (!isIsland && !mat.alphaMap && spanM > 0) {
      const rep = Math.max(1, spanM / scaleM);
      tex.normalMap.repeat.set(rep, rep);
      tex.rippleNormalMap.repeat.set(rep * 1.63, rep * 1.63);
      tex.roughnessMap.repeat.set(rep * 0.77, rep * 0.77);
      tex.foamMap.repeat.set(rep * 0.58, rep * 0.58);
    }
    mat.needsUpdate = true;
  }

  function animate(timeMs, s = {}) {
    if (s.animate === false) return;
    const speed = clamp(Number(s.waveSpeed ?? 1.0), 0.1, 4.0);
    const t = timeMs * 0.000018 * speed;
    tex.normalMap.offset.set(t * 1.0, t * 0.42);
    tex.rippleNormalMap.offset.set(-t * 1.28, t * 0.91);
    tex.roughnessMap.offset.set(t * 0.48, -t * 0.34);
    tex.foamMap.offset.set(t * 0.22, t * 0.17);
  }

  applySettings(settings, worldSpanM);

  return {
    material: mat,
    textures: tex,
    applySettings,
    animate,
    dispose() {
      mat.dispose();
      if (ownTextures) tex.dispose();
    },
  };
}

// ---------------------------------------------------------------- Detected sea mask alphaMap texture

export function createSeaMaskAlphaTexture(THREE, detection) {
  if (!detection || !detection.mask || !detection.width || !detection.height) return null;
  const { width, height, mask } = detection;
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0, p = 0; i < width * height; i++, p += 4) {
    const v = mask[i];
    rgba[p] = v;
    rgba[p + 1] = v;
    rgba[p + 2] = v;
    rgba[p + 3] = 255;
  }
  return rgbaToExportableTexture(THREE, rgba, width, height, {
    colorSpace: THREE.NoColorSpace,
    wrap: THREE.ClampToEdgeWrapping,
    flipY: true,
  });
}

// ---------------------------------------------------------------- Sea islands mesh builder

export function buildSeaIslandsGroup(THREE, islandsPayload, material, seaLevelY = -0.18, waveScaleM = 55) {
  const group = new THREE.Group();
  group.name = 'sea_islands';
  if (!islandsPayload || !Array.isArray(islandsPayload.islands) || !islandsPayload.islands.length) {
    return group;
  }

  const mpp = Number(islandsPayload.mpp) || 1.0;
  const mapW = Number(islandsPayload.width) || 1000;
  const mapH = Number(islandsPayload.height) || 1000;
  const tileM = clamp(Number(waveScaleM) || 55, 5, 400);

  const toWorldXZ = pt => [
    (pt[0] - mapW * 0.5) * mpp,
    (pt[1] - mapH * 0.5) * mpp,
  ];

  const ringArea = ring => {
    let a = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      a += (ring[j][0] * ring[i][1]) - (ring[i][0] * ring[j][1]);
    }
    return a * 0.5;
  };

  for (const isl of islandsPayload.islands) {
    if (!isl || !Array.isArray(isl.rings) || !isl.rings.length) continue;
    const rings = isl.rings.filter(r => Array.isArray(r) && r.length >= 3);
    if (!rings.length) continue;

    let outerIdx = 0, bestArea = 0;
    rings.forEach((r, idx) => {
      const a = Math.abs(ringArea(r));
      if (a > bestArea) { bestArea = a; outerIdx = idx; }
    });

    const outer = rings[outerIdx].map(toWorldXZ);
    const shape = new THREE.Shape(outer.map(([x, z]) => new THREE.Vector2(x, -z)));
    rings.forEach((r, idx) => {
      if (idx === outerIdx) return;
      const holePts = r.map(toWorldXZ).map(([x, z]) => new THREE.Vector2(x, -z));
      shape.holes.push(new THREE.Path(holePts));
    });

    const geom = new THREE.ShapeGeometry(shape, 1);
    geom.rotateX(-Math.PI / 2);

    const pos = geom.attributes.position;
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uv[i * 2] = pos.getX(i) / tileM;
      uv[i * 2 + 1] = pos.getZ(i) / tileM;
    }
    geom.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geom.computeVertexNormals();

    const mesh = new THREE.Mesh(geom, material);
    mesh.position.y = seaLevelY + 0.02;
    mesh.receiveShadow = true;
    mesh.name = `sea_island_${isl.id}`;
    mesh.userData = { water_surface: true, sea_island_id: isl.id };
    group.add(mesh);
  }

  return group;
}

// ---------------------------------------------------------------- Material ball thumbnails (cached data URLs)

const _ballCache = new Map();

export function getSeaBallDataUrl(presetId = 'coastal') {
  const id = SEA_PRESETS[presetId] ? presetId : 'coastal';
  if (_ballCache.has(id)) return _ballCache.get(id);
  if (typeof document === 'undefined') return '';
  const p = SEA_PRESETS[id];
  const s = 96;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d');
  const cx = s / 2, cy = s / 2, rad = s * 0.44;

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, rad, 0, Math.PI * 2);
  ctx.clip();

  const g = ctx.createRadialGradient(cx - rad * 0.28, cy - rad * 0.34, rad * 0.08, cx, cy, rad * 1.1);
  g.addColorStop(0, p.foamColor);
  g.addColorStop(0.28, p.color);
  g.addColorStop(0.88, p.deepColor);
  g.addColorStop(1, '#02070d');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);

  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 9; i++) {
    const yy = cy - rad * 0.6 + i * (rad * 0.16);
    ctx.beginPath();
    ctx.moveTo(cx - rad, yy);
    ctx.bezierCurveTo(cx - rad * 0.35, yy + (i % 2 ? 4 : -4), cx + rad * 0.35, yy + (i % 2 ? -4 : 4), cx + rad, yy);
    ctx.stroke();
  }

  const sg = ctx.createRadialGradient(cx - rad * 0.3, cy - rad * 0.38, 1, cx - rad * 0.3, cy - rad * 0.38, rad * 0.38);
  sg.addColorStop(0, 'rgba(255,255,255,0.92)');
  sg.addColorStop(0.35, 'rgba(220,245,255,0.35)');
  sg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sg;
  ctx.fillRect(0, 0, s, s);

  ctx.restore();
  const url = c.toDataURL('image/png');
  _ballCache.set(id, url);
  return url;
}
