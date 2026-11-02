# Dynamic creation: modular building editor roadmap

Planning draft — 26 October 2026.

Status, 2 November 2026: the initial sequence and subsequent architecture, roof, stair, railing, opening-guard and spiral additions are implemented and merged through PR #16. See [CHECKPOINT.md](CHECKPOINT.md) for the complete ledger and current validation. The phase descriptions below preserve the original planning sequence; they are not outstanding work. The next area of work is the main Road Agent system, with specific updates still to be requested.

## Goal

Develop a modular building editor inside the existing Dynamic creation tab, inspired by the hausTools workflow and interface. Keep the project's Python/Three.js foundation and its connection to object placement in the road environment. Use our own implementation and interface assets.

The reference workflow is: draw a design, generate its structure, dress it with modular assets, adjust materials, and publish a reusable building. Both the interface and its underlying relationships matter.

This roadmap records the intended sequence. Implementation status is recorded above and in the step documents; later phases remain planned.

## Starting point

Available foundations:

- `road_texture/ui/building.js`: a dedicated viewport, rectangular level drawing, snapping, numeric controls, undo, save calls, and Use as object.
- `road_texture/app/buildings.py`: validation and conversion of box levels into normalized mesh parts.
- `road_texture/app/objects.py`: imported-object normalization and saved geometry parts.
- `road_texture/app/autoplace.py` and `curves.py`: placement on islands and along curves/grids.
- `road_texture/ui/view3d.js`: road scene presentation and partial replacement of generated parts.
- `road_texture/app/updates.py`: a revision/history mechanism to inspect for possible reuse.

The initial ZIP lacked application files, but the supplementary archive has restored them. We can now work against the actual server and interface contracts. The original snapshot report preserves the earlier gap inventory; the recovery report supersedes that inventory for the combined tree.

## Product layout

Use the existing Dynamic creation tab as the entry point. Its center should be the building viewport.

```text
┌───────────────────────────────────────────────────────────────────┐
│ Building name / save state    Undo / Redo    Use as object / Update │
├───────────────────────────────────────────────────────────────────┤
│ Select · Room · Wall · Opening · Roof · Stairs · Deck · Fence      │
│ Clad · Material                 Grid · Floor selector · Cutaway   │
├────────────┬───────────────────────────────────────┬──────────────┤
│ Buildings  │                                       │ Selection    │
│ / presets  │               3D viewport             │ properties   │
│ collapsible│        ghosts, handles, dimensions     │ collapsible  │
├────────────┴───────────────────────────────────────┴──────────────┤
│ Pack → Style        Tool-specific asset catalog and thumbnails    │
└───────────────────────────────────────────────────────────────────┘
```

The diagram establishes information hierarchy, not final pixel dimensions. Avoid overcrowding: the building list and numeric inspector can collapse, while the active tool determines the bottom catalog. Selection actions should appear near the selected element; exact values remain accessible in the inspector. Compact layouts must preserve viewport space.

Only working tools become active. Later tools can appear as a limited preview of the roadmap, but the first deliverable must not imply unavailable features are complete.

## Phase 0 — Recover and verify the application baseline

Work:

- Obtain the complete source, especially server, main interface, persistence, object conversion, and export code.
- Inspect repository instructions and compare the supplied update files against the complete build.
- Establish an isolated development setup and verify the current Dynamic creation tab.
- Trace save/load and Use as object through the actual backend and scene placement.
- Reproduce the identified input-validation and save/delete risks before choosing fixes.

Checkpoint: create a box building, save/reload it, place its object in the road scene, edit it, and confirm the actual update behavior. Preserve one legacy saved example as a compatibility fixture.

Deliverable: a runnable baseline and an accurate integration map. No assumption that missing code must be rewritten.

## Phase 1 — Build the editor shell

Work:

- Establish the toolbar, contextual bottom catalog, compact storey controls, and collapsible inspector.
- Retain current camera navigation, grid, dimensions, and front-direction convention.
- Add clear active-tool state, hover/selection feedback, Escape cancellation, and save status.
- Use a consistent visual language: readable icons and labels, restrained dark surfaces, strong selection contrast, and minimal overlays.
- Validate layouts at representative viewport sizes before expanding the tool set.

