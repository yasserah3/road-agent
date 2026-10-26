# Application recovery and Phase 0 baseline

Date: 26 October 2026. Supplementary input: user-supplied `missing.zip`.

## Recovery result

The supplementary archive supplies 21 original files missing from the first upload:

- `server.py`;
- active `ui/app.js` and `ui/index.html` (including inline CSS);
- 18 Python sources previously present only as cached bytecode: caches, coords, dataset, footprints, formats, generation, lanes, layout, memory, model3d, observed, patches, placements, progress, quadmesh, sat_analysis, streets, and tiled.

The 188 overlapping non-cache files match the imported files byte for byte. No existing application source was overwritten or modified. Forty-four cache entries were excluded from the supplementary import. The original archives remain unchanged; `PROJECT_RECOVERY_MANIFEST.json` records the supplementary archive fingerprint, exact new-file hashes, identical overlaps, and excluded cache names.

The combined application now has 46 Python files. Static analysis found no Python syntax failures or unresolved absolute imports of local `app` modules. The active UI JavaScript passes its syntax check. Server and UI versions both read `2026.10.18-coords20`.

The missing-file conclusions in `ROAD_PROJECT_ANALYSIS.md` and `PROJECT_VALIDATION.json` describe the original incomplete snapshot. They are retained as history, not current blockers.

## Actual integration contracts now inspected

| Operation | Existing implementation |
|---|---|
| Save a building | `POST /api/buildings` validates with `BLD.check`, allocates an ID when absent, and writes one building JSON file |
| Open a building | `GET /api/buildings/{bid}` reads the stored design; missing linked objects are removed from the returned association |
| Publish/update an object | `POST /api/buildings/{bid}/object` calls `BLD.parts`, normalizes geometry, saves object parts, and records the object ID on the source building |
| Preserve object settings | Updating the linked object retains its scale, quarter turn, and package association |
| Delete a source | Deletes the building JSON but intentionally leaves its reusable object |
| Resolve placements | `app/placements.py` computes grid, curve, automatic, and layout placement copies from object metadata |
| Emit placed geometry | `app/model3d.py:_object_meshes` combines normalized parts with placement transforms; `write_glb_scene` writes the output |
| Preserve user data | Server resolves `RTA_WORKSPACE`, then `workspace.txt`, then its local workspace directory |

The original save-queue risk is now supported by the inspected server contract: a body without an ID creates a new record. A queued frontend save can capture its body before a previous create returns. This still needs a controlled frontend reproduction before changing autosave behavior.

The malformed-level validation issue also remains: the route passes the payload directly to `BLD.check`, which does not first validate that `levels` is a list. Recovery deliberately preserves the supplied code rather than mixing functional fixes into the source import.

The recovered server header contains old statements about unimplemented stages, while lower sections contain the corresponding routes and implementations. Use inspected code and tests when determining capability; do not rely solely on that introductory comment.

## Verification performed

A repository-local virtual environment was created and the declared application dependencies were installed there, with HTTPX added for the tests. The environment uses Python 3.12 and inherits available bundled runtime packages. No global package installation was performed. `pip check` reports no broken requirements. The JSON validation record captures the relevant tested versions; dependencies are not yet pinned into a reproducible lock file.

`tests/phase0_smoke.py` runs the real FastAPI application through an in-process test client, with a new temporary `RTA_WORKSPACE`. It closes the database and removes that temporary test data afterward.

Four tests passed:

1. **Health and static interface:** the application imports, health responds, the version matches, the HTML contains the Dynamic creation viewport, and browser scripts are served with a JavaScript MIME type.
2. **Building persistence:** create, read back, change a footprint, update under the same ID, and confirm the saved JSON and list entry.
3. **Linked object and two placed copies:** create an object, adjust scale/turn, change the source, republish under the same object identity, load the changed geometry, generate two placement instances, and write a structurally valid GLB header and file length.
4. **Deletion semantics:** deleting the source removes the saved building while retaining its reusable object.

The two-copy test exercises the real placement/export functions with a small synthetic scene. It does not validate a full trained road-generation session, collision, every exported glTF field, or browser rendering of the result.

The installed framework emits a deprecation notice about its HTTPX test-client adapter. Tests pass; a future dependency/tooling update can address the adapter without changing the recovered application behavior.

## What has not been verified

- Live browser input, snapping, drawing, undo, autosave timing, and appearance.
- A full texture-training, road-generation, and multi-part export cycle using representative user data.
- External downloader integration or large city performance.
- The save/delete race, parallel write behavior, and crash recovery under load.
- Cross-version compatibility beyond the restored version and the tested environment.

No external downloader, updater, or cached bytecode was executed. No existing user workspace was read or modified by the tests. No new room, opening, roof, or modular-cladding functionality has been implemented.

## Next development action

Capture the restored Dynamic creation interface before edits, then build the Phase 1 shell described in `DYNAMIC_CREATION_ROADMAP.md`: toolbar, contextual catalog, storey controls, and a compact inspector. Keep the existing box editor and Use as object behavior working through that change. The richer semantic building model and structural geometry remain later phases.
