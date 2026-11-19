# Performance report: where the time goes, and how to make it faster

Measured on 2026-11-19 against `main` at 907f9db.

## How it was measured

- **Profiled server.** The real server ran under a wall-clock, all-thread profiler (yappi). It
  timed every `/api` request and saved the hot functions after each step.
- **Real request formats.** Training used HTTP requests. Generation and the 3D scene were
  driven from the real interface in a browser, so the requests were exactly those the app
  sends.
- **3D patch build.** The heaviest patch was re-run alone under `cProfile`.
- **Test data.**
  - Generation mask: a synthetic city of 1,200 × 1,200 px at 1.1 m/px (1.3 km × 1.3 km),
    with a street grid, a curved avenue and a roundabout.
  - Training: one 1,024 px pair at 0.25 m/px.
  - Imported scenes: the existing 5-building and 300-villa scenes.
  - HTML linking: a 60 MB HTML export.
- **Machine.** A cloud container: CPU only, no graphics card, so the browser used a software
  renderer. Server numbers carry over to your PC roughly 1:1, perhaps somewhat faster on a
  desktop CPU. Frame rates and in-browser 3D load times here are **not** representative, so
  they are not reported as findings.

## Runtime of every measured process

| Tab | Process | Time | Where the time goes |
|---|---|---|---|
| Train | Upload an image | 10–20 ms | — |
| Train | Priming (3 images) | **1.5 s** | — |
| Train | Training (1 pair, 1,024 px) | **33.3 s** | `tiles._calm` **22.0 s**, PNG saving 4.2 s |
| Generate | Page load: `/api/projectareas` | 0.48–0.79 s **once per mask per server start**, then 12 ms | Island detection, already cached |
| Generate | Load a mask | 0.8 s | Same island detection |
| Generate | Generate texture (1.3 km) | **17.9 s** | `synth_layer` **9.2 s**, dashes 2.3 s, junction marks 2.2 s, `.npz` saving 1.2 s |
| Generate | Update 2D texture | 3.0 s when only markings, lanes or decals change; 11.8 s for a new seed (re-checked: layers are already kept) | A new seed rebuilds every layer, as it must |
| 3D | Point cloud preview | 0.8 s | — |
| 3D | Build 3D scene (4 patches of 1.3 km) | **67 s of work** (30.7 + 15.7 + 16.5 + 3.9 s, on parallel workers) | One patch alone: **29 s** (below) |
| 3D | Open imported scene, 5 buildings | 1.6 s cold, 10 ms warm | — |
| 3D | Open imported scene, 300 buildings | 1.6 s cold, 0.3 s warm | Merges 271 per-building files |
| 3D | Download that scene's model | 1.7 s (localhost) | **128.5 MB** model, re-downloaded every open |
| 3D | HTML export, 300 buildings (folder) | **50–104 s** (varies with the software renderer competing for the CPU; 104 s in three later runs, with and without the 16-bit change) | 33–78 s before packaging starts, 10 s mesh compression, 5 s floor plans, 1 s archive |
| Foliage | Import a 24k-triangle plant | 0.5 s | — |
| Foliage | Plant LOD source model | 0.09 s | — |
| Toolkit | Link a 60 MB HTML | **4.5 s** | Repeated regex passes over the whole 60 MB text |
| Toolkit | Open the linked viewer | 0.8 s | — |
| Toolkit | Commit an edit back to the HTML | 1.0 s | — |

The one-patch 3D build, profiled alone (29.0 s):

| Step | Time |
|---|---|
| `quadmesh.build`: street mesh | 10.7 s |
| `paving_part`: sidewalks and blocks | 10.6 s |
| `_kerb_line_sidewalks` | 8.7 s |
| `_block_meshes` | 6.6 s |
| `road_prims` | 4.5 s |
| `_sidewalk_meshes` | 3.8 s |
| `tile_material`: texture tiles | 2.6 s |
| **of which** shapely `unary_union` (183 calls) | **6.1 s** |
| **of which** shapely `buffer` (3,282 calls) | **2.0 s** |
| **of which** Python per-vertex `layout`/`uv_for` (88,000 calls) | **2.3 s** |
| **of which** `numpy.cross` on 3-element arrays (20,464 calls) | **1.0 s** |

## The bottlenecks, by size of the win

### 1. Training: one Gaussian blur is two-thirds of training (22 of 33 s). Exact fix.

`app/tiles.py: _calm` flattens each 1,024 px texture tile with a Gaussian blur of sigma = size/12.
That is about 85 px, done as direct convolution with a 680-px-wide kernel, 13 times per
training run (paving placeholders included). The blur wraps around, so an FFT gives the same
result:

