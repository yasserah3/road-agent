// Fly-through video: the camera's path through the saved views, and a small WebM writer for the
// frames the browser's video encoder (WebCodecs) makes. Every frame is drawn and encoded at its own
// time stamp, so the video is smooth whatever the computer's speed.

// ------------------------------------------------------------ the path
// shots: [{position:[x,y,z], target:[x,y,z], fov}] in order. Each view gets `seconds` of travel to the
// next (more for a longer way, less for a short one), along smooth curves through every view; the
// camera eases out of the first view and into the last.
export function cameraPath(THREE, shots, {seconds = 5} = {}) {
  const views = shots.filter(s => Array.isArray(s?.position) && Array.isArray(s?.target));
  if (views.length < 2) throw new Error('Save at least two views for a fly-through.');
  const P = views.map(s => new THREE.Vector3(...s.position)), T = views.map(s => new THREE.Vector3(...s.target));
  const positions = new THREE.CatmullRomCurve3(P, false, 'centripetal'), targets = new THREE.CatmullRomCurve3(T, false, 'centripetal');
  // time per leg: the set seconds, scaled by the leg's length against the average (within 0.6–1.8 times)
  const legs = P.slice(1).map((p, i) => Math.max(p.distanceTo(P[i]), T[i + 1].distanceTo(T[i]) * .5, 1e-3));
  const mean = legs.reduce((a, b) => a + b, 0) / legs.length;
  const times = legs.map(l => seconds * Math.min(1.8, Math.max(.6, Math.sqrt(l / mean))));
  const duration = times.reduce((a, b) => a + b, 0);
  const ease = k => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
  return {
    duration,
    at(t) {
      const k = ease(Math.min(1, Math.max(0, t / duration)));
      // the curves' parameter runs leg by leg (each view at i/(n-1)), the legs timed as above
      let left = k * duration, leg = 0;
      while (leg < times.length - 1 && left > times[leg]) { left -= times[leg]; leg++; }
      const u = (leg + Math.min(1, left / times[leg])) / times.length;
      const a = views[leg], b = views[Math.min(leg + 1, views.length - 1)], w = Math.min(1, left / times[leg]);
      return {position: positions.getPoint(u), target: targets.getPoint(u), fov: (a.fov || 45) + ((b.fov || 45) - (a.fov || 45)) * w};
    },
  };
}

// ------------------------------------------------------------ WebM (Matroska) writing
const enc = new TextEncoder();
function idBytes(id) { const out = []; for (let v = id; v > 0; v = Math.floor(v / 256)) out.unshift(v & 255); return out; }
function size8(n) { const b = new Uint8Array(8); b[0] = 1; for (let i = 7, v = n; i >= 1; i--, v = Math.floor(v / 256)) b[i] = v & 255; return b; }
function uint(n) { const out = []; let v = n; do { out.unshift(v & 255); v = Math.floor(v / 256); } while (v > 0); return Uint8Array.from(out); }
function float64(x) { const b = new Uint8Array(8); new DataView(b.buffer).setFloat64(0, x); return b; }
function join(parts) { const total = parts.reduce((s, p) => s + p.length, 0), out = new Uint8Array(total); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; }
function element(id, body) { body = body instanceof Uint8Array ? body : join(body); return join([Uint8Array.from(idBytes(id)), size8(body.length), body]); }

