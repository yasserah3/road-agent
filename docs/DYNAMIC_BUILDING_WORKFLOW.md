# Dynamic creation: building workflow

This update adapts the interaction patterns from [HausTools on Fab](https://www.fab.com/listings/4ee55208-a11b-4d5b-ab36-c82b290ed0b6) and the live [PropHaus documentation](https://docs.prophaus.co.uk/), reviewed 16 November 2026. It uses Road Agent's existing design model and geometry, not the Unreal plugin or its assets.

## Start and stack

- **Ground floor** starts an empty building immediately. Drag two corners to create room walls and a slab. On an existing building it selects the ground floor; it never inserts an extra ground floor.
- **Add floor** selects a new floor above the highest floor, below an existing roof. **Match outline below** makes a fresh rectangular shell using the lower floor's bounding outline. It does not clone the lower floor's subdivisions, doors, windows, stairs or furniture. Use the existing Duplicate storey action when you want a copy of a complete plan. **Draw a new outline** starts drawing with the lower outline as a guide.
- **Roof** fits the top drawn floor or selects the existing roof. The contextual catalog offers Flat, Gable, Hip and Shed. Properties retains pitch, height, orientation, overhang and material controls.
- The **Starter house** preset makes an editable two-storey house with a door, seven windows, stone finishes and a gable roof. It requires an empty document, preserving an existing design. The apartment generator, rectangular room and simple volume presets remain available.

## Organized controls

**Structure** contains room/outline drawing, ground floor, upper floors, roof and interior walls. **Details** contains doors, windows, stairs, architecture and site controls. **Finish** contains finishes and the selected modular wall kit. The viewport options and active-level selector stay available across these stages. The Rooms & floors / Free build switch remains visible above the tools.

The bottom catalog follows openings, interior walls, stairs and roofs. Choosing a tile invokes the real editor or property control. Other catalog tabs remain available for browsing. Catalog and stage tabs support arrow-key navigation. Numeric tool shortcuts only address tools visible in the current stage.

**Wall kits** lists the actual supplied building kits, their piece counts, roles and module dimensions. Choosing one uses the existing building wall-kit binding for room walls and free wall runs. Individual part placement and edge editing remain under Free build. Materials/finishes remain independent of the kit. The original source → reusable object → scene placement/export pipeline is preserved.

At narrow widths, library/properties panels collapse when crossing the layout breakpoint and can be reopened over the viewport without covering the toolbar.

## Reference decisions and limits

The live [interface tour](https://docs.prophaus.co.uk/getting-started/interface/), [whole-building tutorial](https://docs.prophaus.co.uk/getting-started/build-a-building/), [storeys](https://docs.prophaus.co.uk/building/storeys/) and [catalog](https://docs.prophaus.co.uk/packs/catalog/) informed tool grouping, contextual catalogs and floor navigation. The [wall](https://docs.prophaus.co.uk/building/walls/), [opening](https://docs.prophaus.co.uk/building/openings/), [roof](https://docs.prophaus.co.uk/building/roofs/), [stair](https://docs.prophaus.co.uk/building/stairs/), [style](https://docs.prophaus.co.uk/authoring/styles/) and [mesh-rule](https://docs.prophaus.co.uk/authoring/mesh-rules/) pages were also reviewed.

Road Agent stays in metres, Y up, with its own wall topology and asset contracts. Room-based interior walls subdivide supported existing rooms. Free wall runs do not automatically derive closed rooms/slabs. The plugin's arbitrary 45-degree joined wall loops, merged roof valleys, half-hip roofs, gutters/downspouts and camera-driven dollhouse cutaway are not introduced by this UI update. Existing floor visibility and slab controls remain available. Kits use the application's established fitting behavior rather than claiming the plugin's pack-authoring rules.

## Validation

From the repository root:

```sh
node --test tests/*.test.mjs
.venv/bin/python tests/phase0_smoke.py
.venv/bin/python -m unittest discover -s tests -p 'building_api_test.py'
```

Browser validation used Chromium against a separate server and disposable workspace: draw Ground floor; add a matching floor; add/edit a roof; insert below it; undo/redo; draw/cancel another outline; switch Details and door/window tools; apply a supplied kit and check saved API data; create Starter house and publish it as a reusable object. Desktop, tablet and phone layouts were inspected. No real training workspace was used by these checks.
