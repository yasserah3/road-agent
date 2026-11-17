"""Read/write bounded compressed scene records, shared with ui/web-state.js."""
import base64
import gzip
import io
import json
import re
import zlib

ENCODING = 'gzip-json-records-v1'
PAYLOAD_PATTERN = re.compile(r'<script\b[^>]*\bid=["\']road-payload-(\d+)["\'][^>]*>(.*?)</script\s*>', re.I | re.S)


def unpack(header, html):
    storage = header.get('storage', {})
    if storage.get('encoding') != ENCODING or type(storage.get('parts')) is not int or storage['parts'] < 1:
        raise ValueError('Unsupported HTML scene payload.')
    matches = list(PAYLOAD_PATTERN.finditer(html))
    if len(matches) != storage['parts'] or [int(m[1]) for m in matches] != list(range(len(matches))):
        raise ValueError('The HTML scene is incomplete: a payload part is missing.')

    class Pieces(io.RawIOBase):
        def __init__(self):
            self.parts = iter(matches);self.current = b''
        def readable(self):return True
        def readinto(self, target):
            if not self.current:
                match = next(self.parts, None)
                if match is None:return 0
                self.current = base64.b64decode(match[2].strip(), validate=True)
            size = min(len(target), len(self.current))
            target[:size] = self.current[:size];self.current = self.current[size:]
            return size

    root, text, count = None, None, 0
    def get(path):
        value = root
        for key in path:
            value = value[key]
        return value
    def put(path, value):
        nonlocal root
        if not path:root = value;return
        parent = get(path[:-1]);key = path[-1]
        if isinstance(parent, list) and key == len(parent):parent.append(value)
        else:parent[key] = value
    try:
        with gzip.GzipFile(fileobj=io.BufferedReader(Pieces())) as raw, io.TextIOWrapper(raw, encoding='utf-8') as stream:
            while line := stream.readline(1048577):
                if len(line) > 1048576 or not line.endswith('\n'):raise ValueError('Invalid scene payload record size.')
                record = json.loads(line);kind = record[0];path = record[1] if len(record) > 1 else None
                count += 1
                if kind == 'v':put(path, record[2])
                elif kind == 'o':put(path, {})
                elif kind == 'a':put(path, [])
                elif kind == 'p':get(path).extend(record[2])
                elif kind == 'r':put(path, get(record[2]))
                elif kind == 's':
                    if text is not None:raise ValueError('Invalid scene text.')
                    text = (path, [])
                elif kind == 'c':text[1].append(path)
                elif kind == 'e':
                    # JS chunks use UTF-16 offsets and can split an emoji's surrogate pair.
                    joined=''.join(text[1]).encode('utf-16-le','surrogatepass').decode('utf-16-le','surrogatepass')
                    put(text[0],joined);text = None
                else:raise ValueError('Invalid scene payload record.')
        if text is not None or not count or not isinstance(root, dict) or root.get('format') != header.get('format'):
            raise ValueError('Incomplete HTML scene payload.')
        return root
    except (OSError, EOFError, KeyError, IndexError, TypeError, UnicodeError, zlib.error) as error:
        raise ValueError('The HTML scene payload is incomplete or invalid.') from error


def _small(value, budget):
    budget[0] -= 32
    if isinstance(value, str):budget[0] -= len(value) * 6
    elif isinstance(value, dict):
        for key, item in value.items():
            budget[0] -= len(key) * 6 + 4
            if budget[0] < 0 or not _small(item, budget):return False
    elif isinstance(value, list):
        for item in value:
            if not _small(item, budget):return False
    return budget[0] >= 0


def pack(state):
    """Toolkit saves keep the safe on-disk format of a compressed HTML export."""
    strings = {}
    def walk(value, path):
        if isinstance(value, str) and len(value) > 4096:
            if value in strings:yield ['r', path, strings[value]];return
            strings[value] = path
        if _small(value, [65536]):yield ['v', path, value];return
        if isinstance(value, str):
            yield ['s', path]
            for start in range(0, len(value), 4096):yield ['c', value[start:start + 4096]]
            yield ['e'];return
        if isinstance(value, list):
            yield ['a', path];index = 0
            while index < len(value):
                group = []
                while index < len(value) and len(group) < 512:
                    item = value[index]
                    if isinstance(item, (dict, list)) or isinstance(item, str) and len(item) >= 64:break
                    group.append(item);index += 1
                if group:yield ['p', path, group]
                else:yield from walk(value[index], path + [index]);index += 1
        elif isinstance(value, dict):
            yield ['o', path]
            for key, item in value.items():yield from walk(item, path + [key])
        else:raise ValueError('Unsupported scene value.')
    compressed = io.BytesIO()
    with gzip.GzipFile(fileobj=compressed, mode='wb', mtime=0) as stream:
        for record in walk(state, []):stream.write((json.dumps(record, separators=(',', ':')) + '\n').encode())
    raw = compressed.getvalue();blocks = []
    for start in range(0, len(raw), 32768):
        blocks.append(f'<script id="road-payload-{len(blocks)}" type="application/octet-stream">' + base64.b64encode(raw[start:start + 32768]).decode() + '</script>\n')
    header = {key:state[key] for key in ('format', 'version', 'units', 'up') if key in state}
    header.update(scene={'object':{'children':[]}}, storage={'encoding':ENCODING, 'parts':len(blocks)})
    return json.dumps(header, separators=(',', ':')), ''.join(blocks)


def fingerprint(header, html):
    import hashlib
    digest = hashlib.sha1(header.encode())
    for match in PAYLOAD_PATTERN.finditer(html):digest.update(match[2].encode())
    return digest.hexdigest()
