# Interior stairs

Select the lower of two adjacent hollow room floors, then choose **Architecture → Stairs**. Stairs always opens its inspector. With only one room floor, use **Create floor above** there to duplicate the current storey and enable placement; it does not add a floor until clicked. Selecting Stairs on the top room floor automatically selects the room floor immediately below. The inspector names both connected floors. Stairs connect the source floor to the next room floor; their rise follows the lower floor height automatically.

Choose **Straight**, **L-shaped** or **U-shaped**. The inspector controls width, total flight run, step count, landing size, U-flight gap, direction, left/right turn, start X/Z, name and finish material. Total run combines both flights for L/U stairs and excludes the intermediate landing. Landing size also reserves clear space at the entry and exit; it must be at least the stair width. Riser and tread dimensions are displayed from the actual geometry.

Click the floor to place the configured stairs, or drag from their starting point to set the first flight direction and length. For L/U stairs the drag sets half the combined flight run. Direction uses quarter turns. Click existing treads to select them, drag to move them, or edit their start coordinates. Use **Place another** for additional stairs and **Delete** to remove the selected connection.

**Top / Free** switches the camera while editing. Free view supports orbiting in empty space. Finish editing to restore the previous view. Show all storeys to inspect the connection through the upper floor. Each level in the left library has a **Hide / Show** button. The viewport toolbar also has **Hide floor slabs / Show floor slabs**, which hides slabs while retaining walls and stairs. These controls affect only the editor and leave saved geometry and exports intact. Stair placement continues on the source floor plane when its slab is hidden.

The upper slab opens automatically over the flights and landing. Moving or changing the stairs reshapes this opening; deleting them restores the floor. Room floor finishes remain independent. Stair treads and landings are real solid geometry and retain their selected finish in building GLB exports and reusable road objects. Republish the object to update existing road placements.

Placement requires clear indoor floor space on both levels, including the reserved entry and exit. Walls, columns, outdoor balcony regions and other stair connections can prevent placement. Invalid edits leave the saved model unchanged. Existing floor and architecture edits also validate stair clearance.

Save/reload and whole-building undo/redo preserve connections. Storey duplication gives copied stairs new IDs; each connection targets its immediately following room floor. Version 2 gains an optional storey `stairs` list, so older designs remain valid. The stair ID and source storey own the connection; no detached manual floor-hole record is needed.

This version supports up to 32 connections per source storey. Flights are orthogonal, with solid steps and intermediate landings. Winders and freely angled flights and shaped undersides are future work. Connections span one adjacent floor at a time.

## Validation

239 distinct automated checks pass: 120 Python and 119 JavaScript. Python discovery reports 124 because four inherited baseline checks run twice.

New checks cover all three types, four directions, both turn directions, odd step counts, exact rise, non-overlapping pieces, floor opening area and restoration, room finishes, atomic invalid edits, clearance, columns, duplication IDs, undo/redo, strict persisted dimensions, JavaScript/Python geometry parity, API save/reload, exported materials and road refresh with stable placements and pivots.

Browser checks verified that launching from the top floor selects the adjacent lower connection and opens the inspector in the existing project, plus all three types, live dimensions and materials, click placement, drag placement and movement, Top/Free camera switching, upper-floor openings, deletion restoring the slab, save/reload and undo/redo. Road export and source refresh are covered by the API tests.

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -p '*_test.py'
Get-ChildItem tests -Filter '*.test.mjs' | ForEach-Object { node $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }
```

![L-shaped stairs](screenshots/stairs-l-shaped.png)
![U-shaped stairs](screenshots/stairs-u-shaped.png)
![Automatic upper-floor opening](screenshots/stairs-floor-opening.png)

![Launching Stairs from the upper floor](screenshots/stairs-upper-floor-launch.png)

Additional browser regression: opening Stairs on a one-storey building displays the missing-floor explanation; Create floor above creates the adjacent room floor and enables placement. A real staircase was placed with slabs hidden. Independent storey Hide/Show and slab Hide/Show were exercised without browser errors.

Selection-state correction: the Stairs toolbar button now reflects the open inspector independently of placement availability. Select/move is cleared while that inspector is open, the missing-floor requirement appears at the top, and Escape/tool changes close the pending inspector. Browser testing used an isolated copy of the current four-room plan: one-floor launch selected Stairs, Create floor above enabled drawing, and blocked canvas positions reported clearance errors while retaining the tool.

Placement feedback: **Draw on floor** starts canvas placement; **Place at X/Z** immediately commits the configured new staircase using Start X/Z and validates both floors. Errors and success appear at the top of the inspector. A real-plan browser check placed and persisted a Straight staircase at X -7.5, Z -2 with 20 steps and a 3.6 m rise. Successful coordinate placement isolates the source level and unhides it to expose the stairs.

Railings are now available in the stair inspector; see [Stair railings](STAIR_RAILINGS.md) for styles, heights, materials and current limits.

The Spiral type is now available; see [Spiral stairs](SPIRAL_STAIRS.md) for radius, width, step count, centre placement and opening behavior.
