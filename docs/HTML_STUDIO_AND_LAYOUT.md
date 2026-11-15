# Materials, linked HTML, UI Toolkit and geometry-based Layout

These features use the existing workspace. They do not require a cloud API, model download or subscription.

## 1. Imported object materials

In **3D → Independent imported scene**, expand an object and choose **Materials…**. The same button is available for imported objects in Generate.

1. Select a material slot. Its assigned parts glow blue in the orbitable object preview. The highlight can be turned off to judge the material itself.
2. Choose **Import standard material** or **Import UDIM material**, then select all the maps together.
3. Review each filename's channel. Choose DirectX or OpenGL for normal maps whose convention is not in the filename. For UDIMs, review each tile number. An unwanted map can be ignored.
4. Enter the material name, create it, then choose its library card to assign it to the selected slot. **Restore original slot** removes that object's override.

Supported channels: base colour, specular, roughness **or** glossiness, **metallic**, ambient occlusion, opacity, normal and **height**. Metallic is packed with roughness (glTF: roughness in green, metallic in blue). glTF has no height map, so height travels with the material and is applied as bump detail (surface shading, not displacement) in the 3D tab, the Materials preview and HTML exports.

**Double-click** a library card (or select a slot and choose **Edit nodes**) to edit the material as nodes, as in Blender or Unreal: an Image Texture node per map (base colour, roughness, metallic, normal, height, specular, ambient occlusion), Normal Map and Bump nodes, a Principled BSDF and the Material Output. Unconnected inputs show the value used instead.

- **Replace an image:** click it and choose a file (normal maps ask OpenGL or DirectX; UDIM materials ask which tile). **Add map…** adds a missing one.
- **Delete a node:** select it and press Delete. An Image Texture node removes that map; Normal Map or Bump disconnects the normal or height map. The Principled BSDF and Material Output stay.
- **Delete a wire:** click it and press Delete. The map is kept but no longer used (roughness then renders at 0.5, metallic at 0). Drag the node's output onto the shader to connect it again.
- **Undo** (Ctrl+Z) steps back through unsaved edits; **Save** writes them to the library material, and every object using it is rebuilt. Drag nodes by their title, the background to pan, the wheel to zoom, F to frame everything.

**Make unique for this object** gives the selected slot its own copy of its material, so editing that copy changes only this object.

**Restore original slot** returns the material the model came with. **Plain white** sets the slot to a white principled material with no images: a clean slate, so nothing of an earlier material shows through the next one. For linked HTML objects, the original material is not stored in the saved HTML once replaced; such slots are marked *original not saved*, keep their replacement's look when Materials opens (the UDIM layout is re-applied over the recovered UVs), and **Restore** turns them plain white. HTML saves now keep which library material a slot uses.

The **×** on a library card removes that material. If objects use it, they are listed first; removing it anyway returns those slots to their original material. Glossiness is inverted into roughness; DirectX normal green is inverted into OpenGL convention. Opacity is combined with base-colour alpha. Specular and AO remain separate PBR textures. PNG, JPEG, TIFF, TGA, BMP and WebP are decoded by Pillow; convert unsupported encodings to PNG/TIFF.

UDIM filenames use tile numbers such as 1001, 1002 and 1011. The material is baked into a bounded atlas, and only the selected slot's UVs are remapped. Sparse/missing channel tiles use neutral defaults and are reported. Atlas dimensions are capped at 4096 pixels to bound memory. This trades resolution for portability with very large tile sets.

Original uploaded geometry and materials are retained. Per-object overrides create a derived GLB and change its revision, so scene and floor exports refresh. A linked HTML scene can also edit its embedded material slots even when its original object is not in the current workspace; those changes are saved in that HTML project.

## 2. Link an exported HTML scene

Open **3D → Linked HTML projects → Link original HTML…** and select a Road Agent export. Chrome/Edge use the browser's file handle and ask for write permission once; the local native file picker is the fallback. **Import HTML copy…** deliberately works on a managed copy and does not claim to update the original.

