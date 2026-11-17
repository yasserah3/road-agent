"""Versioned building design data. No render meshes or editor state live here."""

from copy import deepcopy
import math
import uuid
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, ValidationError, model_validator

SCHEMA_VERSION = 2
EntityId = Annotated[str, StringConstraints(pattern=r"^[a-zA-Z][a-zA-Z0-9_-]{2,63}$")]
BuildingId = Annotated[str, StringConstraints(pattern=r"^[0-9a-f]{12}$")]
Coordinate = Annotated[float, Field(strict=True, ge=-5000, le=5000, allow_inf_nan=False)]
Size = Annotated[float, Field(strict=True, ge=0.5, le=2000, allow_inf_nan=False)]
Height = Annotated[float, Field(strict=True, ge=0.1, le=100, allow_inf_nan=False)]
MaterialId = Annotated[str, StringConstraints(min_length=1, max_length=128)]


def new_id(prefix):
    return f"{prefix}_{uuid.uuid4().hex}"


def legacy_id(building_id, path, prefix):
    return f"{prefix}_{uuid.uuid5(uuid.NAMESPACE_URL, 'rta:' + building_id + ':' + path).hex}"


class Record(BaseModel):
    model_config = ConfigDict(extra="forbid", validate_default=True)


class Axes(Record):
    up: Literal["Y"] = "Y"
    front: Literal["-Z"] = "-Z"


class Defaults(Record):
    wall_asset_id: Annotated[str, StringConstraints(pattern=r'^[A-Za-z0-9_-]{1,100}$')] | None = None
    wall_thickness_m: Annotated[float, Field(strict=True, ge=0.02, le=5, allow_inf_nan=False)] = 0.2
    slab_thickness_m: Annotated[float, Field(strict=True, ge=0.02, le=5, allow_inf_nan=False)] = 0.2


class Rect(Record):
    x: Coordinate
    z: Coordinate
    w: Size
    l: Size


class Footprint(Record):
    id: EntityId
    kind: Literal["rectangle"] = "rectangle"
    rect: Rect


class Point(Record):
    x: Coordinate
    z: Coordinate


class WallMaterials(Record):
    left: MaterialId | None = None
    right: MaterialId | None = None


class Wall(Record):
    kit_asset_id: Annotated[str, StringConstraints(pattern=r'^[A-Za-z0-9_-]{1,100}$')] | None = None
    id: EntityId
    start: Point
    end: Point
    thickness_m: Annotated[float, Field(strict=True, ge=0.02, le=5, allow_inf_nan=False)] = 0.2
    height_m: Height | None = None  # None inherits the storey's height.
    materials: WallMaterials = Field(default_factory=WallMaterials)

    @model_validator(mode="after")
    def nonzero(self):
        if math.hypot(self.end.x - self.start.x, self.end.z - self.start.z) < 0.001:
            raise ValueError("wall endpoints must be distinct")
        return self


class BoundaryEdge(Record):
    wall_id: EntityId
    reversed: bool = False


class RoomMaterials(Record):
    floor: MaterialId | None = None
    ceiling: MaterialId | None = None


class Room(Record):
    id: EntityId
    name: Annotated[str, StringConstraints(min_length=1, max_length=80)] = "Room"
    boundary: Annotated[list[BoundaryEdge], Field(min_length=3, max_length=2000)]
    materials: RoomMaterials = Field(default_factory=RoomMaterials)
    style_id: MaterialId | None = None


class Opening(Record):
    id: EntityId
    wall_id: EntityId
    kind: Literal["door", "window"] = "door"
    offset_m: Annotated[float, Field(strict=True, ge=0, le=10000, allow_inf_nan=False)] = 0.0
    width_m: Size = 1.0
    height_m: Height = 2.1
    sill_m: Annotated[float, Field(strict=True, ge=0, le=100, allow_inf_nan=False)] = 0.0
    facing: Literal["left", "right"] = "left"
    asset_id: MaterialId | None = None