Checkpoint: current box editing still works through the new shell. Changing tools changes catalog content. Panels and overlays do not steal drawing input or cover active handles.

Deliverable: reviewable interface screenshots and a working shell, not a finished building generator.

## Phase 2 — Introduce the authoritative building model

Work:

- Add a schema version and stable IDs for storeys, walls, openings, surfaces, and styles.
- Separate saved design data from generated meshes and temporary selection state.
- Keep local coordinates in meters, Y up, and the established -Z front convention.
- Introduce a command layer so a complete drag is one undo/redo step.
- Decide where canonical geometry rules run. Browser previews and Python output must share a defined contract and parity cases.
- Preserve the old box model. Provide an explicit conversion path with a preview rather than silently changing existing buildings.

Checkpoint: save/load, undo/redo, and regenerate a simple design without losing IDs or appearance assignments. Older saved buildings still open.

Deliverable: a stable foundation for adding structural tools.

## Phase 3 — Draw the first real room

Work:

- Draw a rectangular room with wall thickness, wall height, and a floor slab.
- Generate wall surfaces around an empty interior instead of a solid box.
- Add snapping, dimension labels, selection, and wall-length adjustment.
- Give the interior and exterior of each wall separate semantic identities.
- Start with cardinal rectangles. Add joined rooms, T junctions, free wall runs, and 45-degree runs after this slice works.

Checkpoint: draw a room, orbit inside it, resize it, undo/redo, and save/reload. Corners remain closed, normals face correctly, and no floor gaps appear.

Deliverable: one editable hollow room with predictable geometry.

## Phase 4 — Add one door and one window

Work:

- Define an opening by a stable host wall, station along the wall, sill, size, and facing.
- Preview valid/invalid placements and explain corner or overlap conflicts.
- Cut the procedural wall and attach a simple frame.
- Support move, copy, flip, delete, and undo/redo.
- Define how openings behave when their wall is shortened, split, or removed.

Checkpoint: resize a wall without losing or misplacing its openings. The visible cut, frame, and generated output agree. Invalid changes are rejected or resolved visibly.

Deliverable: real hosted openings, initially using simple original placeholder art.

## Phase 5 — Materials and a minimal modular pack

Work:

- Add independent interior/exterior material assignments.
- Define pack → typed style → semantic piece slots.
- Build a small validated original starter kit: short/long wall finish, corner, door frame, and window frame.
- Store fit dimensions, axes, seating corrections, material-slot identity, and permitted stretch/cut behavior.
- Reuse object import where appropriate, but add role-specific metadata: a centered whole-object pivot is not enough for every modular slot.
- Validate lengths and corner compatibility before placement.
- Preserve style and material assignments through geometry rebuilds.

Checkpoint: apply a finish, change a wall length, and confirm a correct fill. Openings remain clear and interior/exterior assignments survive save/reload.

Deliverable: a small usable asset catalog and a building that remains editable after styling.

## Phase 6 — Complete the first road-scene integration slice

Implemented: see `docs/STEP6_ROAD_INTEGRATION.md`. The main viewer and GLB were verified using a six-building sample road; production placement and export contracts have automated coverage. A complete trained road-generation session remains unverified.

Work:

- Convert the new building's generated parts through the existing object/export contract.
- Keep a durable relationship between source building and reusable object.
- Separate object placement transforms from the source building's local geometry.
- Show whether the source has changed since its object was updated.
- Verify material and opening geometry in the main viewer and actual supported export.
- Reuse the existing island, curve, and grid placement facilities after checking their assumptions.

Checkpoint: build a room with a door/window and finishes, place multiple copies beside roads, edit the source, update the object, and confirm all intended copies retain position and orientation while receiving the new geometry.

Deliverable: the first complete useful version.

### First-version scope

Included: editor shell, one-storey rectangular rooms, wall adjustment, a door/window, separate wall-side materials, a small modular kit, save/load, undo/redo, and reusable object placement.

Deferred: general wall-network topology, multi-storey interiors, adaptive stairs, intersecting roofs, automatic parcel subdivision, and batch city generation. Define a simple temporary top cap only if needed; do not label it a pitched-roof solver.

