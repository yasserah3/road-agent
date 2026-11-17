"""GLB container and accessor bounds checks without copying or decoding vertex arrays."""
import json
import struct

COMPONENT_BYTES = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}
SHAPES = {'SCALAR': (1, 1), 'VEC2': (1, 2), 'VEC3': (1, 3), 'VEC4': (1, 4),
          'MAT2': (2, 2), 'MAT3': (3, 3), 'MAT4': (4, 4)}


def integer(value, minimum=0):
    return type(value) is int and value >= minimum


def read_glb(raw):
    if len(raw) < 20:
        raise ValueError('Incomplete GLB header. Re-export the model.')
    magic, version, length = struct.unpack_from('<III', raw)
    if magic != 0x46546C67 or version != 2:
        raise ValueError('Choose a glTF 2.0 binary (.glb) model.')
    if length != len(raw):
        detail = 'truncated' if len(raw) < length else 'has trailing data'
        raise ValueError(f'The GLB file length does not match its header ({detail}): the header declares {length:,} bytes, but {len(raw):,} bytes were received. Check that the upload and FBX conversion completed; the original file is preserved.')
    offset, document, binary = 12, None, None
    while offset < length:
        if offset + 8 > length:
            raise ValueError('Incomplete GLB chunk header. Re-export the model.')
        size, kind = struct.unpack_from('<II', raw, offset)
        start, end = offset + 8, offset + 8 + size
        if size % 4 or end > length:
            raise ValueError('Incomplete or unaligned GLB chunk. Re-export the model.')
        if offset == 12 and kind != 0x4E4F534A:
            raise ValueError('The first GLB chunk must contain the scene JSON.')
        if kind == 0x4E4F534A:
            if document is not None:
                raise ValueError('The GLB has more than one JSON chunk.')
            try:
                document = json.loads(raw[start:end])
            except (ValueError, UnicodeError) as error:
                raise ValueError('The GLB scene JSON is invalid.') from error
            if not isinstance(document, dict):
                raise ValueError('The GLB scene JSON must be an object.')
        elif kind == 0x004E4942:
            if binary is not None:
                raise ValueError('The GLB has more than one binary chunk.')
            binary = raw[start:end]
        # Unknown chunks are legal; skip them instead of mistaking them for BIN.
        offset = end
    binary = binary if binary is not None else b''
    buffers = document.get('buffers', [])
    if any('uri' in buffer for buffer in buffers) or len(buffers) > 1:
        raise ValueError('Embed the GLB buffers before import.')
    if buffers:
        required = buffers[0].get('byteLength')
        if not integer(required) or required > len(binary):
            raise ValueError('The GLB binary buffer is shorter than declared. Re-export the complete model.')
    return document, binary


def validate_buffers(document, binary):
    """Check byte spans before declaring an import ready; do not allocate by accessor count."""
    views = document.get('bufferViews', [])
    buffers = document.get('buffers', [])
    for index, view in enumerate(views):
        offset, size = view.get('byteOffset', 0), view.get('byteLength')
        if view.get('buffer') != 0 or not buffers:
            raise ValueError(f'GLB buffer view {index} references a missing binary buffer.')
        if not integer(offset) or not integer(size) or offset + size > min(len(binary), buffers[0]['byteLength']):
            raise ValueError(f'GLB buffer view {index} extends beyond its binary buffer. Re-export the complete model.')
        stride = view.get('byteStride')
        if stride is not None and (not integer(stride, 4) or stride > 252 or stride % 4):
            raise ValueError(f'GLB buffer view {index} has an invalid byte stride.')

    def span(view_index, accessor, label, strided=True):
        if not integer(view_index) or view_index >= len(views):
            raise ValueError(f'{label} references a missing buffer view.')
        view = views[view_index]
        component = COMPONENT_BYTES.get(accessor.get('componentType'))
        shape = SHAPES.get(accessor.get('type'))
        offset, count = accessor.get('byteOffset', 0), accessor.get('count')
        if not component or not shape or not integer(offset) or not integer(count, 1):
            raise ValueError(f'{label} has an invalid type, count or byte offset.')
        columns, rows = shape
        column_size = ((rows * component + 3) // 4) * 4 if columns > 1 else rows * component
        element_size = (columns - 1) * column_size + rows * component
        packed_stride = columns * column_size
        stride = view.get('byteStride', packed_stride) if strided else packed_stride
        if stride < packed_stride or stride % component or offset % component:
            raise ValueError(f'{label} has an invalid byte stride or alignment.')
        end = offset + (count - 1) * stride + element_size
        if end > view['byteLength']:
            raise ValueError(f'{label} needs {end} bytes, but buffer view {view_index} contains '
                             f"{view['byteLength']}. The model's geometry data is incomplete; re-export the model.")

    for index, accessor in enumerate(document.get('accessors', [])):
        label = f'GLB accessor {index}'
        if 'bufferView' in accessor:
            span(accessor['bufferView'], accessor, label)
        sparse = accessor.get('sparse')
        if sparse:
            count = sparse.get('count')
            if not integer(count, 1) or not integer(accessor.get('count'), count):
                raise ValueError(f'{label} has invalid sparse data.')
            indices, values = sparse.get('indices', {}), sparse.get('values', {})
            if indices.get('componentType') not in (5121, 5123, 5125):
                raise ValueError(f'{label} has an invalid sparse index type.')
            span(indices.get('bufferView'), {**indices, 'count': count, 'type': 'SCALAR'}, label + ' sparse indices', False)
            span(values.get('bufferView'), {**values, 'count': count, 'type': accessor.get('type'),
                                          'componentType': accessor.get('componentType')}, label + ' sparse values', False)
