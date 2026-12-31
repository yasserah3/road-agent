// Dynamic Creation Modular Material Engine
// Converts any multi-material 3D object into a single-material, single-texture Dynamic Creation Object:
// 1. Analyzes all Material IDs & 3D surface areas for texel-density-weighted bin packing.
// 2. Bakes all original material textures into ONE modular atlas texture (1024 / 2048 / 4096) with gutter bleed.
// 3. Unwraps/remaps every face's UVs onto its UV Node's atlas tile while preserving texel density + writes aUvNodeId.
// 4. Renders all 7 PBR channels (Base Color, Normal, Roughness, Specular, AO, Alpha, Metalness) live on the GPU
//    from ONLY that 1 modular RGB texture, with per-UV-node Photoshop/Substance blend mode attributes.

export const ATTRIBUTE_CHANNELS = [
  { id: 'baseColor', label: 'Base Color', kind: 'color', defaultValue: '#d8cfc4', desc: 'Tint or paint over this UV region Base Color' },
  { id: 'normal', label: 'Normal', kind: 'scalar', min: 0, max: 3, step: 0.05, defaultValue: 1.2, desc: 'Modulate extracted tangent-space normal relief' },
  { id: 'roughness', label: 'Roughness', kind: 'scalar', min: 0, max: 1, step: 0.02, defaultValue: 0.45, desc: 'Override or blend surface roughness on this UV region' },
  { id: 'specular', label: 'Specular', kind: 'scalar', min: 0, max: 1, step: 0.02, defaultValue: 0.55, desc: 'Control dielectric specular reflection intensity' },
  { id: 'ao', label: 'Ambient Occlusion', kind: 'scalar', min: 0, max: 1, step: 0.02, defaultValue: 0.85, desc: 'Adjust crevice ambient occlusion darkening' },
  { id: 'alpha', label: 'Alpha Map', kind: 'scalar', min: 0, max: 1, step: 0.02, defaultValue: 1.0, desc: 'Control opacity / cutout alpha on this UV region' },
  { id: 'metalness', label: 'Metalness', kind: 'scalar', min: 0, max: 1, step: 0.02, defaultValue: 0.15, desc: 'Adjust metallic vs dielectric response' },
  { id: 'tileSize', label: 'Tile Size', kind: 'tile', min: 0.1, max: 32, step: 0.1, defaultValue: 1.0, desc: 'Control UV tile repeat / texel density scale on this UV region' },
];

export const ATTRIBUTE_CHANNEL_MAP = Object.fromEntries(ATTRIBUTE_CHANNELS.map(c => [c.id, c]));

export const BLEND_MODES = [
  { id: 'normal', code: 0, label: 'Normal' },
  { id: 'multiply', code: 1, label: 'Multiply' },
  { id: 'overlay', code: 2, label: 'Overlay' },
  { id: 'screen', code: 3, label: 'Screen' },
  { id: 'add', code: 4, label: 'Add (Linear Dodge)' },
  { id: 'softLight', code: 5, label: 'Soft Light' },
  { id: 'replace', code: 6, label: 'Replace' },
];

export const BLEND_MODE_CODE = Object.fromEntries(BLEND_MODES.map(b => [b.id, b.code]));

export function defaultExtractionParams(matHints = {}) {
  return {
    normalStrength: matHints.normalStrength ?? 1.25,
    normalRadius: matHints.normalRadius ?? 1.5,
    roughnessContrast: matHints.roughnessContrast ?? 1.15,
    roughnessBias: matHints.roughnessBias ?? (matHints.roughness ?? 0.55),
    roughnessInvert: !!matHints.roughnessInvert,
    specularLevel: matHints.specularLevel ?? 0.52,
    aoStrength: matHints.aoStrength ?? 0.78,
    aoRadius: matHints.aoRadius ?? 2.0,
    alphaThreshold: matHints.alphaThreshold ?? 0.0,
    alphaInvert: !!matHints.alphaInvert,
    metalnessThreshold: matHints.metalnessThreshold ?? (matHints.metalness > 0.35 ? 0.35 : 1.0),
    metalnessSmooth: matHints.metalnessSmooth ?? 0.18,
  };
}

// Compute triangle area in 3D space
function triArea(ax, ay, az, bx, by, bz, cx, cy, cz) {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const acx = cx - ax, acy = cy - ay, acz = cz - az;
  const nx = aby * acz - abz * acy;
  const ny = abz * acx - abx * acz;
  const nz = abx * acy - aby * acx;
  return 0.5 * Math.hypot(nx, ny, nz);
}

// Analyze all meshes and unique Material IDs inside a Three.js Object3D root
export function analyzeObjectMaterials(THREE, root) {
  const matSlots = [];
  const matToSlot = new Map();
  const meshEntries = [];

  root.updateMatrixWorld(true);
  const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3();

  const registerMat = (mat, fallbackName) => {
    const key = mat ? (mat.uuid || mat.name || fallbackName) : fallbackName;
    if (matToSlot.has(key)) return matToSlot.get(key);
    const idx = matSlots.length;
    const colHex = mat?.color ? '#' + mat.color.getHexString() : '#b8b4ae';
    const slot = {
      index: idx,
      key,
      name: (mat?.name && mat.name.trim()) ? mat.name.trim() : fallbackName,
      material: mat || null,
      colorHex: colHex,
      roughness: typeof mat?.roughness === 'number' ? mat.roughness : 0.58,
      metalness: typeof mat?.metalness === 'number' ? mat.metalness : 0.08,
      opacity: typeof mat?.opacity === 'number' ? mat.opacity : 1.0,
      mapImage: mat?.map?.image || null,
      areaM2: 0,
      faceCount: 0,
    };
    matToSlot.set(key, slot);
    matSlots.push(slot);
    return slot;
  };

  root.traverse(node => {
    if (!node.isMesh || !node.geometry) return;
    const geo = node.geometry;
    const pos = geo.getAttribute('position');
    if (!pos || pos.count < 3) return;
    const index = geo.getIndex();
    const mats = Array.isArray(node.material) ? node.material : [node.material];
    const groups = (Array.isArray(node.material) && geo.groups?.length)
      ? geo.groups
      : [{ start: 0, count: index ? index.count : pos.count, materialIndex: 0 }];

    const groupSlots = [];
    for (const grp of groups) {
      const mIdx = Math.max(0, Math.min(mats.length - 1, grp.materialIndex || 0));
      const mat = mats[mIdx];
      const slot = registerMat(mat, `${node.name || 'Part'}_Mat_${matSlots.length + 1}`);
      const start = grp.start || 0;
      const count = grp.count || 0;
      let grpArea = 0;
      for (let i = start; i + 2 < start + count; i += 3) {
        const ia = index ? index.getX(i) : i;
        const ib = index ? index.getX(i + 1) : i + 1;
        const ic = index ? index.getX(i + 2) : i + 2;
        vA.fromBufferAttribute(pos, ia).applyMatrix4(node.matrixWorld);
        vB.fromBufferAttribute(pos, ib).applyMatrix4(node.matrixWorld);
        vC.fromBufferAttribute(pos, ic).applyMatrix4(node.matrixWorld);
        grpArea += triArea(vA.x, vA.y, vA.z, vB.x, vB.y, vB.z, vC.x, vC.y, vC.z);
      }
      slot.areaM2 += Math.max(0.05, grpArea);
      slot.faceCount += Math.floor(count / 3);
      groupSlots.push({ start, count, slotIndex: slot.index });
    }
    meshEntries.push({ mesh: node, groupSlots });
  });

  return { matSlots, meshEntries };
}