class Feature(Record):
    id: EntityId
    name: Annotated[str, StringConstraints(min_length=1,max_length=80)] = 'Addition'
    kind: Literal['column','wall-column','cladding','balcony']
    wall_id: EntityId | None = None
    x: Coordinate = 0.0
    z: Coordinate = 0.0
    offset_m: Annotated[float, Field(strict=True,ge=0,le=10000,allow_inf_nan=False)] = 0.5
    width_m: Annotated[float, Field(strict=True,ge=.1,le=200,allow_inf_nan=False)] = .4
    depth_m: Annotated[float, Field(strict=True,ge=.1,le=10,allow_inf_nan=False)] = .4
    height_m: Height | None = None
    thickness_m: Annotated[float, Field(strict=True,ge=.01,le=.5,allow_inf_nan=False)] = .06
    material_id: MaterialId | None = 'sandstone'
    balcony_type: Literal['interior','exterior'] | None = None
    balcony_room_id: EntityId | None = None
    balcony_parent_id: EntityId | None = None
    base_m: Annotated[float, Field(strict=True,ge=0,le=100,allow_inf_nan=False)] | None = None
    railing: bool = True
    own_height: bool = False
    railing_height_m: Annotated[float, Field(strict=True,ge=.4,le=2,allow_inf_nan=False)] = 1.1
    railing_material_id: MaterialId | None = 'charcoal'


class Roof(Record):
    type: Literal['flat','gable','hip','shed'] = 'gable'
    pitch_deg: Annotated[float, Field(strict=True,ge=0,le=75,allow_inf_nan=False)] = 30
    eave_height_m: Annotated[float, Field(strict=True,ge=.1,le=10,allow_inf_nan=False)] = .2
    axis: Literal['x','z'] = 'x'
    reverse: bool = False
    overhang_m: Annotated[float, Field(strict=True,ge=0,le=3,allow_inf_nan=False)] = .25
    material_id: MaterialId | None = 'slate'


class StairRailing(Record):
    style: Literal['none','pickets','horizontal','panel'] = 'pickets'
    sides: Literal['both','left','right'] = 'both'
    height_m: Annotated[float, Field(strict=True,ge=.4,le=2,allow_inf_nan=False)] = 1.0
    material_id: MaterialId | None = 'charcoal'
    infill_material_id: MaterialId | None = 'charcoal'


class Stair(Record):
    railing: StairRailing | None = None
    opening_railing: StairRailing | None = None
    id: EntityId
    name: Annotated[str, StringConstraints(min_length=1,max_length=80)] = 'Stairs'
    type: Literal['straight','l','u','spiral'] = 'straight'
    spiral_radius_m: Annotated[float, Field(strict=True,ge=.75,le=5,allow_inf_nan=False)] | None = None
    x: Coordinate = 0.0
    z: Coordinate = 0.0
    width_m: Annotated[float, Field(strict=True,ge=.5,le=5,allow_inf_nan=False)] = 1.0
    run_m: Annotated[float, Field(strict=True,ge=.5,le=30,allow_inf_nan=False)] = 3.6
    landing_m: Annotated[float, Field(strict=True,ge=.5,le=5,allow_inf_nan=False)] = 1.0
    gap_m: Annotated[float, Field(strict=True,ge=0,le=3,allow_inf_nan=False)] = .15
    steps: Annotated[int, Field(strict=True,ge=4,le=128)] = 18
    rotation_deg: Annotated[int, Field(strict=True,json_schema_extra={'enum':[0,90,180,270]})] = 0
    turn: Literal['left','right'] = 'right'
    material_id: MaterialId | None = 'oak'


class WorkshopItem(Record):
    id: EntityId
    name: Annotated[str, StringConstraints(min_length=1,max_length=100)] = 'Part'
    kind: Literal['wall','slab','column','part','sports','assembly']
    asset_id: Annotated[str, StringConstraints(pattern=r'^[A-Za-z0-9_-]{1,100}$')] | None = None
    assembly_id: Annotated[str, StringConstraints(pattern=r'^[A-Za-z0-9_-]{1,100}$')] | None = None
    host_id: EntityId | None = None
    parent_id: EntityId | None = None
    operation: Literal['add','subtract'] = 'add'
    points: Annotated[list[Point], Field(max_length=8)] = Field(default_factory=list)
    x: Coordinate = 0.0
    y: Coordinate = 0.0
    z: Coordinate = 0.0
    scale: Annotated[list[Annotated[float,Field(strict=True,gt=0,le=100,allow_inf_nan=False)]],Field(min_length=3,max_length=3)] = Field(default_factory=lambda:[1.0,1.0,1.0])
    rotation_deg: Annotated[float,Field(strict=True,ge=-3600,le=3600,allow_inf_nan=False)] = 0.0
    height_m: Height | None = None
    thickness_m: Annotated[float,Field(strict=True,ge=.02,le=5,allow_inf_nan=False)] = .25
    width_m: Annotated[float,Field(strict=True,ge=.1,le=200,allow_inf_nan=False)] = 10.0
    depth_m: Annotated[float,Field(strict=True,ge=.1,le=200,allow_inf_nan=False)] = 20.0
    deform: Annotated[list[Point],Field(min_length=4,max_length=4)] | None = None
    sport: Literal['basketball','football','pool'] = 'basketball'


