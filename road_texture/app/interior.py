"""Interior setup of an imported scene: which objects can be switched on and off (lights), opened
(doors, cupboards), picked up and placed (movable) or sat and lain on (seats), with their keys and
settings. Objects are named by their scene layer ids (copy ids), or an object inside a layer by
the layer id and the names down to it (`<copy id>/<name>/<name>`); entries whose objects are gone are
kept (the runtime skips what it cannot find) so an undone delete brings them back."""
import math
import re

KINDS = ('lights', 'doors', 'movables', 'seats')
KEY = re.compile(r'(Key[A-Z]|Digit[0-9]|Numpad[0-9]|F[1-9]|F1[0-2]|Space|Enter|Tab|Backquote|Minus|Equal|BracketLeft|BracketRight|Semicolon|Quote|Comma|Period|Slash|Backslash|ShiftLeft|ShiftRight|ControlLeft|ControlRight|AltLeft|AltRight|ArrowUp|ArrowDown|ArrowLeft|ArrowRight|Mouse0|Mouse2)')
DEFAULT_KEYS = {'lights': 'KeyF', 'doors': 'KeyE', 'movables': 'KeyG', 'seats': 'KeyE', 'seat_left': 'KeyA', 'seat_right': 'KeyD', 'stand': 'Space'}
HEX = re.compile(r'#[0-9a-fA-F]{6}')
ID = re.compile(r'[A-Za-z0-9_-]{1,80}')
REF = re.compile(r'[A-Za-z0-9_-]{1,80}(/[^/\x00-\x1f]{1,120}){0,8}')   # a layer, or an object inside it by name


def _num(value, low, high, default):
    try:
        v = float(value)
    except (TypeError, ValueError):
        return default
    return default if not math.isfinite(v) else min(high, max(low, v))


def _key(value, default):
    v = str(value or '')
    return v if KEY.fullmatch(v) else default


def _colour(value, default):
    v = str(value or '')
    return v.lower() if HEX.fullmatch(v) else default


def _vec(value, size=3, limit=1e7):
    if not isinstance(value, (list, tuple)) or len(value) != size:
        return None
    out = [_num(v, -limit, limit, None) for v in value]
    return None if None in out else out


def _choice(value, options, default):
    return value if value in options else default


def _objects(value):
    if not isinstance(value, list):
        return []
    seen, out = set(), []
    for v in value[:500]:
        s = str(v)
        if len(s) <= 600 and REF.fullmatch(s) and s not in seen:
            seen.add(s)
            out.append(s)
    return out


def _base(raw, index, kind, default_name, keys):
    identity = str(raw.get('id') or '')
    return {
        'id': identity if ID.fullmatch(identity) else f'{kind}_{index + 1}',
        'name': str(raw.get('name') or default_name).strip()[:80] or default_name,
        'objects': _objects(raw.get('objects')),
        'key': _key(raw.get('key'), keys[kind]),
        'distance': _num(raw.get('distance'), 0.5, 15, 2.5),
        'enabled': raw.get('enabled', True) is not False,
    }


def _light(raw, i, keys):
    out = _base(raw, i, 'lights', f'Lights {i + 1}', keys)
    switch = raw.get('switch') if isinstance(raw.get('switch'), dict) else {}
    out.update({
        'on': bool(raw.get('on', False)),
        'control': _choice(raw.get('control'), ('key', 'switch'), 'key'),
        'source': _choice(raw.get('source'), ('each', 'one', 'glow'), 'each'),
        'colour': _colour(raw.get('colour'), '#ffd9a8'),
        'intensity': _num(raw.get('intensity'), 0, 400, 40),
        'range': _num(raw.get('range'), 0.5, 60, 8),
        'glow': _num(raw.get('glow'), 0, 20, 2),
        'shadows': bool(raw.get('shadows', False)),
        'switch': {
            'position': _vec(switch.get('position')),
            'normal': _vec(switch.get('normal'), limit=2) or [0, 0, 1],
            'colour': _colour(switch.get('colour'), '#f4f4f2'),
            'roughness': _num(switch.get('roughness'), 0, 1, 0.45),
            'chamfer': _num(switch.get('chamfer'), 0, 0.02, 0.006),
        },
    })
    return out


def _door(raw, i, keys):
    out = _base(raw, i, 'doors', f'Door {i + 1}', keys)
    out.update({
        'open': bool(raw.get('open', False)),
        'hinge': _choice(raw.get('hinge'), ('pivot', 'min-x', 'max-x', 'min-z', 'max-z', 'min-y', 'max-y'), 'pivot'),
        'axis': _choice(raw.get('axis'), ('x', 'y', 'z'), 'y'),
        'angle': _num(raw.get('angle'), -180, 180, 90),
        'seconds': _num(raw.get('seconds'), 0.1, 5, 0.8),
    })
    return out


def _movable(raw, i, keys):
    out = _base(raw, i, 'movables', f'Movable {i + 1}', keys)
    out.update({
        'hold': _num(raw.get('hold'), 0.4, 3, 1.1),
        'reach': _num(raw.get('reach'), 1, 8, 3),
        'slope': _num(raw.get('slope'), 0, 45, 20),
    })
    return out


def _seat(raw, i, keys):
    out = _base(raw, i, 'seats', f'Seat {i + 1}', keys)
    kind = _choice(raw.get('type'), ('chair', 'sofa', 'bed'), 'chair')
    out.update({
        'type': kind,
        'spots': 1 if kind == 'chair' else int(_num(raw.get('spots'), 1, 8, 2)),
        'front': _choice(raw.get('front'), ('auto', '+x', '-x', '+z', '-z'), 'auto'),
        'eye': _num(raw.get('eye'), 0.3, 1.4, 0.62 if kind == 'bed' else 0.72),
        'seconds': _num(raw.get('seconds'), 0.3, 4, 1.2),
        'left_key': _key(raw.get('left_key'), keys['seat_left']),
        'right_key': _key(raw.get('right_key'), keys['seat_right']),
        'stand_key': _key(raw.get('stand_key'), keys['stand']),
    })
    return out


def clean_interior(raw):
    """A saved interior setup from what the editor sends: known fields only, numbers in range."""
    raw = raw if isinstance(raw, dict) else {}
    keys = {k: _key((raw.get('keys') or {}).get(k) if isinstance(raw.get('keys'), dict) else None, v) for k, v in DEFAULT_KEYS.items()}
    make = {'lights': _light, 'doors': _door, 'movables': _movable, 'seats': _seat}
    out = {'version': 1, 'keys': keys, 'prompt': raw.get('prompt', True) is not False}
    for kind in KINDS:
        items = raw.get(kind) if isinstance(raw.get(kind), list) else []
        cleaned, ids = [], set()
        for i, item in enumerate(items[:400]):
            if not isinstance(item, dict):
                continue
            entry = make[kind](item, i, keys)
            while entry['id'] in ids:
                entry['id'] += '_'
            ids.add(entry['id'])
            cleaned.append(entry)
        out[kind] = cleaned
    return out
