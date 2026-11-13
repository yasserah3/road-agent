# Studio updates validation — 13 November 2026

## Implemented workflows

| Request | Connected implementation | Validation |
|---|---|---|
| Imported building materials | Materials buttons, material-slot selection/highlight and orbit preview, user library, multi-map standard/UDIM imports, normal convention review, assignment/reset and saved object revisions | API/GLB checks confirm slot identity, untouched originals, PBR channels, alpha, UDIM UVs/tile orientation and retained native floor materials. |
| Linked HTML | Original file selection/write, managed viewer URL, state restoration into 3D, object imports/deletion/transforms/materials, road import, building properties, HDRI choices, Update view/HTML and live scene replacement | Real test-file writes/backups and revision-conflict checks pass. Browser file-handle writes and permission/error paths have a mock-backed test. Scene replacement and live polling have CPU tests. |
| UI Toolkit | Separate window, static/runtime inventory by section, individual style/layout controls, live browser move/resize drafts, saved HTML updates and domain command engine | Browser verified HTML import, sequential width/height focus, inherited-style tab creation, changing to gradient and saving. API/JS tests cover drafts, original-file embedding, generated controls, unsaved elements and ambiguity/value validation. |
| Layout geometry generation | Full-geometry import window, background bake/progress, flat simplified silhouette, colour/height/normal maps, shape/maps/both choices and mixed generated/uploaded inputs | Generated GLBs retain concavities, holes, separate islands, upward faces and zero height. Baked texture quadrants retain UV orientation/colour. Generated inputs produce a real surface GLB with parallax metadata. |

## Automated results

All executed suites pass:

- `python tests/studio_updates_test.py`: **18 tests**.
- `node --test tests/web-*.test.mjs tests/studio-runtime.test.mjs tests/html-*.test.mjs tests/imported-scene*.test.mjs`: **34 passing Node runner entries**, including legacy script suites that perform additional inline checks. The new focused runtime/live-client/file-handle checks account for **8 tests**.
- `python tests/floor_views_api_test.py`: **11 tests**.
- `python tests/imported_scene_rework_test.py`: **14 tests**.
- `python tests/material_maps_test.py`: **6 tests**.
- `python tests/ui_commands_test.py`: **6 tests**.
- Syntax checks for changed Python/JavaScript and Git whitespace checks passed.

Tests use disposable workspaces and generated fixtures. They do not alter the user's saved scenes, training data or original exports. Local logs are in `.dev-workspace/studio-final`.

## Visual verification still required

The in-app browser reports `GL_RENDERER = Disabled`, so it cannot render the object, Layout or scene previews. Computer Use then stopped native Chrome testing because it could not verify the browser URL sufficiently to continue. No successful GPU rendering check is claimed.

The implementation is available for testing in a WebGL-enabled browser. That final visual pass should inspect material highlights/maps, linked-scene lighting and camera controls, scene changes without reload, floor rendering, and Layout parallax at grazing angles. Existing unlinked browser pages need one initial reopen after linking; subsequent updates use the live client.

See [the usage guide](HTML_STUDIO_AND_LAYOUT.md) for controls, supported formats, import limits and the local command vocabulary. The command engine is deterministic and uses no external AI model. Outline simplification and raster projection approximate a silhouette; the UI reports their error settings.
