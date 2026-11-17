# Road Agent

Road Texture Agent source snapshot and research for extending its Dynamic creation building editor.

Dynamic creation now has a guided Ground floor → Add floor → Roof workflow, Structure / Details / Finish stages, contextual tool catalogs, supplied wall kits, and an editable Starter house. See [Building workflow](docs/DYNAMIC_BUILDING_WORKFLOW.md).

Saved development checkpoint: [CHECKPOINT.md](CHECKPOINT.md). Main-system continuation map: [MAIN_SYSTEM_HANDOFF.md](docs/MAIN_SYSTEM_HANDOFF.md).

The 3D tab also provides **Export web scene**, which saves a standalone HTML viewer with embedded models/textures, ground-aware orbit/free-camera navigation, sun/sky and day/night controls, selected built-in/imported HDRIs, and the current active lighting bake. Choose HDRIs under **Export skies** before saving. See [Web scene export](docs/WEB_SCENE_EXPORT.md) for controls, hosting, extension hooks and rendering limits.

New web exports support clicking placed buildings/objects to highlight them and view dimensions, position and available building information in a side panel. Rebuild the scene after updating to include selection metadata.

## Repository contents

- [`road_texture/`](road_texture/) — application source and assets restored from `road_texture_github.zip` and `missing.zip`.
- [`PROJECT_RECOVERY.md`](PROJECT_RECOVERY.md) — current restoration status and verified integration points.
- [`DYNAMIC_CREATION_ROADMAP.md`](DYNAMIC_CREATION_ROADMAP.md) — staged plan for the modular building editor.
- [`ROAD_PROJECT_ANALYSIS.md`](ROAD_PROJECT_ANALYSIS.md) — architecture review, missing files, verification results, and proposed development path.
- [`PROJECT_IMPORT_MANIFEST.json`](PROJECT_IMPORT_MANIFEST.json) — archive fingerprint, imported file hashes, and excluded cache inventory.
- [`PROJECT_RECOVERY_MANIFEST.json`](PROJECT_RECOVERY_MANIFEST.json) — supplementary archive fingerprint and the 21 recovered files.
- [`PROJECT_RECOVERY_VALIDATION.json`](PROJECT_RECOVERY_VALIDATION.json) — current baseline verification results.
- [`PROJECT_VALIDATION.json`](PROJECT_VALIDATION.json) — checks performed on this snapshot.
- [`HAUSTOOLS_ANALYSIS_AND_HANDOFF.md`](HAUSTOOLS_ANALYSIS_AND_HANDOFF.md) — detailed reference-tool study.
- [`HAUSTOOLS_SOURCES.md`](HAUSTOOLS_SOURCES.md) — reference sources and research limits.

## Snapshot status

**The missing application sources have been restored.** The combined snapshot contains 46 Python files, the active browser controller, the HTML shell with inline CSS, rendering libraries, and supplied assets. Server and UI identify themselves as `2026.10.18-coords20`.

Steps 1–8 include the building editor, joined rooms and storeys, openings, finishes, road/GLB export, foundations, decks and fences. The Walls tool now also draws interior partitions and divides floors into independently finished rooms. Corner and wall drags now close rooms with two or three new walls and keep shaped floor regions independently finished. Columns, exterior cladding and storey balconies can be drawn and moved through the Architecture toolbar. Balconies support exterior projections and interior recesses, with Top/Free camera switching. Walls also support Top/Free camera switching. Add connecting door highlights the selected shared wall for click placement; existing openings can be dragged or repositioned with Move opening. Upper slabs now trim covered lower walls and columns to the slab underside so wall caps do not show through the next floor. The Roof tool adds Flat, Gable, Hip and Shed roofs with linked height/pitch, eave height, direction, overhang and material controls, including GLB and road export. Architecture → Stairs adds Straight, L-shaped and U-shaped stairs with drag placement, dimension controls and automatic openings in the floor above. Stair railings now offer vertical pickets, horizontal rails and solid panels, side/height controls and separate post/handrail and infill materials. Upper-floor stair openings also have independent guard styles, heights and finishes with a clear stair exit. Spiral stairs add adjustable outer radius, radial width, step count, turn, materials and centre placement, with curved rails and an upper landing. There are 265 distinct automated checks and browser verification of authoring and road previews. See `docs/SPIRAL_STAIRS.md`, `docs/STAIR_OPENING_GUARDS.md`, `docs/STAIR_RAILINGS.md`, `docs/INTERIOR_STAIRS.md`, `docs/REAL_ROOFS.md`, `docs/WALL_VIEW_AND_CONNECTING_DOORS.md`, `docs/COLUMNS_CLADDING_BALCONIES.md`, `docs/CORNER_WALL_ROOM_DRAG.md`, `docs/INTERIOR_WALL_DRAWING.md` and `docs/STEP8_FOUNDATIONS_DECKS_FENCES.md` for behavior, limits and validation commands. A full trained road-generation session remains to be verified.

Recovery restored the supplied source; subsequent step documents record the implemented building-editor changes.

The earlier project analysis and validation describe the initial incomplete ZIP. Their missing-source findings are historical; read the recovery report for current status. Included patch/update notes are also historical, not the setup procedure for this checkout.

## Run locally

From the repository root, using a Python environment with the declared dependencies:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r road_texture\requirements.txt
.\.venv\Scripts\python.exe road_texture\server.py
```

Open `http://127.0.0.1:8765`. The server defaults to `road_texture/workspace/`; an existing workspace can be selected with `RTA_WORKSPACE` or the application's `workspace.txt` setting. Runtime data is ignored by Git. Python 3.12 was used for the baseline checks; this is not a tested-version matrix.

## Verify the baseline

```powershell
.\.venv\Scripts\python.exe -m pip install -r tests\requirements.txt
.\.venv\Scripts\python.exe tests\phase0_smoke.py
```

The tests override the data location with a temporary workspace and do not start a listening server or invoke external downloaders. Dependencies use the supplied ranges; the validation record captures the tested versions.

## Existing technical direction

The available code uses a Python processing backend and a Three.js browser interface. Dynamic creation supports boxes, joined rooms, corner/wall room drags, drawn interior partitions, independently finished room floors, hosted openings, storey duplication/isolation and building-owned site features. Source designs feed reusable road-scene objects with stable placement spacing and revision-aware updates. General wall networks, diagonal plans and intersecting roof valleys remain further work.

Third-party licenses and asset attribution files remain beside the supplied libraries and assets. No new license has been assigned to the user's application code.
