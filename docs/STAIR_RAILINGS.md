# Stair railings

Open **Dynamic creation → Architecture → Stairs**, select an existing staircase in Selected stairs, and scroll to **Railings**. These controls also configure new stairs before placement.

- **Railing style:** None, Vertical pickets, Horizontal rails, or Solid panels.
- **Flight sides:** Both, Left, or Right, relative to the first flight; controls follow rotation and mirroring.
- **Railing height:** 0.4–2 m vertically above the stair pitch line. The controls update existing stairs live.
- **Posts / handrail material** and **Infill material** use the finish catalog independently. Infill includes pickets, horizontal intermediate rails or panels.

Sloping handrails and panels are closed mesh solids. Their slope follows each flight's run and rise, including odd step counts. Exposed landing edges receive guards automatically; the side control applies to the flights. Entry and exit remain open. Railing geometry stays inside the existing stair footprint and does not change the floor opening or access reserve.

Existing stair designs keep their original appearance: railings are optional and default to None. Choose a style to add them, or None to remove them. The optional nested `railing` record saves with each staircase. Changing stair dimensions, floor height, turn, direction or position regenerates the railings. Save/reload, undo/redo, duplication and source updates retain the configuration. Building GLB export and reusable road objects use the same sloping face geometry and material assignments as the editor.

This release uses fixed rectangular handrail/post sections and fixed infill spacing. It does not add glass/cable presets, custom profiles, code-compliance calculations or editable upper-floor perimeter guards. Upper-floor opening guards are now available independently; see [Opening guards](STAIR_OPENING_GUARDS.md). Solid panel is opaque; its selected material comes from the existing catalog.

## Verification

245 distinct automated checks pass: 123 Python and 122 JavaScript. Python discovery reports 127 because four inherited checks run twice. Six new checks cover all stair types, rotations, turns and styles; closed outward faces; normal and UV parity; independent materials; height and side edits; unchanged slab holes and access; old save compatibility; canonical round trips; atomic rejection; undo; and real exported sloping mesh faces. The extended API check also verifies persisted railing settings, GLB materials, invalid-save protection, style/height changes during road refresh, stable placements/pivots and removal.

Browser checks cover enabling rails on an existing staircase, all three styles, 1.2 m height, independent materials, one-sided flights, L-shaped landing guards and persisted controls. Tests use an isolated workspace rather than changing the user's saved building.

![Vertical pickets](screenshots/stair-railings-pickets.png)
![Horizontal rails](screenshots/stair-railings-horizontal.png)
![Solid panels](screenshots/stair-railings-panel.png)
