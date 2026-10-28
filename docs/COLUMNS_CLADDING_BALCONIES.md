# Draw and move architectural additions

Choose a hollow-room floor and click **Architecture**. A second toolbar appears underneath the main toolbar with **Columns**, **Balcony**, **Cladding**, and **Select / move**. Choosing a tool shows its properties on the right. Creation happens by dragging in the viewport; the earlier coordinate/host placement form and Add/Apply buttons have been removed.

## Columns

Choose **Columns**, then **Type: Interior** or **Exterior**.

- Interior: drag two opposite corners of a rectangular base anywhere inside a clear room floor.
- Exterior: start at the exterior face of a wall and drag along and outward from it. The wall face snaps the attached edge; the drag defines width and outward projection.
- Both types always follow the active storey's height. Height is shown as information and has no separate column height control. Existing explicit column heights also use their storey height.

Columns and balconies use a temporary plan view of the active storey. Right-drag pans and the wheel zooms. Finish drawing or Escape restores the prior camera and storey visibility. Grid snapping uses 0.1 m increments; Ctrl/Alt allows 0.01 m placement.

## Balconies

Choose **Balcony**, start on an exterior wall face, and drag outward to draw the slab's width and projection. The slab top aligns with the selected floor's finished elevation, including foundations. Slab thickness, material and optional three-sided railing are properties on the right. The wall side stays open. Use the Door tool for an access door.

## Cladding

Choose **Cladding** in perspective view. Orbit the view as needed, then drag a rectangle directly on an exterior wall. The drag sets the horizontal span, base above the floor and height. Material and thickness are properties on the right. Doors and windows automatically cut holes in the layer. Partial-height panels are supported.

## Moving and editing

Drag an existing addition to move it while Architecture is open, or use **Select / move**. Interior columns move within the clear room floors. Exterior columns and balconies remain snapped to outside wall faces. Cladding moves along and vertically on its host wall. Numeric size/material properties update the selected addition directly; there is no Apply step. Choosing a tool starts another addition. Delete selected removes the current addition; Undo restores it.

Green previews are valid; red previews explain a conflict. Release commits a valid gesture in one undo step. Invalid placements, cancelled drags, changes to the storey during a gesture, blocked openings and overlapping columns/slabs preserve the saved design. Room edits preserve safe wall attachment intervals; a cut that divides an addition or changes its host to a shared interior wall must be resolved by moving/removing that addition first.

Save/load, independent materials, storey duplication, reusable objects, source refresh, stable road placement pivots and GLB export include the additions. Features remain an optional schema-2 storey list; cladding's optional base_m adds partial-height placement. Floor materials remain independent.

This version uses rectangular columns, exterior cladding and rectangular balcony slabs with post/rail guards. Round column profiles, curved balconies, decorative rail assets and dragging cladding across a building corner to a different wall remain further work. Cladding can be redrawn on another wall. There is a limit of 128 additions per storey.

## Validation

188 distinct automated checks pass: 100 Python and 88 JavaScript. Python discovery reports 104 because four inherited baseline checks are discovered twice. Checks cover drawn/moved footprints, every exterior face, column height inheritance, partial cladding holes and elevation, invalid gestures, materials, topology rehosting, duplication/undo, browser/Python geometry parity, persistence, GLB export and stable road refresh.

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -p '*_test.py'
Get-ChildItem tests -Filter '*.test.mjs' | ForEach-Object { node $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }
```

Browser verification covers the second toolbar, Interior/Exterior type, actual drawing of both column types, a balcony and cladding, moving an interior column and cladding, and saved reload.

![Architecture drawing toolbar and cladding properties](screenshots/architecture-drawing.png)

![Column type and inherited height](screenshots/architecture-columns.png)