// frames: [{data: Uint8Array, timestamp (µs), key: bool}] -> the .webm file's bytes
export function webmFile({width, height, codec = 'V_VP9', frames, fps = 30}) {
  if (!frames.length) throw new Error('No frames to write.');
  const header = element(0x1A45DFA3, [element(0x4286, uint(1)), element(0x42F7, uint(1)), element(0x42F2, uint(4)), element(0x42F3, uint(8)),
    element(0x4282, enc.encode('webm')), element(0x4287, uint(4)), element(0x4285, uint(2))]);
  const lastMs = Math.round(frames[frames.length - 1].timestamp / 1000) + 1000 / fps;
  const info = element(0x1549A966, [element(0x2AD7B1, uint(1000000)), element(0x4D80, enc.encode('Road Agent')), element(0x5741, enc.encode('Road Agent fly-through')), element(0x4489, float64(lastMs))]);
  const tracks = element(0x1654AE6B, [element(0xAE, [element(0xD7, uint(1)), element(0x73C5, uint(1)), element(0x83, uint(1)), element(0x86, enc.encode(codec)),
    element(0x23E383, uint(Math.round(1e9 / fps))), element(0xE0, [element(0xB0, uint(width)), element(0xBA, uint(height))])])]);
  // a cluster at every key frame (and at least every 30 s, the most a block's 16-bit offset holds)
  const clusters = [];
  let current = null, start = 0;
  const flush = () => { if (current) clusters.push(element(0x1F43B675, [element(0xE7, uint(start)), ...current])); };
  for (const f of frames) {
    const ms = Math.round(f.timestamp / 1000);
    if (!current || f.key || ms - start > 30000) { flush(); current = []; start = ms; }
    const head = new Uint8Array(4), view = new DataView(head.buffer);
    head[0] = 0x81; view.setInt16(1, ms - start); head[3] = f.key ? 0x80 : 0;
    current.push(element(0xA3, join([head, f.data])));
  }
  flush();
  return join([header, element(0x18538067, [info, tracks, ...clusters])]);
}

// Reads the elements of a .webm back (for tests): [{id, size, offset}] at one level.
export function webmElements(bytes, from = 0, to = bytes.length) {
  const out = []; let at = from;
  const vint = () => { const first = bytes[at]; let len = 1; while (len <= 8 && !(first & (0x80 >> (len - 1)))) len++; let v = first & (0xff >> len); for (let i = 1; i < len; i++) v = v * 256 + bytes[at + i]; at += len; return v; };
  while (at < to) {
    const first = bytes[at]; let len = 1; while (len <= 4 && !(first & (0x80 >> (len - 1)))) len++;
    let id = 0; for (let i = 0; i < len; i++) id = id * 256 + bytes[at + i]; at += len;
    const size = vint(); out.push({id, size, offset: at}); at += size;
  }
  return out;
}

// ------------------------------------------------------------ recording
// frames: how many; draw(i) renders frame i to canvas (synchronously or as a promise); progress(i, n).
// -> a Blob (video/webm). Uses the browser's VP9 encoder (Chrome, Edge), VP8 when VP9 is missing.
export async function recordVideo({canvas, width, height, fps = 30, frames, draw, progress = () => {}, stopped = () => false, bitrate = null}) {
  if (typeof VideoEncoder !== 'function') throw new Error('Video needs Chrome or Edge (the browser\'s video encoder).');
  const onProgress = typeof progress === 'function' ? progress : () => {};
  const isStopped = typeof stopped === 'function' ? stopped : () => false;
  const rate = bitrate || Math.round(width * height * fps * .2);
  let config = {codec: 'vp09.00.40.08', width, height, bitrate: rate, framerate: fps}, codec = 'V_VP9';
  if (!(await VideoEncoder.isConfigSupported(config)).supported) { config = {codec: 'vp8', width, height, bitrate: rate, framerate: fps}; codec = 'V_VP8'; }
  if (!(await VideoEncoder.isConfigSupported(config)).supported) throw new Error('This browser cannot encode video at ' + width + ' x ' + height + '.');
  const chunks = []; let failure = null;
  const encoder = new VideoEncoder({output: chunk => { const data = new Uint8Array(chunk.byteLength); chunk.copyTo(data); chunks.push({data, timestamp: chunk.timestamp, key: chunk.type === 'key'}); }, error: e => { failure = e; }});
  encoder.configure(config);
  for (let i = 0; i < frames; i++) {
    if (isStopped()) break;
    if (failure) throw failure;
    await draw(i);
    const frame = new VideoFrame(canvas, {timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps)});
    encoder.encode(frame, {keyFrame: i % (fps * 2) === 0});
    frame.close();
    onProgress(i + 1, frames);
    if (encoder.encodeQueueSize > 8) await new Promise(r => setTimeout(r, 0));
  }
  await encoder.flush(); encoder.close();
  if (failure) throw failure;
  chunks.sort((a, b) => a.timestamp - b.timestamp);
  return new Blob([webmFile({width, height, codec, frames: chunks, fps})], {type: 'video/webm'});
}
