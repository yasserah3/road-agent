# Road Texture Agent: source analysis and development handoff

Date: 26 October 2026. Input: the user-supplied `road_texture_github.zip`.

> Recovery update: the later user-supplied `missing.zip` restored all 21 identified application files. The combined tree now has no missing local imports in the static audit, and four baseline API/export tests pass. The initial-snapshot findings below remain as historical analysis. Read `PROJECT_RECOVERY.md` for the current state, confirmed server integration, and remaining verification limits.

## 1. Main conclusions

The available project is a Python road-texture and geometry processing system with a Three.js browser interface. It already includes an early Dynamic creation building editor. This is a useful place to integrate a richer modular-building workflow inspired by hausTools.

The current building editor creates stacked **solid rectangular boxes**, not rooms bounded by walls. Its roof is another box-shaped top level. There is no wall-network model, room detection, opening solver, facade pack system, adaptive staircase, or overlapping pitched-roof solver in the supplied building sources.

The archive is incomplete as a standalone application. Its update notes explicitly describe a focused update that assumes an existing installation. Essential server, interface-shell, and geometry-generation sources are absent. This is a limitation of the submitted snapshot, not proof those features are absent from the user's complete installation.

The source and assets have been imported under `road_texture/`, alongside the existing hausTools research. No supplied application source was modified during this analysis.

## 2. Import scope and provenance

The ZIP has one wrapper directory named `New folder/`. The import removes that wrapper and places the content under `road_texture/`.

- 239 non-directory archive entries were inspected.
- 195 source, documentation, asset, library, and license files are retained in the active project tree.
- 44 Python bytecode cache files are excluded from version control according to the supplied `.gitignore`.
- The `ui/app.js.backup-20261012-112034` backup is preserved as a historical file. It is not renamed or represented as the current application entry point.
- Empty directories, including the literal `{app,ui}` directory, have no Git representation.
- The original ZIP is not changed. The import manifest records its SHA-256 and every archive file, including excluded cache entries.

Archive paths were checked for traversal, absolute targets, symlinks, protected metadata directories, and target-file collisions before extraction. No local runtime workspace, training dataset, user uploads, or generated results were supplied in the archive.

## 3. Completeness audit

### 3.1 Required application pieces missing from the archive

| Missing piece | Evidence and effect |
|---|---|
| `server.py` | Update notes and updater require it; no application entry point or API route registration is supplied |
| HTML and CSS interface shell | Browser modules immediately query many named DOM elements, but no HTML/CSS files are included |
| Active `ui/app.js` | Other modules use functions expected from the main interface; only a dated backup is supplied |
| Main 3D export implementation | `view3d.js` requests exports and partial updates implemented in missing backend code |
| Tests and reproducible application startup | No application test suite or complete startup configuration is included |

The backup JavaScript contains useful historical context. It cannot establish the current server contract, current markup, or current UI behavior by itself.

### 3.2 Missing Python sources with direct imports

| Missing module | Supplied importers |
|---|---|
| `app.quadmesh` | `bridges.py`, `decals.py` |
| `app.lanes` | `highways.py`, `roadmarks.py` |
| `app.generation` | `islands.py`, `roadmarks.py` |
| `app.progress` | `islands.py` |
| `app.memory` | `routing.py` |

These five missing modules were identified through AST import analysis of the available sources. Additional missing files are indicated by comments and caller contracts.

### 3.3 Bytecode without corresponding source

The archive contains cached CPython 3.14 bytecode for 18 modules whose `.py` sources are missing:

`caches`, `coords`, `dataset`, `footprints`, `formats`, `generation`, `lanes`, `layout`, `memory`, `model3d`, `observed`, `patches`, `placements`, `progress`, `quadmesh`, `sat_analysis`, `streets`, and `tiled`.

Files inside `__pycache__` are generated artifacts, not a maintainable substitute for the original source. Normal source-module imports do not make this archive complete merely because those cache files exist. No bytecode was executed or decompiled. Their original names and hashes are retained in the manifest for recovery work later.

### 3.4 Dependency reproducibility

`requirements.txt` declares FastAPI, Uvicorn, multipart handling, NumPy, SciPy, scikit-image, Pillow, mapbox-earcut, Shapely, trimesh, and protobuf. Most use lower bounds rather than pinned versions. There is no lock file or declared supported Python version. The bytecode naming suggests a Python 3.14 installation produced the caches; it does not establish that Python 3.14 is the sole supported runtime.

No packages were installed for this analysis. A bundled Python runtime with NumPy and Pillow supported a limited set of isolated module checks. SciPy, scikit-image, Shapely, trimesh, FastAPI, and other required packages were unavailable in that runtime, and missing application sources independently prevent full startup.

