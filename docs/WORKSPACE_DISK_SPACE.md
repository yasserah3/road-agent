# Disk space while adding imported objects to a scene

A source upload and the assembled scene are separate files. Having 6 GB free does
not establish how much an assembly write needs. The app now reports available
space and the exact size needed for a GLB write, including a small temporary-file
reserve, before opening the output file.

The previous object extraction retained every mesh, accessor, image and binary
buffer from its source, even when it displayed only one building. Scene assembly
also copied all binary data from each distinct source path. Material-derived or
individually saved sources could therefore repeat substantial unused city data.

Object previews and scene assembly now keep only resources used by the selected
objects. Shared resources remain shared within each source. Buffer views are
copied intact, preserving interleaved geometry, textures, sparse accessors and
material settings. Unknown resource-index extensions retain the original data
instead of guessing how to remap them. Original source files remain unchanged.

GLB writes now use a temporary file and atomic replacement. A failed write removes
its temporary file and preserves a previously saved output. Incomplete generated
scene/local-preview caches from earlier versions are rebuilt from saved sources.
Existing stale scene-cache pruning also runs before assembly, allowing old derived
files to release space before the next write. This does not remove source imports
or saved object records.

In a test using two distinct 167 MB source files, selecting only their small
landmark objects produced a 3.8 KB scene instead of carrying approximately 334 MB
of source binary. The excluded data was a large terrain; object transforms were
unchanged. Files whose resources are all needed retain those resources.

Disk allocation failures return HTTP 507 with practical details. The error handler
does not attempt to write another error report to the same full drive.

After updating and restarting, reopen the saved imported scene before uploading
the model again. If assembly still cannot fit, the new error shows the needed and
available space. A workspace can be moved intact to another drive while the server
is stopped. Set `RTA_WORKSPACE`, or put the new workspace folder's full path into
`workspace.txt` beside `server.py`, then restart the server.

Regression checks cover two-source assembly, used PBR resources, unchanged world
transforms, accepting writes that fit in 6 GB, rejecting writes that do not fit,
atomic-write failure, cache recovery, and HTTP 507 behavior:

```sh
PYTHONPATH=tests .venv/bin/python -m unittest storage_and_subset_test imported_scene_rework_test imported_scene_api_test imported_building_setup_api_test floor_views_api_test studio_updates_test gltf_buffers_test model_uploads_test
```