// Texel-density-weighted binary space / shelf rectangle packer into a square atlas [0..res, 0..res]
function packAtlasRects(slots, resolution, gutter = 4) {
  const n = slots.length;
  if (n === 0) return [];
  if (n === 1) {
    const pad = gutter;
    const w = resolution - pad * 2;
    return [{
      slotIndex: slots[0].index,
      px: pad, py: pad, pw: w, ph: w,
      u0: pad / resolution, v0: pad / resolution,
      u1: (pad + w) / resolution, v1: (pad + w) / resolution,
    }];
  }

  // Weight each slot by sqrt(areaM2) with a generous minimum floor so small trims stay crisp
  const rawWeights = slots.map(s => Math.sqrt(Math.max(0.25, s.areaM2)));
  const maxW = Math.max(...rawWeights, 1);
  const normWeights = rawWeights.map(w => Math.max(0.28, w / maxW));
  const totalAreaWeight = normWeights.reduce((acc, w) => acc + w * w, 0);

  // Order largest first for tight bin packing
  const items = slots.map((s, idx) => ({
    slotIndex: s.index,
    areaWeight: normWeights[idx] * normWeights[idx],
    weight: normWeights[idx],
  })).sort((a, b) => b.areaWeight - a.areaWeight);

  // Use recursive BSP / treemap squarified split so 100% of atlas pixels are utilized with proportional area!
  const rects = [];
  function splitRegion(list, x, y, w, h) {
    if (!list.length) return;
    if (list.length === 1) {
      const gx = Math.min(gutter, Math.floor(w * 0.08));
      const gy = Math.min(gutter, Math.floor(h * 0.08));
      const px = Math.round(x + gx);
      const py = Math.round(y + gy);
      const pw = Math.max(16, Math.round(w - gx * 2));
      const ph = Math.max(16, Math.round(h - gy * 2));
      rects.push({
        slotIndex: list[0].slotIndex,
        px, py, pw, ph,
        u0: px / resolution,
        v0: py / resolution,
        u1: (px + pw) / resolution,
        v1: (py + ph) / resolution,
      });
      return;
    }
    const sum = list.reduce((a, it) => a + it.areaWeight, 0);
    let half = 0;
    let splitIdx = 1;
    for (let i = 0; i < list.length - 1; i++) {
      half += list[i].areaWeight;
      splitIdx = i + 1;
      if (half >= sum * 0.5) break;
    }
    const leftList = list.slice(0, splitIdx);
    const rightList = list.slice(splitIdx);
    const ratio = Math.max(0.18, Math.min(0.82, leftList.reduce((a, it) => a + it.areaWeight, 0) / Math.max(1e-6, sum)));
    if (w >= h) {
      const lw = w * ratio;
      splitRegion(leftList, x, y, lw, h);
      splitRegion(rightList, x + lw, y, w - lw, h);
    } else {
      const lh = h * ratio;
      splitRegion(leftList, x, y, w, lh);
      splitRegion(rightList, x, y + lh, w, h - lh);
    }
  }
  splitRegion(items, 0, 0, resolution, resolution);
  rects.sort((a, b) => a.slotIndex - b.slotIndex);
  return rects;
}

// Draw a rich procedural PBR-ready base texture tile when an original material has no image map
function drawProceduralTile(ctx, x, y, w, h, slot) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  const hex = slot.colorHex || '#9a9690';
  ctx.fillStyle = hex;
  ctx.fillRect(x, y, w, h);

  // Subtle architectural surface pattern based on material name/properties so RGB->Normal/Roughness/AO extraction has rich detail
  const lname = (slot.name || '').toLowerCase();
  const seed = (slot.index + 1) * 137;
  const rand = i => {
    const s = Math.sin(seed + i * 12.9898) * 43758.5453;
    return s - Math.floor(s);
  };

  if (/brick|masonry|stone|block|wall|facade/.test(lname)) {
    const rows = 10, cols = 5;
    const rh = h / rows, cw = w / cols;
    ctx.strokeStyle = 'rgba(20,18,16,0.34)';
    ctx.lineWidth = Math.max(1.5, Math.min(w, h) * 0.008);
    for (let r = 0; r < rows; r++) {
      const ry = y + r * rh;
      const off = (r % 2) * (cw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const cx = x + c * cw + off;
        const shade = (rand(r * 17 + c) - 0.5) * 28;
        ctx.fillStyle = shade >= 0 ? `rgba(255,250,240,${(shade / 255).toFixed(3)})` : `rgba(18,14,10,${(-shade / 255).toFixed(3)})`;
        ctx.fillRect(cx + 1, ry + 1, cw - 2, rh - 2);
        ctx.strokeRect(cx, ry, cw, rh);
      }
    }
  } else if (/glass|window|glaz/.test(lname)) {
    const grad = ctx.createLinearGradient(x, y, x + w, y + h);
    grad.addColorStop(0, 'rgba(210,235,255,0.42)');
    grad.addColorStop(0.5, 'rgba(40,68,96,0.18)');
    grad.addColorStop(1, 'rgba(180,220,248,0.35)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(25,30,36,0.55)';
    ctx.lineWidth = Math.max(2, Math.min(w, h) * 0.025);
    ctx.strokeRect(x + 2, y + 2, w - 4, h - 4);
    ctx.beginPath();
    ctx.moveTo(x + w * 0.5, y); ctx.lineTo(x + w * 0.5, y + h);
    ctx.moveTo(x, y + h * 0.5); ctx.lineTo(x + w, y + h * 0.5);
    ctx.stroke();
  } else if (/wood|door|timber|shutter|plank/.test(lname)) {
    const planks = 12;
    const ph = h / planks;
    for (let i = 0; i < planks; i++) {
      const py = y + i * ph;
      const shade = (rand(i * 11) - 0.5) * 24;
      ctx.fillStyle = shade >= 0 ? `rgba(255,235,205,${(shade / 255).toFixed(3)})` : `rgba(22,12,6,${(-shade / 255).toFixed(3)})`;
      ctx.fillRect(x, py, w, ph);
      ctx.fillStyle = 'rgba(15,8,4,0.28)';
      ctx.fillRect(x, py, w, Math.max(1, ph * 0.08));
    }
  } else if (/metal|steel|iron|chrome|alum|frame|trim|shutter/.test(lname) || slot.metalness > 0.35) {
    for (let i = 0; i < 64; i++) {
      const py = y + (i / 64) * h;
      const alpha = 0.03 + rand(i * 7) * 0.06;
      ctx.fillStyle = i % 2 ? `rgba(255,255,255,${alpha.toFixed(3)})` : `rgba(0,0,0,${alpha.toFixed(3)})`;
      ctx.fillRect(x, py, w, Math.max(1, h / 64));
    }
  } else {
    // Organic stucco / concrete micro-grain
    const cells = 28;
    const cw = w / cells, ch = h / cells;
    for (let r = 0; r < cells; r++) {
      for (let c = 0; c < cells; c++) {
        const v = (rand(r * 31 + c * 13) - 0.5) * 24;
        ctx.fillStyle = v >= 0 ? `rgba(255,255,255,${(v / 255).toFixed(3)})` : `rgba(0,0,0,${(-v / 255).toFixed(3)})`;
        ctx.fillRect(x + c * cw, y + r * ch, cw + 0.5, ch + 0.5);
      }
    }
  }

  // Subtle tile border shading for crisp architectural seam definition
  ctx.strokeStyle = 'rgba(0,0,0,0.12)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.restore();
}

