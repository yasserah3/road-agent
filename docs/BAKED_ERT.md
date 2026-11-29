# Baked ERT: light baked in 3ds Max, inside the building

Inside a building, live light is weak: only sky light reaches the rooms, and real light sources
would cost too much to render. **Baked ERT** brings light baked in 3ds Max (V-Ray, Corona or
Scanline) onto the building's own objects. It is on only inside the building; outside, the
building keeps the live sun.

## The parts

| Part | Where | What it does |
|---|---|---|
| 3ds Max plugin | `plugins/3dsmax/RoadAgentERT.bundle` (see its README) | Floors, groups of objects, bakes them and writes one `.ert` per floor |
| The .ert format | `road_texture/app/ert_format.py` (plugin copy identical) | Road Agent's own file: a floor's objects by name, their triangles with bake UVs, their maps |
| Server | `road_texture/app/baked_ert.py` | Checks an uploaded file against the building and keeps it per floor |
| 3D tab section | `road_texture/ui/baked-ert-panel.js` | **Baked ERT**: each building's floors, Upload .ert / Replace / Remove, the check's report |
| Viewer | `road_texture/ui/web-baked.js` | Lays a floor's bake on its objects (3D tab and HTML), takes it off again |

## In the 3D tab

**Baked ERT** (after **Baked light**) lists each building of the open scene that has floors (as
set in its import window), with its floors.
- **Upload .ert** on a floor sends the file.
- **Replace** and **Remove** change or drop it.
- Each floor shows how many of the file's objects were found, which maps it holds, and its size.

**The check.** On upload the server reads the whole file and checks every part's checksum. Then it
looks for each object of the file by name in the building, and compares its size and surface:
- **Placement:** it first works out where 3ds Max's coordinates sit in the building's: an offset, a
  unit scale (centimetres, inches) and a quarter turn or a mirrored axis, whichever most objects
  agree on.
- **The report** lists objects not in the building (they keep the live light), objects whose shape
  changed since the bake, objects on another floor, and names used twice.
- **Nothing found:** a file none of whose objects is in the building is refused.

Object names are the link: they must not change between the bake and the imported model.

**When the bake shows:**
- **A floor shown from above:** the floor's objects take its bake.
- **Walking through a unit:** only the unit's objects take it (what stands on its outline, on that
  floor).
- **Leaving the walk:** the floor view's bake comes back.
- **Outside** (the floor view closed, or no floor shown): the bake is off everywhere and the
  building has the live sun. Nothing is loaded until a baked floor is opened, and then only that
  floor's file.

While baked, an object shows the baked light alone (no sun, no sky):
- **Complete map:** shown as it is;
- **Lighting map:** the object's own colours and textures under it (shadows when there is no
  lighting map);
- **Ambient occlusion:** on top;
- **Diffuse:** in place of the object's colours.

The viewer's exposure and tone curve (AgX) are undone for baked objects, so they show the light as
3ds Max rendered it.

**Brightness.** Each baked floor has a **Brightness** slider (−3 to +3 stops; double-click: as
baked) for when the baked rooms look brighter or darker in Road Agent than in 3ds Max. It changes
the open floor at once, is saved with the floor (a new bake of the floor keeps it) and goes out
with the HTML export.

**How the maps find the object's triangles.** The model in Road Agent is not the mesh 3ds Max
baked: the FBX or GLB export, the floor cut and the phone's simplified meshes all change its
triangles. Each triangle of Road Agent's mesh takes, at each corner, the UV of the file's triangle
covering a point just inside that corner (same plane, facing the same way), so a re-triangulated,
cut or simplified copy still takes the bake; vertices where two charts meet are split. An object
renamed by the floor view (an Auto unit) is found by its box.

## Files and cache

- **Workspace:** each building's files are kept in `<workspace>/baked-ert/<object id>/`: one
  `floor-<n>-<hash>.ert` per floor and an `index.json` with each file's report and placement.
  - Deleting the scene deletes them, whether its files are kept for recovery or not. **Undo delete**
    brings the scene back without its bakes; upload them again.
  - Smart cleanup removes the folder of any building that no longer exists.
- **3D tab:** each file is fetched by its checksum, so the browser keeps it in its cache.

## In the HTML export

- **In the file:** with **Include floors**, each baked floor's file goes into the HTML as it is,
  with its placement. The HTML stands alone.
- **Reading it:** the viewer reads a floor's file only when that floor is opened, and keeps the last
  floor's maps and UVs for going back in.
- **With Enable HTML cache:** each file is also written to a folder of its own beside the two cache
  files (`road-agent-baked-light`) and read from there next time. Files no longer in the scene are
  removed from it.
- **Merging HTML scenes:** the bakes of merged HTML scenes are kept.

## Verification

- `tests/baked_ert_test.py`:
  - the format round-trip and damage detection;
  - the placement (offset, centimetres, quarter turn, mirror);
  - changed, missing and other-floor objects;
  - upload, list, download, replace and remove;
  - refused files;
  - deletion with the scene;
  - cleanup.
- `tests/baked-ert.test.mjs`:
  - reading the file;
  - carrying bake UVs onto a differently triangulated mesh (every corner checked);
  - baked materials;
  - the controller: by names, by box, a unit's objects only, restore.
- `tests/ert_plugin_test.py`:
  - the plugin's floors model and renderer table;
  - a whole floor bake against a stand-in for 3ds Max's Python, whose file the server's check
    accepts;
  - the window's flow with a stand-in host (when PySide6 is installed).
- **In the browser** (the "flats" test building, a made-up bake of its first floor):
  - the floor shown from above takes the bake;
  - walking through a unit bakes that unit's objects;
  - leaving the walk gives the floor its bake back;
  - closing the floor view turns it all off.

  This held in the 3D tab and in the exported HTML.
- **Not checked here:** the plugin inside 3ds Max itself (no 3ds Max in this environment), and the
  HTML cache folder, which needs a person to choose the folder in Chrome or Edge.
