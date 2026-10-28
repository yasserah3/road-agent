# Step 8: foundations, decks and fences

The **Site** toolbar tool opens a dedicated panel in Dynamic creation. It adds foundation height and finish, editable rectangular deck outlines that merge, deck supports and perimeter fences, and independent orthogonal fence runs. These features belong to the building, save with it, participate in undo/redo and travel through reusable-object updates and textured GLB export.

## Use it

1. Draw the ground-floor room or open an existing building. Click **Site**.
2. Set **Foundation height** and choose a finish. Every storey rises together. Set the height to zero to remove the foundation.
3. Choose **Add deck on side**, enter a depth, and click **Add deck outline**. Select an outline to change its name, width, length or centre position. Touching and overlapping outlines become one surface; the building clips away deck area inside its ground footprint.
4. Use **Deck above floor** for a relative vertical offset, **Deck thickness**, **Deck finish** and **Show deck supports**. Settings apply to all outlines. Deck underside must stay above the building's ground datum; raise a deck or reduce its thickness if an edit would bury it.
5. Enable **Fence deck perimeter**. Set fence height, maximum post spacing, finish, entry side and clear entry width. Fencing follows exposed edges, excludes building contact edges and internal deck seams, and leaves one entry on the longest eligible edge. Choose None or width zero for no entrance gap.
6. Expand **Independent fence runs**. Leave points blank for a default L-shaped run outside the building and deck bounds, then click **Add fence run**. Alternatively enter one X, Z pair per line. Edit the points, height, ground-relative elevation, finish, spacing and optional Close loop, then **Apply fence changes**. Do not repeat the first point when closing a loop.
7. **Use as object / Update object** or **Preview in road scene** includes the full site. Editor storey isolation does not remove site features from exports. The GLB download remains in the main 3D panel.

Numeric site fields commit when changed and focus leaves the field; independent fence drafts commit with Apply fence changes. Click a site surface or fence in the viewport to reopen its controls.

![Foundation, wraparound deck, deck fence and independent L fence](screenshots/dynamic-creation-step8.png)

## Data and geometry contracts

- An optional `site` record extends schema 2. Existing files without site data keep their original canonical shape and geometry; no migration is required. Decks and fence runs have globally unique semantic IDs. Generated tiles, supports, posts and rails are derived geometry rather than saved topology.
- Foundation height offsets every storey's finished floor elevation, drawing plane and opening placement. Foundation solids cover the union of ground-floor room footprints, from the old ground/slab datum to the raised slab underside. Room IDs, wall/opening references and storey heights remain intact.
- A deck uses the foundation-raised ground floor plus its relative elevation. Rectangular coverage is unioned, clipped against the building and tiled without overlapping deck volume. Raised decks have optional visual supports to the ground datum, with perimeter stations at most 2 m apart.
- Deck fence boundaries split at building contact transitions before removing wall-adjacent edges. This handles the partial-room footprint and concave plan cases without omitting exposed fence sections. One entrance gap is measured clear between the two end posts.
- Fence segments are axis-aligned, 0.3–200 m long. Posts divide each segment into bays no longer than the requested spacing; two rails fit between posts. Connected ends and closed-loop corners share one post. Runs at the same base elevation cannot overlap or cross away from shared endpoints. When different-height runs share an endpoint, one post reaches the higher run; the first generated run owns its finish and derived ID.
- Independent fence base is relative to the ground datum, so raising the building does not lift its lot fence. Deck railings follow the deck surface. Foundation/deck/fence finishes use the original catalog and physical UV density; unavailable material references remain saved with neutral fallback.
- Source publication keeps the building footprint's horizontal pivot. Adding an asymmetric deck or fence changes object extents without recentering the rooms. Existing Step 6 spacing snapshots keep placement centres stable during updates. Larger site geometry can overlap roads or adjacent copies; reflow or placement edits remain explicit.
- Undo restores the entire site, including removal of site data when undoing its first addition. Invalid edits reject before publication. Floor changes that would invalidate the site are blocked; remove or adjust dependent site features first.

## Verification

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -p '*_test.py'
node --test tests/building-model.test.mjs tests/room-model.test.mjs tests/opening-model.test.mjs tests/style-model.test.mjs tests/scene-buildings.test.mjs tests/plan-model.test.mjs tests/site-model.test.mjs
```

126 distinct checks pass: 73 Python and 53 JavaScript cases. Python discovery reports 77 because four baseline cases are also collected through their imported class. New checks cover foundation/storey elevations and identity preservation, deck union/clipping/volume, supports, clear entry gaps, shared/tall corner posts, overlap rejection, fence paths, atomic invalid edits, undo, schema round-trip, duplicate IDs, browser/Python geometry and UV parity, textured export, source pivot preservation and stable road-preview placement refresh. The existing upstream HTTPX adapter warning remains.

Browser verification in an isolated workspace: set 0.8 m foundation height; create front and right outlines and resize into a wraparound deck; enable perimeter fencing and an entrance; add and restyle an L-shaped independent fence; undo/redo; reload the saved design; publish into the main road viewer.

![Site features are included in road-scene export](screenshots/dynamic-creation-step8-road.png)

## Scope and remaining work

This slice uses horizontal rectangular deck unions and cardinal fence paths. Deck height/finish/fencing are shared across all outlines; multiple independently elevated decks, sloped terrain conformance, free polygon drawing, diagonal fences, mesh asset imports for fences, stairs and gates are further work. The entry is a gap, not a stair or gate model. Supports and foundations are visual geometry, not structural calculations.

Limits: 32 deck outlines, 32 independent fence runs, 32 points per run, 200 m deck width/length, 10 m foundation lift and 20,000 generated site pieces. These bounds are validation limits, not a performance guarantee. Existing room/storey and material costs still apply. A full trained road-generation session and external 3D-editor import remain manually unverified.
