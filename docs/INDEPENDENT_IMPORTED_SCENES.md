# Independent imported scenes

The 3D tab can now open an imported layout without a generated texture, mask, coordinates or road project. The Independent imported scene panel creates and reopens workspace-owned scenes, imports GLB/OBJ/FBX files, and exports their visible geometry through the existing GLB and portable HTML paths. Generated road scenes and imported scenes are separate view sources; Update view refreshes the active imported scene.

## Import and review

If the interface opens but importing reports a missing method, the browser may be connected to an older running server. Restart the server for the same browser address and reload the page; keep its existing workspace path. The imported scene panel checks that its API is available before enabling actions and offers Retry connection after a failed check. Import controls use the app's dark field colours for readable labels, values and dropdowns.

After choosing a file, select Buildings, Streets, Layout or Assets and the optional scale correction. Source scene transforms are retained rather than undoing the largest object’s heading. The first applied file establishes a common scene origin; later files keep positions relative to that origin. Related files should share an authoring origin. Independent objects can be moved, rotated and scaled in the layer panel.

The review window suggests groups from authoring labels and overlapping footprints of disconnected mesh pieces. Building recognition is a suggestion, not a guarantee. Correct names/types, assign selected mesh pieces to a group, combine a file, or create another group before applying. Colours identify groups in the preview. Extract building by box cuts selected pieces (or the whole file) in top view and creates an independent building group while retaining geometry outside the box. It also works on one connected source mesh. These cuts preserve geometry attributes; they do not fabricate interiors or seal arbitrary open source meshes.

Every applied group has its own immutable object identity and source geometry. Visible layers alone enter the rendered/exported scene. Only explicit building layers enter the HTML building directory and floor interaction system; streets, layout and assets remain context. Scene-only sources are excluded from the road scattering library.

## Import into: a new scene, the open scene, or the road

The import window starts with **Import into**: where the file's objects go.

- **New scene** starts a separate saved scene with only these objects, named after the file. The
  3D view shows it in place of the current scene, which stays saved.
- **Current scene** (offered while an imported scene is open) adds the objects to that scene, next
  to what it already has.
- **This road scene** (offered while the 3D view shows a generated road scene) adds the objects on
  top of the road, where they stand in the file.
  - They are kept as one saved scene, "Road objects", marked `attach: road` on the server. Every
    later import into the road adds to the same scene.
  - They go back on the road after every rebuild (Generate 3D scene, Update view, a building's road
    preview) and after a reload, and they go out with the web export.
  - An imported scene opened on its own never shows them.
  - Scene layers edits them as usual. Deleting "Road objects" takes them off the road (Undo delete
    scene brings them back).
  - Foliage keeps to a scene of its own: plants on the road come from the Generate tab's Foliage
    panel, which draws them with levels of detail. The window says so when Foliage is chosen.
  - Download 3D model (Generate tab) builds the road on the server and does not include them.

Each choice has a tooltip. The units and file-size notes are folded under "Units, positions and
file size".

## Floors and roof

Open a building layer and choose Floors & roof. Detection still offers reviewable horizontal-surface/name hints. Start a manual ground-to-roof stack creates an explicit ground volume. Edit its exterior outline using top-view corner handles, a new polygon, or X/Z coordinates. Set its elevation and height, then Add floor; each new floor copies the outline below. Outlines remain independently editable. The blue volume shows the selected height band in 3D. Move higher levels when height changes keeps an authored stack connected. Add roof creates a final roof band that is distinct from occupied floors. The Apply action saves the reviewed setup to that building. Unit assignments and galleries remain available through Building properties / units.

The exterior suggestion prefers projected surfaces near the ground and falls back to the full projected silhouette when ground geometry is absent. Review it, especially for open facades, detached wings or overhangs. Validation rejects crossed outlines, overlapping levels, invalid roof order and authored volumes above the model. Explicit heights and footprints cut actual source triangles, including UV/normal interpolation. Meshes are compacted so unused vertices from upper storeys cannot spoil bounds, picking or camera framing. Concave floor outlines are supported. Roof bands stay in the original building and are lifted/hidden with the upper geometry; they do not become apartments in the floor selector.

HTML exports retain per-building identities, transforms, properties and self-contained sliced floor assets. Building focus, floor hover, eased camera movement and upper-floor lift/fade use the established viewer workflow. No floor/room geometry is inferred beyond the reviewed cuts. A facade-only source does not acquire interior walls, furniture, named rooms or real apartment plans automatically.

## Persistence and verification

Workspace data lives under imported-scenes/<scene-id>, with revisioned scene.json, original imports, review drafts and cached GLBs. Reusable geometry for its layers lives under the existing objects folder and is marked scene-only. Import review does not modify the active scene until Apply; cancelled reviews leave the scene unchanged. Optimistic revision checks reject stale saves and repeated import application. A content hash invalidates the scene model after metadata changes.

Checks cover distinct buildings in named and monolithic files, manual connected-mesh extraction, coordinate/identity preservation, explicit roles, visibility, invalid grouping, reopen/update revisions, concave floor cuts and roof separation. Existing imported setup, floor export, building properties, selection and camera-motion checks are retained. Browser checks import a two-building layout with no generated road, reopen saved scenes and floor volumes, extract a building without applying the draft, export HTML and select/switch the imported floors.
