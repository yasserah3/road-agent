# Editor Toolkit

Open **3D → Editor Toolkit**, beside Export web scene and UI Toolkit. Link the original HTML, import a working copy, or choose a saved HTML project. The toolkit supports Road Agent exports, not arbitrary websites.

Select an object in the viewport or object list. Use the Move/Rotate/Scale handles, or edit all three position, rotation and scale axes numerically. Move handles use world axes; numeric transforms are local to the object's parent. Rotation's ring edits local Y; the numeric fields edit X/Y/Z. Scale handles scale uniformly, preserving existing proportions; numeric scale supports each axis separately. Background drag and wheel still orbit and zoom. Frame selected brings an object back into view.

The material list shows the selected object's slots. Colour, roughness, metallic, opacity/transparency, emissive and AO values preview on input. Texture maps can be replaced/removed, and tiling changed without rebuilding geometry. Normal uploads use OpenGL convention. Editing a material affects all meshes sharing that material; the panel reports the number of affected meshes. This toolkit does not convert or recompress existing textures.

Drafts reach the embedded preview immediately and other linked viewers through BroadcastChannel or the app's live connection. Live requests contain small object/material deltas; they do not resend geometry, recreate the camera or rewrite the original HTML. Yellow object entries indicate drafts, including material changes affecting that object.

**Update · commit changes** writes the snapshot and original file when linked, using the existing original-file permission flow. Working copies save to the workspace. Committed transforms/maps are part of the portable scene and survive closing the app. **Discard changes** restores the committed appearance. Drafts expire when the editor closes; the app server must run for cross-window live synchronization. Before the first live edit of an older export, relink it to install the current live bridge and reopen any already-open copy once.

Changes made in another scene editor are detected through the scene revision. Reopen to avoid overwriting another editor's committed scene. UI Toolkit changes can be committed independently of scene drafts. Commit requests do not upload all geometry again, but rewriting a very large HTML document can still take time.

## Folder exports (road-scene.html with ui and objects)

A folder export can be linked as the original. Extract the ZIP first, then choose its `road-scene.html`.

- **Picking the file:** the browser's file picker can only open that one file, so the toolkit then asks for the same `road-scene.html` in the desktop file window. That lets Road Agent read and update the whole folder.
- **Linking:** reads the complete scene from `ui/package.js` and the `objects` files. Editing, live preview and commits work as for single-file exports.
- **Committing:** writes a folder again, so the export keeps loading progressively:
  - new object files and a new manifest;
  - the current viewer and libraries;
  - the live connection in `road-scene.html`.
- **Backups:** the first commit keeps the original package as `ui/package.before-link.js` and `road-scene.before-link.html`, with its object files. Later commits remove only the files of earlier commits.
- **Working copies:** importing a folder's `road-scene.html` as a working copy is refused, because the file alone has no scene.

Code: `app/html_package.py`.