// Bake all original material textures into ONE single modular RGB atlas canvas
export function bakeModularAtlas(THREE, root, { resolution = 2048 } = {}) {
  const res = [1024, 2048, 4096].includes(Number(resolution)) ? Number(resolution) : 2048;
  const { matSlots, meshEntries } = analyzeObjectMaterials(THREE, root);
  const gutter = Math.max(3, Math.round(res / 512) * 2);
  const packed = packAtlasRects(matSlots, res, gutter);

  const canvas = document.createElement('canvas');
  canvas.width = res;
  canvas.height = res;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#484d54';
  ctx.fillRect(0, 0, res, res);

  const uvNodes = [];
  for (let i = 0; i < matSlots.length; i++) {
    const slot = matSlots[i];
    const rect = packed.find(r => r.slotIndex === slot.index) || packed[i];
    if (!rect) continue;

    const img = slot.mapImage;
    let drewImage = false;
    if (img && (img.width > 0 || img.naturalWidth > 0)) {
      try {
        // Draw with gutter bleed by drawing slightly expanded first, then exact tile
        ctx.drawImage(img, rect.px - gutter, rect.py - gutter, rect.pw + gutter * 2, rect.ph + gutter * 2);
        ctx.drawImage(img, rect.px, rect.py, rect.pw, rect.ph);
        // Apply material color tint if non-white
        if (slot.colorHex && slot.colorHex.toLowerCase() !== '#ffffff') {
          ctx.save();
          ctx.globalCompositeOperation = 'multiply';
          ctx.fillStyle = slot.colorHex;
          ctx.fillRect(rect.px, rect.py, rect.pw, rect.ph);
          ctx.restore();
        }
        drewImage = true;
      } catch {
        drewImage = false;
      }
    }
    if (!drewImage) {
      drawProceduralTile(ctx, rect.px - gutter, rect.py - gutter, rect.pw + gutter * 2, rect.ph + gutter * 2, slot);
      drawProceduralTile(ctx, rect.px, rect.py, rect.pw, rect.ph, slot);
    }

    const tilePixels = rect.pw * rect.ph;
    const texelDensityPxPerM = Math.round(Math.sqrt(tilePixels / Math.max(0.1, slot.areaM2)));

    uvNodes.push({
      id: `uv_${i}`,
      index: i,
      name: slot.name || `UV Region ${i + 1}`,
      colorHint: slot.colorHex,
      areaM2: Number(slot.areaM2.toFixed(2)),
      faceCount: slot.faceCount,
      texelDensityPxPerM,
      // Note: Canvas Y=0 is top, WebGL flipY=true maps V=1 to top (Y=0) and V=0 to bottom (Y=res)
      rect: {
        px: rect.px, py: rect.py, pw: rect.pw, ph: rect.ph,
        u0: rect.px / res,
        u1: (rect.px + rect.pw) / res,
        v0: 1.0 - (rect.py + rect.ph) / res,
        v1: 1.0 - rect.py / res,
      },
      extraction: defaultExtractionParams({
        roughness: slot.roughness,
        metalness: slot.metalness,
      }),
      // Starts EMPTY as requested; user adds up to 7 attributes via '+' dropdown
      attributes: [],
    });
  }

  const atlasTexture = new THREE.CanvasTexture(canvas);
  atlasTexture.colorSpace = THREE.SRGBColorSpace;
  atlasTexture.wrapS = THREE.ClampToEdgeWrapping;
  atlasTexture.wrapT = THREE.ClampToEdgeWrapping;
  atlasTexture.anisotropy = 8;
  atlasTexture.needsUpdate = true;

  return {
    resolution: res,
    canvas,
    baseCanvas: cloneCanvas(canvas),
    atlasTexture,
    uvNodes,
    meshEntries,
    originalMaterialCount: matSlots.length,
    originalTextureCount: matSlots.filter(s => !!s.mapImage).length || matSlots.length,
  };
}

function cloneCanvas(src) {
  const c = document.createElement('canvas');
  c.width = src.width;
  c.height = src.height;
  c.getContext('2d').drawImage(src, 0, 0);
  return c;
}

