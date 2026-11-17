// glTF spans end at the last element, not at the end of its unused trailing stride.
// Keep the original payload intact; padding below is only a loader-side allocation.
const COMPONENT_BYTES = {5120:1,5121:1,5122:2,5123:2,5125:4,5126:4};
const SHAPES = {SCALAR:[1,1],VEC2:[1,2],VEC3:[1,3],VEC4:[1,4],MAT2:[2,2],MAT3:[3,3],MAT4:[4,4]};
const integer = (value, minimum = 0) => Number.isSafeInteger(value) && value >= minimum;

export function accessorSpan(accessor, view, label = 'GLB accessor') {
  const bytes = COMPONENT_BYTES[accessor.componentType], shape = SHAPES[accessor.type];
  const offset = accessor.byteOffset ?? 0, count = accessor.count;
  if (!bytes || !shape || !integer(offset) || !integer(count, 1)) throw new Error(`${label} has an invalid type, count or byte offset.`);
  const [columns, rows] = shape;
  const columnBytes = columns > 1 ? Math.ceil(rows * bytes / 4) * 4 : rows * bytes;
  const itemBytes = (columns - 1) * columnBytes + rows * bytes;
  const packedStride = columns * columnBytes, stride = view.byteStride ?? packedStride;
  if (view.byteStride !== undefined && (!integer(stride,4) || stride > 252 || stride % 4)) throw new Error(`${label} has an invalid byte stride.`);
  if (!integer(stride, packedStride) || stride % bytes || offset % bytes) throw new Error(`${label} has an invalid byte stride or alignment.`);
  const end = offset + (count - 1) * stride + itemBytes;
  if (!integer(end) || end > view.byteLength) throw new Error(`${label} needs ${end} bytes, but its buffer view contains ${view.byteLength}. The model's geometry data is incomplete; re-export the model.`);
  // Three.js allocates a whole final stride for InterleavedBuffer, even if glTF omits it.
  const interleaved = view.byteStride !== undefined && stride !== rows * columns * bytes;
  return {end, allocation:interleaved ? Math.floor(offset / stride) * stride + count * stride : end};
}

export function bufferViewAccessors(json) {
  const ranges = new Map();
  const add = (index, accessor, label) => {
    if (!integer(index) || !json.bufferViews?.[index]) throw new Error(`${label} references a missing buffer view.`);
    if (!ranges.has(index)) ranges.set(index, []);
    ranges.get(index).push({accessor, label});
  };
  for (const [index, accessor] of (json.accessors || []).entries()) {
    const label = `GLB accessor ${index}`;
    if (accessor.bufferView !== undefined) add(accessor.bufferView, accessor, label);
    if (accessor.sparse) {
      const {count, indices, values} = accessor.sparse;
      if (!integer(count, 1) || count > accessor.count || !indices || !values) throw new Error(`${label} has invalid sparse data.`);
      add(indices.bufferView, {...indices,count,type:'SCALAR'}, `${label} sparse indices`);
      add(values.bufferView, {...values,count,type:accessor.type,componentType:accessor.componentType}, `${label} sparse values`);
    }
  }
  return ranges;
}

export function checkedBufferView(json, index, buffer, accessors = bufferViewAccessors(json)) {
  const view = json.bufferViews?.[index], offset = view?.byteOffset ?? 0;
  const limit = Math.min(buffer.byteLength, json.buffers?.[view?.buffer]?.byteLength ?? buffer.byteLength);
  if (!view || !integer(offset) || !integer(view.byteLength) || offset + view.byteLength > limit) throw new Error(`GLB buffer view ${index} extends beyond its binary buffer. The model's geometry data is incomplete; re-export the model.`);
  let length = view.byteLength;
  for (const {accessor,label} of accessors.get(index) || []) length = Math.max(length, accessorSpan(accessor, view, label).allocation);
  if (length === view.byteLength) return buffer.slice(offset, offset + length);
  const padded = new Uint8Array(length);
  padded.set(new Uint8Array(buffer, offset, view.byteLength));
  return padded.buffer;
}