## 4. Existing architecture

The available code supports the following conceptual flow. Some orchestration stages are missing and therefore inferred from callers and module contracts:

```text
mask / aligned images / OSM data
  → road and junction analysis
  → texture statistics, patches, material tiles, marking placement
  → road/island surface outputs and 3D export [core exporter missing]
  → Three.js scene, progressive patches, photo rendering

Dynamic creation building
  → normalized box geometry
  → object layer [server endpoint missing]
  → island / grid / curve placement
  → road scene and exports [full integration unverified]
```

### 4.1 Geometry and placement

| File | Observed responsibility |
|---|---|
| `app/junctions.py` | Clean masks; measure widths; derive centerlines, junction arms, classifications, and regions |
| `app/highways.py` | Continuous highway chains from the mask skeleton, including continuity across side-road joins |
| `app/bridges.py` | Plan bridge/ramp height profiles and apply lifts using the missing quadmesh representation |
| `app/islands.py` | Detect non-road regions, preserve assignments through interior anchor points, and texture island surfaces |
| `app/autoplace.py` | Place object footprints along island edges with setbacks, corner reservation, spacing, and overlap checks |
| `app/curves.py` | Catmull-Rom sampling, multi-row curve/grid placement, layout cells, package choices, and per-item transforms |
| `app/objects.py` | Import and normalize GLB/glTF/OBJ or binary FBX geometry; save normalized parts and textures |
| `app/buildings.py` | Validate stacked box levels and convert them to normalized object parts |

The project already contains strong placement concepts. `autoplace.py` uses polygonal islands and footprint fit rules; `curves.py` handles richer object distribution than the simple building editor alone suggests. Reuse those facilities where appropriate, but inspect their missing server/export integration before changing contracts.

### 4.2 Texture, markings, and appearance

| File | Observed responsibility |
|---|---|
| `app/analysis.py` | Local pixel statistics, periodicity, dash patterns, random patch libraries, and decision-tree construction |
| `app/training.py` | Measure aligned mask/photo pairs by junction, edge, and open-road groups; merge learned statistics |
| `app/routing.py` | Choose image-synthesis routes and remember rejected outcomes through missing memory storage |
| `app/tiles.py` | Build seamless texture tiles and assess seam/repetition characteristics |
| `app/library.py`, `app/surface.py` | Material scans, map alignment, normal/roughness/height/AO handling, and generated relief |
| `app/decals.py` | Rule-based placement, fit, overlap handling, repainting, compositing, and mesh primitives |
| `app/roadmarks.py` | Marking options, preset artwork, junction/roundabout planning, and placement rules |
| `app/saudi_rules.py` | Encoded speed-based marking dimensions and preset values |
| `app/updates.py` | Settings snapshots, change lists, revision history, and affected-part tracking |

The supplied texture-analysis code describes classical measurements and patch synthesis. It is not itself a trained neural road generator. The denoiser is a separate neural inference component used for rendered images.

Road-standard correctness was not independently audited. Descriptions and standard references in comments are evidence of implementation intent, not a certification of compliance.

### 4.3 OSM and satellite tools

`app/osm/core.py` provides Web Mercator projection, bounds checks, SQLite indexing/query logic, overlays, and export metadata. `pbf_reader.py` implements offline PBF/XML parsing using protobuf. `satellite.py` integrates an external Universal Maps Downloader executable and reads raster georeferencing.

The downloader integration launches external processes using argument lists with `shell=False`, supports cancellation, and limits preview requests by estimated tile count. It was inspected but not executed. No maps were downloaded and no third-party application was launched.

`OSM_TRAINING_SPEC.md` describes aligned map/photo training inputs, including world files and projections. The missing coordinate/training orchestration must be recovered before confirming all documented formats are supported end to end.

### 4.4 Browser scene and rendering

`ui/view3d.js` is a large browser-side controller with GLTF loading, patch streaming, point-cloud placeholders, partial scene replacement, lighting, HDR skies, material relief, photographic rendering, denoising, and light baking. `ui/look.js` supplies grading/LUT controls; `ui/topview.js` provides top-view rendering; `ui/sky_blender.js` and its worker build procedural skies; `ui/denoise.js` implements the supplied denoising network.

The code uses browser globals and custom events to integrate with the main interface. Examples include `window.exportSettings`, `window.lastGeneration`, and `objects-changed`. This makes compatibility with the missing main interface an important prerequisite.

The partial-update path distinguishes `surfaces`, `paving`, `objects`, `decals`, and `lanes`, replacing selected meshes rather than recreating the whole browser scene. Backend cache semantics and actual output-part boundaries remain unverified because their implementation is absent.

