// AI upscaling for stills: an ESRGAN network (UpscalerJS's ESRGAN Medium x2, trained on DIV2K)
// doubles a picture's size, drawing in the detail a plain enlargement blurs. It runs on the graphics
// card through TensorFlow.js (vendor/tfjs), loaded only when used. The picture goes through in tiles
// with an overlap, so its seams don't show.

const MODEL = new URL('vendor/esrgan-medium-x2/', import.meta.url).href;
const TF = new URL('vendor/tfjs/tf.es2017.min.js', import.meta.url).href;
export const TILE = 160, PAD = 12, SCALE = 2;

let ready = null;
async function loadTf() {
  if (globalThis.tf?.loadLayersModel) return globalThis.tf;
  await new Promise((ok, no) => { const s = document.createElement('script'); s.src = TF; s.onload = ok; s.onerror = () => no(new Error('the AI library could not load')); document.head.append(s); });
  const tf = globalThis.tf;
  try { await tf.setBackend('webgl'); } catch {}
  await tf.ready();
  return tf;
}

// the network from its files: model.json and its weights (a fetch-like loader may be given)
export async function loadModel(tf, {base = MODEL, fetcher = globalThis.fetch} = {}) {
  const json = await (await fetcher(base + 'model.json')).json();
  const buffers = [];
  for (const group of json.weightsManifest) for (const path of group.paths) buffers.push(new Uint8Array(await (await fetcher(base + path)).arrayBuffer()));
  const total = buffers.reduce((s, b) => s + b.length, 0), weightData = new Uint8Array(total);
  let at = 0; for (const b of buffers) { weightData.set(b, at); at += b.length; }
  return tf.loadLayersModel(tf.io.fromMemory({modelTopology: json.modelTopology, weightSpecs: json.weightsManifest.flatMap(g => g.weights), weightData: weightData.buffer}));
}

// The tiles of a w x h picture: each core tile and the padded area read round it.
export function tiles(w, h, tile = TILE, pad = PAD) {
  const out = [];
  for (let y = 0; y < h; y += tile) for (let x = 0; x < w; x += tile) {
    const cw = Math.min(tile, w - x), ch = Math.min(tile, h - y);
    const x0 = Math.max(0, x - pad), y0 = Math.max(0, y - pad), x1 = Math.min(w, x + cw + pad), y1 = Math.min(h, y + ch + pad);
    out.push({x, y, w: cw, h: ch, x0, y0, rw: x1 - x0, rh: y1 - y0});
  }
  return out;
}

// pixels: RGBA bytes of a w x h picture -> RGBA bytes of the 2w x 2h one
export async function upscaleWith(tf, model, pixels, w, h, {progress = () => {}, stopped = () => false} = {}) {
  const out = new Uint8ClampedArray(w * SCALE * h * SCALE * 4);
  const list = tiles(w, h);
  for (let i = 0; i < list.length; i++) {
    if (stopped()) throw new Error('stopped');
    const t = list[i];
    const rgb = new Float32Array(t.rw * t.rh * 3);
    for (let y = 0; y < t.rh; y++) for (let x = 0; x < t.rw; x++) {
      const s = ((t.y0 + y) * w + t.x0 + x) * 4, d = (y * t.rw + x) * 3;
      rgb[d] = pixels[s]; rgb[d + 1] = pixels[s + 1]; rgb[d + 2] = pixels[s + 2];
    }
    const result = tf.tidy(() => model.predict(tf.tensor4d(rgb, [1, t.rh, t.rw, 3])).clipByValue(0, 255));
    const data = await result.data(); result.dispose();
    const ow = t.rw * SCALE, ox = (t.x - t.x0) * SCALE, oy = (t.y - t.y0) * SCALE;
    for (let y = 0; y < t.h * SCALE; y++) for (let x = 0; x < t.w * SCALE; x++) {
      const s = ((oy + y) * ow + ox + x) * 3, d = ((t.y * SCALE + y) * w * SCALE + t.x * SCALE + x) * 4;
      out[d] = data[s]; out[d + 1] = data[s + 1]; out[d + 2] = data[s + 2]; out[d + 3] = 255;
    }
    progress(i + 1, list.length);
    await new Promise(r => setTimeout(r, 0));
  }
  return out;
}

// A canvas (or any image) twice as large, as a canvas. The network and its library are loaded
// once, the first time.
export async function upscaleCanvas(source, options = {}) {
  ready ||= (async () => { const tf = await loadTf(); return {tf, model: await loadModel(tf)}; })();
  const {tf, model} = await ready;
  const w = source.width, h = source.height, c = document.createElement('canvas');
  c.width = w; c.height = h; const g = c.getContext('2d', {willReadFrequently: true}); g.drawImage(source, 0, 0);
  const pixels = g.getImageData(0, 0, w, h).data;
  const bigger = await upscaleWith(tf, model, pixels, w, h, options);
  const out = document.createElement('canvas'); out.width = w * SCALE; out.height = h * SCALE;
  out.getContext('2d').putImageData(new ImageData(bigger, w * SCALE, h * SCALE), 0, 0);
  return out;
}
