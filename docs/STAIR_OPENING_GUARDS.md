# Upper-floor stair-opening guards

In **Dynamic creation → Architecture → Stairs**, select a staircase and scroll to **Upper-floor opening guards**. Choose None, Vertical pickets, Horizontal rails or Solid panels. Set the height (0.4–2 m above the upper finished floor), posts/handrail material and infill material independently of the flight railings.

Use **View upper-floor opening** to view the source and target floors from above while keeping the stair controls open. Floors above that connection are temporarily hidden by this viewing mode; Finish restores the previous camera and storey visibility. Clicking a guard selects the staircase that owns the opening, even though the guard is displayed on the upper storey.

Guards follow the outer boundary of the union of opening rectangles. Shared edges inside L-shaped openings receive no duplicate guards. The top exit remains open over the stair's full width. Straight, L and U layouts, mirrored turns, rotations, moves, height changes and dimension edits regenerate the guard geometry automatically. None removes the guards while retaining the opening. Deleting the source staircase removes its guards and heals the slab.

Posts stand on the intact upper slab, with railing centre lines offset 4 cm outside the opening. Guard pieces that fall outside indoor floor space, overlap a wall or column, or extend into another incoming stair opening are omitted. These controls do not alter walls or resize the opening. Existing designs have no opening guards until a style is chosen. Guard settings are stored in an optional `opening_railing` record on the source stair. The geometry belongs to the target storey, so hiding the source floor alone does not hide its upper guards.

Save/reload, whole-design undo/redo, duplication, building GLB export and road-source refresh preserve settings. Separate post/handrail and infill finish materials survive export. Guard volumes are excluded from the road-placement pivot calculation. This feature adds fixed sections and spacing; it does not provide manually drawn guard paths, glass/cable presets or compliance calculations. Guards apply to the immediately connected upper floor, not unrelated slab voids.

## Validation

252 distinct checks pass: 126 Python and 126 JavaScript. Python discovery reports 130 tests because four inherited baseline checks run twice. Seven new checks cover union boundaries without internal rails, clear exits, all stair types/directions/turns/styles, upper-floor ownership, material/normal/UV and box parity, independent flight railings, column exclusion, canonical persistence, invalid settings, move/delete/healing and undo. The API scenario also saves guards, exports materials, refreshes changed settings without moving road placements and removes guard geometry with the staircase.

Browser verification used an isolated workspace: existing-stair controls, 1.2/1.3 m heights, independent materials, three styles, upper-view framing, reload, selecting a guard to edit its source staircase and an L-shaped opening. No browser errors occurred.

![Vertical pickets around the opening](screenshots/stair-opening-pickets.png)
![Horizontal guards](screenshots/stair-opening-horizontal.png)
![Solid panels](screenshots/stair-opening-panels.png)
![L-shaped opening](screenshots/stair-opening-l-shape.png)
