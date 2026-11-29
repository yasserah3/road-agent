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

## Buildings and their floors

Importing with the type **Buildings** opens two windows (GLB, FBX and Datasmith; OBJ files keep the review window). Assets, Whole layout and Foliage keep their own flows.

1. **Structure.** The model is on the right. On the left is each top object of the file (the file itself when it has several top objects). Choose **Buildings** to make every object inside it a building of its own (listed by name, each in its colour), or **Floors** to make it one building whose floors are set next.
2. **Floors.** For each Floors building:
   - **Auto**: the floors are the file's own objects or groups. Set the number of floors; each row is one floor with its **Type** (Object or Group) and its **Detected floor**. Rows are added or removed with the number. Objects no floor takes (a facade frame, a core) stay as the building's shell and always show.
   - **Manual**: for one-piece models. The number of floors draws that many floors minus one slices in the view, all at the same **slice height** from the ground (type it, or drag the arrows up and down). **Roof included** adds an orange roof slice with its own height: it sets the last floor's height, and the roof is above it. Each floor has a group name and a colour (seen only in this window).
   - **Parallax map**: *With parallax maps* gives every window of the building the maps of the Parallax maps window (each room one of them); a glass set by hand there keeps its own. *Without*: none.
   - **0 floors**: the building is selected as a whole and has no floors.
   Buildings without floors get only the Parallax map choice.

**Units.** Check **Units** in the floors window.
   - *Auto*: units are found only when the floors are groups; each object inside a floor's group is a unit. They are listed under their floor with a name and a colour of their own (rename and recolour there). A floor that is an object has no units, and the window says so. **Units setup…** opens the units setup page with every unit found, by floor (shown from above by its outline), to drop walkthrough pins.
   - *Manual*: **Units setup…** opens the units setup page: the floors as layers on the left with their units under them, the selected floor from above (cut 20 cm under its top) on the right, its walls filled dark as on a plan, where a cut 1.2 m above the floor passes through them (walls modelled as closed solids; one-sided wall planes show as before). Floors are drawn in one light colour and other objects in a few soft shades; only surfaces facing up are drawn, so the underside of the slab above does not cover the floor. A small light (the yellow dot) stands outside the floor: drag it anywhere round the building to move the shadows of the walls and furniture (it is pushed back out if dropped on the floor; further away gives longer shadows). **Draw unit**, click the corners, click the first corner again and confirm **Close the unit selection?**: the unit is added under its floor with its own colour. Right-click a corner (or Backspace) deletes it; Esc stops drawing. Units may not cross themselves or overlap. **Save and exit** returns to the floors window, which lists every floor with its units (rename and recolour there too).

**Walkthrough pins.** In the units setup page (Auto and Manual), **Drop pin** and click inside a unit: the pin, in the unit's colour, marks where a walkthrough of that unit starts (up to 10 per unit; right-click a pin to delete it; Esc stops). The floors list shows each unit's pins. Pins outside their unit are dropped when saved.

**Floor view: units and walking inside (3D tab and HTML).** When a floor is shown, each unit is a see-through box from its floor to under the cut: **white** when it is available, **red** when it is not; pointing at one makes it glow (a slow breath), clicking it shows its card. The pins are circles in the unit's colour on the floor. Clicking a circle flies to it at eye height and starts a walkthrough of that unit: the whole building is shown again (ceilings, walls and furniture), the parallax rooms behind the glass are taken away (plain glass), W A S D or the arrows walk, a drag looks round, and walls and furniture stop you (a ray at eye and knee height); the walk stays inside the unit's outline. Esc (or **Leave walkthrough** in the 3D tab, **Exit unit** in the HTML) goes back to the floor, with the rooms behind the glass back. On a phone (HTML) a small stick at the bottom left walks (how far it is pushed is how fast) and a drag anywhere else looks round; it shows only while walking.

**Baked light from 3ds Max (Baked ERT).** Light baked floor by floor in 3ds Max (the Road Agent ERT plugin, `plugins/3dsmax`) is uploaded per floor in the 3D tab's **Baked ERT** section and shows only inside: on the floor shown from above, or on the unit walked through. See [BAKED_ERT.md](BAKED_ERT.md).

**Exporting with a floor open.** The HTML stands alone: a floor shown, or a walk inside a unit, in the 3D tab is not part of the export. The export takes the building whole, its glass with its rooms and the camera from before the floor was opened, then puts the 3D tab's view back.

**Changing a building later.** **Floors & units…** on a building in Scene layers (also in the UI Toolkit and the unit editor) opens the same window with its saved floors, units and parallax choice; Save writes them back.

**OBJ files** have no object structure: imported as Buildings they show a warning and go through the review window, without floors or units.

**Building info.** **Building info** in the footer of the import window (also when it is reopened) opens a survey in two sections; a building imported without floors has an **Info** button in its row.
   - *Building info*: name, location (address and an optional map link that opens from the info card), number of floors, building area in m², currency (for the unit prices) and number of units (always editable).
   - *Units info*: every unit of the building by floor, with availability (Available / Not available), price, area in m² and floor (filled in from the import: the area from the unit's outline or object), number of rooms and a gallery of up to 20 images. When the building has no units the section is greyed out with **No units are available**.
   **Prices in another currency (HTML).** A unit's card has **Show prices in**: the price changes to the chosen currency at the day's rate (only the price is shown). Rates come from free services that need no key (the Exchange API on jsDelivr, its mirror, then open.er-api.com), are kept 24 hours on the visitor's device, and an older rate is used if none answers; with none at all, or while the rate loads, the price stays in the building's currency. The choice is remembered.
   Clicking a building (3D tab and HTML export) shows its building info; clicking a unit on a shown floor shows that unit's info and gallery.

**Seeing a floor.** In the HTML export (Select building floor) and in the 3D tab (the building's **Floor** choice in Scene layers), the camera moves smoothly to a view from above; the floors above disappear and the floor is cut 20 cm under its top, so its inside shows. The floors under it stay. Every unit of the floor shows in its colour (an Auto unit's own object is tinted); the unit under the pointer is brighter and a click names it.

Floor assets are cut from the imported geometry on the server: Manual floors are horizontal bands; an Auto floor is its own objects whole, plus the building shell cut at its height. No rooms are inferred; units are the ones set in the floors window.

## Persistence and verification

Workspace data lives under imported-scenes/<scene-id>, with revisioned scene.json, original imports, review drafts and cached GLBs. Reusable geometry for its layers lives under the existing objects folder and is marked scene-only. Import review does not modify the active scene until Apply; cancelled reviews leave the scene unchanged. Optimistic revision checks reject stale saves and repeated import application. A content hash invalidates the scene model after metadata changes.

Checks cover distinct buildings in named and monolithic files, manual connected-mesh extraction, coordinate/identity preservation, explicit roles, visibility, invalid grouping, reopen/update revisions, concave floor cuts and roof separation. Existing imported setup, floor export, building properties, selection and camera-motion checks are retained. Browser checks import a two-building layout with no generated road, reopen saved scenes and floor volumes, extract a building without applying the draft, export HTML and select/switch the imported floors.
