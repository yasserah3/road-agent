// Pictures and videos made from other pictures: the agent's media engine (no imports of the scene's own code).
//   loadImage / canvasOf / imageDataOf: pictures in and out
//   cropTo(src, ratio) the middle of a picture at an aspect ratio; fitInto(src, w, h) filled and cut to a size
//   titleOn(canvas, text, opt) a title (and a line under it) over a picture, on a soft band so it reads on any
//   picture; captionOn small labels in a corner
//   grid(items, opt) a contact sheet: pictures in rows with their labels; pair(a, b, opt) two pictures side by
//   side, one over the other, split down the middle or across, with labels
//   equirect(THREE, renderer, scene, at, opt) a 360° panorama (equirectangular, 2 : 1) from a cube of six views
//   stillsVideo(stills, opt) a video of pictures: each held, moved slowly (Ken Burns), crossfaded into the next;
//   wipeVideo(a, b, opt) a line that wipes from one picture to the other and back
// Videos use the browser's own encoder through web-video.js recordVideo (frame by frame, not in real time).

import { recordVideo } from '../web-video.js';

export const ASPECTS = {
  '16:9': 16 / 9, '9:16': 9 / 16, '1:1': 1, '4:3': 4 / 3, '3:4': 3 / 4, '3:2': 3 / 2, '2:3': 2 / 3, '21:9': 21 / 9, '4:5': 4 / 5, '5:4': 5 / 4,
  '2:1': 2, '3:1': 3, 'a4': 210 / 297, 'a4 landscape': 297 / 210, 'a3': 297 / 420, 'a3 landscape': 420 / 297,
};
// the formats a sentence can name: {ratio, longSide, name}
export const FORMATS = [
  { rx: /\b(instagram|insta)\s+(post|square)\b|\bsquare\b|\b1\s*[:x]\s*1\b/, name: 'Square', ratio: '1:1', long: 2160 },
  { rx: /\b(instagram|insta)\s+(portrait)\b|\b4\s*[:x]\s*5\b/, name: 'Portrait 4:5', ratio: '4:5', long: 2400 },
  { rx: /\b(story|stories|reel|tiktok|shorts|phone wallpaper|phone background|mobile wallpaper)\b|\b9\s*[:x]\s*16\b/, name: 'Phone 9:16', ratio: '9:16', long: 2560 },
  { rx: /\ba3\b/, name: 'A3', ratio: 'a3', long: 4096 },
  { rx: /\ba4\b|\bprint(able)?\b|\bflyer\b|\bbrochure\b/, name: 'A4', ratio: 'a4', long: 3508 },
  { rx: /\bbanner\b|\bheader\b|\bcover photo\b|\b3\s*[:x]\s*1\b/, name: 'Banner 3:1', ratio: '3:1', long: 3600 },
  { rx: /\b(ultra ?wide|cinemascope|anamorphic)\b|\b21\s*[:x]\s*9\b/, name: 'Cinema 21:9', ratio: '21:9', long: 3840 },
  { rx: /\b(desktop )?wallpaper\b|\bdesktop background\b|\b16\s*[:x]\s*9\b|\bwidescreen\b/, name: 'Wide 16:9', ratio: '16:9', long: 3840 },
  { rx: /\b4\s*[:x]\s*3\b/, name: '4:3', ratio: '4:3', long: 3200 },
  { rx: /\b3\s*[:x]\s*2\b/, name: '3:2', ratio: '3:2', long: 3600 },
  { rx: /\b(portrait|vertical|upright|tall)\b|\b2\s*[:x]\s*3\b/, name: 'Portrait 2:3', ratio: '2:3', long: 3000 },
  { rx: /\bposter\b/, name: 'Poster 2:3', ratio: '2:3', long: 3600 },
  { rx: /\b(landscape|horizontal)\b/, name: 'Landscape 3:2', ratio: '3:2', long: 3600 },
];
export function formatIn(text) {
  const t = String(text || '').toLowerCase();
  for (const f of FORMATS) if (f.rx.test(t)) return { ...f, value: ASPECTS[f.ratio] };
  return null;
}
// a size of the longest side named (“4k”, “1080p”, “2000 px”) or null
export function longSideIn(text) {
  const t = String(text || '').toLowerCase().replace(/\b(\d+)\s+(k|p|px)\b/g, '$1$2');
  if (/\b8k\b/.test(t)) return 7680;
  if (/\b(4k|uhd|2160p?)\b/.test(t)) return 3840;
  if (/\b(2k|1440p?|qhd)\b/.test(t)) return 2560;
  if (/\b(1080p?|full ?hd|fhd)\b/.test(t)) return 1920;
  if (/\b(720p?)\b/.test(t)) return 1280;
  if (/\b(small|thumbnail|preview|quick)\b/.test(t)) return 900;
  const m = /\b(\d{3,4})\s*(?:px|pixels)\b/.exec(t);
  return m ? Math.max(256, Math.min(8192, +m[1])) : null;
}
// a picture size said by its video name (720p, 1080p, full HD, 2K, 4K, 8K), which is 16 : 9
export function standardIn(text) {
  const t = String(text || '').toLowerCase().replace(/\b(\d+)\s+(k|p)\b/g, '$1$2');
  return /\b(8k|4k|uhd|2160p|2k|1440p|qhd|1080p|full ?hd|fhd|720p)\b/.test(t);
}
// the size for a ratio and a longest side
export function sizeFor(ratio, long) {
  const r = typeof ratio === 'number' ? ratio : ASPECTS[ratio] || 16 / 9;
  const w = r >= 1 ? long : Math.round(long * r), h = r >= 1 ? Math.round(long / r) : long;
  return { w: Math.max(16, Math.round(w / 2) * 2), h: Math.max(16, Math.round(h / 2) * 2) };
}