The linked scene is restored into the main 3D viewport. You can edit lighting, rotate/replace skies, add objects, import the generated road, select/transform/delete scene objects, change materials, and edit building properties and units. New floor outlines require the source object in this workspace; already embedded floors remain available in the viewer. Unit images already embedded in the HTML remain usable, and new uploads can be added.

- **Save HTML** saves the active linked project; with an original file linked, it also writes that file. **Update view** applies Generate-tab changes (materials, island slots, 3D settings) to the system road in the linked scene, either the road built before linking or one added with **Add road from system**, while every HTML object stays; save afterwards to keep the change. A linked scene without a system road keeps the old behaviour: Update view saves it. Roads added from the system stay recognisable after saving and reopening; roads embedded by older exports cannot be rebuilt.
- **Open linked viewer** opens its managed URL. Scene contents and UI changes arrive automatically without reloading the page or replacing its canvas.
- **HDRIs included in this HTML** removes/adds existing skies; **Export skies** also lets you add workspace HDRIs. Physical sky is always available.
- **UI Toolkit…** edits the same project in a separate window.
- Opening a normal imported scene or generating a new road scene closes the linked editing context, so that operation cannot accidentally overwrite the previously linked file.

A previously open export needs **one initial reopen** after linking to load the live client. Later updates are automatic. Keep the local app running for live updates; the saved HTML remains portable when the app is closed. If browser file permission expires, allow access again when saving. A native-linked original has a `.before-link.html` backup beside it.

Project data lives in `workspace/html-projects`. Each project keeps its metadata and UI in `project.json` and its 3D scene in a separate `state.json`, which UI-only saves do not rewrite. UI drags are small drafts, separate from the large scene snapshot. UI-only updates do not parse/reload geometry. Scene replacement reuses the renderer and canvas, releases old resources and reconnects selection, floor controls, lighting and navigation. Projects saved before this split open as before and are split on their next save.

**Linking the same file again reopens its project** instead of adding a duplicate: a linked file carries its project ID, a desktop-linked original is matched by its path, and importing the same working copy again reopens that copy. The saved-project list (Toolkit and 3D tab) is grouped into Linked originals, Working copies and Earlier links, newest first, with each entry's date and size; older links of the same scene are marked *older duplicate*. In the Toolkit, **Remove…** deletes one saved project and **Remove older duplicates…** keeps the most recently updated project of each file name and scene. Both ask for confirmation, delete only Road Agent's copy in the workspace and never change HTML files on disk.

Linking a large export is faster: element identities are inserted into the page in one pass (previously the whole document was copied once per element), and the scene JSON is parsed once. A 54 MB export went from about 18 s to about 6 s until its elements were listed in a local browser test.

## 3. UI Toolkit

Choose a project or link its original HTML in the Toolkit window. The inventory is grouped as **Header, Tabs, Panels, Footer, Other, Created**. Search by element name/ID. IDs and interaction bindings remain intact.

For each selected element you can change its style (glossy, gradient, flat, outlined, glass or soft), text, anchor, size, X/Y position, font size, padding, radius, colours, opacity, visibility and image. The inventory also picks up controls created at runtime, such as floor/unit buttons. Preview changes are immediate. **Update UI** embeds them in the HTML and updates linked viewers.

Enable **Live edit this element in the browser**, then drag it in the preview or linked viewer. The blue bottom-right handle resizes it. The Toolkit receives the dimensions as a draft; **Update UI** commits them. Escape clears the selection overlay. Live edit temporarily captures clicks on that element so its normal behavior does not fire while moving it. Dragged positions stay inside the window.

Live edit belongs to the open Toolkit session only. **Update UI** commits the positions and sizes and turns Live edit off; the saved HTML never contains drag mode, so opening the file on its own behaves like a normal page. Unsaved drafts reach linked pages only while a Toolkit window is open on the project. Files saved before this change keep their old embedded client until the next **Update UI**.

The **UI engine** is a small deterministic command interpreter, not a general AI model. It needs no API or downloaded model. It supports create, move, resize, style, rename, hide, show and delete. Unknown or ambiguous requests ask for clarification rather than executing code.

Examples:

