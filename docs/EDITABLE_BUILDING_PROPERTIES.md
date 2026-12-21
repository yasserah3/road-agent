# Editable building properties

In **Generate → Objects**, press **Building properties** on an imported object or
a published Dynamic creation building. Package slots offer the same button.
Set the display name, description, image, category, status and custom label/value
fields, then press **Save properties**. These are shared defaults for copies of
that source object. They survive updating the object from Dynamic creation.
The display name does not rename the underlying source design or imported file.

To customize an individual copy, select its placement, press **Select / turn
single objects**, and click one copy on the map. Press **Edit properties** for
that copy. Its values are independent of other copies. **Use shared properties**
removes that override. Multiple selections remain supported for rotation;
property editing requires one selected copy. Manual, curved, package, automatic
and dataset-layout placements use the same copy identifiers as rotation.

After saving, use **Update view** in 3D (or regenerate the scene), then **Export
web scene**. Previously exported HTML files do not update automatically. Clicking
a building in the new HTML shows its image, description, category, status and
custom fields, followed by the existing size, position and source information.
Selection retains the geometry-shaped emissive blue highlight.

## Storage and portability

- Source defaults live in the reusable object's `meta.json` as `properties`.
- Per-copy full overrides live in saved scatter placements under
  `copy_properties`, keyed by existing copy IDs. Resetting restores inheritance.
  A customized copy does not inherit later shared-property edits until reset.
- Images accept JPEG, PNG or WebP up to 5 MB and 25 megapixels. The server
  normalizes orientation, removes source metadata, composites transparency on
  white and saves a JPEG up to 1024 pixels per side. Content hashes deduplicate
  normalized images in `workspace/property-images`. Cancelled or replaced image
  assets are retained; this change does not garbage-collect workspace assets.
- GLB node metadata carries validated properties and an image ID, not a local
  filesystem path or an arbitrary image URL. HTML export embeds each referenced
  image once, with copies referring to that embedded asset. A missing image fails
  export explicitly, so the user can choose it again.
- Exported information is plain text, including custom labels/values. HTML and
  scripts entered in fields are displayed literally. Only uploaded normalized
  raster images can be shown; external image URLs and SVG are not accepted.
- Limits: name 160 characters, description 4000, category/status 100 each, up to
  30 custom fields, labels 100 and values 2000 characters each.
- Source-property edits affect authoritative model cache signatures. The object
  metadata version is bumped so existing cached GLBs regenerate on the next
  build. No property edit changes geometry or placement spacing.

## Verification

```powershell
.venv\Scripts\python.exe tests/building_properties_api_test.py
.venv\Scripts\python.exe tests/building_api_test.py
node tests/building-properties.test.mjs
node --test tests/web-selection.test.mjs tests/web-export.test.mjs tests/web-navigation.test.mjs
```

The new API suite has four property-specific tests plus four inherited baseline
tests. It checks shared-property persistence and source republishing, model-cache
invalidation, per-copy save/reload/export/reset, schema limits and image
normalization/deduplication/errors. Five JavaScript tests check plain text,
independent snapshots, one image asset for multiple copies, missing-asset errors,
and panel rendering/clearing. All 34 existing building API checks and 22 existing
selection/export/navigation checks also pass.

Browser verification used a disposable workspace: the shared-property form saved
a description, image, category, status and Bedrooms field; the production road
preview/export flow produced six copies in a 3.8 MB standalone HTML with one
embedded property image and no localhost references. Clicking a villa displayed
the saved properties and blue highlight. The individual-copy backend/GLB/reset
flow was verified automatically; the final individual-copy browser selection
check was interrupted by an unavailable browser-control session. User workspace
data was not modified during feature testing.


## Reusable object classification

Object properties support a workspace-level classification library shared by buildings and imported scene objects. The default library includes building, infrastructure, street-furniture and vegetation types such as Hospital, Coffee Shop, Landmark, Road, Bridge, Street Lamp and Palm.

Each object can store a category and type ID, display name/icon/colour snapshot, tags, importance, public-access flag and typed values. Type definitions can declare text, number, yes/no and dropdown fields. Use the object's **Add custom type** control to add a category/type and its field definitions; the library is stored in the workspace at `object-types.json`, independently of individual object metadata. Existing free-form custom fields remain supported.

The exported HTML selection panel carries the classification metadata with the object, so it remains available when the export is opened offline.
