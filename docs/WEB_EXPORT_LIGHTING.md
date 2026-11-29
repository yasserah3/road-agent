# Lighting responsiveness in exported HTML

Physical sky generation runs in an embedded classic worker. The HTML contains the sky implementation and worker bootstrap together in one Blob URL and makes no sky-generation request to the authoring server or an external service. A new sun height may take a moment to prepare; the previous sky remains visible and camera movement stays available.

Physical maps are generated facing north and reused by elevation. Sun direction and sky rotation change texture rotation and the directional light without recomputing atmospheric scattering. Day, dawn and night reuse cached textures and their environment-map conversions; the night map uses the same dimensions as the physical maps to avoid another scene-wide shader variant caused by a different cube size. The cache holds at most eight physical map entries and does not evict the currently displayed or restored saved maps.

During rapid changes the worker runs one calculation and retains only the latest pending calculation. Superseded results cannot replace a newer preset, HDRI choice or restored exported lighting. Failures/timeouts keep the current sky and report an error; there is no synchronous fallback that could freeze the viewer. Worker resources are released when leaving the page, while browser back/forward caching preserves a live page.

HDRI presets, Sun/Moon labels, sky strength and street lamps keep their controls. The saved baked light has no switch: it is on whenever the light is the one it was baked for, and a lighting change uses live light. The authoring app's separate lighting implementation is unchanged.

Performance was checked with the imported 26-floor FBX preview. The previous first Day change produced a 3,336 ms frame gap and a 1,933 ms main-thread task. The worker preview's first Day change peaked around 117 ms (72 ms main-thread task); repeated preset/rotation changes around 100 ms with no observed long task. These are local diagnostic measurements, not a frame-rate guarantee for every GPU or scene. Initial shader/environment upload work can still vary by hardware.

Existing HTML files are snapshots. Export a new HTML after installing this update, or use the separately regenerated preview. Worker-based physical lighting requires browser Worker support; if unavailable, the exported saved sky and included HDRIs remain usable.

## Directly opened downloaded files

The sky worker is one self-contained classic JavaScript Blob, including the atmospheric code and transfer-based message handler. It does not import another Blob module or load a server script. This avoids the module-loading step that can fail for a directly opened HTML file. Sky calculation still runs off the rendering thread, with the same cache and latest-request handling. Existing HTML snapshots need regeneration to receive this correction.


## Physical authoring controls and exported shadows

The authoring Sky panel's Rotation and Strength sliders also work with Physical sky. Rotation turns the cached sky/environment and sun or moon together without rebuilding the atmospheric maps. Strength changes sky and directional illumination in EV; the separate Sun/Moon strength control remains an additional multiplier. These settings persist through time-of-day changes. Changing them returns baked scenes to live lighting.

New HTML exports fit the directional shadow camera to the current camera view and use a bounded, texel-aware bias. Shadow casting uses the front surface of double-sided facade materials, reducing rear-surface self-shadowing on thin imported panels. Direction remains controlled by the lighting panel as the shadow region follows navigation. Existing HTML files must be exported again.

Validation covers cached physical-sky control calculations, close-up shadow bounds, depth bias limits, light bearing preservation and existing export/lighting regressions. Installed sliders were checked interactively for enabled state and input updates. The reported diagonal artifacts still require visual comparison in a working WebGL browser; the in-app browser reports its graphics renderer as disabled.
