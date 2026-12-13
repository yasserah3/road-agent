"""The plugin's floors: what is in each floor and how far its bake has got.

Pure Python (no 3ds Max): the window and the 3ds Max side both use it, and it is tested outside
3ds Max. Objects are kept by their 3ds Max handle and name; the floors are saved in the .max file.
"""
import json
import math
import re
import time

GROUPS = ('objects', 'walls', 'interiors', 'movables')
GROUP_LABELS = {'objects': 'Objects', 'walls': 'Walls', 'interiors': 'Interiors', 'movables': 'Movable'}
# the group an object has in the .ert file (movables are interiors that can be picked up)
FILE_GROUP = {'objects': 'objects', 'walls': 'walls', 'interiors': 'interiors', 'movables': 'interiors'}
MAX_FLOORS = 200

# How long the renderer may work on one bake (one render of a chunk of objects): the passes and
# the minutes per render. Without a limit Corona keeps refining a bake for ever.
QUALITY = {
    'draft': {'label': 'Draft', 'passes': 4, 'minutes': 1.0, 'noise': 0.08},
    'good': {'label': 'Good', 'passes': 12, 'minutes': 3.0, 'noise': 0.04},
    'best': {'label': 'Best', 'passes': 40, 'minutes': 8.0, 'noise': 0.02},
}
CHUNK = 12                  # objects baked by one render (the renderer reads the scene once for them)
LAYER_SCALE = 0.5           # a lamp's light layer: half the side of the object's other maps

# Detail: texels per metre of surface, and the largest map side. Each object gets the power of two
# nearest its size at that density (an armchair a small map, a long wall a large one).
DETAIL = {
    'low': {'label': 'Low', 'per_metre': 32, 'largest': 512},
    'medium': {'label': 'Medium', 'per_metre': 64, 'largest': 1024},
    'high': {'label': 'High', 'per_metre': 128, 'largest': 2048},
}
SMALLEST = 64


def map_size(area_m2, detail='medium'):
    """The side of one object's maps: sqrt(surface) x density, to a power of two, 64 at least."""
    d = DETAIL.get(detail, DETAIL['medium'])
    side = math.sqrt(max(float(area_m2 or 0), 0.0)) * d['per_metre']
    if side <= SMALLEST:
        return SMALLEST
    size = 2 ** round(math.log2(side))
    return int(max(SMALLEST, min(d['largest'], size)))


def floor_name(number):
    return 'Ground floor' if number == 1 else 'Floor %02d' % number


class ObjectRef(object):
    __slots__ = ('handle', 'name')

    def __init__(self, handle, name):
        self.handle = int(handle)
        self.name = str(name)

    def to_json(self):
        return {'handle': self.handle, 'name': self.name}

    def __eq__(self, other):
        return isinstance(other, ObjectRef) and other.handle == self.handle

    def __hash__(self):
        return hash(self.handle)

    def __repr__(self):
        return 'ObjectRef(%d, %r)' % (self.handle, self.name)


