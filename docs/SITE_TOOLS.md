# Site tools: parks and gardens, parking lots

Two drawing tools put whole site features on the map. Each becomes an ordinary placement, so it
is built in 3D, set on the ground or roof below it, and goes out with the GLB and web exports like
any other.

## Park or garden (Generate tab, Foliage)

Choose a style, the plants and the density, press **Draw park or garden**, and click the outline
on the map point by point.

- **Finishing.** Click the first point, double-click, or press Enter. Backspace takes the last
  point back, and Esc stops.
- **Styles.**
  - **Park:** natural. A loop path inside the edge and a gently curved path across. Trees along
    the edge with a few gaps. Groves of trees in the open, set apart so lawns open between them.
    Shrubs in clumps along the paths.
  - **Garden:** formal. Two straight axes crossing at the middle and a walk round inside the edge.
    An avenue of trees at even spacing along the edge, and hedges lining the axes. Shrub beds in
    the four quarters, each with a tree in its middle. Everything is square to the plan.
  - **Woodland:** dense. One winding path, trees close together everywhere else, and shrubs
    along the edge.
- **Plants.** All your plants are mixed by default: the taller half along the edge and in the
  groves, the shorter half by the paths and in the beds. You can also choose one plant or a plant
  package.
- **Density.** Fewer plants and wider lawns to the left; more plants and fuller groves to the right.
- **The ground.** The lawn, the paths (2.5 m), the beds and a low stone edge become one ground
  object, made on the server to the outline (`POST /api/site-assets/park`).
- **The placement.** The ground and the plants are one placement on the map (`park` in the
  placement, its items as laid). The map shows its outline in green, its paths, its beds and its
  plants.
- **Changing it.** When a park is selected, its panel offers:
  - **New layout:** new spots for the plants, with the same outline and paths.
  - **Use the settings above:** lays it out again with the style, plants and density now set.

The layout is in `ui/site-layouts.js` (`parkPlan`, `parkLayout`). It uses pure functions and a
seeded random generator, so the same seed gives the same park. Plants stay inside the outline, off
the paths and clear of each other.

## Parking lot (Generate tab, Assets; 3D tab, Assets)

Press **Draw parking lot** and drag a rectangle, either on the Generate map or on the ground in the
3D view.

- **What it makes.** The server makes a parking lot object to the rectangle
  (`POST /api/site-assets/parking`, `app/site_assets.py`):
  - Bays are 2.5 × 5.0 m, in rows along the lot's long side, back to back across 6.0 m drive
    aisles.
  - The lines are painted, and there is a planted island at each row end and every ten bays.
  - A low kerb runs round the lot, open where the aisles meet the ends, so they are the way in and
    out.
- **Placing it.** It is placed as one copy and can be moved and turned from its handle like any
  placement. The map draws its bays and islands.
- **Size.** It needs at least 8 × 8 m. A lot too narrow for bays is a drive area.
- **The road.** A drawn site object stays in the 3D build even where it touches the road.
  Placements otherwise skip copies on the road.
- **From the 3D tab.** The rectangle drawn on the ground becomes the same placement on the
  Generate map, and the view is built again. This works on a generated road scene, and on an
  imported scene shown as the map for placing (Generate tab, Imported 3D scene).

## Checks

- `tests/site_assets_test.py` covers:
  - the parking plan: rows beside aisles, a tall lot turned, too narrow to have bays;
  - the parking and park objects made to size;
  - a park placement kept and laid as drawn.
- `tests/site-layouts.test.mjs` covers:
  - every style: inside the outline, off the paths, not overlapping;
  - the same seed giving the same layout;
  - density adding plants;
  - the garden's formal plan and beds;
  - one plant only;
  - the map's parking plan matching the server's.
