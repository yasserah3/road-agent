# HTML viewer: cascaded shadows and the exported look

## Shadows

The exported viewer uses **three shadow cascades** that follow the camera:

- **Near:** about 46 m, sharp (a few centimetres per shadow pixel).
- **Middle:** about 210 m.
- **Far:** out to the farthest shadow-casting object, plus its shadow's length on the ground (up to 10 times its height).

Each cascade is fitted to its slice of the view. Each pixel takes the sun's shadow from the slice it is in, with a short blend at the edges between slices.

- **The sun still lights the scene.** The cascade lights have zero brightness and only cast shadows. A material that is not patched shows the sun without a shadow, never double lighting.
- **No cut-off shadows.** The old single shadow map covered only a square around the orbit point, so shadows were cut off near the ground and missing further away.
- **No stripes on walls at low sun.** Casters render into the shadow maps with a slope-scaled depth offset. Front faces still cast, so open and single-sided objects keep their shadows, and cut-outs keep working.
- **A huge ground plane does not stretch the cascades.** Their reach and depth range come from the shadow casters, not from the whole scene.
- **Flat ground layers receive shadows but do not cast them.**
- **Static scenes redraw shadows only when needed:** when the camera, the sun or moving actors change them.

Code: `ui/web-lighting.js` (`createSunCascades`, `createWebShadowController`).

**The 3D tab uses the same cascades** (`ui/view3d.js`):

- They update every frame as the camera moves; shadow maps are redrawn only when a cascade moves or the sun changes, and every frame while traffic runs.
- Objects added to the scene are picked up a few times a second.
- The road materials' relief shader keeps its own shadow term and gets the cascades too.
- Exported scenes still get a normally casting sun.
- A shadow can reach up to 10 times its caster's height, also over the 3D tab's ground disc.

## Look (film, grade, LUT)

The export carries the 3D tab's look: the film response, exposure, white balance, contrast, colour grading and the LUT data itself.

- **The viewer applies it after every frame,** with the same shader as the 3D tab (`ui/web-look.js`, which the 3D tab's Look panel also uses).
- **It is independent of the lighting.** Changing the time of day, the sky or the exposure in the viewer keeps the look.
- **Older HTML files need exporting again** to get it.