// ------------------------------------------------------------------ pictures in and out
export function loadImage(src) {
  if (src && (src instanceof ImageBitmap || src instanceof HTMLCanvasElement || (typeof OffscreenCanvas !== 'undefined' && src instanceof OffscreenCanvas))) return Promise.resolve(src);
  if (src instanceof ImageData) return Promise.resolve(canvasOf(src));
  return new Promise((ok, bad) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => bad(new Error('A picture could not be read.')); i.src = src; });
}
export function canvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
export function canvasOf(src) {
  const w = src.width, h = src.height, c = canvas(w, h), g = c.getContext('2d');
  if (src instanceof ImageData) g.putImageData(src, 0, 0); else g.drawImage(src, 0, 0);
  return c;
}
export function imageDataOf(c) { return c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height); }
const dims = s => ({ w: s.naturalWidth || s.videoWidth || s.width, h: s.naturalHeight || s.videoHeight || s.height });

// the middle of a picture at a ratio (as large as it fits)
export function cropTo(src, ratio) {
  const { w, h } = dims(src), r = typeof ratio === 'number' ? ratio : ASPECTS[ratio] || w / h;
  let cw = w, ch = Math.round(w / r);
  if (ch > h) { ch = h; cw = Math.round(h * r); }
  const c = canvas(cw, ch);
  c.getContext('2d').drawImage(src, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, cw, ch);
  return c;
}
// filled into w × h (cut at the sides that stick out), drawn at (x, y) of a 2D context
export function drawCover(g, src, x, y, w, h, zoom = 1, px = 0.5, py = 0.5) {
  const d = dims(src), s = Math.max(w / d.w, h / d.h) * zoom, sw = w / s, sh = h / s;
  const sx = Math.max(0, Math.min(d.w - sw, (d.w - sw) * px)), sy = Math.max(0, Math.min(d.h - sh, (d.h - sh) * py));
  g.drawImage(src, sx, sy, sw, sh, x, y, w, h);
}
export function fitInto(src, w, h) { const c = canvas(w, h); drawCover(c.getContext('2d'), src, 0, 0, w, h); return c; }
// a picture into a frame of another shape: filled (cut at the edges) when the shapes are near, else whole in the
// middle over a blurred, darker copy of itself (a wide sheet in a 16 : 9 video, a phone picture in a wide one)
export function frameInto(src, w, h) {
  const d = dims(src), r = d.w / d.h, R = w / h;
  if (Math.max(r / R, R / r) < 1.3) return fitInto(src, w, h);
  const c = canvas(w, h), g = c.getContext('2d');
  g.save(); g.filter = `blur(${Math.round(Math.max(w, h) * 0.02)}px) brightness(0.45)`; drawCover(g, src, 0, 0, w, h, 1.08); g.restore();
  const k = Math.min(w / d.w, h / d.h) * 0.94, iw = d.w * k, ih = d.h * k;
  g.drawImage(src, (w - iw) / 2, (h - ih) / 2, iw, ih);
  return c;
}

