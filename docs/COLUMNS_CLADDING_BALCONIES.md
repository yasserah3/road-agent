# Columns, cladding and balconies

Choose a hollow-room floor, then **Dynamic creation → Architecture**. The same controls are under **Columns, cladding & balconies** in Properties.

1. Set **Selected addition** to **New addition** and choose its type.
2. Enter its dimensions and material, then **Add to selected floor**.
3. Select an existing addition from the list or click its visible geometry. Change its values and use **Apply changes**. **Delete addition** removes it; Undo restores it.

Interior columns use X/Z coordinates in the existing floor plan. Width and depth define a rectangular column base; blank height follows the storey height. The entire base must fit inside one clear room. Exterior columns attach to an outside wall, project from its exterior face, and use **Wall offset** to locate their centre along that directed wall.

Cladding adds a separate physical exterior layer with its own width, height, thickness and finish. Its offset starts at the beginning of the chosen wall. Window and door holes automatically cut the layer; adding or moving openings updates the cladding. Wall finish assignments remain independent.

Balconies belong to the selected floor and attach to an exterior wall. Offset locates the start of their width; projection extends outward. The slab top aligns with that floor's finished elevation, including foundations. Slab thickness, slab material, optional railing, railing height and railing material are editable. The railing covers the three open sides; its wall side stays open. Add an access door separately with the existing Door tool.

All additions save with the building, participate in whole-design Undo/Redo, duplicate with their storey, and appear in reusable object publication, source updates, road previews and GLB export. Duplication gives additions and their wall hosts independent identities. Publishing a balcony or exterior column preserves the original building pivot so existing road placements do not shift sideways. Existing designs without additions retain their prior JSON representation.

Interior columns outside clear floors, blocked openings, invalid hosts, overlapping columns/slabs, outside additions that intersect another building wing, and invalid dimensions reject before mutation. A room topology edit preserves the world interval of safe hosted additions. If a cut would divide an addition or make its host an interior shared wall, move/remove the addition first. Room deletion and resizing cannot strand additions silently.

This version uses rectangular vertical columns, axis-aligned wall cladding and rectangular balcony slabs with post/rail guards. Column profiles, round pillars, curved balconies, decorative rail assets, interior cladding layers and viewport dragging of additions are further work. Additions are placed and adjusted with Properties. There is a limit of 128 additions per storey.

## Validation

177 distinct automated checks pass: 97 Python and 80 JavaScript. Python discovery reports 101 because four inherited baseline checks are discovered twice. New checks cover all exterior wall directions, material faces, floor elevation, cladding holes, invalid placements, duplication, identity/history, safe topology rehosting, opening collisions, browser/Python geometry parity, save/reload, GLB materials, stable source pivots and road refresh.

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -p '*_test.py'
Get-ChildItem tests -Filter '*.test.mjs' | ForEach-Object { node $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }
```

Browser verified adding all four types through the Architecture panel, applying balcony depth, choosing independent materials, saved reload and the resulting geometry on a two-storey building.

![Architecture additions and balcony properties](screenshots/columns-cladding-balconies.png)
