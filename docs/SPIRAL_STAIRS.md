# Spiral stairs

Choose **Dynamic creation → Architecture → Stairs → Type: Spiral · full turn**. Select the lower of two room floors, or use Create floor above if needed. Existing stairs can also be changed to Spiral when their centre and dimensions fit both floors.

- **Spiral outer radius:** 0.75–5 m, measured from the centre to the outer edge. Diameter is twice this value.
- **Flight width:** the radial walking width, at least 0.5 m. It must be at least 0.12 m smaller than the radius. The centre-column radius is outer radius minus flight width.
- **Step count:** 8–128, further constrained by rise (0.05–0.5 m per step) and a minimum 0.1 m going at two-thirds of the flight width. The inspector displays this going and the actual riser height.
- **Centre X/Z** and **Entry / exit orientation:** position the centre and rotate the entry/exit by quarter turns. Turn switches the spiral direction.
- **Material:** applies to the wedge treads and centre column. Flight rails and upper opening guards retain their separate material controls.

Click a centre point to place configured stairs, or drag from the centre outward to set the radius. Dragging also sets the nearest cardinal orientation. **Place at X/Z** commits the entered centre coordinates. Drag any stair tread or the core to move an existing spiral. Successful placement exposes the source floor. Top/Free view, undo/redo and save/reload work as for the other stair types.

Each connection makes one complete 360-degree turn from finished floor to finished floor. Annular wedge treads are closed thin solids, subdivided into at most 5-degree sectors; the central column has 72 facets with complete caps. Railings follow the helix with polygonal curved segments and sparse structural posts. Vertical pickets, horizontal rails and solid-panel styles remain available.

The room editor cuts orthogonal slabs, so the automatic opening is an L-shaped rectangular envelope around the spiral rather than a circular hole. A strip of intact upper floor forms the exit landing above the first low treads. The access length reserves clear floor beyond that landing. Upper opening guards follow this envelope and leave the exit clear. Use **View upper-floor opening** to inspect it. Moving, resizing or deleting the stairs updates or heals the opening.

Placement reserves the whole spiral bounding square on the source floor, protecting even the low treads beneath the upper landing from columns and walls. Both floors need clear indoor space and access. Flight railing edits that would intersect the upper landing slab are rejected. This version does not calculate walking headroom, structural loads or compliance. Multiple-floor spirals are separate connections and must have their entry on intact floor; they may require another turn or orientation rather than identical overlapping connections.

Only Spiral stairs use the optional `spiral_radius_m` setting; old designs keep their geometry. Settings and real faces persist through source save/reload, undo/redo and export. Building GLBs and road refresh include treads, core, curved rails and opening guards; radius changes do not alter road placement pivots.

## Validation

265 distinct automated checks pass: 131 Python and 134 JavaScript. Full Python discovery reports 135 including four inherited duplicate baseline checks. New tests cover closed outward solids, full column caps, radius/width/step validation, exact rise, rotated and mirrored geometry, source clearance beneath the landing, rail/slab intersections, JS/Python points/normals/UV parity, opening area and restoration, independent rail and guard materials, persistence, undo, GLB export, radius/step updates during road refresh, stable placements/pivots, invalid-save protection and deletion.

Browser tests used an isolated workspace: conversion from Straight, radius 1.4 m, width 0.9/1 m, 17/20 steps, material changes, turn and orientation, a drag from centre to radius that created a 1.4 m spiral, direct movement to X 2.3 / Z -1.2, undo/redo, reload, curved railings and the guarded upper landing. No browser errors occurred. User buildings were not edited during testing.

![Spiral controls and wedge geometry](screenshots/spiral-stairs.png)
![Spiral with curved rails](screenshots/spiral-stairs-railings.png)
![Upper landing and opening](screenshots/spiral-stairs-opening.png)

Visibility correction: placement temporarily isolates the source floor while retaining the pre-edit storey mode and manually hidden IDs independently of camera state. Finish, Escape, tool changes and undo removing the selected stairs restore that snapshot. Three regression checks cover placement/camera restoration, chained Top/Free/opening views, manual hide state and repeated exits. Browser verified actual spiral placement followed by Finish returns to All storeys, and opening inspection restores a manually hidden upper floor.

![Restored full-building view](screenshots/stair-finish-restores-floors.png)
