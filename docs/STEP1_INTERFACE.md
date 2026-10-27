# Dynamic creation — Step 1 interface

Implemented and checked on 27 October 2026.

![Dynamic creation interface](screenshots/dynamic-creation-step1.png)

## What changed

- A dedicated Building studio layout inside the existing Dynamic creation tab.
- Grouped toolbar for selection, footprint drawing, floor/roof creation, snapping, grid visibility, framing, and active-level navigation.
- Bottom catalog with starter presets, contextual level tools, and floor-plan cards. Drawing automatically opens the relevant catalog.
- Collapsible building library, properties inspector, and catalog, with locally remembered panel preferences.
- Contextual selection actions in the viewport and numeric dimensions in the inspector.
- Undo/redo buttons, including Ctrl+Z, Ctrl+Shift+Z, and Ctrl+Y support for level edits.
- A compact optional console instead of the always-visible shared bottom panels.
- Desktop and compact layouts. On narrow screens the inspector and library can open as overlays, while tools remain reachable through the horizontal strip.

Wall and opening tools are explicitly marked for later milestones and remain disabled. Block roof still creates the existing box-shaped roof level. No room topology, cladding engine, staircase solver, or pitched roof geometry is implied by this interface.

## Integration

`ui/building-shell.js` is the presentation adapter. The existing `ui/building.js` continues to own the building model, geometry, and persistence. `ui/building-shell.css` is scoped to the Dynamic creation layout. The other application tabs keep their existing layout.

The existing building endpoints and Use as object contract remain in use. UI checks ran against a separate `.dev-workspace`, excluded from Git, without using the user's training data or uploads.

## Verification

- JavaScript syntax checks pass for `app.js`, `building.js`, and `building-shell.js`.
- HTML ID audit found no duplicate IDs.
- All four Phase 0 API/export smoke tests pass, including checks that the new shell module and stylesheet are served correctly.
- Browser checks: starter preset, pointer-drawn footprint, active tool feedback, automatic catalog switching, upper-floor creation, match-below, numeric dimensions, block roof, level dropdown navigation, undo/redo buttons, Escape cancellation, save/reload, and Use as object / Update object.
- Browser checks: grid visibility, library/inspector collapse, catalog collapse/expand, console access, and arrow-key catalog navigation.
- Visual layout checked at 1280 × 720, 900 × 720, and 600 × 760. A compact-header overflow was corrected; the 600-pixel page width was measured without document-level horizontal overflow. The toolbar and catalog have their own scrolling where needed.
- No browser errors were reported during the checked workflow.

The screenshot shows a simple test building created through the UI. It is a visual QA fixture, not a new preset or a change to the building geometry schema.

## Next milestone

Introduce the versioned authoritative building model and stable semantic element identities, then add real structural walls and rooms. Keep old box buildings compatible and preserve the linked object identity used by road-scene placements.
