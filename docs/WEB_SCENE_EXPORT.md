# Standalone web scene export

## Use

1. Build your road scene in the **3D** tab (or open a building's road preview).
2. Choose the lighting and starting camera view. Use **Update view** first if you want pending editor changes included. To include baked sunlight/sky illumination, run **Bake light** before exporting and leave the lighting as it was baked. The bake made for the current lighting is included, even with **Baked light** switched off; if the light changed after baking (time of day, sun, lamps or sky), the export note says the bake was left out.
3. Open **Export skies** under the GLB download area and check the HDRIs to include. Built-in and imported skies are listed. **Select all** includes every listed HDRI; **Physical only** clears all checks. Physical sky is always available. Initially the current HDRI is checked, or no HDRIs if Physical sky is active.
4. Click **Export web scene**.
5. Save `road-scene.html`. Open it in a current desktop browser, or upload it to a static website host. The export does not publish anything automatically.

The HTML contains the scene, model textures, Three.js, its navigation controls and its license. It uses no CDN and makes no requests to Road Agent when opened. A static host must allow inline scripts, import maps and blob module URLs. No Python backend or build process is needed for the viewer.

## Viewer controls

* Orbit: start a left drag over a surface to rotate around that point, without snapping the view to the centre. Each new drag picks a new pivot at the cursor. Scroll zoom anchors to the visible surface under the cursor. Empty-space picks fall back to the road-level plane or view direction. Right-drag or Shift-left-drag pans. Touch gestures use OrbitControls.
* **Scroll speed** adjusts mouse-wheel zoom in both Orbit and Free camera, from 0.25× to 4×. It is independent of Walk speed; 1× keeps the original wheel sensitivity. Ground clearance and zoom limits apply at every scroll speed.
* **Free camera**: drag to look, WASD or arrows to move horizontally, Q/E to move down/up, Shift for faster movement. **Walk speed** is metres per second for keyboard movement, with a numeric readout; it is enabled in Free camera only and does not control mouse-wheel zoom.
* **Reset view** restores the exported starting camera. Escape leaves free-camera mode. **Fullscreen** uses the browser's fullscreen mode where supported.
* **Lighting** opens Dawn/Day/Night, sun direction and height, sun strength, sky rotation and brightness, and street-lamp strength controls. The initial view retains the exported sky/HDRI. Dawn and Day regenerate a physical sky using the same bundled sky model as the editor; Night uses the night sky and moonlight. **Restore exported light** returns to the original lighting.
* Night and night HDRIs display **Moon direction**, **Moon height**, **Moon strength** and **Moon & sky**. Day/Dawn and daytime HDRIs restore the Sun labels, including accessible control names.

The main application's 3D tab also switches its existing light-strength label and tooltips between Sun and Moon for physical Night and night HDRIs. This label change does not add new direction/height controls to the main 3D tab.
* **Lighting → Sky** lists Physical sky and exactly the HDRIs selected for export, with a preview of the selected HDRI. Skies are embedded as HDR pixels, including their sun analysis and illumination; no HDRI/EXR loader or source-server request is needed in the exported viewer. HDRI sky strength also scales its sunlight, and sky rotation rotates its sunlight consistently with the image.

If you uncheck the current HDRI, its background/environment pixels and its associated bake are left out. The exported viewer starts with daytime Physical sky. Including the current HDRI retains its source rotation, brightness and light settings in the initial appearance; subsequent adjustments start relative to that exported lighting. Switching to another included HDRI starts that preset without additional rotation or EV adjustment. This does not change the live editor's sky.

Each selected HDRI includes a background up to 1024 × 512, an environment up to 512 × 256, a thumbnail and available attribution. Model texture resolution is unchanged. Extra HDRIs increase file size; check only the ones your viewer needs. A missing/broken selected sky fails the export visibly instead of silently omitting it.

Turning the **Sun direction** of a file that opens in the physical sky keeps the exported sky and light: the sun moves and the sky turns with it. Changing the **Sun height** works the sky out again for the new height, at the exported time of day and with the exported sun, lamp and sky strengths. The exported Sun & sky panel has no bake switch, Restore button or status text: the baked light is simply on. A 3D-tab bake (Bake light) is used while the light is the one it was baked for: the exported light, or a time or HDRI picked in the panel that was baked (Bake light's window bakes several; the export carries every bake whose sky goes into the file). Moving a slider uses live light; picking a time or sky again brings its bake back. A file exported with **Baked light** chosen in the export settings keeps its light maps on all the time (the sun stays live), and switches to the light maps of the time or sky picked when Bake now baked them.

Navigation matches the editor's road-level safeguards: wheel zoom stops descending at 1.6 m above road level and continues forward along the street; keyboard movement and panning keep at least 0.6 m clearance. Orbit stays above its target and zoom-out uses the exported editor distance limit. Scrolling works in both Orbit and Free camera. These are ground-plane and zoom safeguards, with no wall collision, gravity, horizontal property fence or automatic terrain following. Keyboard movement is intended for desktop use; a mobile walking joystick is future work.

Existing HTML exports keep their embedded code. Export a new file after updating Road Agent to receive navigation fixes.

## Clickable buildings and information

Click a building in the exported scene to cover its actual mesh shape with a translucent emissive-blue highlight and open **Building info**. Roofs, walls and other parts follow their real geometry, rather than a bounding box. Clicking another copy updates the panel and highlight. Click the road/empty space, press Escape, or use the close button to clear selection. Dragging or panning does not select an object. Selection works in Orbit and Free camera. Lighting and Building info share the right-side area and close each other's panel.

The panel shows the model name, model dimensions (width × depth × height in the model's own axes), scene position in metres, copy number, source type and available storey/room counts. Source IDs and revision are available under **Source details**. Counts come from published Dynamic creation data; roofs are excluded from storeys. Imported placed models are selectable as scene objects, with unknown building-specific facts omitted. No prices, addresses or availability are invented. Custom information editing is future work.

The placement exporter writes a whitelisted `road_object` record on each placed GLB node. Shared geometry and multi-part buildings keep separate copy identities; clicking a child part resolves to its owning object. The web exporter preserves only this safe metadata and removes editor caches. The highlight uses temporary emissive materials over the original geometry and respects depth/alpha cutouts; it does not alter source materials, geometry or the saved bake. Deselecting disposes only the temporary materials. Selection overlays are excluded from selection and navigation picking. Source names are displayed as text, not HTML.

Restart the updated app, rebuild/update the 3D scene, and export a new HTML file to include selection metadata. Existing scenes and HTML do not acquire it automatically. **Building info** explains when no selectable metadata exists. Copy identities are scoped to the exported placement layout; reorganizing placements can change them. Very large scenes and split objects across large-map patch boundaries still need representative selection/performance validation.

## Included and limits

Exports the currently built scene, rather than silently regenerating it from pending editor settings: road meshes, markings, sidewalks, kerbs, placed objects/buildings, geometry instances, standard material textures, ground visibility/transform, current lights, fog, sky and camera. Model textures retain their original resolution. HDR sky data is reduced to 512 pixels wide for portability. Editor-only cached material metadata and helper overlays are excluded.

For streamed large maps, all patches must finish successfully before export. The exporter fetches every patch, including distant ones not currently loaded, and packages their meshes and lamp geometry. It does not export the flat/dot placeholders. This needs memory for the full scene; the standalone HTML does not stream or provide large-area LOD. Large-map packaging and distant lamp illumination need representative performance/visual validation beyond the small-scene checks below.

This is a real-time viewer snapshot, not a pixel-identical copy of the editor's rendering pipeline. Photo path tracing, denoising, Look/LUT grading, depth of field, bloom/AO postprocessing, custom parallax/wet-surface effects and live reflection effects are not transferred. Standard material properties, textures and live lights remain. The active ground bake and its optional wall/object atlas are copied from GPU targets with their full pixel precision, world projection and height/depth tests; the same bake shader is restored in the viewer. Baking can significantly increase HTML size. ShaderMaterial scenes fail with a clear message rather than silently losing their shaders. Missing or external-only image data also fails instead of producing a viewer that depends on localhost.

## Extension point

After loading, `window.roadViewer` exposes `THREE`, `scene`, `camera`, `renderer`, `controls`, `lighting`, `metadata`, `home()` and `setFree(boolean)`. `lighting.restore()` restores exported lighting; `lighting.setPreset('day'|'dawn'|'night'|'saved')` selects a preset. A `road-viewer-ready` event carries the same API in its `detail`.

`window.roadViewer.selection.list()` returns selectable records, `selection.select(id)` selects one, `selection.clear()` clears it, and `selection.selected` exposes the current record. The `road-building-selected` event carries safe object information plus `position_m` for custom UI and hotspot integrations. Selection needs no backend requests. Later work can add branding, editable property data, hotspots, tours and application-specific actions.

Implementation: `road_texture/ui/web-export.js`, `ui/web-lighting.js`, `ui/web-navigation.js` and export selection/packing in `ui/web-skies.js`; button in `ui/index.html`; live scene integration in `ui/view3d.js`. The HTML has embedded `road-scene` and `road-libraries` JSON blocks and an independent viewer bootstrap, with no editor imports. Three.js and Blender sky notices travel with the bundled code. JSON escapes HTML script delimiters. Scene schema: `road-agent-web`, version 1, metres, Y up.

Selection is implemented in `ui/web-selection.js`; production metadata comes from `app/model3d.py` and building publishing in `server.py`. The objects-part cache signature includes its metadata version.

## Validation

* `node tests/web-selection.test.mjs`: four contracts for independent copies/multi-part ownership, world bounds, safe metadata round-trip/source nonmutation, invalid/hidden objects, and geometry-shaped emissive overlays with world transforms and cleanup.
* `.venv/Scripts/python.exe tests/web_selection_api_test.py`: one production road-preview/GLB metadata check plus four inherited baseline checks. Verifies four unique copies, floors/rooms excluding the roof, and no selectable identity on road geometry.
* `.venv/Scripts/python.exe tests/building_api_test.py`: 34 existing building publishing, geometry, placement, GLB and cache-regression checks passed with the new metadata.
* Clickable-buildings browser check: exported a six-copy roofed villa preview in an isolated workspace (3.7 MB HTML, six distinct metadata records, no localhost references). Clicking roofs selected the whole building; choosing another copy changed its position/copy fields. Road clicks cleared selection, orbit dragging kept the panel closed, and Free-camera selection worked. The cleaned-up panel was rechecked with the same scene data and current embedded viewer modules. User data was untouched.

* `node tests/web-export.test.mjs`: eleven contracts covering instances/transforms, embedded texture pixels, camera and light targets, nonmutation of live editor objects, HDR packing/downsampling, selected-sky inclusion/exclusion, imported HDRI packing, HDRI lighting/rotation, baked GPU pixel/projection preservation, bake invalidation/restoration, invalid inputs and safe self-contained HTML. Produces ignored live/baked samples in `.dev-workspace/web-export/`.
* `node tests/web-navigation.test.mjs`: seven contracts covering repeated wheel zoom at ground level, zoom-out limits, keyboard/pan ground clearance, Free-camera wheel input including line/page deltas, independent scroll sensitivity, off-centre orbit without view jumps/screen drift, and surface picking/fallback for cursor zoom.
* `node --check road_texture/ui/web-export.js` and `node --check road_texture/ui/view3d.js`.
* `.venv/Scripts/python.exe tests/phase0_smoke.py`: four existing application baseline checks in a temporary workspace.
* Browser: exported an actual styled road preview with six building copies from a separate temporary app workspace, then opened its downloaded HTML through an isolated static host. Embedded textures, meshes and shadows rendered; free-camera movement and reset were also checked on a small fixture. Final six-building file was about 5 MB, reduced from about 45 MB before sky downsampling. No localhost references were present in the package.
* Browser lighting checks: Night/Day transitions, shader compilation with an embedded synthetic bake, disabling the bake after a sun-strength edit and restoring it through Restore exported light.
* Navigation fix browser check: repackaged the previously downloaded six-building scene with the updated viewer, repeatedly scrolled toward the ground, switched to Free camera and held Q, changed Walk speed to 5 m/s, and reset the view. Walk speed disables in Orbit and enables in Free camera. Numeric ground/zoom invariants are covered by the navigation tests.
* Cursor/speed/wording checks: browser-tested an off-centre left orbit and independent Scroll speed controls in both modes. Exported Night displays Moon direction/height/strength and Moon & sky; main 3D Night and its Cloudy night HDRI show Moon strength, with Day restoring Sun strength. Node contracts also cover night-HDRI wording and day restoration. Four existing Python application baseline checks passed in a disposable workspace.
* Selected HDRIs browser check: used an isolated app workspace, imported a local HDR fixture, selected only Overcast and that imported sky, and exported with the imported sky active at 202° and +0.5 EV. The 15.8 MB downloaded file contained exactly those two HDRIs with the source light parameters, and its standalone picker switched between both skies and Physical sky without errors. Unchecked skies and localhost URLs were absent. A second export with **Physical only**, while the imported HDRI remained active in the editor, produced a 2.4 MB file with zero HDRIs and a verified Physical-sky startup. No user workspace was altered. Imported EXR decoding uses the existing editor path but was not exercised in this check.
* Real bake check: the isolated six-building scene completed its existing app bake (32 samples, 650 × 561 ground map; first path-tracer compilation made this take 259 seconds). Its downloaded 8.8 MB HTML retained the baked map, opened independently with no shader errors, and matched the editor's baked appearance. Day/Night and sun direction/sky rotation returned it to live lighting. A real wall-atlas bake and large-map bakes have not been exercised in this verification.
* The in-app browser forbids `file:` navigation, so double-click opening was not automated. Hosted HTML was tested in Chromium. Other browsers, mobile walking, very large road datasets and custom-shader parity remain unverified.

Testing uses `.dev-workspace/` and does not alter the user's training, assets, scene or placements.
# Editable building information

Set shared properties through **Generate → Objects → Building properties**.
Select a single placed copy through **Select / turn single objects** to override
its information. Update the 3D view and export a new HTML to include name,
description, image, category, status and custom fields in the clickable info
panel. Images are embedded once for offline use. See
[Editable building properties](EDITABLE_BUILDING_PROPERTIES.md) for details.

## Building search and filters

New exports include **Buildings** in the toolbar: search display names/copy IDs,
filter by category and status, and choose a result to highlight it, open its
information and frame it in the camera. Filters hide non-matching selectable
objects while roads/ground stay visible. **Clear filters** restores all objects.
Results are paged for large scenes. See [Building search](WEB_BUILDING_SEARCH.md).

## Building floors

Keep **Include building floors and plans** checked when exporting to package
Dynamic creation storeys. Select a building and choose **Explore floors** for
its floor plan, interactive perspective/top views and downloadable rendered
images. Imported meshes require structured floor mapping before this can work.
See [Building floor explorer](WEB_FLOOR_EXPLORER.md) for setup and limitations.