## 5. Dynamic creation building editor

### 5.1 Actual model

`app/buildings.py` represents a building as a name, preset, ordered `levels`, and an optional linked object identity. Each level has:

```json
{
  "kind": "floor",
  "h": 3.0,
  "rect": { "x": 0.0, "z": 0.0, "w": 10.0, "l": 8.0 }
}
```

A rectangle can be `null` while a level remains undrawn. Height accumulates through all levels, including undrawn ones. Validation caps the level list, clamps numeric ranges, and moves the last roof to the top while discarding additional roofs.

Geometry generation creates one box per drawn level: 24 vertices and 12 triangles, with separate face vertices for flat shading. There are no structural walls or interior spaces in this model.

### 5.2 Existing editor capabilities

`ui/building.js` provides:

- a dedicated Three.js viewport and orbit camera;
- rectangular footprint drawing at each level height;
- a half-meter grid and optional snapping to the level below;
- numeric height, footprint, and position controls;
- level creation, deletion, and reordering;
- one roof level kept at the top;
- upper-footprint overhang visualization;
- an undo stack capped at 60 snapshots;
- debounced saves through `/api/buildings`;
- a Use as object operation through `/api/buildings/<id>/object`.

The UI and Python code consistently describe meters, Y-up 3D space, and a building front toward -Z. Map placement uses planar X/right and Y/down coordinates. Imported Blender front conventions are converted in `objects.py`. Any richer building model must preserve these distinctions explicitly.

### 5.3 What the source does not establish

The server endpoints are not present, so persistence, object identity updates, route validation, export formats, and all placed-copy updates cannot be confirmed from this snapshot. UI success messages describe intended integration; they do not prove the absent backend implements it correctly.

## 6. Findings and development risks

### F1 — Incomplete application source: confirmed blocker

The absent entry point, interface shell, and imported core modules prevent a reproducible application startup. Recover the full source before treating this repository as a deployable build. Installing Python dependencies will not restore missing local modules.

### F2 — Building input validation assumes a list: reproduced

`app/buildings.py:check` slices `raw.get("levels") or []` before checking its container type. A dictionary value such as `{"levels":{"unexpected":true}}` raises `KeyError` in the available implementation; other inappropriate types can also fail. Individual level entries are checked, but the outer container is not.

This was reproduced in a module-level check. Whether the missing HTTP route validates the value first is unknown. A future fix should validate the list shape at the persistence boundary and return a useful input error.

### F3 — Queued autosaves may capture a new building without its ID: review needed

In `ui/building.js:save`, the request body is captured before the queued save executes. If another save is queued while the first create request is still pending, the second body may still omit the ID later returned by the first. Depending on the absent API's create/upsert rules, this could create duplicate records or overwrite stale state.

This is a source-level risk, not a reproduced server defect. Resolve identity at execution time or use an explicit client-generated stable identity and revision contract.

### F4 — Delete reports success without checking the response: confirmed frontend behavior

The building delete handler suppresses fetch errors and does not inspect `response.ok`, then clears the selected building and announces deletion. A failed server deletion can therefore appear successful in the interface. An already queued save is not explicitly drained before deletion either, creating a possible save/delete race.

The frontend control flow is confirmed. Its exact data effects require the missing API to reproduce.

### F5 — Update history is not a multi-file transaction: conditional risk

`updates.py` uses atomic replacement for the snapshot file, but `commit` appends history before replacing the snapshot and has no internal writer lock. A crash between those steps can leave history ahead of the snapshot; concurrent callers can calculate the same revision. The server may serialize operations, but that code is unavailable.

Keep the existing behavior during import. Evaluate per-generation serialization and recovery semantics when the complete server is available.

### F6 — Update script is unsuitable for this partial snapshot

`update.bat` expects a complete archive with a specific wrapper directory and `server.py`, then mirror-copies `app` and `ui`. The supplied archive has a different wrapper and lacks the server. Using a mirror updater with a partial patch can remove unrelated program files if its preconditions are changed or bypassed.

The script was not run. Treat included installation notes as historical package documentation, not authorization to overwrite another installation.

### F7 — Shared globals and large controllers increase integration cost

The building and 3D modules directly manipulate many DOM nodes and share behavior through globals/events. A modular-building addition will be easier to maintain with an isolated authoring model, command layer, geometry layer, and host adapter. This can be introduced incrementally around existing code rather than rewriting the rendering system immediately.

### F8 — Documentation and source belong to multiple focused updates

The package contains several dated fix notes and version labels, while the active server version is unavailable. Do not assume all notes describe one verified application version. Recover the base build and compare before applying any focused-update instructions.

