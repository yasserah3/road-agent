# Road Agent ERT for 3ds Max

Bakes the light of a building floor by floor in 3ds Max and saves one `.ert` file per floor for
Road Agent's **Baked ERT** section (3D tab).

- **3ds Max:** 2025 or newer (Python 3.11, PySide6). 2022 to 2024 should work too (PySide2), untested.
- **Renderers:** V-Ray, Corona and Scanline, through Render To Texture. Arnold does not bake
  through Render To Texture; switch to one of the three to bake.

## Install

1. Close 3ds Max.
2. Copy the folder `RoadAgentERT.bundle` into `C:\ProgramData\Autodesk\ApplicationPlugins\`.
   For your user only, copy it into `%APPDATA%\Autodesk\ApplicationPlugins\` instead.
3. Start 3ds Max.
4. Go to **Customize › Customize User Interface**, choose **Category: Road Agent**, and drag
   **Road Agent ERT** onto a toolbar, a menu or a shortcut.

The window opens docked on the right.

## Use

1. **Floors:** set how many floors the building has. Floors stack as in the building: the top floor
   is first and the ground floor is last. Double-click a floor's name to rename it.
2. **Fill each floor:** open a floor, select objects in the viewport, then use **Add selected** on
   **Objects**, **Walls** or **Interiors**. Open a group to see its objects:
   - the pointer selects that object in the viewport;
   - × takes it off the floor (it stays in the scene).

   An object belongs to one place only, so adding it again moves it. The floors are saved in the
   .max file.
3. **Bake:** use **Bake floor** on one floor, or **Bake all** at the bottom.
   - Choose the maps:
     - **Complete:** the finished look;
     - **Lighting:** the light alone, so each object keeps its own colours and textures;
     - **Shadows**;
     - **Ambient occlusion**;
     - **Diffuse**.
   - Choose the **Detail:**
     - **Low:** 32 px per metre, maps up to 512 px;
     - **Medium:** 64 px per metre, up to 1024 px;
     - **High:** 128 px per metre, up to 2048 px.
   - Each object gets the map size its surface needs.
   - **Stop** ends the bake after the object being baked.
4. **Download:** the download arrow beside **Bake floor** saves that floor's `.ert`; **Download all**
   saves every baked floor's file into one folder.
5. **In Road Agent:** open the scene in the 3D tab, find **Baked ERT** and **Upload .ert** on each
   floor.

## Object names

Road Agent finds each object of the file by its name. Do not rename objects between the bake and
the model you import into Road Agent (the FBX or GLB exported from the same scene). A floor shows
**names used twice** when two of its objects share a name; rename one of them in 3ds Max.

## What the bake does to the scene

Nothing lasting. For each object it:
1. adds an Unwrap UVW modifier on map channel 66 (flatten mapping), a channel materials do not use;
2. bakes with Render To Texture;
3. reads the triangles and their UVs;
4. removes the modifier again.

Your selection and command panel come back as they were. The maps and files are written to
`%TEMP%\RoadAgentERT\<scene>\floor-NN\` until you download them.

## The .ert file

Road Agent's own format, the same in Road Agent (`road_texture/app/ert_format.py`; the copy in
`Contents/scripts/RoadAgentERT/ert_format.py` must stay identical). A floor's file holds:
- the floor's number and name;
- the baked maps (PNG);
- each object's name and group, and its triangles with their bake UVs, in metres, y up.

Every part carries a SHA-256 checksum.
