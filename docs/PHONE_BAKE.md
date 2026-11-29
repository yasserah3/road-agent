# Baked light for the exported files

Phones lagged on Medium and froze on High because live shadows draw the whole scene again for
each shadow cascade, every frame the camera moves. **Baked light** (the Light choice of each exported version) takes that work away, and the sun stays fully adjustable on the phone.

## What is baked, and what stays live

| | How the phone gets it | Changes on the phone |
|---|---|---|
| Sky light, the soft shadows in corners, under eaves and under trees, and light bounced off nearby walls | Light maps, worked out once on this computer | Follows the sky's strength, so day, night and the strength slider still work |
| The sun's light | Live, as before | Turn it and move it freely |
| The sun's shadow | One sharp shadow map over the whole scene, drawn again only when needed | Redrawn when the sun moves or objects are hidden or shown; not every frame |
| Reflections, glass, water, plants' own lighting, traffic | Live, as before | Unchanged |

The sun's shadow map is drawn again in these cases:
- the sun moves or its strength changes;
- objects are hidden or shown;
- the camera comes to rest after moving, so plants that came into view or changed level cast their shadows;
- traffic is running, at most four times a second.

While you walk or orbit, the phone draws the scene once a frame with no shadow passes.
- **Shadow map size:** Low 1024, Medium 2048, High 4096 (capped at the phone's limit).
- **Low:** gets a sun shadow too, which it had none of before.

## Using it: the Light choice when you export

Each version in **3D tab → Web export** has a **Light** choice, decided at every export:

- **Live light:** exports straight away, with no baking.
- **Baked light:** the sky light, its soft shadows and the bounced light are baked into the file.

| | Desktop version | Mobile version |
|---|---|---|
| Meshes baked | Full detail | The phone's simplified meshes |
| Light map size | Medium 16, Large 32, Huge 64 pages | Small 4, Medium 8, Large 16 pages |
| Quality | Draft, Good, Best | Draft, Good, Best |
| The sun's shadow | Live cascades, sharp, as with live light | One shadow map, drawn when the sun moves |

With **Baked light**, the export bakes first when there is no bake yet for this scene, these settings
and this sky, and reuses the last bake otherwise, so a second export is instant. Moving the sun
doesn't make a bake out of date.
- **Before you export:** the note under the choice says whether a bake is ready, or how long the
  bake should take on this computer (known after the first bake).
- **While it bakes:** the note shows progress, and **Stop baking** ends it without exporting.

**Also export a mobile version:** with Live light for both, the phone page is made from the desktop
scene, as before. When either version has Baked light, the phone file is made next, on its own,
with its own Light choice, as `<project>-mobile.html`.

Baking works on scenes opened whole. A map built in patches says so and exports with live light.
The older **Bake light** (3D tab, the streets from above) still goes into desktop exports with Live
light. A desktop export with Baked light uses the new light maps instead.

## How it works (`ui/phone-bake.js`)

1. **Layout.**
   - Each mesh's triangles are grouped into nearly flat charts (within about 44° of the chart's
     first triangle). Each chart is laid flat and packed with a 2-texel gap into a block.
   - Copies of a mesh share one phone geometry with a second UV set (`uv1`), and each copy gets
     its own block.
   - Blocks are packed into 1024 px pages. The density (texels per metre) is the highest that
     fits the chosen size. A mesh too big for a page is capped at one page, so it can't take the
     detail from everything else.
   - **Grounds:** a flat ground reaching far past the scene gets a page of its own, seen from
     above over the scene and a margin. Past that, the page's edge (open ground) carries on.
   - **Simplification:** large meshes are simplified for the phone first (`web-mobile-lite.js`),
     so the layout and the file use the lighter meshes.
2. **Bake (GPU).**
   - The position and normal of every texel are drawn into a G-buffer.
   - A shader traces rays through a BVH (three-mesh-bvh) of every opaque mesh and every plant
     copy: sky rays for the sky's light and occlusion, and one bounce off what they hit.
   - Samples are added up over many passes, and the app keeps drawing between batches.
   - **What's lit:** opaque standard materials. Glass, water and plants keep live light but
     still cast shadows into the bake.
3. **Finish.** Each page is averaged, then given a light 3 × 3 blur among neighbours on the same
   surface. Empty texels round each chart are filled from their neighbours, so filtering never
   reads black. The pages are stored as sRGB PNG with one brightness scale.

**In the phone viewer:**
- **Materials:** marked materials (`rta_phone_bake`) take their diffuse sky light from the light
  map, scaled by the sky's strength now against the bake's. The live sky's diffuse light is left
  out, so nothing is lit twice. Direct sun light and reflections stay live.
- **Sun shadow:** `createWebShadowController(…, {static: {mapSize}})` gives the static
  whole-scene sun shadow.
- **Fixed-sun bake:** `bakePhoneLight(…, {withSun: true})` also bakes the sun's light and shadow.
  The viewer then switches the live sun off on those surfaces. It is kept for a later option and
  is not offered in the app.

## Checks

- **Layout tests** (`tests/phone-bake.test.mjs`):
  - boxes and spheres are charted with their whole area, and triangles keep their corners;
  - charts don't overlap, and blocks fit a page;
  - groups and attributes are kept;
  - a far-reaching ground gets its own page while the houses keep real detail;
  - copies share a geometry but get their own blocks;
  - page finishing fills gaps;
  - glass, water and plants keep live light;
  - the fingerprint changes when a mesh moves or the sky changes.
- **Browser:**
  - a bake and mobile export of an imported scene;
  - on an emulated Galaxy S21+, the baked file loads with the static shadow;
  - turning the sun with the lighting slider moves the shadow, with the bake still on.

## Render when still (`ui/web-still-render.js`)

**Render when still** (Desktop version, on by default) path traces the view in the exported desktop
viewer once the camera rests for about 0.65 s:
- It uses the same tracer and denoiser as the 3D tab's **Render photo**: bounced light, soft sun and
  sky shadows, and true reflections.
- The picture sharpens for as long as nothing moves, is cleared of noise at 16, 64, 256 and 1024
  samples, and fades in over the live view.
- Any drag, scroll, key or change of the light returns to the live view at once. It doesn't run
  while traffic plays or a building tour moves the camera.
- It doesn't start while the **Sun & sky** panel is open, or while a mouse button or finger is held
  (dragging a slider), and after a change of the light it waits about 1.5 s. Setting the sun doesn't
  flicker between the live and the traced light; the trace starts once the panel is closed.
- Plants and lamps (instanced) are traced as ordinary meshes, the nearest first, up to 2 million
  triangles.

**Render this view button** (Mobile version, off by default): the same, started by a button on the
phone (96 samples), because path tracing is heavy for a phone.

Both add about 2.5 MB to the file: the tracer, the denoiser and its weights.

It turns itself off, and the live view carries on, in three cases:
- on software graphics (SwiftShader, llvmpipe), where the tracer's shader takes minutes and can crash
  the graphics process;
- on a graphics card that cannot draw into float pictures;
- after the page ever lost its graphics context.
