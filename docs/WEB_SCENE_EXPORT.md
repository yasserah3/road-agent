# Standalone web scene export

## Use

1. Build your road scene in the **3D** tab (or open a building's road preview).
2. Choose the lighting and starting camera view. Use **Update view** first if you want pending editor changes included. To include baked sunlight/sky illumination, run **Bake light** and keep **Baked light** enabled for the current lighting before exporting.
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

If you uncheck the current HDRI, its background/environment pixels and its associated bake are left out. The exported viewer starts with daytime Physical sky and Restore exported light restores that physical setup. Including the current HDRI retains its source rotation, brightness and light settings in the initial appearance; subsequent adjustments start relative to that exported lighting. Switching to another included HDRI starts that preset without additional rotation or EV adjustment. This does not change the live editor's sky.

Each selected HDRI includes a background up to 1024 × 512, an environment up to 512 × 256, a thumbnail and available attribution. Model texture resolution is unchanged. Extra HDRIs increase file size; check only the ones your viewer needs. A missing/broken selected sky fails the export visibly instead of silently omitting it.

If an active bake was exported, **Use exported baked light** toggles it at the original lighting. Editing any lighting setting disables that bake and switches to live lighting. Restore exported light re-enables it. The viewer does not calculate new path-traced bakes: make a new bake in Road Agent and export again for a different fixed lighting setup. Export includes only the current active bake, not every cached time-of-day bake.

Navigation matches the editor's road-level safeguards: wheel zoom stops descending at 1.6 m above road level and continues forward along the street; keyboard movement and panning keep at least 0.6 m clearance. Orbit stays above its target and zoom-out uses the exported editor distance limit. Scrolling works in both Orbit and Free camera. These are ground-plane and zoom safeguards, with no wall collision, gravity, horizontal property fence or automatic terrain following. Keyboard movement is intended for desktop use; a mobile walking joystick is future work.

Existing HTML exports keep their embedded code. Export a new file after updating Road Agent to receive navigation fixes.

## Included and limits

Exports the currently built scene, rather than silently regenerating it from pending editor settings: road meshes, markings, sidewalks, kerbs, placed objects/buildings, geometry instances, standard material textures, ground visibility/transform, current lights, fog, sky and camera. Model textures retain their original resolution. HDR sky data is reduced to 512 pixels wide for portability. Editor-only cached material metadata and helper overlays are excluded.

For streamed large maps, all patches must finish successfully before export. The exporter fetches every patch, including distant ones not currently loaded, and packages their meshes and lamp geometry. It does not export the flat/dot placeholders. This needs memory for the full scene; the standalone HTML does not stream or provide large-area LOD. Large-map packaging and distant lamp illumination need representative performance/visual validation beyond the small-scene checks below.

This is a real-time viewer snapshot, not a pixel-identical copy of the editor's rendering pipeline. Photo path tracing, denoising, Look/LUT grading, depth of field, bloom/AO postprocessing, custom parallax/wet-surface effects and live reflection effects are not transferred. Standard material properties, textures and live lights remain. The active ground bake and its optional wall/object atlas are copied from GPU targets with their full pixel precision, world projection and height/depth tests; the same bake shader is restored in the viewer. Baking can significantly increase HTML size. ShaderMaterial scenes fail with a clear message rather than silently losing their shaders. Missing or external-only image data also fails instead of producing a viewer that depends on localhost.

## Extension point

After loading, `window.roadViewer` exposes `THREE`, `scene`, `camera`, `renderer`, `controls`, `lighting`, `metadata`, `home()` and `setFree(boolean)`. `lighting.restore()` restores exported lighting; `lighting.setPreset('day'|'dawn'|'night'|'saved')` selects a preset. A `road-viewer-ready` event carries the same API in its `detail`.

Later work can add project branding, object selection, property panels, hotspots, tours and application-specific actions around this viewer. The current export adds navigation UI only; it does not yet add property inventory or reproduce the example's sales interface.

Implementation: `road_texture/ui/web-export.js`, `ui/web-lighting.js`, `ui/web-navigation.js` and export selection/packing in `ui/web-skies.js`; button in `ui/index.html`; live scene integration in `ui/view3d.js`. The HTML has embedded `road-scene` and `road-libraries` JSON blocks and an independent viewer bootstrap, with no editor imports. Three.js and Blender sky notices travel with the bundled code. JSON escapes HTML script delimiters. Scene schema: `road-agent-web`, version 1, metres, Y up.

## Validation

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
