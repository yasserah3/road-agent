# Step 5: independent finishes and the starter modular catalog

Implemented 27 October 2026. Dynamic creation now has separate interior/exterior wall finishes, per-wall overrides, a floor finish, and three original modular styles. These assignments survive resizing, undo/redo, save/load and reusable-object updates.

## Using it

Select a rectangular room and click **Finishes**, or open **Styles** in the bottom catalog. Choose **Brick Townhouse**, **Stone Studio** or **Coastal Render**. Applying a style changes the current room's wall/floor assignments and fitted corner/frame kit as one undoable operation; it preserves wall, room, footprint and opening IDs.

Properties provides **Apply to** (all four walls or one named wall), **Interior finish**, **Exterior finish** and **Floor finish**. Interior and exterior remain independent. The floor control always applies to the current room. All-wall controls display **Mixed finishes** when walls differ. A style can be customized afterward; selecting another style deliberately reapplies that style's full room palette. **Reset room finishes** removes its style and wall/floor overrides without deleting geometry, openings or future ceiling references.

Eight original procedural textures are included: ivory plaster, sage plaster, warm brick, sandstone blocks, chalk render, natural oak, slate tile and charcoal metal. They are project assets, not downloaded third-party art. Each texture has a physical tile size in metres. Default/unavailable references remain supported: unknown saved IDs are retained, previewed neutrally and identified in the inspector. Imported material editing and custom texture upload are later work.

## Catalog and geometry contract

`ui/building-catalog.json` is the single catalog authority shared by Python and JavaScript. It records pack → style → semantic slots, material IDs, physical dimensions, axes, anchors, seating offsets, cut/stretch permissions and compatible wall thickness. The original `starter-architecture` pack contains three styles, each with:

- `wall_short` (nominal 1 m) and `wall_long` (nominal 2 m): procedural surface modules that replace the corresponding wall face patches rather than add overlapping skins. Final pieces cut to fit; height may stretch, texture scale does not.
- `corner`: two fitted legs forming an exterior L trim at each corner; 0.05 m coverage, 0.008 m projection. This stays inside the existing 0.1 m corner-clearance rule for openings.
- `door_frame` and `window_frame`: original procedural members fitted within the existing wall cut and to the chosen facing, with depth capped by wall thickness and member size capped by opening size.

Walls' existing `materials.left` and `materials.right` fields remain authoritative: for the rectangular room traversal, left is interior and right is exterior. Room `materials.floor` binds the slab's top face; other slab faces use the style's exterior or legacy fallback. Caps/reveals use the exterior wall finish. An additive nullable `Room.style_id` stores the kit identity in schema v2. Existing designs receive a null default without a geometry conversion. Unstyled boxes and rooms retain their existing output path.

`style-model.js` and `app/style_model.py` generate matching semantic face descriptors: geometry, outward normal, UVs, material reference, roughness and slot identity. Wall face modules fit only the existing solid cut-wall regions, so they never cover door/window holes. UVs use wall station and height in metres; adjacent finish pieces share the same texture phase across their joins. World-planar coordinates cover caps, reveals and floor faces without degenerate UVs. Floor geometry and opening ownership remain unchanged.

`style-editor.js` is the interface adapter. `room-geometry.js` and Python room output obtain the style's corner/frame parameters. Generated mesh-piece indices never become saved design identity. This is an original procedural starter kit; imported arbitrary mesh packs and adaptive complex junctions are outside this slice.

## Persistence and export

Preview uses the same face descriptors and physical UVs as Python output, with independent textured materials on each wall side. Saved object parts now retain optional material, semantic surface, style-slot and roughness metadata alongside UVs and PNGs. Shared images are written/read once per image identity and deduplicated in the road object's glTF image table. Transparent window panes retain their existing alpha/BLEND behavior.

The structural footprint remains the object pivot; decorative corner trim and opening assets do not shift the building body. Updating materials retains reusable object ID, scale, rotation and source relationship. Conservative dimensions enclose the trim. Source/export revision checks also detect finish changes.

## Verification

```powershell
.venv\Scripts\python.exe tests/building_model_test.py
.venv\Scripts\python.exe tests/building_api_test.py
.venv\Scripts\python.exe tests/room_geometry_test.py
.venv\Scripts\python.exe tests/opening_geometry_test.py
.venv\Scripts\python.exe tests/style_geometry_test.py
node tests/building-model.test.mjs
node tests/room-model.test.mjs
node tests/opening-model.test.mjs
node tests/style-model.test.mjs
```

73 checks pass: 8 building-model, 16 API/baseline, 6 room-geometry, 7 opening-geometry, 7 style-geometry, 8 building JavaScript, 6 room JavaScript, 8 opening JavaScript and 7 style JavaScript cases. Style checks cover every wall direction, separate side bindings, exact face coverage, nondegenerate physical UVs, bounded module lengths, five slot roles, catalog image dimensions, resize/history preservation, neutral unavailable references, Python/browser descriptor parity, source round-trip, textured object persistence, image deduplication and glTF export. The existing FastAPI HTTPX adapter warning remains upstream; checks pass.

Browser verification uses `.dev-workspace`: apply all three styles, override interior/floor, assign one exterior wall, inspect mixed values, undo/redo, resize with openings, reload and update the reusable object. See `docs/screenshots/dynamic-creation-step5.png`. User datasets are not used for verification.

Next milestone: complete the road-scene integration slice with the styled room, multiple placements, source updates and actual supported export.