No functional fixes were made as part of this import. These findings are preserved for subsequent development.

## 7. hausTools comparison and integration direction

| Capability | Available project | Work needed for a similar building tool |
|---|---|---|
| Building design persistence | UI and data shape exist; server missing | Recover server contract; add schema version and stable element IDs |
| Per-level editing | Rectangles, heights, snapping, undo | Richer planar design and predictable command transactions |
| Rooms and walls | Solid boxes only | Wall graph, junctions, bounded regions, slabs, side identity |
| Doors/windows | Not in supplied building implementation | Hosted openings, void cuts, frames, placement constraints |
| Modular art | Normalized whole-object import exists | Semantic pack/style/slot descriptors and fit rules |
| Facade materials | General material/rendering facilities exist | Per-wall-side and per-piece durable assignments |
| Stairs and guard rails | Not in supplied building implementation | Adaptive stair model, cutouts, connection ownership |
| Roofs | Rectangular top box | Parametric roof forms, intersections, closures, trim |
| Placement in the road environment | Island, curve, and object machinery exists | Preserve the linked-building identity through the actual backend |
| Reusable output | Object hook and 3D export callers exist | Inspect missing exporter; define source/output linkage and stale state |
| Incremental updates | History and partial-view replacement exist | Extend existing revision and dependency contracts to buildings |

The target should be a native extension of this Python/Three.js application. An Unreal Editor dependency is not needed merely because hausTools is the reference. The reusable ideas are semantic design data, procedural structure, modular asset contracts, contextual editing, and controlled output generation.

## 8. Proposed first implementation slice

After the complete source is supplied and inspected:

1. Recover the server, UI shell, active app controller, and missing geometry/export modules. Establish a runnable baseline and add startup smoke coverage.
2. Preserve the existing box-building model as a legacy schema and introduce a versioned building design with stable IDs.
3. Implement one rectangular room with structural walls and a floor, using current meters/Y-up/front conventions.
4. Add one hosted door whose cutout persists through wall resizing.
5. Apply different interior and exterior materials, stored against semantic wall-side identities.
6. Generate normalized object parts through the existing `buildings.parts`/object integration or a compatible adapter.
7. Verify Use as object and placed copies update correctly in the actual road scene.
8. Extend to modular facade pieces, multiple rooms, stairs, and pitched roofs in later slices.

Acceptance for the first slice: draw a room, place a door, resize a wall, undo/redo, save/reload, and update the linked object without losing the door or wall materials. That proves the end-to-end architecture before undertaking roof clustering or adaptive stairs.

This is a proposed path, not implementation completed by the current analysis.

## 9. Verification actually performed

| Check | Result | Limit |
|---|---|---|
| Archive inspection and path validation | Passed for extraction | Does not certify every input format parser |
| Python syntax | 27 files, 8,605 lines parsed without syntax errors | Missing imports still prevent some modules from running |
| JavaScript syntax | Seven application modules and the historical app.js backup passed | No DOM or browser integration test |
| JSON files | Supplied JSON metadata parsed successfully | Semantic runtime integration not fully tested |
| Direct Python import graph | Five missing app-module dependencies identified | Dynamic references and absent server are outside this scan |
| Building roof normalization | Passed isolated check | Not HTTP-route coverage |
| Undrawn-level elevation | Passed isolated check | Confirms current behavior, not a desired design decision |
| Building box geometry dimensions | Passed isolated check | Not a room or structural wall test |
| Building triangle orientation | All tested triangles face outward | No broad exporter audit |
| Settings/history round trip | Passed isolated check | No concurrency or crash-recovery test |
| Straight-curve placement | Expected count and length passed | No full randomized placement suite |
| Web Mercator projection round trip | Passed isolated check | No map-service or dataset validation |
| Malformed levels container | Reproduced KeyError | Missing API may validate before calling the module |
| Complete application/browser | Not run | Missing source and application shell |

No external downloader, updater, arbitrary archive script, or cached bytecode was executed. Third-party library and asset license files were retained. License claims in supplied attribution files were preserved without assigning a new project license.

## 10. Continuation handoff

The next session should read this report and the hausTools handoff, then inspect a complete project copy before implementation. The highest-priority missing inputs are:

- `server.py` and active application startup files;
- `ui/app.js`, HTML, CSS, and any other UI entry points;
- original `.py` sources for the 18 bytecode-only modules;
- existing tests, build/setup files, and a small non-private example mask or scene if available.

User data such as trained material libraries and large generated artifacts is not required for the first source audit. Do not manufacture absent modules or silently promote the dated JavaScript backup into the active application. Recover originals where possible and preserve compatibility with existing saved buildings and object placements.