// Re-composite any Base Color uploaded custom maps onto the single modular atlas canvas (keeps 1 texture total!)
export async function compositeCustomMapsOntoAtlas(baseCanvas, liveCanvas, atlasTexture, uvNodes) {
  const ctx = liveCanvas.getContext('2d');
  ctx.clearRect(0, 0, liveCanvas.width, liveCanvas.height);
  ctx.drawImage(baseCanvas, 0, 0);

  const compMap = {
    normal: 'source-over',
    multiply: 'multiply',
    overlay: 'overlay',
    screen: 'screen',
    add: 'lighter',
    softLight: 'soft-light',
    replace: 'source-over',
  };

  for (const node of uvNodes) {
    const bc = (node.attributes || []).find(a => a.channel === 'baseColor' && a.mapDataUrl);
    if (!bc) continue;
    try {
      const img = await loadImage(bc.mapDataUrl);
      const { px, py, pw, ph } = node.rect;
      ctx.save();
      ctx.beginPath();
      ctx.rect(px, py, pw, ph);
      ctx.clip();
      ctx.globalCompositeOperation = compMap[bc.blendMode] || 'source-over';
      ctx.globalAlpha = bc.blendMode === 'replace' ? 1.0 : Math.max(0, Math.min(1, Number(bc.opacity ?? 1)));
      ctx.drawImage(img, px, py, pw, ph);
      ctx.restore();
    } catch { /* ignore invalid image */ }
  }
  if (atlasTexture) atlasTexture.needsUpdate = true;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// Unwrap / remap every face's UVs onto its UV Node's modular atlas tile preserving texel density,
// and write per-vertex aUvNodeId attribute so the single-material GPU shader knows exact UV Node ownership.
export function remapObjectUVsToAtlas(THREE, root, uvNodes, meshEntries = null) {
  const entries = meshEntries || analyzeObjectMaterials(THREE, root).meshEntries;
  const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), fn = new THREE.Vector3();

  for (const entry of entries) {
    const mesh = entry.mesh;
    const srcGeo = mesh.geometry;
    if (!srcGeo || !srcGeo.getAttribute('position')) continue;

    const geo = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
    const pos = geo.getAttribute('position');
    const vertCount = pos.count;
    let srcUv = geo.getAttribute('uv');
    const newUv = new Float32Array(vertCount * 2);
    const nodeIds = new Float32Array(vertCount);

    // Map each vertex index -> slotIndex based on original geometry groups
    const vertSlot = new Int32Array(vertCount);
    if (entry.groupSlots.length > 1) {
      let cursor = 0;
      for (const gs of entry.groupSlots) {
        const end = Math.min(vertCount, gs.start + gs.count);
        for (let i = gs.start; i < end; i++) vertSlot[i] = gs.slotIndex;
        cursor = end;
      }
      if (cursor < vertCount) {
        const fallback = entry.groupSlots[0]?.slotIndex || 0;
        for (let i = cursor; i < vertCount; i++) vertSlot[i] = fallback;
      }
    } else {
      vertSlot.fill(entry.groupSlots[0]?.slotIndex || 0);
    }

    // Group triangles by UV node so we can compute per-node local UV bounds and maintain consistent texel scale
    const nodeTris = new Map();
    for (let i = 0; i + 2 < vertCount; i += 3) {
      const sid = vertSlot[i];
      if (!nodeTris.has(sid)) nodeTris.set(sid, []);
      nodeTris.get(sid).push(i);
    }

    for (const [sid, triStarts] of nodeTris.entries()) {
      const uvNode = uvNodes[sid] || uvNodes[0];
      if (!uvNode) continue;
      const { u0, v0: rv0, u1, v1: rv1 } = uvNode.rect;
      const du = Math.max(1e-4, u1 - u0);
      const dv = Math.max(1e-4, rv1 - rv0);
      // Slight inset (0.5% of tile) to avoid any bilinear filtering edge bleed
      const padU = du * 0.004;
      const padV = dv * 0.004;

      // Compute local UV span across this node's triangles (box-project if UVs missing or degenerate)
      let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
      const tempUV = new Float32Array(triStarts.length * 6);
      let hasValidUV = !!srcUv;
      if (hasValidUV) {
        for (let t = 0; t < triStarts.length; t++) {
          const i = triStarts[t];
          for (let k = 0; k < 3; k++) {
            const uu = srcUv.getX(i + k), vv = srcUv.getY(i + k);
            if (!Number.isFinite(uu) || !Number.isFinite(vv)) { hasValidUV = false; break; }
            tempUV[t * 6 + k * 2] = uu;
            tempUV[t * 6 + k * 2 + 1] = vv;
            if (uu < minU) minU = uu; if (uu > maxU) maxU = uu;
            if (vv < minV) minV = vv; if (vv > maxV) maxV = vv;
          }
          if (!hasValidUV) break;
        }
        if ((maxU - minU) < 1e-4 && (maxV - minV) < 1e-4) hasValidUV = false;
      }

      if (!hasValidUV) {
        // Real-world meter box-projection unwrap preserving true texel density
        minU = Infinity; maxU = -Infinity; minV = Infinity; maxV = -Infinity;
        for (let t = 0; t < triStarts.length; t++) {
          const i = triStarts[t];
          v0.fromBufferAttribute(pos, i);
          v1.fromBufferAttribute(pos, i + 1);
          v2.fromBufferAttribute(pos, i + 2);
          e1.subVectors(v1, v0); e2.subVectors(v2, v0);
          fn.crossVectors(e1, e2);
          const ax = Math.abs(fn.x), ay = Math.abs(fn.y), az = Math.abs(fn.z);
          const pts = [v0, v1, v2];
          for (let k = 0; k < 3; k++) {
            const pt = pts[k];
            let uu, vv;
            if (ay >= ax && ay >= az) { uu = pt.x; vv = pt.z; }
            else if (ax >= az) { uu = pt.z; vv = pt.y; }
            else { uu = pt.x; vv = pt.y; }
            tempUV[t * 6 + k * 2] = uu;
            tempUV[t * 6 + k * 2 + 1] = vv;
            if (uu < minU) minU = uu; if (uu > maxU) maxU = uu;
            if (vv < minV) minV = vv; if (vv > maxV) maxV = vv;
          }
        }
      }

      // Preserve aspect ratio (uniform scale = max(spanU, spanV)) so texel density is never stretched!
      const spanU = Math.max(1e-4, maxU - minU);
      const spanV = Math.max(1e-4, maxV - minV);
      const uniformSpan = Math.max(spanU, spanV);
      const autoRepeat = uniformSpan > 1.25 ? Math.max(1.0, Math.min(24.0, Math.round(uniformSpan * 10) / 10)) : 1.0;
      uvNode.detectedTileScale = Math.max(uvNode.detectedTileScale || 1.0, autoRepeat);
      if (uvNode.tileScale == null) uvNode.tileScale = uvNode.detectedTileScale;

      for (let t = 0; t < triStarts.length; t++) {
        const i = triStarts[t];
        for (let k = 0; k < 3; k++) {
          let lu = (tempUV[t * 6 + k * 2] - minU) / uniformSpan;
          let lv = (tempUV[t * 6 + k * 2 + 1] - minV) / uniformSpan;
          // Fit cleanly within [0..1] tile preserving uniform texel density
          lu = Math.max(0, Math.min(1, lu));
          lv = Math.max(0, Math.min(1, lv));
          newUv[(i + k) * 2] = u0 + padU + lu * (du - padU * 2);
          newUv[(i + k) * 2 + 1] = rv0 + padV + lv * (dv - padV * 2);
          nodeIds[i + k] = sid;
        }
      }
    }

    geo.clearGroups();
    geo.setAttribute('uv', new THREE.BufferAttribute(newUv, 2));
    geo.setAttribute('aUvNodeId', new THREE.BufferAttribute(nodeIds, 1));
    if (!geo.getAttribute('normal')) geo.computeVertexNormals();
    mesh.geometry = geo;
  }
}

// Pack all UV Nodes' rects, RGB extraction params, and up to 7 attributes into a tiny 16x64 RGBA DataTexture
const MAX_UV_NODES = 64;
const LUT_W = 16;