| Tile size | Direct | FFT | Largest difference |
|---|---|---|---|
| 1,024 px | 1.59 s | 0.32 s | 0.0002 of 255 |
| 2,048 px | 12.6 s | 0.54 s | 0.0001 of 255 |

**Expected:** training 33 s → about 13 s, with identical tiles.

### 2. Generate: placing texture patches one at a time in Python (9.2 of 17.9 s)

`app/generation.py: synth_layer` loops over tens of thousands of patch placements in Python.
Each one makes 5 separate random draws and 2 small array additions. Options:

- Draw all the random numbers at once.
- Add patches row by row in strips.
- Move the inner loop to compiled code (numba, or a small C extension via numpy).

**Expected:** 9 s → 2–3 s. Generation 18 s → about 11 s.

A vectorised draw changes the random sequence, so the same seed would give a different (equally
valid) texture once. Keep the old path behind a version flag if old seeds must reproduce exactly.

### 3. Update 2D texture redoes everything (14.3 s)

An update re-runs the whole generation, even when only markings or one area changed.

- Keep the material and wear layers (the expensive `synth_layer` output) cached by their
  inputs: mask, seed, library, scale.
- Recompute only what changed: markings 2–4 s, decals, finish.

**Expected:** marking-only updates 14 s → 3–5 s.

### 4. The 3D scene build: 67 s of patch work for 1.3 km

Each patch spends most of its time in geometry operations that run over far more than they
need:

- **Large unions.** 183 `unary_union` calls take 6.1 s, some joining all the road outlines
  (`quadmesh.py` lines 2009, 2060, 2075, 2089). Clip to the patch's window **before** union, use
  `shapely.coverage_union` where the pieces only touch, and reuse the STRtree already built.
- **Per-vertex Python work.** `layout`/`uv_for` (88,000 calls) and `numpy.cross` on single
  3-vectors (20,000 calls) should be vectorised over whole arrays. Together that's about 3.3 s
  per patch now, a few hundred milliseconds when vectorised.
- **Buffers.** 3,282 `buffer` calls (2.0 s): buffer the merged kerb lines once, not each segment.

**Expected:** 29 s → about 12–15 s per heavy patch, roughly halving the whole 3D build.
Patches already run in parallel; with fewer patches than CPU cores, smaller patches would also
finish sooner.

### 5. Imported scenes: a 128 MB model downloaded on every open

The 300-villa scene's model is 128.5 MB. Two causes:

- Each building's material-edited copy (`material-derived.glb`) stores its geometry with
  **32-bit indices**. They are 54 % of each file, and 16 bits suffice below 65,536 vertices.
- Nothing is quantised or compressed. The HTML export already compresses meshes in the browser
  ("Compressing large mesh…"), but the model the 3D tab loads is not.

Also, the model's URL already contains its content signature, but the server doesn't send a
cache header, so the browser can't simply keep it.

- 16-bit indices: about −27 %.
- Meshopt or quantised positions (three.js loads both): about −60–75 %.
- `Cache-Control: immutable` on content-addressed files (`scene_<signature>.glb`, patch files):
  re-opening the same scene loads instantly from the browser cache.

**Expected:** 128 MB → 30–45 MB per open. Re-opens: no download at all.

### 6. HTML export: 33 seconds before packaging even starts (300 buildings)

Of the 50 s export, the first 33 s show no progress message. In the code this is the scene
snapshot: cloning the world, serialising every mesh to JSON and baking the light state. Then come
10 s of mesh compression and 5 s of floor plans.

- Serialise geometry directly from the typed arrays into the package (no JSON number lists).
- Do the 300 identical-format mesh compressions in a Web Worker pool, using all CPU cores.
- Show progress for the snapshot step, so 33 s of silence doesn't look like a freeze.

**Expected:** 50 s → about 15–20 s on a 4–8-core PC.

### 7. Texture compression will run out of its 30 s budget on big scenes

With the new high-quality (UASTC) default, a 1,024 px texture takes about 0.9 s to encode, one
at a time in a single worker. A scene with 100 textures needs about 90 s. With the 30 s export
budget, about two-thirds would ship uncompressed. The cache helps from the second export on.

- Run 4–8 encoder workers in parallel (`navigator.hardwareConcurrency`).
- Warm the cache in the background, which already exists, starting as soon as a scene opens.

**Expected:** 3–6× faster, so most scenes fit the budget on the first export.

### 8. Smaller items

