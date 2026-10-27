# Step 4: hosted doors and windows

Implemented 27 October 2026. Rectangular rooms now support real wall cuts, door frames with open leaves, and window frames with transparent glass. The design remains schema v2; openings are stable records hosted by wall ID.

## Using the tools

Select a rectangular room in Dynamic creation. Choose **Door** or **Window**, point at a wall and click to place. A wireframe preview is green for a valid placement and red for a conflict; the viewport explains the reason. Grid snapping places the offset in 0.1 m increments; Ctrl/Alt bypasses it to 0.01 m. Escape cancels placement. Each click creates one opening and returns to Select.

Click a frame, leaf or glass pane to select it, or choose it in Properties under **Doors & windows**. Edit host wall, distance from the wall's start, width, height, window sill and facing. **Flip facing** changes inside/outside. **Duplicate** finds free space on the same wall; **Delete opening** restores the solid wall. Delete on the keyboard acts on the selected opening when focus is outside a form field. Undo/redo captures the complete opening operation and selection.

Default door: 1 m wide, 2.1 m high, floor-level sill. Default window: 1.2 × 1.2 m with a 0.9 m sill. Doors are deliberately displayed open at a fixed 90 degrees so the opening is visible. There is no interactive swing-angle control in this milestone. Frames and leaves are original procedural placeholders; imported styles, hardware and catalog assets follow later.

Room resizing, redrawing and wall-thickness edits preserve opening identity, wall ownership and its absolute station from the wall start. Height changes retain sill/height. An invalid change is rejected before changing the model; the inspector explains the problem. Deleting an entire floor deletes its owned walls and openings as one undoable operation. Wall splitting/merging is not an available operation yet.

## Placement rules

Both browser commands and Python API validation enforce:

- At least 0.1 m between the opening and either inside corner: centerline station must lie between `wall thickness / 2 + 0.1` and `wall length - that margin - opening width`.
- At least 0.1 m of wall above an opening.
- Doors begin at sill 0 m; windows have at least 0.1 m below them.
- At least 0.1 m horizontal separation between openings on one wall. Vertically stacked openings are intentionally unsupported in this first slice.
- Existing dimension limits, finite values, stable IDs and same-storey wall references remain enforced.

The four centerlines run Front → Right → Back → Left around the room. Offset follows the host wall's start-to-end direction. Left-facing assets are on the room's inside; right-facing assets are outside. Invalid API saves return HTTP 400 and preserve the saved source. Unsupported room topology still rejects export before touching an existing object's files.

## Geometry and export

`opening-model.js` and `app/opening_geometry.py` define the same cut/frame/leaf/glass contract. The room engine divides each wall along opening edges and emits only solid horizontal spans and the wall below/above each opening. No wall geometry occupies the opening volume; the cut passes through the full wall thickness and contains reveal faces. The slab remains unchanged.

Frames sit within the cut, toward the chosen wall face. Doors have two jambs and a head, with an open leaf. Windows add a sill frame and a thin glass pane. Transparent panes use alpha in saved parts and `alphaMode: BLEND` in the road object's glTF material. Browser and exported geometry match across all four wall directions, both facing choices and translated storey elevations. Mesh pieces are generated output; design identity stays on the host wall and opening records.

Export centers on the structural footprint rather than an open door leaf. Flipping a door outside therefore does not shift the building body when updating placed objects. Reported horizontal extents conservatively enclose all parts around that fixed pivot. Existing box and room object identities, scale and rotation are preserved.

The floor-plan catalog now includes opening breaks, frames, panes and the open door leaf as schematic glyphs. Standalone wall runs, joined room topology, stacked openings, asset libraries and interactive hinge angles remain outside this milestone.

## Verification

Run from the repository root:

```powershell
.venv\Scripts\python.exe tests/building_model_test.py
.venv\Scripts\python.exe tests/building_api_test.py
.venv\Scripts\python.exe tests/room_geometry_test.py
.venv\Scripts\python.exe tests/opening_geometry_test.py
node tests/building-model.test.mjs
node tests/room-model.test.mjs
node tests/opening-model.test.mjs
```

57 checks pass: 8 building-model, 14 API/baseline, 6 room-geometry, 7 opening-geometry, 8 building JavaScript, 6 room JavaScript and 8 opening JavaScript cases. New coverage checks actual voids and removed volume, outward normals, glass alpha/export, parity, atomic invalid edits, duplicate space checks, resize constraints, delete restoration, history and fixed export pivot. The existing FastAPI adapter emits an upstream HTTPX deprecation warning; tests pass.

Browser verification in `.dev-workspace`: place a door/window, reload, select/move/flip, duplicate/delete/undo/redo, reject overlapping placement and room shortening, cancel with Escape, update the reusable object. `docs/screenshots/dynamic-creation-step4.png` records the verified result. User datasets were not used for these tests.

Next milestone: independent inside/outside materials and a minimal original modular style catalog.
