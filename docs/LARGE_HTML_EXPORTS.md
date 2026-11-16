# Large HTML export: Invalid string length

The export button previously compressed mesh buffers, then called
`JSON.stringify(state)` and interpolated the result into one HTML string. V8's
single-string limit is about 512 million characters. Scene images, floor assets
and metadata can exceed that limit even when mesh compression succeeds. The
exception occurred before the download link was created.

The export button now uses `buildWebHTMLBlob`. Scene data is serialized as bounded
JSON records, compressed through a gzip stream, and embedded in small payload
script blocks. Large repeated image/data strings use references to the first
copy. The HTML Blob is assembled from pieces and passed directly to the download
helper; it is never flattened to a giant string to measure or download it.
The editor pauses viewport redraws during export so progress updates do not
compete with rendering the full city. Rendering resumes after success or failure.

The standalone viewer reconstructs records incrementally before loading Three.js.
Geometry, materials, images, floor plans and metadata retain their existing
representation after decoding. Mesh quantization is unchanged. No additional
geometry simplification or image downsampling is introduced by this fix.
Legacy exports containing plain JSON still open.

The `road-scene` header retains `format: road-agent-web` and version 1. A
`storage` descriptor identifies `gzip-json-records-v1` and its payload-part count.
Payload scripts are stored before the viewer runs. HTML project linking reads
this format and keeps it when writing updated files. Payload contents participate
in the project fingerprint, and stale blocks are removed from saved templates.

Verification includes:

- A generated 456-building fixture with 456 repeated valid PNG assets, equivalent
  to 1,077,849,936 characters of image URLs alone in plain JSON. The old serializer
  reproduced `Invalid string length`. The fixed file was approximately 3.5 MB;
  repeated images are stored once. This demonstrates the limit fix, not an export
  size prediction for other scenes.
- Chromium downloaded the file and opened all 456 buildings with external HTTP
  requests blocked and no page errors.
- The actual Export web scene handler completed mesh compression and downloaded
  a two-million-triangle scene with the floors/plans option enabled. The resulting
  22.5 MB file opened offline with the model and ground geometry intact.
- Long Unicode strings, including surrogate pairs split at record boundaries,
  numeric arrays, repeated assets, malformed/missing payloads, legacy files and
  script-like text round-trip correctly.
- JavaScript/Python payload interoperability and HTML project link/edit/relink
  behavior are covered by regression tests.

```sh
node --test tests/*.test.mjs
PYTHONPATH=tests .venv/bin/python -m unittest web_state_test html_projects_test studio_updates_test
```

Generate the JavaScript cross-language fixture before running the Python tests;
the Node suite writes it under the ignored `.dev-workspace/web-state` directory.
