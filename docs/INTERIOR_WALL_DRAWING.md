# Interior wall drawing and independently finished room floors

The **Walls** tool now divides an existing rectangular room from inside its floor. Each accepted stroke creates a shared partition, two closed room records and separately owned floor geometry. The building's outside footprint stays unchanged.

## Draw and finish rooms

1. Open Dynamic creation and select the storey containing an existing hollow room.
2. Click **Walls**. The editor switches to a top-down plan and isolates the active storey. Right-drag pans and the wheel zooms.
3. Press and drag inside the room floor, horizontally or vertically. The start point sets the partition position; the drag direction chooses its orientation. The preview extends to that room's opposite boundaries. Green is valid; red explains a conflict. Release to divide the room.
4. Repeat inside either new room to create more rooms and T-junctions. Grid snapping uses 0.5 m steps and nearby existing wall junctions. Hold Ctrl or Alt for centimetre positioning without junction snapping.
5. Click **Finish drawing**, toggle Walls off, or press Escape. The previous perspective view, lens, fog and storey visibility return.
6. Choose **Selected room**, give it a name, then use **Finishes → Floor finish**. Repeat for each room. For example, use oak in Living, slate in Study and sandstone in Kitchen. Floor assignments belong to those separate rooms and remain independent after saving, duplication and export.
7. Use **Add connecting door** or the normal Door tool on a new partition. Existing opening editing remains available.

![Three drawn rooms with three independent floor finishes](screenshots/interior-wall-drawing.png)

## Remove or revise a partition

Select a room and its Shared wall, then **Remove shared partition**. The tool merges the two neighbors when their combined region is rectangular. The selected room keeps its identity, name, style and floor finish. Openings hosted by the removed partition disappear; exterior openings are preserved and remapped. Undo restores both rooms, their materials and hosted openings.

Undo/redo also handles partition creation as a single operation. A non-rectangular merge is rejected rather than replacing its floors with a bounding box. Deleting a room retains the previous Step 7 meaning of removing that region from the plan; use Remove shared partition to combine rooms without removing floor area.

## Model, material and export rules

- The existing schema 2 directed boundary graph stores the result. No new persistent drawing state, coordinate system or schema version is introduced.
- The negative-X or negative-Z child retains the original room ID; the other gets a fresh ID and an available generated name. Both inherit detached copies of the original room materials and style. Renaming or finishing one child cannot mutate the other.
- Outer wall segments preserve side overrides. An unchanged wall keeps its ID; the first retained segment of a split wall keeps that wall's ID, and additional segments get new IDs. Safe hosted openings keep their identity, facing and world position on the containing segment.
- A partition that would cut through an opening, strand one near a corner or leave less than 0.5 m clear floor width rejects atomically. Room count, coordinate and junction-spacing limits remain from Step 7.
- Each child references the same shared partition in the opposite direction. Repeated splits build T-junctions using the existing non-overlapping wall geometry.
- Floor slabs are partitioned into room-owned cells without overlapping slab volume. Their union covers the previous footprint once. Each room's clear floor region receives only that room's material; any seam under a partition is hidden by the wall. Textures keep physical UV scale.
- Other storeys, the foundation, decks and fences retain their source data. Drawing uses the foundation-adjusted finished-floor plane. Site dependencies are validated before committing a partition or merge.
- Source saving, reusable-object updates, stable road placements and textured GLB export use the same canonical room/floor data. Editor isolation never drops other storeys from export.

## Verification

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -p '*_test.py'
node --test tests/building-model.test.mjs tests/room-model.test.mjs tests/opening-model.test.mjs tests/style-model.test.mjs tests/scene-buildings.test.mjs tests/plan-model.test.mjs tests/site-model.test.mjs tests/wall-model.test.mjs
```

144 distinct checks pass: 81 Python and 63 JavaScript cases. Python discovery reports 85 because four baseline cases are also collected through their imported class. New checks cover stroke direction/snapping, full boundary extension, unchanged exterior footprint, T-junctions, inherited finishes, independent floor materials, safe opening remapping, invalid-edit atomicity, rectangular merges, opening removal, history, separate storeys/sites, slab coverage without overlaps or finish bleed, unique door cuts, browser/Python geometry parity, source round-trip and updated road-scene GLBs. The existing upstream HTTPX adapter warning remains.

Browser verification: two actual viewport drags create a three-room T plan; oak, slate and sandstone are assigned independently; removing a partition merges the floor regions; undo restores all three finishes; saved reload and top-down floor inspection succeed. Road preview verifies the same room geometry and materials through the production exporter.

![Partitioned rooms and floor materials in the road preview](screenshots/interior-wall-road.png)

## Current scope

This first drawing slice creates straight horizontal/vertical partitions across one existing rectangular room per stroke. It automatically closes the two resulting rooms; short dangling wall stubs, multi-segment L-shaped strokes, diagonal walls, arbitrary polygon rooms and wall dragging/resizing are further work. Repeat strokes in the new rooms for T plans. Removing walls only merges rectangular unions. Rooms retain the current uniform storey thickness and height rules.

The tool operates on hollow-room storeys, not solid legacy block levels. Large-plan performance, a complete trained road-generation session and external 3D-editor import remain manually unverified.