| Item | Now | Fix | Gain |
|---|---|---|---|
| `/api/projectareas` on page load and mask load | 0.5–0.8 s once per mask per server start, then 12 ms | None needed: it's already cached on disk and in memory (re-checked) | — |
| PNG saving of training tiles and generated layers | 4.2 s (training), 0.4–0.7 s (generate) | `compress_level=1` for intermediate files (final outputs unchanged) | About 3 s off training |
| `.npz` intermediates (`savez_compressed`) | 1.0–1.2 s per generation | Uncompressed `np.save` for caches the app re-reads itself | About 1 s per generation and update |
| Linking a 60 MB HTML | 4.5 s | One pass to find all `<script id=…>` blocks instead of a regex per block | About 2 s |
| Interface files sent with `no-store` | Every page load re-downloads 2 MB of app JavaScript and three.js | Version the files (`?v=<build>`) and allow caching | Faster page loads (small on localhost) |

## Recommended order

| Step | Work | Risk | Gain |
|---|---|---|---|
| 1 | FFT blur in training; faster lossless PNG level for training tiles; revalidated (304) scene and patch models | None: identical output | **Done**: training 31.0 s → 9.5 s; re-opening a scene's model: 128 MB → 0 bytes |
| 2 | 16-bit indices for scene and generated models (done); quantised or meshopt geometry (open: lossy, needs your decision) | Low | **Done**: 300-villa model 128.5 MB → 95.2 MB, lossless |
| 3 | Batch the random draws of `synth_layer` exactly (same texture for the same seed) | None: pixel-identical | **Done**: generation 12.7 s → 9.0 s; Update 2D already kept its layers |
| 4 | 3D patch geometry: local unions, vectorised UV and normal maths | Medium: needs mesh-comparison tests | 3D build about −50 % |
| 5 | HTML export: typed-array serialisation, worker pool, parallel texture encoding | Medium | Export about −60 % |

Step 1 is a small, safe change I can make in one PR. Steps 2–5 each deserve their own PR with
before/after measurements on the same test data (the profiling scripts are kept in the session
scratchpad).

## Done: step 1 (measured after the change, on the same data, unprofiled)

| Process | Before | After | How |
|---|---|---|---|
| Training (1 pair, 1,024 px) | 31.0 s | **9.5 s** | `_calm`'s wrap-round blur done by FFT: the same blur (within 0.0008 of a grey level); 25 of 3.1 million tile values differ by 1 grey level from rounding |
| Writing each training tile | 0.43 s | 0.13 s | PNG level 3 instead of 6: lossless, same pixels, 2 % larger |
| Re-opening a 300-villa scene's model | 128.5 MB, 0.4–1.7 s | **0 bytes, 2 ms** (304 Not Modified) | `Cache-Control: no-cache` + ETag: the browser always asks first, so a changed model is always sent again |
| Re-loading a 3D map patch | full file | 0 bytes when unchanged | Same, for `/api/patches/file/...` |

The `.npz` intermediates were left compressed: switching them to uncompressed would multiply their size on disk.

## Done: step 2, part 1 (lossless)

| Model | Before | After | How |
|---|---|---|---|
| 300-villa imported scene | 128.5 MB | **95.2 MB** (−26 %) | Triangle lists stored as 16-bit when every index is under 65,535: the same triangles. Meshes with more vertices keep 32-bit. |
| Generated models (roads, objects, plants) | 32-bit triangle lists | 16-bit where they fit | Same rule in `model3d.write_glb_scene` |

Not done, waiting for a decision: quantised positions or meshopt compression would cut the rest
by another 2–3×. Positions would be rounded to about 0.1 mm (lossless for viewing, but every tool
that reads geometry back must be checked first).

## Done: step 3 (identical textures)

The same seed must give exactly the same texture, so updates and earlier generations never shift.

- **Random numbers.** Texture patches still get their random numbers in the same order. They are
  now computed in one batch that reproduces numpy's one-at-a-time draws exactly
  (`generation._same_draws`), including the generator's state afterwards. If a draw can't be
  reproduced exactly, the original loop runs instead.
- **Additions.** Unchanged, in the same order (floating-point sums depend on order).
- **Update 2D.** It already keeps the material and wear layers when only markings, lanes or
  decals change (3.0 s), so it needed no change.

| Process | Before | After | Output |
|---|---|---|---|
| Generate texture (1.3 km) | 12.7 s | **9.0 s** | Every image pixel-identical (result, material, wear, markings) |
| Update 2D, new seed | 11.8 s | **8.0 s** | Pixel-identical |
| Update 2D, markings only | 3.05 s | 3.09 s | Pixel-identical |