```text
create a tab "Amenities" in the bottom right with glossy style the same style the other tabs have
resize tab "Amenities" width 260 px height 70 px
move the selected tab to top right
change all tabs to gradient
rename "mode" to "Navigate"
```

Missing width/height or X/Y values are requested one at a time, with focus in the numeric field. Enter moves to the next value. Supplied values are reused. New elements have **appearance only**; no click behavior is invented. Commands can target newly created, unsaved UI elements as well as the original inventory.

## 4. Layout → Import geometry

Layout turns a high-poly model into a flat low-poly plane with the model's **exact outline** and **one parallax texture**: the colour seen from above in RGB and the height of that surface in alpha.

1. In **Layout**, choose **Import geometry…**.
2. Choose the full material-bearing GLB, FBX or OBJ and the texture resolution (512–4096), then **Generate**. An embedded-texture GLB is the reliable interchange format. FBX uses installed Blender for conversion.
3. Review the baked colour, the height (texture alpha), the shading derived from it, face counts and dimensions.
4. Choose **Create parallax surface** to build the plane with its texture in one step. Alternatively, **Import shape**, **Import texture** or **Import both** brings them into Layout separately.
5. The relief depth is set to the model's real height range; change it if you want the relief shallower or deeper (up to 10 m). The pale shape is an **input preview**; **Generate surface** creates the textured preview. **Build & add surface to scene** does both steps.
6. **Add to → Current 3D scene** keeps the road and existing objects, adds the surface and frames it. Adjust X/Y/Z before adding; Y defaults to 0.25 m to keep it above typical ground. Adding the same saved surface again updates its placement. **Layout surfaces in this view** provides Frame and Remove controls. Current-view additions remain across road rebuilds during the session; export/save HTML to retain the combined scene.
7. To persist in an imported scene, choose that saved scene in **Add to**. Add saves the surface there and opens it in 3D. Repeating Add updates its existing layer rather than duplicating it.

**The outline is not decimated, retopologized or simplified.** A coverage raster only locates the boundary; the source triangles along it are united, so the outline follows the model's own edges. There is no vertex budget. The plane is still triangles (GPUs draw nothing else), but they exactly fill that outline. Interior gaps are filled by default, because the detail inside belongs to the texture; tick **Keep interior holes** for courtyards. Separate pieces keep separate outlines. Specks smaller than four texture pixels are ignored, and a gap that narrows below one texture pixel (such as the tip of a cusp) closes. Previous versions simplified the outline to a 512-point budget, which distorted large site plans; bake those again.

The texture keeps the top-facing appearance and the height range of the source (`relief_m`). Parallax shows shallow relief well, so by default heights are capped at the 98th percentile: a few trees or poles no longer flatten everything else into a few levels or turn into spikes. Set **Height cap** in metres to choose it yourself (`full_relief_m` and `clipped_share` report what was capped). The height map is softened by under one pixel so steps do not show as serrated edges, the 3D tab reads it at full resolution with up to 64 parallax steps, and deep relief flattens at grazing views instead of streaking. Tall, steep objects are best kept as real 3D objects: a view from above has no wall pixels. Colour continues past the outline so filtering and parallax at its edges never pick up black. Alpha is height, not opacity: the material stays opaque. Parallax shows what is visible from above; vertical walls have no pixels of their own, so steep sides show stretched colour, and relief is a view-dependent effect, not geometry (no silhouettes or collision).

You can mix a generated shape with an uploaded image, a generated texture with an uploaded plane, or upload both. An uploaded image becomes the same single texture, with height suggested by its brightness. New HTML exports embed the original texture PNG (a canvas re-encode would damage colour where height is low) and rebuild shading in the viewer. Older surfaces with separate maps keep working.

Generation runs in a background job with progress. Inputs are limited to 256 MB and 3 million triangles per bake; texture resolution is 512, 1024, 2048 or 4096. Triangles are rasterized in vectorized batches: a 290,000-triangle model took 1.4 s at 1024 (28 s before), and 940,000 triangles took about 15 s at 4096 with about 0.7 GB peak memory on the test machine. The scene receives only the lightweight generated surface; the source stays in the workspace for recovery.

### Real geometry, compressed in HTML