class Floor(object):
    """state: 'empty' (no objects), 'ready', 'baking', 'baked', 'failed'."""

    def __init__(self, number, name=None):
        self.number = number
        self.name = name or floor_name(number)
        self.groups = {g: [] for g in GROUPS}
        self.ert_path = ''
        self.baked_at = 0.0
        self.message = ''
        self.progress = 0.0
        self.busy = False
        self.failed = False

    @property
    def count(self):
        return sum(len(v) for v in self.groups.values())

    @property
    def state(self):
        if self.busy:
            return 'baking'
        if self.failed:
            return 'failed'
        if self.ert_path:
            return 'baked'
        return 'ready' if self.count else 'empty'

    def objects(self):
        """(group, ref) of every object of the floor."""
        return [(g, r) for g in GROUPS for r in self.groups[g]]

    def add(self, group, refs, project=None):
        """Adds objects to a group. An object belongs to one place only: added here, it leaves any
        other group or floor. Returns how many were added."""
        added = 0
        for ref in refs:
            if project is not None:
                project.take(ref)
            else:
                for g in GROUPS:
                    if ref in self.groups[g]:
                        self.groups[g].remove(ref)
            self.groups[group].append(ref)
            added += 1
        if added:
            self.stale()
        return added

    def remove(self, group, ref):
        if ref in self.groups[group]:
            self.groups[group].remove(ref)
            self.stale()
            return True
        return False

    def stale(self):
        """The floor changed: its bake no longer matches it."""
        self.ert_path = ''
        self.baked_at = 0.0
        self.failed = False
        self.message = ''

    def to_json(self):
        return {'number': self.number, 'name': self.name, 'groups': {g: [r.to_json() for r in v] for g, v in self.groups.items()},
                'ert_path': self.ert_path, 'baked_at': self.baked_at}

    @classmethod
    def from_json(cls, data):
        f = cls(int(data.get('number', 1)), str(data.get('name') or '') or None)
        for g in GROUPS:
            f.groups[g] = [ObjectRef(o['handle'], o['name']) for o in (data.get('groups') or {}).get(g, []) if isinstance(o, dict) and 'handle' in o]
        f.ert_path = str(data.get('ert_path') or '')
        f.baked_at = float(data.get('baked_at') or 0)
        return f


class Project(object):
    """The floors of the open .max file, the ground floor first (the window shows them top first)."""

    def __init__(self, floors=None, maps=None, detail='medium', quality='good', background=True):
        self.floors = floors or [Floor(1)]
        self.maps = list(maps or ['light', 'ambient_occlusion'])   # a new project: the light in layers
        self.detail = detail if detail in DETAIL else 'medium'
        self.quality = quality if quality in QUALITY else 'good'
        self.background = bool(background)

    def floor(self, number):
        return next((f for f in self.floors if f.number == number), None)

    def take(self, ref):
        """Takes an object out of wherever it is (it is about to be added somewhere)."""
        for f in self.floors:
            for g in GROUPS:
                if ref in f.groups[g]:
                    f.groups[g].remove(ref)
                    f.stale()

    def where(self, ref):
        for f in self.floors:
            for g in GROUPS:
                if ref in f.groups[g]:
                    return f, g
        return None, None

    def set_count(self, count):
        """More floors are added on top; fewer take floors off the top. Returns the floors that
        would be taken off and still hold objects (the window asks before that)."""
        count = max(1, min(MAX_FLOORS, int(count)))
        doomed = [f for f in self.floors if f.number > count and f.count]
        return count, doomed

    def apply_count(self, count):
        count, _ = self.set_count(count)
        self.floors = [f for f in self.floors if f.number <= count]
        for n in range(len(self.floors) + 1, count + 1):
            self.floors.append(Floor(n))
        return count

    def prune(self, alive):
        """Forgets objects deleted from the scene. alive(ref) -> current name or None."""
        gone = 0
        for f in self.floors:
            for g in GROUPS:
                keep = []
                for r in f.groups[g]:
                    name = alive(r)
                    if name is None:
                        gone += 1
                        continue
                    r.name = name
                    keep.append(r)
                f.groups[g] = keep
        return gone

    def to_json(self):
        return json.dumps({'version': 1, 'floors': [f.to_json() for f in self.floors], 'maps': self.maps, 'detail': self.detail,
                           'quality': self.quality, 'background': self.background, 'saved': time.time()})

    @classmethod
    def from_json(cls, text):
        try:
            data = json.loads(text)
        except (TypeError, ValueError):
            return cls()
        floors = [Floor.from_json(f) for f in data.get('floors') or [] if isinstance(f, dict)]
        floors.sort(key=lambda f: f.number)
        for i, f in enumerate(floors):
            f.number = i + 1
        return cls(floors or None, data.get('maps'), data.get('detail', 'medium'), data.get('quality', 'good'), data.get('background', True))