function hexToRgb01(hex) {
  const m = String(hex || '#ffffff').replace('#', '').trim();
  const full = m.length === 3 ? m.split('').map(c => c + c).join('') : m.padEnd(6, 'f').slice(0, 6);
  const n = parseInt(full, 16);
  if (!Number.isFinite(n)) return [1, 1, 1];
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const b255 = v => Math.max(0, Math.min(255, Math.round(v * 255)));

export function packUvNodesDataTexture(THREE, uvNodes, existingTex = null) {
  const data = existingTex?.image?.data || new Uint8Array(LUT_W * MAX_UV_NODES * 4);
  data.fill(0);

  const count = Math.min(MAX_UV_NODES, uvNodes.length);
  for (let i = 0; i < count; i++) {
    const node = uvNodes[i];
    const ex = node.extraction || defaultExtractionParams();
    const r = node.rect || { u0: 0, v0: 0, u1: 1, v1: 1 };
    const setTexel = (col, x, y, z, w) => {
      const idx = (i * LUT_W + col) * 4;
      data[idx] = b255(x);
      data[idx + 1] = b255(y);
      data[idx + 2] = b255(z);
      data[idx + 3] = b255(w);
    };

    // col 0: tile rect (u0, v0, u1, v1)
    setTexel(0, r.u0, r.v0, r.u1, r.v1);
    // col 1: extraction A
    setTexel(1, (ex.normalStrength ?? 1.25) / 4.0, (ex.normalRadius ?? 1.5) / 4.0, (ex.roughnessContrast ?? 1.15) / 3.0, ex.roughnessBias ?? 0.55);
    // col 2: extraction B
    setTexel(2, ex.specularLevel ?? 0.52, (ex.aoStrength ?? 0.78) / 2.0, ex.alphaThreshold ?? 0.0, ex.metalnessThreshold ?? 1.0);
    // col 3: extraction C
    setTexel(3, ex.roughnessInvert ? 1 : 0, ex.alphaInvert ? 1 : 0, ex.metalnessSmooth ?? 0.18, (ex.aoRadius ?? 2.0) / 4.0);

    const attrs = node.attributes || [];
    const findAttr = ch => attrs.find(a => a.channel === ch);

    // col 4 & 5: baseColor attribute (if custom mapDataUrl is active, it's already composited on the atlas, so only apply color tint if no mapDataUrl)
    const bc = findAttr('baseColor');
    if (bc && !bc.mapDataUrl) {
      const [cr, cg, cb] = hexToRgb01(bc.value || '#ffffff');
      const modeCode = BLEND_MODE_CODE[bc.blendMode] ?? 0;
      setTexel(4, cr, cg, cb, bc.opacity ?? 1.0);
      setTexel(5, modeCode / 10.0, 1.0, 0, 0);
    }

    const packScalarAttr = (col, ch, div = 1.0) => {
      const a = findAttr(ch);
      if (!a) return;
      const modeCode = BLEND_MODE_CODE[a.blendMode] ?? 0;
      setTexel(col, (Number(a.value) || 0) / div, modeCode / 10.0, a.opacity ?? 1.0, 1.0);
    };
    packScalarAttr(6, 'normal', 4.0);
    packScalarAttr(7, 'roughness', 1.0);
    packScalarAttr(8, 'specular', 1.0);
    packScalarAttr(9, 'ao', 1.0);
    packScalarAttr(10, 'alpha', 1.0);
    packScalarAttr(11, 'metalness', 1.0);

    // col 12: UV Tile Size / Repeat (tileSize attribute overrides node.tileScale; encoded / 32.0)
    const tsAttr = findAttr('tileSize');
    const baseTileX = Number(node.tileScaleX ?? node.tileScale ?? 1.0) || 1.0;
    const baseTileY = Number(node.tileScaleY ?? node.tileScale ?? 1.0) || 1.0;
    const finalTileX = tsAttr ? Math.max(0.05, Math.min(32.0, Number(tsAttr.value ?? baseTileX) || 1.0)) : Math.max(0.05, Math.min(32.0, baseTileX));
    const finalTileY = tsAttr ? Math.max(0.05, Math.min(32.0, Number(tsAttr.valueY ?? tsAttr.value ?? baseTileY) || 1.0)) : Math.max(0.05, Math.min(32.0, baseTileY));
    setTexel(12, finalTileX / 32.0, finalTileY / 32.0, 1.0, 1.0);
  }

  if (existingTex) {
    existingTex.needsUpdate = true;
    return existingTex;
  }
  const tex = new THREE.DataTexture(data, LUT_W, MAX_UV_NODES, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.flipY = false;
  tex.needsUpdate = true;
  return tex;
}

// Create the SINGLE unified 1-Texture GPU PBR Material that extracts all 6 maps from RGB on the GPU
export function createDynamicModularMaterial(THREE, atlasTexture, uvNodes, { resolution = 2048 } = {}) {
  const lutTex = packUvNodesDataTexture(THREE, uvNodes);
  const hasAttrs = Array.isArray(uvNodes) && uvNodes.some(n => (n.attributes || []).some(a => a && a.enabled !== false && a.channel !== 'tile_size'));
  const hasAlphaCutout = Array.isArray(uvNodes) && uvNodes.some(n => ((n.extraction?.alphaThreshold ?? 0) > 0.01) || (n.attributes || []).some(a => a && a.enabled !== false && a.channel === 'alpha'));
  const uniforms = {
    uDynLut: { value: lutTex },
    uDynAtlasSize: { value: Number(resolution) || 2048 },
    uDynPreviewMode: { value: 0 }, // 0=Lit PBR, 1=BaseColor, 2=Normal, 3=Roughness, 4=Specular, 5=AO, 6=Alpha, 7=Metalness, 8=UV Atlas
    uDynHighlightNode: { value: -1 },
    uDynHasAttrs: { value: hasAttrs ? 1.0 : 0.0 },
  };

  const mat = new THREE.MeshStandardMaterial({
    name: 'Dynamic_Modular_Master_Material',
    map: atlasTexture,
    roughness: 1.0,
    metalness: 1.0,
    side: THREE.DoubleSide,
    transparent: false,
    alphaTest: hasAlphaCutout ? 0.05 : 0.0,
  });

  mat.userData.__rtaDynamicUniforms = uniforms;
  mat.userData.__rtaDynamicLut = lutTex;
  mat.userData.__rtaIsDynamicMaterial = true;

  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `
        #include <common>
        attribute float aUvNodeId;
        varying float vDynNodeId;
        varying vec3 vDynWorldPos;
        varying vec3 vDynWorldNorm;
      `)
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vDynNodeId = aUvNodeId;
        vec4 dynWp = modelMatrix * vec4(transformed, 1.0);
        vDynWorldPos = dynWp.xyz;
        vDynWorldNorm = normalize(mat3(modelMatrix) * objectNormal);
      `);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `
        #include <common>
        uniform sampler2D uDynLut;
        uniform float uDynAtlasSize;
        uniform int uDynPreviewMode;
        uniform int uDynHighlightNode;
        uniform float uDynHasAttrs;
        varying float vDynNodeId;
        varying vec3 vDynWorldPos;
        varying vec3 vDynWorldNorm;

        vec4 dynLut(float nodeId, float col) {
          float u = (col + 0.5) / 16.0;
          float v = (clamp(floor(nodeId + 0.5), 0.0, 63.0) + 0.5) / 64.0;
          return texture2D(uDynLut, vec2(u, v));
        }

        float dynLuma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

        vec3 dynBlendRGB(vec3 base, vec3 top, int mode, float op) {
          vec3 res = top;
          if (mode == 1) res = base * top;
          else if (mode == 2) res = mix(2.0 * base * top, 1.0 - 2.0 * (1.0 - base) * (1.0 - top), step(0.5, base));
          else if (mode == 3) res = 1.0 - (1.0 - base) * (1.0 - top);
          else if (mode == 4) res = clamp(base + top, 0.0, 1.0);
          else if (mode == 5) res = (1.0 - 2.0 * top) * base * base + 2.0 * top * base;
          else if (mode == 6) return top;
          return mix(base, clamp(res, 0.0, 1.0), clamp(op, 0.0, 1.0));
        }

        float dynBlendF(float base, float top, int mode, float op) {
          float res = top;
          if (mode == 1) res = base * top;
          else if (mode == 2) res = base < 0.5 ? (2.0 * base * top) : (1.0 - 2.0 * (1.0 - base) * (1.0 - top));
          else if (mode == 3) res = 1.0 - (1.0 - base) * (1.0 - top);
          else if (mode == 4) res = clamp(base + top, 0.0, 1.0);
          else if (mode == 5) res = (1.0 - 2.0 * top) * base * base + 2.0 * top * base;
          else if (mode == 6) return top;
          return mix(base, clamp(res, 0.0, 1.0), clamp(op, 0.0, 1.0));
        }
        vec4 dynSampleAtlas(sampler2D tex, vec2 uv, vec2 ddx, vec2 ddy) {
          #if __VERSION__ >= 300
            return textureGrad(tex, uv, ddx, ddy);
          #else
            return texture2D(tex, uv);
          #endif
        }
      `)
      .replace('#include <map_fragment>', `
        #include <map_fragment>
        // --- Dynamic Creation 1-Texture GPU Extraction & Per-UV-Node Attribute Blending ---
        vec4 dynRect = dynLut(vDynNodeId, 0.0);
        vec4 dynExA  = dynLut(vDynNodeId, 1.0);
        vec4 dynExB  = dynLut(vDynNodeId, 2.0);
        vec4 dynExC  = dynLut(vDynNodeId, 3.0);

        float dynNorStr   = dynExA.r * 4.0;
        float dynNorRad   = max(0.5, dynExA.g * 4.0);
        float dynRoughCon = max(0.1, dynExA.b * 3.0);
        float dynRoughBia = dynExA.a;
        float dynSpecLvl  = dynExB.r;
        float dynAoStr    = dynExB.g * 2.0;
        float dynAlphaThr = dynExB.b;
        float dynMetThr   = dynExB.a;
        float dynRoughInv = dynExC.r;
        float dynAlphaInv = dynExC.g;
        float dynMetSm    = max(0.03, dynExC.b);
        float dynAoRad    = max(0.5, dynExC.a * 4.0);

        vec2 dynMinUv = dynRect.xy + vec2(2.0 / uDynAtlasSize);
        vec2 dynMaxUv = max(dynMinUv, dynRect.zw - vec2(2.0 / uDynAtlasSize));
        vec2 dynTileSpan = max(vec2(1e-4), dynMaxUv - dynMinUv);
        float dynPx = 1.0 / max(256.0, uDynAtlasSize);

        // Live per-UV-Node Tile Size / Texel Density repeat inside this UV node's atlas sub-rect
        vec4 dynTileCfg = dynLut(vDynNodeId, 12.0);
        vec2 dynTileRep = (dynTileCfg.a > 0.5) ? max(vec2(0.05), dynTileCfg.rg * 32.0) : vec2(1.0);
        vec2 dynLocal0 = clamp((vMapUv - dynMinUv) / dynTileSpan, 0.0, 1.0);
        vec2 dynContinuousUv = dynLocal0 * dynTileRep * dynTileSpan;
        // Continuous unwrapped derivatives prevent GPU mipmap spikes (1px seam lines) at fract() wrap borders
        vec2 dynMaxGrad = dynTileSpan * 0.25;
        vec2 dynDdx = clamp(dFdx(dynContinuousUv), -dynMaxGrad, dynMaxGrad);
        vec2 dynDdy = clamp(dFdy(dynContinuousUv), -dynMaxGrad, dynMaxGrad);
        vec2 dynTiledLocal = fract(dynLocal0 * dynTileRep);
        vec2 dynUv = dynMinUv + dynTiledLocal * dynTileSpan;

        // Resample modular atlas at tiled UV + wrapped neighborhood for seamless Normal/AO extraction
        diffuseColor.rgb = dynSampleAtlas(map, dynUv, dynDdx, dynDdy).rgb;
        vec3 dynC0 = diffuseColor.rgb;
        vec2 dynStepLocal = vec2(dynPx * dynNorRad) / dynTileSpan;
        vec3 dynCL = dynSampleAtlas(map, dynMinUv + fract(dynTiledLocal + vec2(-dynStepLocal.x, 0.0)) * dynTileSpan, dynDdx, dynDdy).rgb;
        vec3 dynCR = dynSampleAtlas(map, dynMinUv + fract(dynTiledLocal + vec2( dynStepLocal.x, 0.0)) * dynTileSpan, dynDdx, dynDdy).rgb;
        vec3 dynCD = dynSampleAtlas(map, dynMinUv + fract(dynTiledLocal + vec2(0.0, -dynStepLocal.y)) * dynTileSpan, dynDdx, dynDdy).rgb;
        vec3 dynCU = dynSampleAtlas(map, dynMinUv + fract(dynTiledLocal + vec2(0.0,  dynStepLocal.y)) * dynTileSpan, dynDdx, dynDdy).rgb;

        float l0 = dynLuma(dynC0);
        float lL = dynLuma(dynCL), lR = dynLuma(dynCR), lD = dynLuma(dynCD), lU = dynLuma(dynCU);

        // 1) Normal extracted via Sobel luminance height gradient
        vec3 dynTanNormal = normalize(vec3((lL - lR) * dynNorStr * 2.4, (lD - lU) * dynNorStr * 2.4, 1.0));
        // 2) Roughness extracted from inverted luminance + micro-variance
        float lAvg = (lL + lR + lD + lU) * 0.25;
        float microVar = abs(l0 - lAvg) * 2.5;
        float baseRough = clamp((1.0 - l0) * 0.65 + microVar * 0.35, 0.0, 1.0);
        if (dynRoughInv > 0.5) baseRough = 1.0 - baseRough;
        float dynRough = clamp((baseRough - 0.5) * dynRoughCon + dynRoughBia, 0.06, 0.98);
        // 3) Specular extracted from bright dielectric highlights & cavity factor
        float dynSpec = clamp(dynSpecLvl * (0.65 + 0.55 * l0) * (1.0 - dynRough * 0.35), 0.0, 1.0);
        // 4) Ambient Occlusion extracted from wider neighborhood cavity darkening
        float dynAO = 1.0;
        if (dynAoStr > 0.01) {
          vec2 dynAoStep = vec2(dynPx * dynAoRad * 2.0) / dynTileSpan;
          float lWide = (
            dynLuma(dynSampleAtlas(map, dynMinUv + fract(dynTiledLocal - dynAoStep) * dynTileSpan, dynDdx, dynDdy).rgb) +
            dynLuma(dynSampleAtlas(map, dynMinUv + fract(dynTiledLocal + dynAoStep) * dynTileSpan, dynDdx, dynDdy).rgb) +
            lL + lR + lD + lU
          ) / 6.0;
          float cavity = clamp(1.0 - max(0.0, lWide - l0) * 2.8 - (1.0 - l0) * 0.22, 0.0, 1.0);
          dynAO = clamp(mix(1.0, cavity, clamp(dynAoStr, 0.0, 1.0)), 0.12, 1.0);
        }
        // 5) Alpha Map extracted via threshold cutout
        float alphaSrc = dynAlphaInv > 0.5 ? (1.0 - l0) : l0;
        float dynAlpha = dynAlphaThr > 0.01 ? smoothstep(dynAlphaThr - 0.04, dynAlphaThr + 0.04, alphaSrc) : 1.0;
        // 6) Metalness extracted from low-saturation bright metallic sheen (disabled when threshold >= 0.99 for dielectric materials like white concrete)
        float maxC = max(dynC0.r, max(dynC0.g, dynC0.b));
        float minC = min(dynC0.r, min(dynC0.g, dynC0.b));
        float sat = maxC > 0.001 ? (maxC - minC) / maxC : 0.0;
        float metScore = l0 * (1.0 - sat * 0.65);
        float dynMetal = (dynMetThr >= 0.99) ? 0.0 : smoothstep(dynMetThr - dynMetSm, dynMetThr + dynMetSm, metScore);

        // 7) Optional per-UV-Node attribute overrides (skip all 8 LUT texture fetches when no attributes exist)
        if (uDynHasAttrs > 0.5) {
          vec4 attrNor = dynLut(vDynNodeId, 6.0);
          if (attrNor.a > 0.5) {
            float nMul = dynBlendF(dynNorStr / 4.0, attrNor.r, int(floor(attrNor.g * 10.0 + 0.5)), attrNor.b) * 4.0;
            dynTanNormal = normalize(vec3((lL - lR) * nMul * 2.4, (lD - lU) * nMul * 2.4, 1.0));
          }
          vec4 attrRough = dynLut(vDynNodeId, 7.0);
          if (attrRough.a > 0.5) {
            dynRough = clamp(dynBlendF(dynRough, attrRough.r, int(floor(attrRough.g * 10.0 + 0.5)), attrRough.b), 0.04, 0.99);
          }
          vec4 attrSpec = dynLut(vDynNodeId, 8.0);
          if (attrSpec.a > 0.5) {
            dynSpec = clamp(dynBlendF(dynSpec, attrSpec.r, int(floor(attrSpec.g * 10.0 + 0.5)), attrSpec.b), 0.0, 1.0);
          }
          vec4 attrAO = dynLut(vDynNodeId, 9.0);
          if (attrAO.a > 0.5) {
            dynAO = clamp(dynBlendF(dynAO, attrAO.r, int(floor(attrAO.g * 10.0 + 0.5)), attrAO.b), 0.05, 1.0);
          }
          vec4 attrAlpha = dynLut(vDynNodeId, 10.0);
          if (attrAlpha.a > 0.5) {
            dynAlpha = clamp(dynBlendF(dynAlpha, attrAlpha.r, int(floor(attrAlpha.g * 10.0 + 0.5)), attrAlpha.b), 0.0, 1.0);
          }
          vec4 attrMet = dynLut(vDynNodeId, 11.0);
          if (attrMet.a > 0.5) {
            dynMetal = clamp(dynBlendF(dynMetal, attrMet.r, int(floor(attrMet.g * 10.0 + 0.5)), attrMet.b), 0.0, 1.0);
          }
          vec4 attrBC = dynLut(vDynNodeId, 4.0);
          vec4 attrBCMeta = dynLut(vDynNodeId, 5.0);
          if (attrBCMeta.g > 0.5) {
            diffuseColor.rgb = dynBlendRGB(diffuseColor.rgb, attrBC.rgb, int(floor(attrBCMeta.r * 10.0 + 0.5)), attrBC.a);
          }
        }
        // Apply Specular boost gently to dielectric sheen & AO darkening
        diffuseColor.rgb *= mix(0.75, 1.0, dynAO) * mix(0.88, 1.14, dynSpec);
        diffuseColor.a *= dynAlpha;
      `)
      .replace('#include <roughnessmap_fragment>', `
        float roughnessFactor = dynRough;
      `)
      .replace('#include <metalnessmap_fragment>', `
        float metalnessFactor = dynMetal;
      `)
      .replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        // Perturb view-space normal with RGB-extracted tangent normal using screen-space derivatives
        vec3 q0 = dFdx( - vViewPosition );
        vec3 q1 = dFdy( - vViewPosition );
        vec2 st0 = dFdx( vMapUv );
        vec2 st1 = dFdy( vMapUv );
        vec3 N = normalize( normal );
        vec3 q1perp = cross( q1, N );
        vec3 q0perp = cross( N, q0 );
        vec3 T = q1perp * st0.x + q0perp * st1.x;
        vec3 B = q1perp * st0.y + q0perp * st1.y;
        float det = max( dot( T, T ), dot( B, B ) );
        float scale = ( det == 0.0 ) ? 0.0 : inversesqrt( det );
        normal = normalize( T * ( dynTanNormal.x * scale ) + B * ( dynTanNormal.y * scale ) + N * dynTanNormal.z );
      `)
      .replace('#include <dithering_fragment>', `
        #include <dithering_fragment>
        // Optional channel diagnostic preview modes in Dynamic Material Studio
        if (uDynPreviewMode == 1) gl_FragColor = vec4(diffuseColor.rgb, 1.0);
        else if (uDynPreviewMode == 2) gl_FragColor = vec4(dynTanNormal * 0.5 + 0.5, 1.0);
        else if (uDynPreviewMode == 3) gl_FragColor = vec4(vec3(dynRough), 1.0);
        else if (uDynPreviewMode == 4) gl_FragColor = vec4(vec3(dynSpec), 1.0);
        else if (uDynPreviewMode == 5) gl_FragColor = vec4(vec3(dynAO), 1.0);
        else if (uDynPreviewMode == 6) gl_FragColor = vec4(vec3(dynAlpha), 1.0);
        else if (uDynPreviewMode == 7) gl_FragColor = vec4(vec3(dynMetal), 1.0);
        else if (uDynPreviewMode == 8) gl_FragColor = vec4(vMapUv.x, vMapUv.y, fract(vDynNodeId * 0.27), 1.0);

        // Subtle selection highlight outline when hovering/selecting a UV Node in the Studio
        if (uDynHighlightNode >= 0 && int(floor(vDynNodeId + 0.5)) == uDynHighlightNode) {
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.28, 0.72, 1.0), 0.22);
        }
      `);
  };

  mat.customProgramCacheKey = () => 'rta_dynamic_modular_pbr_v3';
  return mat;
}

