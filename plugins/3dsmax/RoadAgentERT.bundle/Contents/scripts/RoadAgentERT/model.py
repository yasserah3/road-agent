"""The plugin's floors: what is in each floor and how far its bake has got.

Pure Python (no 3ds Max): the window and the 3ds Max side both use it, and it is tested outside
3ds Max. Objects are kept by their 3ds Max handle and name; the floors are saved in the .max file.
"""
import json
import math
import time

GROUPS = ('objects', 'walls', 'interiors')
GROUP_LABELS = {'objects': 'Objects', 'walls': 'Walls', 'interiors': 'Interiors'}
MAX_FLOORS = 200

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

    def __init__(self, floors=None, maps=None, detail='medium'):
        self.floors = floors or [Floor(1)]
        self.maps = list(maps or ['lighting'])
        self.detail = detail if detail in DETAIL else 'medium'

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
        return json.dumps({'version': 1, 'floors': [f.to_json() for f in self.floors], 'maps': self.maps, 'detail': self.detail, 'saved': time.time()})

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
        return cls(floors or None, data.get('maps'), data.get('detail', 'medium'))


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
