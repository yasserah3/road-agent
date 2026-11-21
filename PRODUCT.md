# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary: the owner and their team.** They run Road Texture Agent as their own production
  tool, on Windows PCs on an office LAN. Each person runs the local server and works in the browser.
  The team are skilled users who come back to the app daily. They are not all its authors, so
  every feature must be learnable by a colleague who did not build it.
- **Secondary: clients and the public.** They never open the app. They open the exported HTML
  scenes, often on a phone, on any network, with no setup, no account and no install.

## Product Purpose

Road Texture Agent turns real places and designed objects into textured 3D road scenes, and
shares them. All of these jobs carry equal weight:

- **Real-place 3D scenes.** A real area (map, satellite, coordinates) becomes a textured 3D
  road scene with buildings and plants, shared as a walkable HTML viewer.
- **Game and engine assets.** Road textures and 3D models are exported as GLB for use elsewhere.
- **Client presentations.** Walkable scenes are made to show projects to clients and
  stakeholders.

Success means a scene goes from source to a shareable, smooth result without hand fixes. The
team can repeat the result, and the textures stay identical after any speed or UI change.

## Positioning

The app is one local pipeline. A road-texture model trained on the team's own data generates the
roads. Dynamic creation builds editable buildings, and imported scenes and plants are placed in
the same space. The result exports to both GLB and a self-contained HTML viewer. Generic map or
3D tools do not join learned road textures, parametric buildings and offline web delivery in one
workspace.

## Operating Context

- **Tabs, in workflow order:**
  - Train: priming and training pairs that teach the road texture.
  - Generate: map input, project area, objects and plants, roads, review.
  - 3D: scene, light and sky, view and render, web export.
  - Dynamic creation: the building editor.
  - Layout.
  - Memory: recorded steps and recall.
- **Runs locally.** A FastAPI/Python server and a three.js browser UI, at
  `http://127.0.0.1:8765`. The workspace folder holds user data; it is the user's, never deleted.
- **Long jobs.** Training, generation, 3D builds and exports take seconds to minutes. They report
  progress lines in the console ("stage · 42% · …").
- **Web export.** Two files:
  - A desktop HTML package (folder ZIP).
  - A single-file mobile HTML that works fully offline on any network.

  Each can go to the Downloads folder, or be published to a network folder with a `file://` URL
  and path to copy.

## Capabilities and Constraints

- **Capabilities:**
  - Imported 3D scenes, with buildings, foliage of several kinds with LOD and impostors, or the
    whole layout.
  - Grid, curve, layout and free (count-based) object placement, with drag, rotate, add and
    delete.
  - Bridges, decals and large road areas.
  - Looks, skies and HDRIs, baked light and shadows.
  - GLB export.
- **Hard constraints:**
  - Optimisation and UI work must not change any feature, process or output. Textures and
    exported packages stay byte-identical.
  - Element ids, handlers and settings are contracts.
- **The mobile export** is one file with no network requests. It must stay smooth on phones,
  with LOD and quality tiers.
- **Terminology** follows the app: tabs, panels, Update view, Export web scene, Project name,
  Desktop / Mobile export, placements, copies.

## Brand Commitments

- The name is **Road Texture Agent** ("Road Agent" for the repository).
- The owner prefers little or no visible text. Explanations live in tooltips and in a "!" help
  pop-up, with images where they help, rather than paragraphs on the panels.

## Evidence on Hand

- `docs/` has a feature document per area, with behaviour, limits and validation commands.
- `ui/help/catalog.json` and `ui/help/*.webp` hold the help text and its pictures.
- There are no testimonials, client case studies, benchmarks or pricing. Do not invent them.

## Product Principles

1. **Never break the pipeline.** Behaviour and outputs are fixed. Design changes are additive
   and reversible, and are verified against the running app.
2. **Teach through the interface, not paragraphs.** Learnability for teammates comes from
   tooltips, "!" help, grouping and workflow order, not more text.
3. **Show the work.** Long jobs always show progress, what is running, and when it is finished.
4. **Shareable anywhere.** The exports must open for a client on any device and network,
   without setup.