def duplicate_names(project):
    """Names used by more than one object of the same floor (Road Agent finds objects by name)."""
    out = {}
    for f in project.floors:
        seen = {}
        for _, r in f.objects():
            seen[r.name] = seen.get(r.name, 0) + 1
        dups = sorted(n for n, c in seen.items() if c > 1)
        if dups:
            out[f.number] = dups
    return out


# ------------------------------------------------------------ units, lamps and the bake plan
# Pure Python: max_host.py reads the scene into these plain records, so the rules are tested
# outside 3ds Max.

def find_units(objects):
    """objects: [{'handle', 'name', 'groups': [(group handle, group name), ...] outer to inner}].
    The floor group is the deepest group that holds (nearly) all the floor's objects (in a building
    group holding every floor, the floor's own group); each group right inside it is a unit. -> (floor group (handle, name) or None, [{'id', 'name', 'handle'}],
    {object handle: unit id or None (the floor's own, shared by its units)})."""
    count, named = {}, {}
    for o in objects:
        for depth, g in enumerate(o.get('groups') or []):
            count[(depth, g[0])] = count.get((depth, g[0]), 0) + 1
            named[g[0]] = g
    need = max(1, int(math.ceil(0.9 * len(objects))))
    floor = None
    for (depth, handle), n in sorted(count.items(), key=lambda kv: (-kv[0][0], -kv[1])):
        if n >= need:
            floor = (depth, named[handle])
            break
    units, unit_of, by_handle = [], {}, {}
    for o in objects:
        chain = o.get('groups') or []
        unit = None
        if floor is not None:
            depth, g = floor
            if len(chain) > depth + 1 and chain[depth][0] == g[0]:
                head = chain[depth + 1]
                if head[0] not in by_handle:
                    by_handle[head[0]] = {'id': 'u%d' % (len(units) + 1), 'name': str(head[1]), 'handle': head[0]}
                    units.append(by_handle[head[0]])
                unit = by_handle[head[0]]['id']
        unit_of[o['handle']] = unit
    return (floor[1] if floor else None), units, unit_of


_LIGHT_WORDS = {'light', 'lights', 'vraylight', 'coronalight', 'omni', 'spot', 'photometric', 'target', 'free', 'lt', 'ies', 'fill'}


def name_key(name, light=False):
    """A name for comparing a light's name with an object's: its words in lower case without their
    numbers, joined; a light's name also without the words lights are named with (VRayLight, Omni...)."""
    words = [re.sub(r'\d+$', '', w) for w in re.split(r'[^a-z0-9]+', str(name).lower())]
    return ''.join(w for w in words if w and not (light and w in _LIGHT_WORDS))


def link_lights(lights, objects, unit_of, floor_group=None, unit_heads=(), group_members=None):
    """Which lamp each light belongs to.
    lights: [{'handle', 'name', 'on', 'parents': [handles, nearest first], 'groups': [(handle, name), outer to inner]}]
    objects: {handle: name} of the floor's objects; unit_of: {object handle: unit id};
    group_members: {group handle: [handles of the objects in it, at any depth]}.
    A light belongs to a lamp when it is a child of one of the floor's objects, in a small group
    (not the floor or a unit) with some of them, or named after one of them.
    -> (lamps [{'id', 'name', 'unit', 'objects': [handles], 'lights': [handles], 'on', 'how'}], unlinked lights)."""
    lamps, by_key, loose = [], {}, []
    skip = set(unit_heads) | ({floor_group[0]} if floor_group else set())
    group_members = group_members or {}
    keys = sorted(((name_key(n), h) for h, n in objects.items()), key=lambda kv: -len(kv[0]))
    for light in lights:
        found, how = None, ''
        for p in light.get('parents') or []:
            if p in objects:
                found, how = ('object', p), 'child'
                break
        if found is None:
            for g in reversed(light.get('groups') or []):
                if g[0] in skip:
                    break
                inside = [h for h in group_members.get(g[0], []) if h in objects]
                if inside:
                    found, how = ('group', g[0], g[1], inside), 'group'
                    break
        if found is None:
            k = name_key(light['name'], True)
            if len(k) >= 3:
                for ok, h in keys:
                    if len(ok) >= 3 and (k.startswith(ok) or ok.startswith(k)):
                        found, how = ('object', h), 'name'
                        break
        if found is None:
            loose.append(light)
            continue
        key = found[1]
        lamp = by_key.get(key)
        if lamp is None:
            handles = [found[1]] if found[0] == 'object' else list(found[3])
            name = objects[found[1]] if found[0] == 'object' else found[2]
            units = [unit_of.get(h) for h in handles]
            lamp = {'id': 'L%d' % (len(lamps) + 1), 'name': str(name), 'unit': max(set(units), key=units.count) if units else None,
                    'objects': handles, 'lights': [], 'on': False, 'how': how}
            by_key[key] = lamp
            lamps.append(lamp)
        lamp['lights'].append(light['handle'])
        lamp['on'] = lamp['on'] or bool(light.get('on'))
    return lamps, loose