class GeneratorCore(Record):
    x0: Annotated[float, Field(strict=False, ge=-5000, le=5000, allow_inf_nan=False)]
    x1: Annotated[float, Field(strict=False, ge=-5000, le=5000, allow_inf_nan=False)]


class Generator(Record):
    """How an apartment-preset storey was laid out, so it can be laid out again."""
    kind: Literal['ground', 'apartments', 'roof']
    seed: Annotated[int, Field(strict=True, ge=0, le=2**32)]
    outline: Annotated[list[Annotated[list[Annotated[float, Field(ge=-5000, le=5000, allow_inf_nan=False)]], Field(min_length=2, max_length=2)]], Field(min_length=4, max_length=128)]
    core: GeneratorCore | None = None


class Storey(Record):
    free_build: bool = False
    generator: Generator | None = None
    id: EntityId
    kind: Literal["floor", "roof"] = "floor"
    height_m: Height = 3.0
    footprint: Footprint | None = None
    walls: Annotated[list[Wall], Field(max_length=2000)] = Field(default_factory=list)
    rooms: Annotated[list[Room], Field(max_length=1000)] = Field(default_factory=list)
    openings: Annotated[list[Opening], Field(max_length=1000)] = Field(default_factory=list)
    stairs: Annotated[list[Stair], Field(max_length=32)] | None = None
    roof: Roof | None = None
    features: Annotated[list[Feature], Field(max_length=128)] | None = None
    workshop: Annotated[list[WorkshopItem],Field(max_length=1024)] | None = None


class Deck(Record):
    id: EntityId
    name: Annotated[str, StringConstraints(min_length=1,max_length=80)] = 'Deck'
    rect: Rect


class Fence(Record):
    id: EntityId
    name: Annotated[str, StringConstraints(min_length=1,max_length=80)] = 'Fence'
    points: Annotated[list[Point], Field(min_length=2,max_length=32)]
    closed: bool = False
    height_m: Annotated[float, Field(strict=True,ge=0.4,le=3,allow_inf_nan=False)] = 1.1
    base_m: Annotated[float, Field(strict=True,ge=0,le=10,allow_inf_nan=False)] = 0.0
    post_spacing_m: Annotated[float, Field(strict=True,ge=0.4,le=5,allow_inf_nan=False)] = 1.8
    material_id: MaterialId | None = 'charcoal'


class Site(Record):
    plot: Rect | None = None
    foundation_height_m: Annotated[float, Field(strict=True,ge=0,le=10,allow_inf_nan=False)] = 0.0
    foundation_material: MaterialId | None = 'sandstone'
    deck_elevation_m: Annotated[float, Field(strict=True,ge=-10,le=10,allow_inf_nan=False)] = 0.0
    deck_thickness_m: Annotated[float, Field(strict=True,ge=0.05,le=1,allow_inf_nan=False)] = 0.18
    deck_material: MaterialId | None = 'oak'
    deck_supports: bool = True
    deck_fence: bool = False
    deck_fence_height_m: Annotated[float, Field(strict=True,ge=0.4,le=3,allow_inf_nan=False)] = 1.1
    deck_fence_spacing_m: Annotated[float, Field(strict=True,ge=0.4,le=5,allow_inf_nan=False)] = 1.8
    deck_fence_material: MaterialId | None = 'charcoal'
    entry_side: Literal['none','front','right','back','left'] = 'front'
    entry_width_m: Annotated[float, Field(strict=True,ge=0,le=5,allow_inf_nan=False)] = 1.2
    decks: Annotated[list[Deck], Field(max_length=32)] = Field(default_factory=list)
    fences: Annotated[list[Fence], Field(max_length=32)] = Field(default_factory=list)


