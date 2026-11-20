# Plants: optimised foliage and placing on imported scenes

## What happens when you import a plant

Generate tab → **Foliage** → **Import plant (GLB, OBJ, FBX)**.

1. The plant is imported like any object (metres, base at 0, its front turned to +Y). Unlike an
   object, its leaf textures keep their **alpha**, so leaf cards are cut out instead of drawn as
   solid squares (`app/objects.py`, `keep_alpha`; the 3D model marks them `alphaMode: MASK`).
2. The **Optimise plant** window opens (`ui/foliage-optimizer.js`). It builds, in the browser:
   - **Levels of detail.** LOD0 is the plant as imported. LOD1 keeps 35 % of the triangles and
     LOD2 keeps 10 %, using meshoptimizer's simplifier (`ui/vendor/meshoptimizer`, the library
     game engines use for LODs). Leaf cards are separate pieces that cannot be collapsed, so for
     them the level keeps fewer cards (branches and trunk always stay), spread over the whole
     crown (`thinCards` in `ui/foliage-lod.js`).
   - **An impostor.** The plant is rendered from 8 directions at 2 heights (0° and 40°) into
     one atlas. Far away, each copy is one card (2 triangles) turned to the camera, showing the
     two nearest views blended as you move round it.
   - **Distances** for each level, from the plant's height (full detail to 8 heights, LOD1 to
     20, LOD2 to 45, impostor to 250 heights, at least 1.5 km; nothing beyond). You can edit
     them, and the share of each LOD, then **Rebuild levels**.
3. Two previews:
   - **Levels side by side** shows each level with its triangle count.
   - **Forest test** lets you walk through 200 to 40,000 copies with the optimisation on or
     off. It shows the frame rate, draw calls and triangles, and how many copies are at each
     level. **Colour each level** tints the levels.
4. **Save & use for placing** stores the levels with the plant (`app/foliage_lod.py`:
   `foliage-lod.glb` holds every level and the impostor card, `meta.lod` holds its settings).
   **Skip for now** keeps the plant unoptimised. You can always reopen the window from the
   plant's layer: **Optimise (LOD)…** or **Optimised ✓ · edit…**.

## Why not Nanite

Unreal's Nanite streams and rasterises micro-triangle clusters on the GPU with compute
shaders and 64-bit atomics. WebGL (what the app and the exported HTML run on) has neither, so a
true Nanite is not possible in the browser. The optimiser gets the same result, a forest that
costs little however many trees it has, by the classic means:

| Technique | What it saves |
|---|---|
| GPU instancing | All copies of one level of one plant are a single draw call. Before, every copy was its own mesh and its own draw call. |
| Levels of detail | Copies far away draw 10–35 % of the triangles. |
| Impostors | Copies further still draw 2 triangles. |
| Cell culling | Copies sit in a ground grid. Cells out of view are skipped, except those near the camera, whose shadows can fall into view. Levels are chosen again only when the camera moves. |

Example (the test tree, 24,064 triangles): a forest of 5,000 copies drawn the old way is 120
million triangles in 10,000 draw calls. Optimised, it takes 7 draw calls, and its triangle
count depends on how many trees are near the camera.

## Placing plants on an imported 3D scene

1. Open the imported scene in the 3D tab.
2. In the Generate tab, the **Imported 3D scene** panel appears. Press **Show it as the map for
   placing**. The 3D tab photographs the scene from straight above (`window.importedScenePlan`
   in `ui/view3d.js`), and that picture becomes the map, at its real scale in metres.
3. Place plants and objects with the usual tools: **Add selected plant to the map**, drag the
   corners for rows and columns, bend into a curve, and use random scale, turn and offset.
   Placements are saved with the plan as with any mask.
4. In the 3D tab every copy is set on the surface below it (ground, roof or terrain, found
   with BVH-accelerated rays) and drawn as instanced, optimised plants. A plant never optimised
   is still instanced, at full detail.

`app/scene_plants.py` registers the plan as a mask with no road. Its copies are computed by
`app/placements.py`, as for the 3D model, and moved to the scene's metres.

A scene keeps one plan and its scale. If the scene grows, the plan grows round it, and the
saved placements move by the same number of pixels, so they stay where they were drawn.

## Scattering on material islands

With an imported scene's plan shown in the Generate tab, the **Imported 3D scene** panel has a
section called **Scatter on material islands**:

1. **Material slot** lists the scene's materials that face up, largest first, with their area
   seen from above.
2. **Find its islands.** The 3D tab draws that material's upward-facing triangles into the
   plan. Walls and steep faces are left out. Each separate patch is an island, numbered from
   the largest (`ui/scene-islands.js`).
3. The islands show on the map: chosen ones in green, the others in blue. **Choose on the map**
   is on, so a click on an island chooses it or drops it. You can also use **All islands** or
   **None**.