// ------------------------------------------------------------------ text over pictures
const FONT = '"Inter", "Segoe UI", system-ui, -apple-system, sans-serif';
function wrap(g, text, maxW) {
  const words = String(text).split(/\s+/), lines = []; let line = '';
  for (const w of words) { const t = line ? line + ' ' + w : w; if (g.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }
  if (line) lines.push(line);
  return lines;
}
// where: top | bottom | middle; style: band (a soft dark band) | shadow (text with a shadow only) | plain
export function titleOn(c, text, { subtitle = '', where = 'bottom', style = 'band', color = '#ffffff', align = 'center', scale = 1 } = {}) {
  if (!text && !subtitle) return c;
  const g = c.getContext('2d'), W = c.width, H = c.height, base = Math.min(W, H);
  const size = Math.round(base * 0.075 * scale), sub = Math.round(size * 0.45), pad = Math.round(base * 0.05);
  g.save();
  g.font = `700 ${size}px ${FONT}`;
  const lines = text ? wrap(g, text, W - pad * 2) : [];
  g.font = `500 ${sub}px ${FONT}`;
  const subLines = subtitle ? wrap(g, subtitle, W - pad * 2) : [];
  const blockH = lines.length * size * 1.12 + (subLines.length ? subLines.length * sub * 1.35 + size * 0.25 : 0);
  const y0 = where === 'top' ? pad : where === 'middle' ? (H - blockH) / 2 : H - pad - blockH;
  if (style === 'band') {
    const gy0 = where === 'top' ? 0 : where === 'middle' ? y0 - pad : y0 - pad * 1.6, gy1 = where === 'top' ? y0 + blockH + pad * 1.6 : where === 'middle' ? y0 + blockH + pad : H;
    const grad = g.createLinearGradient(0, gy0, 0, gy1);
    if (where === 'top') { grad.addColorStop(0, 'rgba(0,0,0,0.55)'); grad.addColorStop(1, 'rgba(0,0,0,0)'); }
    else if (where === 'middle') { grad.addColorStop(0, 'rgba(0,0,0,0)'); grad.addColorStop(0.3, 'rgba(0,0,0,0.45)'); grad.addColorStop(0.7, 'rgba(0,0,0,0.45)'); grad.addColorStop(1, 'rgba(0,0,0,0)'); }
    else { grad.addColorStop(0, 'rgba(0,0,0,0)'); grad.addColorStop(1, 'rgba(0,0,0,0.6)'); }
    g.fillStyle = grad; g.fillRect(0, gy0, W, gy1 - gy0);
  }
  if (style !== 'plain') { g.shadowColor = 'rgba(0,0,0,0.55)'; g.shadowBlur = size * 0.25; g.shadowOffsetY = size * 0.04; }
  g.fillStyle = color; g.textBaseline = 'top'; g.textAlign = align;
  const x = align === 'left' ? pad : align === 'right' ? W - pad : W / 2;
  let y = y0;
  g.font = `700 ${size}px ${FONT}`;
  for (const l of lines) { g.fillText(l, x, y); y += size * 1.12; }
  if (subLines.length) { y += size * 0.25; g.font = `500 ${sub}px ${FONT}`; g.globalAlpha = 0.9; for (const l of subLines) { g.fillText(l, x, y); y += sub * 1.35; } }
  g.restore();
  return c;
}
// a small label in a corner (“Before”, “06:00”)
export function captionOn(c, text, { corner = 'top-left', scale = 1 } = {}) {
  if (!text) return c;
  const g = c.getContext('2d'), base = Math.min(c.width, c.height), size = Math.max(11, Math.round(base * 0.035 * scale)), pad = Math.round(size * 0.6);
  g.save(); g.font = `600 ${size}px ${FONT}`;
  const tw = g.measureText(text).width, bw = tw + pad * 2, bh = size + pad * 1.2;
  const x = corner.includes('right') ? c.width - bw - pad : pad, y = corner.includes('bottom') ? c.height - bh - pad : pad;
  g.fillStyle = 'rgba(10,12,18,0.62)';
  const r = bh / 2; g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + bw, y, x + bw, y + bh, r); g.arcTo(x + bw, y + bh, x, y + bh, r); g.arcTo(x, y + bh, x, y, r); g.arcTo(x, y, x + bw, y, r); g.fill();
  g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.fillText(text, x + pad, y + bh / 2 + 1);
  g.restore();
  return c;
}