Parallax is a flat plane, so it cannot show silhouettes or side walls from low angles. When you need the model itself, set **Output → Real geometry** in the Import geometry dialog and **Generate**. Nothing is baked or simplified: every triangle is kept (up to 3 million). **Create real-geometry surface** adds the model to Layout with the same origin as a parallax surface of it (footprint centre, standing on y = 0), and **Add to** places it in the current or a saved scene as usual. Export the model without Draco or meshopt compression; the app compresses it itself.

HTML exports (and linked HTML updates) store every mesh of 5,000 vertices or more in a compact form instead of decimal JSON:

- positions are rounded to a grid of at most 0.5 mm in the world (each point moves 0.25 mm or less per axis), normals to about 0.03°, UVs to 1/65536;
- vertices that become identical are shared, and triangles are reordered spatially inside each material group (the same triangles, stored in a different order);
- the result is delta-coded, split into byte planes and deflated, then embedded as base64. The viewer decodes it with the browser's built-in `DecompressionStream` before the scene loads.

A 2-million-triangle model is about 12 MB in the HTML (about 110 MB as JSON before, or 410 MB when every triangle had its own vertices). In the test machine's browser, compressing took about 2 s and decoding about 0.5 s. Drawing it needs a GPU: software rendering takes seconds per frame at this size. Smaller meshes are stored as before.

## Validation

The integrated acceptance suites are `tests/studio_updates_test.py`, `tests/studio-runtime.test.mjs`, `tests/html-live-client.test.mjs` and `tests/html-file-handle.test.mjs`. They cover actual saved files, route integration, map conversion, material-slot identity, UV remapping, live revisions/drafts, resource replacement, scene persistence, baked-light round trips, silhouette geometry and generated/uploaded input combinations.

Browser checks verified importing an exported HTML into Toolkit, sequential width/height prompts, creating an inherited glossy tab, changing its style and saving. The November 15 Layout check ran with WebGL enabled: generated geometry inputs built directly through Add, textured previews rendered, existing HTML objects stayed present, repeat Add moved one surface, and a saved imported-scene target opened its new layer. This used a small L-shaped GLB fixture; the user’s full-size layout file was not supplied for performance testing.

## Slider commands

The UI engine accepts commands such as:

```text
create a slider "Brightness" in the bottom right with glossy style width 260 height 90 minimum 0 maximum 100 step 1 starting value 50
```

Omit values to receive sequential prompts. After creation, select the slider and use **Slider settings** to edit its range and initial value. **Controls** can forward its input to an existing scene slider; leave it at **Value only** to show a standalone value. Match the range to the target control's units. Enable Live edit to move the control, then disable Live edit and Click to select UI to operate the slider normally. Unsaved changes stay yellow until Update UI. Existing exports need one save/reopen to install the updated client.

## Button actions

Select a button or tab, then choose **Button action → Action**. Supported actions open links, toggle/show/hide panels, open a unit gallery, focus buildings or floors, enter units, switch camera modes, select day/dawn/night or an included sky, toggle fullscreen and reset the view. The matching fields appear below the dropdown. Building names must match exactly; IDs work when names are duplicated. A blank building field uses the selected building. Gallery uses the selected unit unless targets are provided. Targets must exist in the exported scene; floor/unit actions need exported floor data and galleries need uploaded images.

Examples:

```text
create a button "Website" that opens a link
create a button "Night" that changes lighting to night width 180 height 50
assign action to button "Gallery" to open the unit gallery
assign action to button "Home" to reset view
```

The engine asks for missing dimensions and text details such as a URL, panel target or floor. A request with no action still creates an appearance-only button. An incomplete action can be previewed while entering its fields, but Update UI requires all its required settings. Link actions support http/https, mailto/tel and local page links. Custom scripts are not an action type.

Turn off **Click to select UI** and the button's **Live edit** before testing its click behavior. Edits remain live and yellow until saved with Update UI. Existing exports need one save/reopen for the updated action client.

## Merge HTML into the scene and Generate map