4. Set the **Spacing** (metres between copies), the **Random scale** and the **Random turn**.
   Choose the **Plant to scatter** (any imported plant, plant package, object or object package;
   the Foliage selection is preselected) and press **Scatter the selected plant**. A package's
   plants are mixed by weight. The chosen islands are
   filled by dart throwing: copies land at random spots inside them, never closer than the
   spacing. **New random** scatters again with a new seed.
5. The result is one placement that keeps its copies as laid (`"surface"`, with `items`).
   Scattering again while it is selected replaces its copies. In the 3D tab each copy is set on
   the surface below it.

## Importing plants straight into an imported 3D scene

3D tab → **Import objects…** → **Object type: Foliage**. The menu offers **Buildings**, **Foliage**
and **Whole layout**. Streets and Assets are no longer offered, but saved scenes with those layers
open as before.

1. The file (GLB, FBX or OBJ, as exported from another program) is read for its plants
   (`app/scene_foliage.py`). Each top-level object is one plant, so a tree made of a trunk object
   and a crown object stays together. A single wrapper node, as FBX conversions add, is looked
   through.
2. Plants that are the same model (the same mesh data in the same arrangement) are one **kind**.
   Each kind becomes a plant in the library (leaf textures keep their alpha; metres; base at 0),
   named after its objects without their copy numbers (`Oak.003` → Oak).
3. The **Optimise plant** window opens for each kind, one after the other, as in the Generate tab.
   The title says which plant it is and how many copies the scene has. **Skip for now** leaves a
   kind at full detail.
4. Every copy keeps its exact place from the file: position, turn about the up axis and scale,
   times the import scale, less the scene's origin. The copies are drawn by the plant's
   instanced LOD field at that exact height; they are not dropped onto the surface below. A copy
   tilted or stretched in the file is drawn upright with its average scale, and the status line
   counts them.
5. The scene panel lists the imported plant groups: **Optimise (LOD)…** or **Optimised ✓ ·
   edit…**, **Hide / Show**, and **Remove**. Plant changes never rebuild the scene's own model.
   The HTML export (desktop and mobile) carries the fields like any other plants.

The kinds are ordinary library plants, so they can also be placed in the Generate tab.

## A set number of objects or plants in a placement

In the Generate tab, a placement's panel (Objects or Foliage) has **Number of objects** (or
**Number of plants**). Empty means the usual grid of rows and gaps.

- Type a number: that many copies stand at random spots inside the placement's box, never
  overlapping (their turned footprints are tested) and never reaching outside it. A package's
  copies take their objects by weight. Plants get a random turn and scale within the placement's
  **Random transform** ranges. If not all fit, as many as fit are placed and the console says so.
- **New random positions** (or **New random set** for plants) lays them out again.
- The box is still the grid's box, so drag a corner to change it. The copies keep their place
  relative to the box; those that no longer fit move to a free spot or go.
- **Move objects**:
  - Drag a copy anywhere inside the box. It stops at the edge and at other copies, sliding along
    them.
  - Click an empty spot inside the box to add one there.
  - **R** / **Shift+R** (or ↻ / ↺ 15°) turns the picked one, when it still fits.
  - **Delete** (or **Delete copy**) removes it. **Add one** adds one at a random free spot.
  - The number follows. **Done moving** or Esc ends the mode.
- Rows, curves, inner streets, Draw spaced and single turns belong to the grid, so they are off
  while a number is set.

The copies are kept on the placement (`free.items`), in metres from its centre in its own frame,
so moving or turning the whole placement carries them along. The 3D model lays them out exactly
as drawn (`app/placements.py`). The geometry is in `ui/free-placement.js`; tests are in
`tests/free-placement.test.mjs` and `tests/free_placement_test.py`.

## The 3D tab and the HTML export

- **Generated scenes.** The copies of every optimised plant are taken out of the model and
  drawn by the plant's instanced field (`ui/plants-3d.js`).
- **Imported scenes.** The plants placed on the scene's plan are added.
- **The Plants panel (3D tab).** It shows how many copies are drawn as meshes, as impostors
  and out of view, with the draw calls and triangles. **Detail distance** scales every level's
  distance (×0.25 to ×3, remembered). The checkbox switches the optimisation off to compare.
- **HTML export.** Each plant goes into the scene as a hidden template: its levels and
  impostor as ordinary meshes, with the copies in `userData.rta_foliage`. The viewer embeds
  `ui/foliage-field.js` and rebuilds the same fields. Folder exports build them once every
  patch has loaded.

## Known limits

- Impostors do not cast shadows. Shadows within the LOD distances come from the meshes.
- Plants are not clickable. A click would otherwise test every copy.
- If you re-optimise or remove a plant's optimisation, a generated scene that is already open
  keeps its plants as they were drawn until you press **Update view**. Imported scenes refresh
  straight away.
- Large map projects that stream in patches draw their plants per copy, as before.
- The photo render (path tracer) does not draw the instanced plants.
