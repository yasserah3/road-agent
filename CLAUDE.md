# CLAUDE.md — Road Texture Agent (`road-agent`)

Guide for continuing development on **Road Texture Agent**, a FastAPI + Three.js 3D architectural/road scene editor.

## Repository Structure
- `road_texture/server.py` — FastAPI backend entrypoint (`uvicorn server:app` from `road_texture/`).
- `road_texture/app/` — Backend modules:
  - `imported_scene.py` — Imported 3D scenes, layers, batch duplicate (`instance` flag), batch delete, session trash restore.
  - `cleanup.py`, `session_trash.py`, etc.
- `road_texture/ui/` — Frontend ES modules & UI:
  - `index.html` — Main shell, tabs (`#pane-view3d`), topbar (`#cleanupBtn`, `#shortcutsBtn`).
  - `view3d.js` — Three.js WebGL2 viewport, `ACC` frame accumulator, `sceneTransformControls`, Blender-style silhouette outline, Box/Circle/Lasso selection, `Shift+Drag` duplicate / `Alt+Shift+Drag` instance, physical sky & `setTime()`.
  - `imported-scene-editor.js` — Scene Layers UI, `#sceneTransformBar` (with Blender-style Select popover), instant live delete/restore (`removeSceneLayersLive`, `applySceneLayerPatch`).
  - `meshlet-lod.js` & `meshlet-worker.js` — Nanite-style meshlet DAG LOD, frustum/cone culling, parallel Web Worker builder, `clusters` & `triangles` debug views.
  - `smart-search.js` — Smart search bar (`Ctrl+K`, action `sys.search`, `#smartSearchBtn`): indexes tabs, panels, buttons, controls, shortcut actions & console commands; live control proxies in results; opens the result's tab and unfolds its section.
  - `value-reset-undo.js` — Classic script: `window.__rtaUndo` (`push(fn, meta)`, `pop`, `remove(fn)`, `clearTag`) and the capture Ctrl+Z listener; value inputs push on commit; checkboxes, radio buttons, `<select>` and colour inputs push on a trusted `change` (previous state taken on pointerdown/focusin/keydown), undo restores it and dispatches input + change; `[data-no-undo]` opts out.
  - `shortcuts.js` — Global keyboard shortcut manager, `Shortcuts` modal beside `Clean up`, `Default` / `Blender` / `3ds Max` / custom presets (`localStorage` key `rta.shortcuts.v1`).
  - `plants-3d.js` — Instanced foliage/array fields and exact `InstancedMesh` raycast picking.
  - `console-commands.js` — Command console (`meshlet ...`, `isolate`, `frame`, `view ortho`, `fps` / `fps on|off` → `window.rta3DFps` overlay `.rta-fps` in `#view3d`, `localStorage` `rta.view3d.fps`, etc.).
  - `object-editor.js` + `mesh-edit-ops.js` — Object editor window (Edit mode / UV / Materials / Material package). Edit mode: Vertex/Edge/Face selection; a `TransformControls` gizmo on the selection's vertices with Move / Rotate / Scale (`data-gizmo-mode`, `setGizmoMode`; `startMove`/`dragMove`/`endMove` apply the pivot's change since the drag began to each vertex's start position in world space, the pivot is reset to no rotation / scale 1 after each drag; one undo step per drag, a click on the gizmo is not a pick via `editVP.claimed()`); each editor undo step (`pushUndo` entry `{idx, geo, global}`) is also on the shared `window.__rtaUndo` stack tagged `object-editor` (Ctrl+Z; the Undo button removes the same step with `__rtaUndo.remove(fn)`; cleared on close), Hide / Unhide all are undoable too; Hide (`H`) / Unhide all (`Alt+H`) — face hides itself, edge the polygons on it, vertex every polygon around it; `hiddenFaces[partIdx]` (triangle ids) is view-only: the edit view's materials discard faces with attribute `rtaHide`, picks/overlays/Select all skip them, edits and undo carry them (same ids when the triangle count is unchanged, else matched by corner positions), never saved. Edits stay in the editor's own geometry copies until **Save to scene** (`data-edit-apply` / `data-uv-apply` → `applyToLiveScene()`, returns true when saved): any edit sets `dirty` (buttons red with ` *`, `beforeunload` guard); undo steps keep `wasDirty` so undoing back to the saved state is clean (`markApplied()` sets it true on all steps); closing while dirty (× or dialog cancel) opens the `.oe-ask` prompt: Save (closes only if saved) / Discard / Cancel. The dialog sets `data-rta-keys="H Alt+H"`, which `shortcuts.js` leaves to it.
  - `decals-3d.js`, `parallax-editor.js`, `smart-cleanup.js`.