Checked:
- The batch draws equal numpy's one-at-a-time draws on 5 million values, with the full
  generator state identical.
- The four real layers of a generation are bit-identical to the old code.
- `tests/speed_optimizations_test.py` keeps all of this checked.

## Done: step 4 (identical 3D scenes)

Every change keeps the scene byte-for-byte the same: same vertices, triangles, UVs, colours and
materials.

- **Street layouts worked out once.** Each street's texture layout (variant, offset, turn, flip)
  was meant to be cached, but `setdefault(owner, layout(owner))` built a new random generator for
  every vertex, about 88,000 times per patch. It is now computed once per street. Each street's
  generator is seeded the same way, so it gives the same layout.
- **Kerb faces.** The cross product of two 3-vectors is computed with the same multiplications
  and subtractions numpy uses (`model3d._cross3`), without numpy's overhead on three numbers.
- **Road quads as polygons.** All quads are made at once (`shapely.polygons`) with the same corner
  coordinates. Invalid ones are mended one at a time, as before.
- **Blocks and the kerb apron on several cores.** Each block's cut against its nearby sidewalk,
  and each 256 px tile of the kerb apron, is independent. They now run side by side on up to 4
  threads (the geometry library releases Python while it works). The results are collected in
  the original order, so they are joined in the same order as before.

| Build (synthetic 1.3 km map) | Before | After | Output |
|---|---|---|---|
| Patch 0_0 (the heaviest) | 23.7 s | **16.2 s** | Byte-identical GLB |
| Patches 1_0 / 0_1 / 1_1 | 7.8 / 8.0 / 3.4 s | **5.5 / 5.6 / 2.6 s** | Byte-identical GLB |
| Whole map in one piece | 45.8 s | **33.7 s** | Byte-identical GLB |
| Whole map, other settings (seed 4242, optimised, 0.8 m/px, wider sidewalks) | 28.4 s | **22.9 s** | Byte-identical GLB |

Tried and dropped: reusing the joined sidewalk between blocks that see the same pieces. On a
real map no two blocks see the same pieces, so it saved nothing.

Not done, because they would change the result: joining the sidewalk once for the whole map
instead of per block, or merging the per-tile unions. GEOS would give the same shapes up to the
last decimal, but in a different vertex order, so the files would differ.

What remains is mostly the geometry library's own work: unions, buffers and differences, about
9 s of the heaviest patch.

Note: patches of a large map already build in parallel worker processes. The new threads
matter most for a scene built in one piece, and for the last patch building alone.

## Done: step 5 (HTML export, the same package)

**First, a correction.** The 50–104 s measured for the HTML export was mostly not the export.
Timers inside the export show the click handler starts about 88 s after the click, because the
test machine draws the 300-villa scene with a software GPU (SwiftShader). In a profile of that
wait, 48 of 50 s are native GPU work (draws and shader compiles). On a real graphics card those
frames take milliseconds. The export itself took **15.3 s**.

| Phase (300-villa imported scene, folder export) | Before | After |
|---|---|---|
| Snapshot of the scene | 0.2 s | 0.2 s |
| Mesh compression (300 meshes) | 8.6 s | **4.0 s** |
| Floors and texture step | 0.9 s | 0.9 s |
| Packaging and archive | 5.7 s | **3.9 s** |
| **Export total** | **15.3 s** | **9.0 s** |

- **Mesh compression on several cores.** A pool of up to 4 workers (cores − 1) instead of one.
  Each mesh is packed the same way whichever worker takes it, and the results are stored in the
  original order.
- **Base64.** The browser's own `Uint8Array.toBase64` where it exists, otherwise `btoa` over
  4 KB pieces, instead of spreading 32,768 arguments into `String.fromCharCode`. The text is the
  same (checked in Chromium on random data of every length).
- **No re-escaping.** Base64 has no character JSON escapes, so the payload is written as
  `"…"` directly instead of passing through `JSON.stringify`.
- **ZIP CRC.** An indexed loop instead of a byte iterator. Same CRC.

Checked: the package from the new code was compared with the old one, file by file, with each
resource decoded. All 1,243 files are identical. Only the random IDs differ, which each export
already gets fresh, and the export's own timing note (4 ms vs 5 ms). The ZIP file order is the
same. `tests/export-speed.test.mjs` covers the base64 and CRC.

Tried and dropped: compressing several package resources at once. The time is main-thread
JavaScript, so it gained nothing.
