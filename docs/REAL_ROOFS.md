# Real roofs

In Dynamic creation, click **Roof** to create a roof fitted to the highest drawn floor. The same button selects an existing roof. **Roof properties** opens in the right inspector.

| Type | Geometry |
| --- | --- |
| Flat | Flat slab with adjustable thickness |
| Gable | Two slopes and closed triangular ends |
| Hip | Four equal-pitch slopes; square footprints form a pyramid |
| Shed / mono-pitch | One slope with a selectable high side |

**Roof height** is measured from the top floor to the roof peak. It includes the **Eave height**, the vertical edge below the pitched surfaces. Height and **Slope (degrees)** are linked: editing either updates the other. Flat height is the slab thickness. Pitched roofs allow 1–75 degrees; the roof must remain below 100 m high.

**Ridge / high edge** chooses X or Z for gable and shed roofs. Shed **High side** chooses front/back or left/right. Hip roofs orient automatically along the longer span. **Overhang** projects equally beyond all four footprint sides; pitch is measured across that full projected span. **Roof material** uses the modular finish catalog with UVs measured along the real slopes.

The footprint starts as the top floor's bounding rectangle. Change Width, Length, X and Z below the roof controls, redraw it with Footprint, or use **Fit to floor below**. Overhang is independent of that rectangle. Editing a floor height moves the roof elevation automatically. Footprint edits retain the pitch and recompute the roof height.

Save/reload, whole-building undo/redo, reusable objects, road-source updates and GLB export preserve the roof. Its overhang and position do not move the building's road pivot. Republish with **Use as object / Update object** to update existing placements. Exported meshes contain real closed sloped faces rather than roof bounding boxes.

Existing block roofs retain their old geometry. Selecting a roof type converts them explicitly. Version 2 gains an optional storey `roof` record; old designs omit it. Roof settings belong only to the final roof storey.

This version uses one rectangular closed roof volume per building. It does not generate intersecting L/T roof valleys, dormers, gutters or editable attic rooms. Select a floor and set Show storeys to Active and below to inspect rooms beneath a roof.

## Validation

224 distinct automated checks pass: 114 Python and 110 JavaScript. Python discovery reports 118 because four inherited baseline checks run twice. Roof checks cover canonical persistence, invalid edits, linked dimensions, slope angles, analytical volumes, outward faces, closed manifold edges, square hips, reversed shed direction, browser/Python geometry and UV parity, roof finishes, road GLB export, refresh and unchanged road pivots under shifted roof footprints. Invalid saves leave the existing file intact.

Browser verified all four types, height 2.5 m updating pitch to 35.287 degrees on a hip roof, live slope edits, material/direction/overhang, fitting the footprint, undo/redo, reload and six roofed buildings in the road preview. No browser errors occurred.

Screenshots: `screenshots/roofs-gable.png`, `screenshots/roofs-hip.png`, `screenshots/roofs-shed.png`, `screenshots/roofs-flat.png`, `screenshots/roofs-road-scene.png`.
