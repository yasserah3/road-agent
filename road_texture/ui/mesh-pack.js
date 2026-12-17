// Compact geometry for HTML exports. scene.toJSON() writes every vertex as decimal text,
// which makes a model of millions of triangles hundreds of megabytes. Large meshes are
// written instead as quantized, reordered, deflated binary (base64), and decoded by the
// viewer before THREE.ObjectLoader reads the scene.
//
// The shape is kept: nothing is decimated or simplified. Positions are rounded to a grid
// no coarser than half a millimetre in the world, normals to about 0.03 degrees, UVs to
// 1/65536 of a texture. Vertices that become identical are shared and the triangles are
// put in spatial order, which only changes how the mesh is stored, not what it draws.

export const PACK_MIN_VERTICES = 128;
const NORMAL_BITS = 12;

const bytesToBase64 = bytes => {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(binary);
};
async function deflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// Whether a geometry can be packed: triangle meshes, including glTF interleaved views.
function storage(attribute) {
  return {array:attribute.isInterleavedBufferAttribute?attribute.data.array:attribute.array,
    stride:attribute.isInterleavedBufferAttribute?attribute.data.stride:attribute.itemSize,
    offset:attribute.isInterleavedBufferAttribute?attribute.offset:0};
}
export function packable(geometry) {
  if (!geometry?.isBufferGeometry || geometry.userData?.rtaMesh) return false;
  const position = geometry.attributes.position;
  if (!position || position.count < PACK_MIN_VERTICES || position.itemSize !== 3) return false;
  // Parametric helpers already serialize to a few parameters rather than vertex arrays.
  if (geometry.parameters && position.count < 5000) return false;
  if (geometry.index?.isInterleavedBufferAttribute) return false;
  if (Object.keys(geometry.morphAttributes || {}).length) return false;
  for (const a of [...Object.values(geometry.attributes), geometry.index].filter(Boolean)) {
    const {array,stride,offset}=storage(a);
    if(a.isFloat16BufferAttribute)return false;
    if (!array || !Number.isInteger(a.count) || stride<a.itemSize || offset<0 || (a.count-1)*stride+offset+a.itemSize>array.length) return false;
    if (a.isInstancedBufferAttribute || a.count !== (a === geometry.index ? a.count : position.count)) return false;
  }
  const n = geometry.index ? geometry.index.count : position.count;
  if (n < 3 || n % 3) return false;
  if (geometry.drawRange.start !== 0 || (Number.isFinite(geometry.drawRange.count) && geometry.drawRange.count < n)) return false;
  return true;
}

function quantizers(geometry, worldScale) {
  const out = [];
  for (const [name, attribute] of Object.entries(geometry.attributes)) {
    const {itemSize, normalized} = attribute, count = attribute.count;
    const {array,stride,offset}=storage(attribute);
    const type = array.constructor.name;
    if (!(array instanceof Float32Array || array instanceof Float64Array)) { out.push({name, itemSize, normalized, mode: 'int', type, components: itemSize, attribute}); continue; }
    if (name === 'normal' && itemSize === 3) { out.push({name, itemSize, normalized, mode: 'oct', bits: NORMAL_BITS, components: 2, attribute}); continue; }
    const min = new Array(itemSize).fill(Infinity), max = new Array(itemSize).fill(-Infinity);
    for (let i = 0; i < count; i++) for (let c = 0; c < itemSize; c++) {
      const v = array[i * stride + offset + c];
      if (v < min[c]) min[c] = v; if (v > max[c]) max[c] = v;
    }
    for (let c = 0; c < itemSize; c++) if (!Number.isFinite(min[c]) || !Number.isFinite(max[c])) return null;
    const range = Math.max(...max.map((v, c) => v - min[c]), 1e-9);
    let step;
    if (name === 'position') step = Math.min(range / 65536, .0005 / Math.max(1e-9, worldScale));
    else if (/^uv\d*$/.test(name)) step = 1 / 65536;
    else step = range / 65535;
    if (range / step > 2 ** 30) step = range / 2 ** 30;
    // A wide, almost-flat site needs far finer height precision than its X/Z span.
    // One shared step can flatten road/terrain separations and introduce z-fighting.
    const steps=name==='position'?max.map((v,c)=>Math.max((v-min[c])/2**30,Math.min(Math.max(v-min[c],1e-12)/65536,.0005/Math.max(1e-9,worldScale)))):undefined;
    out.push({name, itemSize, normalized, mode: 'q', step, steps, min, components: itemSize, attribute});
  }
  return out;
}

