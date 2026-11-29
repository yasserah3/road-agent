# Views, video, stills and finishing touches

## Look presets (3D tab › Look)
Three presets join the list:
- **Archviz clean:** clean daylight, softer highlights, open shadows, a little sharpening.
- **Warm dusk:** the golden light after sunset, warm highlights, purple shadows, more glow, light
  shafts.
- **Blue hour:** a deep blue sky against warm lit windows.

Each is one click and can be adjusted and saved like any look. The exported HTML takes the look
as it is.

## Light shafts (3D tab › Look › Light shafts)
- **What they are:** the sun's rays through the haze, where the sky shows between buildings and
  trees, with the sun in the picture.
- **How they're drawn:** the bright sky round the sun is gathered along the line from each pixel to
  the sun, so a building or a tree in front breaks the rays.
- **When they show:** they fade as the sun leaves the picture or sets, and are off with the sun
  behind the camera.
- **Where:** they're part of the look, so the HTML export has them too. Warm dusk turns them on.

## Straight verticals (3D tab › View)
- **What it does:** keeps the walls of buildings upright in low shots, as an architect's camera does
  with lens shift. The picture is taken with the camera held level and the view shifted up or down,
  so what is in the middle stays there.
- **When it applies:** fully up to 25° of tilt, fading out by 35°. Looking down on the city is left
  as it is, and walking inside a unit is left as it is.
- **Where:** the live view, Render photo and the 4K still. It is exported with the scene, so the
  HTML keeps it.

## Views (3D tab › Views)
- **Saving and using views:**
  - **Save this view** keeps where the camera stands, what it looks at and its lens, by name
    (rename in the list).
  - **Go** flies back to it.
  - The arrows set the order, and × deletes.
  - Views are kept per scene in this browser.
- **In the HTML:** the views go out with the export. A **Views** button lists them, and a click
  flies there.

## Fly-through video (3D tab › Views)
- **The path:** **Make fly-through video** glides the camera through the saved views in order, on
  smooth curves. Each view gets the set seconds (a longer way a little more, a short one less),
  easing out of the first view and into the last.
- **The frames:** 30 a second, at 1280 × 720, 1920 × 1080 or 3840 × 2160, with the live light, the
  Look and straight verticals.
- **The file:** encoded by the browser's video encoder (VP9 in a WebM file; Chrome or Edge), each
  frame at its own time, so the video is smooth whatever the computer's speed.
- **Stop video** ends it and saves what is there.

## Sharp when still (3D tab › View)
- **What it does:** when the camera rests, the next 16 frames are each drawn from a slightly
  different point within every pixel and averaged. Edges, thin lines and shadow steps come out
  smooth, like a supersampled render. Any move (mouse, wheel, keys, a changed setting) starts it
  again, so moving costs nothing extra.
- **When it is off:** while traffic runs, in floor view and while a video or photo is made. With
  moving water it keeps a rolling average instead of stopping.
- **In the HTML:** exported with the scene (desktop). It pauses while the hero walks, while traffic
  runs and while the tab is hidden.

## 4K still (3D tab › Photo render)
- **Method:**
  - **AI from 1080p** (default, fast): traces at 1920 × 1080, denoises, then an AI network (ESRGAN
    Medium ×2, on the graphics card through TensorFlow.js) doubles it to 3840 × 2160. The network
    (2.7 MB) loads the first time only.
  - **Full 4K trace:** traces every one of the 3840 × 2160 pixels. Slower, and the truest result.
- **Samples:** 64, 128 (default), 256 or 512. It denoises the result (when Denoise is on) and saves
  a PNG, with the Look and straight verticals.
- **Tiles:** it traces in tiles, a few at a time, and waits for the graphics card between them, as
  Bake light does. The page keeps drawing, the picture sharpens on screen, and the note shows the
  percent done and the time left.
- **Stop and save:** keeps it as it is at that moment.
- **The size:** the canvas keeps its place on the page, and the view comes back after.

## Verification
- **Tests:** `tests/views-and-finish.test.mjs` covers:
  - the fly-through path (through every view, no jumps);
  - the WebM file's structure (header, track, a cluster per key frame, frames in order);
  - straight verticals (camera level, the middle kept, vertical edges vertical, put back after);
  - the views' cleaning;
  - light shafts finding the sun (and not behind the camera);
  - the presets;
  - Baked ERT brightness.

  `tests/baked_ert_test.py` covers the brightness endpoint.
- **In the browser:** the views, the video and the HTML's Views button.