## Git & Verification Workflow
1. Always branch from `main`: `git checkout -b <type>/<name>`.
2. Run syntax checks before committing:
   - `node --check road_texture/ui/<modified>.js`
   - `python3 -m py_compile road_texture/app/<modified>.py`
   - `git diff --check`
3. Verify changes with headless Playwright against `uvicorn server:app --host 127.0.0.1 --port 8797` (cwd `road_texture`). Note: in headless Chromium under SwiftShader, prefer `el.click()` inside `page.evaluate` when `#pane-view3d` is active to avoid Playwright's animation-stability timeout.
4. Open a PR (`gh pr create --base main --head <branch>`), merge (`gh pr merge --merge --delete-branch`), and sync `main` (`git checkout main && git pull --ff-only origin main`).

## Key Implemented Systems & Conventions

### 1. Meshlet Cluster DAG (`meshlet-lod.js`, `meshlet-worker.js`)
- `DEFAULT_MESHLET_SETTINGS` (`rta.meshlet.settings.v2`): `enabled: false`, `minTriangles: 15000`, `clusterTriangles: 96`, `errorMovingPx: 1.5`, `errorStillPx: 1.0`, `frustumCull: true`, `coneCull: true`, `maxLevels: 4`, `debugView: 'off'`.
- `meshlet view clusters` / `meshlet view triangles` auto-enable meshlets and use `effectiveMinTris = 1` (including `InstancedMesh` and `InterleavedBufferAttribute` meshes) so all scene meshes are visualized.
- `buildGroupDAG` compacts vertices per cluster merge ($O(\text{cluster})$) and runs in parallel across up to 6 Web Workers (`meshlet-worker.js`).
- `update()` uses pre-allocated scratch buffers, $O(1)$ per-cluster triangle bucket counts, and 32-bit FNV-1a `cutHash` caching to skip unchanged GPU index uploads.
- `view3d.js` sets `accDirty = true` whenever `meshletCtrl.update(...)` returns `true`.
- Build progress: `build()` fires `rta-meshlet-build-start` {token,total,tris}, `rta-meshlet-progress` {token,done,total} (≤ every 250 ms), `rta-meshlet-build-stopped` {token} when cancelled, `rta-meshlet-built` {...stats, token, ms}. `view3d.js` shows them in the `.rta-meshlet-badge` under the fps counter (amber while building, green "Meshlets ready" for 4 s, then hidden); `console-commands.js` prints start, 25/50/75 %, ready (with seconds) or stopped.
- The active index buffer is cached per geometry (`activeCache`) and reused across off/on and rebuilds: three never frees the GPU buffer of an index that is swapped out, so a new one per build piled up in graphics memory. Turning meshlets on calls `heavyLod.release()` (its levels are unused then); `heavyLod.apply()` neither scans nor builds while off. Shared-material drawing stays on with meshlets (they take only meshes ≥ `minTriangles`; a mesh whose index meshlets swap is drawn on its own), except in a meshlet debug view, which turns it off and disposes the batches.

### 2. Selection, Outlines & Duplication (`view3d.js`, `imported-scene-editor.js`, `plants-3d.js`)
- **Selection Modes**: `Tweak` (click), `Select Box` (marquee), `Select Circle` (brush), `Select Lasso` (freehand) via the Blender-style popover on `[data-st-mode="select"]`. Supports `Shift` (add) and `Alt` (subtract).
- **Blender Silhouette Outlines**: `renderBlenderSelectionOutline()` renders a screen-space mask + 2 px edge shader after `ACC.present` / `composer.render` — active (last selected) object in bright blue (`#3b82f6`), previously selected objects in dark blue (`#1e3a8a`), visible from any angle.
- **Array Picking**: `collectVisibleLayerScreenBounds()` emits per-mesh and per-instance boxes; `plants-3d.js` `pick()` raycasts actual visible `InstancedMesh` geometry so clicking between array items never selects the array.
- **Shift+Drag / Alt+Shift+Drag**: Dragging Move/Rotate/Scale gizmos with `Shift` clones and duplicates immediately; `Alt+Shift` creates a linked instance (`instance_of`, sharing geometry/materials).
- **Instant Delete & Undo**: `deleteLayersByIds`, `batchDelete`, and `restoreDeletedObjects` use `removeSceneLayersLive` and `applySceneLayerPatch` fast-cloning instead of rebuilding the full scene GLB.

