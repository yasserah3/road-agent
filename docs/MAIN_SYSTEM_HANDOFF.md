# Main Road Agent system — continuation handoff

Saved 2 November 2026 after Dynamic creation PRs #1–16 were merged. Start with [Checkpoint](../CHECKPOINT.md) for the implementation ledger, known limits and validation state.

## Main-system map

The project is a local FastAPI/Python backend with a Three.js browser interface. Visible application tabs are Train, Generate, 3D, Dynamic creation and Memory. Dynamic creation is an integrated source of reusable scene objects, not a separate application.

| Area | Source entry points | Existing capabilities / API anchors |
| --- | --- | --- |
| Server and workspace | `road_texture/server.py` | Health, upload/artifact routes; workspace resolution via `RTA_WORKSPACE`, `workspace.txt`, local fallback |
| Main interface | `road_texture/ui/index.html`, `road_texture/ui/app.js` | Tab orchestration, requests and main application controls |
| Training | `app/training.py`, `dataset.py`, `images.py`, `analysis.py` | Priming, aligned training pairs, noise analysis; `/api/prime`, `/api/train`, `/api/pairs`, `/api/noise` |
| Memory and progress | `app/memory.py`, `routing.py`, `progress.py` | Recorded steps, recall, attempts and trees; `/api/memory/*`, `/api/progress/{jid}` |
| Road generation | `app/generation.py`, `streets.py`, `lanes.py`, `junctions.py`, `roadmarks.py` | `/api/generate`, `/api/recalculate`, junction and lane controls, marking previews |
| Surface edits | `app/surface.py`, `tiles.py`, `islands.py`, `highways.py`, `updates.py`, `decals.py` | Project/mark areas, islands, highway groups, partial texture updates, tiles and decals |
| Reusable objects / packages | `app/objects.py`, `library.py`, `placements.py`, `autoplace.py`, `curves.py`, `layout.py` | Import/metadata, packages, scatter, grid/curve/layout placement; `/api/objects/*`, `/api/packages/*`, `/api/scatter`, `/api/autoplace`, `/api/layout/*` |
| 3D scene and export | `ui/view3d.js`, `app/model3d.py`, `preview3d.py`, `bridges.py`, `pointcloud.py` | Scene meshes, placed objects, bridges, point clouds, GLB/export conversion; `/api/export3d`, `/api/export3d/convert`, `/api/bridges/*`, `/api/points` |
| Looks / skies | `app/looks.py`, related server routes | Looks/LUTs and imported skies/HDRIs; `/api/looks/*`, `/api/skies/*` |
| Large-area / patch workflow | `app/patches.py`, `tiled.py`, `coords.py`, `sat_analysis.py`, `caches.py` | Patch plans, focus/ground/model/ZIP routes, coordinate and cache utilities |
| Building integration | `app/buildings.py`, `building_model.py`, `building_road_scene.py`, `scene_buildings.py`; `ui/building.js` | Revision-aware designs → real mesh parts → stable reusable object → scene placements and refresh |

Paths beginning `app/` or `ui/` above are relative to `road_texture/`. Route presence and existing source are evidence of implementation; they are not proof of end-to-end validation with real training/generation datasets.

## Building-to-main-system contracts

`POST /api/buildings` validates and saves a source design. `POST /api/buildings/{id}/object` publishes or updates its linked reusable object while retaining object identity/settings. Placement transforms are resolved separately from source geometry. `POST /api/buildings/{id}/road-preview` makes a sample road scene; `/api/building-scenes/{id}/refresh` updates its sources while retaining placements. Export uses normalized geometry parts with material assignments and UVs.

Source modifications must not shift existing road-placement pivots unexpectedly. Roof overhangs and stair/guard additions are excluded from that pivot envelope. Hiding floors is an editor display preference and must not remove export geometry. Deleting a source building intentionally retains its reusable object.

## Next work

The user now intends to update the main system. The exact requested changes have not yet been specified. Continue from the current merged baseline rather than recreating the building editor or inferring a new feature scope. For the next request, trace its actual UI → server → processing → persistence/export path, use a separate `codex/` branch, and keep representative runtime tests isolated from user data.

Preserve existing training data, memory databases, assets and placements. Before editing persistence or formats, identify current consumers and old saved-data fixtures. For main-system behavior beyond the building integration, reproduce the affected path with representative inputs: current building checks alone do not validate a full trained road-generation session. Do not silently execute historical updater or downloader scripts from the imported archives.

The working local application currently uses port 8766. Follow the README for environment setup; a Python environment already exists in `.venv`. Refreshing browser scripts after updates may require Ctrl+Shift+R. Keep a running user's unsaved edits in mind when restarting or reloading.