def overlaps(a, b, margin=0.1):
    """Two boxes [[x, y, z], [x, y, z]] touch (with a margin)."""
    return all(a[0][k] - margin <= b[1][k] and b[0][k] - margin <= a[1][k] for k in range(3))


def lamp_reach(lamp, items, unit_boxes):
    """The objects a lamp's light is baked on: its unit's objects and the floor's own objects that
    stand in that unit (a wall shared by two flats); a lamp of the floor itself lights the floor's
    own objects. items: [{'handle', 'unit', 'bounds'}]."""
    unit = lamp.get('unit')
    if unit is None:
        return [i['handle'] for i in items if i.get('unit') is None]
    box = unit_boxes.get(unit)
    return [i['handle'] for i in items if i.get('unit') == unit or (i.get('unit') is None and box and i.get('bounds') and overlaps(i['bounds'], box))]


def plan(items, lamps, unit_boxes, chunk=CHUNK):
    """The renders of a floor, in order. Each step bakes a chunk of objects with one light setup:
      ('base', unit, movables shown, [handles])   every chosen map; the lamps' lights off;
      ('lamp', lamp id, movables shown, [handles]) the light of that lamp alone;
      ('card', None, True, [handle])               a movable's contact shadow.
    The room is baked with the movable objects hidden (no shadow of them stays behind when they
    are moved); the movables are baked with everything shown. Each step has a key: a finished step
    is not baked again when a stopped or crashed bake goes on."""
    steps = []

    def add(kind, ident, shown, handles):
        for i in range(0, len(handles), chunk):
            part = handles[i:i + chunk]
            steps.append({'key': '%s-%s-%s-%d' % (kind, ident, 'm' if shown else 'r', i // chunk), 'kind': kind, 'id': ident, 'movables': shown, 'objects': part})
    units = []
    for i in items:
        if i.get('unit') not in units:
            units.append(i.get('unit'))
    for u in units:
        here = [i for i in items if i.get('unit') == u]
        add('base', u or 'floor', False, [i['handle'] for i in here if not i.get('movable')])
        add('base', u or 'floor', True, [i['handle'] for i in here if i.get('movable')])
    movable = {i['handle'] for i in items if i.get('movable')}
    for lamp in lamps:
        reach = lamp_reach(lamp, items, unit_boxes)
        add('lamp', lamp['id'], False, [h for h in reach if h not in movable])
        add('lamp', lamp['id'], True, [h for h in reach if h in movable])
    for h in sorted(movable):
        steps.append({'key': 'card-%d' % h, 'kind': 'card', 'id': None, 'movables': True, 'objects': [h]})
    return steps


def layer_size(size):
    return max(SMALLEST, int(size * LAYER_SCALE))