// ------------------------------------------------------------------ several pictures in one
// items: [{img, label}]; cols (default: as square as it gets); cell: width of a cell; title over the sheet
export function grid(items, { cols = 0, cell = 0, gap = 0, title = '', bg = '#0d1017', labels = true, ratio = 0 } = {}) {
  const n = items.length; if (!n) throw new Error('No pictures to put together.');
  const d0 = dims(items[0].img), r = ratio || d0.w / d0.h;
  const c0 = cols || Math.max(1, Math.round(Math.sqrt(n * (r >= 1 ? 1 : 1.6))));
  const nc = Math.min(n, c0), nr = Math.ceil(n / nc);
  const cw = cell || Math.max(320, Math.min(1280, Math.round(3200 / nc))), ch = Math.round(cw / r);
  const g0 = gap || Math.max(6, Math.round(cw * 0.018)), head = title ? Math.round(cw * 0.16) : 0;
  const W = nc * cw + (nc + 1) * g0, H = head + nr * ch + (nr + 1) * g0;
  const c = canvas(W, H), g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  if (title) { g.fillStyle = '#f3f4f6'; g.font = `700 ${Math.round(head * 0.42)}px ${FONT}`; g.textBaseline = 'middle'; g.fillText(title, g0 * 1.5, head / 2 + g0 / 2); }
  items.forEach((it, i) => {
    const x = g0 + (i % nc) * (cw + g0), y = head + g0 + Math.floor(i / nc) * (ch + g0);
    const cellC = canvas(cw, ch); drawCover(cellC.getContext('2d'), it.img, 0, 0, cw, ch);
    if (labels && it.label) captionOn(cellC, it.label, { scale: 1.1 });
    g.drawImage(cellC, x, y);
  });
  return c;
}
// mode: side | stack | split (left half of a, right half of b) | diagonal
export function pair(a, b, { mode = 'side', labels = ['Before', 'After'], line = true } = {}) {
  const da = dims(a);
  const w = da.w, h = da.h;
  if (mode === 'side' || mode === 'stack') {
    const gap = Math.max(4, Math.round(Math.min(w, h) * 0.01));
    const c = mode === 'side' ? canvas(w * 2 + gap, h) : canvas(w, h * 2 + gap), g = c.getContext('2d');
    g.fillStyle = '#0d1017'; g.fillRect(0, 0, c.width, c.height);
    const ca = fitInto(a, w, h), cb = fitInto(b, w, h);
    if (labels) { captionOn(ca, labels[0]); captionOn(cb, labels[1]); }
    g.drawImage(ca, 0, 0); g.drawImage(cb, mode === 'side' ? w + gap : 0, mode === 'side' ? 0 : h + gap);
    return c;
  }
  const c = canvas(w, h), g = c.getContext('2d');
  g.drawImage(fitInto(a, w, h), 0, 0);
  g.save(); g.beginPath();
  if (mode === 'diagonal') { g.moveTo(w * 0.6, 0); g.lineTo(w, 0); g.lineTo(w, h); g.lineTo(w * 0.4, h); } else g.rect(w / 2, 0, w / 2, h);
  g.clip(); g.drawImage(fitInto(b, w, h), 0, 0); g.restore();
  if (line) { g.save(); g.strokeStyle = 'rgba(255,255,255,0.92)'; g.lineWidth = Math.max(2, Math.round(w * 0.003)); g.beginPath(); if (mode === 'diagonal') { g.moveTo(w * 0.6, 0); g.lineTo(w * 0.4, h); } else { g.moveTo(w / 2, 0); g.lineTo(w / 2, h); } g.stroke(); g.restore(); }
  if (labels) { captionOn(c, labels[0], { corner: 'top-left' }); captionOn(c, labels[1], { corner: 'top-right' }); }
  return c;
}