**3D → Linked HTML → Import & link HTML** adds the exported geometry to the current scene. Existing objects, road geometry, camera and lighting stay in place when the scene is occupied. Incoming geometry keeps its original world-space metre positions. The HTML's own lighting/camera are used for an initially empty scene. Floor catalogs, images and gallery assets are retained; resource IDs are separated so different exports cannot overwrite one another. Opening the same saved project again does not duplicate its objects.

Generate shows an **HTML scene objects** layer with top-down bounding rectangles. A loaded map uses its centre and metre-per-pixel scale; without a map, a standalone object plan is shown. Moving or deleting imported objects in 3D updates that layer automatically. These rectangles are a visual scene layer, not road-mask pixels or inferred building footprints. The source geometry and materials remain in 3D. Imports survive subsequent scene generation within the editing session; Save HTML persists the combined scene to its linked project/file. Existing HTML files without georeferencing align by their world origin, so adjust object positions if two exports use different origins.

## Enhance UI and interaction motion

In UI Toolkit, wait for the preview to load, choose one of 20 **Enhance UI → Design style** presets and a clickable-motion option, then press **Enhance UI**. The local engine applies theme colours, readable type, rounded corners and hover/press feedback without changing button actions or slider settings. Text inside panels follows the theme too, including the Road Agent brand card's subtitle. Range sliders keep their native look. This is a deterministic design rules engine, not a general-purpose AI model.

With **Layout** checked (the default), it redesigns the page for the preview viewport using fixed layout rules: an 8 px spacing grid with one outer margin (24 px, 8 px on phones), navigation grouped in one container, 40 px touch targets, no overlap between the top area, side panels and footer, and the centre of the 3D view kept clear. Choose an **Arrangement**:

- **Top bar** (default): the brand and navigation join one full-width bar; side panels open below it at the screen edges.
- **Side rail**: the navigation stacks vertically under the brand on the left; panels open beside the rail and the footer moves right of it.
- **Bottom dock**: the brand stays top-left, the navigation docks at the bottom centre, the footer controls become a top-right card and panels open on the left.
- **Right rail**: the navigation stacks under the brand on the right; panels open on the left.
- **Bottom bar**: the brand and navigation join one bar along the bottom; the footer controls become a card at the top centre.
- **Centred**: the brand is centred at the top with the navigation centred under it.
- **Floating dock**: a compact vertical navigation dock floats at the middle of the left edge; panels open on the right.
- **Corners**: the current places, aligned on the grid.

Arrangements can be tried one after another: each starts from a clean slate for the parts it arranges. **Undo** steps back one Enhance UI or reset at a time (the button shows how many steps remain, up to 50). **Reset enhancement** returns the page to how it looked before the first Enhance UI; that starting point is remembered in this browser, so it still works after Update UI or reopening. **Reset UI…** removes every UI change, including created controls, after a confirmation. Both resets are drafts that Undo can reverse, and Update UI writes the result, including removals, to the file.

Every arrangement returns a dragged brand card and dragged navigation buttons to their place, sizes buttons to their text, and adds entrance motion. Custom controls keep their coordinates unless they are off screen. Panels are hidden until opened, so open one in the preview to see where it now goes. Phones always use the compact Corners arrangement. Uncheck **Layout** to change only colours, type and motion.

While a Toolkit operation is running, other buttons say so instead of silently doing nothing. **Remove older duplicates…** runs on its own, so editing continues while it reads large saved projects.

Review the live result and use **Undo enhancement** to return to the previous draft. Unsaved elements remain yellow; **Update UI** commits the result. Individual buttons, links and sliders have **Interaction motion** settings: none, subtle feedback, lift, glow and press. **Replace existing CSS motion** cancels native browser animations and replaces CSS transition/transform behavior on that element; it does not rewrite arbitrary third-party animation scripts. Reduced-motion preferences suppress movement.

## HTML loading

Linking now shows its stage and disables repeat import clicks. Native Windows linking keeps the large HTML on the server instead of sending it to the browser and uploading it again. Runtime upgrades replace only the library/runtime blocks and retain the scene JSON bytes. UI Toolkit metadata and UI saves use compact responses instead of transferring the complete 3D scene. Initial geometry/texture decoding still depends on the scene's size and the computer's resources.