export function updateDynamicMaterialLut(THREE, material, uvNodes) {
  const lut = material?.userData?.__rtaDynamicLut;
  if (!lut) return;
  packUvNodesDataTexture(THREE, uvNodes, lut);
  const uniforms = material?.userData?.__rtaDynamicUniforms;
  if (uniforms?.uDynHasAttrs) {
    const hasAttrs = Array.isArray(uvNodes) && uvNodes.some(n => (n.attributes || []).some(a => a && a.enabled !== false && a.channel !== 'tile_size'));
    uniforms.uDynHasAttrs.value = hasAttrs ? 1.0 : 0.0;
  }
  const hasAlphaCutout = Array.isArray(uvNodes) && uvNodes.some(n => ((n.extraction?.alphaThreshold ?? 0) > 0.01) || (n.attributes || []).some(a => a && a.enabled !== false && a.channel === 'alpha'));
  const wantAlphaTest = hasAlphaCutout ? 0.05 : 0.0;
  if (material.alphaTest !== wantAlphaTest) {
    material.alphaTest = wantAlphaTest;
    material.needsUpdate = true;
  }
}

// Apply the single modular material to every mesh in the object root
export function applySingleMaterialToRoot(root, singleMaterial) {
  root.traverse(node => {
    if (!node.isMesh) return;
    node.material = singleMaterial;
    node.castShadow = true;
    node.receiveShadow = true;
  });
}