## Phase 7 — Expand plans and storeys

The rectangular joined-room slice is implemented: shared full/partial edges, T-junctions, hosted connecting doors, room-specific finishes, independent floor duplication and editor-only storey isolation. Interior wall drawing now splits existing rectangular rooms and their floor geometry, with independent floor finishes and compatible partition removal. See `docs/STEP7_JOINED_ROOMS_STOREYS.md` and `docs/INTERIOR_WALL_DRAWING.md`. Free wall networks, split/merge resizing, diagonals and view cutaways remain further work.

Work:

- Support joined rooms, shared walls, open wall drawing, junctions, and derived closed regions.
- Establish split/merge inheritance rules for openings and finishes.
- Add 45-degree layouts after the cardinal junction cases are stable.
- Add storeys, floor/ceiling coverage, floor duplication, and active-storey visibility.
- Add view-only cutaway and isolation with exact visibility restoration.

Checkpoint: create and edit a two-storey multi-room design without duplicated shared walls, lost assignments, or unintended changes to hidden levels.

## Phase 8 — Foundations, decks, and fences

Implemented for rectangular deck unions and cardinal fence runs: foundation elevation/finish, merged and building-clipped deck surfaces, visual supports, modular perimeter and independent fences, shared corner posts, an entry gap and full save/history/object/GLB integration. See `docs/STEP8_FOUNDATIONS_DECKS_FENCES.md` for verified behavior and remaining limits.

Work:

- Add foundation height and deck outlines, including touching-region merge behavior.
- Define support and height relationships explicitly.
- Add modular fence posts, rails, corners, end caps, and future stair-gap ownership.
- Keep visual geometry and any collision/export representation consistent.

Checkpoint: resize a deck and restyle a railing while keeping corners and support heights coherent. Undo restores the whole operation.

## Phase 9 — Roofs in increasing difficulty

Order: flat cap → single shed → single gable → hip and half hip → connected overlapping assemblies → trim, gutters, and attic details.

For each form, verify footprint, pitch, thickness, closures, material scale, UVs, and export before adding the next. Roof clustering needs explicit geometry tests for valleys, buried surfaces, taller neighboring walls, and diagonal joins.

Checkpoint: adjacent roofs form a coherent envelope without open seams, internal penetrations, or inconsistent trim. This is a separate milestone from merely placing roof meshes.

## Phase 10 — Adaptive stairs and production hardening

Stairs: straight flight first, then floor opening, guards, L/U turns, landing edits, and porch connections. Define ownership of shared posts and transitions.

Hardening: diagnostic overlays, invalidity explanations, asset validation scenes, revision-safe saves, stale-output checks, resource cleanup, responsive previews, and profiling on real project scenes.

Checkpoint: stair edits keep floors, holes, guards, and exported geometry aligned; large designs remain responsive; interrupted saves/exports leave a recoverable valid result.

## Development boundaries

- Keep new authoring modules separate from the large existing building/scene controllers; use an adapter at their integration points.
- Preserve the current renderer and placement tools unless evidence shows a replacement is necessary.
- Do not place durable user metadata on triangle indices or transient Three.js mesh identities.
- Keep view-only cutaways separate from output geometry.
- Avoid speculative general-purpose frameworks. Build the first complete slice, then generalize using actual requirements.
- Recheck the earlier hausTools study when implementing a specific behavior; several reference features were described under Unreleased.
- Use a feature branch such as `codex/dynamic-building-editor` when implementation begins, subject to the complete repository's instructions.

## How we proceed step by step

For each phase: implement one reviewable outcome, run checks appropriate to that change, inspect it visually in the application, then record the result and remaining limits before expanding scope. Timing estimates should follow baseline recovery and the first vertical slice, rather than treating every toolbar tool as equal effort.

Current checkpoint: Step 8 foundations, rectangular decks and cardinal fences are implemented and verified. The next planned milestone is Phase 9 roofs, beginning with a flat cap and simple shed/gable forms. General wall editing, diagonal plans and adaptive stairs remain explicit later work.
