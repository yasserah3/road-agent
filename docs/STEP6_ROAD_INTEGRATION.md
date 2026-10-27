# Step 6: styled buildings in the road scene

Dynamic creation now publishes a styled building into a reusable road-scene object and can open multiple copies in the main 3D viewer. Doors, windows, hollow interiors, independent finishes, textures and physical UV scale travel through the production object/GLB exporter.

## Use it

1. Open a saved building in Dynamic creation. Draw a room and add openings and finishes.
2. In Properties, use **Road scene preview**. Choose 1–8 buildings per side and a gap, then **Preview in road scene**. This saves and publishes the source and opens two facing rows beside a simple straight sample road. It works without training a dataset.
3. Edit the source height, dimensions or finishes. Return to 3D and press **Update view**. All copies receive the saved source, while their placements, camera and lighting settings remain. Resizing can create overlaps; it does not silently rearrange the scene.
4. Use **Download road preview GLB** for a self-contained file with embedded textures and multiple instance nodes. The downloaded file was verified in the browser and its glTF structure is covered by tests.
5. For an actual generated project, use **Update object**, then Generate → Objects and the existing grid, curve, package, island or dataset-footprint placement tools. Source status identifies unpublished changes or a missing source. **Edit source** opens its building; **Update building** republishes its object. Update the 3D view or export through the existing project workflow.

The sample road is an isolated preview artifact. It does not replace the project's generation, mask or saved scatter. Generate 3D scene returns to the actual generated project when one is available.

![Six source-linked buildings after a height and exterior finish update](screenshots/dynamic-creation-step6.png)

## Placement and update contracts

- Publishing retains the object ID and its scale/quarter-turn settings, while assigning a new content revision. The source building's revision remains separate.
- Grid, curve and package placements snapshot raw object dimensions in their saved `spacing` record. Updating source geometry preserves copy centres and orientations. Live geometry and collision footprints still use current dimensions. Explicit placement edits, scale changes, package edits and **Reflow to current building sizes** can change positions intentionally.
- Island and dataset-footprint placements retain their existing explicit target positions. Dataset fitting continues to fit current geometry to the target parcel; this can change scale.
- The server captures missing spacing when scatter is saved. The browser captures it before replacing loaded object metadata. Legacy placements that were never saved with spacing cannot recover historical dimensions after an offline source change.
- Model cache keys use authoritative object metadata and geometry-file fingerprints. Geometry/material publications invalidate the objects part even if scatter is unchanged or the client supplies obsolete version stamps. Object versions do not invalidate the road base or surfaces.
- Deleting a source leaves its reusable object and previous preview download intact. Refresh reports the missing source. Transparent window glass does not cast an opaque live-view shadow.

## Implementation

`app/scene_buildings.py` and `ui/scene-buildings.js` isolate spacing and version dependencies. `app/placements.py` shares frozen spacing between project exports and previews. `app/building_road_scene.py` supplies the small original road context and invokes the production object/material pipeline.

New endpoints: `POST /api/buildings/{id}/road-preview`, `POST /api/building-scenes/{id}/refresh`, and `GET /api/building-scenes/{id}`. Preview settings are validated before object publication. Preview geometry is replaced atomically; previous files survive failed refreshes. Preview layout JSON and exported GLB live in the selected runtime workspace and are ignored by Git.

## Verification

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -p '*_test.py'
node --test tests/building-model.test.mjs tests/room-model.test.mjs tests/opening-model.test.mjs tests/style-model.test.mjs tests/scene-buildings.test.mjs
```

91 distinct checks pass: 56 Python and 35 JavaScript cases. Python discovery reports 60 because four baseline cases are also collected through their imported class. Coverage includes grid/curve/package stability, island/footprint behavior, explicit reflow, source status, server cache invalidation, multiple textured glTF nodes, embedded images, transparent glass, geometry/finish refresh without changed transforms, invalid settings and failed refresh preservation. Existing building, room, opening and style contracts also pass. The existing upstream HTTPX adapter warning remains.

Browser verification: six copies in the main viewer; source height 3→4 m and brick→chalk exterior; stale indication; Update view changes every copy while preserving framing; actual GLB download succeeds. The screenshot records the refreshed scene.

Limits: the preview is a straight sample road, not automatic city generation. A complete trained road-generation session and external 3D-editor import have not been manually verified. Shared walls, general room networks, ceilings, stairs and pitched roofs remain later milestones. Existing performance costs of many modular materials remain; this step does not claim city-scale optimization.
