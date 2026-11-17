# HTML cache and original material inputs

Only these two features are covered by this update.

## Portable HTML cache

New HTML exports contain an **Enable HTML cache** control in the footer. Click it once and choose the folder containing the HTML. Chrome or Edge asks for folder write access; the viewer cannot silently write next to a downloaded file. If the browser remembers that access, later opens reuse it automatically. A browser may ask again after a restart or permission reset.

The selected folder contains at most two files: `.road-agent-cache-0.bin` and `.road-agent-cache-1.bin`. A changed scene replaces the oldest cache when both exist. Other files, including the original HTML, are never removed. Each cache is limited to 128 MiB and the combined limit is 256 MiB. Scenes exceeding the limit open normally and show why they were not cached.

The cache contains decoded scene data, embedded image data and viewer libraries. It avoids repeated scene/geometry decoding. Graphics-card uploads, shader compilation and some runtime setup still happen on each open. Checksums reject damaged files; changed scene contents, libraries or decoder versions invalidate older data. Missing permission, full storage or a damaged cache falls back to normal loading.

Existing exported HTML files need to be exported again, or have their viewer runtime upgraded through the linked HTML workflow, to contain this feature. Updating the app cannot change unlinked HTML files already on disk. The original HTML remains portable without its cache files.

## Original object material slots

Open the object's **Materials** window, select a slot that has its original material, then click **Edit original slot**. No library replacement is required. Change base colour, opacity mode, roughness, metallic, emissive colour, normal strength or AO strength. Texture inputs offer **Keep original**, **Replace map**, and **Remove map**. Replacement normal maps support OpenGL and DirectX conventions. Source replacement images can be up to 256 MB and 64 megapixels. Server-side edits resize them to 4096 pixels per side for the scene.

**Save changes** saves an object-specific derived GLB. The imported source asset remains unchanged. Unedited maps, UV channels, texture transforms and other material extensions are retained. **Restore original** clears that slot's edits and replacement assignment. Changes are included when the scene is updated and exported.

**Tiling X/Y** multiplies the imported UV scale for the material's maps. Start at 1; larger numbers repeat more often and make the texture detail smaller. Maps retain their offsets, rotations and UV channels. A material exported without its original image or shader scale cannot automatically recover Blender or Unreal's original tiling; adjust these values to match it.

For linked HTML objects, edits affect that object's material, even when neighbors originally shared it. Restore returns to the material present at the beginning of the editing session. Older HTML exports that omitted the original material cannot recover it. This editor exposes the PBR inputs stored in the model; it does not reconstruct Blender or Unreal shader graphs.

## Verification

Automated checks cover cache retention, budgets, damaged data, stale content, storage failures, decoded-state reuse, material save/reopen, source-file immutability, UV preservation, neighboring-object isolation, restore and stale edit rejection. The installed app's export runtime is also compiled from a generated packed HTML fixture.

The browser automation helper stopped before native visual verification because it could not determine the current browser URL. Native folder selection and permission persistence still need a user browser check.
