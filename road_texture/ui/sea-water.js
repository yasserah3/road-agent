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
  waves3d: true,
  waveSwell3d: 0.75,    // metres of GPU 3D Gerstner wave swell amplitude
  foam3d: true,         // 3D breaking crest whitecaps & 3D shoreline surf lift
  shoreFoam: 1.0,       // shoreline surf foam intensity (0..2)
  shoreWidth: 8.0,      // shoreline surf zone width in metres (2..20)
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
    ...makeWaveSpectrum(202, 14, 8, 22, 0.78),
    ...makeWaveSpectrum(303, 18, 24, 58, 0.52),
  ];
  const hPrimary = buildWaveField(nSize, swellWaves, 1.85);
  const nDataPrimary = buildNormalDataFromHeight(hPrimary, nSize, 14.5);
  const normalMap = rgbaToExportableTexture(THREE, nDataPrimary, nSize, nSize, {
    colorSpace: THREE.NoColorSpace, wrap: THREE.RepeatWrapping, flipY: false, maxAnisotropy,
  });

  const cSize = 512;
  const rippleWaves = [
    ...makeWaveSpectrum(404, 12, 4, 14, 0.90),
    ...makeWaveSpectrum(505, 16, 16, 44, 0.65),
    ...makeWaveSpectrum(606, 14, 46, 92, 0.36),
  ];
  const hRipples = buildWaveField(cSize, rippleWaves, 1.55);
  const nDataRipples = buildNormalDataFromHeight(hRipples, cSize, 12.0);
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

  const fSize = 512;
  const f1 = buildPeriodicNoise(fSize, 8, 701);
  const f2 = buildPeriodicNoise(fSize, 18, 702);
  const f3 = buildPeriodicNoise(fSize, 38, 703);
  const fData = new Uint8Array(fSize * fSize * 4);
  for (let i = 0; i < fSize * fSize; i++) {
    const ridge1 = 1 - Math.abs(f1[i] * 2 - 1);
    const ridge2 = 1 - Math.abs(f2[i] * 2 - 1);
    const caustic = Math.pow(ridge1 * 0.58 + ridge2 * 0.42, 3.6);
    const fineFoam = Math.pow(clamp(f3[i] * 1.15 - 0.15, 0, 1), 2.2);
    const p = i * 4;
    fData[p] = clamp(Math.round(caustic * 255), 0, 255);       // R = crisp caustic veins
    fData[p + 1] = clamp(Math.round(fineFoam * 255), 0, 255);  // G = cellular whitecap foam
    fData[p + 2] = clamp(Math.round((0.76 + f3[i] * 0.24) * 255), 0, 255); // B = subtle tonal variation
    fData[p + 3] = 255;
  }
  const foamMap = rgbaToExportableTexture(THREE, fData, fSize, fSize, {
    colorSpace: THREE.NoColorSpace, wrap: THREE.RepeatWrapping, flipY: false, maxAnisotropy,
  });

  // Wave AO + Crest + Parallax Height map (512x512, matching primary swell field)
  const aoHData = new Uint8Array(nSize * nSize * 4);
  for (let i = 0; i < nSize * nSize; i++) {
    const h = clamp(hPrimary[i], 0, 1);
    const ao = clamp(0.42 + 0.58 * Math.pow(h, 0.72), 0, 1); // deeper occlusion in wave troughs
    const crest = clamp((h - 0.52) / 0.48, 0, 1);
    const p = i * 4;
    aoHData[p] = Math.round(ao * 255);      // R = Wave Trough AO
    aoHData[p + 1] = Math.round(crest * 255); // G = Wave Crest Mask
    aoHData[p + 2] = Math.round(h * 255);     // B = Wave Height (Parallax)
    aoHData[p + 3] = 255;
  }
  const waveAoHeightMap = rgbaToExportableTexture(THREE, aoHData, nSize, nSize, {
    colorSpace: THREE.NoColorSpace, wrap: THREE.RepeatWrapping, flipY: false, maxAnisotropy,
  });

  return {
    normalMap,
    rippleNormalMap,
    roughnessMap,
    foamMap,
    waveAoHeightMap,
    dispose() {
      normalMap.dispose();
      rippleNormalMap.dispose();
      roughnessMap.dispose();
      foamMap.dispose();
      waveAoHeightMap.dispose();
    },
  };
}

