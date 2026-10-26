# hausTools: analysis and development handoff

Research date: 26 October 2026. Primary source: [PropHaus documentation](https://docs.prophaus.co.uk/).

## 1. Purpose and scope

This document preserves a detailed study of hausTools so a later development session can use it when the user's road-system project is supplied. The user explicitly requested analysis and a handoff first; project integration decisions come later. Do not assume the project engine, language, existing architecture, or whether the desired addition is building creation or a similar workflow for roads.

The current workspace contained no project source. No project code or 3D scene was changed. This is a documentation-based behavioral analysis, not an inspection of the proprietary plugin's source or a hands-on test of the installed product.

Evidence labels used below:

- **Documented:** behavior stated by the official documentation.
- **Inferred:** an architectural explanation consistent with the documented behavior, but not verified against implementation.
- **Proposed:** a design or acceptance criterion for our future implementation, not a claim about hausTools.

The documentation is a moving target. Its homepage says it tracks the current release, but the changelog places many described features under **Unreleased**; the next visible release heading is **0.55.0 — 2026-09-07**. Treat detailed feature availability as version-sensitive. Do not present every documented behavior as verified shipping functionality. The archive was sampled at 0.53.0 and 0.52.0; all older release entries were not expanded.

## 2. Main finding

hausTools is an editor authoring system for modular buildings in Unreal Engine. Its defining workflow is:

```text
design data → derived topology and procedural shell → modular finish → baked engine assets
       ↑                                                       |
       └──────────── edit source and regenerate ────────────────┘
```

**Documented:** the editable building model owns the design; tools modify that model and the geometry regenerates. A blue procedural blockout provides structure, corners, and openings. A catalog supplies modular static meshes that dress or replace designated parts. Painting changes materials separately. Baking converts a completed plot into ordinary Unreal assets and reusable Level Instances.

**Analysis:** the most valuable reference is the coherent relationship between design, topology, asset contracts, interaction, and publishing. Reproducing the toolbar alone would miss most of the product. The hard work is preserving relationships when the design changes.

Primary evidence: [overview](https://docs.prophaus.co.uk/), [cladding](https://docs.prophaus.co.uk/finishing/cladding/), [baking](https://docs.prophaus.co.uk/finishing/baking/).

## 3. Product boundary

| Area | Documented behavior | Development implication |
|---|---|---|
| Host | Unreal Editor; documentation lists Windows 64-bit and UE 5.7 onward, subject to the Fab compatibility list | This identifies the reference product, not the user's target platform |
| Execution | Editor-only authoring; no in-game builder or runtime module | Authoring and output can be separate systems |
| Structural geometry | Generated walls, floors, roofs, stairs, decks, fences, and openings | Custom art is not required for basic layout work |
| Finish | Referenced meshes organized into packs and typed styles | Art must satisfy measurable placement rules |
| Persistence | Building design saves with the level; packs save as assets | Scene state and reusable catalog state have different ownership |
| Delivery | Level Instances, generated static meshes, material instances, instanced or individual pack pieces | A reusable export pipeline is part of the product |
| Dependency caveat | Baked output still references pack meshes | Editor code independence does not mean content independence |
| Editing after bake | Re-bake replaces generated output; direct edits inside baked content can be lost | The source model must remain the durable edit location |

The Fab description also names MeshModelingToolset and GeometryProcessing dependencies. This is a vendor claim, not evidence of which algorithms or classes implement individual features. See [Fab listing](https://www.fab.com/listings/4ee55208-a11b-4d5b-ab36-c82b290ed0b6), [installation](https://docs.prophaus.co.uk/getting-started/installation/), and [after the bake](https://docs.prophaus.co.uk/finishing/after-the-bake/).

## 4. The end-to-end authoring workflow

1. Enter the editor mode. The viewport gains a top toolbar and bottom catalog.
2. Draw a rectangular plot, which owns the build area and snapping grid.
3. Draw walls or rectangle rooms. Connecting walls produces junctions; closed loops produce rooms and floors.
4. Place catalog openings. The structural shell receives a void, and the catalog supplies the associated frame and art.
5. Add decks and fences. Contact between a deck and a connected structure can raise that structure's foundation.
6. Add a storey to the selected connected structure. Draw its plan independently.
7. Place stairs, which fit the climb and cut the floor above.
8. Place roofs from the storey above the area being covered. Adjust footprints and pitch; overlapping roofs resolve together.
9. Apply cladding styles and material swatches at face, run, or connected-surface scope.
10. Bake selected plots, name the outputs, and place reusable building copies from the catalog.
11. Reopen the source design for lasting edits and re-bake to update placed copies.

This order reduces rework, but the relationship system is expected to keep attached content when structural edits are necessary. The walkthrough explicitly states that moving walls carries attached openings and cladding.

Evidence: [whole-building tutorial](https://docs.prophaus.co.uk/getting-started/build-a-building/), [quick start](https://docs.prophaus.co.uk/getting-started/quick-start/).

## 5. Interaction design

### 5.1 Tool-driven workspace

**Documented:** one active tool controls cursor behavior, available picks, and catalog content. The catalog follows the tool, while choosing an applicable catalog item can activate its tool. Categories do not require a separate manual catalog-tab workflow.

The top toolbar groups drawing tools, catalog tools, view/output controls, plot navigation, and floor navigation. The bottom catalog organizes pack → style → piece. It can collapse to recover viewport space.

| Tool or control | Main operation |
|---|---|
| Plot | Draw or redefine a plot rectangle |
| Walls | Create a run with two clicks or a drag |
| Room | Create a rectangular closed wall loop |
| Roof | Fit a chosen roof form to the room or platform below |
| Platform | Create raised deck regions |
| Fence | Draw connected railing runs |
| Stairs | Place and orient an adaptive climb |
| Edit | Select structural elements and show contextual controls |
| Openings | Place, select, move, copy, flip, and delete openings |
| Clad | Apply wall, fence, or platform styles |
| Material | Apply swatches and tune overrides |
| Buildings | Place baked building references |
| Dollhouse / Isolate | Change editing visibility |
| Bake | Generate and manage reusable output |

**Important exception:** openings are selected with the Openings tool rather than the general Edit tool. Do not assume a single universal selection mode describes hausTools exactly.

### 5.2 Preview is part of the interaction contract

Documented feedback includes ghost geometry, dimensions during drawing, direction arrows, snap dots, green selection outlines, and invalid red placement previews. Paint and cladding highlights show the exact scope a click will affect. A whole-building move previews stacked storeys with roofs and decks.

**Proposed lesson:** share placement and constraint logic between preview and commit. A preview that looks valid while the final object jumps, clips, or rotates differently violates the user's main source of confidence.

### 5.3 Gesture vocabulary

| Gesture | Typical meaning |
|---|---|
| Two clicks or drag | Define a line/run |
| Shift while drawing walls | Switch to room drawing |
| Ctrl while drawing | Erase spans or sections |
| Shift+Ctrl drag with walls | Erase walls inside a rectangle |
| Click in painting/cladding | One wall face |
| Shift+click | Straight run on the clicked side |
| Shift+Alt+click | Room interior, exterior circumference, or connected open wall |
| Ctrl plus painting/cladding scope | Remove overrides or cladding at that scope |
| Comma / period | Rotate selection or placement ghost; angle varies by object |
| Escape | Cancel the current operation, then fall back to selection/deselection |

Modifiers can change the wall-drawing gesture mid-drag. Contextual widgets place actions near the selected object; handles edit dimensions directly. Most room/plot/stair rotation is 90°, whereas roofs rotate in 45° increments.

**Proposed improvements:** visible shortcuts, numeric entry alongside dragging, clear invalidity reasons, and consistent Escape behavior. These are design suggestions, not claims that hausTools implements all of them.

### 5.4 Undo semantics and exceptions

**Documented:** a whole drag is one undo step; structural edits, piece transforms, styles, materials, and catalog edits are generally transacted. Exceptions include deleting a plot and creating, duplicating, deleting, or reordering a pack. Plot deletion clears undo history to prevent partial resurrection.

**Analysis:** the broad “everything is undoable” wording in introductory material has explicit exceptions in the detailed references. A future implementation should document exceptions at the action itself. Prefer complete reversible commands if the target host makes them practical; do not copy history-clearing behavior as a requirement.

Evidence: [interface](https://docs.prophaus.co.uk/getting-started/interface/), [hotkeys](https://docs.prophaus.co.uk/reference/hotkeys/), [plots](https://docs.prophaus.co.uk/building/plots/).

## 6. Structural system, feature by feature

### 6.1 Plots and connected structures

A plot is a rectangular authoring container, with a grid and ground elevation. Walls and rooms require it. Redrawing the rectangle resizes the active plot; it does not add another plot. Shrinking the plot does not delete existing structures outside its boundary.

Moving or rotating a plot moves its building content, plot outline, and grid together. Ground Z moves the whole assembly vertically. The documented terrain feature is a common elevation offset, not automatic terrain conformance or individual foundation adaptation.

The docs describe one plot as one building, but also allow detached structures within a plot. Storey counts and foundation behavior can belong to connected structures rather than the whole plot. Baking operates on the plot. Preserve this distinction in any implementation model.

**Inferred:** a connected-component calculation over structural wall relationships is likely needed to determine the scope of foundation changes and add-floor operations. The internal representation is not published.

Evidence: [plots](https://docs.prophaus.co.uk/building/plots/), [storeys](https://docs.prophaus.co.uk/building/storeys/).

### 6.2 Walls, junctions, and rooms

Walls snap to eight plan directions: the four cardinal and four diagonal directions. Arbitrary-angle walls are not documented. Runs join at intersections and corners are mitred. A room can come from a rectangle gesture or any closed loop of walls; 45° wings participate in room detection.

The rectangle tool is therefore an input shortcut, not the full definition of a room. Splitting an existing room with a wall creates separate floor regions. Breaking a loop removes its derived floor.

Room operations include moving, copying, rotating, deleting, adding a storey, and toggling a dropped floor where allowed. Dragging a selected wall edge adjusts adjoining edges so a room remains closed. Dragging a lone wall outward can create the other three sides of a rectangle.

**Inferred engineering requirements:** split intersecting runs consistently; merge or reject duplicates; distinguish interior/exterior sides; derive bounded regions; retain attached metadata when edges split, merge, or move. A node/edge/face model is a reasonable proposal, but is not a verified description of hausTools source.

Evidence: [walls](https://docs.prophaus.co.uk/building/walls/), [rooms](https://docs.prophaus.co.uk/building/rooms/), [floors](https://docs.prophaus.co.uk/building/floors/).

### 6.3 Floors, ceilings, and storeys

Floors derive from closed wall loops; there is no separate floor drawing tool. Ceilings appear when a storey exists above. New upper storeys initially cover the structure below, and upper rooms introduce individually paintable floor regions. Areas outside those rooms remain merged. Stairwells subtract from these surfaces.

A connected structure owns its floor count. The active structure follows the most recently drawn or selected structure, which matters on plots with detached structures. Removing a floor removes the top floor's contents, is undoable, and does not remove the ground storey. Adding it back creates a fresh empty floor rather than restoring the deleted contents.

Storey height comes from pack dimensions or fallback settings, not individual per-storey heights. A raised ground-floor room may drop its floor to ground level for a garage. Its ceiling can move with it to retain room height.

**Analysis:** upper-floor coverage is more complex than “triangulate each room.” Coverage inherited from below, local upper rooms, stair holes, and roof/attic extensions all affect the result.

Evidence: [floors](https://docs.prophaus.co.uk/building/floors/), [storeys](https://docs.prophaus.co.uk/building/storeys/).

### 6.4 Openings and bundled assets

One opening tool handles windows and doors. Catalog pieces bundle the wall module with its modeled opening, frame, extras, and optional adaptive attachments. The procedural shell cuts a void; a clad wall can use the hole already authored in its opening module. Frame dimensions determine the structural opening, with optional insets to hide cut edges behind the frame.

Placement snaps along a wall and respects corners and neighboring openings. Dragging slides on the current wall; Move can relocate to another wall while retaining identity, art, and facing. Copy creates another instance. Flipping changes the assembly's front without changing the cut. A garage toggle removes foundation beneath an opening.

Gable and shed-side openings must cut every applicable layer: outer finish, structure, and interior liner. A visible hole in only one layer is a known class of defect.

Adaptive attachments are context-aware extras. Each has an explicit merge footprint, seat transform, and merged mesh. Compatible touching attachments share a merged mesh identity; their merged replacement sits relative to the midpoint. The default proximity threshold is 10 cm. Decorative bounds alone do not define merging.

Opposite wall faces can use different styles. Explicit cross-style pairing associates matching opening variants; equal width alone is insufficient when multiple variants have different apertures.

**Proposed lesson:** distinguish the visual asset, its fitting envelope, its structural void, and its attachment footprint. A single bounding box cannot reliably express all four.

Evidence: [placing openings](https://docs.prophaus.co.uk/building/openings/), [authoring openings](https://docs.prophaus.co.uk/authoring/openings/).

### 6.5 Platforms and foundations

Platforms begin as rectangles. Touching or overlapping rectangles fuse into an outline, permitting L and U shapes. Moving a deck into another can fuse them too. The existing deck retains its style and height, and perimeter handles reshape the result.

Deck height belongs to the style and updates all decks using it. Different deck heights require different styles. A deck touching or overlapping a room raises the connected structure's foundation and all dependent content. Deleting the deck does not automatically lower the building; it removes the constraint preventing manual lowering.

**Inferred:** polygon union and boundary retracing explain the observed merge behavior. The docs do not identify the polygon library or robustness strategy.

**Proposed lesson:** document which constraints are persistent versus event-triggered. “A supports B” does not necessarily mean “deleting A restores B's old state.”

Evidence: [platforms](https://docs.prophaus.co.uk/building/platforms/), [rooms](https://docs.prophaus.co.uk/building/rooms/).

### 6.6 Stairs and stairwells

Stairs are generated from a foot position, heading, and target climb. A normal staircase spans one storey. Documented initial targets are 18 cm rise and 28 cm tread depth, with per-stair step-count control. Near a wall, tread depth can adjust so the exit lands on the wall face while the foot stays fixed.

Width, straight-run length, flight turns, and landing positions are edited with handles. Turns can create L, U, switchback, and further turning sequences. The docs describe more than just a fixed catalog of three staircase meshes.

The system derives treads, risers, landings, stringers, railings, optional under-stair walls, and the upstairs opening. Stairwell extents can be edited independently on the arrival floor. The edit belongs to the source staircase. The opening can be created later when the upper floor is added.

Porch stairs detect a facing deck within a documented six-cell range, fit the deck height, land at its edge, and can connect low and high decks. They do not create a stairwell and do not offer turning handles.

Steps stay procedural. Railings use fence styles; shaft and under-stair walls can use a cladding panel and trim runs. Trim lines can follow lower floor, upper ceiling, custom height, landing gaps, or the stair profile.

**Analysis:** a staircase is a small constraint solver with several dependent outputs. Replacing it with repeated step meshes would not reproduce its behavior.

Evidence: [stairs](https://docs.prophaus.co.uk/building/stairs/), [stair/fence authoring](https://docs.prophaus.co.uk/authoring/fences-decks-stairs/), [wall trim authoring](https://docs.prophaus.co.uk/authoring/cladding/).

### 6.7 Fences, rails, and ownership at connections

Connected fence runs form an editable whole. Styles define posts, balusters, rails, height, spacing, optional lower rail, posts-only mode, and structural columns. A structural column extends to an overhead roof eave; the toggle alone does not create a tall column without a roof.

Fences along deck edges open gaps for stairs. Stairwell guards snap visually to the opening rim even when the drawn points remain on the grid. Stair arrival gaps line up with stair rails. Fence posts take ownership of the transition so stair posts are not duplicated. Resizing a stairwell carries attached fence corners in the same undo operation.

An archived release also specifies upper-storey fences require supporting floor under their cells, with invalid previews beyond the floor edge.

**Proposed lesson:** define which subsystem owns a shared post, end cap, seam, or connection. Two valid generators can produce an invalid assembly if both emit the same shared feature.

Evidence: [fences](https://docs.prophaus.co.uk/building/fences/), [archive 0.53.0](https://docs.prophaus.co.uk/changelog-archive/).

### 6.8 Roofs and assemblies

Five documented forms are gable, hip, half hip, shed, and flat. Roofs initially fit the room or platform below. The user places them from the storey above and then edits footprint and pitch. Non-flat pitch is adjustable from 5° to 75°. Diagonal rooms and 45° roof orientations are supported.

Overlapping roofs become a connected cluster with trimmed buried surfaces, closed valleys, mitred ridges and hips, and a continuous envelope. Taller rooms and walls can clip intruding roof spans. Footprint edits can catch adjacent ridges or floor boundaries. Overhang and gutters apply at connected-assembly scope, including subsequently attached roofs.

A complete roof contains several distinct outputs:

- structural slopes and thickness;
- outer finish tiles;
- gable or shed-side closure;
- attic ceiling and knee walls;
- fascia, soffit, ridges, hips, and flashing;
- porch underside closure and header beams where appropriate;
- gutter chains and one selected downspout end per chain;
- openings cut through all applicable layers;
- collision appropriate to the visible result.

Roof finish tiles generally retain their authored dimensions; pitch changes tile count rather than stretching the texture-bearing modules. Some trim elements stretch or fold. Empty finish slots can fall back to generated parts. A placed roof retains the style used when placed; changing its style later is documented as replacement rather than a universal restyle action.

**Inferred:** intersecting planar surfaces, polygon clipping, intersection classification, and segment-network construction are plausible implementation techniques. The docs expose neither exact solve order nor mesh algorithms. “One continuous envelope” is a documented outcome, not proof that every emitted mesh is globally manifold.

**Analysis:** roofs are the largest independent geometry risk. Even the sampled release history includes many fixes for shed sides, roofs against taller rooms, porch closures, exposed caps, interior penetrations, and incorrect UVs on cut faces.

Evidence: [roofs](https://docs.prophaus.co.uk/building/roofs/), [roof authoring](https://docs.prophaus.co.uk/authoring/roofs/), [archive](https://docs.prophaus.co.uk/changelog-archive/).

## 7. Catalog and asset contracts

### 7.1 Hierarchy and authoring

**Documented:** packs are automatically discovered. A pack contains typed styles; styles contain semantic slots and pieces. Four style kinds cover wall, fence, platform, and roof roles. A slot defines the role, regardless of mesh naming.

Most authoring happens in the catalog: create/duplicate styles, drag meshes into slots, batch-add selected assets, adjust transforms, and preview changes in the building. Pack dimensions are an exception: they live on the pack's data asset.

Replacing a mesh remeasures it and clears associated pose settings. Piece corrections can include pivot XYZ, rotation, facing flip, and length-axis override. Apply To All copies settings across length variants. Roof tile-and-cut slots do not offer meaningful pivot controls, since their generation process is different.

Changing the active pack affects subsequent placements; existing elements retain their pack references. Mixing packs is supported but geometric compatibility requires checking.

Evidence: [catalog](https://docs.prophaus.co.uk/packs/catalog/), [styles](https://docs.prophaus.co.uk/authoring/styles/), [compatible packs](https://docs.prophaus.co.uk/packs/compatible/).

### 7.2 Dimensional contract

| Quantity | Documented default or rule | Why it matters |
|---|---|---|
| Grid cell | 100 cm; project Grid Unit must match pack Cell Size Cm | Keeps topology and assets on the same module |
| Structural wall height | Explicit value recommended; 0 derives from measured walls | Adding taller art must not unexpectedly restack existing buildings |
| Fallback wall height | 280 cm | Used when measured wall art is unavailable |
| Wall thickness | 20 cm default | Corner modules must match the structural cross section |
| Common linear slots | 1, 2, and 3 cells | Enables repeated exact fills |
| Diagonal runs | Some walls/foundations stretch to fit | Diagonal distance is not an integer cardinal module length |
| Opening width/height | Frame measurements, with pivot/inset conventions | The fit envelope controls the structural cut |

Meshes must have exact modular lengths. Measurement rounds a length to cells, so a near-sized piece may be accepted into a slot while still producing repeated gaps. Bounds extensions can affect measured bounds; collision geometry does not count toward those bounds.

Walls, corners, openings, and foundations receive bound-based seating. Many other roles use authored origins. Default length inference uses the longer horizontal axis, with an explicit override for ambiguous shapes. Visual detail is allowed in depth because structural wall thickness is not inferred from that decorative depth.

**Proposed:** improve on implicit measurement by storing an explicit authored fit envelope and validating measured deviations. Bounds remain useful for onboarding, but should not silently become authoritative when decorative relief changes them.

Evidence: [mesh rules](https://docs.prophaus.co.uk/authoring/mesh-rules/), [pack dimensions](https://docs.prophaus.co.uk/authoring/).

### 7.3 Slot families

| Style family | Main slots or assemblies |
|---|---|
| Wall | Straight lengths, interior/exterior 90° and 45° corners, foundation lengths/corners, openings, stairwell panel and trims |
| Openings within wall styles | Wall module, frame, extras, adaptive attachments, opposite-style pairing |
| Fence | Post, baluster, column, top/bottom rail lengths, stairwell fascia |
| Platform | Skirt lengths, exterior/interior corner modules |
| Roof | Gable wall, fascia, soffit, ridge, surface, flashing, gutter lengths/corners/caps, downspouts and ends |

A 1-cell straight wall module lets every cardinal integer run fill. If available lengths cannot fill a run, hausTools documents leaving an unclad cell and warning rather than inventing a perfect fill. Missing corner pieces can leave gaps. Foundation corners depend on wall-corner availability too.

**Proposed:** a future filler should explicitly distinguish exact fill, authorized stretch, cuttable terminal piece, and unsupported remainder. A dynamic-programming fill over integer lengths is one possible implementation. This is a proposal; hausTools' packing algorithm is unknown.

### 7.4 Template strategy

The BasePack template contains 111 pieces in six collections: Exterior 26, Interior 30, Garage 12, Openings 14, Porch 14, and Roof 15. Its Blender file is a separate Fab additional download, not evidence of source code access. The recommended onboarding route is to duplicate BasePack and replace one module at a time.

Template origins, scale, collision names, and axis conventions matter. The docs specify Blender meters exported into Unreal centimeters and warn about handedness conversion. Those export settings belong to this reference pipeline; do not apply them to an unknown target host without checking its coordinate conventions.

**Analysis:** a validated starter kit and tiny diagnostic scene are product features. They reduce the cost of adopting a modular system more effectively than a long list of hidden assumptions.

Evidence: [template](https://docs.prophaus.co.uk/authoring/template/), [mesh rules](https://docs.prophaus.co.uk/authoring/mesh-rules/).

## 8. Cladding and painting are distinct layers

Cladding changes geometry. Painting changes a material assignment or swatch override. Wall faces can have different interior and exterior styles. A whole run can span junctions on the opposite side; a junction on the clicked side can terminate the run scope. Connected-surface selection depends on room/exterior topology rather than proximity alone.

Floors and ceilings retain procedural surfaces and use materials. Stair treads remain generated too. Fences and decks restyle as whole objects, whereas walls use face/run/surface scopes. Different roof components paint separately, on individual roofs.

Swatches wrap materials with scalar, color, or texture overrides. Editing a swatch updates all surfaces referencing it. Per-piece painting can target one material slot on one placed instance. Broader scope selects the same part type along connected fence or railing objects. Source mesh and material assets remain unchanged by painting.

**Documented performance distinction:** paint swaps material assignments rather than rebuilding geometry. This supports treating appearance changes as a lighter update path.

**Proposed persistence model:** source semantic surface IDs hold style/material references; generated triangle indices should not own durable paint. For per-piece overrides, derive a stable placement key and define what happens if a layout edit removes or repartitions that piece. A stored fallback or explicit orphan warning is safer than a silent remap to an unrelated piece.

Evidence: [cladding](https://docs.prophaus.co.uk/finishing/cladding/), [materials](https://docs.prophaus.co.uk/finishing/materials/), [changelog](https://docs.prophaus.co.uk/changelog/).

## 9. Visibility is an editing projection

The active floor shows itself and lower floors. Upper floors can be omitted from the current assembly without losing their design data. Dollhouse cuts near walls to stubs as the camera orbits and opens roof portions while keeping far walls useful for context. Cladding follows the same cut. Hidden cutaway geometry should not keep intercepting picks; recent release notes explicitly discuss that correction.

Isolate temporarily hides everything except the active plot while retaining lights, sky, fog, and post-processing. It restores the previous visibility state when turned off and follows plot changes.

**Proposed:** keep authored state, generated state, edit visibility, and bake visibility independent. A cutaway is not a destructive geometry edit; baking must still emit the whole building. Cache the precise prior visibility state rather than globally showing every object on exit.

Evidence: [dollhouse and isolate](https://docs.prophaus.co.uk/building/dollhouse-isolate/), [interface](https://docs.prophaus.co.uk/getting-started/interface/), [baking](https://docs.prophaus.co.uk/finishing/baking/).

## 10. Baking, reuse, and output management

### 10.1 Output organization

The detailed bake documentation describes one mini-level per building, referenced by a Level Instance. Generated geometry is organized semantically: walls by storey, floors/ceilings by room, roof parts by assembly, and stairs/decks/fences by object. Repeated pack pieces can be pooled into instanced components on one Cladding actor or emitted as individually editable static-mesh actors.

Bake settings include output location, placement, source visibility, shadow casting, generated Nanite meshes, collision options, Lumen cards, distance-field resolution, and optional lightmap UVs. Pack meshes retain their authored settings. Re-bake reuses saved per-building settings, with some cleanup/visibility settings taken from the current bake configuration.

### 10.2 Identity and staleness

Baked buildings have stable names and source associations. The default naming includes the source level to reduce folder collisions. The manager tracks unbaked, changed/stale, current, and missing-source states. Edit source exposes the procedural source and hides the overlapping baked copy. Placed copies reference a shared mini-level, so regeneration updates all copies using it.

**Proposed:** define a durable source ID and independent bake identity. Duplicating a plot must allocate a new identity. A name is a display field, not sufficient uniqueness. The changelog reports precisely this duplicate-identity defect.

### 10.3 Deduplication and shared resources

SharedMaterials stores tuned swatch instances. SharedMeshes stores identical generated meshes reusable across buildings. Identical stairs within a building are shared from initial baking; a library sweep consolidates across buildings and removes unused files. Differently painted copies can retain distinct paint while sharing geometry.

**Inferred:** content equivalence is required for sharing, but the hash function, comparison fields, and storage internals are unknown. A future implementation could hash canonical local geometry, topology, UVs, normals, and material-slot structure separately from placement transforms and overrides.

### 10.4 Collision and lighting

Structural collision is built from the design model rather than indiscriminately using render triangles. Boxes are used when they fit within a configurable tolerance, with convex hulls for shapes that need them and an optional triangle fallback. Walls retain opening clearances; floors retain stair holes; stairs use a smooth ramp for movement. Pack pieces use their own authored collision.

Generated Nanite, distance fields, Lumen cards, and lightmap UVs concern output quality and project rendering needs. The docs warn that a pack's collision can block a doorway even when the procedural opening is correct. Generated and asset collision must be inspected together.

### 10.5 Destructive boundaries

Re-baking replaces the mini-level, so manual edits inside it are not durable. Re-bake, delete, and sweep can terminate an open Level Instance edit session and discard unsaved changes. Deleting baked assets can affect references in other maps. Shared assets may be rewritten by a bake for one building, which has source-control implications.

**Proposed improvements:** preflight references, stage output before replacement, keep an output manifest, check source revision before publishing, and clean only assets owned by that manifest. Retain the last valid bake if the new build fails. These safeguards are proposed, not verified hausTools features.

Evidence: [baking](https://docs.prophaus.co.uk/finishing/baking/), [after the bake](https://docs.prophaus.co.uk/finishing/after-the-bake/), [changelog](https://docs.prophaus.co.uk/changelog/).

## 11. Inferred architecture and proposed implementation blueprint

The following is a reusable blueprint, not a reconstruction of proprietary classes.

### 11.1 Ownership layers

| Layer | Proposed responsibilities | Must not own |
|---|---|---|
| Host adapter | Viewport events, selection hooks, transactions, asset API, scene persistence | Core topology rules tied to a single UI widget |
| Authoring model | Stable IDs, geometric intent, relationships, styles, overrides, source revisions | Temporary render buffers |
| Topology resolver | Split/merge runs, adjacency, components, bounded regions, surface scopes | User input handling |
| Constraint resolver | Supported placements, heights, cutouts, connection ownership | Asset destruction or UI dialogs |
| Geometry builders | Shells, slabs, stair parts, roof envelopes, trim | Durable user paint keyed only by triangles |
| Pack resolver | Semantic roles, units, fit envelopes, length variants, seating corrections | Structural dimensions inferred silently on every frame |
| Placement resolver | Repeated modules, corner reservations, tiling, stretch/cut policy | Baked-asset identity |
| Presentation | Ghosts, highlights, gizmos, visibility, catalog | Authoritative source design |
| Bake service | Output manifest, materials, collision, reuse, source linkage | Lasting edits made directly into output |
| Diagnostics | Measurements, explanations, phase timing, validation scenes | Hidden mutation during a read-only audit |

### 11.2 Suggested persistent entities

```text
AuthoringContainer
  id, localTransform, buildBoundary, groundElevation, schemaVersion
  sourceRevision, bakeIdentity
  levels[] / structures[]

WallRun
  id, levelId, endpointRefs, profileRef
  sideAssignments[inside/outside or sideA/sideB]

Opening
  id, hostSurfaceRef, localStation, elevation, facing
  bundleRef, cutEnvelope, removeFoundation

Stair
  id, origin, heading, targetRef, flightAndLandingIntent
  countOverride, width, railAndWallOptions, stairwellOverrides

Roof
  id, levelRef, footprintIntent, form, pitch, orientation, styleRef
  assemblyOptions or assembly membership

Style / Piece
  stableId, kind/role, assetRef, fitEnvelope, axisConvention
  seatCorrection, permittedFitModes, dependencies

SurfaceAssignment / PieceOverride
  semanticTargetKey, styleRef, swatchRef, materialSlotKey

BakeRecord
  sourceId, sourceRevision, settings, outputManifest
  resourceReferences, timestamp, status
```

Rooms and roof clusters may be derived entities, authored entities, or a mixture. The docs establish their behavior but not storage. Choose a persistence strategy that can preserve metadata through region changes; do not assume it is enough to recompute anonymous polygons.

### 11.3 Suggested edit pipeline

```text
input gesture
  → preview candidate command
  → resolve snapping and constraints
  → show valid/invalid result and exact scope
  → commit one transaction
  → update authoritative model and revision
  → rebuild affected topology and dependencies
  → regenerate affected geometry and module placements
  → reconcile overrides by semantic IDs
  → update presentation and stale-bake state
```

An initial implementation can rebuild a whole container for correctness. Later optimization should use measured dirty dependencies. The docs expose rebuild performance commands and roof caches; they do not establish a complete incremental dependency graph or its implementation.

Appearance-only changes should use a material path. Camera cutaways should use presentation updates. Moving a whole assembly should ideally change its local transform rather than recompute identical geometry; the feasibility depends on the target project.

### 11.4 Topology and numeric proposals

- Use local authoring coordinates and explicit unit conversion at host boundaries.
- Represent snapped cardinal/diagonal design points consistently, with explicit tolerance policy for geometric intersections.
- Separate the snapped intent from fitted visual results; a fence can be authored on grid but seated on a stairwell rim.
- Normalize polygon winding, handle tiny edges, and reject self-intersections with understandable feedback.
- Preserve edge lineage through split/merge operations so attached openings and side assignments can migrate predictably.
- Distinguish geometric tolerance, snapping distance, modular fit tolerance, and collision approximation tolerance.
- Give shared connection parts explicit ownership to prevent duplicate posts, caps, or seams.
- Version the saved schema and pack descriptors. Validate references after load and migration.

These are proposed engineering decisions. No exact numeric robustness strategy is published for hausTools.

## 12. The dependency graph to reproduce behavior

| Change | Expected dependent effects from documented behavior |
|---|---|
| Move or reshape a wall | Adjoining runs, detected rooms, floors, hosted openings, cladding, scope boundaries |
| Close or break a loop | Room existence and derived floor coverage |
| Add a storey | Floor/ceiling coverage, stairwell subtraction, available roof placement level |
| Raise connected foundation | Walls, floors, roofs, openings, overlays, and related assembly heights |
| Add or contact a deck | Foundation lower bound, porch steps, fence landing gap |
| Change stair shape or landing | Steps, rails, under-stair walls, stairwell, lining, guard transitions |
| Resize stairwell | Hole boundary, edge trim, attached fence corners, stair exit connection |
| Change roof or assembly | Intersections, closures, trim, gutters, attic surfaces, collision |
| Replace a catalog piece | Remeasurement, seating, placements using it, affected baked staleness |
| Edit shared style | Every object using that style's settings |
| Edit shared swatch | Every assigned surface or piece using that swatch |
| Move/rotate plot | Whole design, attachments, grid, overrides, placement preview |
| Re-bake | Generated assets and every placed reference to the shared building |

**Proposed:** store and inspect this dependency structure explicitly. It is otherwise easy to repair a visible mesh while leaving its cutout, collision, or attachment out of date.

## 13. Diagnostics are a first-class subsystem

The official commands demonstrate several distinct debugging needs:

| Need | Reference examples | Suggested equivalent capability |
|---|---|---|
| Verify imported dimensions | ScanKit, DumpKit | Report units, measured bounds, declared module span, role, and deviations |
| Verify placement | DebugPlacement, DiagnoseKit | Label pieces and generate a small deterministic validation assembly |
| Verify seams | DiagnoseWallJoints, DiagnoseGutters | Measure endpoint gaps and orientation errors |
| Explain roof decisions | RoofWhy, DebugRoofs, RoofViz | Expose candidate surfaces, winners, cuts, and closure layers |
| Inspect actual output | DumpShell | Export generated geometry for isolated diagnosis |
| Verify bake lighting | BakeAudit | Validate rendering metadata required by the host |
| Profile changes | RebuildPerf and trace mode | Time topology, constraints, shell, tiling, materials, collision, and bake phases |
| Verify collision | ShowCollision | Overlay blockers, omissions, and source role |

**Analysis:** an “explain why” function is more useful than only logging “generation failed.” For future work, errors should identify the source entity, violated contract, measured discrepancy, and affected output.

Some reference diagnosis commands create or replace test buildings. Do not describe every diagnostic as read-only, and do not run their future equivalents in a user's working scene without honoring their mutation scope.

Evidence: [console commands](https://docs.prophaus.co.uk/reference/console/), [fixing pieces](https://docs.prophaus.co.uk/authoring/fixing/).

## 14. Failure patterns and regression plan

These are proposed test scenarios derived from the documented behavior and release notes. They have not been run against hausTools or the user's project.

| ID | Scenario | Required observation |
|---|---|---|
| T01 | Draw an open wall chain, close it, then undo | Floor appears only on closure and disappears consistently on undo |
| T02 | Join cardinal and diagonal walls | Correct junctions, side identity, and no misplaced corner modules |
| T03 | Split a painted room with a new wall | New regions form with a deliberate material inheritance policy |
| T04 | Move a wall carrying two openings | Openings remain hosted, ordered, and clear of reserved corners |
| T05 | Insert/delete an opening in a fully clad wall | Shell, finish, liner, and collision agree on the aperture |
| T06 | Pair different interior/exterior opening variants | Both sides expose the same intended opening |
| T07 | Use a near-modular mesh, such as 290 cm in a 3-cell slot | Validator flags the physical gap even if rounded slot classification succeeds |
| T08 | Omit a short length or a required corner | Unsupported fill is explicit; no silently hidden gap |
| T09 | Add taller decorative wall art | Explicit structural height prevents unexpected storey movement |
| T10 | Draw two touching decks into an L | One valid outline, defined style inheritance, no internal skirts |
| T11 | Raise a structure by deck contact; delete deck | Height behavior matches the chosen one-way constraint policy |
| T12 | Two detached structures share a plot; add a floor | Correct selected structure changes; the other remains at its count |
| T13 | Place stairs before the upper floor exists | Later floor generation subtracts the stored stairwell |
| T14 | Turn stairs, slide a landing, resize stairwell | Treads, railing, lining, holes, and guard transitions remain coherent |
| T15 | Porch stairs meet a fenced deck | Correct rise, exit gap, and one owner for transition posts |
| T16 | Resize a guarded stairwell | Guard follows the rim in the same transaction |
| T17 | Overlap gable, hip, and shed roofs | Valleys, hidden spans, closures, trim, and collision agree |
| T18 | Roof abuts a structure several storeys taller | No roof or attic penetration into occupied space |
| T19 | Toggle roof overhang in a cluster; undo | Assembly updates together without lost footprint intent |
| T20 | Place a gable/shed-side window | Cut reaches every visible and blocking layer |
| T21 | Change pitch on tiled roof finish | Tile scale remains consistent; cuts receive sensible UVs |
| T22 | Rotate an asymmetric object in preview, then place | Preview and committed handedness and rotation match |
| T23 | Move/rotate a multi-storey painted plot | Grid, geometry, attachments, and overrides retain correspondence |
| T24 | Enter dollhouse and paint through its cut | Hidden geometry does not intercept the intended pick |
| T25 | Enter isolate with previously hidden scene objects | Exiting restores exact previous visibility |
| T26 | Bake while viewing a lower storey | Full building is baked, independent of edit visibility |
| T27 | Duplicate a baked source and bake both | Independent identities and outputs; neither overwrites the other |
| T28 | Re-bake one source used by multiple placed copies | All intended references update and unrelated buildings remain correct |
| T29 | Share identical meshes with different instance paint | Geometry shares while appearance remains distinct |
| T30 | Cancel or fail a bake | Clear state; proposed implementation retains prior valid output |
| T31 | Save/reload corrected catalog transforms and trim facing | Corrections and references persist without drift |
| T32 | Undo a long drag and redo it | One logical step restores design and every dependent object |
| T33 | Bake an open doorway with a frame carrying bad collision | Collision audit identifies the asset causing the blockage |
| T34 | Sweep a library with cross-map references | Owned unused resources only; no broken references |

Release evidence includes duplicate bake identity, upper-floor paint loss during plot movement, incorrect preview rotation, missing persisted trim facing, roof/wall penetrations, and stairwell/fence transition defects. The proposed tests translate those failure classes into reusable checks without assuming their old bugs still exist.

Evidence: [current changelog](https://docs.prophaus.co.uk/changelog/), [sampled archive entries](https://docs.prophaus.co.uk/changelog-archive/).

## 15. What transfers to a road-system project

The user deliberately deferred this decision. The mappings below are possibilities, not an accepted scope or implementation plan.

| Reference concept | Possible reusable principle | Potential road-system counterpart |
|---|---|---|
| Plot/container | Local ownership and editing boundary | Road corridor, work area, block, or district |
| Wall network | Connected editable design graph | Road centerlines and junction relationships |
| Derived rooms | Regions derived from a network | Blocks or candidate parcels, after domain-specific validation |
| Cladding | Asset finish separated from structural intent | Curbs, barriers, sidewalks, markings, repeated fixtures |
| Opening | Hosted feature with exclusion footprint | Driveway, access break, crossing, or barrier gap |
| Style pack | Typed asset and dimensional contract | Road profiles and compatible roadside asset sets |
| Connection ownership | One producer for shared transition geometry | Junction corners, end caps, shared poles or barriers |
| Height constraints | Dependents respond to host geometry | Vertical profiles and connected surface transitions |
| Baked library | Generated source separated from reusable output | Optimized road chunks or reusable streetscape assemblies |

**Critical limit:** hausTools' snapped wall grammar does not solve arbitrary curved roads, vertical alignment, banking, variable lanes, terrain cuts/fills, intersection traffic semantics, drainage, or civil-design constraints. A road adaptation must use the project's actual domain model. If buildings are desired beside roads, frontage, parcel creation, setbacks, access, and elevation fitting become additional systems; none is established by these docs.

The transferable design is the layered authoring workflow. Whether building generation becomes a separate module or road details reuse this workflow remains open until the project is inspected.

## 16. Provisional development sequence

This is a dependency-based sequence for discussion after project intake. It is not a commitment to rebuild all hausTools features.

| Stage | Deliverable | Exit condition |
|---|---|---|
| A. Project audit | Current architecture and target use case mapped | Identify existing graph, geometry, persistence, undo, asset, and output facilities |
| B. Authoring foundation | Stable semantic model, local coordinates, versioned persistence, commands | Save/load and undo a small editable design without losing identity |
| C. Vertical slice | One design operation through preview, shell, asset finish, and output | A structural edit keeps finish and assignments coherent end to end |
| D. Topology and fit | Junctions/regions or target-domain equivalents, validated pack rules | Exact module fill and clear invalidity on unsupported cases |
| E. Hosted features | Attachments, exclusions, per-side styles, materials | Changes preserve hosts and do not leave obsolete geometry |
| F. Coupled geometry | Chosen multi-level, stair, roof, or road-domain dependencies | Correctness on adversarial connection cases, with explanations |
| G. Production output | Stable bake identity, manifest, reuse, collision, source linkage | Repeatable output, safe replacement, and valid shared references |
| H. Scale and polish | Dirty rebuilds, caching, visibility tools, diagnostic UI | Profiled responsiveness on representative project scenes |

If the target is building construction, start with a small rectangle, one door, two wall finishes, and a reusable bake. Keep multi-roof solving and adaptive stairs outside the first slice unless the project already has those solvers. If the target is a road workflow, choose an equivalent small road edit rather than forcing the building sequence onto it.

## 17. Open questions that research cannot answer

- The user's project platform, language, repository layout, and current functionality.
- The desired feature boundary and which hausTools behaviors matter most to the user.
- hausTools' internal class names, source schema, algorithm implementations, threading, or numerical tolerances.
- Its exact tile packing strategy, room recognition algorithm, roof Boolean/clip implementation, and deduplication hashing.
- Its real measured rebuild times, memory use, asset count limits, or production-scale performance.
- Behavior for self-intersecting plans, courtyards with nested loops, degenerate footprints, missing references, and incompatible mixed pack dimensions beyond documented warnings.
- Full migration guarantees across versions. The docs say saved levels survive updates, but no comprehensive migration schema was inspected.
- Feature availability in the user's installed version; the live docs include Unreleased material.

These remain explicit unknowns. Do not fill them with confident claims based on the interface or marketing language.

## 18. Handoff instructions for the next development session

1. Read this file and `HAUSTOOLS_SOURCES.md` before requesting a repeat of the research.
2. Honor the user's sequence: the project is supplied after this handoff. At that point inspect it before selecting an engine-specific architecture.
3. Read applicable repository instructions and identify the actual source of truth, graph/topology model, mesh builders, persistence, undo, asset descriptors, and export pipeline.
4. Map existing facilities to the layer table in section 11; reuse working systems rather than creating a parallel authoring core by default.
5. Confirm the concrete feature slice from the supplied project and user direction. Do not presume buildings versus roads from this research alone.
6. Choose a small end-to-end slice and state its observable acceptance criteria.
7. Separate documented reference behavior from design proposals in implementation discussions.
8. Preserve user content and source identity; treat generated geometry as reproducible output.
9. Use the regression scenarios relevant to the chosen slice; do not promise full hausTools parity from a limited prototype.
10. Verify current documentation only where version details affect the work. The handoff already preserves the core research.

### Ready-to-paste continuation brief

> We studied PropHaus hausTools as a reference for a possible addition to my road system. Read HAUSTOOLS_ANALYSIS_AND_HANDOFF.md and HAUSTOOLS_SOURCES.md. The study covers its design model, procedural shell, modular packs, contextual editor, geometry dependencies, painting, baking, diagnostics, and failure cases. The handoff distinguishes documented behavior from inferred architecture and proposed implementation. I am now providing the project. Inspect its architecture and repository instructions first, then map the relevant hausTools ideas onto it and propose a small complete implementation slice. Do not assume the engine or whether the feature is buildings or road editing before reading the project and my direction.
