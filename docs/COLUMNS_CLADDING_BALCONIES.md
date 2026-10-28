# Draw and move architectural additions

Choose a hollow-room floor and click **Architecture**. A second toolbar appears underneath the main toolbar with **Columns**, **Balcony**, **Cladding**, and **Select / move**. Architecture opens in Top view. Use **Free view** on that toolbar to orbit, then **Top view** to return; the free camera position is remembered. Choosing a tool shows its properties on the right. Creation happens by dragging in the viewport; the earlier coordinate/host placement form and Add/Apply buttons have been removed.

## Columns

Choose **Columns**, then **Type: Interior** or **Exterior**.

- Interior: drag two opposite corners of a rectangular base anywhere inside a clear room floor.
- Exterior: start at the exterior face of a wall and drag along and outward from it. The wall face snaps the attached edge; the drag defines width and outward projection.
- Both types always follow the active storey's height. Height is shown as information and has no separate column height control. Existing explicit column heights also use their storey height.

Architecture uses a temporary Top view of the active storey, with Free view available for every tool. In Free view, drag empty space to orbit; dragging on the active floor or a wall draws with the selected tool. Right-drag pans and the wheel zooms. Finish drawing or Escape restores the prior camera and storey visibility. Grid snapping uses 0.1 m increments; Ctrl/Alt allows 0.01 m placement.

## Balconies

Choose **Balcony**, then **Type: Exterior** or **Interior**.

- Exterior: start at the exterior wall face and drag outward. The slab projects outside the building and has optional railing along the three open edges.
- Interior: drag inward from the outside wall, or drag from inside the room back to that wall. One rectangle edge must meet the façade. The room walls recess to the balcony boundary: side walls meet the new back wall, and the front edge stays open with an optional guard. The balcony has a separate floor material.

Both slab tops align with the selected floor's finished elevation, including foundations. Slab thickness, material and railing are properties on the right. Existing façade doors/windows within a recess move to its back wall while retaining their identities and facing. Moving or resizing the balcony carries those back-wall openings with it. Changing Interior to Exterior or deleting an interior balcony heals the room and restores its back-wall openings to the façade. Side-wall openings must be moved or removed before changing the recess footprint. Undo restores the entire operation.

Recessed balconies are actual closed room-plan regions with an open front in the generated wall mesh. Their parent room remains L/U-shaped, with no duplicate balcony floor or wall volume. The recessed wall faces count as exterior for finishes and hosted decoration. Changes to material or railing preserve the existing room and wall geometry. Features hosted on walls that a footprint change removes must be moved/removed first.

## Cladding

Choose **Cladding**, then switch to **Free view**. Orbit the view as needed, then drag a rectangle directly on an exterior wall. The drag sets the horizontal span, base above the floor and height. Material and thickness are properties on the right. Doors and windows automatically cut holes in the layer. Partial-height panels are supported.

## Moving and editing

Drag an existing addition to move it while Architecture is open, or use **Select / move**. Interior columns move within the clear room floors. Exterior columns and balconies remain snapped to outside wall faces. Cladding moves along and vertically on its host wall. Numeric size/material properties update the selected addition directly; there is no Apply step. Choosing a tool starts another addition. Delete selected removes the current addition; Undo restores it.

Green previews are valid; red previews explain a conflict. Release commits a valid gesture in one undo step. Invalid placements, cancelled drags, changes to the storey during a gesture, blocked openings and overlapping columns/slabs preserve the saved design. Room edits preserve safe wall attachment intervals; a cut that divides an addition or changes its host to a shared interior wall must be resolved by moving/removing that addition first.

Save/load, independent materials, storey duplication, reusable objects, source refresh, stable road placement pivots and GLB export include the additions. Features remain an optional schema-2 storey list. Cladding's optional base_m adds partial-height placement. Interior balconies use balcony_type plus balcony_room_id and balcony_parent_id references to their real room topology; legacy balconies default to Exterior. Floor materials remain independent.

This version uses rectangular columns, exterior cladding and rectangular balcony slabs with post/rail guards. Round column profiles, curved balconies, decorative rail assets and dragging cladding across a building corner to a different wall remain further work. Cladding can be redrawn on another wall. There is a limit of 128 additions per storey.

## Validation

210 distinct automated checks pass: 108 Python and 102 JavaScript. Python discovery reports 112 because four inherited baseline checks are discovered twice. Checks cover drawn/moved footprints, every exterior face, column height inheritance, partial cladding holes and elevation, invalid gestures, materials, topology rehosting, duplication/undo, browser/Python geometry parity, persistence, GLB export and stable road refresh.

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -p '*_test.py'
Get-ChildItem tests -Filter '*.test.mjs' | ForEach-Object { node $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }
```

Browser verification covers inward balcony drawing from inside the floor, both balcony types and conversion, façade recession and door movement, saved reload, free orbit without drawing, and Top/Free round trips. Earlier verification covers column types, column/cladding drawing and movement.

![Interior balcony in free view](screenshots/recessed-balcony-free.png)

![Interior balcony in top view](screenshots/recessed-balcony-top.png)

![Column type and inherited height](screenshots/architecture-columns.png)
