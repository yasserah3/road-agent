// Large scene files must never require one giant JSON/HTML string. The payload is
// gzip-compressed JSON records, decoded one bounded record at a time by the viewer.
const RECORD_LIMIT = 65536;

function smallJSON(value) {
 let budget = RECORD_LIMIT;
 const full = Symbol();
 try {
  return JSON.stringify(value, (key, item) => {
   budget -= key.length * 6 + 4;
   budget -= typeof item === 'string' ? item.length * 6 + 2 : 32;
   if (budget < 0) throw full;
   return item;
  });
 } catch (error) {if (error !== full) throw error;return null;}
}

export function* stateRecords(state,observe=()=>{}) {
 const strings = new Map(), parents = new Set();
 const record = (kind, path, json) => {const line='[' + JSON.stringify(kind) + ',' + JSON.stringify(path) + (json === undefined ? '' : ',' + json) + ']\n';observe(path,line.length,kind);return line;};
 function* walk(value, path) {
  if (typeof value === 'string' && value.length > 4096) {
   if (strings.has(value)) {yield record('r', path, JSON.stringify(strings.get(value)));return;}
   strings.set(value, path);
  }
  const json = smallJSON(value);
  if (json !== null) {if (json !== undefined) yield record('v', path, json);return;}
  if (typeof value === 'string') {
   yield record('s', path);
   for (let i = 0; i < value.length; i += 4096){const line='["c",' + JSON.stringify(value.slice(i, i + 4096)) + ']\n';observe(path,line.length,'c');yield line;}
   yield '["e"]\n';return;
  }
  if (!value || typeof value !== 'object') throw new Error('Unsupported scene value.');
  if (parents.has(value)) throw new Error('The scene contains circular data.');
  parents.add(value);
  if (Array.isArray(value)) {
   yield record('a', path);
   for (let i = 0; i < value.length;) {
    const items = [];
    while (i < value.length && items.length < 512) {
     const item = value[i];
     if (item !== null && !['number', 'boolean', 'undefined', 'function', 'symbol'].includes(typeof item) && !(typeof item === 'string' && item.length < 64)) break;
     items.push(item);i++;
    }
    if (items.length) yield record('p', path, JSON.stringify(items));
    else {yield* walk(value[i], [...path, i]);i++;}
   }
  } else {
   yield record('o', path);
   for (const [key, item] of Object.entries(value)) yield* walk(item, [...path, key]);
  }
  parents.delete(value);
 }
 yield* walk(state, []);
}

// Standard base64 with padding, as btoa gives: the browser's own encoder where it has one,
// else btoa of the bytes as a binary string (built in pieces, not 32,768 arguments at once).
function base64(bytes) {
 if (typeof bytes.toBase64 === 'function') return bytes.toBase64();
 let text = '';
 for (let i = 0; i < bytes.length; i += 4096) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 4096));
 return btoa(text);
}

export async function encodeWebState(state, progress = () => {}) {
 const compression = new CompressionStream('gzip'), writer = compression.writable.getWriter();
 const blocks = [];let bytes = 0,gzipBytes=0,reusedStrings=0;const serializedCharsByCategory={};
 const observe=(path,length,kind)=>{const section=path[0]==='scene'?['images','textures'].includes(path[1])?'sceneTextures':['geometries','rtaMeshes'].includes(path[1])?'sceneGeometry':'sceneMetadata':path[0]||'metadata';serializedCharsByCategory[section]=(serializedCharsByCategory[section]||0)+length;if(kind==='r')reusedStrings++;};
 const draining = (async () => {
  const reader = compression.readable.getReader();
  while (true) {
   const {done, value} = await reader.read();if (done) break;
   gzipBytes+=value.byteLength;
   // Each base64 piece is independently encoded and decoded; no giant btoa input.
   for (let i = 0; i < value.length; i += 32768) {
    const part = value.subarray(i, i + 32768);
    blocks.push('<script id="road-payload-' + blocks.length + '" type="application/octet-stream">' + base64(part) + '</script>\n');
   }
  }
 })();
 // Attach a rejection handler immediately, including when the encoder fails first.
 draining.catch(() => {});
 try {
  const encoder = new TextEncoder();let batch = [], length = 0;
  for (const line of stateRecords(state,observe)) {
   batch.push(line);length += line.length;
   if (length >= 262144) {
    const data = encoder.encode(batch.join(''));await writer.write(data);bytes += data.length;
    progress(bytes);batch = [];length = 0;
    await new Promise(resolve => setTimeout(resolve, 0));
   }
  }
  if (length) {const data = encoder.encode(batch.join(''));await writer.write(data);bytes += data.length;}
  await writer.close();await draining;progress(bytes);
 } catch (error) {await writer.abort(error).catch(() => {});throw error;}
 const header = {format: state.format, version: state.version, units: state.units, up: state.up,
  scene: {object: {children: []}}, storage: {encoding: 'gzip-json-records-v1', parts: blocks.length}};
 return {header, blocks,report:{serializedUTF8Bytes:bytes,gzipBytes,reusedStrings,serializedCharsByCategory}};
}

