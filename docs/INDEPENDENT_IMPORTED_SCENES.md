# Independent imported scenes

The 3D tab can now open an imported layout without a generated texture, mask, coordinates or road project. The Independent imported scene panel creates and reopens workspace-owned scenes, imports GLB/OBJ/FBX files, and exports their visible geometry through the existing GLB and portable HTML paths. Generated road scenes and imported scenes are separate view sources; Update view refreshes the active imported scene.

## Import and review

If the interface opens but importing reports a missing method, the browser may be connected to an older running server. Restart the server for the same browser address and reload the page; keep its existing workspace path. The imported scene panel checks that its API is available before enabling actions and offers Retry connection after a failed check. Import controls use the app's dark field colours for readable labels, values and dropdowns.

After choosing a file, select Buildings, Streets, Layout or Assets and the optional scale correction. Source scene transforms are retained rather than undoing the largest object’s heading. The first applied file establishes a common scene origin; later files keep positions relative to that origin. Related files should share an authoring origin. Independent objects can be moved, rotated and scaled in the layer panel.

The review window suggests groups from authoring labels and overlapping footprints of disconnected mesh pieces. Building recognition is a suggestion, not a guarantee. Correct names/types, assign selected mesh pieces to a group, combine a file, or create another group before applying. Colours identify groups in the preview. Extract building by box cuts selected pieces (or the whole file) in top view and creates an independent building group while retaining geometry outside the box. It also works on one connected source mesh. These cuts preserve geometry attributes; they do not fabricate interiors or seal arbitrary open source meshes.

Every applied group has its own immutable object identity and source geometry. Visible layers alone enter the rendered/exported scene. Only explicit building layers enter the HTML building directory and floor interaction system; streets, layout and assets remain context. Scene-only sources are excluded from the road scattering library.

## Floors and roof

Open a building layer and choose Floors & roof. Detection still offers reviewable horizontal-surface/name hints. Start a manual ground-to-roof stack creates an explicit ground volume. Edit its exterior outline using top-view corner handles, a new polygon, or X/Z coordinates. Set its elevation and height, then Add floor; each new floor copies the outline below. Outlines remain independently editable. The blue volume shows the selected height band in 3D. Move higher levels when height changes keeps an authored stack connected. Add roof creates a final roof band that is distinct from occupied floors. The Apply action saves the reviewed setup to that building. Unit assignments and galleries remain available through Building properties / units.

The exterior suggestion prefers projected surfaces near the ground and falls back to the full projected silhouette when ground geometry is absent. Review it, especially for open facades, detached wings or overhangs. Validation rejects crossed outlines, overlapping levels, invalid roof order and authored volumes above the model. Explicit heights and footprints cut actual source triangles, including UV/normal interpolation. Meshes are compacted so unused vertices from upper storeys cannot spoil bounds, picking or camera framing. Concave floor outlines are supported. Roof bands stay in the original building and are lifted/hidden with the upper geometry; they do not become apartments in the floor selector.

HTML exports retain per-building identities, transforms, properties and self-contained sliced floor assets. Building focus, floor hover, eased camera movement and upper-floor lift/fade use the established viewer workflow. No floor/room geometry is inferred beyond the reviewed cuts. A facade-only source does not acquire interior walls, furniture, named rooms or real apartment plans automatically.

## Persistence and verification

Workspace data lives under imported-scenes/<scene-id>, with revisioned scene.json, original imports, review drafts and cached GLBs. Reusable geometry for its layers lives under the existing objects folder and is marked scene-only. Import review does not modify the active scene until Apply; cancelled reviews leave the scene unchanged. Optimistic revision checks reject stale saves and repeated import application. A content hash invalidates the scene model after metadata changes.

Checks cover distinct buildings in named and monolithic files, manual connected-mesh extraction, coordinate/identity preservation, explicit roles, visibility, invalid grouping, reopen/update revisions, concave floor cuts and roof separation. Existing imported setup, floor export, building properties, selection and camera-motion checks are retained. Browser checks import a two-building layout with no generated road, reopen saved scenes and floor volumes, extract a building without applying the draft, export HTML and select/switch the imported floors.
