# Layout real-geometry array failure

## Reproduction and cause

The exact `RangeError: Invalid typed array length: 176118` was reproduced through **Layout → Import geometry → Real geometry → Create real-geometry surface → Add to scene**, without the user's original model.

The reproduction is a valid GLB containing 29,353 interleaved position records, with a 24-byte stride and a 12-byte position in each record. The final record omits its unused trailing bytes. The Khronos glTF Validator reported **0 errors and 0 warnings** for that file.

The [glTF byte-span rule](https://github.com/KhronosGroup/glTF/blob/main/specification/2.0/Specification.adoc#data-alignment) requires only:

```text
offset + (count - 1) × stride + element size
0      + 29,352      × 24     + 12           = 704,460 bytes
```

The bundled Three.js loader allocated a complete last stride:

```text
new Float32Array(bufferView, 0, 29,353 × 24 / 4)
                             = 176,118 floats = 704,472 bytes
```

That asks for 12 bytes beyond the isolated buffer view and throws at `GLTFLoader.js:3188`. The failure depends on storage layout, not on the model reaching a polygon limit.

A second fixture with an index accessor claiming 176,118 entries but containing fewer entries produced the same message at the non-interleaved loader path. A screenshot alone cannot distinguish these cases, so both paths are covered by the fix.

## Changes

- The application-owned `ui/gltf-loader.js` registers a supported Three.js buffer-view plugin. It checks actual accessor byte spans, then supplies unused trailing stride padding in memory when needed. It never changes source files, invents vertex values, or reduces triangle counts. All six application GLTF loading paths use it, including Layout previews, current 3D scenes and saved imported scenes. Third-party vendor code is unchanged.
- Real-geometry preparation and surface creation validate view/accessor bounds before reporting success. Malformed files get accessor-specific required/available byte counts rather than a late typed-array exception.
- Adding an old saved surface to a saved scene validates it before changing scene contents or revision.
- The native GLB reader checks chunk headers and lengths and locates the actual BIN chunk rather than assuming the chunk following JSON contains geometry. Unknown exporter chunks are skipped. Uploaded originals remain unchanged.

## Validation

```sh
node --test tests/*.test.mjs
PYTHONPATH=tests .venv/bin/python -m unittest gltf_buffers_test layout_bake_test imported_scene_api_test imported_scene_rework_test imported_building_setup_api_test
```

Results: **132 JavaScript tests and 56 Python tests passed**. The loader tests exercise the actual bundled Three.js loader, including all vertex/index counts and the last vertex, not a substitute implementation. The environment's Node 24 supplies the test import-map resolution hook.

Browser checks used Chromium and a disposable workspace:

- The valid short-stride model that previously threw `176118` now previews and adds to the current scene.
- Its saved surface also adds to a saved imported scene and reopens in 3D.
- An old malformed surface reports its invalid accessor and does not enter the current scene. API tests verify that invalid surfaces cannot change a saved scene either.
- A textured model with **2,000,010 triangles**, two meshes and a 56,066,316-byte GLB completed import, surface creation, preview and Add to scene in **41.4 seconds**. Every triangle was retained, existing scene surfaces remained, and there were no uncaught browser errors. This is a synthetic cloud-machine measurement, not a timing guarantee for other models or hardware.

Restart the Python server to load the import-validation changes and hard-refresh the browser to load the new client loader. A valid saved interleaved surface can be retried without reimporting it. The user's original file has not been tested.