function octEncode(x, y, z, bits) {
  const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  let u = x / s, v = y / s;
  if (z < 0) { const ou = u; u = (1 - Math.abs(v)) * (ou >= 0 ? 1 : -1); v = (1 - Math.abs(ou)) * (v >= 0 ? 1 : -1); }
  const top = 2 ** bits - 1;
  return [Math.round((u * .5 + .5) * top), Math.round((v * .5 + .5) * top)];
}

// Encodes a THREE.BufferGeometry. worldScale is the largest scale of the meshes using it, so
// half a millimetre is measured in the world.
// remap: also return remap[i], the packed vertex of the geometry's vertex i (-1 for a vertex no
// triangle uses), for packDerived.
export async function packGeometry(geometry, worldScale = 1, {reorder=true, remap=false} = {}) {
  if (!packable(geometry)) return null;
  const position = geometry.attributes.position, vertexCount = position.count;
  const specs = quantizers(geometry, worldScale);
  if (!specs) return null;
  const width = specs.reduce((sum, s) => sum + s.components, 0);
  // Every vertex as one row of integers.
  const q = new Int32Array(vertexCount * width);
  let column = 0;
  for (const s of specs) {
    const {itemSize} = s.attribute;
    const {array,stride,offset}=storage(s.attribute);
    for (let i = 0; i < vertexCount; i++) {
      const row = i * width + column, at = i * stride + offset;
      if (s.mode === 'int') for (let c = 0; c < itemSize; c++) q[row + c] = array[at + c];
      else if (s.mode === 'oct') { const [u, v] = octEncode(array[at], array[at + 1], array[at + 2], s.bits); q[row] = u; q[row + 1] = v; }
      else for (let c = 0; c < itemSize; c++) q[row + c] = Math.round((array[at + c] - s.min[c]) / (s.steps?.[c]??s.step));
    }
    s.column = column; column += s.components;
  }
  // Share vertices whose integers are identical.
  let size = 1; while (size < vertexCount * 2) size <<= 1;
  const table = new Int32Array(size).fill(-1), weld = new Int32Array(vertexCount), first = [];
  for (let i = 0; i < vertexCount; i++) {
    let h = 2166136261;
    for (let c = 0; c < width; c++) { h ^= q[i * width + c]; h = Math.imul(h, 16777619); }
    let slot = (h >>> 0) & (size - 1);
    for (;;) {
      const j = table[slot];
      if (j < 0) { table[slot] = i; weld[i] = first.length; first.push(i); break; }
      let same = true;
      for (let c = 0; c < width; c++) if (q[j * width + c] !== q[i * width + c]) { same = false; break; }
      if (same) { weld[i] = weld[j]; break; }
      slot = (slot + 1) & (size - 1);
    }
  }
  const source = geometry.index ? geometry.index.array : null, n = source ? source.length : vertexCount, triangles = n / 3;
  const tri = new Uint32Array(n);
  for (let i = 0; i < n; i++) tri[i] = weld[source ? source[i] : i];
  // Triangles in spatial (Morton) order inside each material group.
  const pc = specs.find(s => s.name === 'position').column, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const i of first) for (let c = 0; c < 3; c++) { const v = q[i * width + pc + c]; if (v < lo[c]) lo[c] = v; if (v > hi[c]) hi[c] = v; }
  const spread = v => { v &= 1023; v = (v | (v << 16)) & 0x030000ff; v = (v | (v << 8)) & 0x0300f00f; v = (v | (v << 4)) & 0x030c30c3; return (v | (v << 2)) & 0x09249249; };
  const cell = c => 1023 / Math.max(1, hi[c] - lo[c]);
  const morton = t => {
    let code = 0;
    for (let c = 0; c < 3; c++) {
      let sum = 0; for (let k = 0; k < 3; k++) sum += q[first[tri[t * 3 + k]] * width + pc + c];
      code |= spread(Math.round((sum / 3 - lo[c]) * cell(c))) << c;
    }
    return code >>> 0;
  };
  const groups = geometry.groups.map(g => ({start: g.start, count: g.count, materialIndex: g.materialIndex}));
  const order = new Uint32Array(triangles);
  for (let t = 0; t < triangles; t++) order[t] = t;
  const ranges = groups.length ? groups.map(g => [g.start / 3, Math.min(triangles, (g.start + (Number.isFinite(g.count) ? g.count : n)) / 3)]) : [[0, triangles]];
  const sortable = ranges.every(([a, b]) => Number.isInteger(a) && Number.isInteger(b) && a <= b) && ranges.slice().sort((a, b) => a[0] - b[0]).every((r, i, all) => !i || all[i - 1][1] <= r[0]);
  if (reorder && sortable) for (const [a, b] of ranges) {
    if (b - a < 2 || b - a >= 2 ** 22) continue;
    const keys = new Float64Array(b - a);
    for (let t = a; t < b; t++) keys[t - a] = morton(t) * 4194304 + (t - a);
    keys.sort();
    for (let k = 0; k < keys.length; k++) order[a + k] = a + keys[k] % 4194304;
  }
  // Vertices numbered by first use, so most indices are "the next new vertex" or a recent one.
  const renumber = new Int32Array(first.length).fill(-1), sequence = [];
  const index = new Uint32Array(n);
  let next = 0;
  for (let k = 0; k < triangles; k++) for (let c = 0; c < 3; c++) {
    const v = tri[order[k] * 3 + c];
    if (renumber[v] < 0) { renumber[v] = next++; sequence.push(first[v]); }
    index[k * 3 + c] = renumber[v];
  }
  const vertices = next;
  // Streams: index codes, then each component's deltas along the vertex order, zigzagged.
  const streams = [];
  const codes = new Uint32Array(n);
  let seen = 0;
  for (let i = 0; i < n; i++) { const v = index[i]; if (v === seen) { codes[i] = 0; seen++; } else codes[i] = seen - v; }
  streams.push(codes);
  for (let c = 0; c < width; c++) {
    const s = new Uint32Array(vertices); let previous = 0;
    for (let i = 0; i < vertices; i++) { const v = q[sequence[i] * width + c], d = v - previous; previous = v; s[i] = (d << 1) ^ (d >> 31); }
    streams.push(s);
  }
  // Byte planes (all low bytes, then the next bytes...) leave long zero runs for deflate.
  const total = streams.reduce((sum, s) => sum + s.length * 4, 0), bytes = new Uint8Array(total);
  let at = 0;
  for (const s of streams) for (let b = 0; b < 4; b++) { const shift = b * 8; for (let i = 0; i < s.length; i++) bytes[at++] = (s[i] >>> shift) & 255; }
  const data = await deflate(bytes);
  let map = null;
  if (remap) { map = new Int32Array(vertexCount); for (let i = 0; i < vertexCount; i++) map[i] = renumber[weld[i]]; }
  return {
    ...(map ? {remap: map} : {}),
    v: 1, vertices, indices: n, groups,
    attributes: specs.map(({name, itemSize, normalized, mode, type, bits, step, steps, min}) => ({name, itemSize, normalized, mode,
      ...(mode === 'int' ? {type} : mode === 'oct' ? {bits} : {step, ...(steps?{steps}:{}), min})})),
    data: bytesToBase64(data)
  };
}

