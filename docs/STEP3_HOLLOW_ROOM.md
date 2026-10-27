# Step 3: first hollow room

Implemented 27 October 2026. Dynamic creation now draws and exports one axis-aligned rectangular room per floor, with four walls, an empty interior, an open top and a floor slab. Existing box designs remain available.

## Using it

1. Open Dynamic creation. Start a new building, then choose **Room** in the toolbar or **Rectangular room** in the catalog.
2. Drag two outside corners in the viewport. The existing 0.5 m grid and lower-floor edge snapping apply; Ctrl/Alt bypasses snapping. Escape cancels the operation. A cancelled new room removes its temporary floor.
3. In Properties, set room name, wall height, outside width/length, X/Z position, wall thickness and slab thickness. Clear interior dimensions update alongside them. Slab thickness is a building-wide default shared by its rooms.
4. Select the room by clicking any wall or its slab. Width/length resize opposing walls together. Redraw room and Match below retain the same wall, room and footprint IDs and material references. Each completed drag is one undo step, including initial room creation.
5. Save/reload uses the existing revision-safe autosave. **Use as object** publishes four wall parts and one floor part. **Update object** retains its reusable object identity and placement transforms. The status note tracks local geometry/default/name changes and saved/exported revision differences.

The existing **Add floor**, **Footprint** and **Simple block** paths author solid blocks. **Room** adds a room floor; it does not replace a selected box. Independent wall runs, multiple joined rooms on one floor, openings, finish catalogs and ceilings remain later work. General structural records still save safely; unsupported generation is explicitly rejected before modifying an existing object.

## Geometry contract

Authoring and preview: `road_texture/ui/room-geometry.js`. Authoritative export: `road_texture/app/room_geometry.py` through `app/buildings.py`. Saved schema remains v2; no mesh coordinates or extra authoring state enter the saved model.

The footprint rectangle describes the outer wall envelope. Four ordered wall centerlines sit half a thickness inside that envelope: front, right, back, left. The room boundary references those walls in that order; wall array ordering is irrelevant. All four walls share thickness and storey height. With this traversal, each wall's left side is the interior. Surface material references are preserved, but finish rendering is deferred.

The front/back walls span the full outer width; left/right walls fit between them. Wall volumes meet at butt joints without overlap or open corners. The clear interior is `(width - 2t) × (length - 2t)` and must be at least 0.5 m in both directions. Creation requires at least 1 m outside dimensions, or `2t + 0.5 m` for thicker walls. Invalid thickness and coordinate edits reject before mutation.

Storey elevation is finished floor level. Walls run from that level to `level + height_m`. The slab runs from `level - slab_thickness_m` to the finished floor, covers the outer footprint and is independently identified as `<room-id>_floor`. There is no top cap. The ground plane moves below the slab in the editor; reusable object output grounds the slab's underside through the existing normalization path. Thus a 3 m room with a 0.2 m slab exports at 3.2 m total height. Higher storeys retain the established cumulative storey-height convention.

Browser preview and Python export use the same five bounding boxes. Export keeps the existing flat-shaded cuboid mesh emitter, with outward-facing triangles. Dimensions, IDs and supported topology are checked through parity fixtures. There is no general polygon or wall-junction solver in this slice.

## Verification

```powershell
.venv\Scripts\python.exe tests/building_model_test.py
.venv\Scripts\python.exe tests/building_api_test.py
.venv\Scripts\python.exe tests/room_geometry_test.py
node tests/building-model.test.mjs
node tests/room-model.test.mjs
```

40 checks pass: 8 building model, 12 API/baseline, 6 room geometry, 8 building JavaScript and 6 room JavaScript checks. New checks cover empty interiors, closed corners, nonoverlapping wall volumes, outward normals, positive mesh volume, slab elevations, mixed legacy floors, browser/export parity at multiple sizes and thicknesses, stable IDs/materials after resizing, invalid-edit atomicity, five-part object output and preservation of existing object files on unsupported export. FastAPI's adapter continues to emit its pre-existing HTTPX deprecation warning.

Browser verification used the isolated `.dev-workspace`: draw, exact dimensions, thickness edit/undo/redo, cancellation without an extra floor, save/reload and five-part object export. The real user workspace was not used. See `docs/screenshots/dynamic-creation-step3.png`.

Next milestone: one hosted door and window, including wall cuts, placement checks and resize behavior.
