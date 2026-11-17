// Layout surfaces carry ONE texture: colour in RGB and height in alpha (0 the lowest point,
// 255 the highest). The editor's street relief shader and the photo path tracer read height
// from a separate map's blue channel, so the editor derives that map, and a normal map, from
// the alpha. Both are editor-only (rtaDerived) and are never written into an HTML export: the
// exported viewer reads the one texture directly (surface-relief.js).
//
// A canvas returns colour premultiplied by alpha (lossy where alpha is low) but alpha itself
// exactly, so only alpha is read here.
export function packedReliefMaps(THREE, texture, {depth_m = 0, size_m = null} = {}, maxSize = 2048) {
  const image = texture?.image;
  const sourceWidth = image?.width || image?.naturalWidth, sourceHeight = image?.height || image?.naturalHeight;
  if (!sourceWidth || !sourceHeight || (image.complete === false)) return null;
  const k = Math.min(1, maxSize / Math.max(sourceWidth, sourceHeight));
  const w = Math.max(2, Math.round(sourceWidth * k)), h = Math.max(2, Math.round(sourceHeight * k));
  const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), {width: w, height: h});
  const context = canvas.getContext('2d', {willReadFrequently: true});
  context.drawImage(image, 0, 0, w, h);
  const source = context.getImageData(0, 0, w, h).data;
  const heights = new Float32Array(w * h), height = new Uint8Array(w * h * 4), normal = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const a = source[i * 4 + 3];
    heights[i] = a / 255;
    height[i * 4] = height[i * 4 + 1] = height[i * 4 + 2] = a;
    height[i * 4 + 3] = 255;
  }
  // Slopes in metres per metre along +u (columns) and +v (rows, or upwards when flipped).
  const metresU = (size_m?.[0] || w) / w, metresV = (size_m?.[1] || h) / h, flip = texture.flipY ? -1 : 1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    const gx = (heights[y * w + Math.min(w - 1, x + 1)] - heights[y * w + Math.max(0, x - 1)]) * depth_m / (2 * metresU);
    const gy = flip * (heights[Math.min(h - 1, y + 1) * w + x] - heights[Math.max(0, y - 1) * w + x]) * depth_m / (2 * metresV);
    const length = Math.hypot(gx, gy, 1);
    normal[i * 4] = Math.round((-gx / length * .5 + .5) * 255);
    normal[i * 4 + 1] = Math.round((-gy / length * .5 + .5) * 255);
    normal[i * 4 + 2] = Math.round((1 / length * .5 + .5) * 255);
    normal[i * 4 + 3] = 255;
  }
  const make = data => {
    const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
    Object.assign(t, {colorSpace: THREE.NoColorSpace, wrapS: texture.wrapS, wrapT: texture.wrapT, flipY: texture.flipY,
      magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, rtaDerived: true});
    t.needsUpdate = true;
    return t;
  };
  return {height: make(height), normal: make(normal)};
}

// The original PNG bytes of a GLB texture, so an HTML export can embed the one texture
// losslessly instead of re-encoding it through a (premultiplying, possibly JPEG) canvas.
export async function packedSourceURL(parser, textureIndex) {
  const json = parser.json, image = json.images?.[json.textures?.[textureIndex]?.source];
  if (!image || image.bufferView === undefined || (image.mimeType && image.mimeType !== 'image/png')) return null;
  const bytes = new Uint8Array(await parser.getDependency('bufferView', image.bufferView));
  let binary = '';
  for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return 'data:image/png;base64,' + btoa(binary);
}

// glTF has no height map: a library material carries it as extras.height and it is shown
// as bump detail (bumpMap), which HTML exports keep as a standard material map.
export async function applyHeightBump(material, parser) {
  const h = material?.userData?.height;
  if (!h || h.index == null || material.bumpMap) return;
  try {
    const texture = await parser.getDependency('texture', h.index);
    material.bumpMap = texture; material.bumpScale = Number.isFinite(h.scale) ? h.scale : 1; material.needsUpdate = true;
  } catch (_) { /* without its height map the material stays as it is */ }
}