// ---------------------------------------------------------------- Radial-LOD Sea Geometry

// Lightweight radial-LOD disc (~11.6K tris): dense rings near the site/coastline for smooth 3D
// Gerstner swells & shoreline surf curls, stretching exponentially out to the 12 km horizon.
export function createRadialSeaGeometry(THREE, rings = 52, segments = 112) {
  const verts = [];
  const uvs = [];
  const norms = [];
  const indices = [];

  // Center vertex (0, 0, 0)
  verts.push(0, 0, 0);
  uvs.push(0.5, 0.5);
  norms.push(0, 1, 0);

  for (let r = 1; r <= rings; r++) {
    const t = r / rings;
    // Exponential radial stretch: high resolution near site (0..500 m), sparse toward 12 km horizon
    const rad = 0.72 * Math.pow(t, 2.35);
    for (let s = 0; s < segments; s++) {
      const ang = (s / segments) * Math.PI * 2;
      const x = Math.cos(ang) * rad;
      const z = Math.sin(ang) * rad;
      verts.push(x, 0, z);
      uvs.push(x + 0.5, z + 0.5);
      norms.push(0, 1, 0);
    }
  }

  // Center fan (ring 1)
  for (let s = 0; s < segments; s++) {
    const next = (s + 1) % segments;
    indices.push(0, 1 + next, 1 + s);
  }
  // Concentric quad rings
  for (let r = 1; r < rings; r++) {
    const rowA = 1 + (r - 1) * segments;
    const rowB = 1 + r * segments;
    for (let s = 0; s < segments; s++) {
      const next = (s + 1) % segments;
      const a0 = rowA + s, a1 = rowA + next;
      const b0 = rowB + s, b1 = rowB + next;
      indices.push(a0, a1, b0);
      indices.push(a1, b1, b0);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norms, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

// ---------------------------------------------------------------- Material factory

export function createSeaMaterial(THREE, settings = {}, sharedTextures = null, { isIsland = false, alphaMap = null, worldSpanM = 12000 } = {}) {
  const preset = SEA_PRESETS[settings.preset] || SEA_PRESETS.coastal;
  const ownTextures = !sharedTextures;
  const tex = sharedTextures || createSeaTextures(THREE);

  const dummyTerrainTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  dummyTerrainTex.needsUpdate = true;

  const seaUniforms = {
    uSeaTime: { value: 0.0 },
    uSeaWaveScale: { value: preset.waveScale || 45.0 },
    uSeaWaveStr: { value: preset.waveStrength || 1.05 },
    uSeaFoam: { value: preset.foam ?? 0.18 },
    uSeaSpec: { value: preset.specular ?? 1.35 },
    uSeaRough: { value: preset.roughness ?? 0.08 },
    uSea3dWaves: { value: settings.waves3d === false ? 0.0 : 1.0 },
    uSeaSwell3d: { value: Number(settings.waveSwell3d ?? 0.75) },
    uSea3dFoam: { value: settings.foam3d === false ? 0.0 : 1.0 },
    uSeaShoreFoam: { value: Number(settings.shoreFoam ?? 1.0) },
    uSeaShoreWidth: { value: Number(settings.shoreWidth ?? 8.0) },
    uSeaDeepCol: { value: new THREE.Color(preset.deepColor) },
    uSeaShallowCol: { value: new THREE.Color(preset.color) },
    uSeaFoamCol: { value: new THREE.Color(preset.foamColor) },
    uSeaSkyCol: { value: new THREE.Color('#9ab5c9') },
    uSeaNrmA: { value: tex.normalMap },
    uSeaNrmB: { value: tex.rippleNormalMap },
    uSeaFoamTex: { value: tex.foamMap },
    uSeaAoHeight: { value: tex.waveAoHeightMap },
    uTerrainHeightTex: { value: dummyTerrainTex },
    uTerrainBounds: { value: new THREE.Vector4(0, 0, 100, 100) }, // (offsetX, offsetZ, widthM, depthM)
    uTerrainScale: { value: new THREE.Vector2(1.0, 0.0) },        // (maxHeightM, activeFlag)
  };

  const mat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#ffffff'),
    roughness: preset.roughness,
    metalness: preset.metalness,
    clearcoat: preset.clearcoat,
    clearcoatRoughness: preset.clearcoatRoughness,
    ior: 1.333,
    reflectivity: 0.94,
    envMapIntensity: preset.specular,
    transparent: true,
    opacity: preset.opacity,
    depthWrite: false,
    side: THREE.FrontSide,
    alphaMap: alphaMap || null,
  });

  // Zero-tiling GPU 3D Gerstner Waves + 3D Breaking Shoreline Surf + Parallax Occlusion + Wave Trough AO shader
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, seaUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uSeaTime;
        uniform float uSeaWaveScale;
        uniform float uSea3dWaves;
        uniform float uSeaSwell3d;
        uniform float uSea3dFoam;
        uniform float uSeaShoreWidth;
        uniform sampler2D uTerrainHeightTex;
        uniform vec4 uTerrainBounds;
        uniform vec2 uTerrainScale;
        varying vec3 vSeaWorldPos;
        varying float vWaveCrest;
        varying vec2 vWaveSlope;
        varying float vSurf3dLift;

        // Single directional Gerstner wave accumulating 3D displacement (dx, dy, dz) and slope (dY/dX, dY/dZ)
        void addGerstner(vec2 xz, vec2 dir, float wl, float amp, float steep, float spd, float t, inout vec3 disp, inout vec2 slope){
          float k = 6.2831853 / max(3.0, wl);
          float ph = dot(dir, xz) * k + t * spd;
          float c = cos(ph), s = sin(ph);
          float q = steep / (k * max(amp, 0.001));
          disp.x += dir.x * (q * amp * c);
          disp.z += dir.y * (q * amp * c);
          disp.y += amp * s;
          float d = amp * k * c;
          slope += dir * d;
        }
      `)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vWaveCrest = 0.0;
        vWaveSlope = vec2(0.0);
        vSurf3dLift = 0.0;
        vec4 rtaW0 = modelMatrix * vec4(transformed, 1.0);
        vec3 rtaDisp = vec3(0.0);
        vec2 rtaSlope = vec2(0.0);
        float distSite = length(rtaW0.xz - uTerrainBounds.xy);
        float swellFade = 1.0 - smoothstep(320.0, 1800.0, distSite);

        // Compute terrain water depth in vertex shader for shallow wave damping & 3D breaking surf curls
        float vDepth = 25.0;
        if(uTerrainScale.y > 0.5){
          vec2 vtUV = (rtaW0.xz - uTerrainBounds.xy) / max(uTerrainBounds.zw, vec2(1.0)) + 0.5;
          if(vtUV.x > 0.002 && vtUV.x < 0.998 && vtUV.y > 0.002 && vtUV.y < 0.998){
            float vTerrY = texture2D(uTerrainHeightTex, vtUV).r * uTerrainScale.x - 0.04;
            vDepth = rtaW0.y - vTerrY;
          }
        }
        float shallowDamp = smoothstep(-0.2, 4.0, vDepth);

        if(uSea3dWaves > 0.5 && uSeaSwell3d > 0.004 && swellFade > 0.001){
          float sc = max(14.0, uSeaWaveScale);
          float amp = uSeaSwell3d * swellFade * shallowDamp;
          addGerstner(rtaW0.xz, normalize(vec2( 0.86,  0.51)), sc * 1.15, amp * 0.44, 0.28, 1.35, uSeaTime, rtaDisp, rtaSlope);
          addGerstner(rtaW0.xz, normalize(vec2(-0.58,  0.81)), sc * 0.72, amp * 0.28, 0.24, 1.75, uSeaTime, rtaDisp, rtaSlope);
          addGerstner(rtaW0.xz, normalize(vec2( 0.24, -0.97)), sc * 0.46, amp * 0.17, 0.20, 2.25, uSeaTime, rtaDisp, rtaSlope);
          addGerstner(rtaW0.xz, normalize(vec2(-0.92, -0.39)), sc * 0.28, amp * 0.10, 0.16, 2.85, uSeaTime, rtaDisp, rtaSlope);
          vWaveCrest = clamp((rtaDisp.y / max(amp, 0.05)) * 0.55 + 0.45, 0.0, 1.0);
        }

        // 3D Breaking Shoreline Surf Curls (physically lifts & rolls white surf onto beaches!)
        if(uSea3dFoam > 0.5 && uTerrainScale.y > 0.5 && vDepth > -0.3 && vDepth < uSeaShoreWidth * 1.15){
          float sw = max(2.0, uSeaShoreWidth);
          float sEnv = smoothstep(-0.2, 0.85, vDepth) * (1.0 - smoothstep(sw * 0.35, sw * 1.1, vDepth));
          float sPhase = vDepth * (2.6 / max(0.5, sw * 0.14)) - uSeaTime * 2.25 + sin(rtaW0.x * 0.09 + rtaW0.z * 0.07) * 1.8;
          float curl = pow(max(0.0, sin(sPhase) * 0.5 + 0.5), 2.2) * sEnv;
          float lift = curl * max(0.28, uSeaSwell3d * 0.55);
          rtaDisp.y += lift;
          vSurf3dLift = curl;
          rtaSlope += vec2(cos(sPhase) * 0.18 * sEnv);
        }

        // Apply world-space displacement back into local geometry space
        vec3 invScale = vec3(
          1.0 / max(length(modelMatrix[0].xyz), 1e-4),
          1.0 / max(length(modelMatrix[1].xyz), 1e-4),
          1.0 / max(length(modelMatrix[2].xyz), 1e-4)
        );
        transformed += rtaDisp * invScale;
        vWaveSlope = rtaSlope;
      `)
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvSeaWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uSeaTime;
        uniform float uSeaWaveScale;
        uniform float uSeaWaveStr;
        uniform float uSeaFoam;
        uniform float uSeaSpec;
        uniform float uSeaRough;
        uniform float uSea3dWaves;
        uniform float uSea3dFoam;
        uniform float uSeaShoreFoam;
        uniform float uSeaShoreWidth;
        uniform vec3 uSeaDeepCol;
        uniform vec3 uSeaShallowCol;
        uniform vec3 uSeaFoamCol;
        uniform vec3 uSeaSkyCol;
        uniform sampler2D uSeaNrmA;
        uniform sampler2D uSeaNrmB;
        uniform sampler2D uSeaFoamTex;
        uniform sampler2D uSeaAoHeight;
        uniform sampler2D uTerrainHeightTex;
        uniform vec4 uTerrainBounds;
        uniform vec2 uTerrainScale;
        varying vec3 vSeaWorldPos;
        varying float vWaveCrest;
        varying vec2 vWaveSlope;
        varying float vSurf3dLift;

        mat2 seaRot(float a){
          float c = cos(a), s = sin(a);
          return mat2(c, -s, s, c);
        }
        vec3 seaSampleNrm(sampler2D t, vec2 uv){
          vec3 n = texture2D(t, uv).xyz * 2.0 - 1.0;
          return vec3(n.xy, max(0.2, n.z));
        }
        // 4-step Steep Parallax Occlusion Mapping for zero-cost 3D wave depth illusion
        vec2 seaParallaxUV(vec2 uv, vec2 pDir, float depth){
          if(depth < 0.002) return uv;
          const int STEPS = 4;
          float layerStep = 1.0 / float(STEPS);
          float curLayer = 0.0;
          vec2 deltaUV = pDir * (depth / float(STEPS));
          vec2 curUV = uv;
          float curH = texture2D(uSeaAoHeight, curUV).b;
          for(int i = 0; i < STEPS; i++){
            if(curLayer >= curH) break;
            curUV -= deltaUV;
            curH = texture2D(uSeaAoHeight, curUV).b;
            curLayer += layerStep;
          }
          vec2 prevUV = curUV + deltaUV;
          float afterD = curH - curLayer;
          float beforeD = texture2D(uSeaAoHeight, prevUV).b - (curLayer - layerStep);
          float w = clamp(afterD / (afterD - beforeD + 1e-4), 0.0, 1.0);
          return mix(curUV, prevUV, w);
        }
      `)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 seaToCam = cameraPosition - vSeaWorldPos;
        float seaDist = length(seaToCam);
        vec3 seaView = seaToCam / max(seaDist, 1e-4);

        // 3 incommensurate world-space scales + irrational rotations => ZERO visible tiling
        float invSc = 1.0 / max(4.0, uSeaWaveScale);
        vec2 wp = vSeaWorldPos.xz * invSc;
        float tS = uSeaTime;

        float microFade = 1.0 - smoothstep(45.0, 260.0, seaDist);
        float pomFade = 1.0 - smoothstep(75.0, 340.0, seaDist);
        float farFade = 1.0 - smoothstep(450.0, 2600.0, seaDist);

        // Parallax view ray offset on primary swell + cross-swell
        vec2 pDir = seaView.xz / max(abs(seaView.y), 0.34);
        float pomDepth = clamp(uSeaWaveStr * 0.055, 0.01, 0.11) * pomFade;

        // Layer 1: Primary ocean swells with Steep Parallax Occlusion + Wave Trough AO
        vec2 uv1Base = wp * 1.0 + vec2(tS * 0.042, tS * 0.021);
        vec2 uv1 = seaParallaxUV(uv1Base, pDir, pomDepth);
        vec3 n1 = seaSampleNrm(uSeaNrmA, uv1);
        vec3 aoh1 = texture2D(uSeaAoHeight, uv1).rgb;

        // Layer 2: Broad cross-swell rotated 37 deg + parallax + domain warp from Layer 1
        vec2 uv2Base = seaRot(0.6458) * (wp * 0.43) + vec2(-tS * 0.026, tS * 0.034) + n1.xy * 0.06;
        vec2 uv2 = seaParallaxUV(uv2Base, seaRot(0.6458) * pDir, pomDepth * 0.72);
        vec3 n2 = seaSampleNrm(uSeaNrmA, uv2);
        vec3 aoh2 = texture2D(uSeaAoHeight, uv2).rgb;

        // Layer 3: Crisp close-up capillary wind ripples rotated -61 deg
        vec2 uv3 = seaRot(-1.0646) * (wp * 2.83) + vec2(tS * 0.088, -tS * 0.062) + n2.xy * 0.045;
        vec3 n3 = seaSampleNrm(uSeaNrmB, uv3);

        // Combined wave trough Ambient Occlusion & crest height
        float waveAO = mix(0.60, 1.06, clamp(aoh1.r * 0.58 + aoh2.r * 0.42, 0.0, 1.0));
        float waveCrestH = clamp(aoh1.g * 0.6 + aoh2.g * 0.4, 0.0, 1.0);

        // Combine analytical 3D Gerstner slope + 3-scale normal maps
        vec2 combXY = (n1.xy * 0.52 + n2.xy * 0.38) * mix(0.28, 1.0, farFade) + n3.xy * (0.44 * microFade);
        combXY = combXY * (uSeaWaveStr * 0.62) - vWaveSlope * 0.85;
        vec3 seaWorldNrm = normalize(vec3(combXY.x, 1.0, combXY.y));

        // Physical Schlick Fresnel
        float ndotv = clamp(dot(seaWorldNrm, seaView), 0.0, 1.0);
        float fresnel = clamp(0.03 + 0.97 * pow(1.0 - ndotv, 4.4), 0.0, 1.0);

        // Dual-scale anti-tiled foam & caustic textures
        vec3 fA = texture2D(uSeaFoamTex, seaRot(0.41) * (wp * 0.95) + vec2(tS * 0.020, -tS * 0.015) + combXY * 0.14).rgb;
        vec3 fB = texture2D(uSeaFoamTex, seaRot(-1.17) * (wp * 2.35) + vec2(-tS * 0.034, tS * 0.026)).rgb;
        float foamNoise = clamp(fA.g * 0.55 + fB.g * 0.45, 0.0, 1.0);

        // Terrain-aware exact shoreline depth -> Shallow Turquoise + Animated Surf Waves + Contact Foam
        float shoreFoam = 0.0;
        float shallowMask = 0.0;
        float shoreAlpha = 1.0;
        if(uTerrainScale.y > 0.5){
          vec2 tUV = (vSeaWorldPos.xz - uTerrainBounds.xy) / max(uTerrainBounds.zw, vec2(1.0)) + 0.5;
          if(tUV.x > 0.002 && tUV.x < 0.998 && tUV.y > 0.002 && tUV.y < 0.998){
            float terrY = texture2D(uTerrainHeightTex, tUV).r * uTerrainScale.x - 0.04;
            float wDepth = vSeaWorldPos.y - terrY;
            float sw = max(2.0, uSeaShoreWidth);
            if(wDepth < sw * 1.8){
              shallowMask = 1.0 - smoothstep(0.0, sw * 1.45, max(0.0, wDepth));
              shoreAlpha = smoothstep(-0.18, 0.85, wDepth);
              // Frothy white waterline contact foam
              float edgeZone = 1.0 - smoothstep(0.0, max(1.1, sw * 0.24), max(0.0, wDepth));
              float contactFoam = smoothstep(0.16, 0.70, edgeZone + foamNoise * 0.46) * edgeZone;
              // Rolling animated surf bands breaking toward shore
              float surfEnv = smoothstep(0.15, 0.9, wDepth) * (1.0 - smoothstep(sw * 0.30, sw * 0.95, wDepth));
              float surfWave = sin(wDepth * (2.6 / max(0.5, sw * 0.14)) - tS * 2.25 + fA.r * 3.8 + fB.g * 2.4);
              float surfLine = smoothstep(0.28, 0.86, surfWave * 0.5 + 0.5 + foamNoise * 0.26) * surfEnv;
              float surfBoost = uSea3dFoam > 0.5 ? (1.0 + vSurf3dLift * 0.85) : 0.72;
              shoreFoam = clamp((contactFoam * 1.15 + surfLine * 0.82) * uSeaShoreFoam * surfBoost, 0.0, 1.0);
            }
          }
        }

        // Rich deep-to-shallow water body + trough AO + 3D backlit crest scatter
        float crest = clamp(length(combXY) * 1.25 + waveCrestH * 0.40 + vWaveCrest * 0.45, 0.0, 1.0);
        vec3 shallowAqua = mix(uSeaShallowCol, vec3(0.24, 0.78, 0.80), 0.48);
        vec3 bodyCol = mix(uSeaDeepCol, uSeaShallowCol, clamp(0.22 + crest * 0.45 + (1.0 - ndotv) * 0.20, 0.0, 1.0));
        bodyCol = mix(bodyCol, shallowAqua, clamp(shallowMask * 0.76 + vWaveCrest * 0.28 * uSea3dWaves, 0.0, 0.88));
        bodyCol *= mix(1.0, waveAO, 0.75 * pomFade + 0.25);

        // Open-water caustics + 3D crest whitecap foam + lacy wind-foam streaks + shoreline surf foam
        float foamVis = mix(0.55, 1.0, farFade);
        float causticVein = (fA.r * 0.6 + fB.r * 0.4) * (1.0 - fresnel * 0.60) * max(microFade, shallowMask);
        // High-contrast cellular foam lace (sharpened so individual frothy veins pop against deep water)
        float foamCells = pow(clamp(fA.g * 0.55 + fB.g * 0.45, 0.0, 1.0), 1.35);
        float foamFilaments = pow(clamp(fA.r * 0.50 + fB.g * 0.50, 0.0, 1.0), 1.55);
        float foamAmt = clamp(uSeaFoam, 0.0, 1.0);
        // Crest signal peaks cleanly on wave ridges (0..1)
        float crestSignal = clamp(crest * 0.55 + vWaveCrest * 0.65 + waveCrestH * 0.35, 0.0, 1.2);
        // At foam=0 -> 0%; at foam=0.35 -> subtle ~10% whitecaps on peaks; at foam=1.0 -> rich ~38% frothy whitecaps & wind streaks
        float capField = crestSignal * 0.52 + foamCells * 0.62;
        float capLo = mix(0.96, 0.52, pow(foamAmt, 0.9));
        float capHi = capLo + mix(0.16, 0.22, foamAmt);
        float whitecap = smoothstep(capLo, capHi, capField) * smoothstep(0.02, 0.16, foamAmt);
        // Secondary wind-blown lacy foam filaments (only visible when foam > 0.25)
        float streakField = foamFilaments * 0.72 + foamCells * 0.38;
        float streakFoam = smoothstep(mix(0.92, 0.50, foamAmt), mix(1.02, 0.72, foamAmt), streakField) * smoothstep(0.18, 0.95, foamAmt) * 0.85;
        float crestFoam3d = (uSea3dFoam > 0.5)
          ? smoothstep(mix(0.88, 0.48, foamAmt), mix(1.04, 0.70, foamAmt), vWaveCrest * 0.68 + foamCells * 0.52 + vSurf3dLift * 0.65) * smoothstep(0.02, 0.18, foamAmt)
          : 0.0;
        float openFoam = clamp(max(max(whitecap, crestFoam3d), streakFoam) * foamVis, 0.0, 0.96);
        float totalFoam = clamp(openFoam + shoreFoam * (0.72 + foamAmt * 0.55), 0.0, 0.98);

        bodyCol += shallowAqua * (causticVein * (foamAmt * 0.35 + shallowMask * 0.45));
        // Crisp bright white sunlit foam on crests, wind streaks & surf curls
        vec3 baseFoamCol = mix(uSeaFoamCol, vec3(0.97, 0.99, 1.0), 0.65);
        vec3 litFoamCol = mix(baseFoamCol, vec3(1.0), clamp((vSurf3dLift + vWaveCrest) * 0.35 * uSea3dFoam + openFoam * 0.35, 0.0, 0.55));
        bodyCol = mix(bodyCol, litFoamCol, totalFoam);

        // Grazing Fresnel sky reflection — capped so deep/shallow blue-turquoise water never washes out to white
        float roughClamp = clamp(uSeaRough, 0.0, 1.0);
        float specClamp = clamp(uSeaSpec, 0.0, 3.0);
        float reflStrength = clamp(specClamp * 0.50, 0.0, 0.88) * (1.0 - roughClamp * 0.80);
        vec3 skyRefl = mix(uSeaSkyCol * 0.65, uSeaSkyCol * 0.98, clamp(specClamp * 0.35, 0.0, 1.0));
        float reflMix = clamp(fresnel * 0.52 * reflStrength, 0.0, 0.48) * (1.0 - totalFoam * 0.90);
        vec3 waterCol = mix(bodyCol, skyRefl, reflMix);

        // Direct analytical sun specular sparkle (kept restrained inside albedo slot)
        vec3 sunDir = normalize(vec3(0.45, 0.62, 0.64));
        vec3 halfVec = normalize(sunDir + seaView);
        float specPow = mix(260.0, 12.0, pow(roughClamp, 0.7));
        float sunSparkle = pow(max(dot(seaWorldNrm, halfVec), 0.0), specPow) * specClamp * mix(0.65, 0.12, roughClamp) * (1.0 - totalFoam * 0.88);
        waterCol += vec3(1.0, 0.97, 0.91) * sunSparkle;

        // Subtle far-distance horizon blend only — avoids double-fogging on top of scene.fog
        float horizonFog = smoothstep(4500.0, 20000.0, seaDist);
        waterCol = mix(waterCol, uSeaSkyCol * 0.85, horizonFog * 0.25);

        diffuseColor.rgb = waterCol;
        diffuseColor.a *= clamp(max(shoreAlpha, max(shoreFoam * 0.94, totalFoam * 0.92)), 0.0, 1.0);
      `)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + totalFoam * 0.62 + (1.0 - farFade) * 0.10, 0.02, 0.98);
      `)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize((viewMatrix * vec4(seaWorldNrm, 0.0)).xyz);
      `);
  };
  mat.customProgramCacheKey = () => 'rta-zero-tiling-ocean-3d-gerstner-surf-v6';

  mat.userData = {
    water_surface: true,
    sea_material: true,
    sea_preset: preset.id,
    sea_island: !!isIsland,
  };

  function applySettings(s = {}, spanM = worldSpanM) {
    const p = SEA_PRESETS[s.preset] || SEA_PRESETS.coastal;
    const waveStr = clamp(Number(s.waveStrength ?? p.waveStrength), 0.05, 2.5);
    const rough = clamp(Number(s.roughness ?? p.roughness), 0.0, 1.0);
    const spec = clamp(Number(s.specular ?? p.specular), 0.0, 3.0);
    const foam = clamp(Number(s.foam ?? p.foam), 0, 1);
    const op = clamp(Number(s.opacity ?? p.opacity), 0.2, 1);
    const scaleM = clamp(Number(s.waveScale ?? p.waveScale), 5, 400);

    seaUniforms.uSeaWaveScale.value = scaleM;
    seaUniforms.uSeaWaveStr.value = waveStr;
    seaUniforms.uSeaFoam.value = foam;
    seaUniforms.uSeaSpec.value = spec;
    seaUniforms.uSeaRough.value = rough;
    seaUniforms.uSea3dWaves.value = s.waves3d === false ? 0.0 : 1.0;
    seaUniforms.uSeaSwell3d.value = clamp(Number(s.waveSwell3d ?? 0.75), 0.0, 2.5);
    seaUniforms.uSea3dFoam.value = s.foam3d === false ? 0.0 : 1.0;
    seaUniforms.uSeaShoreFoam.value = clamp(Number(s.shoreFoam ?? 1.0), 0.0, 2.0);
    seaUniforms.uSeaShoreWidth.value = clamp(Number(s.shoreWidth ?? 8.0), 2.0, 20.0);
    seaUniforms.uSeaDeepCol.value.set(p.deepColor);
    seaUniforms.uSeaShallowCol.value.set(p.color);
    seaUniforms.uSeaFoamCol.value.set(p.foamColor);

    mat.roughness = clamp(rough, 0.02, 1.0);
    mat.metalness = p.metalness * clamp(spec, 0.0, 1.0) * (1.0 - rough * 0.7);
    mat.clearcoat = clamp(p.clearcoat * clamp(spec, 0.0, 1.0) * (1.0 - rough * 0.85), 0.0, 1.0);
    mat.clearcoatRoughness = clamp(rough, 0.02, 1.0);
    mat.specularIntensity = clamp(spec, 0.0, 2.0);
    mat.envMapIntensity = clamp(spec * (1.0 - rough * 0.65) * 0.42, 0.0, 0.55);
    mat.opacity = op;
    mat.transparent = true;
    mat.depthWrite = false;
    mat.userData.sea_preset = p.id;
    mat.needsUpdate = true;
  }

  function setTerrainHeightField(heightTex, bounds, maxHeightM) {
    if (heightTex && bounds && maxHeightM > 0) {
      seaUniforms.uTerrainHeightTex.value = heightTex;
      seaUniforms.uTerrainBounds.value.set(bounds.offsetX || 0, bounds.offsetZ || 0, bounds.widthM || 100, bounds.depthM || 100);
      seaUniforms.uTerrainScale.value.set(maxHeightM, 1.0);
    } else {
      seaUniforms.uTerrainHeightTex.value = dummyTerrainTex;
      seaUniforms.uTerrainScale.value.set(1.0, 0.0);
    }
  }

  function setSkyColor(color) {
    if (!color) return;
    const c = color.clone ? color.clone() : new THREE.Color(color);
    const lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    const scale = lum > 0.42 ? (0.42 / lum) : 1.0;
    seaUniforms.uSeaSkyCol.value.setRGB(c.r * scale, c.g * scale, c.b * scale);
  }

  function animate(timeMs, s = {}) {
    if (s.animate === false) return;
    const speed = clamp(Number(s.waveSpeed ?? 1.0), 0.1, 4.0);
    seaUniforms.uSeaTime.value = (timeMs * 0.001) * speed;
  }

  applySettings(settings, worldSpanM);

  return {
    material: mat,
    textures: tex,
    uniforms: seaUniforms,
    applySettings,
    setTerrainHeightField,
    setSkyColor,
    animate,
    dispose() {
      mat.dispose();
      dummyTerrainTex.dispose();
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