// Generate live 2D canvas previews of the cropped RGB region + all 6 extracted maps for the UV Node sub-graph
export function renderRgbExtractionPreviews(atlasCanvas, uvNode, thumbSize = 128) {
  const { px, py, pw, ph } = uvNode.rect;
  const ex = uvNode.extraction || defaultExtractionParams();

  const rgbCanvas = document.createElement('canvas');
  rgbCanvas.width = thumbSize;
  rgbCanvas.height = thumbSize;
  const rgbCtx = rgbCanvas.getContext('2d');
  rgbCtx.drawImage(atlasCanvas, px, py, pw, ph, 0, 0, thumbSize, thumbSize);

  const src = rgbCtx.getImageData(0, 0, thumbSize, thumbSize).data;
  const lum = new Float32Array(thumbSize * thumbSize);
  const sat = new Float32Array(thumbSize * thumbSize);
  for (let i = 0; i < thumbSize * thumbSize; i++) {
    const r = src[i * 4] / 255, g = src[i * 4 + 1] / 255, b = src[i * 4 + 2] / 255;
    lum[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    sat[i] = mx > 0.001 ? (mx - mn) / mx : 0;
  }

  const mkOut = () => {
    const c = document.createElement('canvas');
    c.width = thumbSize;
    c.height = thumbSize;
    const ctx = c.getContext('2d');
    return { c, ctx, img: ctx.createImageData(thumbSize, thumbSize) };
  };
  const normal = mkOut(), roughness = mkOut(), specular = mkOut(), ao = mkOut(), alpha = mkOut(), metalness = mkOut();

  const at = (x, y) => lum[Math.max(0, Math.min(thumbSize - 1, y)) * thumbSize + Math.max(0, Math.min(thumbSize - 1, x))];
  const clamp01 = v => Math.max(0, Math.min(1, v));
  const smoothstep = (e0, e1, x) => {
    const t = clamp01((x - e0) / Math.max(1e-5, e1 - e0));
    return t * t * (3 - 2 * t);
  };

  const radN = Math.max(1, Math.round(ex.normalRadius ?? 1.5));
  const radA = Math.max(1, Math.round((ex.aoRadius ?? 2.0) * 1.5));

  for (let y = 0; y < thumbSize; y++) {
    for (let x = 0; x < thumbSize; x++) {
      const idx = y * thumbSize + x;
      const o = idx * 4;
      const l0 = lum[idx];
      const lL = at(x - radN, y), lR = at(x + radN, y), lD = at(x, y + radN), lU = at(x, y - radN);

      // Normal
      const nx = (lL - lR) * (ex.normalStrength ?? 1.25) * 2.4;
      const ny = (lD - lU) * (ex.normalStrength ?? 1.25) * 2.4;
      const nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);
      normal.img.data[o] = b255(nx * invLen * 0.5 + 0.5);
      normal.img.data[o + 1] = b255(ny * invLen * 0.5 + 0.5);
      normal.img.data[o + 2] = b255(nz * invLen * 0.5 + 0.5);
      normal.img.data[o + 3] = 255;

      // Roughness
      const lAvg = (lL + lR + lD + lU) * 0.25;
      let baseR = clamp01((1 - l0) * 0.65 + Math.abs(l0 - lAvg) * 2.5 * 0.35);
      if (ex.roughnessInvert) baseR = 1 - baseR;
      const rVal = clamp01((baseR - 0.5) * (ex.roughnessContrast ?? 1.15) + (ex.roughnessBias ?? 0.55));
      const rb = b255(rVal);
      roughness.img.data[o] = rb; roughness.img.data[o + 1] = rb; roughness.img.data[o + 2] = rb; roughness.img.data[o + 3] = 255;

      // Specular
      const sVal = clamp01((ex.specularLevel ?? 0.52) * (0.65 + 0.55 * l0) * (1 - rVal * 0.35));
      const sb = b255(sVal);
      specular.img.data[o] = sb; specular.img.data[o + 1] = sb; specular.img.data[o + 2] = sb; specular.img.data[o + 3] = 255;

      // AO
      const lWide = (at(x - radA, y - radA) + at(x + radA, y + radA) + lL + lR + lD + lU) / 6.0;
      const cav = clamp01(1 - Math.max(0, lWide - l0) * 2.8 - (1 - l0) * 0.22);
      const aVal = clamp01(1 + (cav - 1) * clamp01(ex.aoStrength ?? 0.78));
      const ab = b255(aVal);
      ao.img.data[o] = ab; ao.img.data[o + 1] = ab; ao.img.data[o + 2] = ab; ao.img.data[o + 3] = 255;

      // Alpha
      const aSrc = ex.alphaInvert ? (1 - l0) : l0;
      const alVal = (ex.alphaThreshold ?? 0) > 0.01 ? smoothstep(ex.alphaThreshold - 0.04, ex.alphaThreshold + 0.04, aSrc) : 1.0;
      const alb = b255(alVal);
      alpha.img.data[o] = alb; alpha.img.data[o + 1] = alb; alpha.img.data[o + 2] = alb; alpha.img.data[o + 3] = 255;

      // Metalness (disabled when threshold >= 0.99 so white concrete/plaster stays dielectric)
      const mScore = l0 * (1 - sat[idx] * 0.65);
      const mThr = ex.metalnessThreshold ?? 1.0;
      const mVal = mThr >= 0.99 ? 0.0 : smoothstep(mThr - (ex.metalnessSmooth ?? 0.18), mThr + (ex.metalnessSmooth ?? 0.18), mScore);
      const mb = b255(mVal);
      metalness.img.data[o] = mb; metalness.img.data[o + 1] = mb; metalness.img.data[o + 2] = mb; metalness.img.data[o + 3] = 255;
    }
  }

  normal.ctx.putImageData(normal.img, 0, 0);
  roughness.ctx.putImageData(roughness.img, 0, 0);
  specular.ctx.putImageData(specular.img, 0, 0);
  ao.ctx.putImageData(ao.img, 0, 0);
  alpha.ctx.putImageData(alpha.img, 0, 0);
  metalness.ctx.putImageData(metalness.img, 0, 0);

  return {
    rgb: rgbCanvas.toDataURL('image/png'),
    normal: normal.c.toDataURL('image/png'),
    roughness: roughness.c.toDataURL('image/png'),
    specular: specular.c.toDataURL('image/png'),
    ao: ao.c.toDataURL('image/png'),
    alpha: alpha.c.toDataURL('image/png'),
    metalness: metalness.c.toDataURL('image/png'),
  };
}