class Building(Record):
    schema_version: Literal[2] = SCHEMA_VERSION
    id: BuildingId
    revision: Annotated[int, Field(strict=True, ge=0)] = 0
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)] = "Building"
    preset: Annotated[str, StringConstraints(min_length=1, max_length=40)] = "block"
    units: Literal["m"] = "m"
    axes: Axes = Field(default_factory=Axes)
    defaults: Defaults = Field(default_factory=Defaults)
    storeys: Annotated[list[Storey], Field(max_length=200)] = Field(default_factory=list)
    object: BuildingId | None = None
    site: Site | None = None
    properties: dict | None = None

    @model_validator(mode="after")
    def relationships(self):
        seen = {self.id}
        def claim(entity):
            if entity.id in seen:
                raise ValueError(f"duplicate entity id: {entity.id}")
            seen.add(entity.id)
        if self.site:
            for entity in [*self.site.decks,*self.site.fences]:claim(entity)
        for index, storey in enumerate(self.storeys):
            claim(storey)
            if storey.workshop:
                from app.workshop import validate
                validate([it.model_dump(mode='json') for it in storey.workshop])
                for item in storey.workshop:
                    claim(item)
                    if item.host_id:
                        native=next((w for w in storey.walls if w.id==item.host_id),None)
                        custom=next((w for w in storey.workshop if w.id==item.host_id and w.kind=='wall'),None)
                        if native is None and custom is None:raise ValueError('A column host must be an existing wall on this floor.')
                        if native is not None:
                            from app.room_plan import room_plan
                            if len(room_plan(storey.model_dump(mode='json'))['uses'].get(item.host_id,[]))!=1:raise ValueError('Exterior columns need an exterior wall.')
            if storey.kind == "roof" and index != len(self.storeys) - 1:
                raise ValueError("only the final storey may be a roof")
            if storey.footprint:
                claim(storey.footprint)
            if storey.roof:
                from app.roof_geometry import validate_roof
                validate_roof(storey.model_dump(mode='json'))
            walls = {wall.id: wall for wall in storey.walls}
            for entity in [*storey.walls, *storey.rooms, *storey.openings, *(storey.features or []), *(storey.stairs or [])]:
                claim(entity)
            if storey.kind == "roof" and (storey.walls or storey.rooms or storey.openings):
                raise ValueError("structural entities belong to floor storeys")
            for room in storey.rooms:
                refs = [edge.wall_id for edge in room.boundary]
                if len(set(refs)) != len(refs) or any(ref not in walls for ref in refs):
                    raise ValueError(f"room {room.id} needs distinct walls on its own storey")
            for opening in storey.openings:
                wall = walls.get(opening.wall_id)
                if wall is None:
                    raise ValueError(f"opening {opening.id} references a missing wall")
                length = math.hypot(wall.end.x - wall.start.x, wall.end.z - wall.start.z)
                if opening.offset_m + opening.width_m > length + 1e-6:
                    raise ValueError(f"opening {opening.id} extends beyond its wall")
                if opening.sill_m + opening.height_m > (wall.height_m or storey.height_m) + 1e-6:
                    raise ValueError(f"opening {opening.id} extends above its wall")
            from app.opening_geometry import validate_openings
            validate_openings(storey.model_dump(mode="json"))
            if len(storey.rooms)>1 or storey.rooms and (len(storey.walls)>4 or any(e.reversed for e in storey.rooms[0].boundary)):
                from app.room_plan import room_plan
                room_plan(storey.model_dump(mode="json"))
            if storey.features:
                from app.feature_geometry import feature_boxes
                feature_boxes(storey.model_dump(mode='json'))
        from app.stair_geometry import validate_stairs
        validate_stairs(self.model_dump(mode='json'))
        if self.site:
            from app.site_geometry import site_boxes
            site_boxes(self.model_dump(mode='json'))
        return self


def _legacy_number(value, low, high, default):
    try:
        number = float(value)
    except (TypeError, ValueError):
        return default
    return default if math.isnan(number) else round(min(high, max(low, number)), 3)


