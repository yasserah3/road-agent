# Large road areas and Active Areas

This workflow divides coordinate bounds **before downloading**. It is separate from the existing camera-prioritized 1 km streaming of an already-downloaded map.

## Use

1. In Generate, enter coordinates and zoom, then choose Download and make the alpha. An area over the downloader limits opens the patch chooser automatically. Small maps can use the workflow by checking Active Areas or opening Patches & Active Areas.
2. Review sizes, tile counts, colored IDs and the overview. Select any subset or all patches. Coordinate patch bounds are validated against the existing 80 million pixel / 1,600 tile limits. A project supports up to 4,096 patches; lower zoom if more would be needed.
3. Active Areas are required for over-limit projects and optional for small maps. Drop pins, select their named/color layers, move their rectangles, drag the lower-right resize handle, or set X/Y/width/height numerically. Coordinates are metres from the project's top-left, X east/right, Y south/down. Up to 32 rectangles are supported; overlaps are generated once.
4. Download selected maps. Each completed patch gets its own usable alpha and preview. Open this map loads it for normal authoring. A patch selector with Previous/Next buttons also sits at the bottom of the main map viewport: it lists only completed maps in row-major order, shows the current position and ready/total counts, and gains new patches as they finish. It does not change the checkboxes used for generation/export. A project never stitches the entire city into one raster.
5. Generate selected 3D patches (also available from Generate 3D scene). One worker processes selected patches in row-major order: top-left to right, then the next row. If a model request arrives during map downloads, it is queued between downloads. Map downloading and model generation are not run simultaneously for that project. Automatic satellite-analysis workers are deferred for this workflow to avoid parallel heavy analysis jobs.
6. Only completed, selected model patches appear. Pending/failed patches have no placeholders. Existing finished patches stay visible while the next patch is processed. View selected ready patches can show a partial project immediately.
7. Download selected 3D objects (also available from Download 3D model) uses the same chooser. It produces a ZIP of selected GLBs and patches.json. Unready or outdated selections produce an explicit message. Every GLB shares project-centred metre coordinates, Y up: import them without repositioning.

## Detail and memory

Inside Active Areas, the existing trained texture/tiled-mesh pipeline builds bounded chunks (2,048-pixel cores with up to 64 pixels of context on each edge; output scale capped at 2). Materials and procedural decal layers are used; spatial lane/marking/bridge/placement settings supplied from the current source mask are translated to chunk coordinates. Placed copies belong to one chunk; ground geometry is clipped at chunk edges. Island component numbers are recomputed per chunk, so per-island numeric slot assignments from another mask are not reused.

Outside Active Areas, the initial implementation uses **flat textured ground**, two triangles per inactive rectangular section, small embedded images, no kerbs, relief, lamps or detailed object/building meshes. With Active Areas enabled but no pins, everything is context. Add pins wherever full detail is required. This does not create simplified building volumes outside the pins.

The overview requests a bounded set of OpenStreetMap tiles and replaces patch areas with small local previews as they arrive. Without internet the colored grid remains usable. Completed 3D patches accumulate in the viewer by design; select fewer patches/limit full-detail rectangles to control the steady GPU load. Serial generation limits concurrent processing, not the total eventual size of the visible scene.

## Persistence, cancellation and verification

Manifests, cropped masks, models and export ZIPs are stored under workspace/large_areas/<project-id>. Resume saved project reopens the last project in this browser. Stop cancels pending work; after restart an interrupted manifest can be resumed. Completed files are published atomically; failed patches retain errors and can be retried. Editing Active Areas invalidates previous model revisions for export.

Checks:

```
.venv\Scripts\python.exe tests/large_areas_test.py
.venv\Scripts\python.exe tests/large_areas_api_test.py
node --test tests/large-area-model.test.mjs tests/web-navigation.test.mjs tests/web-export.test.mjs
```

Tests use disposable workspaces and synthetic fixtures, not the user's training data or paid downloader. They cover over-limit city planning, per-patch limits and coverage, ordering, exact Active Area unions, clipping/world transforms, detailed-pipeline dispatch, partial readiness/export while subsequent patches are unfinished, serial queueing, stop/resume, API/static routing, selected downloads and map-coordinate helpers. Browser checks cover the city chooser, pin properties/persistence and a low-detail alpha model loaded into the live 3D viewer. An actual city-sized Universal Maps Downloader run has not been performed as part of these tests.
