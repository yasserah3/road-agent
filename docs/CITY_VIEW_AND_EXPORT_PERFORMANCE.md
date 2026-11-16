# City depth precision and compact web exports

## Changes

- The editor and exported viewer share a camera-depth controller. It refits near/far clipping from cached model bounds and the camera's distance, field of view and aspect ratio. The near plane stays behind the nearest potentially visible model point with 20% clearance, including wide-angle frustum corners. Inside the bounds it returns to 3.5 cm for close-up navigation. The far plane grows to cover large models. Decorative background ground and selection helpers do not determine the near plane.
- Standalone viewers request reversed depth where supported, with normal-depth fallback supplied by Three.js. Their pixel-density cap matches the editor (1.5), and the renderer avoids extra context antialiasing cost.
- Interleaved GLB attributes are now eligible for binary mesh packing instead of enormous decimal vertex JSON. Moderate-sized raw meshes are packed too; small parametric primitives stay compact as parameters. Non-indexed meshes can share identical vertices without dropping triangles. The existing position/normal/UV quantization limits remain; instance and floor scales are included when choosing position precision. Transparent geometry retains triangle ordering.
- Large-mesh compression runs in a module worker. It copies shared source buffers and never transfers/detaches the live editor's arrays. Browsers without worker support use the same encoder locally.
- Newly embedded building floor views use the same compression, decoded only when opened. Image deduplication and offline floor viewing remain intact.
- Static sun shadow maps are reused. Camera/light changes, building filtering, live traffic and floor transitions invalidate them. Extensions that directly change the scene can call `roadViewer.invalidate()`.

Existing HTML files contain their old renderer and geometry representation: re-export from the updated application to get these changes. The app's GLB input files, source designs and scene placements are unchanged.

## Validation

Commands from the repository root:

```sh
node --test tests/*.test.mjs
PYTHONPATH=tests .venv/bin/python -m unittest html_projects_test imported_scene_rework_test floor_views_api_test
```

141 JavaScript tests and 39 Python tests passed. New cases cover interleaved and normalized attributes, UV seams, material groups, transparent ordering, instance scale, non-indexed welding, packed floor views, near/far precision, panoramic clipping and shadow invalidation.

A synthetic imported GLB with **2,000,000 triangles / 6,000,000 face-corner vertices** was loaded into the real editor and exported through its Export web scene button. Its interleaved vertex buffer would serialize to **419,700,133 bytes of decimal JSON alone**. The self-contained HTML is approximately **13.4 MB**, including the renderer, lighting, geometry and other viewer assets. All two million triangles remain, stored with **1,002,001 shared vertices**. The worker export took about 59 seconds on this machine.

The standalone document loaded in approximately **8 seconds** with external asset requests blocked. Navigation also worked after switching the browser offline. The managed browser prohibits `file://` navigation, so this test served the document locally; it required no application API or CDN assets.

At a matched 970 × 618 viewport on the cloud's **software-rendered SwiftShader**, median frames were approximately **3,617 ms in the editor and 450 ms in the viewer** for this stress model. These are comparative software-renderer results, not production frame-rate promises. Textures, draw-call count, transparency and the user's GPU still matter; file compression alone does not remove triangle shading work.

GPU checks also exercise large planes 1 cm apart. The overview matches a no-occlusion reference, and an oblique stress case reduces incorrectly occluded pixels by over 80%. At extreme grazing angles, rasterization and actual coplanar/overlapping geometry can still require surface separation; clipping cannot guarantee zero overlap for arbitrary models. Use the existing Layout Y placement control when the imported surface actually intersects another ground/road layer.
