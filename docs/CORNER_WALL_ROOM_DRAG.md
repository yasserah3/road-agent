# Corner and wall room drawing

Dynamic creation → **Walls** now defaults to **Room from corner / wall**.

1. Start with a hollow room and enter Walls. The active storey opens in plan view.
2. Drag diagonally from an existing corner into its floor: two new walls close a new room against the two existing sides.
3. Drag diagonally from a point along an existing wall: three new walls close a room against that wall. The start point is one corner of the new room's base edge; the endpoint is its opposite corner.
4. Release a green preview to commit. Red previews explain invalid geometry. Repeat to divide the remaining floor. The drag direction selects the containing side of a shared wall.
5. Choose **Finish drawing**, select a room, then choose its **Floor finish**. Click a floor in Select mode or use **Selected room**. Each room owns its floor material. The remaining L/U-shaped space is one actual room with its own finish.

**Straight partition** remains available in Drawing mode for cuts across rectangular rooms. Grid/junction snapping follows the existing Snap controls; Ctrl/Alt allows finer placement. Finish drawing/Escape restores the previous camera and storey visibility. Undo/redo includes topology and finishes.

The building footprint stays unchanged when carving. Boundary walls share identities and opposite side references; opening positions and safe wall-side overrides survive boundary segmentation. Cuts through openings, intersections, disconnected leftovers, holes, outside drags and corridors below 0.5 m clear width reject without changing the design. New rooms inherit the source room's style and floor assignment, which can then be changed independently.

Remove shared partition merges both connected polygon rooms and keeps the selected room's finish. It removes all shared boundaries and their hosted openings between that pair. Deleting a room instead leaves its floor area empty; the foundation and deck clipping follow the resulting outline. Floors, site features, duplicated storeys, saved sources, reusable object updates and road GLB exports all use the polygon coverage. Slab implementation cells do not display false wall outlines in the editor.

Scope: horizontal/vertical room boundaries and rectangular drags inside existing rooms. Diagonal walls, floor holes/courtyards, arbitrary freehand networks and wall reshaping are further work. Add joined room still requires a rectangular selected room. Straight partition requires a rectangular containing room; use corner/wall mode in shaped rooms.

## Verification

161 distinct checks pass: 90 Python and 71 JavaScript. Python discovery reports 94 because it also discovers four inherited baseline checks twice. New checks cover every corner and wall direction, repeated drags in shaped rooms, shared-wall side selection, invalid edits, opening preservation, independent floor coverage/materials, merge/undo/delete, other storeys/site data, browser/Python geometry parity, persistence, GLB materials and stable road placements after source updates.

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -p '*_test.py'
Get-ChildItem tests -Filter '*.test.mjs' | ForEach-Object { node $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }
```

Browser verification used an isolated workspace: actual two-wall corner drag, three-wall wall drag, separate sandstone/slate/oak floors, saved reload, and return to drawing. Screenshot:

![Two dragged rooms with separate floors and a shaped remainder](screenshots/corner-wall-room-drag.png)

This change stacks on the interior partition PR (#9), which stacks on Step 8 (#8). Merge dependencies first and retarget to main when ready.
