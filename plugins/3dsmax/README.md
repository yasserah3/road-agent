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
   **Movable** holds objects that can be picked up and moved in Road Agent (chairs, stools, plants).
3. **Bake:** use **Bake floor** on one floor, or **Bake all** at the bottom.
   - Choose the maps:
     - **Light in layers (HDR):** the light alone, in HDR, as layers: one base layer (sun, sky and
       lights that are not part of a lamp) and one layer for each lamp. Road Agent adds the layers
       of the lamps that are on, so switching a lamp shows or hides its light exactly as baked.
       Each object keeps its own colours and textures under it.
     - **Ambient occlusion:** soft darkening in corners.
     - **Material maps:** Base colour, Glossiness, Roughness, Metalness, Specular, Normal,
       Opacity. With glossiness, roughness, metalness or normal, Road Agent adds reflections of the
       surroundings on top of the baked light.
     - **Older maps (8 bit, lamps not switchable):** Complete, Lighting, Shadows.
   - Maps the renderer cannot bake are greyed, with the reason.
   - Choose the **Detail:**
     - **Low:** 32 px per metre, maps up to 512 px;
     - **Medium:** 64 px per metre, up to 1024 px;
     - **High:** 128 px per metre, up to 2048 px.

     Each object gets the map size its surface needs. A lamp's layer is half that size (light is
     smooth).
   - Choose the **Quality:** how long each render may take (V-Ray and Corona). Each render stops at
     the first of these limits:
     - **Draft:** 4 passes, 1 minute, noise 0.08;
     - **Good:** 12 passes, 3 minutes, noise 0.04;
     - **Best:** 40 passes, 8 minutes, noise 0.02.
   - **In the scene** shows what the bake will find: units, lamps and the lights linked to each
     one, movable objects, and warnings (amber) about lights linked to no object.
   - **Bake in the background** (on when 3ds Max's batch program, `3dsmaxbatch.exe`, is there):
     the bake runs in a second 3ds Max on a saved copy of the scene. You keep working, and if that
     3ds Max crashes, yours does not.
   - **Stop** ends the bake after the render in progress.
4. **Download:** the download arrow beside **Bake floor** saves that floor's `.ert`; **Download all**
   saves every baked floor's file into one folder.
5. **In Road Agent:** open the scene in the 3D tab, find **Baked ERT** and **Upload .ert** on each
   floor.

## Units, lamps and movable objects

- **Units:** the floor's group is the group that holds the floor's objects. Each group directly
  inside it is a unit, and each unit is baked on its own. With no groups inside, the whole floor is
  one bake.
- **Lamps:** a light belongs to an object when it is:
  1. a child of the object (linked to it); or
  2. in the same group as the object (a lamp group inside a unit); or
  3. named after the object (`Lamp_B` and `Lamp_B Light`).

  Each lamp's light is baked as a layer of its own, on its unit's objects and on the shared
  objects (walls, floors) of the floor near the unit. Lights that are linked to no object stay in
  the base layer, and the window warns about each one inside the floor's group.
- **Movable objects:** the room is baked without them, so no shadow stays behind when one is
  moved. Each one is baked in place and gets a soft shadow of its own: a card under it that moves
  with it in Road Agent.

## Fewer, safer renders

- **Several objects per render:** up to 12 objects of the same map size bake in one render, so the
  renderer reads the scene once for them.
- **Memory:** the scene's bitmaps and memory are freed after each render, and undo is off while
  baking.
- **Going on after a crash:** each finished render is kept in the floor's folder. Bake the floor
  again and it goes on from the last finished render. An object whose shape changed is baked
  again.
- **Speed:** a lamp's light only reaches nearby objects, so a lamp layer bakes only its unit and the
  shared objects near it, at half size.

## Object names

Road Agent finds each object of the file by its name. Do not rename objects between the bake and
the model you import into Road Agent (the FBX or GLB exported from the same scene). A floor shows
**names used twice** when two of its objects share a name; rename one of them in 3ds Max.

## What the bake does to the scene

Nothing lasting. It:
1. adds an Unwrap UVW modifier on map channel 66 (flatten mapping), a channel materials do not use,
   to each object;
2. reads the triangles and their UVs;
3. for each render, switches lights on or off and hides objects as the layer needs, and sets the
   renderer's time and noise limits;
4. bakes with Render To Texture;
5. puts the lights, hidden objects, renderer settings, modifiers and selection back, even when
   the bake stops or fails.

Your selection and command panel come back as they were. A background bake works on a copy of the
scene saved in `%TEMP%\RoadAgentERT\<scene>\job\`, never on your file. The maps and files are written to
`%TEMP%\RoadAgentERT\<scene>\floor-NN\` until you download them.

## The .ert file

Road Agent's own format, the same in Road Agent (`road_texture/app/ert_format.py`; the copy in
`Contents/scripts/RoadAgentERT/ert_format.py` must stay identical). A floor's file holds:
- the floor's number and name;
- the baked maps (PNG; the light in layers as Radiance HDR, `.hdr`);
- each object's name and group, and its triangles with their bake UVs, in metres, y up;
- version 2 adds:
  - the units with their boxes;
  - the lamps: name, unit, objects, the 3ds Max lights linked to each, on or off, and how they
    were linked;
  - each object's unit, its lamp layers, and for a movable object its shadow card;
  - the bake's warnings.

Every part carries a SHA-256 checksum.