// Embedded verbatim into the standalone runtime: keep this function self-contained.
// progress (optional) is told the share of the payload read, 0 to 1. options.release: remove each
// payload part from the page once it is read (phones: nothing reads the scene text again).
export async function readWebState(doc, progress = null, options = {}) {
 const header = JSON.parse(doc.getElementById('road-scene').textContent);
 if (!header.storage) return header;
 if (header.storage.encoding !== 'gzip-json-records-v1' || !Number.isSafeInteger(header.storage.parts) || header.storage.parts < 1) throw new Error('Unsupported scene payload.');
 let root, text = null, count = 0;
 const get = path => {
  let value = root;
  for (const key of path) {
   if (!value || typeof value !== 'object' || !Object.prototype.hasOwnProperty.call(value, key)) throw new Error('Invalid scene payload path.');
   value = value[key];
  }
  return value;
 };
 const put = (path, value) => {
  if (!Array.isArray(path)) throw new Error('Invalid scene payload path.');
  if (!path.length) {root = value;return;}
  const parent = get(path.slice(0, -1));
  if (!parent || typeof parent !== 'object') throw new Error('Invalid scene payload parent.');
  Object.defineProperty(parent, path.at(-1), {value, enumerable: true, configurable: true, writable: true});
 };
 const apply = line => {
  if (!line) return;
  const [kind, path, value] = JSON.parse(line);count++;
  if (kind === 'v') put(path, value);
  else if (kind === 'o') put(path, {});
  else if (kind === 'a') put(path, []);
  else if (kind === 'p') {const array = get(path);if (!Array.isArray(array) || !Array.isArray(value)) throw new Error('Invalid scene array.');for (const item of value) array.push(item);}
  else if (kind === 'r') put(path, get(value));
  else if (kind === 's') {if(text)throw new Error('Invalid scene text.');text = {path, parts: []};}
  else if (kind === 'c') {if(!text||typeof path!=='string')throw new Error('Invalid scene text.');text.parts.push(path);}
  else if (kind === 'e') {if(!text)throw new Error('Invalid scene text.');put(text.path, text.parts.join(''));text = null;}
  else throw new Error('Invalid scene payload record.');
 };
 let index = 0;
 const source = new ReadableStream({pull(controller) {
  if (index === header.storage.parts) {controller.close();return;}
  const node = doc.getElementById('road-payload-' + index++);
  if (!node) throw new Error('The HTML scene is incomplete: a payload part is missing.');
  // the browser's own base64 decoder where it has one; else atob and a plain loop (the same
  // bytes, many times faster than a callback per character on a phone)
  const text64 = node.textContent.trim();let bytes;
  if (typeof Uint8Array.fromBase64 === 'function') bytes = Uint8Array.fromBase64(text64);
  else {const binary = atob(text64);bytes = new Uint8Array(binary.length);for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);}
  controller.enqueue(bytes);
  if (options && options.release) node.remove();
  if (progress && (index === header.storage.parts || index % 32 === 0)) progress(index / header.storage.parts);
 }});
 const reader = source.pipeThrough(new DecompressionStream('gzip')).getReader(), decoder = new TextDecoder();let pending = '';
 while (true) {
  const {done, value} = await reader.read();
  pending += done ? decoder.decode() : decoder.decode(value, {stream: true});
  let start = 0, end;
  while ((end = pending.indexOf('\n', start)) !== -1) {apply(pending.slice(start, end));start = end + 1;}
  pending = pending.slice(start);
  if (pending.length > 1048576) throw new Error('Invalid scene payload record size.');
  if (done) break;
 }
 if (pending || text || !count || root?.format !== header.format) throw new Error('The HTML scene payload is incomplete.');
 return root;
}