// A geometry made of another packed geometry's vertices (a baked copy of a mesh: phone-bake.js
// bakedGeometry) stored as that geometry's key, which of its vertices each vertex is (source),
// its own uv1 (the light map's UVs, quantized as packGeometry does) and its triangles in their own
// order. Copies of one mesh at different sizes then share the mesh once. Decoded, every vertex
// takes the base's values of all its attributes, so it is the geometry packGeometry would give.
export async function packDerived(base, geometry, source) {
  const uv1 = geometry.attributes.uv1, m = geometry.attributes.position?.count || 0;
  if (!uv1 || uv1.itemSize !== 2 || uv1.count !== m || source.length !== m) return null;
  const n = geometry.index ? geometry.index.count : m;
  if (n < 3 || n % 3) return null;
  const {array, stride, offset} = storage(uv1), min = [Infinity, Infinity], step = 1 / 65536;
  for (let i = 0; i < m; i++) for (let c = 0; c < 2; c++) { const v = array[i * stride + offset + c]; if (!Number.isFinite(v) || source[i] < 0) return null; if (v < min[c]) min[c] = v; }
  // vertices numbered by first use, so most indices are "the next new vertex" or a recent one
  const renumber = new Int32Array(m).fill(-1), sequence = [], codes = new Uint32Array(n);
  let next = 0;
  for (let k = 0; k < n; k++) {
    const v = geometry.index ? geometry.index.getX(k) : k;
    if (!(v >= 0 && v < m)) return null;
    if (renumber[v] < 0) { renumber[v] = next++; sequence.push(v); }
  }
  // index codes as packGeometry writes them: 0 for the next new vertex, else how far back
  let seen = 0;
  for (let k = 0; k < n; k++) { const v = renumber[geometry.index ? geometry.index.getX(k) : k]; if (v === seen) { codes[k] = 0; seen++; } else codes[k] = seen - v; }
  const vertices = next, streams = [codes];
  const column = get => { const s = new Uint32Array(vertices); let previous = 0; for (let i = 0; i < vertices; i++) { const v = get(sequence[i]), d = v - previous; previous = v; s[i] = (d << 1) ^ (d >> 31); } streams.push(s); };
  column(i => source[i]);
  for (let c = 0; c < 2; c++) column(i => Math.round((array[i * stride + offset + c] - min[c]) / step));
  const total = streams.reduce((sum, s) => sum + s.length * 4, 0), bytes = new Uint8Array(total);
  let at = 0;
  for (const s of streams) for (let b = 0; b < 4; b++) { const shift = b * 8; for (let i = 0; i < s.length; i++) bytes[at++] = (s[i] >>> shift) & 255; }
  return {v: 1, base, vertices, indices: n, groups: geometry.groups.map(g => ({start: g.start, count: g.count, materialIndex: g.materialIndex})),
    attributes: [{name: 'uv1', itemSize: 2, normalized: !!uv1.normalized, mode: 'q', step, min}], data: bytesToBase64(await deflate(bytes))};
}

