# Step 7: joined rooms and multiple storeys

Dynamic creation now supports connected plans made from axis-aligned rectangular rooms. Adjoining rooms reference one shared partition, including full-edge joins and partial joins with T-junctions. A shared door cuts that partition once. Each room retains its own name, style, interior side finishes and floor finish.

## Use the editor

1. Draw the first room with **Room**. For an existing room, the Room tool points you to its join controls.
2. In **Rooms on this storey**, select a room and choose Front, Right, Back or Left. Set the new room's outside depth. Leave Join span blank to use the whole side, or enter a smaller span and offset for a partial join. Span and offset follow the existing wall's centre line, from its lower X or Z end.
3. Press **Add joined room**. The new room becomes selected. Set its name and use Finishes to customize it. Interior applies to its own side of each wall; Exterior skips shared partitions so it cannot overwrite the neighbor's interior.
4. Select a shared wall and press **Add connecting door**. The button tries the wall's midpoint and reports conflicts with existing openings. The standard Door and Window tools and opening properties also work on shared walls. Facing follows the wall's saved direction; use Flip facing to choose the opening side.
5. **Duplicate storey above** copies all rooms, openings and finishes with fresh identities and remapped wall references. Edits on one floor do not edit the other. **Add floor** starts another hollow-room floor when the building already contains rooms. Existing level selection, reordering, height and deletion controls remain available.
6. Use **Show storeys** → Active and below or Active storey only to access lower interiors. All storeys restores the complete view. Visibility affects only the authoring view; source saving and object/road export always include all floors.
7. **Use as object / Update object** and **Preview in road scene** retain the Step 6 publication, multiple placements and textured GLB workflow.

![Joined rooms on two independent storeys](screenshots/dynamic-creation-step7.png)

## Geometry and inheritance rules

- Schema 2 already supports directed room boundaries referencing shared walls. No migration or new schema version is needed; existing one-room and block designs remain supported.
- A room boundary is a closed clockwise rectangle with collinear segments where another room joins. Shared edges are referenced in opposite directions by exactly two rooms. Overlapping interiors, disconnected plans, duplicate coincident walls and unsplit junctions are rejected.
- Joined rooms use one thickness and height per storey. Horizontal and vertical wall boxes meet without overlapping at T-junctions. Slabs tile the union of the room footprints once; cells retain room-owned floor materials. Modular trim is generated only at convex exterior corners, rather than across interior junctions.
- Joining preserves unchanged wall IDs. When an existing wall splits, its first segment retains the original ID; other segments receive new IDs and inherit the wall's side assignments. Hosted openings preserve their IDs and world positions and move to the containing segment. A split that crosses an opening or violates its corner clearance rejects the entire join without modifying the design.
- The new room inherits the selected room's style and floor finish. Its interior wall sides use that style unless overridden; an existing neighbor's side overrides survive.
- Removing a room deletes openings hosted only by that room. Shared openings survive on the remaining boundary. Existing wall-side assignments remain when a partition becomes an exterior wall; restyle that side if needed. Removing a connecting room that would disconnect the remaining rooms is rejected.
- Duplicating a floor generates fresh storey, footprint, wall, room and opening IDs, remapping every reference. The copy is inserted directly above the source, before an existing roof. Floor elevation is the sum of lower storey heights. Slabs sit below finished floor level; height is floor to floor.
- Undo/redo records room selection alongside storey/opening selection, while persistence revisions and reusable-object links retain their existing save semantics.

## Verification

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -p '*_test.py'
node --test tests/building-model.test.mjs tests/room-model.test.mjs tests/opening-model.test.mjs tests/style-model.test.mjs tests/scene-buildings.test.mjs tests/plan-model.test.mjs
```

109 distinct checks pass: 65 Python and 44 JavaScript cases. Python discovery reports 69 because four baseline cases are also collected through their imported class. New coverage checks shared references, partial and four-direction joins, opening remapping and atomic rejection, opposite-side finishes, unique wall and slab coverage, removal/disconnection rules, duplicated identities, roof ordering, independent edits, undo, Python/browser geometry and UV parity, save/reload, malformed topology rejection and multiple road-scene exports. The existing upstream HTTPX adapter warning remains.

Browser verification uses an isolated runtime workspace: join a room, add a shared connecting door, apply kitchen finishes, duplicate the floor, undo/redo, isolate a storey, reload the saved building, and preview all storeys in the main road viewer. The screenshot shows the saved two-storey design.

![All storeys are included in the road-scene preview](screenshots/dynamic-creation-step7-road.png)

## Current limits

Joined room dimensions and wall thickness are fixed in this slice; remove and rejoin a room to change its plan. Whole-storey height and slab thickness remain editable. Junctions must be more than one wall thickness apart, rooms need 0.5 m clear interior space, and a storey supports at most 100 rooms. The existing building limit remains 200 storeys; large plans have not been performance-profiled.

This is the rectangular joined-room part of Phase 7. Free wall dragging, split/merge resizing, diagonal plans, arbitrary room polygons, view cutaways, stair openings and stairs remain further work. Upper floors supply slab coverage; a final ceiling or roof is not added automatically. Existing overhang warnings are advisory, not structural support analysis. Trained full-road generation and importing the exported GLB into another 3D editor remain manually unverified.