### 3. Shortcuts & Presets (`shortcuts.js`)
- Mounted beside `#cleanupBtn` as `#shortcutsBtn` (hotkey `F1`).
- Default transform hotkeys: `0` = Select, `1` = Move, `2` = Rotate, `3` = Scale, `Q` = Cycle Select Mode, `X` = World/Local, `V` = Whole/Individual.
- Ignores keystrokes when focus is inside `<input>`, `<textarea>`, `<select>`, or `[contenteditable]`.

### 4. Physical Sky & Time-of-Day (`view3d.js`)
- `skyFor()` builds `1024×512` maps in `sky_worker.js`; `prewarmPhysicalSkies()` pre-warms `day`, `golden`, and `dawn` in the background after 3D init.
- `nightEnvCache` caches Night PMREM and `horizon()` avoids synchronous `readRenderTargetPixels` stalls.
- Street-lamp `SpotLight`s are hidden by day (keeping them costs ~25% frame time); `prewarmLampShaders()` compiles the night (lamps-on) shaders by day in the background, again whenever `renderer.info.programs` changes, only after 1.5 s without input (`lastInput`) so orbiting never compiles.
- Shadows: three r186 removed `PCFSoftShadowMap` — use `PCFShadowMap` (softness = `shadow.radius`). With `sunCascades` the sun must not cast its own shadow. Light panel `#shadowQuality` (`LIGHT.shadowQ`: low/medium/high/ultra) calls `sunCascades.setQuality(sizes, radius)`. While the view moves (with `VIEW.dynRes`, not during captures/web export/photo) `draw()` calls `sunCascades.update({budget:1, margin:1.15})`: one cascade a frame takes its new fit (longest waiting first); a new sun direction or an unfitted cascade (`refresh()`) refits all; at rest `update()` refits all at the normal margin.
- Speed: `draw()` returns early (just `ACC.present`) when the camera (`cameraMoved()`), drawing size (`bufferResized()`) and `accDirty` are unchanged and `ACC.done` — no mirror/shadow/meshlet work at rest. View `#viewDynRes` "Faster while moving" (`VIEW.dynRes`): `dynResolution()` lowers `composer.setPixelRatio` to 50–100% while moving (aims ≥30 fps), full again at rest; fps overlay shows `res NN%`.
- Console `fps probe` (`window.rta3DProbe`, `fpsProbe()` in view3d.js): orbits ~2.5 s per test (≥15 frames) with one part skipped via `PROBE.skip` (shadow redraw, reflections, plants, clouds, meshlet), post passes off, or `PROBE.res` half resolution; prints fps / ms / JS ms / draw calls / triangles per test, the GPU name, and the biggest cost. Restores camera, passes, `renderer.info.autoReset`, resolution.
- Simplify far detail (`heavy-lod.js` + `heavy-lod-worker.js`, View `#viewHeavyLod`, `VIEW.heavyLod`): plain meshes ≥ 50k tris in `world` (indexed, or non-indexed welded in the worker; one material, no morphs/skinning/instancing) get meshoptimizer levels (error-bounded: 0.1/0.4/1.6/6% of mesh size, chained; up to 3 workers; compacted before simplifying, kept only while surface area stays within 3% so strands/grass never thin out; the level geometry shares the original's `attributes` object) built in a worker; `draw()` swaps `mesh.geometry` to the coarsest level under 0.5 px error only for the frame; a replaced/edited position or index buffer drops the levels at once (`lodBack()` in the `finally`), so picking/exports/captures see the original. Off while meshlets are on, during captures, web export and path tracing.
- Shared-material drawing (`batch-draw.js`, part of `VIEW.dynRes` "Faster while moving", probe skip `PROBE.skip.batch`): plain opaque single-material meshes ≤ 10k tris in `world` (built-in material types; shader hooks only if marked `fn.rtaBatchSafe`, as the sun-cascade and reflection-probe hooks are; no custom `onBeforeRender`, morphs, skinning, instancing, interleaved attributes, mirrored transforms) are grouped by material + depth materials + shadow flags + renderOrder + layers + attribute signature into one `THREE.BatchedMesh` each (≤ 4 M copied vertices in all, biggest groups first), built at rest (`idle()`, ~6 ms a frame). Only frames where the camera moved use them: `apply(world, scene)` hides the members and adds the batches to `scene`; `unbatch()` shows the originals again before `renderBlenderSelectionOutline` and in the `finally`. A member whose material/geometry buffers/flags change is drawn on its own at once and its group is rebuilt at rest. A new shader hook that changes the vertex position must handle `USE_BATCHING` before it may be marked safe.
