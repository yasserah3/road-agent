# Building search and filters in HTML exports

Refresh the main app to load the updated exporter, build/update the 3D scene,
and export a new HTML file. Existing standalone files keep their embedded code
and do not update automatically.

In the new viewer, open **Buildings** in the top toolbar:

1. Search by display name or copy ID. Searches ignore case, normalize Unicode
   forms, and match all entered words. Give copies meaningful names through the
   main app's Building properties editor when several use the same model.
2. Choose **Category** and/or **Status**. The choices come from exported building
   properties. Both filters combine with the search. **Not set** selects objects
   without a value; **All categories/statuses** removes that filter.
3. Matching buildings remain visible; other selectable placed objects are
   hidden. Roads, ground and other untagged scene geometry remain visible.
4. Click a result to select its entire geometry, show its emissive blue
   highlight and information panel, and frame it in the camera. This switches
   Free camera back to orbit. Focus respects the navigation ground clearance
   and maximum orbit distance; extremely large objects may exceed that view.
5. **Clear filters** restores all initially searchable objects and clears
   selection. Closing the search panel or pressing Escape leaves the filters
   active. The Buildings button shows the matching count while filters apply.

Results show name, category, status and copy ID. They are sorted naturally by
name/copy and paged 50 at a time. The directory is indexed once, and typing is
debounced; filtering adds no render loop, lighting or post-processing pass.
On narrow screens, search and information/lighting panels take turns. Empty
results and exports without selectable metadata show explanatory messages.

Source metadata is explicit: this directory includes tagged imported scene
objects as well as Dynamic creation buildings. It does not infer buildings from
road mesh names or shapes. Filtering is temporary viewer state and does not
modify the original project, placements, geometry, materials or properties.
Previously baked shadows/illumination remain part of the exported bake when
buildings are hidden; filtering does not calculate a new lighting bake.

## Extension API

The offline viewer exposes `window.roadViewer.search`:

```js
roadViewer.search.setQuery({query: 'Garden Villa', category: 'Villa', status: 'Available'});
roadViewer.search.listMatches();
roadViewer.search.state;
roadViewer.search.clear();
```

Category/status values must exist in the scene; null removes one filter. Names
and custom property content are rendered as plain text. No network request is
needed by search, filtering or camera focus after the HTML opens.

## Verification

```powershell
node --test tests/web-search.test.mjs tests/building-properties.test.mjs tests/web-selection.test.mjs tests/web-export.test.mjs tests/web-navigation.test.mjs
```

Eight new search tests cover normalized/combined search, missing/literal facet
values, multi-part visibility and selection clearing, camera framing, a 5001-item
directory with bounded DOM and pagination, debounced input/plain text/narrow
panels, empty metadata, and embedding the search module in portable HTML. The
27 existing properties/selection/export/navigation checks also pass.

Browser verification used a six-villa exported fixture with illustrative names,
two categories and three statuses. Combined category/status selected two copies;
adding a name query selected one; choosing it framed and highlighted that copy
and displayed its information/image. No-results cleared an excluded selection;
Clear filters restored all six. Choosing a result from Free camera returned to
orbit and selected the correct copy. Screenshot evidence is saved in the ignored
development workspace. Source project/user scene data was unchanged. Narrow
panel behavior and large-result pagination have automated coverage; broader
mobile-device and very large real-city browser testing remain outside this check.
