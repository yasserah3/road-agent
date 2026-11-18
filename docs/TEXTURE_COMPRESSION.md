# Reducing texture-heavy HTML exports

The reported export is about 900 MB, with more than 800 MB attributed to textures. The current folder has 34 image records; its largest image is an 8192 × 8192 PNG with 80,483,076 encoded bytes. The complete city has not been re-exported as a performance benchmark.

| Option | Suitable use | Tradeoff |
| --- | --- | --- |
| WebP lossy | Base colour, gallery images, previews | Smaller encoded images with adjustable quality. Normal/data maps need careful inspection. |
| WebP lossless / optimized PNG | Masks and data requiring exact values | Preserves pixel values; reduction depends on the image. |
| AVIF | Base colour and unit galleries | Efficient image coding; benchmark encoding/decoding cost and the required browser targets. |
| KTX2 / Basis ETC1S | Most colour textures | GPU texture compression, reducing both delivery size and GPU memory. Requires a transcoder/loader in the exported viewer. |
| KTX2 / UASTC with Zstandard | Normals and ORM maps, higher quality textures | Higher precision than ETC1S at a larger encoded size. Requires the same runtime support. |
| OpenEXR ZIP/PIZ or DWA | HDR lighting sources | ZIP/PIZ are lossless; DWA is lossy. These need an HDR-capable loader and should be tested separately from ordinary colour images. |
| HTTP Brotli/gzip | HTML, JSON and scripts | Delivery compression only; does not reduce decoded texture memory. Already encoded images often leave little extra redundancy. |

My recommended export pipeline is: remove unused images, share duplicate images, select a resolution budget per asset, then use ETC1S for most colour maps and UASTC for normal/ORM maps. WebP is a simpler first step for ordinary colour images. Keep source files unchanged. Inspect representative walls, glass, foliage, UDIM seams and close-ups before applying a quality setting globally.

Reducing 4096 × 4096 to 2048 × 2048 removes 75% of the pixels, but the encoded file reduction is content dependent. Channel packing can combine compatible ambient occlusion, roughness and metallic maps into one texture. Each UDIM tile keeps its own identity and UV placement. A ZIP download, disk cache or faster JavaScript parsing is not a substitute for smaller image data.

There is no verified final MB target yet: measure a representative subset, including visual quality, load time and GPU memory, before projecting the full export. The KTX2 export pipeline described below is implemented; the other formats in the table remain alternatives rather than selectable encoders.

Sources: [Google WebP compression](https://developers.google.com/speed/webp/docs/compression), [AOMedia AVIF](https://aomedia.org/specifications/avif/), [Khronos KTX](https://www.khronos.org/ktx/), [Khronos normal/ORM recommendations](https://github.com/KhronosGroup/3D-Formats-Guidelines/blob/main/subpages/KTXArtistGuide_glTF-Transform.md), [OpenEXR compression](https://openexr.com/en/latest/TechnicalIntroduction.html).


## Implemented export controls

In 3D, **Texture compression → Fast web · cached KTX2** is enabled by default. **1024 px** is the fast default; choose **2048** or **4096** for more detail, or **Original images** to opt out. Settings affect the export copy only. A size limit applies to an entire image/UDIM atlas, while its UV coordinates, sampler/channel, repeat, offset and rotation remain unchanged. Review close-ups when reducing an 8K image to 1K.

Colour maps use ETC1S, and normal/roughness/metallic/AO maps use UASTC with Zstandard. Existing HDR, floating-point/numerical data, displacement/bump and packed height-in-alpha images stay original. Images smaller than 16 KB are kept. Images that are smaller in their original format are kept, and KTX2 is omitted entirely if its total savings cannot cover the approximately 1 MB offline decoder. PNGs with different vertical orientation users are kept rather than incorrectly remapped. Mipmaps are generated; alpha cutouts and normal data have rendering regression checks.

On GLB import/load, one background worker prepares a content-addressed cache, reusing decoded images when available. The cache status appears next to the export controls. This does not block the import promise. When you export, cached encodings are reused; source image hashes are also reused while their Source objects remain alive. Only changed images/settings are encoded again.

New encoding has a **30-second budget per export** and a **10-second per-image watchdog**. **Skip remaining texture optimization** skips remaining images. Unfinished/failed images stay original, so a time-limited first export may be larger. A worker finishing after the budget can still populate the cache for the next export. This is a bound on the added optimization phase, not on scene capture, floor generation, geometry packing, ZIP creation or the complete export. Small hashing/cache bookkeeping can add overhead. Preparation continues in the background after export when the scene is visible.

The reusable browser cache is capped at **256 MB / 1024 entries**, with old entries removed automatically. It is separate from the exported viewer's two visible HTML cache files and is not bundled into exports. The encoder is bundled with the app; only the offline decoder and Apache-2.0 license are included in exports. There is no CDN requirement. Both portable HTML and progressive folder ZIP support the compressed images, as do linked HTML, floors and Editor Toolkit material replacement.

The size report and export status show texture bytes before/after, cache hits, skipped images, elapsed time and skip reasons. The texture figures exclude decoder/geometry/UI overhead; use the final download size for the complete result.

## Verification measurements

On the isolated software-rendered test browser, a 1K colour image and 512-pixel normal image shrank from **2,700,402 to 459,224 bytes**, with a cold pass of about **2.6–2.8 seconds** and an immediate cached pass around **0.05–0.07 seconds**. Cache hits also survived reloading the page. Tests checked colour/normal/alpha appearance, vertical orientation, texture transforms, a GPU without supported block compression (RGBA fallback), direct-from-disk standalone HTML, progressive folder playback and subsequent Editor Toolkit edits/commits.

A separate test used the largest 8K image from the user's export. With an already-decoded source, the fast 1K preset produced **87,835 bytes in ETC1S** (about **2.69 seconds including resizing**) or **1,030,158 bytes in UASTC** (about **1.99 seconds including resizing**). At 2K, the same image took about **8.55 / 5.28 seconds** respectively. These two encodings were measurements of one image, not a prediction that all maps have the same ratio or quality, and do not replace a full-city visual test.
