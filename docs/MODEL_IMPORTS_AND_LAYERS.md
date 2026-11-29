# Model imports and scene layers

GLB, FBX and OBJ uploads in **3D → Import objects** and **Layout → Import geometry**
now use 8 MB chunks written to the workspace. Material library imports use the
same uploader. Files are checked for completeness before a loader sees them;
these paths no longer depend on the operating system's multipart temporary files.
The original imported source remains in its import folder.

The former fixed 256 MB model limit is replaced by a **32 GB default** (an upload is also refused when the disk lacks room for it), configurable
with `RTA_MAX_IMPORT_MB`. Layout real geometry accepts **10 million triangles** by
default, configurable with `RTA_MAX_IMPORT_TRIANGLES`. The Layout dialog displays
the server's current limits. Parallax baking retains its separate three-million-
triangle processing limit. Material imports accept 128 maps, up to 64 MB each;
their total upload limit uses `RTA_MAX_IMPORT_MB`. Image decode remains bounded to
64 megapixels per source, and atlases retain their 4096-pixel dimension limit.

FBX requires Blender. Conversion runs in the background with an elapsed-time
display in 3D; Layout already polls its generation job. Health requests and other
UI operations remain available. Python errors in Blender now produce a failure
exit code. Conversion uses a temporary GLB and publishes it only after success
and a complete-file header check. `conversion.log` remains beside the source.
`RTA_FBX_TIMEOUT_S` controls the conversion timeout (default 1800 seconds).
If a GLB is truncated, the error includes its declared and received byte counts;
incomplete geometry is never silently accepted or trimmed.

New imported scenes keep authoring coordinates rather than subtracting the first
file's bounding-box centre. FBX unit/up-axis conversion uses Blender; GLB node
matrices and shared meshes remain intact. Layout real geometry preserves its
original position and orientation by default, with an explicit option to centre
it instead. The placement fields then provide an additional offset, starting at
zero. Existing scenes with a stored floating origin retain that origin; a
source-preserving Layout added to one receives the same translation as the scene.
Previously saved centred surfaces are not migrated or moved automatically.

**3D → Scene layers…** opens a movable, resizable window with name search, type
filters, visibility toggles, framing and an inspector for the selected object.
The inspector retains transforms, materials, building properties, floors/roof and
delete controls. Rows are paginated in groups of 100. Object visibility is saved
and controls inclusion in GLB/HTML exports. Reviewed scene imports apply all
groups in one request instead of sending the full grouping list for each object.

## Verification

- 272 MB valid GLB imported through chunk uploads and Layout preparation.
- 56-map UDIM material created through chunk uploads.
- 120-object bulk import compared against original GLB world matrices.
- Interrupted-upload offsets, incomplete uploads, configurable limits,
  malformed GLB diagnostics, background-job responsiveness, and duplicate apply
  rejection covered by regression tests.
- Existing Layout bake, source centring (explicit option), native imports,
  material editing and GLB buffer tests remain covered.
- Chromium: 572-building explorer verified for paging, search, editing, and saved
  visibility; full file-upload → background review → bulk apply flow also passed
  with no page errors.

A genuine Blender-exported FBX containing a two-million-triangle terrain and two
asymmetric, transformed landmarks (50.3 MB FBX) was exercised over local HTTP:

| Stage | Measured time |
| --- | ---: |
| FBX upload into 3D | 0.29 s |
| FBX conversion and 3D review preparation | 11.03 s |
| Bulk apply | 0.10 s |
| FBX upload into Layout | 0.21 s |
| Layout FBX conversion and geometry preparation | 7.85 s |
| Create source-preserving Layout surface | 0.06 s |

The longest concurrent health request during conversion was 0.07 s. World
transforms and bounds matched an independent Blender GLB export within 0.00002 m;
both landmark orientations were retained. These are local measurements for a
generated scene without external image textures, not a timing guarantee for
other hardware, FBX files, materials, texture sizes or network connections.

Run automated regressions from the repository root:

```sh
PYTHONPATH=tests .venv/bin/python -m unittest model_uploads_test layout_bake_test imported_scene_api_test imported_scene_rework_test studio_updates_test gltf_buffers_test
node --test tests/*.test.mjs
```


## Datasmith: Unreal's disk space and memory

Unreal converts a Datasmith scene in a folder of its own beside the import, inside the Road Agent
workspace (or in `RTA_UNREAL_WORK` when set), and its mesh cache (DerivedDataCache, Zen) is kept
there too, not in `%LOCALAPPDATA%` on drive C:. The folder is removed after each import.

- **Before Unreal starts:** the import checks that drive has room: about four times the scene's
  size, and at least 20 GB. If not, it stops at once and says how much is free and how much is
  needed.
- **When Unreal fails:** the error names the cause from Unreal's log: disk full (with the drive),
  out of memory (with how much it used; a full C: also stops Windows from growing its paging file),
  or a missing GLTFExporter plugin.
