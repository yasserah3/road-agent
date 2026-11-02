# Standalone web scene export

## Use

1. Build your road scene in the **3D** tab (or open a building's road preview).
2. Choose the lighting and starting camera view. Use **Update view** first if you want pending editor changes included. To include baked sunlight/sky illumination, run **Bake light** and keep **Baked light** enabled for the current lighting before exporting.
3. Click **Export web scene** under the GLB download area.
4. Save `road-scene.html`. Open it in a current desktop browser, or upload it to a static website host. The export does not publish anything automatically.

The HTML contains the scene, model textures, Three.js, its navigation controls and its license. It uses no CDN and makes no requests to Road Agent when opened. A static host must allow inline scripts, import maps and blob module URLs. No Python backend or build process is needed for the viewer.

## Viewer controls

* Orbit: drag to rotate, right-drag to pan, scroll to zoom; touch gestures are supported by OrbitControls.
* **Free camera**: drag to look, WASD or arrows to move horizontally, Q/E to move down/up, Shift for faster movement. **Walk speed** is metres per second for keyboard movement, with a numeric readout; it is enabled in Free camera only and does not control mouse-wheel zoom.
* **Reset view** restores the exported starting camera. Escape leaves free-camera mode. **Fullscreen** uses the browser's fullscreen mode where supported.
* **Lighting** opens Dawn/Day/Night, sun direction and height, sun strength, sky rotation and brightness, and street-lamp strength controls. The initial view retains the exported sky/HDRI. Dawn and Day regenerate a physical sky using the same bundled sky model as the editor; Night uses the night sky and moonlight. **Restore exported light** returns to the original lighting.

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

Implementation: `road_texture/ui/web-export.js` and `ui/web-lighting.js`; button in `ui/index.html`; live scene integration in `ui/view3d.js`. The HTML has embedded `road-scene` and `road-libraries` JSON blocks and an independent viewer bootstrap, with no editor imports. Three.js and Blender sky notices travel with the bundled code. JSON escapes HTML script delimiters. Scene schema: `road-agent-web`, version 1, metres, Y up.

## Validation

* `node tests/web-export.test.mjs`: eight contracts covering instances/transforms, embedded texture pixels, camera and light targets, nonmutation of live editor objects, HDR packing/downsampling, baked GPU pixel/projection preservation, bake invalidation/restoration, invalid inputs and safe self-contained HTML. Produces ignored live/baked samples in `.dev-workspace/web-export/`.
* `node tests/web-navigation.test.mjs`: repeated wheel zoom at ground level, zoom-out limits, keyboard/pan ground clearance, and Free-camera wheel input including line/page deltas.
* `node --check road_texture/ui/web-export.js` and `node --check road_texture/ui/view3d.js`.
* `.venv/Scripts/python.exe tests/phase0_smoke.py`: four existing application baseline checks in a temporary workspace.
* Browser: exported an actual styled road preview with six building copies from a separate temporary app workspace, then opened its downloaded HTML through an isolated static host. Embedded textures, meshes and shadows rendered; free-camera movement and reset were also checked on a small fixture. Final six-building file was about 5 MB, reduced from about 45 MB before sky downsampling. No localhost references were present in the package.
* Browser lighting checks: Night/Day transitions, shader compilation with an embedded synthetic bake, disabling the bake after a sun-strength edit and restoring it through Restore exported light.
* Navigation fix browser check: repackaged the previously downloaded six-building scene with the updated viewer, repeatedly scrolled toward the ground, switched to Free camera and held Q, changed Walk speed to 5 m/s, and reset the view. Walk speed disables in Orbit and enables in Free camera. Numeric ground/zoom invariants are covered by the navigation tests.
* Real bake check: the isolated six-building scene completed its existing app bake (32 samples, 650 × 561 ground map; first path-tracer compilation made this take 259 seconds). Its downloaded 8.8 MB HTML retained the baked map, opened independently with no shader errors, and matched the editor's baked appearance. Day/Night and sun direction/sky rotation returned it to live lighting. A real wall-atlas bake and large-map bakes have not been exercised in this verification.
* The in-app browser forbids `file:` navigation, so double-click opening was not automated. Hosted HTML was tested in Chromium. Other browsers, mobile walking, very large road datasets and custom-shader parity remain unverified.

Testing uses `.dev-workspace/` and does not alter the user's training, assets, scene or placements.