// ------------------------------------------------------------------ 360° panorama
// Six 90° views from one point (a cube) turned into one 2 : 1 picture; the scene's tone mapping (AgX, ACES or
// none) and sRGB are applied as the screen would. Objects marked as helpers (gizmos, overlays) are hidden for it.
export function equirect(THREE, renderer, scene, at, { width = 4096, face = 0, hide = [] } = {}) {
  const W = Math.max(256, Math.min(8192, Math.round(width / 2) * 2)), H = W / 2;
  const fs = face || Math.min(2048, Math.max(256, 2 ** Math.round(Math.log2(W / 3.2))));
  const cubeRT = new THREE.WebGLCubeRenderTarget(fs, { type: THREE.HalfFloatType, generateMipmaps: false });
  const cam = new THREE.CubeCamera(0.05, 20000, cubeRT);
  cam.position.copy(at);
  const shown = hide.map(o => [o, o.visible]);
  const keep = { target: renderer.getRenderTarget(), xr: renderer.xr?.enabled, shadow: renderer.shadowMap.autoUpdate };
  const out = new THREE.WebGLRenderTarget(W, H, { type: THREE.UnsignedByteType });
  const quadScene = new THREE.Scene(), quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const tm = renderer.toneMapping;
  const mat = new THREE.ShaderMaterial({
    uniforms: { cube: { value: cubeRT.texture }, exposure: { value: renderer.toneMappingExposure ?? 1 }, mode: { value: tm === THREE.AgXToneMapping ? 1 : tm === THREE.ACESFilmicToneMapping ? 2 : tm === THREE.NoToneMapping ? 0 : 3 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
      uniform samplerCube cube; uniform float exposure; uniform int mode; varying vec2 vUv;
      vec3 agx(vec3 c){ const mat3 inM = mat3(0.856627153315983, 0.137318972929847, 0.11189821299995, 0.0951212405381588, 0.761241990602591, 0.0767994186031903, 0.0482516061458583, 0.101439036467562, 0.811302368396859);
        const mat3 outM = mat3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826, -0.11060664309660323, 1.157823702216272, -0.11060664309660294, -0.016493938717834573, -0.016493938717834257, 1.2519364065950405);
        const mat3 toRec2020 = mat3(0.6274, 0.0691, 0.0164, 0.3293, 0.9195, 0.0880, 0.0433, 0.0113, 0.8956);
        const mat3 fromRec2020 = mat3(1.6605, -0.1246, -0.0182, -0.5876, 1.1329, -0.1006, -0.0728, -0.0083, 1.1187);
        c = toRec2020 * c; c = inM * c; c = max(c, 1e-10); c = log2(c); c = (c + 12.47393) / 16.5; c = clamp(c, 0.0, 1.0);
        vec3 x2 = c * c, x4 = x2 * x2;
        c = 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + 0.4298 * x2 + 0.1191 * c - 0.00232;
        c = outM * c; c = pow(max(vec3(0.0), c), vec3(2.2)); c = fromRec2020 * c; return clamp(c, 0.0, 1.0); }
      vec3 aces(vec3 c){ c *= 0.6; return clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0); }
      vec3 srgb(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
      void main(){
        float lon = (vUv.x - 0.5) * 6.28318530718, lat = (vUv.y - 0.5) * 3.14159265359;
        vec3 dir = vec3(sin(lon) * cos(lat), sin(lat), -cos(lon) * cos(lat));
        vec3 c = textureCube(cube, dir).rgb * exposure;
        if (mode == 1) c = agx(c); else if (mode == 2 || mode == 3) c = aces(c); else c = clamp(c, 0.0, 1.0);
        gl_FragColor = vec4(srgb(c), 1.0);
      }`,
    depthTest: false, depthWrite: false, toneMapped: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); quad.frustumCulled = false; quadScene.add(quad);
  try {
    for (const [o] of shown) o.visible = false;
    if (renderer.xr) renderer.xr.enabled = false;
    renderer.shadowMap.autoUpdate = true;
    cam.update(renderer, scene);
    renderer.setRenderTarget(out); renderer.render(quadScene, quadCam);
    const px = new Uint8Array(W * H * 4);
    renderer.readRenderTargetPixels(out, 0, 0, W, H, px);
    const img = new ImageData(W, H);
    for (let y = 0; y < H; y++) img.data.set(px.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);   // rows bottom-up
    return img;
  } finally {
    for (const [o, v] of shown) o.visible = v;
    renderer.setRenderTarget(keep.target);
    if (renderer.xr) renderer.xr.enabled = keep.xr;
    renderer.shadowMap.autoUpdate = keep.shadow;
    cubeRT.dispose(); out.dispose(); mat.dispose(); quad.geometry.dispose();
  }
}

// ------------------------------------------------------------------ videos of pictures
const ease = u => u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
// stills: [{img, label}]; hold: seconds each; fade: seconds of crossfade; motion: kenburns | push | none;
// labels: the still's label in a corner; title / subtitle on the first seconds; end: a title card at the end
export async function stillsVideo(stills, { width = 1280, height = 720, fps = 30, hold = 2.5, fade = 0.8, motion = 'kenburns', labels = true, title = '', subtitle = '', progress = null, stopped = null } = {}) {
  if (!stills.length) throw new Error('No pictures for the video.');
  const W = Math.round(width / 2) * 2, H = Math.round(height / 2) * 2;
  const c = canvas(W, H), g = c.getContext('2d');
  const n = stills.length, f = Math.min(fade, hold * 0.8), seg = hold, total = n * seg + (n > 1 ? 0 : 0) + f * 0;
  const frames = Math.max(2, Math.round(total * fps));
  // each still cut to the video's size once, a little larger for the motion
  const scaled = stills.map(s => frameInto(s.img, Math.round(W * 1.12), Math.round(H * 1.12)));
  const paths = stills.map((_, i) => {
    const k = i % 4; // the directions take turns: in, out, across one way, the other
    return motion === 'none' ? { z0: 1, z1: 1, x0: 0.5, x1: 0.5, y0: 0.5, y1: 0.5 }
      : motion === 'push' ? { z0: 1, z1: 1.1, x0: 0.5, x1: 0.5, y0: 0.5, y1: 0.48 }
        : [{ z0: 1, z1: 1.1, x0: 0.45, x1: 0.55, y0: 0.5, y1: 0.45 }, { z0: 1.1, z1: 1, x0: 0.55, x1: 0.45, y0: 0.45, y1: 0.55 }, { z0: 1.04, z1: 1.04, x0: 0.15, x1: 0.85, y0: 0.5, y1: 0.5 }, { z0: 1.06, z1: 1.0, x0: 0.85, x1: 0.2, y0: 0.55, y1: 0.45 }][k];
  });
  const drawStill = (i, u, alpha) => {
    const p = paths[i], e = ease(Math.min(1, Math.max(0, u)));
    const z = p.z0 + (p.z1 - p.z0) * e, x = p.x0 + (p.x1 - p.x0) * e, y = p.y0 + (p.y1 - p.y0) * e;
    g.globalAlpha = alpha; drawCover(g, scaled[i], 0, 0, W, H, z, x, y); g.globalAlpha = 1;
  };
  const labelled = new Map();
  const labelCanvas = i => {
    if (!labels || !stills[i].label) return null;
    if (!labelled.has(i)) { const lc = canvas(W, H); captionOn(lc, stills[i].label, { scale: 1.05 }); labelled.set(i, lc); }
    return labelled.get(i);
  };
  const titled = (title || subtitle) ? titleOn(canvas(W, H), title, { subtitle, where: 'bottom' }) : null;
  const blob = await recordVideo({
    canvas: c, width: W, height: H, fps, frames, progress: progress || (() => {}), stopped: stopped || (() => false),
    draw: k => {
      const t = k / fps, i = Math.min(n - 1, Math.floor(t / seg)), local = t - i * seg;
      g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
      // the end of a still fades into the next one (its own motion goes on while it fades out)
      drawStill(i, local / (seg + f), 1);
      const next = i + 1 < n && local > seg - f ? (local - (seg - f)) / f : 0;
      if (next > 0) drawStill(i + 1, (local - seg) / (seg + f), next);
      const lc = labelCanvas(next > 0.5 ? i + 1 : i);
      if (lc) g.drawImage(lc, 0, 0);
      if (titled && t < Math.min(4, total * 0.4)) { const a = Math.min(1, t / 0.5, (Math.min(4, total * 0.4) - t) / 0.5); g.globalAlpha = Math.max(0, a); g.drawImage(titled, 0, 0); g.globalAlpha = 1; }
    },
  });
  return { blob, width: W, height: H, fps, duration: frames / fps, frames, mime: 'video/webm' };
}
// a wipe from a to b and back (before / after); seconds: the whole video
export async function wipeVideo(a, b, { width = 1280, height = 720, fps = 30, seconds = 6, labels = ['Before', 'After'], progress = null, stopped = null } = {}) {
  const W = Math.round(width / 2) * 2, H = Math.round(height / 2) * 2, c = canvas(W, H), g = c.getContext('2d');
  const ca = fitInto(a, W, H), cb = fitInto(b, W, H);
  if (labels) { captionOn(ca, labels[0]); captionOn(cb, labels[1], { corner: 'top-right' }); }
  const frames = Math.max(2, Math.round(seconds * fps));
  const blob = await recordVideo({
    canvas: c, width: W, height: H, fps, frames, progress: progress || (() => {}), stopped: stopped || (() => false),
    draw: k => {
      const u = k / (frames - 1);
      // hold the before, wipe to the after, hold, wipe back half way and hold the split
      const s = u < 0.12 ? 0 : u < 0.45 ? ease((u - 0.12) / 0.33) : u < 0.62 ? 1 : u < 0.85 ? 1 - 0.5 * ease((u - 0.62) / 0.23) : 0.5;
      const x = Math.round(W * (1 - s));
      g.drawImage(ca, 0, 0);
      if (x < W) { g.save(); g.beginPath(); g.rect(x, 0, W - x, H); g.clip(); g.drawImage(cb, 0, 0); g.restore();
        g.fillStyle = 'rgba(255,255,255,0.95)'; g.fillRect(x - 1, 0, Math.max(2, Math.round(W * 0.003)), H); }
    },
  });
  return { blob, width: W, height: H, fps, duration: frames / fps, frames, mime: 'video/webm' };
}