def migrate_legacy(raw, building_id):
    """Non-mutating v1 migration; identity derives from file ID and original index."""
    if not isinstance(raw, dict):
        raise ValueError("building must be an object")
    if "storeys" in raw:
        raise ValueError("storeys require schema_version 2; legacy levels cannot replace them")
    levels = raw.get("levels", [])
    if levels is None:
        levels = []
    if not isinstance(levels, list):
        raise ValueError("levels must be a list")
    storeys = []
    for index, level in enumerate(levels[:200]):
        if not isinstance(level, dict):
            continue  # Preserve the old legacy parser's behavior.
        sid = legacy_id(building_id, f"levels/{index}", "sty")
        rect = level.get("rect")
        footprint = None
        if isinstance(rect, dict):
            normalized = {key: _legacy_number(rect.get(key), *limits) for key, limits in {
                "x": (-5000, 5000, 0.0), "z": (-5000, 5000, 0.0),
                "w": (0.5, 2000, 10.0), "l": (0.5, 2000, 10.0),
            }.items()}
            footprint = {"id": legacy_id(building_id, f"levels/{index}/rect", "fp"), "rect": normalized}
        storeys.append({"id": sid, "kind": "roof" if level.get("kind") == "roof" else "floor",
                        "height_m": _legacy_number(level.get("h"), 0.1, 100, 3.0), "footprint": footprint})
    roofs = [s for s in storeys if s["kind"] == "roof"]
    result = {"schema_version": SCHEMA_VERSION, "id": building_id,
              "name": str(raw.get("name") or "Building").strip()[:80] or "Building",
              "preset": str(raw.get("preset") or "block")[:40],
              "storeys": [s for s in storeys if s["kind"] != "roof"] + roofs[-1:]}
    if raw.get("object"):
        result["object"] = raw["object"]
    return result


def check(raw, building_id=None):
    """Canonicalize v1/v2 input. Unknown future versions never downgrade silently."""
    if not isinstance(raw, dict):
        raise ValueError("building must be an object")
    version = raw.get("schema_version", 1)
    if type(version) is not int or version not in (1, SCHEMA_VERSION):
        raise ValueError(f"unsupported building schema version: {version}")
    bid = building_id or raw.get("id") or uuid.uuid4().hex[:12]
    if version == 1:
        data = migrate_legacy(raw, bid)
    else:
        data = deepcopy(raw)
        data.pop("migration_required", None)  # Read-only API transport metadata.
        data.pop("export_revision", None)
        if building_id and raw.get("id", building_id) != building_id:
            raise ValueError("building id cannot change")
        data["id"] = bid
    try:
        result=Building.model_validate(data).model_dump(mode="json", exclude_none=False)
        if result.get('site') is None:result.pop('site',None)
        elif result['site'].get('plot') is None:result['site'].pop('plot',None)
        if result['defaults'].get('wall_asset_id') is None:result['defaults'].pop('wall_asset_id',None)
        if result.get('properties') is None:result.pop('properties',None)
        else:
            from app.property_info import clean
            result['properties']=clean(result['properties'])
        for s in result['storeys']:
            # Defaults added after these records existed are omitted, so saved designs round-trip unchanged.
            if not s.get('free_build'):s.pop('free_build',None)
            for wall in s.get('walls') or []:
                if wall.get('kit_asset_id') is None:wall.pop('kit_asset_id',None)
            if s.get('workshop') is None:s.pop('workshop',None)
            if s.get('generator') is None:s.pop('generator',None)
            elif s['generator'].get('core') is None:s['generator'].pop('core',None)
            if s.get('stairs') is None:s.pop('stairs',None)
            for stair in s.get('stairs') or []:
                if stair.get('spiral_radius_m') is None:stair.pop('spiral_radius_m',None)
                if stair.get('railing') is None:stair.pop('railing',None)
                if stair.get('opening_railing') is None:stair.pop('opening_railing',None)
            if s.get('roof') is None:s.pop('roof',None)
            if s.get('features') is None:s.pop('features',None)
            for f in s.get('features') or []:
                for key in ('base_m','balcony_type','balcony_room_id','balcony_parent_id'):
                    if f.get(key) is None:f.pop(key,None)
                # Columns follow their floor's height, unless an interior column has its own
                # (own_height: a counter, shelves, rooftop units).
                if f.get('own_height') and f['kind']=='column':f['own_height']=True
                else:
                    f.pop('own_height',None)
                    if f['kind'] in ('column','wall-column'):f['height_m']=None
        return result
    except ValidationError as exc:
        raise ValueError("; ".join(f"{'.'.join(map(str, e['loc'])) or 'building'}: {e['msg']}" for e in exc.errors())) from exc


def has_structure(building):
    return any(s["walls"] or s["rooms"] or s["openings"] for s in building["storeys"])


def elevation(building, index):
    return (building.get('site') or {}).get('foundation_height_m',0)+sum(storey["height_m"] for storey in building["storeys"][:index])