// Swaps the packed geometries of an ObjectLoader JSON scene back to plain geometry data.
// Embedded verbatim in the HTML viewer: keep it self-contained.
// progress (optional) is told the share of the packed meshes decoded, 0 to 1. options.release:
// drop each packed mesh's text once decoded (it is removed from the scene at the end anyway).
export async function unpackMeshes(json, progress = null, options = {}) {
  const packed = json && json.rtaMeshes;
  if (!packed) return json;
  const decoded = new Map();
  const decode = async p => {
    // a geometry made of a shared mesh's vertices (packDerived): the base decoded once
    let base = null;
    if (p.base) {
      if (!decoded.has(p.base)) { if (!packed[p.base]) throw new Error('A packed mesh is missing from this scene.'); decoded.set(p.base, await decode(packed[p.base])); if (options && options.release) packed[p.base] = null; }
      base = decoded.get(p.base);
    }
    let raw;
    if (typeof Uint8Array.fromBase64 === 'function') raw = Uint8Array.fromBase64(p.data);
    else {const binary = atob(p.data);raw = new Uint8Array(binary.length);for (let i = 0; i < binary.length; i++) raw[i] = binary.charCodeAt(i);}
    const bytes = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    let at = 0;
    const stream = length => {
      const out = new Uint32Array(length);
      for (let b = 0; b < 4; b++) { const shift = b * 8; for (let i = 0; i < length; i++) out[i] |= bytes[at++] << shift; }
      return out;
    };
    const codes = stream(p.indices), big = p.vertices > 65535, index = big ? new Uint32Array(p.indices) : new Uint16Array(p.indices);
    let seen = 0;
    for (let i = 0; i < p.indices; i++) index[i] = codes[i] === 0 ? seen++ : seen - codes[i];
    const component = () => {
      const s = stream(p.vertices), out = new Int32Array(p.vertices); let previous = 0;
      for (let i = 0; i < p.vertices; i++) { previous += (s[i] >>> 1) ^ -(s[i] & 1); out[i] = previous; }
      return out;
    };
    const attributes = {};
    if (base) {
      const source = component(), n = p.vertices, count = base.attributes.position ? base.attributes.position.array.length / 3 : 0;
      for (let i = 0; i < n; i++) if (!(source[i] >= 0 && source[i] < count)) throw new Error('A packed mesh does not match its shared mesh.');
      for (const [name, a] of Object.entries(base.attributes)) {
        const k = a.itemSize, from = a.array, out = new from.constructor(n * k);
        for (let i = 0; i < n; i++) { const at = source[i] * k; for (let c = 0; c < k; c++) out[i * k + c] = from[at + c]; }
        attributes[name] = {itemSize: k, type: a.type, array: out, normalized: !!a.normalized};
      }
    }
    for (const a of p.attributes) {
      const n = p.vertices;
      if (a.mode === 'oct') {
        const u = component(), v = component(), out = new Float32Array(n * 3), top = 2 ** a.bits - 1;
        for (let i = 0; i < n; i++) {
          let x = u[i] / top * 2 - 1, y = v[i] / top * 2 - 1; const z = 1 - Math.abs(x) - Math.abs(y);
          if (z < 0) { const ox = x; x = (1 - Math.abs(y)) * (ox >= 0 ? 1 : -1); y = (1 - Math.abs(ox)) * (y >= 0 ? 1 : -1); }
          const l = Math.hypot(x, y, z) || 1; out[i * 3] = x / l; out[i * 3 + 1] = y / l; out[i * 3 + 2] = z / l;
        }
        attributes[a.name] = {itemSize: 3, type: 'Float32Array', array: out, normalized: false};
        continue;
      }
      const columns = []; for (let c = 0; c < a.itemSize; c++) columns.push(component());
      const Type = a.mode === 'int' ? ({Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array, Int32Array, Uint32Array})[a.type] : Float32Array;
      if (!Type) throw new Error('Unknown packed attribute type.');
      const out = new Type(n * a.itemSize);
      for (let i = 0; i < n; i++) for (let c = 0; c < a.itemSize; c++) out[i * a.itemSize + c] = a.mode === 'int' ? columns[c][i] : a.min[c] + columns[c][i] * (a.steps?.[c]??a.step);
      attributes[a.name] = {itemSize: a.itemSize, type: a.mode === 'int' ? a.type : 'Float32Array', array: out, normalized: !!a.normalized};
    }
    return {attributes, index: {type: big ? 'Uint32Array' : 'Uint16Array', array: index}, groups: p.groups || []};
  };
  const total = Object.keys(packed).length || 1;
  for (const g of json.geometries || []) {
    const key = g.userData && g.userData.rtaMesh;
    if (!key) continue;
    if (!decoded.has(key)) {
      if (!packed[key]) throw new Error('A packed mesh is missing from this scene.');
      decoded.set(key, await decode(packed[key]));if (options && options.release) packed[key] = null;
      if (progress && decoded.size % 8 === 0) progress(decoded.size / total);
    }
    g.data = decoded.get(key);
    delete g.userData.rtaMesh;
  }
  delete json.rtaMeshes;
  return json;
}
