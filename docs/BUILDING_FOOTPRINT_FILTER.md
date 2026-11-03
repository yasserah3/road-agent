# Street-map building detection

Layout reads building fills from the coordinate area's street/buildings map; it
does not identify buildings in satellite photographs. In the new map style,
desert `(247,243,230)` fell inside the six-channel-level tolerance of cream
buildings `(250,245,235)`. That made connected empty land become huge building
rectangles and hence stretched layout objects.

The detector now compares eligible building pixels against competing land colours
using squared RGB distance. A pixel must be strictly closer to a building fill
than a land fill, and still pass the existing per-channel tolerance. Ambiguous
ties remain unclassified. The rule applies at every image position and size;
there is no desert-region coordinate mask or maximum building-area cutoff.
Both footprint generation and the road-under-buildings repair use this rule.
Large cream warehouses and tolerated grey building colours are retained.

## Existing areas

Restart the application with the updated source and reopen the coordinate area.
Version-2 building caches regenerate from the saved map/alpha files; no map
download is needed. Changing the building palette also invalidates the cache.
Press **Create layout from dataset** again to replace an existing generated
layout with the corrected footprints, then regenerate the 3D scene. Existing
saved placements are not silently deleted.

## Other map palettes

Default fills support the existing classic/new street-map styles. No RGB-only
detector can distinguish a building from land when a provider draws both with
the same colour. Satellite imagery, arbitrary providers and heavily recoloured
or compressed images cannot be guaranteed accurate by this fix. Prefer a
dedicated buildings map or configure the source palette in
`workspace/coords/palette.json`, for example:

```json
{
  "buildings": {
    "new": [[233, 234, 239], [250, 245, 235]],
    "new_names": ["grey", "cream"],
    "new_backgrounds": [[255, 255, 255], [255, 247, 247], [247, 243, 230]],
    "tol": 6,
    "min_m2": 8
  }
}
```

`classic_backgrounds` configures the classic style. An explicit empty list
disables competing land colours for that style. New background colours can be
added without changing detector code. This does not infer missing buildings or
provide satellite segmentation; reliable support for arbitrary imagery would
require another source of building evidence, such as vector footprints.

## Verification

Run `.venv\Scripts\python.exe tests/footprint_detection_test.py`.
Nine tests cover neighbouring desert colours, supported building tolerances,
multiple image dimensions and metres-per-pixel values, large cream buildings,
classic maps, custom fills/backgrounds, ambiguous ties, road repair, cache
migration and palette changes. Tests use disposable images/workspaces and make
no network requests. The supplied screenshots established the colour collision;
the original full-resolution coordinate dataset was not available for testing.
