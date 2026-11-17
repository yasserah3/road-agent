# Building studio redesign: PropHaus reference mapping

Reviewed 17 November 2026: all 17 supplied links, including their anchored sections,
and the [HausTools Fab listing](https://www.fab.com/listings/4ee55208-a11b-4d5b-ab36-c82b290ed0b6).
The toolbar and catalog screenshots were also inspected. These are workflow
references; the implementation uses Road Agent's own code, meshes and materials.

![Building studio first-stage workspace](screenshots/building-tools-stage1.png)

## Delivered: tool workspace and direct editing

The Buildings workspace now has a compact Plot / Walls / Room / Roof / Platform /
Fence / Stairs / Edit strip, followed by Openings / Clad / Material / Buildings.
The active tool controls the bottom catalog. Floor navigation, Ground floor and
Add floor stay visible. Existing foliage and asset documents keep their own
editors. The legacy controls remain internal adapters so existing designs and
geometry keep working; there is no second mode strip competing with these tools.

- Draw/redraw a saved plot boundary, with exact dimensions in Properties. Resizing
  does not move or remove existing geometry. A plot can be drawn before a room.
- Drag platforms in the viewport. Existing deck union, supports, finishes and
  foundation settings are reused in both the preview and GLB output.
- Drag fence runs; a run beginning at another run's endpoint extends that same
  fence identity. Closing back onto its first corner closes the loop without a
  duplicate point. Shift draws a rectangular fence. Invalid runs commit nothing.
- Paint one side of a structural wall, or a room floor, from a material palette.
  Dragging collects surfaces into one undo operation. Shift extends to the
  contiguous straight run, Shift+Alt to the room interior or exterior, and Ctrl
  resets the selected surfaces. Hover/stroke outlines show the wall faces targeted.
- Room on an existing floor starts room subdivision, rather than creating a new
  storey. Walls also supports Shift-drag to temporarily draw a room partition.
- F flips the next opening before placement, or the selected opening afterwards.
  Ctrl-click removes a placed opening. Existing move, slide, copy and property
  controls remain available.
- Active-and-below is the initial storey visibility. Existing floor matching,
  independent heights, stairs/stairwell cuts and four roof forms remain usable.

All these changes use the existing save queue, history, schema, object library
and GLB pipeline. Plot boundaries are editor data, not extra exported geometry.
They do not yet gate every drawing tool or move/rotate the whole building.
Platform height remains an explicit setting; drawing a platform does not
silently raise the building. Fences remain site-level, square-grid railings.
The material brush currently targets structural walls and room floors, not all
roof, stair and authored mesh slots.

## Delivered: walls first, rooms found (stage 2, first part)

The Walls tool now works like the reference: walls come first and rooms are found.

- **Drawing runs:** click, click or drag. A run snaps to one of eight directions (square or 45°) and lands on the grid. A length readout follows the cursor. Clicking the start point again, or Esc, cancels.
- **Rooms from loops:** runs are split where they cross or meet, and overlaps merge. Every closed loop that can hold a room (at least 0.5 m clear) becomes a room with a floor. Walls that close no room stay as open runs.
- **Rooms keep their identity:** a room split by a new wall keeps its id, name and finishes in the larger part. Walls keep their ids and finishes, and doors and windows ride their walls. A door on a wall that no longer bounds a room is removed and reported; Ctrl+Z brings it back.
- **Modifiers** (they re-route the gesture live):
  - Shift + drag: a room.
  - Ctrl + drag: delete the wall pieces under the line.
  - Ctrl + click, click: delete the stretch between the clicks.
  - Shift + Ctrl + drag: delete every wall inside the rectangle, previewed in red.
- **Room tool:** drag a rectangle. Ctrl + drag erases inside it.
- **Plot:** walls and rooms stay inside the plot.
- **Detached structures:** separate rooms may share a floor, so one plot can hold several buildings.
- **Top view:** a Top button gives a plan view for drawing.
- **Edit widget beside a selected room:** rotate left, Move, rotate right, Copy, Add floor, Delete.
  - Move and Copy carry a ghost that follows the cursor. `,` / `.` turn it; click drops it; Esc cancels.
  - The room's own walls, doors and windows go with it. A wall shared with a neighbour stays.
  - `,` / `.` also turn the selected room, and Del deletes it.

Code: `ui/wall-graph.js` (pure model, tested in `tests/wall-graph.test.mjs`), `ui/wall-tool.js`, `ui/room-widget.js`. Open runs are stored as plain workshop walls (ids start with `run_`), which export as before.

Not yet: rooms with 45° walls (such loops stay open runs for now), room hide, dropped (garage) floors, ceiling height override, the wall push/pull arrow, and doors and windows on open runs.

## Reference coverage and remaining work

| Reference | Implemented foundation / existing capability | Further parity work |
|---|---|---|
| [Walls](https://docs.prophaus.co.uk/building/walls/) | Room partitions, room gestures, modular free walls, snapping, preview and undo | Unified wall graph, arbitrary closed-loop room discovery, 45° mitres, modifier erase gestures |
| [Openings](https://docs.prophaus.co.uk/building/openings/) | Real wall cuts; frame/glass; move, slide, copy, delete, F flip | One authored-piece catalog, chained placement, corner occupancy, gable openings |
| [Floors](https://docs.prophaus.co.uk/building/floors/) | Room floors, upper slabs and stairwell holes | Dropped garage floors, per-room ceiling behavior and ceiling paint |
| [Roofs](https://docs.prophaus.co.uk/building/roofs/) | Flat, gable, hip, shed; pitch, overhang and finishes | Half hip, room-specific roofs, joined envelopes/valleys, gutters, downspouts, dressed attic interiors |
| [Stairs](https://docs.prophaus.co.uk/building/stairs/) | Straight/L/U/spiral, fitted storey rise, rails, floor cuts, editable properties | Flight/landing handles, auto-fit against walls/decks, porch steps, authored rail/stairwell styles |
| [Platforms](https://docs.prophaus.co.uk/building/platforms/) | Direct rectangle drawing, merged deck output, supports and settings | Connected outline handles, style-owned heights, automatic foundation lift, roofed porch finishing |
| [Fences](https://docs.prophaus.co.uk/building/fences/) | Direct runs, endpoint joining, Shift rectangle, loop closure, independent settings | Click-click placement, run handles, erase gestures, rim snapping and stair landing gaps |
| [Storeys](https://docs.prophaus.co.uk/building/storeys/) | Persistent floor stepper, matching outline below, independent elevations/heights, active-and-below visibility | Separate connected structures per plot, default empty upper floor coverage and top-floor removal workflow |
| [Materials](https://docs.prophaus.co.uk/finishing/materials/) | Catalog swatches, face/run/connected scope, erase, drag with one undo | User palette groups/overrides and paint for every roof/stair/ceiling/authored-piece slot |
| [Baking](https://docs.prophaus.co.uk/finishing/baking/) | Existing Use as object / Update object and GLB export retain editable source | Batch bake/manage UI, dirty/baked status, reusable mesh pools and update propagation across placed copies |
| [Panel fences](https://docs.prophaus.co.uk/building/fences/#panel-fences) | Supplied procedural rail system remains intact | Panel length fitting, variations, poles at joints, front/back flip and authored panel slots |
| [Storey heights](https://docs.prophaus.co.uk/building/storeys/#storey-heights) | Existing explicit storey height changes move floors above | Height and ceiling height derived from assigned wall styles |
| [Selecting a room](https://docs.prophaus.co.uk/building/rooms/#selecting-a-room) | Existing room selection, joined-room properties, subdivision and deletion | Unified move/rotate/copy widget, edge extrusion, hide/drop floor, ceiling override UI |
| [Clad by dragging](https://docs.prophaus.co.uk/finishing/cladding/#clad-by-dragging) | Room styles and modular wall kits remain available under Clad | Per-face cladding assignments, drag stroke, scope/erase and independent mesh dressing versus paint |
| [Drawing a plot](https://docs.prophaus.co.uk/building/plots/#drawing-a-plot) | New persisted plot drawing/redrawing and exact dimensions | Plot-local terrain height, bounds for every draw tool, whole-building move/rotate/isolate |
| [Opening options](https://docs.prophaus.co.uk/authoring/openings/#options) | Existing procedural frames and modular kit metadata | Authoring bundle editor: wall/frame/extras, sockets, hole inset, categories, On Corners, adaptive/pair attachments |
| [Cladding run ends](https://docs.prophaus.co.uk/authoring/cladding/#run-ends) | Existing starter corner and opening trim | Semantic 1/2/3 m slots, 45° corners, per-face run boundaries, start/end caps and stair trim runs |

## Implementation sequence

1. **Complete here:** tool workspace, direct site gestures, structural surface
   paint, persistence, undo and regression coverage.
2. **Wall/room topology:** unify free walls and room boundaries, enforce plot
   space consistently, support 45° junctions and room loops. Add room transforms
   without losing openings, style assignments or stable IDs.
3. **Pack authoring and dressing:** versioned semantic kit specifications, opening
   bundles and per-face cladding, panel fences, run caps and style-driven heights.
4. **Assemblies and output:** joined roofs/attics, platform/stair/fence connections,
   all-surface paint, batch bake/manage and shared output resources.

Do not mark a feature complete merely because its toolbar button or catalog
exists. Each next feature needs model/schema support, matching browser/server
geometry, undo, save/reload, and GLB/HTML output checks. Preserve existing design
IDs and coordinate conventions (metres, Y up, front −Z). Unreal-specific output
such as Level Instances maps to our saved-object/scene instancing system; it
cannot be copied literally into this browser/Python application.

## Validation

`node --test tests/*.test.mjs`

`PYTHONPATH=tests .venv/bin/python -m unittest discover -s tests -p '*test.py'`

402 Python tests and 165 JavaScript tests passed.

Headless Chromium exercised plot → room → platform → connected fence → paint →
undo/redo → opening flip/place → upper floor → roof, saving the design, switching
creation categories, and 1440/900/650 px layouts. Model tests cover atomic invalid
site strokes, plot redraw without geometry changes, connected fence identity,
loop closure and paint scope/reset without geometry or identity changes.
