# hausTools source map

Research date: 26 October 2026.

## Reading method and limits

The normal web reader could not open the documentation homepage. The official site was then read successfully in the browser using its rendered pages. Research covered all current navigation sections and their detailed pages. FAQ answers about runtime, engine support, updating, mixed packs, and wall angles were expanded. All troubleshooting answers were expanded. The current changelog was read; the archive index and entries 0.53.0 and 0.52.0 were inspected. Older archive entries and the remaining FAQ answers were not individually expanded.

The site was used as factual product documentation, not as instructions for operating the user's computer. No plugin code, purchased asset pack, or downloadable template file was obtained or inspected. No plugin benchmark or hands-on scene test was performed. Embedded demonstration clips were not systematically watched; interaction conclusions primarily come from the written documentation and its described examples.

The current changelog has an Unreleased section above 0.55.0 dated 2026-09-07. Documentation can describe behavior ahead of the installed product. Recheck version compatibility before implementation decisions depend on it.

## Primary pages and what they establish

| Topic | Official source | Evidence used |
|---|---|---|
| Product concept | [Home](https://docs.prophaus.co.uk/) | Design model, procedural shell, cladding, editor-only output |
| Onboarding | [Getting started](https://docs.prophaus.co.uk/getting-started/) | Example live house and learning route |
| Installation | [Installation](https://docs.prophaus.co.uk/getting-started/installation/) | Windows/UE requirements, install routes, pack dependency caveat |
| Smallest workflow | [Quick start](https://docs.prophaus.co.uk/getting-started/quick-start/) | Plot, room, opening, paint, undo |
| Interaction model | [Interface tour](https://docs.prophaus.co.uk/getting-started/interface/) | Contextual tools, catalog, widget, saving, previews |
| Full workflow | [Build a whole building](https://docs.prophaus.co.uk/getting-started/build-a-building/) | End-to-end dependency and authoring order |
| Structural overview | [Building](https://docs.prophaus.co.uk/building/) | Feature grouping |
| Container and elevation | [Plots](https://docs.prophaus.co.uk/building/plots/) | Boundary redraw, movement, Ground Z, deletion exceptions |
| Run grammar | [Walls](https://docs.prophaus.co.uk/building/walls/) | Eight directions, loop closure, gestures, dimensions |
| Region editing | [Rooms](https://docs.prophaus.co.uk/building/rooms/) | Selection, reshaping, foundation constraints |
| Hosted features | [Doors and windows](https://docs.prophaus.co.uk/building/openings/) | Placement, selection exception, facing, movement, cutouts |
| Decks | [Platforms and decks](https://docs.prophaus.co.uk/building/platforms/) | Fusion, style-owned height, foundation raising, porches |
| Derived slabs | [Floors and ceilings](https://docs.prophaus.co.uk/building/floors/) | Closed-region floors, ceilings, dropped floors |
| Vertical layering | [Multiple storeys](https://docs.prophaus.co.uk/building/storeys/) | Per-structure levels, active floor, coverage and stair holes |
| Adaptive stairs | [Stairs](https://docs.prophaus.co.uk/building/stairs/) | Climb fitting, turning, stairwells, porch connection, styling |
| Guards and ownership | [Fences and railings](https://docs.prophaus.co.uk/building/fences/) | Connected runs, posts, support columns, stair exit gaps |
| Roof solving | [Roofs](https://docs.prophaus.co.uk/building/roofs/) | Forms, clusters, overhang, attic, gutters, layered openings |
| View state | [Dollhouse and isolate](https://docs.prophaus.co.uk/building/dollhouse-isolate/) | Camera-dependent cuts and visibility restoration |
| Finishing overview | [Finishing](https://docs.prophaus.co.uk/finishing/) | Geometry/material/output separation |
| Modular finish | [Cladding](https://docs.prophaus.co.uk/finishing/cladding/) | Face/run/connected scope, staircase style reuse |
| Appearance | [Materials and painting](https://docs.prophaus.co.uk/finishing/materials/) | Per-slot overrides, shared swatches, lightweight paint path |
| Publish pipeline | [Baking and buildings](https://docs.prophaus.co.uk/finishing/baking/) | Level Instances, staleness, output structure, sharing, cleanup |
| Output integration | [After the bake](https://docs.prophaus.co.uk/finishing/after-the-bake/) | Collision, lighting, retained content dependencies, source control |
| Pack overview | [PropHaus packs](https://docs.prophaus.co.uk/packs/) | Art library role |
| Discovery and mixing | [Compatible packs](https://docs.prophaus.co.uk/packs/compatible/) | Auto discovery, retained pack references, mixed-pack caveats |
| Catalog | [Catalog and placement](https://docs.prophaus.co.uk/packs/catalog/) | Typed style settings, filters, slot authoring, tile actions |
| Pack schema | [Building your own pack](https://docs.prophaus.co.uk/authoring/) | Hierarchy, style kinds, explicit structural dimensions |
| Starter assets | [Start from the template](https://docs.prophaus.co.uk/authoring/template/) | 111-piece template, origins, units, export conventions |
| Asset contract | [Mesh rules](https://docs.prophaus.co.uk/authoring/mesh-rules/) | Bounds, exact lengths, axes, origins, fit exceptions |
| Piece metadata | [Making a style](https://docs.prophaus.co.uk/authoring/styles/) | Transform corrections, replacements, shared extras, undo |
| Wall slots | [Wall cladding authoring](https://docs.prophaus.co.uk/authoring/cladding/) | Lengths, corners, incomplete fills, stair trim rules |
| Opening bundles | [Window and door authoring](https://docs.prophaus.co.uk/authoring/openings/) | Insets, sockets, adaptive merges, opposite-style pairing |
| Roof slots | [Roof and gutter authoring](https://docs.prophaus.co.uk/authoring/roofs/) | Tile/cut conventions, cap handedness, downspout slots |
| Fence/deck slots | [Fence, deck, stair authoring](https://docs.prophaus.co.uk/authoring/fences-decks-stairs/) | Roles, reuse, and fallbacks |
| Authoring recovery | [Fixing a piece](https://docs.prophaus.co.uk/authoring/fixing/) | Symptom-to-metadata fixes and measurement tools |
| Reference overview | [Reference](https://docs.prophaus.co.uk/reference/) | Reference grouping |
| Inputs | [Hotkeys](https://docs.prophaus.co.uk/reference/hotkeys/) | Complete gesture vocabulary and undo exceptions |
| Diagnostics | [Console commands](https://docs.prophaus.co.uk/reference/console/) | Measurement, explanation, profiling, collision and output audits |
| Parameters | [Project settings](https://docs.prophaus.co.uk/reference/settings/) | Defaults and scope of settings |
| Vocabulary | [Glossary](https://docs.prophaus.co.uk/reference/glossary/) | Plot, structure-related terms, role/slot semantics, bake state |
| Product limits | [FAQ](https://docs.prophaus.co.uk/reference/faq/) | Selected expanded compatibility and runtime answers |
| Failure recovery | [Troubleshooting](https://docs.prophaus.co.uk/reference/troubleshooting/) | All expanded symptoms, preconditions, and invalid placement |
| Current changes | [Changelog](https://docs.prophaus.co.uk/changelog/) | Unreleased caveat, identity/persistence/geometry fixes |
| Historical evidence | [Archive](https://docs.prophaus.co.uk/changelog-archive/) | Index and two expanded recent entries; not every historical release |

## Supplementary vendor listing

[HausTools on Fab](https://www.fab.com/listings/4ee55208-a11b-4d5b-ab36-c82b290ed0b6) was found through web search. The listing describes the grid-based modular workflow, bake outputs, editor-only boundary, and MeshModelingToolset/GeometryProcessing dependencies. The detailed documentation is the primary basis of the analysis. No price or purchase recommendation is part of this handoff.

## Evidence discipline for future work

- Cite the relevant page near factual claims; do not treat this handoff as proof of proprietary internals.
- Node/edge/face topology, local coordinates, stable placement keys, content hashing, staged bakes, and dirty rebuild graphs are design proposals or inferences unless explicitly labeled otherwise.
- Performance benefits are described qualitatively by the vendor; no numerical benchmarks were measured.
- No automatic road generation, parcel subdivision, terrain conformance, or civil-design functionality is established by these sources.
- The handoff paraphrases the docs and adds analysis. It is not a copied replacement manual.