// Create a rich multi-material demo architectural storefront building (6 distinct material IDs) for standalone testing
export function createSampleArchitecturalObject(THREE) {
  const grp = new THREE.Group();
  grp.name = 'Modular_Storefront_Building';

  const mkMat = (name, color, roughness = 0.6, metalness = 0.05) =>
    new THREE.MeshStandardMaterial({ name, color, roughness, metalness });

  const matStone = mkMat('Facade_Stone_Blocks', 0xc9c1b2, 0.78, 0.02);
  const matShutter = mkMat('Metal_Roller_Shutter', 0x4c352d, 0.42, 0.65);
  const matWood = mkMat('Timber_Shop_Door', 0x7b563b, 0.68, 0.05);
  const matGlass = mkMat('Upper_Window_Glass', 0x6f94b6, 0.14, 0.25);
  const matCornice = mkMat('Concrete_Cornice_Trim', 0xbcb6aa, 0.72, 0.04);
  const matRoof = mkMat('Dark_Slate_Roof', 0x3b414a, 0.62, 0.18);

  const addBox = (w, h, d, x, y, z, mat, name) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.name = name;
    grp.add(m);
    return m;
  };

  // Main facade body
  addBox(6.2, 5.2, 4.0, 0, 2.6, 0, matStone, 'Main_Stone_Body');
  // Ground floor roller shutter
  addBox(3.1, 2.25, 0.18, 1.25, 1.18, 2.02, matShutter, 'Roller_Shutter');
  // Ground floor timber shop entrance
  addBox(1.85, 2.25, 0.2, -1.55, 1.18, 2.02, matWood, 'Shop_Door');
  // Upper windows (3 bays)
  addBox(1.1, 1.45, 0.18, -1.75, 3.85, 2.02, matGlass, 'Window_Left');
  addBox(1.1, 1.45, 0.18, 0.0, 3.85, 2.02, matGlass, 'Window_Center');
  addBox(1.1, 1.45, 0.18, 1.75, 3.85, 2.02, matGlass, 'Window_Right');
  // Horizontal concrete cornice & base plinth
  addBox(6.48, 0.34, 4.28, 0, 2.52, 0, matCornice, 'Mid_Cornice');
  addBox(6.52, 0.32, 4.32, 0, 0.16, 0, matCornice, 'Base_Plinth');
  // Parapet & roof cap
  addBox(6.45, 0.38, 4.25, 0, 5.38, 0, matRoof, 'Roof_Cap');

  return grp;
}
