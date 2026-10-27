# Step 2: building data model

Implemented 27 October 2026. This change supplies the saved design foundation for Step 3's hollow room geometry.

## Authoritative contract

`road_texture/app/building_model.py` owns validation and v1 migration. `road_texture/ui/building-model.js` owns client identity, detached serialization, history and save sequencing. `road_texture/ui/building-schema.json` is the generated JSON Schema; regenerate it from `Building.model_json_schema()` when changing the Python model. API validation remains authoritative; the browser performs basic defensive checks.

A v2 building contains `schema_version: 2`, a stable 12-character building ID, a persistence revision, name, preset, metres, Y-up/-Z-front axes, thickness defaults, ordered `storeys`, and a server-managed reusable `object` link. There is no second `levels` design array. The list endpoint retains its numeric `levels` summary for existing callers.

Each storey has a stable ID, floor/roof kind, `height_m`, an optional identified rectangular footprint, and wall/room/opening arrays. Elevation derives from preceding storey heights, including undrawn storeys. Only the final storey may be a roof. IDs survive changes in order and dimensions; copying a footprint into another storey creates a distinct footprint ID.

Walls define start/end XZ coordinates, thickness, optional height override, and independent left/right material references. Rooms contain a name, ordered oriented wall references, and floor/ceiling material references. Openings reference a host wall and define door/window kind, station from its start, width, height, sill, facing, and optional asset reference. Side identity is wall ID plus left/right; room surface identity is room ID plus floor/ceiling. Asset/style catalogs and separate surface entities are deferred until their authoring tools exist.

Validation rejects unknown versions/fields, duplicate IDs, nonfinite/out-of-range dimensions, zero-length walls, references outside the owning storey, duplicate room boundary walls, openings extending beyond/above their host, and structural records on a roof. Room boundary closure, intersection solving, shared-wall topology and overlapping openings remain geometry/tool validation for subsequent steps. The current model does not imply those cases are renderable.

## Compatibility and persistence

Legacy JSON opens as a v2 response without rewriting its file or converting solid boxes into rooms. Storey/footprint IDs derive deterministically from the building file ID and original level index. Heights, rectangles, accumulated elevations and box output are preserved. The editor labels an untouched old design `legacy layout` and explains the first-save behavior. Its first edit/save keeps the exact original bytes at `buildings/_legacy/<id>.v1.json` before atomic replacement. Migration is a representation change, not a structural conversion.

New client designs receive their stable ID before their first save. Revision zero creates the source; successful changes increment revision. Changed stale saves return HTTP 409, deleted persisted sources return 404, unchanged retries return the existing revision. A process-local lock serializes save/delete/export operations; this app should use one server worker. There is no cross-process or filesystem-external edit lease.

The client freezes each queued save's design intent, uses the preceding save's latest revision, and updates only persistence metadata on response. It cannot replace newer local edits with an older network snapshot. Conflict/deletion failures preserve local data and block further writes for that loaded model; reload the application before retrying. Undo stores complete detached designs and selected storey IDs, retaining the current persistence revision and object link. Focus-only history entries are skipped; a complete footprint drag remains one operation.

Use as object still generates the existing box meshes and retains reusable object identity, placement scale and rotation. Linking a new object increments source revision; generated metadata records `source_revision`. Structural designs can save/reload now, but their box preview/editing and export are explicitly blocked until real geometry exists. This prevents accidentally publishing solid blocks for a room design.

## Verification

Run from the repository root after installing application and test requirements:

```powershell
.venv\Scripts\python.exe tests/building_model_test.py
.venv\Scripts\python.exe tests/building_api_test.py
node tests/building-model.test.mjs
```

Results: 8 Python model cases, 10 API/baseline cases, 8 JavaScript cases passed (26 total). Coverage includes legacy shape/mesh parity, stable migration, references/material round-trip, invalid/future input, first-save retry identity, byte-exact backups, revision conflicts, deleted-source protection, object identity/export/placement, complete history and queued save races. Fixtures in `tests/fixtures` exercise Python-to-JavaScript interchange. FastAPI's test adapter currently emits an upstream HTTPX deprecation warning; checks pass.

Browser check on the isolated `.dev-workspace`: open the existing three-level legacy building, edit dimensions, confirm v2 save and original-file backup, reopen, then edit/undo/redo and confirm the dimensions and save state. The user's real workspace is untouched.

## Next step

Implement the first rectangular hollow room: four identified walls, one ordered room boundary, a floor slab, matching Three.js/Python geometry, resizing and undo. Keep the existing box footprint workflow available as its own legacy-compatible design path. Doors/windows and joined-room topology follow that slice.
