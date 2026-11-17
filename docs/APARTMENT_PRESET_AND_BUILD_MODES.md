# Build modes and the apartment preset

## Two build modes

The Dynamic creation toolbar starts with a **Mode** switch:

- **Rooms & floors** shows the normal tools, grouped and captioned:
  - **Draw:** Room, Select, Footprint.
  - **Levels:** Add floor, Roof.
  - **Rooms:** interior Walls.
  - **Openings:** Door, Window.
  - **Look:** Finishes, Site, Architecture.
  - **Wall kit.**
  - **View:** Snap, Grid, Hide floor slabs, Frame.
- **Free build** shows its own tools: Wall, Slab, Column, Select, Edges and **Continuous walls**.

Only the current mode's tools are visible.

In Rooms & floors, clicking the building selects it with the normal tools, and the Free build panel no longer opens. Free-build parts are edited in Free build.

### Snap

**Snap** (in the View group, used by both modes) is one choice at a time:

- **Grid:** every 0.5 m.
- **Edges:** onto the nearest wall line (this floor and the one below, plus free walls and slabs).
- **Points:** onto the nearest wall end or corner.
- **Off:** to the centimetre.

The cursor turns green and thicker when it snaps to an edge or a point. Hold Ctrl or Alt to draw freely.

### Properties: click any part

The right-hand panel starts with **Selected**. Click a part of the building to see only its settings:

- **Wall:**
  - the finish on each face (inside / outside, or the room each side faces);
  - **Replace with kit wall** (any modular wall);
  - **Add door here** / **Add window here** at the clicked spot;
  - **Remove this wall**, for a wall between two rooms (this joins them).
- **Door / window:**
  - type (door or window), width, height, height above the floor and position along the wall;
  - **Replace with kit door** (modular doors);
  - remove.
- **Room:** name, floor finish, remove.
- **Balcony, sign, awning, counter, shelves, columns:** size, height, material and railing where it applies; remove.

Below Selected are the level's height, size and position, then folded groups: **Rooms on this floor**, **Interior walls**, **Doors & windows**, **Finishes**, **Copies & visibility** and **Road scene preview**. A group opens when its tool starts (Walls, Door, Window, Finishes) and only shows when it has something for the selected level.

### Drawing walls in Free build

With **Continuous walls** on, each click starts the next wall where the last one ended.

- **Closing the outline:** click the first point again (within 0.5 m, or 14 pixels on screen) to close it. Joined walls overlap at the corners, so the corners are solid.
- **Ending a run:** Escape or a right-click ends the run. A second Escape leaves the tool.
- **Undo:** Ctrl+Z removes the last wall and steps back one corner.
- **Corners:** every wall, plain or kit, reaches half its thickness past both clicked points, so walls meeting at a corner or a T always join solidly.
- **Snapping:** points follow the **Snap** choice (Grid, Edges, Points or Off). Hold Ctrl or Alt to place them freely.

## Apartment building preset

### 1. Draw the ground floor

Choose **Apartment building**, then draw the ground floor in one of two ways:

- **Rectangle:** drag two outside corners.
- **Any right-angled shape** (L, U, …): click corner after corner, then click the first corner to close it. Each new corner snaps to a right angle with the previous one.

The ground floor is then filled:

- **Shops along the front (−Z side).** Each shop has:
  - a full glass front, from just above the floor up to the sign zone, with the door set into it;
  - a coloured sign board above the glass;
  - an awning over the glass;
  - inside, a counter toward the back and shelves along the side walls (and along the back wall when no storage door is there).

  Deep shops get a storage room behind, with a door between them. The signs, awnings, counters and shelves are ordinary additions: click one to change its size, height or material.
- **Entrance lobby with the stairs:**
  - It has a double front door and a back door.
  - On a narrow front, the lobby is a 3 m strip, so most of the width stays shops.
  - A very small building has no lobby.

### 2. Add floors

**Add floor** stacks an apartment floor on the outline of the floor below. Each apartment floor has:

- **Apartments across the floor:** a living room at the front, and a bedroom and bathroom at the back.
- **Doors inside each apartment.**
- **Windows on every outside wall.**
- **Balconies:** some living rooms get one, with a balcony door.
- **A stair hall above the lobby.**

Apartments are numbered per floor (101, 102, … 201, …) and appear in **Building & units**.

### 3. Add the roof

**Roof** adds the roof terrace, which has:

- a 1.2 m parapet around the roof deck,
- rooftop units,
- water tanks,
- the stair head.

### Changing a level

- **Randomize layout** (in the selected level's bar) lays the level out again with a new seed. The same seed always gives the same layout.
- **Redraw outline** redraws the level's shape.
- **Match below** gives the level the outline of the level below.

Everything generated is ordinary rooms, walls, doors, windows, balconies and columns, so it stays editable. Each generated storey records its kind, seed and outline (`generator`), which the server validates and keeps.
